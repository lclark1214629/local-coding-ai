"""Download and search attributed Wikipedia extracts stored beside the app."""
import argparse
import json
import re
import sqlite3
import time
from pathlib import Path
from urllib.error import HTTPError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

DB = Path(__file__).resolve().parent / "data" / "corpus.sqlite3"
SEED_TOPICS = [
    "Python programming", "JavaScript programming", "TypeScript programming",
    "C programming language", "Java programming language", "Rust programming language",
    "HTML web development", "CSS web development", "SQL database", "data structures",
    "computer algorithms", "computer programming concepts", "functional programming",
    "object oriented programming", "software testing", "software engineering",
    "machine learning", "neural networks", "natural language processing",
    "mathematics for computing", "game programming", "computer graphics",
]
COLLECTION = [
    "category:Python (programming language)", "category:JavaScript",
    "category:Programming languages", "category:Computer programming",
    "category:Data structures", "category:Algorithms", "category:Software engineering",
    "category:Web development", "category:Machine learning", "category:Artificial neural networks",
]
ESSENTIAL_TITLES = [
    "Python (programming language)", "JavaScript", "TypeScript", "Java (programming language)",
    "C (programming language)", "C++", "Rust (programming language)", "Go (programming language)",
    "HTML", "CSS", "SQL", "JSON", "XML", "YAML", "Markdown", "Regular expression",
    "List (abstract data type)", "Array (data type)", "Linked list", "Stack (abstract data type)",
    "Queue (abstract data type)", "Hash table", "Tree (abstract data type)", "Graph (abstract data type)",
    "Data structure", "Algorithm", "Binary search algorithm", "Sorting algorithm", "Recursion (computer science)",
    "Function (computer programming)", "Variable (computer science)", "Integer (computer science)",
    "Boolean data type", "String (computer science)", "Object-oriented programming", "Functional programming",
    "Computer programming", "Programming language", "Compiler", "Interpreter (computing)",
    "Exception handling", "Software testing", "Unit testing", "Debugging", "Version control",
    "Git", "Software engineering", "Database", "Relational database", "Application programming interface",
    "HTTP", "Web application", "Web browser", "Document Object Model", "Machine learning",
    "Artificial neural network", "Transformer (deep learning architecture)", "Natural language processing",
    "Large language model", "Deep learning", "Linear algebra", "Probability", "Statistics",
    "Gradient descent", "Backpropagation", "Tokenization (lexical analysis)", "Computer graphics",
]
API = "https://en.wikipedia.org/w/api.php"
STOP = set("the a an and or of to in is are for with how what why on it as".split())

def connect():
    DB.parent.mkdir(parents=True, exist_ok=True)
    db = sqlite3.connect(DB, timeout=30)
    db.execute("PRAGMA journal_mode=WAL")
    db.execute("CREATE TABLE IF NOT EXISTS articles (id INTEGER PRIMARY KEY, title TEXT NOT NULL, text TEXT NOT NULL, url TEXT NOT NULL, updated REAL NOT NULL)")
    db.execute("CREATE VIRTUAL TABLE IF NOT EXISTS article_search USING fts5(title, text)")
    return db

def count():
    with connect() as db:
        return db.execute("SELECT count(*) FROM articles").fetchone()[0]

def search(query, limit=4):
    words = list(dict.fromkeys(w.lower() for w in re.findall(r"[^\W_]+", query, re.UNICODE)
                               if len(w) > 1 and w.lower() not in STOP))[:20]
    if not words:
        return []
    match = " OR ".join('"' + word + '"' for word in words)
    with connect() as db:
        rows = db.execute("SELECT a.title,a.text,a.url FROM article_search s JOIN articles a ON a.id=s.rowid WHERE article_search MATCH ? ORDER BY bm25(article_search, 3.0, 1.0) LIMIT ?", (match, min(12, max(1, limit)))).fetchall()
    return [{"title": t, "text": x, "url": u, "license": "CC BY-SA 4.0"} for t, x, u in rows]

