import hashlib
import json
import os
import secrets
import sqlite3
from datetime import datetime, timezone
from pathlib import Path

from . import config
from .seed import SEED_LEDGER, SEED_PROMPTS, SEED_SKILLS, SEED_TASKS


def now() -> str:
    return datetime.now(timezone.utc).isoformat()


def connect() -> sqlite3.Connection:
    config.DATA_DIR.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(config.DB_PATH), timeout=30, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute("PRAGMA foreign_keys=ON")
    return conn


SCHEMA = """
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  salt TEXT NOT NULL,
  balance REAL NOT NULL DEFAULT 10.0,
  is_admin INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS auth_sessions (
  token TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL,
  title TEXT NOT NULL,
  model TEXT NOT NULL,
  compute TEXT NOT NULL DEFAULT 'local',
  agent_auto INTEGER NOT NULL DEFAULT 0,
  selected_skills TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id TEXT NOT NULL,
  role TEXT NOT NULL,
  content TEXT NOT NULL DEFAULT '',
  thinking TEXT NOT NULL DEFAULT '',
  model TEXT,
  created_at TEXT NOT NULL,
  FOREIGN KEY(session_id) REFERENCES sessions(id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS chat_runs (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL,
  user_id INTEGER NOT NULL,
  model TEXT NOT NULL,
  status TEXT NOT NULL,
  created_at TEXT NOT NULL,
  finished_at TEXT
);
CREATE TABLE IF NOT EXISTS skills (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT '通用科研工具',
  author TEXT NOT NULL DEFAULT '本地用户',
  builtin INTEGER NOT NULL DEFAULT 0,
  price REAL NOT NULL DEFAULT 0,
  tags TEXT NOT NULL DEFAULT '[]',
  description TEXT NOT NULL DEFAULT '',
  body TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS session_skills (
  session_id TEXT NOT NULL,
  skill_id TEXT NOT NULL,
  PRIMARY KEY(session_id, skill_id),
  FOREIGN KEY(session_id) REFERENCES sessions(id) ON DELETE CASCADE,
  FOREIGN KEY(skill_id) REFERENCES skills(id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS files (
  id TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL,
  session_id TEXT,
  name TEXT NOT NULL,
  path TEXT NOT NULL,
  size INTEGER NOT NULL DEFAULT 0,
  mime TEXT,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS envs (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'venv',
  langs TEXT NOT NULL DEFAULT '[]',
  path TEXT,
  status TEXT NOT NULL DEFAULT 'ready',
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS tasks (
  id TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL,
  session_id TEXT,
  name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT '待执行',
  kind TEXT NOT NULL DEFAULT 'code',
  started_at TEXT NOT NULL,
  finished_at TEXT,
  duration TEXT,
  env TEXT,
  log TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS usage_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  kind TEXT NOT NULL,
  detail TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS bit_ledger (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  kind TEXT NOT NULL,
  amount REAL NOT NULL,
  balance_after REAL NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS prompts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  scene TEXT NOT NULL,
  key TEXT NOT NULL,
  label TEXT NOT NULL,
  body TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(scene, key)
);
CREATE TABLE IF NOT EXISTS literature_projects (
  id TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL,
  name TEXT NOT NULL,
  keywords TEXT NOT NULL DEFAULT '[]',
  mode TEXT NOT NULL DEFAULT '精读',
  count INTEGER NOT NULL DEFAULT 5,
  years TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT '已完成',
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS literature_reports (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  pmid TEXT,
  title TEXT NOT NULL,
  authors TEXT NOT NULL DEFAULT '',
  journal TEXT NOT NULL DEFAULT '',
  year TEXT NOT NULL DEFAULT '',
  abstract TEXT NOT NULL DEFAULT '',
  summary TEXT NOT NULL DEFAULT '',
  methods TEXT NOT NULL DEFAULT '',
  findings TEXT NOT NULL DEFAULT '[]',
  boundary TEXT NOT NULL DEFAULT '',
  url TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  FOREIGN KEY(project_id) REFERENCES literature_projects(id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
"""


def hash_password(password: str, salt: str) -> str:
    return hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), 120_000).hex()


def verify_password(password: str, salt: str, expected: str) -> bool:
    return secrets.compare_digest(hash_password(password, salt), expected)


def create_user(conn: sqlite3.Connection, email: str, name: str, password: str, is_admin: bool = False) -> sqlite3.Row:
    salt = secrets.token_hex(16)
    cur = conn.execute(
        "INSERT INTO users(email, name, password_hash, salt, balance, is_admin, created_at) VALUES(?,?,?,?,?,?,?)",
        (email.lower(), name, hash_password(password, salt), salt, 10.0, 1 if is_admin else 0, now()),
    )
    conn.commit()
    return conn.execute("SELECT * FROM users WHERE id=?", (cur.lastrowid,)).fetchone()


