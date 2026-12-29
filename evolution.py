"""Reviewable workspace experiments for self-talk. Drafts never run automatically."""
from __future__ import annotations

import difflib
import hashlib
import json
import shutil
import subprocess
import threading
import time
import uuid
from pathlib import Path

import agent_tools

ROOT = Path(__file__).resolve().parent
DATA = ROOT / "data" / "evolution"
TARGETS = ("polish.css", "productivity.css", "studio.css", "polish.js", "productivity.js")
TOOLS = {"text_stats", "sort_lines", "calculate", "convert", "time", "date_add", "studio_list"}
ACTIONS = {"improve", "make_tool", "sub_ai", "use_tool", "reflect"}
LOCK = threading.RLock()


def digest(data):
    return hashlib.sha256(data).hexdigest()


def read_store():
    try:
        return json.loads((DATA / "store.json").read_text(encoding="utf-8"))
    except FileNotFoundError:
        return {"proposals": [], "tools": []}


def write_store(store):
    DATA.mkdir(parents=True, exist_ok=True)
    temp = DATA / "store.tmp"
    temp.write_text(json.dumps(store, ensure_ascii=False, indent=2), encoding="utf-8")
    temp.replace(DATA / "store.json")


def public():
    with LOCK:
        store = read_store()
        ordered = list(reversed(store["proposals"]))
        visible = ordered[:50] + [p for p in ordered[50:] if p["status"] in ("pending", "applied", "installed")]
        proposals = [{k: v for k, v in p.items() if k not in ("content", "baseHash")}
                     for p in visible]
        return {"proposals": proposals, "tools": store["tools"],
                "targets": TARGETS, "availableTools": sorted(TOOLS)}


def parse_object(raw):
    decoder = json.JSONDecoder()
    for i, char in enumerate(raw):
        if char == "{":
            try:
                obj, _ = decoder.raw_decode(raw[i:])
                if isinstance(obj, dict):
                    return obj
            except ValueError:
                pass
    raise ValueError("The model did not return a complete JSON proposal.")


def add_proposal(proposal):
    with LOCK:
        store = read_store()
        for existing in store["proposals"]:
            if existing["status"] == "pending" and existing["kind"] == proposal["kind"]:
                if proposal["kind"] == "change" and existing["target"] == proposal["target"] and existing["content"] == proposal["content"]:
                    return existing["id"]
                if proposal["kind"] == "tool" and all(existing.get(k) == proposal.get(k) for k in ("name", "tool", "prefix")):
                    return existing["id"]
        proposal.update(id=uuid.uuid4().hex, created=time.time(), status="pending")
        store["proposals"].append(proposal)
        write_store(store)
        return proposal["id"]

def run_builtin(tool, argument):
    if tool not in TOOLS:
        raise ValueError("Choose a supported local tool.")
    if tool == "studio_list":
        kind = argument.strip().lower()
        if kind not in ("tasks", "events", "projects", "words"):
            raise ValueError("Use tasks, events, projects or words.")
        path = ROOT / "data" / "workspace.json"
        workspace = json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}
        return json.dumps(workspace.get("productivity", {}).get(kind, [])[:100], ensure_ascii=False)
    return agent_tools.execute(tool, argument)

def recent_notes(topic):
    path = DATA / "notes.jsonl"
    if not path.exists():
        return ""
    with LOCK, path.open("rb") as stream:
        stream.seek(0, 2)
        stream.seek(max(0, stream.tell() - 32000))
        lines = stream.read().decode("utf-8", errors="ignore").splitlines()[-15:]
    words = set(topic.lower().split())
    ranked = []
    for line in lines:
        try:
            note = json.loads(line)
            score = len(words.intersection(str(note.get("topic", "")).lower().split()))
            if score:
                ranked.append((score, str(note.get("note", ""))[:350]))
        except (ValueError, TypeError):
            continue
    return "\n".join(note for _, note in sorted(ranked, key=lambda item: item[0], reverse=True)[:3])


