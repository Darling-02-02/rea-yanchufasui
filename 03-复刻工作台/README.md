# 03 · 复刻工作台（MOCK）

> 参考用户既有工作台项目的「场景 JSON + 面板渲染器 + 最小可运行壳」思路，把 YCFS 逆向结论做成交互式复刻。

## 怎么跑

```text
双击 index.html
```

或：

```powershell
cd 03-复刻工作台
node tools/serve.mjs     # http://127.0.0.1:4173/
```

## 目录

```
03-复刻工作台/
├─ index.html              单入口（零依赖；本地 JS 数据脚本，file:// 可开）
├─ scenarios/*.json        7 个场景：chat/skills/envs/coder/literature/tasks/billing
├─ mock/*.json             MOCK 数据（模型/技能/环境/文献/会话/任务）
├─ mock/data.js            由 tools/build-data.mjs 生成
├─ scenarios/all.js        由 tools/build-data.mjs 生成
└─ tools/
   ├─ build-data.mjs       JSON → JS 数据脚本
   ├─ serve.mjs            本地静态服务
   └─ verify.mjs           场景/数据/渲染器自检
```

## 场景与面板

| 场景 | 面板 | 复刻点 |
|---|---|---|
| 言出法随 | `session-list` + `chat` | 会话切换、模型/算力/技能/自动执行、tick 计数、SSE 思维链+正文模拟 |
| 技能 | `skills` + `skill-detail` | 2436 条统计、分类、搜索、勾选挂载、正文预览 |
| 环境 | `envs` + `env-new` | 基础环境+对话层说明、11 个 conda、模板、YAML、进度条 |
| 代码者 | `coder` + `notebook` | 多语言编辑器、运行模拟、Notebook 单元运行/保存/复验 |
| 文献速递 | `lit` + `lit-report` | 新建检索、报告卡片、证据边界、下载 Markdown、转入会话 |
| 任务 | `tasks` + `task-live` | 状态表、实时日志、停止/删除、1.5s 轮询说明 |
| Biomamba_bit | `bit` + `bit-usage` | 余额 10.00 bit、消费分类、流水与计费类型 |

## 设计约束

1. **MOCK 明示**：页面顶栏与每个面板都有 `MOCK` 标记；所有网络请求均未发出；
2. **不伪造后端**：没有调用原站接口，没有内置 Go 服务；
3. **契约优先**：复刻的是前端交互、信息架构、状态同步方式；
4. **可追溯**：每个场景 JSON 带 `trace` 字段，指向 `01-逆向结论` 的对应文档；
5. **零依赖**：无 npm 依赖、无构建步骤；数据脚本由 `tools/build-data.mjs` 生成。

## 自检

```powershell
node tools/build-data.mjs
node tools/verify.mjs
```

## 与真实原站的差异

- 原站前端是原生 JS + 服务端 HTML 片段；这里是纯前端 MOCK，状态在浏览器内；
- 原站 tick/SSE 是真网络请求；这里是定时器模拟；
- 原站权限/计费/模型调用在 Go 服务端；这里全部为演示数据；
- 技能库 2436 条为运行时实测总数，列表只抽样 10 条演示；
- 模型列表仅 `deepseek-v4.1-flash` 来自运行时观察，其余标注“示例”。
