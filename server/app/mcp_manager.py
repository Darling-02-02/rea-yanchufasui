"""MCP (Model Context Protocol) client manager.

Spawns the bundled bioinformatics MCP server over stdio and, optionally, any
external stdio MCP servers listed in ``<data>/mcp-servers.json``:

    [
      {"id": "my-server", "name": "My MCP", "command": "npx", "args": ["-y", "some-mcp"], "env": {}}
    ]

The workbench uses the same protocol an agent would: initialize, tools/list,
tools/call (JSON-RPC 2.0 over newline-delimited stdio).
"""

import asyncio
import json
import os
import sys
from pathlib import Path

from . import config

BUILTIN_ID = "bio"
BUILTIN_NAME = "生信工具箱 · bioinfo"
BUILTIN_DESC = (
    "PubMed / GEO / Ensembl / MyGene / UniProt / PDB / AlphaFold / KEGG / Reactome / "
    "STRING / g:Profiler / ClinicalTrials / Europe PMC / InterPro"
)

_sessions: dict[str, "McpSession"] = {}
_locks: dict[str, asyncio.Lock] = {}
_last_errors: dict[str, str] = {}
_atexit_done = False


def _register_atexit() -> None:
    global _atexit_done
    if _atexit_done:
        return
    _atexit_done = True

    def _cleanup():
        for s in list(_sessions.values()):
            try:
                s.proc.terminate()
            except Exception:
                pass

    import atexit

    atexit.register(_cleanup)


def _external_servers() -> list[dict]:
    path = Path(os.environ.get("YCFS_MCP_CONFIG", str(config.DATA_DIR / "mcp-servers.json")))
    if not path.is_file():
        return []
    try:
        raw = json.loads(path.read_text(encoding="utf-8"))
    except Exception:
        return []
    out = []
    for item in raw if isinstance(raw, list) else []:
        if not isinstance(item, dict) or not item.get("id") or not item.get("command"):
            continue
        sid = str(item["id"]).strip()
        if sid == BUILTIN_ID:
            continue
        args = item.get("args") or []
        out.append(
            {
                "id": sid,
                "name": str(item.get("name") or sid),
                "description": str(item.get("description") or ""),
                "builtin": False,
                "command": str(item["command"]),
                "args": [str(a) for a in args] if isinstance(args, list) else [str(args)],
                "env": {str(k): str(v) for k, v in (item.get("env") or {}).items()},
            }
        )
    return out


def all_servers() -> list[dict]:
    return [
        {
            "id": BUILTIN_ID,
            "name": BUILTIN_NAME,
            "description": BUILTIN_DESC,
            "builtin": True,
            "command": "",
            "args": [],
            "env": {},
        },
        *_external_servers(),
    ]


def _builtin_command() -> tuple[list[str], dict]:
    if getattr(sys, "frozen", False):
        return [sys.executable, "--mcp-bio"], {}
    script = Path(__file__).resolve().parent / "bio_mcp.py"
    env = {"PYTHONPATH": str(Path(__file__).resolve().parent.parent)}
    return [sys.executable, str(script)], env


