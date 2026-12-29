"""Store reviewed, model-drafted training examples locally."""
import json
import time
import uuid
from pathlib import Path

FILE = Path(__file__).resolve().parent / "data" / "approved-prompts.json"

def read():
    return json.loads(FILE.read_text(encoding="utf-8")) if FILE.exists() else []

def write(items):
    FILE.parent.mkdir(parents=True, exist_ok=True)
    temp = FILE.with_suffix(".tmp")
    temp.write_text(json.dumps(items, ensure_ascii=False, indent=2), encoding="utf-8")
    temp.replace(FILE)

def approve(items):
    saved = read()
    added = 0
    for item in items[:10]:
        question = str(item.get("prompt", "")).strip()[:1000]
        answer = str(item.get("text", "")).strip()[:5000]
        if len(question) < 8 or len(answer) < 20:
            continue
        if any(x["prompt"] == question for x in saved):
            continue
        saved.append({"id": uuid.uuid4().hex, "title": str(item.get("title", "Reviewed example"))[:160],
                      "prompt": question, "text": answer, "url": str(item.get("url", ""))[:1000],
                      "created": time.time(), "approved": True})
        added += 1
    write(saved)
    return added

def training_docs():
    return read()

def remove(ident):
    items = read()
    write([item for item in items if item["id"] != ident])
