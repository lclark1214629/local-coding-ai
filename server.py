"""Local-only inference and adapter-training server for LocalCodingAI."""
from __future__ import annotations

import json
import os
import random
import re
import shutil
import threading
import time
import uuid
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

import bot_factory
import corpus
import jobs
import selftalk
import evolution
import learning
import volunteer
import volunteer_server
import prompt_lab
import assistant_tools
import agent_tools

ROOT = Path(__file__).resolve().parent
QWEN_DIR = ROOT / "models" / "qwen2.5-0.5b-instruct"
MODEL_KIND = "qwen"
MODEL_DIR = QWEN_DIR
MODEL_NAME = "Qwen2.5-0.5B-Instruct"
ADAPTER_ROOT = ROOT / "models" / "adapters-qwen"
ACTIVE_DIR = ADAPTER_ROOT / "active"
GENERATIONS = ADAPTER_ROOT / "generations"
STATE_FILE = ADAPTER_ROOT / "state.json"
PENDING_FILE = ADAPTER_ROOT / "pending.json"
WORKSPACE_FILE = ROOT / "data" / "workspace.json"
os.environ["HF_HOME"] = str(ROOT / "model_cache")

state_lock = threading.RLock()
model_lock = threading.RLock()
model = tokenizer = None
model_loading = False
model_error = ""
parameter_count = 494032768
active_version = {"id": "base", "name": "Base model", "parent": None}
candidate = None
training = {"running": False, "stop": False, "steps": 0, "started": 0.0, "minutes": 0, "error": ""}

def save_transcript(doc):
    with state_lock:
        data = json.loads(WORKSPACE_FILE.read_text(encoding="utf-8")) if WORKSPACE_FILE.exists() else {"docs": [], "chat": [], "rules": ""}
        docs = data.setdefault("docs", [])
        docs[:] = [item for item in docs if item.get("id") != doc.get("id")]
        docs.insert(0, doc)
        WORKSPACE_FILE.parent.mkdir(parents=True, exist_ok=True)
        temporary = WORKSPACE_FILE.with_suffix(".tmp")
        temporary.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
        temporary.replace(WORKSPACE_FILE)

def chat_response(body):
    question = str(body.get("question", ""))
    warning = ""
    if body.get("live") and question.strip():
        try:
            corpus.download_topic(question[:200], 3)
        except Exception as exc:
            warning = "Live Wikipedia lookup failed. Local references were used. " + str(exc)
    found = corpus.search(question, 4)
    refs = []
    for item in list(body.get("references", []))[:2] + found:
        if isinstance(item, dict) and not any(r.get("title") == item.get("title") for r in refs):
            refs.append(item)
    preferences = assistant_tools.snapshot()["preferences"]
    rules = str(body.get("rules", ""))
    if preferences:
        rules += "\nRemembered preferences: " + "; ".join(preferences)[0:600]
    tool_mode = bool(body.get("toolMode", True))
    max_tokens = 160
    if not tool_mode:
        try:
            max_tokens = max(32, min(768, int(body.get("maxTokens", 160))))
        except (TypeError, ValueError):
            pass
    answer = chat(question, refs[:4], rules, body.get("history", []), max_tokens=max_tokens, tool_mode=tool_mode)
    return {"answer": answer, "warning": warning, "sources": [{"title": r.get("title", ""), "url": r.get("url", "")} for r in refs[:4]]}

def create_bot(body):
    name, description = body.get("name", ""), body.get("description", "")
    kind = body.get("kind", "auto")
    if kind == "auto" and MODEL_KIND == "qwen" and model is not None:
        try:
            prompt = ("Choose the best supported bot template for this request. Return only JSON with a "
                      '"kind" field, one of "chat", "tasks", "flashcards", or "words". '
                      "Request: " + str(name)[:80] + " — " + str(description)[:1000])
            response = chat(prompt, [], "", [], max_tokens=45)
            match = re.search(r"\{[^{}]*\}", response)
            proposed = json.loads(match.group()) if match else {}
            if proposed.get("kind") in bot_factory.KINDS:
                kind = proposed["kind"]
        except (ValueError, RuntimeError):
            pass
    return bot_factory.create(name, description, kind)


