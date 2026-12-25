import os
import sys
from pathlib import Path

FROZEN = bool(getattr(sys, "frozen", False))
if FROZEN:
    BASE_DIR = Path(getattr(sys, "_MEIPASS", Path(sys.executable).parent))
    WEB_DIST = BASE_DIR / "web" / "dist"
    _default_data = Path(os.environ.get("LOCALAPPDATA", str(Path.home()))) / "YcfsWorkbench" / "data"
else:
    BASE_DIR = Path(__file__).resolve().parent.parent  # server/
    WEB_DIST = BASE_DIR.parent / "web" / "dist"
    _default_data = BASE_DIR / "data"
DATA_DIR = Path(os.environ.get("YCFS_DATA_DIR", str(_default_data))).resolve()
DB_PATH = DATA_DIR / "app.db"
WORKSPACES_DIR = DATA_DIR / "workspaces"
ENVS_DIR = DATA_DIR / "envs"
UPLOADS_DIR = DATA_DIR / "uploads"

MAGPIE_BASE_URL = os.environ.get("MAGPIE_BASE_URL", "http://127.0.0.1:3425/v1").rstrip("/")
MAGPIE_API_KEY = os.environ.get("MAGPIE_GATEWAY_KEY", "magpie")
MAGPIE_MODEL = os.environ.get("MAGPIE_MODEL", "group/smart-split")
PUBMED_EMAIL = os.environ.get("PUBMED_EMAIL", "ycfs-replica@example.com")
PUBMED_TOOL = os.environ.get("PUBMED_TOOL", "ycfs-replica")
ADMIN_EMAIL = os.environ.get("YCFS_ADMIN_EMAIL", "").strip().lower()

APP_NAME = "灵敏度加满的工作台"
APP_VERSION = "0.1.0"

DEFAULT_MODELS = [
    {"id": "group/smart-split", "label": "group/smart-split · Magpie 路由组", "owned_by": "magpie"},
    {"id": "subq/subq-snap-1.3", "label": "subq/subq-snap-1.3", "owned_by": "magpie"},
    {"id": "subq/subq-savant-1.5", "label": "subq/subq-savant-1.5", "owned_by": "magpie"},
    {"id": "penguin/gemini-4-argon", "label": "penguin/gemini-4-argon", "owned_by": "magpie"},
]

COMPUTES = [
    {"id": "local", "label": "本机 Python/R", "note": "Windows / Linux 通用 · 子进程执行"},
    {"id": "venv", "label": "本机 venv 环境", "note": "在「环境」页创建并切换"},
]
