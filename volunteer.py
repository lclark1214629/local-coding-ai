"""Public Wikipedia example preparation for voluntary household browsers."""
import time
import uuid

import corpus

def connect():
    db = corpus.connect()
    db.execute("CREATE TABLE IF NOT EXISTS prepared (article_id INTEGER PRIMARY KEY, title TEXT NOT NULL, text TEXT NOT NULL, url TEXT NOT NULL)")
    db.execute("CREATE TABLE IF NOT EXISTS volunteer_leases (article_id INTEGER PRIMARY KEY, token TEXT NOT NULL, expires REAL NOT NULL)")
    return db

def count():
    with connect() as db:
        return db.execute("SELECT count(*) FROM prepared").fetchone()[0]

def training_docs():
    with connect() as db:
        rows = db.execute("SELECT title,text,url FROM prepared ORDER BY article_id LIMIT 3000").fetchall()
    return [{"title": title + " (short explanation)", "text": text, "url": url} for title, text, url in rows]

def claim(limit):
    limit = min(1500, max(1, int(limit)))
    token = uuid.uuid4().hex
    with connect() as db:
        db.execute("BEGIN IMMEDIATE")
        db.execute("DELETE FROM volunteer_leases WHERE expires < ?", (time.time(),))
        rows = db.execute("SELECT a.id,a.title,substr(a.text,1,4000) FROM articles a LEFT JOIN prepared p ON p.article_id=a.id "
                          "LEFT JOIN volunteer_leases l ON l.article_id=a.id WHERE p.article_id IS NULL "
                          "AND l.article_id IS NULL ORDER BY a.id LIMIT ?", (limit,)).fetchall()
        db.executemany("INSERT INTO volunteer_leases VALUES (?,?,?)",
                       [(row[0], token, time.time() + 180) for row in rows])
    return {"token": token, "articles": [{"id": i, "title": t, "text": x} for i, t, x in rows]}

def submit(token, examples):
    if not isinstance(examples, list) or len(examples) > 100:
        raise ValueError("Submit at most 100 examples at a time.")
    added = 0
    with connect() as db:
        db.execute("BEGIN IMMEDIATE")
        for item in examples:
            ident, excerpt = int(item["id"]), str(item["text"]).strip()
            row = db.execute("SELECT a.title,a.text,a.url FROM articles a JOIN volunteer_leases l ON l.article_id=a.id "
                             "WHERE a.id=? AND l.token=? AND l.expires>=?", (ident, token, time.time())).fetchone()
            if not row:
                continue
            title, source, url = row
            if not excerpt or len(excerpt) > 1600 or excerpt not in source:
                continue
            db.execute("INSERT OR REPLACE INTO prepared VALUES (?,?,?,?)", (ident, title, excerpt, url))
            db.execute("DELETE FROM volunteer_leases WHERE article_id=?", (ident,))
            added += 1
    return {"added": added}
