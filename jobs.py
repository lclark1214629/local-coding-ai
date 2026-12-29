"""Background collection and seven-person discussion jobs."""
import json
import shutil
import threading
import time
import uuid
from collections import deque
from pathlib import Path

import corpus

ROOT = Path(__file__).resolve().parent
LOCK = threading.RLock()
JOBS = {}
CANCELS = {}
ROLES = ("Planner", "Researcher", "Builder", "Reviewer", "Teacher", "Skeptic", "Summarizer")

def snapshot():
    with LOCK:
        return [dict(j) for j in reversed(list(JOBS.values()))][:30]

def start(kind, worker, cancellable=False):
    ident = uuid.uuid4().hex
    with LOCK:
        if cancellable and any(j["kind"] == kind and j["state"] in ("running", "stopping") for j in JOBS.values()):
            raise ValueError("This discussion is already running.")
        JOBS[ident] = {"id": ident, "kind": kind, "state": "running", "progress": "Starting", "created": time.time()}
        if cancellable:
            CANCELS[ident] = threading.Event()
    def run():
        def update(**fields):
            with LOCK:
                JOBS[ident].update(fields)
        try:
            result = worker(ident, update)
            update(state="complete", result=result, progress="Stopped" if cancellable else "Complete")
        except Exception as exc:
            update(state="error", error=f"{type(exc).__name__}: {exc}", progress="Failed")
        finally:
            with LOCK:
                CANCELS.pop(ident, None)
    threading.Thread(target=run, daemon=True).start()
    return ident

def stop(ident):
    with LOCK:
        event = CANCELS.get(ident)
        if not event:
            raise ValueError("This job cannot be stopped.")
        JOBS[ident].update(state="stopping", progress="Stopping after the current turn")
        event.set()
        return {"ok": True}

def collect(topics, limit):
    topics = [str(t).strip()[:120] for t in topics if str(t).strip()][:10]
    if not topics:
        topics = corpus.COLLECTION
    def worker(ident, update):
        added, errors = 0, []
        for index, topic in enumerate(topics, 1):
            update(progress=f"{index}/{len(topics)} · {topic}")
            try:
                added += corpus.download_topic(topic, limit)
            except Exception as exc:
                errors.append(f"{topic}: {exc}")
            time.sleep(0.8)
        if len(errors) == len(topics):
            raise RuntimeError("; ".join(errors))
        return {"added": added, "total": corpus.count(), "warnings": errors}
    return start("corpus", worker)

def roundtable(topic, rounds, rules, chat, save_transcript):
    topic = str(topic).strip()[:1000]
    if not topic:
        raise ValueError("Enter a discussion topic.")
    def worker(ident, update):
        with LOCK:
            cancel = CANCELS[ident]
        turns = deque(maxlen=100)
        folder = ROOT / "data" / "roundtables"
        folder.mkdir(parents=True, exist_ok=True)
        round_number = 0
        refs = corpus.search(topic, 3)
        with (folder / (ident + ".jsonl")).open("a", encoding="utf-8", buffering=1) as log:
            while not cancel.is_set():
                round_number += 1
                for role in ROLES:
                    if cancel.is_set():
                        break
                    if shutil.disk_usage(folder).free < 512 * 1024**2:
                        raise RuntimeError("Stopped because the drive has less than 512 MB free.")
                    update(progress=f"Round {round_number} · {role}")
                    context = [{"role": "ai", "text": f"{t['role']}: {t['text']}"} for t in list(turns)[-6:]]
                    prompt = (f"Round-table topic: {topic}\nYou are the {role}. Respond briefly to the topic and "
                              "the previous speakers. Add one useful point, and flag uncertainty.")
                    answer = chat(prompt, refs, rules, context, max_tokens=48, cancel=cancel)
                    if cancel.is_set():
                        break
                    turn = {"round": round_number, "role": role, "text": answer}
                    turns.append(turn)
                    log.write(json.dumps(turn, ensure_ascii=False) + "\n")
                    update(recent=list(turns)[-12:], topic=topic)
        transcript = "\n\n".join(f"Round {t['round']} · {t['role']}: {t['text']}" for t in turns)
        if transcript:
            save_transcript({"id": "roundtable-" + ident, "title": "Round table · " + topic[:120],
                             "text": transcript + "\nFull log: data/roundtables/" + ident + ".jsonl",
                             "url": "", "generated": True})
        return {"topic": topic, "turns": list(turns), "saved": True}
    return start("roundtable", worker, cancellable=True)