def read_state():
    global active_version, candidate
    try:
        saved = json.loads(STATE_FILE.read_text(encoding="utf-8"))
        active_version = saved.get("active", active_version)
    except (OSError, ValueError):
        pass
    try:
        pending = json.loads(PENDING_FILE.read_text(encoding="utf-8"))
        if (Path(pending["path"]) / "adapter_config.json").exists():
            candidate = pending
    except (OSError, ValueError, KeyError, TypeError):
        pass


def status_data():
    with state_lock:
        elapsed = max(0, time.time() - training["started"]) if training["running"] else 0
        public_candidate = {k: v for k, v in candidate.items() if k != "path"} if candidate else None
        return {"ready": model is not None, "loading": model_loading, "error": model_error,
                "memoryAvailableMb": available_memory_mb(),
                "parameters": parameter_count, "model": MODEL_NAME, "modelKind": MODEL_KIND,
                "qwenAvailable": (QWEN_DIR / ".ready").exists(),
                "active": active_version, "candidate": public_candidate,
                "training": {"running": training["running"], "steps": training["steps"],
                             "minutes": training["minutes"], "elapsed": round(elapsed, 1),
                             "error": training["error"]}}

def available_memory_mb():
    if os.name != "nt":
        return None
    try:
        import ctypes
        class MemoryStatus(ctypes.Structure):
            _fields_ = [("length", ctypes.c_ulong), ("load", ctypes.c_ulong)] + [
                (name, ctypes.c_ulonglong) for name in (
                    "totalPhys", "availPhys", "totalPage", "availPage",
                    "totalVirtual", "availVirtual", "availExtended")]
        memory = MemoryStatus()
        memory.length = ctypes.sizeof(memory)
        if ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(memory)):
            return memory.availPhys // (1024 * 1024)
    except (AttributeError, OSError):
        pass
    return None


def load_model_worker():
    global model, tokenizer, model_loading, model_error, parameter_count
    try:
        if not (MODEL_DIR / "model.safetensors").exists():
            raise FileNotFoundError("Base weights are missing. Run setup-local-ai.bat first.")
        import torch
        from peft import LoraConfig, PeftModel, TaskType, get_peft_model
        from transformers import AutoModelForCausalLM, AutoTokenizer

        torch.set_num_threads(max(1, min(6, (os.cpu_count() or 2) - 1)))
        tok = AutoTokenizer.from_pretrained(str(MODEL_DIR), local_files_only=True)
        base = AutoModelForCausalLM.from_pretrained(str(MODEL_DIR), local_files_only=True,
                                                     dtype=torch.bfloat16, low_cpu_mem_usage=True)
        parameter_count = base.num_parameters()
        config = LoraConfig(task_type=TaskType.CAUSAL_LM, r=4, lora_alpha=8,
                            lora_dropout=0.05, target_modules=["q_proj", "v_proj"])
        read_state()
        if ACTIVE_DIR.exists() and (ACTIVE_DIR / "adapter_config.json").exists():
            wrapped = PeftModel.from_pretrained(base, str(ACTIVE_DIR), adapter_name="active", is_trainable=True)
        else:
            wrapped = get_peft_model(base, config, adapter_name="active")
        wrapped.to("cpu")
        wrapped.eval()
        tok.pad_token = tok.pad_token or tok.eos_token
        with state_lock:
            model, tokenizer, model_error = wrapped, tok, ""
    except Exception as exc:  # surfaced in the local status panel
        with state_lock:
            model_error = f"{type(exc).__name__}: {exc}"
    finally:
        with state_lock:
            model_loading = False


def begin_model_load():
    global model_loading
    with state_lock:
        if model is not None or model_loading:
            return
        model_loading = True
    threading.Thread(target=load_model_worker, daemon=True).start()


