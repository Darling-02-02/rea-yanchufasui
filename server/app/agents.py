"""Multi-agent adapters.

Each agent is a CLI that can run a prompt non-interactively. The adapters never
write to the desktop DSH home: DSH runs with an isolated DSH_HOME under our data
dir. To make that isolated home usable, the user's existing DSH model config and
credentials are copied in read-only (see ``_bootstrap_dsh_home``).
"""

import asyncio
import os
import re
import shutil
import time
from pathlib import Path
from typing import AsyncIterator

from . import config


AGENT_DEFS = {
    "dsh": {
        "label": "DeepSeek Harness",
        "bin": "dsh",
        "args": ["headless", "--approval-policy", "never"],
        "hint": "dsh headless（隔离 DSH_HOME，只读复用本机模型配置）",
        "stdin": True,
    },
    "codex": {
        "label": "Codex",
        "bin": "codex",
        "args": ["exec", "--skip-git-repo-check", "--dangerously-bypass-approvals-and-sandbox"],
        "hint": "codex exec（工作目录为独立会话目录）",
        "stdin": False,
    },
    "claude": {
        "label": "Claude",
        "bin": "claude",
        "args": ["-p", "--permission-mode", "bypassPermissions"],
        "hint": "claude -p（工作目录为独立会话目录）",
        "stdin": False,
    },
    "opencode": {
        "label": "OpenCode",
        "bin": "opencode",
        "args": ["run"],
        "hint": "opencode run",
        "stdin": False,
    },
}

# Files copied read-only from the user's DSH home into the isolated home so the
# model routes they already configured keep working. Never written back.
DSH_BOOTSTRAP_FILES = [
    ".credentials.yaml",
    ".env",
    "settings.yaml",
    "cordis.patch.yml",
    "profiles/headless/cordis.patch.yml",
    "profiles/headless/package.json",
]


def agent_ids() -> list[str]:
    return list(AGENT_DEFS.keys())


def _resolve(agent_id: str) -> dict | None:
    spec = AGENT_DEFS.get(agent_id)
    if not spec:
        return None
    exe = shutil.which(spec["bin"])
    return {**spec, "id": agent_id, "path": exe, "available": bool(exe)}


def list_agents() -> list[dict]:
    out = []
    for aid in AGENT_DEFS:
        r = _resolve(aid)
        out.append({"id": aid, "label": r["label"], "available": r["available"], "hint": r["hint"], "path": r["path"] or ""})
    return out


def _sanitize_dsh_patch(path: Path) -> None:
    """Drop Orca-managed hook blocks: the isolated home does not install them."""
    try:
        text = path.read_text(encoding="utf-8")
    except OSError:
        return
    cleaned = re.sub(
        r"# >>> orca-managed[^\n]*>>>.*?# <<< orca-managed[^\n]*<<<\s*",
        "",
        text,
        flags=re.S,
    )
    if cleaned != text:
        try:
            path.write_text(cleaned, encoding="utf-8")
        except OSError:
            pass


def _bootstrap_dsh_home(home: Path) -> None:
    """Copy the user's DSH config into our isolated home (source is read-only)."""
    if os.environ.get("YCFS_AGENT_BOOTSTRAP_DSH", "1") == "0":
        return
    src = Path(os.environ.get("YCFS_DSH_SOURCE_HOME", str(Path.home() / ".dsh"))).resolve()
    if src == home or not src.is_dir():
        return
    for rel in DSH_BOOTSTRAP_FILES:
        s = src / rel
        if not s.is_file():
            continue
        d = home / rel
        try:
            if d.exists() and d.stat().st_mtime >= s.stat().st_mtime:
                continue
            d.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(s, d)
        except OSError:
            continue
    _sanitize_dsh_patch(home / "cordis.patch.yml")
    _sanitize_dsh_patch(home / "profiles" / "headless" / "cordis.patch.yml")


