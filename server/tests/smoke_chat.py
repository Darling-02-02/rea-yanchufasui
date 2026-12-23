import asyncio
import json
import argparse

import httpx

BASE = "http://127.0.0.1:8000"


async def main(check_execution: bool):
    async with httpx.AsyncClient(base_url=BASE, timeout=60.0) as c:
        r = await c.post("/api/auth/demo")
        print("auth", r.status_code, r.json().get("user", {}).get("name"))
        r = await c.post("/api/sessions", json={"title": "smoke"})
        sid = r.json()["session"]["id"]
        print("session", sid)
        r = await c.post("/api/chat", json={"session_id": sid, "message": "请用一句话解释什么是 RNA-seq。", "model": "group/smart-split"})
        print("chat", r.status_code, r.json())
        if r.status_code != 200:
            print(r.text)
            return
        run_id = r.json()["run_id"]
        events = []
        async with c.stream("GET", "/api/stream", params={"run_id": run_id, "start": 0}) as s:
            async for line in s.aiter_lines():
                if not line.startswith("data:"):
                    continue
                ev = json.loads(line[5:].strip())
                events.append(ev)
                if ev["type"] in ("done", "error"):
                    print("event", ev["type"], str(ev["data"])[:300])
                if ev["type"] == "done":
                    break
        content = "".join(e["data"] for e in events if e["type"] == "content")
        thinking = "".join(e["data"] for e in events if e["type"] == "thinking")
        print("content:", content[:400])
        print("thinking_len:", len(thinking), "content_len:", len(content))
        st = await c.get("/api/chat/state", params={"session_id": sid})
        msgs = st.json()["messages"]
        print("db msg roles:", [m["role"] for m in msgs], "last content len:", len(msgs[-1]["content"]))
        # PubMed
        r = await c.post("/api/literature/projects", json={"name": "single-cell spatial", "keywords": ["single-cell", "spatial transcriptomics"], "count": 2, "years": "2023-2026", "mode": "略读"}, timeout=60)
        print("pubmed", r.status_code)
        if r.status_code == 200:
            j = r.json()
            print("reports", len(j["reports"]), "first:", j["reports"][0]["title"][:120], "pmid", j["reports"][0]["pmid"])
        else:
            print("pubmed err", r.text[:300])
        if check_execution:
            r = await c.post("/api/coder/run", json={"session_id": sid, "language": "python", "code": "print(2+2)"})
            r.raise_for_status()
            assert r.json()['stdout'].strip() == '4'
            print('coder: OK')
        r = await c.get("/api/tasks")
        print("tasks", len(r.json().get("tasks", [])))
        r = await c.get("/api/bit")
        print("balance", r.json().get("balance"))


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument('--check-execution', action='store_true')
    asyncio.run(main(parser.parse_args().check_execution))
