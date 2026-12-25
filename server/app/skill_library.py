"""Bundled bioinformatics skill library.

The workbench ships the full 2436-skill library captured from the public
library during reverse engineering. It lives in ``app/data/skills_library.json.gz``
and is mirrored into SQLite on first start. Every skill is included and free.
"""

import gzip
import json
from datetime import datetime, timezone
from pathlib import Path

from .seed import SEED_SKILLS

LIBRARY_PATH = Path(__file__).resolve().parent / "data" / "skills_library.json.gz"
LIBRARY_VERSION = "ycfs-2436-v1"
LIBRARY_SIZE = 2436

_library_cache: list[dict] | None = None


def load_library() -> list[dict]:
    global _library_cache
    if _library_cache is None:
        with gzip.open(LIBRARY_PATH, "rt", encoding="utf-8") as f:
            _library_cache = json.load(f)
    return _library_cache


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def sync(conn) -> dict:
    """Clean legacy local imports/seeds and mirror the bundled library."""
    conn.execute("DELETE FROM skills WHERE id LIKE 'host-%'")
    for s in SEED_SKILLS:
        conn.execute("DELETE FROM skills WHERE id=?", ("skill-" + s["name"],))

    row = conn.execute("SELECT value FROM settings WHERE key='skills_library_version'").fetchone()
    if row and row["value"] == LIBRARY_VERSION:
        count = conn.execute("SELECT COUNT(*) AS n FROM skills WHERE id LIKE 'ycfs-%'").fetchone()["n"]
        if count == LIBRARY_SIZE:
            return {"version": LIBRARY_VERSION, "count": count, "skipped": True}

    library = load_library()
    inserted = updated = 0
    for s in library:
        tags = json.dumps(s.get("tags", []), ensure_ascii=False)
        row = conn.execute("SELECT name, category, tags, description, body, author, builtin, price FROM skills WHERE id=?", (s["id"],)).fetchone()
        if row:
            if (
                row["name"] != s["name"]
                or row["category"] != s["category"]
                or row["tags"] != tags
                or row["description"] != s["description"]
                or row["body"] != s["body"]
                or row["author"] != s["author"]
                or row["builtin"] != 1
                or row["price"] != 0
            ):
                conn.execute(
                    "UPDATE skills SET name=?, category=?, tags=?, description=?, body=?, author=?, builtin=1, price=0 WHERE id=?",
                    (s["name"], s["category"], tags, s["description"], s["body"], s["author"], s["id"]),
                )
                updated += 1
            continue
        conn.execute(
            "INSERT INTO skills(id,name,category,author,builtin,price,tags,description,body,created_at) VALUES(?,?,?,?,1,0,?,?,?,?)",
            (s["id"], s["name"], s["category"], s["author"], tags, s["description"], s["body"], _now()),
        )
        inserted += 1
    conn.execute(
        "INSERT INTO settings(key,value) VALUES('skills_library_version',?) "
        "ON CONFLICT(key) DO UPDATE SET value=excluded.value",
        (LIBRARY_VERSION,),
    )
    return {"version": LIBRARY_VERSION, "count": len(library), "inserted": inserted, "updated": updated, "skipped": False}
