import asyncio
import os
import tempfile
import unittest
from contextlib import ExitStack
from pathlib import Path
from unittest.mock import patch

import httpx

from app import config, db, main


class Boundaries(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        scope = ExitStack()
        self.addCleanup(scope.close)
        root = Path(scope.enter_context(tempfile.TemporaryDirectory()))
        for key, path in {
            'DATA_DIR': root, 'DB_PATH': root / 'test.db',
            'WORKSPACES_DIR': root / 'workspaces', 'ENVS_DIR': root / 'envs',
            'UPLOADS_DIR': root / 'uploads',
        }.items():
            scope.enter_context(patch.object(config, key, path))
        scope.enter_context(patch.dict(os.environ, {'YCFS_ENABLE_LOCAL_EXECUTION': '0'}))
        scope.enter_context(patch.object(main, 'RUNS', {}))
        scope.enter_context(patch.object(main, 'RUN_TASKS', {}))
        scope.enter_context(patch.object(main, 'CODE_STOPS', {}))
        self.root = root
        db.init_db()
        transport = httpx.ASGITransport(app=main.app, client=('127.0.0.1', 9000))
        self.owner = httpx.AsyncClient(transport=transport, base_url='http://127.0.0.1')
        self.other = httpx.AsyncClient(transport=transport, base_url='http://127.0.0.1')
        self.guest = httpx.AsyncClient(transport=transport, base_url='http://127.0.0.1')
        for client in (self.owner, self.other, self.guest):
            self.addAsyncCleanup(client.aclose)
        self.assertTrue((await self.guest.get('/api/health')).json()['ok'])
        response = await self.owner.post('/api/auth/demo')
        response.raise_for_status()
        self.owner_id = response.json()['user']['id']
        response = await self.other.post('/api/auth/register', json={'email': 'other@example.test', 'name': 'Other', 'password': 'test password only'})
        response.raise_for_status()
        response = await self.owner.post('/api/sessions', json={})
        response.raise_for_status()
        self.sid = response.json()['session']['id']

    async def test_normal_user_cannot_manage_prompts(self):
        self.assertEqual((await self.owner.get('/api/admin/prompts')).status_code, 403)
        settings = await self.owner.get('/api/settings')
        self.assertEqual(settings.status_code, 200)
        self.assertNotIn('prompts', settings.json())
        self.assertEqual((await self.owner.put('/api/settings', json={'default_model': 'bad'})).status_code, 403)

    async def test_stream_and_stop_require_run_owner(self):
        rid, state = main._new_run(self.sid, self.owner_id, 'fixture')
        main._append(state, 'content', 'fixture')
        main._append(state, 'done', {})
        state['done'] = True
        url = '/api/stream'
        self.assertEqual((await self.guest.get(url, params={'run_id': rid})).status_code, 401)
        self.assertEqual((await self.other.get(url, params={'run_id': rid})).status_code, 404)
        response = await self.owner.get(url, params={'run_id': rid, 'start': 1})
        self.assertEqual(response.status_code, 200)
        self.assertIn('"type": "done"', response.text)
        self.assertNotIn('"type": "content"', response.text)
        for payload in ({'run_id': rid}, {'session_id': self.sid}):
            self.assertEqual((await self.other.post('/api/chat/stop', json=payload)).status_code, 404)
        rid, _ = main._new_run(self.sid, self.owner_id, 'fixture')
        task = asyncio.create_task(asyncio.sleep(30))
        main.RUN_TASKS[rid] = task
        try:
            self.assertTrue((await self.owner.post('/api/chat/stop', json={'run_id': rid})).json()['ok'])
            with self.assertRaises(asyncio.CancelledError):
                await task
        finally:
            task.cancel()

    async def test_editor_and_notebook_are_opt_in(self):
        payload = {'session_id': self.sid, 'language': 'python', 'code': 'print(2 + 2)'}
        for endpoint in ('/api/coder/run', '/api/coder/notebook/cell-run'):
            self.assertEqual((await self.owner.post(endpoint, json=payload)).status_code, 403)
        with patch.dict(os.environ, {'YCFS_ENABLE_LOCAL_EXECUTION': '1'}):
            response = await self.owner.post('/api/coder/run', json=payload)
            response.raise_for_status()
            self.assertEqual(response.json()['stdout'].strip(), '4')

    async def test_stop_terminates_running_python(self):
        code = "from pathlib import Path\nimport time\nPath('started').touch()\ntime.sleep(20)\nPath('finished').touch()"
        workspace = config.WORKSPACES_DIR / f'session-{self.sid}'
        with patch.dict(os.environ, {'YCFS_ENABLE_LOCAL_EXECUTION': '1'}):
            run = asyncio.create_task(self.owner.post('/api/coder/run', json={'session_id': self.sid, 'code': code}))
            try:
                async with asyncio.timeout(8):
                    while not (workspace / 'started').exists():
                        await asyncio.sleep(0.02)
                tid = next(iter(main.CODE_STOPS))
                self.assertEqual((await self.other.post(f'/api/tasks/{tid}/stop')).status_code, 404)
                self.assertTrue((await self.owner.post(f'/api/tasks/{tid}/stop')).json()['stop_requested'])
                response = await asyncio.wait_for(run, timeout=5)
                self.assertTrue(response.json()['stopped'])
                task = (await self.owner.get(f'/api/tasks/{tid}')).json()['task']
                self.assertIn('[stop]', task['log'])
                self.assertFalse((workspace / 'finished').exists())
            finally:
                if not run.done():
                    run.cancel()
                    await asyncio.gather(run, return_exceptions=True)