def _env_for(agent_id: str) -> dict:
    env = os.environ.copy()
    if agent_id == "dsh":
        home = Path(os.environ.get("YCFS_AGENT_DSH_HOME", str(config.DATA_DIR / "agent-dsh-home"))).resolve()
        home.mkdir(parents=True, exist_ok=True)
        _bootstrap_dsh_home(home)
        env["DSH_HOME"] = str(home)
        env["DSH_CUSTOMER_HOME"] = str(home)
        env.pop("YCFS_ENABLE_LOCAL_EXECUTION", None)
    return env


def _command(agent_id: str, prompt: str) -> list[str] | None:
    r = _resolve(agent_id)
    if not r or not r["available"]:
        return None
    exe = r["path"]
    args = list(r["args"])
    use_stdin = bool(r.get("stdin"))
    args.append("-" if use_stdin else prompt)
    if os.name == "nt" and exe.lower().endswith((".cmd", ".bat")):
        return ["cmd.exe", "/c", exe, *args]
    return [exe, *args]


async def _drain(stream) -> str:
    parts: list[str] = []
    while True:
        line = await stream.readline()
        if not line:
            break
        parts.append(line.decode("utf-8", errors="replace"))
    return "".join(parts)


async def stream_agent(agent_id: str, prompt: str, cwd: Path, timeout: int = 300) -> AsyncIterator[dict]:
    cmd = _command(agent_id, prompt)
    if not cmd:
        yield {"type": "error", "data": f"Agent 不可用: {agent_id}"}
        return
    spec = AGENT_DEFS.get(agent_id, {})
    use_stdin = bool(spec.get("stdin")) and cmd[-1] == "-"
    cwd.mkdir(parents=True, exist_ok=True)
    proc = await asyncio.create_subprocess_exec(
        *cmd,
        cwd=str(cwd),
        env=_env_for(agent_id),
        stdin=asyncio.subprocess.PIPE if use_stdin else None,
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.PIPE,
    )
    if use_stdin and proc.stdin is not None:
        try:
            proc.stdin.write(prompt.encode("utf-8"))
            await proc.stdin.drain()
        except (BrokenPipeError, ConnectionResetError):
            pass
        finally:
            try:
                proc.stdin.close()
            except (BrokenPipeError, ConnectionResetError):
                pass
    err_task = asyncio.create_task(_drain(proc.stderr))
    started = time.perf_counter()
    error = None
    try:
        async with asyncio.timeout(timeout):
            while True:
                line = await proc.stdout.readline()
                if not line:
                    break
                text = line.decode("utf-8", errors="replace")
                if text.strip() == "Error: stdin is not a terminal":
                    continue
                yield {"type": "content", "data": text}
            code = await proc.wait()
    except TimeoutError:
        try:
            proc.kill()
        except ProcessLookupError:
            pass
        code = await proc.wait()
        error = f"Agent 超时（{timeout}s）"
        yield {"type": "error", "data": error}
    err_text = await err_task
    if error is None and code != 0:
        tail = [ln.strip() for ln in err_text.splitlines() if ln.strip()]
        if tail:
            error = tail[-1][-600:]
            yield {"type": "error", "data": error}
    yield {"type": "done", "data": {"exit_code": code, "duration_ms": int((time.perf_counter() - started) * 1000)}}


async def run_agent(agent_id: str, prompt: str, cwd: Path, timeout: int = 300) -> dict:
    parts: list[str] = []
    exit_code = None
    error = None
    async for ev in stream_agent(agent_id, prompt, cwd, timeout=timeout):
        if ev["type"] == "content":
            parts.append(ev["data"])
        elif ev["type"] == "error":
            error = ev["data"]
        elif ev["type"] == "done":
            exit_code = ev["data"].get("exit_code")
    output = "".join(parts)
    if error is None and exit_code != 0:
        tail = [ln.strip() for ln in output.splitlines() if ln.strip()]
        if tail:
            error = tail[-1][-400:]
    return {
        "agent": agent_id,
        "label": AGENT_DEFS.get(agent_id, {}).get("label", agent_id),
        "ok": error is None and exit_code == 0,
        "exit_code": exit_code,
        "error": error,
        "output": output[-50000:],
    }
