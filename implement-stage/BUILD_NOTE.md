# 加固续做

| Rung | 检查 | 状态 |
|---|---|---|
| F0 | FastAPI 导入并访问 `/api/health` | Windows 通过 |
| F1 | `python -m unittest discover -s tests -p 'test_*.py'` | Windows 2 项通过 |
| F2 | `npm run typecheck` 和 `npm run build` | Windows 通过；Linux CI 待运行 |

正式独立审查未执行（SWEEP_UNAVAILABLE）；以上是本地执行验证，不是安全审计。

## 续做记录

- `cf9ccfe` 的 GitHub Actions 运行 `51363307095`：Windows 与 Ubuntu 两个矩阵任务均通过（包含实际停止 Python 子进程）。
- 独立回环实例使用临时数据库，`python tests/smoke_chat.py --base-url http://127.0.0.1:18071 --check-execution` 退出 0：Magpie 24 帧 SSE，101 字符与落库一致；PubMed 固定 PMID 36928016 检索并落库；本机 Python、任务和账本通过。

Deferred: 容器级隔离、论坛/语音/内容市场实装、真实计费。