def chat(question: str, refs: list, rules: str, history: list, max_tokens=None, cancel=None, tool_mode=False, agent_instruction=None):
    import torch
    with model_lock:
        if model is None or tokenizer is None:
            raise RuntimeError("The base model is not loaded yet.")
        excerpts = []
        for item in refs[:4]:
            title = str(item.get("title", ""))[:160]
            text = str(item.get("text", ""))[:1200]
            if title and text:
                excerpts.append(f"{title}: {text}")
        context = "\n".join(excerpts)
        pieces = []
        if rules.strip():
            pieces.append(f"User preferences: {rules.strip()[:800]}")
        if context:
            pieces.append(f"Reference notes:\n{context}")
        pieces.append(question[:3000])
        turns = []
        for turn in history[-6:]:
            if isinstance(turn, dict) and turn.get("role") in ("user", "ai"):
                role = "User" if turn["role"] == "user" else "Assistant"
                turns.append(f"{role}: {str(turn.get('text', ''))[:600]}")
        if MODEL_KIND == "qwen":
            system = "You are a helpful local coding assistant. Explain clearly and acknowledge uncertainty."
            if agent_instruction:
                system = agent_instruction
            if tool_mode:
                system += (
                    '\nFor an explicit request to use a tool, you may respond with only a JSON object '
                    'with keys "assistant_tool" and "argument". Supported tools are calculate, search, '
                    'remember, open, remind, note, plan, and wiki. Use ordinary text for other questions. '
                    'For open, argument must be notepad or calculator. For remind, use minutes '
                    'followed by a message. For note, use title | text. Example tool call: '
                    '{"assistant_tool":"calculate","argument":"37 * 14"}.'
                )
            if rules.strip():
                system += "\nUser preferences: " + rules[:1600]
            if context:
                system += "\nReference notes, which may be incomplete:\n" + context
            messages = [{"role": "system", "content": system}]
            for turn in history[-6:]:
                if isinstance(turn, dict) and turn.get("role") in ("user", "ai"):
                    messages.append({"role": "user" if turn["role"] == "user" else "assistant",
                                     "content": str(turn.get("text", ""))[:600]})
            messages.append({"role": "user", "content": question[:8000 if agent_instruction else 3000]})
            prompt = tokenizer.apply_chat_template(messages, tokenize=False, add_generation_prompt=True)
        else:
            prompt = "\n".join(turns + ["User: " + "\n\n".join(pieces), "Assistant:"])
        tokenizer.truncation_side = "left"
        inputs = tokenizer(prompt, return_tensors="pt", truncation=True, max_length=2048 if agent_instruction else 1536,
                           return_token_type_ids=False)
        stopping = {}
        if cancel is not None:
            from transformers import StoppingCriteria, StoppingCriteriaList
            class StopWhenRequested(StoppingCriteria):
                def __call__(self, input_ids, scores, **kwargs):
                    return torch.full((input_ids.shape[0],), cancel.is_set(), dtype=torch.bool, device=input_ids.device)
            stopping["stopping_criteria"] = StoppingCriteriaList([StopWhenRequested()])
        with torch.inference_mode():
            output = model.generate(**inputs, max_new_tokens=max_tokens or (160 if MODEL_KIND == "qwen" else 80), do_sample=False,
                                    use_cache=True, repetition_penalty=1.15, no_repeat_ngram_size=3,
                                    pad_token_id=tokenizer.eos_token_id,
                                    eos_token_id=tokenizer.eos_token_id, **stopping)
        new_tokens = output[0, inputs["input_ids"].shape[1]:]
        answer = tokenizer.decode(new_tokens, skip_special_tokens=True).strip()
        answer = answer.split("\nUser:", 1)[0].strip()
        return answer or "I couldn't form a short answer. Try rephrasing the question."

def selftalk_generate(prompt, refs, rules, cancel):
    while not cancel.is_set():
        if model_lock.acquire(timeout=0.25):
            try:
                if cancel.is_set():
                    return ""
                return chat(prompt, refs, rules, [], max_tokens=64, cancel=cancel)
            finally:
                model_lock.release()
    return ""

def evolution_generate(prompt, refs, rules, cancel):
    while not cancel.is_set():
        if model_lock.acquire(timeout=0.25):
            try:
                if cancel.is_set():
                    return ""
                return chat(prompt, refs, rules, [], max_tokens=512, cancel=cancel,
                            agent_instruction="You are a local workspace assistant. Follow the requested output format.")
            finally:
                model_lock.release()
    return ""


