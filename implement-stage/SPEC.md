# 续做规格

基线：`b6f99ab`（上轮已推送）。保留 FastAPI、React、Magpie、PubMed 和原型文档。此次加固 SSE 与取消的会话归属，明确代码执行信任边界，补 Windows/Linux 可重复运行的回归。验收：从 `server` 执行 `python -m unittest discover -s tests -p 'test_*.py'`，再检查前端构建。实际 Linux 验证以 CI 或真实 Linux 运行记录为准。论坛、语音、内容市场及真实计费不是本轮实现项。
