"""Import the skills installed in the host's agent runtimes.

The workbench ships its own seed skills, but a user's machine usually already
has a larger SKILL.md library (DSH, agents, Claude, Codex, OpenCode). This
module scans those roots, parses the frontmatter, and mirrors every skill into
our SQLite library as an included (builtin), zero-price skill.

Imported skills keep their original license tag when one is declared; the
workbench never gates them behind a price.
"""

import hashlib
import json
import os
import re
from pathlib import Path

from . import db


# Roots are read-only sources. The first matching skill name wins; when two
# copies differ, the longer body is kept.
DEFAULT_ROOTS = [
    ("DSH 技能", ("~/.dsh/skills",)),
    ("Agent 技能", ("~/.agents/skills",)),
    ("Claude 技能", ("~/.claude/skills",)),
    ("Codex 技能", ("~/.codex/skills",)),
    ("OpenCode 技能", ("~/.config/opencode/skills",)),
    ("技能仓库", ("~/.dsh/skill-repos",)),
]

_FRONTMATTER_KEY = re.compile(r"^([A-Za-z0-9_.-]+):\s*(.*)$")


def _expand(paths) -> list[Path]:
    return [Path(os.path.expanduser(str(p))).resolve() for p in paths]


def skill_roots() -> list[tuple[str, Path]]:
    """Existing skill roots on this host, plus YCFS_SKILL_DIRS overrides."""
    roots: list[tuple[str, Path]] = []
    seen: set[str] = set()
    for label, paths in DEFAULT_ROOTS:
        for p in _expand(paths):
            if p.is_dir() and os.path.normcase(str(p)) not in seen:
                seen.add(os.path.normcase(str(p)))
                roots.append((label, p))
    extra = os.environ.get("YCFS_SKILL_DIRS", "")
    for part in extra.split(os.pathsep):
        if not part.strip():
            continue
        p = Path(part.strip()).expanduser().resolve()
        if p.is_dir() and os.path.normcase(str(p)) not in seen:
            seen.add(os.path.normcase(str(p)))
            roots.append(("自定义技能", p))
    return roots


def _clean_value(raw: str) -> str:
    text = raw.strip()
    if text in (">", "|", ">-", "|-", ">+", "|+"):
        return ""
    if text[:1] in (">", "|"):
        text = text[1:].strip()
    if len(text) >= 2 and text[0] == text[-1] and text[0] in ("'", '"'):
        text = text[1:-1]
    return re.sub(r"\s+", " ", text).strip()


def _parse_frontmatter(text: str) -> tuple[dict, str]:
    lines = text.splitlines()
    if not lines or lines[0].strip() != "---":
        return {}, text
    end = None
    for i in range(1, len(lines)):
        if lines[i].strip() in ("---", "..."):
            end = i
            break
    if end is None:
        return {}, text
    data: dict = {}
    current = None
    buffer: list[str] = []

    def flush():
        if current is not None:
            data[current] = _clean_value(" ".join(buffer))

    for line in lines[1:end]:
        if not line.strip() or line.lstrip().startswith("#"):
            continue
        top = _FRONTMATTER_KEY.match(line)
        if top and not line.startswith((" ", "\t")):
            flush()
            current = top.group(1).lower()
            buffer = [top.group(2)]
        elif current is not None:
            buffer.append(line.strip())
    flush()
    body = "\n".join(lines[end + 1:]).lstrip("\n")
    return data, body


def _meta_author(meta: str) -> str:
    m = re.search(r"(?:^|\s)author:\s*([^,]+)", meta)
    return _clean_value(m.group(1)) if m else ""


def _tags(meta: dict) -> list[str]:
    raw = meta.get("tags", "")
    tags = []
    if raw.startswith("[") and raw.endswith("]"):
        tags = [x.strip().strip("'\"") for x in raw[1:-1].split(",")]
    elif raw:
        tags = [x.strip() for x in re.split(r"[,，\s]+", raw) if x.strip()]
    tags = [t for t in tags if t][:4]
    license_id = meta.get("license", "")
    if license_id:
        short = license_id.split(".")[0].strip()
        if len(short) > 24:
            short = short[:24]
        if short and short not in tags:
            tags.append(short)
    if "本机导入" not in tags:
        tags.append("本机导入")
    return tags[:6]


def _category(path: Path, root: Path, label: str) -> str:
    if root.name == "skill-repos":
        rel = path.relative_to(root)
        if len(rel.parts) > 1:
            return rel.parts[0]
        return "技能仓库"
    return label


def _entry(path: Path, root: Path, label: str) -> dict | None:
    try:
        text = path.read_text(encoding="utf-8-sig", errors="replace")
    except OSError:
        return None
    if not text.strip():
        return None
    meta, body = _parse_frontmatter(text)
    name = _clean_value(meta.get("name", "")) or path.parent.name or path.stem
    desc = _clean_value(meta.get("description", ""))
    if not desc:
        for line in body.splitlines():
            line = line.strip()
            if line and not line.startswith("#"):
                desc = line
                break
    author = _meta_author(meta.get("metadata", "")) or _clean_value(meta.get("author", "")) or label
    digest = hashlib.sha1(name.lower().encode("utf-8")).hexdigest()[:12]
    return {
        "id": "host-" + digest,
        "name": name,
        "category": _category(path, root, label),
        "author": author,
        "tags": _tags(meta),
        "description": desc[:400],
        "body": text,
        "source": str(path),
    }


def collect() -> list[dict]:
    """Scan every host skill root and de-duplicate by skill name."""
    best: dict[str, dict] = {}
    for label, root in skill_roots():
        for path in root.rglob("SKILL.md"):
            item = _entry(path, root, label)
            if not item:
                continue
            key = item["name"].lower()
            prev = best.get(key)
            if prev is None or len(item["body"]) > len(prev["body"]):
                best[key] = item
    return sorted(best.values(), key=lambda x: x["name"].lower())


def sync(conn) -> dict:
    """Mirror host skills into the library. Idempotent."""
    items = collect()
    imported = updated = skipped = 0
    for item in items:
        tags_json = json.dumps(item["tags"], ensure_ascii=False)
        row = conn.execute(
            "SELECT id, category, author, tags, description, body FROM skills WHERE id=?",
            (item["id"],),
        ).fetchone()
        if row:
            changed = (
                row["body"] != item["body"]
                or row["description"] != item["description"]
                or row["tags"] != tags_json
                or row["category"] != item["category"]
                or row["author"] != item["author"]
            )
            if changed:
                conn.execute(
                    "UPDATE skills SET category=?, author=?, tags=?, description=?, body=?, price=0, builtin=1 WHERE id=?",
                    (
                        item["category"],
                        item["author"],
                        tags_json,
                        item["description"],
                        item["body"],
                        item["id"],
                    ),
                )
                updated += 1
            else:
                skipped += 1
            continue
        same_name = conn.execute("SELECT id FROM skills WHERE lower(name)=lower(?) LIMIT 1", (item["name"],)).fetchone()
        if same_name:
            skipped += 1
            continue
        conn.execute(
            "INSERT INTO skills(id,name,category,author,builtin,price,tags,description,body,created_at) VALUES(?,?,?,?,1,0,?,?,?,?)",
            (
                item["id"],
                item["name"],
                item["category"],
                item["author"],
                json.dumps(item["tags"], ensure_ascii=False),
                item["description"],
                item["body"],
                db.now(),
            ),
        )
        imported += 1
    conn.commit()
    return {
        "scanned": len(items),
        "imported": imported,
        "updated": updated,
        "skipped": skipped,
        "sources": [{"label": label, "path": str(root)} for label, root in skill_roots()],
    }