def training_docs(limit=3000):
    with connect() as db:
        rows = db.execute("SELECT title,text,url FROM articles ORDER BY id LIMIT ?", (limit,)).fetchall()
    return [{"title": t, "text": x, "url": u} for t, x, u in rows]

def request_page(params):
    url = API + "?" + urlencode(params)
    for attempt in range(4):
        try:
            req = Request(url, headers={"User-Agent": "LocalCodingAI/1.0 (local educational reference collector)"})
            with urlopen(req, timeout=35) as response:
                data = json.load(response)
            if "error" in data:
                if attempt < 3 and data["error"].get("code") in ("ratelimited", "maxlag", "search-error"):
                    time.sleep(2 ** (attempt + 1))
                    continue
                raise RuntimeError(data["error"].get("info", "Wikipedia API error"))
            return data
        except HTTPError as exc:
            if exc.code not in (429, 502, 503, 504) or attempt == 3:
                raise
            time.sleep(min(20, int(exc.headers.get("Retry-After", 2 ** (attempt + 1)))))

def store_pages(pages):
    added = 0
    with connect() as db:
        for page in pages:
            ident, title, body, url = (page.get(k) for k in ("pageid", "title", "extract", "fullurl"))
            if not ident or not title or not body or not url:
                continue
            exists = db.execute("SELECT 1 FROM articles WHERE id=?", (ident,)).fetchone()
            db.execute("INSERT OR REPLACE INTO articles VALUES (?,?,?,?,?)", (ident, title, body, url, time.time()))
            db.execute("DELETE FROM article_search WHERE rowid=?", (ident,))
            db.execute("INSERT INTO article_search(rowid,title,text) VALUES (?,?,?)", (ident, title, body))
            added += int(not exists)
    return added

def download_essentials():
    added = 0
    for i in range(0, len(ESSENTIAL_TITLES), 10):
        result = request_page({"action": "query", "format": "json", "formatversion": "2",
                               "titles": "|".join(ESSENTIAL_TITLES[i:i+10]), "redirects": "1",
                               "prop": "extracts|info", "inprop": "url",
                               "exintro": "1", "explaintext": "1"})
        added += store_pages(result.get("query", {}).get("pages", []))
        time.sleep(0.8)
    return added

def download_topic(topic, limit=10, progress=lambda **kw: None):
    remaining = min(100, max(1, int(limit)))
    continuation = {}
    added = 0
    while remaining > 0:
        batch = min(10, remaining)
        params = {"action": "query", "format": "json", "formatversion": "2",
                  "prop": "extracts|info", "inprop": "url",
                  "exintro": "1", "explaintext": "1", "exchars": "4000", "redirects": "1",
                  **continuation}
        if topic.lower().startswith("category:"):
            params.update({"generator": "categorymembers", "gcmtitle": "Category:" + topic.split(":", 1)[1],
                           "gcmnamespace": "0", "gcmtype": "page", "gcmlimit": str(batch)})
        else:
            params.update({"generator": "search", "gsrsearch": topic, "gsrnamespace": "0", "gsrlimit": str(batch)})
        result = request_page(params)
        pages = result.get("query", {}).get("pages", [])
        added += store_pages(pages)
        remaining -= len(pages)
        progress(topic=topic, added=added, total=count())
        continuation = result.get("continue", {})
        if not continuation or not pages:
            break
        time.sleep(0.6)
    return added

if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--seed", action="store_true")
    parser.add_argument("--collection", action="store_true")
    parser.add_argument("--essentials", action="store_true")
    args = parser.parse_args()
    if args.essentials:
        print("Added essentials:", download_essentials(), "Total:", count(), flush=True)
    if args.seed or args.collection:
        for topic in COLLECTION if args.collection else SEED_TOPICS:
            try:
                print(topic, download_topic(topic, 100 if args.collection else 10), "new pages", flush=True)
            except Exception as exc:
                print(topic, "could not download:", exc, flush=True)
            time.sleep(0.8)
        print("Total articles:", count())