def add_usage(conn: sqlite3.Connection, user_id: int, kind: str, detail: str = "") -> None:
    conn.execute(
        "INSERT INTO usage_log(user_id, kind, detail, created_at) VALUES(?,?,?,?)",
        (user_id, kind, detail, now()),
    )
    conn.commit()


def add_ledger(conn: sqlite3.Connection, user_id: int, kind: str, amount: float, note: str = "") -> float:
    row = conn.execute("SELECT balance FROM users WHERE id=?", (user_id,)).fetchone()
    balance = round(float(row["balance"]) + float(amount), 4)
    conn.execute("UPDATE users SET balance=? WHERE id=?", (balance, user_id))
    conn.execute(
        "INSERT INTO bit_ledger(user_id, kind, amount, balance_after, note, created_at) VALUES(?,?,?,?,?,?)",
        (user_id, kind, round(float(amount), 4), balance, note, now()),
    )
    conn.commit()
    return balance


def init_db() -> None:
    config.DATA_DIR.mkdir(parents=True, exist_ok=True)
    config.WORKSPACES_DIR.mkdir(parents=True, exist_ok=True)
    config.ENVS_DIR.mkdir(parents=True, exist_ok=True)
    config.UPLOADS_DIR.mkdir(parents=True, exist_ok=True)
    conn = connect()
    conn.executescript(SCHEMA)
    # Every skill is included and usable: no paid tiers, no bit pricing.
    conn.execute("UPDATE skills SET price=0 WHERE price<>0")
    # Additive migration for existing local databases.
    columns = {r["name"] for r in conn.execute("PRAGMA table_info(users)").fetchall()}
    if "is_admin" not in columns:
        conn.execute("ALTER TABLE users ADD COLUMN is_admin INTEGER NOT NULL DEFAULT 0")
        conn.commit()
    # Promote only the explicitly configured account. Never promote the demo identity.
    if config.ADMIN_EMAIL and config.ADMIN_EMAIL != "demo@local":
        conn.execute("UPDATE users SET is_admin=CASE WHEN email=? THEN 1 ELSE is_admin END WHERE email=?", (config.ADMIN_EMAIL, config.ADMIN_EMAIL))
        conn.commit()
    # Demo identity is never promoted. The bootstrap administrator must be configured explicitly.
    if not conn.execute("SELECT 1 FROM users WHERE email='demo@local'").fetchone():
        user = create_user(conn, "demo@local", "灵敏度加满", "ycfs123456")
        # replace default seed ledger
        conn.execute("DELETE FROM bit_ledger WHERE user_id=?", (user["id"],))
        conn.execute("UPDATE users SET balance=0.0 WHERE id=?", (user["id"],))
        for kind, amount, note in SEED_LEDGER:
            add_ledger(conn, user["id"], kind, amount, note)
    # skills
    if not conn.execute("SELECT 1 FROM skills LIMIT 1").fetchone():
        for s in SEED_SKILLS:
            sid = "skill-" + s["name"]
            conn.execute(
                "INSERT INTO skills(id,name,category,author,builtin,price,tags,description,body,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)",
                (
                    sid,
                    s["name"],
                    s["category"],
                    s["author"],
                    int(s.get("builtin", 0)),
                    float(s.get("price", 0)),
                    json.dumps(s.get("tags", []), ensure_ascii=False),
                    s["description"],
                    s["body"],
                    now(),
                ),
            )
    # prompts
    if not conn.execute("SELECT 1 FROM prompts LIMIT 1").fetchone():
        for p in SEED_PROMPTS:
            conn.execute(
                "INSERT INTO prompts(scene,key,label,body,updated_at) VALUES(?,?,?,?,?)",
                (p["scene"], p["key"], p["label"], p["body"], now()),
            )
    # tasks
    if not conn.execute("SELECT 1 FROM tasks LIMIT 1").fetchone():
        user = conn.execute("SELECT id FROM users WHERE email='demo@local'").fetchone()
        for name, status, kind, log in SEED_TASKS:
            conn.execute(
                "INSERT INTO tasks(id,user_id,session_id,name,status,kind,started_at,finished_at,duration,env,log) VALUES(?,?,?,?,?,?,?,?,?,?,?)",
                (
                    "task-" + secrets.token_hex(4),
                    user["id"],
                    None,
                    name,
                    status,
                    kind,
                    now(),
                    now() if status in ("成功", "失败") else None,
                    "已归档" if status in ("成功", "失败") else None,
                    "local",
                    log,
                ),
            )
    conn.commit()
    conn.close()


def get_setting(conn: sqlite3.Connection, key: str, default: str = "") -> str:
    row = conn.execute("SELECT value FROM settings WHERE key=?", (key,)).fetchone()
    return row["value"] if row else default


def set_setting(conn: sqlite3.Connection, key: str, value: str) -> None:
    conn.execute(
        "INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
        (key, value),
    )
    conn.commit()
