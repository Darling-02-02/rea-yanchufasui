import asyncio
import os
import shutil
import sys
import time
import uuid
from pathlib import Path


LANG_EXT = {"python": ".py", "r": ".R", "bash": ".sh", "javascript": ".js", "shell": ".ps1"}


def _command_for(language: str, script: Path, python_exe: str | None = None) -> tuple[list[str] | None, str | None]:
    lang = (language or "python").lower()
    if lang == "python":
        return [python_exe or sys.executable, "-u", str(script)], None
    if lang == "r":
        exe = shutil.which("Rscript") or shutil.which("rscript")
        if not exe:
            return None, "未找到 Rscript。请安装 R 并将其加入 PATH，或先在「环境」页使用 Python。"
        return [exe, str(script)], None
    if lang in ("javascript", "js", "node"):
        exe = shutil.which("node")
        if not exe:
            return None, "未找到 node。请安装 Node.js 并加入 PATH。"
        return [exe, str(script)], None
    if lang in ("bash", "sh"):
        exe = shutil.which("bash") or shutil.which("sh")
        if not exe:
            if os.name == "nt":
                return None, "Windows 未找到 bash。可安装 Git Bash 并把 bash 加入 PATH；也可以改用 Python。"
            return None, "未找到 bash/sh。"
        return [exe, str(script)], None
    if lang == "shell":
        if os.name == "nt":
            exe = shutil.which("powershell") or shutil.which("pwsh")
            if not exe:
                return None, "未找到 PowerShell。"
            return [exe, "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", str(script)], None
        exe = shutil.which("bash") or shutil.which("sh")
        return ([exe, str(script)], None) if exe else (None, "未找到 shell。")
    return None, f"不支持的语言: {language}"


async def run_code(code: str, language: str, cwd: Path, timeout: int = 30, python_exe: str | None = None, stop: asyncio.Event | None = None) -> dict:
    cwd.mkdir(parents=True, exist_ok=True)
    ext = LANG_EXT.get((language or "python").lower(), ".txt")
    script = cwd / f"_run_{uuid.uuid4().hex[:10]}{ext}"
    script.write_text(code, encoding="utf-8")
    cmd, err = _command_for(language, script, python_exe)
    if err or not cmd:
        return {
            "ok": False,
            "exit_code": -1,
            "stdout": "",
            "stderr": err or "无法执行",
            "duration_ms": 0,
            "cwd": str(cwd),
        }
    t0 = time.perf_counter()
    env = os.environ.copy()
    env.setdefault("PYTHONIOENCODING", "utf-8")
    env.setdefault("PYTHONUTF8", "1")
    proc = None
    try:
        proc = await asyncio.create_subprocess_exec(
            *cmd,
            cwd=str(cwd),
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
            env=env,
        )
        io = asyncio.create_task(proc.communicate())
        signal = asyncio.create_task(stop.wait()) if stop is not None else None
        stopped = timed_out = False
        try:
            done, _ = await asyncio.wait({io, *([signal] if signal else [])}, timeout=timeout, return_when=asyncio.FIRST_COMPLETED)
            if io not in done and proc.returncode is None:
                try:
                    proc.kill()
                except ProcessLookupError:
                    pass
                else:
                    stopped = bool(signal and signal in done)
                    timed_out = not stopped
            stdout_b, stderr_b = await asyncio.shield(io)
        finally:
            if signal:
                signal.cancel()
            if not io.done():
                if proc.returncode is None:
                    try:
                        proc.kill()
                    except ProcessLookupError:
                        pass
                await asyncio.shield(io)
        duration = int((time.perf_counter() - t0) * 1000)
        stdout = stdout_b.decode("utf-8", errors="replace")
        stderr = stderr_b.decode("utf-8", errors="replace")
        if timed_out:
            stderr += f"\n[timeout] 超过 {timeout} 秒，已终止进程"
        return {
            "ok": (proc.returncode == 0) and not (timed_out or stopped),
            "stopped": stopped,
            "exit_code": proc.returncode if proc.returncode is not None else -1,
            "stdout": stdout[-20000:],
            "stderr": stderr[-20000:],
            "duration_ms": duration,
            "cwd": str(cwd),
            "timed_out": timed_out,
        }
    except Exception as e:
        return {
            "ok": False,
            "exit_code": -1,
            "stdout": "",
            "stderr": f"执行失败: {e}",
            "duration_ms": int((time.perf_counter() - t0) * 1000),
            "cwd": str(cwd),
        }
    finally:
        try:
            script.unlink(missing_ok=True)
        except Exception:
            pass