def make_session(options, generate, train_candidate=None):
    options = options if isinstance(options, dict) else {}
    enabled = set(options.get("actions", [])) & ACTIONS
    target = options.get("target", "polish.css")
    if target not in TARGETS:
        raise ValueError("Choose a supported workspace file.")
    learn = bool(options.get("learn"))
    train = learn and bool(options.get("train")) and train_candidate is not None
    practice_batch = []

    def step(number, topic, recent, rules, cancel):
        context = "\n".join(t["speaker"] + ": " + t["text"][:400] for t in list(recent)[-4:])
        if number % 2 == 0:
            answer = generate("You are the second reviewer. Review the latest idea for usefulness, "
                              "accuracy and simplicity. Suggest one improvement. Do not take actions.\n"
                              "Goal: " + topic + "\nRecent turns:\n" + context, [], rules, cancel)
            return "Lab reviewer", answer[:2000]
        target_text = (ROOT / target).read_text(encoding="utf-8") if "improve" in enabled else ""
        installed = public()["tools"]
        notes = recent_notes(topic) if learn else ""
        instruction = (
            "You are a workspace planner. Decide whether to improve a UI file, create a reusable "
            "tool, ask a second reviewer, use a tool, or reflect. Return one JSON object only. "
            'Use {"action":"reflect","reason":"..."}, '
            '{"action":"improve","reason":"...","old":"exact unique text","new":"replacement"}, '
            '{"action":"make_tool","reason":"...","name":"...","tool":"text_stats","prefix":""}, '
            '{"action":"sub_ai","reason":"...","task":"specific review task"}, or '
            '{"action":"use_tool","reason":"...","tool":"text_stats","argument":"text"}. '
            "Allowed actions: " + ", ".join(sorted(enabled | {"reflect"})) + ". "
            "Available built-in tools: " + ", ".join(sorted(TOOLS)) + ". "
            "Target: " + target + ". Only propose small exact edits to the shown excerpt. "
            "Do not repeat a previous action.\nGoal: " + topic + "\nRecent turns:\n" + context +
            "\nInstalled tools: " + ", ".join(t["name"] + " (saved:" + t["id"] + ")" for t in installed[:30]) +
            "\nPrevious unverified practice notes:\n" + notes +
            "\nFile excerpt:\n" + target_text[:2800]
        )
        raw = generate(instruction, [], rules, cancel)
        if cancel.is_set():
            return "Lab planner", ""
        try:
            obj = parse_object(raw)
            action = obj.get("action", "reflect")
            reason = str(obj.get("reason", ""))[:1000]
            if action not in enabled and action != "reflect":
                raise ValueError("That action is disabled.")
            result = reason
            if action == "improve":
                old, new = obj.get("old"), obj.get("new")
                if not isinstance(old, str) or not isinstance(new, str) or not old or len(new) > 4000:
                    raise ValueError("An exact old and new text are required.")
                if target_text.count(old) != 1 or old == new:
                    raise ValueError("The original text must occur exactly once and change.")
                revised = target_text.replace(old, new, 1)
                proposal = {"kind": "change", "target": target, "reason": reason,
                            "baseHash": digest(target_text.encode()), "content": revised,
                            "diff": "".join(difflib.unified_diff(target_text.splitlines(True),
                                     revised.splitlines(True), fromfile=target, tofile=target + " (draft)"))}
                ident = add_proposal(proposal)
                result = "Change queued for review. " + reason + " · " + ident[:8]
            elif action == "make_tool":
                name = str(obj.get("name", "")).strip()[:80]
                tool = obj.get("tool")
                if not name or tool not in TOOLS:
                    raise ValueError("A name and supported built-in tool are required.")
                ident = add_proposal({"kind": "tool", "name": name, "tool": tool,
                                      "prefix": str(obj.get("prefix", ""))[:500], "reason": reason})
                result = "Reusable tool queued for review. " + reason + " · " + ident[:8]
            elif action == "sub_ai":
                task = str(obj.get("task", ""))[:800] or topic
                reply = generate("You are a separate reviewer role using the same local model. "
                                 "Give a concise answer to this task. Do not take actions.\n" +
                                 task + "\nContext:\n" + context, [], rules, cancel)
                result = "Reviewer role: " + reply[:1400]
            elif action == "use_tool":
                tool = obj.get("tool")
                argument = str(obj.get("argument", ""))[:2000]
                if isinstance(tool, str) and tool.startswith("saved:"):
                    result = tool + ": " + action_saved(tool[6:], argument)[:1500]
                else:
                    result = str(tool) + ": " + str(run_builtin(tool, argument))[:1500]
            elif action != "reflect":
                raise ValueError("Unknown action.")
            text = action + " · " + result
        except (ValueError, TypeError, OSError) as exc:
            text = "No action taken · " + str(exc) + "\n" + raw[:700]
        if learn and not cancel.is_set() and not text.startswith("No action taken"):
            with LOCK:
                DATA.mkdir(parents=True, exist_ok=True)
                with (DATA / "notes.jsonl").open("a", encoding="utf-8") as stream:
                    stream.write(json.dumps({"time": time.time(), "topic": topic, "note": text[:2000],
                                             "unverified": True}, ensure_ascii=False) + "\n")
            if train:
                practice_batch.append({"title": "Workspace practice · " + topic[:100], "text": text[:2000],
                                       "generated": True})
                if len(practice_batch) >= 4:
                    try:
                        report = train_candidate(list(practice_batch), rules, cancel)
                        text += "\n" + report
                    except Exception as exc:
                        text += "\nTraining paused · " + str(exc)
                    practice_batch.clear()
        return "Lab planner", text

    return step