def train_worker(docs: list, rules: str, minutes: int, parent=None, cancel=None,
                 include_generated=False, discard_on_cancel=False):
    global model, candidate
    import torch
    from peft import LoraConfig, TaskType, get_peft_model_state_dict, set_peft_model_state_dict
    result = None
    with model_lock:
        if cancel is not None and cancel.is_set():
            return None
        with state_lock:
            previous = parent["id"] if parent else active_version.get("id", "base")
            training.update({"running": True, "steps": 0, "started": time.time(),
                             "minutes": minutes, "error": ""})
        name = f"candidate_{uuid.uuid4().hex[:10]}"
        try:
            cfg = LoraConfig(task_type=TaskType.CAUSAL_LM, r=4, lora_alpha=8,
                             lora_dropout=0.05, target_modules=["q_proj", "v_proj"])
            model.add_adapter(name, cfg)
            if parent:
                from safetensors.torch import load_file
                weights = load_file(str(Path(parent["path"]) / "adapter_model.safetensors"))
            else:
                weights = get_peft_model_state_dict(model, adapter_name="active")
            set_peft_model_state_dict(model, weights, adapter_name=name)
            del weights
            model.set_adapter(name)
            model.train()
            docs = [d for d in docs if isinstance(d, dict) and (include_generated or not d.get("generated"))]
            random.shuffle(docs)
            docs = docs[:3500]
            chunks = []
            for doc in docs:
                if training["stop"] or (cancel is not None and cancel.is_set()):
                    return None
                question = str(doc.get("prompt") or ("Explain " + str(doc.get("title", ""))[:160] + "."))[:1000]
                text = f"User: {question}\nAssistant: {str(doc.get('text',''))[:5000]}"
                if MODEL_KIND == "qwen":
                    text = tokenizer.apply_chat_template(
                        [{"role": "user", "content": question},
                         {"role": "assistant", "content": str(doc.get("text", ""))[:5000]}],
                        tokenize=False, add_generation_prompt=False)
                ids = tokenizer(text, return_tensors="pt", truncation=True, max_length=1024)["input_ids"][0]
                chunks.extend(ids[i:i+128] for i in range(0, len(ids), 128) if len(ids[i:i+128]) >= 8)
            if rules.strip():
                ids = tokenizer("User preferences: " + rules[:800], return_tensors="pt")["input_ids"][0]
                if len(ids) >= 8:
                    chunks.append(ids)
            random.shuffle(chunks)
            if not chunks:
                raise ValueError("Add more library text before training.")
            trainable = [p for p in model.parameters() if p.requires_grad]
            optimizer = torch.optim.AdamW(trainable, lr=1e-4)
            deadline = time.time() + minutes * 60
            steps = 0
            while time.time() < deadline and not (cancel and cancel.is_set()):
                for ids_chunk in chunks:
                    if time.time() >= deadline or training["stop"] or (cancel and cancel.is_set()):
                        break
                    batch = ids_chunk.unsqueeze(0)
                    loss = model(input_ids=batch, attention_mask=torch.ones_like(batch), labels=batch).loss
                    loss.backward()
                    torch.nn.utils.clip_grad_norm_(trainable, 1.0)
                    optimizer.step()
                    optimizer.zero_grad(set_to_none=True)
                    steps += 1
                    with state_lock:
                        training["steps"] = steps
                if training["stop"] or (cancel and cancel.is_set()):
                    break
            model.eval()
            model.set_adapter("active")
            if steps == 0 or (discard_on_cancel and cancel is not None and cancel.is_set()):
                return None
            generation_id = f"{int(time.time())}-{uuid.uuid4().hex[:6]}"
            dest = GENERATIONS / generation_id
            dest.mkdir(parents=True, exist_ok=True)
            model.save_pretrained(str(dest), selected_adapters=[name])
            meta = {"id": generation_id, "name": f"Replacement {generation_id}", "adapter": name,
                    "parent": previous, "minutes": minutes, "steps": steps,
                    "created": time.strftime("%Y-%m-%d %H:%M:%S")}
            adapter_dir = dest / name
            (adapter_dir / "lineage.json").write_text(json.dumps(meta, indent=2), encoding="utf-8")
            with state_lock:
                candidate = {**meta, "path": str(adapter_dir)}
                PENDING_FILE.write_text(json.dumps(candidate, indent=2), encoding="utf-8")
                result = dict(candidate)
        except Exception as exc:
            with state_lock:
                training["error"] = f"{type(exc).__name__}: {exc}"
            try:
                model.eval()
                model.set_adapter("active")
            except Exception:
                pass
        finally:
            try:
                model.eval()
                model.set_adapter("active")
                if name in model.peft_config:
                    model.delete_adapter(name)
            except Exception:
                pass
            with state_lock:
                training["running"] = False
    return result

