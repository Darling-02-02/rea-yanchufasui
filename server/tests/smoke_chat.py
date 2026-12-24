import argparse
import asyncio
import json

import httpx


def require(condition, message):
    if not condition:
        raise RuntimeError(message)


async def main(base_url, model, check_execution):
    async with httpx.AsyncClient(base_url=base_url, timeout=90.0) as client:
        async def request(method, path, **kwargs):
            response = await client.request(method, path, **kwargs)
            response.raise_for_status()
            return response.json()

        await request('GET', '/api/health')
        await request('POST', '/api/auth/demo')
        session = await request('POST', '/api/sessions', json={'title': 'Live integration smoke', 'model': model})
        sid = session['session']['id']
        run = await request('POST', '/api/chat', json={
            'session_id': sid, 'message': 'Reply with one short sentence: what is a table?',
        })
        events = []
        async with asyncio.timeout(120):
            async with client.stream('GET', '/api/stream', params={'run_id': run['run_id']}) as stream:
                stream.raise_for_status()
                require('text/event-stream' in stream.headers.get('content-type', ''), 'Not an SSE response')
                async for line in stream.aiter_lines():
                    if not line.startswith('data:'):
                        continue
                    event = json.loads(line[5:])
                    require(event['type'] != 'error', 'Magpie stream reported an upstream error')
                    require(event['seq'] == len(events) + 1, 'SSE sequence is not contiguous')
                    events.append(event)
                    if event['type'] == 'done':
                        break
        require(events and events[-1]['type'] == 'done', 'Missing terminal SSE event')
        require(events[-1]['data']['status'] == 'done', 'Chat run did not complete')
        content = ''.join(e['data'] for e in events if e['type'] == 'content')
        require(bool(content.strip()), 'Magpie returned no visible content')
        persisted = await request('GET', f'/api/sessions/{sid}')
        require(persisted['messages'][-1]['content'] == content, 'Persisted reply differs from SSE')
        print(f'Magpie: PASS ({len(events)} SSE events, {len(content)} characters persisted)')

        expected_pmid = '36928016'
        project = await request('POST', '/api/literature/projects', json={
            'name': 'PubMed integration smoke', 'keywords': [f'{expected_pmid}[PMID]'], 'count': 1,
        })
        reports = project['reports']
        require(len(reports) == 1 and reports[0]['pmid'] == expected_pmid, 'PubMed fixed-ID control did not match')
        require(bool(reports[0]['title'].strip()), 'PubMed title missing')
        saved = await request('GET', f"/api/literature/reports/{reports[0]['id']}")
        require(saved['report']['pmid'] == expected_pmid, 'PubMed report was not persisted')
        print(f'PubMed: PASS (PMID {expected_pmid} persisted)')

        if check_execution:
            code = await request('POST', '/api/coder/run', json={'session_id': sid, 'language': 'python', 'code': 'print(2 + 2)'})
            require(code['ok'] and code['stdout'].strip() == '4', 'Local Python smoke failed')
            print('Local Python: PASS')
        await request('GET', '/api/tasks')
        await request('GET', '/api/usage')
        print('Tasks and ledger: PASS')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description='Live integration checks; creates demo records and makes external requests.')
    parser.add_argument('--base-url', default='http://127.0.0.1:8000')
    parser.add_argument('--model', default=None, help='Override the server default Magpie model')
    parser.add_argument('--check-execution', action='store_true')
    args = parser.parse_args()
    asyncio.run(main(args.base_url, args.model, args.check_execution))
