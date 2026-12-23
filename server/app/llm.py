import json
from typing import AsyncIterator

import httpx

from . import config


class LLMError(RuntimeError):
    pass


def _headers() -> dict:
    return {
        "Authorization": f"Bearer {config.MAGPIE_API_KEY}",
        "Content-Type": "application/json",
    }


async def list_models() -> list[dict]:
    try:
        async with httpx.AsyncClient(timeout=6.0) as client:
            r = await client.get(f"{config.MAGPIE_BASE_URL}/models", headers=_headers())
            r.raise_for_status()
            data = r.json().get("data", [])
            out = []
            for m in data:
                mid = m.get("id")
                if not mid:
                    continue
                out.append(
                    {
                        "id": mid,
                        "label": m.get("display_name") or m.get("magpie_label") or mid,
                        "owned_by": m.get("owned_by") or "magpie",
                        "context": m.get("context_window") or m.get("context_length"),
                    }
                )
            return out
    except Exception:
        return [dict(m) for m in config.DEFAULT_MODELS]


async def stream_chat(messages: list[dict], model: str, temperature: float = 0.7) -> AsyncIterator[dict]:
    payload = {
        "model": model,
        "messages": messages,
        "stream": True,
        "temperature": temperature,
    }
    url = f"{config.MAGPIE_BASE_URL}/chat/completions"
    try:
        async with httpx.AsyncClient(timeout=httpx.Timeout(180.0, connect=10.0)) as client:
            async with client.stream("POST", url, headers=_headers(), json=payload) as r:
                if r.status_code >= 400:
                    body = (await r.aread()).decode("utf-8", errors="replace")[:1000]
                    raise LLMError(f"Magpie HTTP {r.status_code}: {body}")
                async for line in r.aiter_lines():
                    line = line.strip()
                    if not line:
                        continue
                    if line.startswith("data:"):
                        line = line[5:].strip()
                    if line == "[DONE]":
                        break
                    try:
                        obj = json.loads(line)
                    except Exception:
                        continue
                    usage = obj.get("usage")
                    if usage:
                        yield {"type": "usage", "data": usage}
                    choices = obj.get("choices") or []
                    if not choices:
                        continue
                    delta = choices[0].get("delta") or {}
                    reasoning = delta.get("reasoning_content") or delta.get("reasoning") or delta.get("thinking")
                    if isinstance(reasoning, str) and reasoning:
                        yield {"type": "thinking", "data": reasoning}
                    content = delta.get("content")
                    if isinstance(content, str) and content:
                        yield {"type": "content", "data": content}
    except LLMError:
        raise
    except Exception as e:
        raise LLMError(f"Magpie 连接失败: {e}") from e
