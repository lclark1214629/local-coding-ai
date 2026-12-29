"""Local assistant tools. All persistent data lives beside the application."""
from __future__ import annotations

import ast
import json
import math
import operator
import os
import re
from pathlib import Path
import subprocess
import threading
import time
import uuid

ROOT = Path(__file__).resolve().parent
DATA = ROOT / "data"
STORE = DATA / "assistant-tools.json"
DOCUMENTS = DATA / "documents"
LOCK = threading.RLock()
APPS = {"notepad": "notepad.exe", "calculator": "calc.exe"}
TEXT_EXTENSIONS = {".txt", ".md", ".py", ".js", ".html", ".css", ".csv", ".json"}


def read_store():
    if not STORE.exists():
        return {"preferences": [], "notes": [], "reminders": []}
    data = json.loads(STORE.read_text(encoding="utf-8"))
    for key in ("preferences", "notes", "reminders"):
        data.setdefault(key, [])
    return data


def write_store(data):
    DATA.mkdir(parents=True, exist_ok=True)
    temp = STORE.with_suffix(".tmp")
    temp.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
    temp.replace(STORE)


def required(value, label, limit):
    value = str(value or "").strip()
    if not value or len(value) > limit:
        raise ValueError(f"{label} must contain 1 to {limit} characters.")
    return value


def snapshot():
    with LOCK:
        return {**read_store(), "apps": list(APPS), "capabilities": {"saveModels": True}}


def calculate(expression):
    expression = required(expression, "Expression", 120)
    ops = {ast.Add: operator.add, ast.Sub: operator.sub, ast.Mult: operator.mul,
           ast.Div: operator.truediv, ast.FloorDiv: operator.floordiv,
           ast.Mod: operator.mod}
    def evaluate(node, depth=0):
        if depth > 16:
            raise ValueError("Expression is too complex.")
        if isinstance(node, ast.Constant) and type(node.value) in (int, float):
            result = node.value
        elif isinstance(node, ast.UnaryOp) and isinstance(node.op, (ast.UAdd, ast.USub)):
            result = evaluate(node.operand, depth + 1) * (-1 if isinstance(node.op, ast.USub) else 1)
        elif isinstance(node, ast.BinOp) and type(node.op) in ops:
            result = ops[type(node.op)](evaluate(node.left, depth + 1), evaluate(node.right, depth + 1))
        else:
            raise ValueError("Use numbers and +, -, *, /, // or %.")
        if not math.isfinite(result) or abs(result) > 1e15:
            raise ValueError("Result is too large.")
        return result
    try:
        return evaluate(ast.parse(expression, mode="eval").body)
    except (SyntaxError, ZeroDivisionError, OverflowError) as exc:
        raise ValueError("Invalid arithmetic expression.") from exc


def action(name, body):
    if name == "save-model":
        filename = required(body.get("filename"), "Filename", 100)
        if not re.fullmatch(r"[\w .-]+\.(?:obj|stl)", filename, re.I):
            raise ValueError("Choose an OBJ or STL filename.")
        content = required(body.get("content"), "Model", 4_500_000)
        folder = ROOT / "generated-models"
        folder.mkdir(parents=True, exist_ok=True)
        target = folder / (uuid.uuid4().hex[:12] + "-" + filename)
        target.write_text(content + "\n", encoding="utf-8")
        return {"saved": str(target)}
    if name == "calculate":
        return {"result": calculate(body.get("expression"))}
    if name == "open":
        app = str(body.get("app", "")).lower()
        if app not in APPS or body.get("confirmed") is not True:
            raise ValueError("Choose and confirm an approved app.")
        executable = Path(os.environ.get("WINDIR", r"C:\Windows")) / "System32" / APPS[app]
        if not executable.is_file():
            raise ValueError("This app is unavailable on this computer.")
        subprocess.Popen([str(executable)], close_fds=True)
        return {"opened": app}
    if name == "search":
        query = required(body.get("query"), "Search", 200).lower()
        with LOCK:
            notes = read_store()["notes"]
        results = [{"title": n["title"], "text": n["text"][:1200], "kind": "note"}
                   for n in notes if query in (n["title"] + " " + n["text"]).lower()]
        workspace = DATA / "workspace.json"
        if workspace.exists():
            docs = json.loads(workspace.read_text(encoding="utf-8")).get("docs", [])
            results.extend({"title": str(d.get("title", "")), "text": str(d.get("text", ""))[:1200], "kind": "library"}
                           for d in docs if isinstance(d, dict) and query in
                           (str(d.get("title", "")) + " " + str(d.get("text", ""))).lower())
        if DOCUMENTS.exists():
            for path in list(DOCUMENTS.iterdir())[:500]:
                if path.is_file() and not path.is_symlink() and path.suffix.lower() in TEXT_EXTENSIONS and path.stat().st_size <= 500000:
                    text = path.read_text(encoding="utf-8", errors="replace")
                    if query in (path.name + " " + text).lower():
                        results.append({"title": path.name, "text": text[:1200], "kind": "document"})
        return {"results": results[:30]}
    if name == "import":
        title = required(body.get("title"), "Filename", 100)
        text = required(body.get("text"), "Document", 250000)
        suffix = Path(title).suffix.lower()
        if suffix not in TEXT_EXTENSIONS:
            raise ValueError("Import a text or code file.")
        DOCUMENTS.mkdir(parents=True, exist_ok=True)
        filename = uuid.uuid4().hex[:12] + "-" + Path(title).stem[:60].replace("/", "_").replace("\\", "_") + suffix
        (DOCUMENTS / filename).write_text(text, encoding="utf-8")
        return {"imported": filename}
    with LOCK:
        data = read_store()
        if name == "remember":
            value = required(body.get("text"), "Preference", 1000)
            if value not in data["preferences"]:
                data["preferences"].append(value)
        elif name == "forget":
            value = required(body.get("text"), "Preference", 1000)
            data["preferences"] = [p for p in data["preferences"] if p != value]
        elif name == "cancel-reminder":
            ident = required(body.get("id"), "Reminder", 80)
            data["reminders"] = [r for r in data["reminders"] if r["id"] != ident]
        elif name == "note":
            title = required(body.get("title"), "Title", 120)
            text = required(body.get("text"), "Note", 100000)
            data["notes"].append({"id": uuid.uuid4().hex, "title": title, "text": text, "created": time.time()})
        elif name == "remind":
            text = required(body.get("text"), "Reminder", 500)
            seconds = int(body.get("seconds", 0))
            if not 1 <= seconds <= 31536000:
                raise ValueError("Choose a time between one second and one year.")
            data["reminders"].append({"id": uuid.uuid4().hex, "text": text, "due": time.time() + seconds, "delivered": False})
        elif name == "check":
            due = [r for r in data["reminders"] if not r["delivered"] and r["due"] <= time.time()]
            for reminder in due:
                reminder["delivered"] = True
            if due:
                write_store(data)
            return {"due": due}
        else:
            raise ValueError("Unknown assistant tool.")
        write_store(data)
        return {"saved": True}
