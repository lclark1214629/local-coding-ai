"""Continuous, user-controlled discussion between two copies of the local model."""
from collections import deque
import json
import shutil
import threading
import time
import uuid
from pathlib import Path

import corpus
import learning

ROOT = Path(__file__).resolve().parent
FOLDER = ROOT / "data" / "selftalk"
LOCK = threading.RLock()
STOP = threading.Event()
STATE = {"running": False, "stopping": False, "turns": 0, "recent": [], "error": ""}

def status():
    with LOCK:
        return {**STATE, "recent": list(STATE["recent"])}

def phase(label):
    with LOCK:
        STATE["phase"] = label

def write_meta(path, data):
    temp = path.with_suffix(".tmp")
    temp.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
    temp.replace(path)

def save_library(ident, topic, turns, save_transcript, label):
    if not turns:
        return
    excerpt = "\n\n".join(f"{t['speaker']}: {t['text']}" for t in turns)
    save_transcript({"id": "selftalk-" + ident, "title": "Self-talk · " + topic[:100],
                     "text": excerpt + f"\n\n{label}. Full log: data/selftalk/{ident}.jsonl",
                     "url": "", "generated": True})

def recover(save_transcript):
    FOLDER.mkdir(parents=True, exist_ok=True)
    for meta_path in FOLDER.glob("*.json"):
        try:
            meta = json.loads(meta_path.read_text(encoding="utf-8"))
            if meta.get("state") != "running":
                continue
            log = FOLDER / (meta["id"] + ".jsonl")
            recent = deque(maxlen=16)
            if log.exists():
                with log.open(encoding="utf-8") as stream:
                    for line in stream:
                        try:
                            recent.append(json.loads(line))
                        except ValueError:
                            pass
            if meta.get("saveLibrary", True):
                save_library(meta["id"], meta["topic"], recent, save_transcript, "Discussion interrupted")
            meta["state"] = "interrupted"
            write_meta(meta_path, meta)
        except (OSError, ValueError, KeyError):
            continue

def start(topic, rules, generate, save_transcript, lab=None, save_library_notes=True, lab_training=False):
    topic = str(topic).strip()[:1000]
    if not topic:
        raise ValueError("Enter a topic or planning goal.")
    with LOCK:
        if STATE["running"]:
            raise RuntimeError("A self-talk session is already running.")
        FOLDER.mkdir(parents=True, exist_ok=True)
        ident = uuid.uuid4().hex
        STOP.clear()
        STATE.clear()
        STATE.update(running=True, stopping=False, id=ident, topic=topic, turns=0,
                     recent=[], error="", lab=bool(lab), labTrain=lab_training, phase="", awake=False, awakeWarning="",
                     log=f"data/selftalk/{ident}.jsonl")
        meta_path = FOLDER / (ident + ".json")
        log_path = FOLDER / (ident + ".jsonl")
        meta = {"id": ident, "topic": topic, "state": "running", "started": time.time(),
                "saveLibrary": save_library_notes, "lab": bool(lab)}
        write_meta(meta_path, meta)

    def run():
        recent = deque(maxlen=16)
        error = ""
        awake = False
        try:
            try:
                learning.keep_awake(True)
                awake = True
                with LOCK:
                    STATE["awake"] = True
            except Exception as exc:
                with LOCK:
                    STATE["awakeWarning"] = str(exc)
            refs = corpus.search(topic, 3)
            with log_path.open("a", encoding="utf-8", buffering=1) as log:
                while not STOP.is_set():
                    if shutil.disk_usage(FOLDER).free < 512 * 1024**2:
                        raise RuntimeError("Stopped because the drive has less than 512 MB free.")
                    with LOCK:
                        number = STATE["turns"] + 1
                    speaker = "Copy A" if number % 2 else "Copy B"
                    role = ("Propose a practical plan and the next useful step." if number % 2
                            else "Review the plan, identify gaps, and suggest improvements.")
                    context = "\n".join(f"{t['speaker']}: {t['text']}" for t in list(recent)[-6:])
                    prompt = (f"Planning goal: {topic}\nYou are {speaker}. {role} "
                              "Discuss only. Do not run actions. Keep your turn short.\n"
                              f"Recent discussion:\n{context or '(No previous turns.)'}")
                    if lab:
                        speaker, answer = lab(number, topic, recent, rules, STOP)
                    else:
                        answer = generate(prompt, refs, rules, STOP)
                    if STOP.is_set():
                        break
                    turn = {"number": number, "speaker": speaker, "text": answer, "time": time.time()}
                    log.write(json.dumps(turn, ensure_ascii=False) + "\n")
                    log.flush()
                    recent.append(turn)
                    with LOCK:
                        STATE["turns"] = number
                        STATE["recent"] = list(recent)[-12:]
                    STOP.wait(2)
        except Exception as exc:
            error = f"{type(exc).__name__}: {exc}"
        finally:
            if awake:
                try:
                    learning.keep_awake(False)
                except Exception as exc:
                    error = error or f"Could not release the awake request: {exc}"
            try:
                if save_library_notes:
                    save_library(ident, topic, recent, save_transcript, "Latest AI-generated turns; verify before use")
            except Exception as exc:
                error = error or f"Could not save library note: {exc}"
            try:
                meta.update(state="error" if error else "stopped", ended=time.time(), error=error)
                write_meta(meta_path, meta)
            except OSError as exc:
                error = error or str(exc)
            with LOCK:
                STATE.update(running=False, stopping=False, awake=False, error=error)
    threading.Thread(target=run, daemon=True).start()
    return status()

def stop():
    with LOCK:
        if STATE["running"]:
            STATE["stopping"] = True
            STOP.set()
        return status()