def learning_cycle(minutes, parent, cancel, rules, docs, include_corpus):
    if cancel.is_set():
        return None
    with state_lock:
        training["stop"] = False
    with state_lock:
        data = list(docs) + prompt_lab.training_docs()
    if include_corpus:
        data.extend(corpus.training_docs())
        import volunteer
        data.extend(volunteer.training_docs())
    result = train_worker(data, rules, minutes, parent=parent, cancel=cancel)
    if not result and not cancel.is_set() and training["error"]:
        raise RuntimeError(training["error"])
    return result

def lab_training_active():
    state = selftalk.status()
    return state["running"] and state.get("labTrain", False)


def make_lab_trainer():
    parent = None

    def train(practice, rules, cancel):
        nonlocal parent
        if cancel.is_set():
            return "Training stopped."
        with state_lock:
            if training["running"] or learning.status()["running"]:
                raise RuntimeError("Other training is running.")
            if candidate and (not parent or candidate.get("id") != parent.get("id")):
                raise RuntimeError("A different replacement is already pending. Review it in Models first.")
            if (available_memory_mb() or 0) < 1500:
                raise RuntimeError("Free at least 1,500 MB of RAM before training a replacement.")
            workspace = json.loads(WORKSPACE_FILE.read_text(encoding="utf-8")) if WORKSPACE_FILE.exists() else {}
            reference = [d for d in workspace.get("docs", []) if isinstance(d, dict) and not d.get("generated")
                         and str(d.get("text", "")).strip()][:16]
            if not reference:
                raise ValueError("Add at least one non-generated library reference before training.")
            training["stop"] = False
        selftalk.phase("Training a replacement adapter")
        try:
            result = train_worker(reference + practice, rules, 1, parent=parent, cancel=cancel,
                                  include_generated=True, discard_on_cancel=True)
        finally:
            selftalk.phase("")
        if result:
            parent = result
            return "Replacement saved for review in Models & training. The active model is unchanged."
        if training["error"]:
            raise RuntimeError(training["error"])
        return "Training stopped without saving a replacement."

    return train

def saved_candidates():
    found = []
    for path in GENERATIONS.glob("*/*/lineage.json"):
        if not (path.parent / "adapter_config.json").exists():
            continue
        try:
            meta = json.loads(path.read_text(encoding="utf-8"))
            found.append({**meta, "path": str(path.parent)})
        except (OSError, ValueError):
            continue
    return sorted(found, key=lambda item: item.get("created", ""), reverse=True)

