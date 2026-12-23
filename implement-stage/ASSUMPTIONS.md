# 决策记录
<!-- ASK mode: never -->

| ID | 未定问题 | 决策 | Class | Source |
|---|---|---|---|---|
| A-001 | 非会话所有者请求流或停止 | Cookie/既有账号认证，未知或不属于调用者统一 404 | interface | default |
| A-002 | 编辑器是否直接执行任意代码 | 默认关；启动者显式设 YCFS_ENABLE_LOCAL_EXECUTION=1，并从回环访问。仅个人可信本机，工作目录不是沙箱 | semantic | default |
| A-003 | 回归是否调用外部服务 | 隔离测试采用临时数据库及替代事件源，不消耗 Magpie 或 NCBI 调用 | interface | default |
| A-004 | 测试平台 | Windows 本地实测；CI 配置 Windows/Linux，不把配置当实测 | interface | default |
| A-006 | 实网验收标准 | 使用固定 PMID 作为检索对照；SSE 必须有正文且与落库内容完全一致；单独运行，不在 CI 消耗外部额度 | interface | default |
| A-005 | 停止任务语义 | 单进程服务中登记停止信号；仅确认直接子进程已退出才写入「已停止」。不宣称清理派生进程或提供沙箱。跨进程任务不返回虚假成功。 | semantic | default |