def action_saved(ident, input_text):
    with LOCK:
        tool = next((t for t in read_store()["tools"] if t["id"] == ident), None)
    if not tool:
        raise ValueError("Tool not found.")
    return str(run_builtin(tool["tool"], tool.get("prefix", "") + input_text))[:4000]

def action(request):
    verb = request.get("action")
    if verb == "run":
        return {"result": action_saved(request.get("id"), str(request.get("input", ""))[:2000])}
    with LOCK:
        store = read_store()
        proposal = next((p for p in store["proposals"] if p["id"] == request.get("id")), None)
        if not proposal:
            raise ValueError("Proposal not found.")
        if verb == "reject" and proposal["status"] == "pending":
            proposal["status"] = "rejected"
        elif verb == "approve" and proposal["status"] == "pending":
            if proposal["kind"] == "tool":
                store["tools"].append({"id": proposal["id"], "name": proposal["name"],
                                       "tool": proposal["tool"], "prefix": proposal["prefix"]})
                proposal["status"] = "installed"
            elif proposal["kind"] == "change":
                target = proposal["target"]
                if target not in TARGETS:
                    raise ValueError("Unsupported target.")
                path = ROOT / target
                original = path.read_bytes()
                # Text files are normalized to LF when proposals are created.
                normalized = original.decode("utf-8").replace("\r\n", "\n").encode()
                if digest(normalized) != proposal["baseHash"]:
                    raise ValueError("The file changed since this draft was made. Create a new draft.")
                if path.suffix == ".js":
                    node = shutil.which("node")
                    if not node:
                        raise ValueError("Node.js is needed to check JavaScript syntax before applying this edit.")
                    check = subprocess.run([node, "--check"], input=proposal["content"], encoding="utf-8",
                                           capture_output=True, timeout=15)
                    if check.returncode:
                        raise ValueError("JavaScript syntax check failed. The original file was kept.")
                DATA.mkdir(parents=True, exist_ok=True)
                (DATA / (proposal["id"] + ".backup")).write_bytes(original)
                content = proposal["content"].encode("utf-8")
                temp = path.with_suffix(path.suffix + ".lab-tmp")
                temp.write_bytes(content)
                temp.replace(path)
                proposal.update(status="applied", appliedHash=digest(content))
            else:
                raise ValueError("Unknown proposal type.")
        elif verb == "rollback" and proposal["status"] == "applied":
            target = proposal["target"]
            if target not in TARGETS:
                raise ValueError("Unsupported target.")
            path = ROOT / target
            if digest(path.read_bytes()) != proposal.get("appliedHash"):
                raise ValueError("The file changed again. Restore the backup manually.")
            backup = (DATA / (proposal["id"] + ".backup")).read_bytes()
            temp = path.with_suffix(path.suffix + ".lab-tmp")
            temp.write_bytes(backup)
            temp.replace(path)
            proposal["status"] = "rolled back"
        elif verb == "remove_tool":
            store["tools"] = [t for t in store["tools"] if t["id"] != proposal["id"]]
            proposal["status"] = "removed"
        else:
            raise ValueError("Action is unavailable for this proposal.")
        write_store(store)
        return {"ok": True}
