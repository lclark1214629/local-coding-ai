"""Create local bots from working templates."""
import json
import re
import shutil
import uuid
from pathlib import Path

ROOT = Path(__file__).resolve().parent
BOTS = ROOT / "bots"
KINDS = ("chat", "tasks", "flashcards", "words")

def create(name, description, kind="auto"):
    name = str(name).strip()[:80] or "My bot"
    description = str(description).strip()[:1500]
    if kind == "auto":
        text = (name + " " + description).lower()
        kind = ("flashcards" if any(w in text for w in ("flashcard", "quiz", "study")) else
                "tasks" if any(w in text for w in ("task", "todo", "to-do", "checklist")) else
                "words" if any(w in text for w in ("word count", "count words", "text counter")) else "chat")
    if kind not in KINDS:
        raise ValueError("Choose a supported bot type.")
    slug = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")[:48] or "bot"
    folder = BOTS / (slug + "-" + uuid.uuid4().hex[:6])
    folder.mkdir(parents=True)
    config = {"name": name, "kind": kind, "instructions": description or "Be helpful and concise."}
    (folder / "config.json").write_text(json.dumps(config, ensure_ascii=False, indent=2), encoding="utf-8")
    shutil.copyfile(ROOT / "bot_runner.py", folder / "bot.py")
    (folder / "start-bot.bat").write_text(
        '@echo off\ncd /d "%~dp0"\n"..\\..\\.venv\\Scripts\\python.exe" bot.py\npause\n',
        encoding="ascii")
    return {**config, "folder": str(folder.relative_to(ROOT))}

def list_bots():
    if not BOTS.exists():
        return []
    result = []
    for file in sorted(BOTS.glob("*/config.json")):
        try:
            result.append({**json.loads(file.read_text(encoding="utf-8")), "folder": str(file.parent.relative_to(ROOT))})
        except (ValueError, OSError):
            continue
    return result