class McpSession:
    def __init__(self, spec: dict):
        self.spec = spec
        self.id = spec["id"]
        self.proc: asyncio.subprocess.Process | None = None
        self.tools: list[dict] = []
        self._next_id = 0
        self._stderr: list[str] = []

    async def _drain_stderr(self) -> None:
        try:
            while True:
                line = await self.proc.stderr.readline()
                if not line:
                    break
                text = line.decode("utf-8", errors="replace").rstrip()
                if text:
                    self._stderr.append(text)
                    self._stderr = self._stderr[-50:]
        except Exception:
            pass

    def alive(self) -> bool:
        return bool(self.proc and self.proc.returncode is None)

    async def start(self) -> None:
        spec = self.spec
        if spec.get("builtin"):
            cmd, extra_env = _builtin_command()
        else:
            cmd = [spec["command"], *spec.get("args", [])]
            extra_env = {}
        env = os.environ.copy()
        env.update(spec.get("env") or {})
        env.update(extra_env or {})
        self.proc = await asyncio.create_subprocess_exec(
            *cmd,
            stdin=asyncio.subprocess.PIPE,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
            env=env,
        )
        asyncio.create_task(self._drain_stderr())
        init = await self.request(
            "initialize",
            {
                "protocolVersion": "2024-11-05",
                "capabilities": {},
                "clientInfo": {"name": "ycfs-workbench", "version": config.APP_VERSION},
            },
            timeout=20,
        )
        await self._write({"jsonrpc": "2.0", "method": "notifications/initialized"})
        if not init:
            raise RuntimeError("MCP initialize returned no result")
        listing = await self.request("tools/list", {}, timeout=20)
        self.tools = list((listing or {}).get("tools") or [])

    async def _write(self, payload: dict) -> None:
        if not self.proc or not self.proc.stdin:
            raise RuntimeError("MCP server is not running")
        self.proc.stdin.write((json.dumps(payload, ensure_ascii=False) + "\n").encode("utf-8"))
        await self.proc.stdin.drain()

    async def request(self, method: str, params: dict, timeout: float = 30) -> dict | None:
        if not self.alive():
            raise RuntimeError("MCP server is not running")
        self._next_id += 1
        rid = self._next_id
        await self._write({"jsonrpc": "2.0", "id": rid, "method": method, "params": params})
        deadline = asyncio.get_event_loop().time() + timeout
        while True:
            remaining = deadline - asyncio.get_event_loop().time()
            if remaining <= 0:
                raise TimeoutError(f"MCP request timed out: {method}")
            line = await asyncio.wait_for(self.proc.stdout.readline(), timeout=remaining)
            if not line:
                err = " | ".join(self._stderr[-3:]) if self._stderr else ""
                raise RuntimeError(f"MCP server exited ({self.proc.returncode}) {err}".strip())
            try:
                msg = json.loads(line.decode("utf-8", errors="replace"))
            except Exception:
                continue
            if msg.get("id") == rid:
                if "error" in msg:
                    raise RuntimeError(str(msg["error"].get("message") or msg["error"]))
                return msg.get("result")

    async def call_tool(self, name: str, arguments: dict) -> dict:
        result = await self.request("tools/call", {"name": name, "arguments": arguments}, timeout=60)
        content = (result or {}).get("content") or []
        texts = [c.get("text", "") for c in content if isinstance(c, dict) and c.get("type") == "text"]
        text = "\n".join(texts)
        return {"ok": not bool((result or {}).get("isError")), "text": text[:30000], "is_error": bool((result or {}).get("isError"))}

    async def close(self) -> None:
        try:
            if self.proc and self.proc.returncode is None:
                self.proc.terminate()
                try:
                    await asyncio.wait_for(self.proc.wait(), timeout=3)
                except Exception:
                    self.proc.kill()
        except Exception:
            pass


async def _get_session(server_id: str) -> McpSession:
    lock = _locks.setdefault(server_id, asyncio.Lock())
    async with lock:
        sess = _sessions.get(server_id)
        if sess and sess.alive():
            return sess
        spec = next((s for s in all_servers() if s["id"] == server_id), None)
        if not spec:
            raise KeyError(f"未知 MCP 服务器: {server_id}")
        _register_atexit()
        sess = McpSession(spec)
        try:
            await sess.start()
        except Exception as e:
            _last_errors[server_id] = str(e)
            await sess.close()
            raise
        _sessions[server_id] = sess
        _last_errors.pop(server_id, None)
        return sess


async def list_servers(with_tools: bool = True) -> list[dict]:
    out = []
    for spec in all_servers():
        item = {
            "id": spec["id"],
            "name": spec["name"],
            "description": spec["description"],
            "builtin": spec["builtin"],
            "status": "stopped",
            "error": _last_errors.get(spec["id"], ""),
            "tools": 0,
        }
        sess = _sessions.get(spec["id"])
        if sess and sess.alive():
            item["status"] = "ready"
            item["tools"] = len(sess.tools)
        elif with_tools:
            try:
                sess = await _get_session(spec["id"])
                item["status"] = "ready"
                item["tools"] = len(sess.tools)
                item["error"] = ""
            except Exception as e:
                item["status"] = "error"
                item["error"] = str(e)[:300]
        out.append(item)
    return out


async def list_tools(server_id: str | None = None) -> list[dict]:
    targets = [s["id"] for s in all_servers() if not server_id or s["id"] == server_id]
    tools: list[dict] = []
    for sid in targets:
        try:
            sess = await _get_session(sid)
        except Exception:
            continue
        for t in sess.tools:
            tools.append(
                {
                    "server": sid,
                    "name": t.get("name", ""),
                    "description": t.get("description", ""),
                    "inputSchema": t.get("inputSchema") or {"type": "object", "properties": {}},
                }
            )
    return tools


async def call_tool(server_id: str, tool: str, arguments: dict) -> dict:
    sess = await _get_session(server_id)
    return await sess.call_tool(tool, arguments or {})


async def refresh(server_id: str | None = None) -> None:
    ids = [server_id] if server_id else list(_sessions.keys())
    for sid in ids:
        sess = _sessions.pop(sid, None)
        if sess:
            await sess.close()
        _last_errors.pop(sid, None)


async def shutdown() -> None:
    for sess in list(_sessions.values()):
        await sess.close()
    _sessions.clear()
