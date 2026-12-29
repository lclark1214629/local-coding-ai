"""Standalone command-line bot created by Local Coding AI."""
import json
from pathlib import Path
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parent
CONFIG = json.loads((ROOT / "config.json").read_text(encoding="utf-8"))
DATA = ROOT / "items.json"

def save(items):
    DATA.write_text(json.dumps(items, ensure_ascii=False, indent=2), encoding="utf-8")

def main():
    items = json.loads(DATA.read_text(encoding="utf-8")) if DATA.exists() else []
    history = []
    kind = CONFIG["kind"]
    print(CONFIG["name"] + " — type /help or /quit")
    while True:
        try:
            line = input("> ").strip()
        except (EOFError, KeyboardInterrupt):
            break
        if not line:
            continue
        if line == "/quit":
            break
        if line == "/help":
            print({"chat": "Type a message. Start Local Coding AI first.",
                   "tasks": "/add task, /list, /done number",
                   "flashcards": "/add question | answer, /list, /quiz",
                   "words": "Type text to count words and characters."}[kind])
        elif kind == "words":
            print(f"{len(line.split())} words, {len(line)} characters")
        elif kind in ("tasks", "flashcards") and line.startswith("/add "):
            value = line[5:].strip()
            if kind == "flashcards":
                parts = [p.strip() for p in value.split("|", 1)]
                if len(parts) != 2 or not all(parts):
                    print("Use /add question | answer")
                    continue
                items.append({"question": parts[0], "answer": parts[1]})
            elif value:
                items.append({"task": value, "done": False})
            save(items)
            print("Saved.")
        elif kind in ("tasks", "flashcards") and line == "/list":
            for i, item in enumerate(items, 1):
                print(i, item)
            if not items:
                print("Nothing saved yet.")
        elif kind == "tasks" and line.startswith("/done "):
            try:
                i = int(line[6:]) - 1
                if i < 0 or i >= len(items):
                    raise ValueError()
                items[i]["done"] = True
                save(items)
                print("Marked done.")
            except ValueError:
                print("Use a number from /list.")
        elif kind == "flashcards" and line == "/quiz":
            for item in items:
                print(item["question"])
                input("Press Enter to reveal ")
                print(item["answer"])
            if not items:
                print("Add a flashcard first.")
        elif kind == "chat":
            body = json.dumps({"question": line, "rules": CONFIG["instructions"],
                               "references": [], "history": history[-6:]}).encode()
            try:
                req = Request("http://127.0.0.1:8765/api/chat", data=body,
                              headers={"Content-Type": "application/json"})
                with urlopen(req, timeout=180) as response:
                    answer = json.load(response)["answer"]
                    print(answer)
                    history.extend([{"role": "user", "text": line}, {"role": "ai", "text": answer}])
            except Exception as exc:
                print("Start Local Coding AI and wait for the model to load:", exc)
        else:
            print("Type /help for commands.")

if __name__ == "__main__":
    main()