def draft_prompts(topic, count):
    topic = str(topic).strip()[:200]
    if not topic:
        raise ValueError("Enter a topic.")
    count = min(5, max(1, int(count)))
    refs = corpus.search(topic, 3)
    if not refs:
        raise ValueError("No matching public articles. Add the topic to Online collection first.")
    if not model_lock.acquire(timeout=1):
        raise RuntimeError("The model is busy. Try again after training stops.")
    try:
        if model is None:
            raise RuntimeError("Load the model first.")
        source = refs[0]
        prompt = (f"Write {count} distinct beginner-friendly questions about {source['title']}. "
                  "Use only facts in the reference. Return a JSON array of question strings, "
                  "with no explanation. Each question must end with a question mark.")
        with model.disable_adapter():
            response = chat(prompt, [source], "", [], max_tokens=150)
        match = re.search(r"\[[\s\S]*\]", response)
        try:
            questions = json.loads(match.group()) if match else []
        except ValueError:
            questions = []
        if not isinstance(questions, list) or not questions:
            questions = re.findall(r"[^\n]*?\?", response)
        questions = [q.strip(" \n\t-*0123456789.?[]'").strip(chr(34)).strip()
                     for q in questions if isinstance(q, str) and "?" in q][:count]
        questions = [q + "?" for q in questions if len(q) >= 8]
        if not questions:
            raise RuntimeError("The base model did not produce usable questions. Try a narrower topic.")
        return [{"title": source["title"], "prompt": q, "text": source["text"][:1500],
                 "url": source["url"]} for q in questions]
    finally:
        model_lock.release()


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def log_message(self, fmt, *args):
        print("[local-ai] " + (fmt % args))

    def log_request(self, code="-", size="-"):
        # Browser status polls are expected and should not fill the terminal.
        if (self.command == "GET" and urlparse(self.path).path.startswith("/api/")
                and str(code) in ("200", "304")):
            return
        super().log_request(code, size)

    def send_json(self, code, value):
        raw = json.dumps(value).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(raw)

    def do_GET(self):
        path = urlparse(self.path).path
        if path == "/api/corpus":
            return self.send_json(200, {"count": corpus.count()})
        if path == "/api/jobs":
            return self.send_json(200, {"jobs": jobs.snapshot()})
        if path == "/api/selftalk":
            return self.send_json(200, selftalk.status())
        if path == "/api/evolution":
            return self.send_json(200, evolution.public())
        if path == "/api/learning":
            with state_lock:
                return self.send_json(200, {**learning.status(), "trainingRunning": training["running"]})
        if path == "/api/saved-candidates":
            return self.send_json(200, {"candidates": [{k:v for k,v in c.items() if k != "path"} for c in saved_candidates()]})
        if path == "/api/volunteer":
            return self.send_json(200, {"prepared": volunteer.count(), "urls": volunteer_server.urls()})
        if path == "/api/prompts":
            with state_lock:
                return self.send_json(200, {"prompts": prompt_lab.read()})
        if path == "/api/bots":
            return self.send_json(200, {"bots": bot_factory.list_bots()})
        if path == "/api/corpus/search":
            query = parse_qs(urlparse(self.path).query).get("q", [""])[0]
            return self.send_json(200, {"results": corpus.search(query, 8)})
        if path == "/api/workspace":
            with state_lock:
                data = json.loads(WORKSPACE_FILE.read_text(encoding="utf-8")) if WORKSPACE_FILE.exists() else None
            return self.send_json(200, {"data": data})
        if path == "/api/assistant":
            return self.send_json(200, assistant_tools.snapshot())
        if path == "/api/agent/status":
            try:
                ident = parse_qs(urlparse(self.path).query).get("id", [""])[0]
                return self.send_json(200, agent_tools.status(ident))
            except ValueError as exc:
                return self.send_json(404, {"error": str(exc)})
        if path == "/api/status":
            return self.send_json(200, status_data())
        if path == "/api/load-model":
            begin_model_load()
            return self.send_json(202, status_data())
        return super().do_GET()

    def do_POST(self):
        global candidate, active_version
        path = urlparse(self.path).path
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if length < 0 or length > 5_000_000:
                return self.send_json(413, {"error": "Request is too large."})
            body = json.loads(self.rfile.read(length) or b"{}")
            if path.startswith("/api/agent/"):
                try:
                    if path == "/api/agent/start":
                        if model is None or training["running"]:
                            return self.send_json(409, {"error": "Wait for Qwen to load and finish training."})
                        generate = lambda prompt, instruction, cancel: chat(
                            prompt, [], "", [], max_tokens=112, cancel=cancel, agent_instruction=instruction)
                        return self.send_json(202, agent_tools.start(body.get("task"), generate))
                    if path == "/api/agent/approve":
                        return self.send_json(200, agent_tools.decide(body.get("id"), body.get("approved")))
                    if path == "/api/agent/stop":
                        return self.send_json(200, agent_tools.stop(body.get("id")))
                    if path == "/api/agent/tool":
                        name = str(body.get("tool", ""))
                        if name not in agent_tools.READ_ONLY:
                            raise ValueError("Choose a read-only tool.")
                        return self.send_json(200, {"result": agent_tools.execute(name, body.get("argument", ""))})
                    return self.send_json(404, {"error": "Unknown tool session action."})
                except (ValueError, TypeError, OverflowError, OSError) as exc:
                    return self.send_json(400, {"error": str(exc)})
            if path == "/api/assistant":
                try:
                    return self.send_json(200, assistant_tools.action(str(body.get("action", "")), body))
                except (ValueError, TypeError, OSError) as exc:
                    return self.send_json(400, {"error": str(exc)})
            if path == "/api/selftalk/start":
                if model is None:
                    return self.send_json(409, {"error": "Wait for the local model to load."})
                if body.get("lab"):
                    options = body.get("options") or {}
                    lab_train = bool(options.get("learn") and options.get("train"))
                    if lab_train and (training["running"] or learning.status()["running"]):
                        return self.send_json(409, {"error": "Stop other training before starting lab training."})
                    step = evolution.make_session(options, evolution_generate,
                                                  make_lab_trainer() if lab_train else None)
                    return self.send_json(202, selftalk.start(body.get("topic", ""), str(body.get("rules", "")),
                                                              selftalk_generate, save_transcript, lab=step,
                                                              save_library_notes=bool(options.get("learn")),
                                                              lab_training=lab_train))
                return self.send_json(202, selftalk.start(body.get("topic", ""), str(body.get("rules", "")),
                                                          selftalk_generate, save_transcript))
            if path == "/api/selftalk/stop":
                return self.send_json(200, selftalk.stop())
            if path == "/api/jobs/stop":
                try:
                    return self.send_json(200, jobs.stop(str(body.get("id", ""))))
                except ValueError as exc:
                    return self.send_json(400, {"error": str(exc)})
            if path == "/api/evolution/action":
                try:
                    return self.send_json(200, evolution.action(body))
                except (ValueError, TypeError, OSError, KeyError) as exc:
                    return self.send_json(400, {"error": str(exc)})
            if path == "/api/learning/start":
                with state_lock:
                    if model is None or training["running"] or learning.status()["running"] or lab_training_active():
                        return self.send_json(409, {"error": "Load the model and stop other training first."})
                    minutes = max(1, min(60, int(body.get("minutes", 5))))
                    docs = list(body.get("docs", []))
                    rules = str(body.get("rules", ""))
                    include = bool(body.get("includeCorpus", True))
                    result = learning.start(minutes, lambda m, p, stop: learning_cycle(m, p, stop, rules, docs, include),
                                            blank_screen=bool(body.get("blankScreen", True)))
                return self.send_json(202, result)
            if path == "/api/learning/stop":
                return self.send_json(200, learning.stop())
            if path == "/api/prompts/draft":
                return self.send_json(200, {"drafts": draft_prompts(body.get("topic", ""), body.get("count", 3))})
            if path == "/api/prompts/approve":
                with state_lock:
                    return self.send_json(200, {"added": prompt_lab.approve(body.get("items", []))})
            if path == "/api/prompts/remove":
                with state_lock:
                    prompt_lab.remove(body.get("id", ""))
                return self.send_json(200, {"removed": True})
            if path == "/api/select-candidate":
                if learning.status()["running"] or training["running"] or lab_training_active():
                    return self.send_json(409, {"error": "Stop training before choosing a replacement."})
                chosen = next((c for c in saved_candidates() if c.get("id") == body.get("id")), None)
                if not chosen:
                    return self.send_json(404, {"error": "Saved replacement not found."})
                with state_lock:
                    candidate = chosen
                    PENDING_FILE.write_text(json.dumps(chosen, indent=2), encoding="utf-8")
                return self.send_json(200, {"selected": chosen["id"]})
            if path == "/api/collect":
                ident = jobs.collect(body.get("topics", []), min(100, max(1, int(body.get("limit", 100)))))
                return self.send_json(202, {"id": ident})
            if path == "/api/model-choice":
                return self.send_json(200, {"saved": True, "restartRequired": False})
            if path == "/api/bots":
                return self.send_json(201, create_bot(body))
            if path == "/api/roundtable":
                if model is None:
                    return self.send_json(409, {"error": "Wait for the local model to load."})
                ident = jobs.roundtable(body.get("topic", ""), body.get("rounds", 1), str(body.get("rules", "")), chat, save_transcript)
                return self.send_json(202, {"id": ident})
            if path == "/api/code/check":
                source = body.get("source", "")
                if not isinstance(source, str) or len(source) > 100000:
                    return self.send_json(400, {"error": "Invalid source length."})
                try:
                    compile(source, "<editor>", "exec", dont_inherit=True)
                    return self.send_json(200, {"valid": True})
                except (SyntaxError, ValueError, OverflowError) as exc:
                    return self.send_json(200, {"valid": False, "error": str(exc)})
            if path == "/api/workspace":
                data = body.get("data")
                if not isinstance(data, dict) or not isinstance(data.get("docs"), list):
                    return self.send_json(400, {"error": "Invalid workspace."})
                with state_lock:
                    WORKSPACE_FILE.parent.mkdir(parents=True, exist_ok=True)
                    temporary = WORKSPACE_FILE.with_suffix(".tmp")
                    temporary.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
                    temporary.replace(WORKSPACE_FILE)
                return self.send_json(200, {"saved": True})
            if path == "/api/chat":
                return self.send_json(200, chat_response(body))
            if path == "/api/train":
                if lab_training_active():
                    return self.send_json(409, {"error": "Stop self-talk lab training first."})
                minutes = max(1, min(60, int(body.get("minutes", 5))))
                docs = list(body.get("docs", []))
                with state_lock:
                    docs.extend(prompt_lab.training_docs())
                if body.get("includeCorpus", True):
                    docs.extend(corpus.training_docs())
                    docs.extend(volunteer.training_docs())
                with state_lock:
                    if model is None:
                        return self.send_json(409, {"error": "Load the base model first."})
                    if training["running"] or learning.status()["running"]:
                        return self.send_json(409, {"error": "Training is already running."})
                    candidate = None
                    training.update({"running": True, "stop": False, "steps": 0, "started": time.time(),
                                     "minutes": minutes, "error": ""})
                threading.Thread(target=train_worker,
                                 args=(docs, str(body.get("rules", "")), minutes),
                                 daemon=True).start()
                return self.send_json(202, {"started": True})
            if path == "/api/stop-training":
                if lab_training_active():
                    return self.send_json(409, {"error": "Stop self-talk to cancel lab training."})
                if learning.status()["running"]:
                    learning.stop()
                with state_lock:
                    training["stop"] = True
                return self.send_json(200, {"stopping": True})
            if path == "/api/promote":
                if learning.status()["running"] or lab_training_active():
                    return self.send_json(409, {"error": "Stop continuous learning before activating a replacement."})
                with model_lock:
                    with state_lock:
                        chosen = candidate
                    if not chosen or not Path(chosen["path"]).exists():
                        return self.send_json(409, {"error": "There is no saved replacement to promote."})
                    src = Path(chosen["path"])
                    candidate_adapter = chosen.get("adapter")
                    if candidate_adapter not in model.peft_config:
                        model.load_adapter(str(src), adapter_name=candidate_adapter, is_trainable=True)
                    temp = ADAPTER_ROOT / "active-new"
                    backup = ADAPTER_ROOT / "active-old"
                    if temp.exists():
                        shutil.rmtree(temp)
                    shutil.copytree(src, temp)
                    if backup.exists():
                        shutil.rmtree(backup)
                    if ACTIVE_DIR.exists():
                        ACTIVE_DIR.rename(backup)
                    try:
                        temp.rename(ACTIVE_DIR)
                    except Exception:
                        if backup.exists() and not ACTIVE_DIR.exists():
                            backup.rename(ACTIVE_DIR)
                        raise
                    if backup.exists():
                        archive = GENERATIONS / f"parent-{active_version.get('id','base')}"
                        if archive.exists():
                            shutil.rmtree(archive)
                        shutil.copytree(backup, archive)
                        (archive / "lineage.json").write_text(json.dumps({"id": active_version.get("id", "base"), "name": active_version.get("name", "Base model"), "archived": True}, indent=2), encoding="utf-8")
                        shutil.rmtree(backup)
                    set_state = {k: v for k, v in chosen.items() if k != "path"}
                    STATE_FILE.write_text(json.dumps({"active": set_state}, indent=2), encoding="utf-8")
                    from peft import get_peft_model_state_dict, set_peft_model_state_dict
                    if candidate_adapter:
                        set_peft_model_state_dict(model, get_peft_model_state_dict(model, adapter_name=candidate_adapter), adapter_name="active")
                        model.set_adapter("active")
                    with state_lock:
                        active_version = set_state
                        candidate = None
                        PENDING_FILE.unlink(missing_ok=True)
                return self.send_json(200, {"active": active_version})
            return self.send_json(404, {"error": "Unknown endpoint."})
        except Exception as exc:
            return self.send_json(500, {"error": f"{type(exc).__name__}: {exc}"})


if __name__ == "__main__":
    ADAPTER_ROOT.mkdir(parents=True, exist_ok=True)
    GENERATIONS.mkdir(parents=True, exist_ok=True)
    read_state()
    selftalk.recover(save_transcript)
    volunteer_server.start()
    server = ThreadingHTTPServer(("127.0.0.1", 8765), Handler)
    begin_model_load()
    if os.environ.get("LOCAL_AI_OPEN_BROWSER") == "1":
        import webbrowser
        threading.Timer(1, lambda: webbrowser.open("http://127.0.0.1:8765/")).start()
    print("Local Coding AI is on http://127.0.0.1:8765 — Ctrl+C stops it.")
    server.serve_forever()
