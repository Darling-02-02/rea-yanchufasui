# Biomamba「言出法随」REA 逆向分析报告

> 目标：`https://www.biomamba.cn/YCFS`（实际应用入口 `/YCFS_APP/`）
> 方法：ego-browser 运行时采集 + REA（`rea analyze-javascript-application`）静态重建
> 边界：只分析公开页面与已登录账号可见的前端产物；未尝试越权访问后台或系统提示词。

---

## 0. 一句话结论

「言出法随」不是普通聊天站，而是一个 **面向生信分析的 AI Agent 工作台**：

- 前端是 **原生 JS + 服务端渲染 HTML 片段**的薄客户端，按页面拆成 50+ 个模块；
- 真正的语义、权限、会话状态、Agent 循环、提示词、计费全部在 **Go 服务端**；
- 项目正处于 **R Shiny → Go 重写** 的迁移期，前端注释大量引用旧 R 模块与新 Go 文件；
- 核心能力是：**会话（模型/算力/技能/自动执行）+ 技能库（2436 条）+ 环境隔离 + 代码者/Notebook + 任务/定时/分析流程 + 文献速递 + 文件传输 + bit 计费**。

---

## 1. 证据与产物

### REA Evidence

| 对象 | Evidence ID | 说明 |
|---|---|---|
| 未登录公开页 JS（8 个模块） | `ev_16cc800dd0a13cd011de78e0c421612fb106a438bddb50209975161fb9f59ea6` | summary: `ev_7b57f10cc5082cdb57244bb7ae86283e8b8f4292a040c639fd7c5ffac63ddf2a` |
| 登录后完整前端 JS（52 个模块，约 3.33 MB） | `ev_1e78e22745d142451d9bcf93692370e89efba381526b0796d6f5b104740bafbd` | summary: `ev_7c8984a4a3fdf39276c32f002ad4d3b0df24caf2d593344d66ff186295ebf704` |

### 本地产物

| 文件 | 说明 |
|---|---|
| `rea-YCFS/evidence-js.json` | 公开页 REA 证据（约 18 MB） |
| `rea-YCFS/evidence-auth-js.json` | 登录后 REA 证据（约 187 MB） |
| `rea-YCFS/endpoints.json` | 从 52 个模块提取的 106 个 `/api/*` 端点及来源文件 |
| `rea-YCFS/auth-info.json` | 登录后页面脚本、资源、全局函数清单 |
| `rea-YCFS/runtime-pages.json` | 运行时抓到的技能库与环境页文本 |
| `rea-YCFS/runtime-models.json` | 运行时抓到的模型选择器文本 |
| `rea-YCFS/js-auth/` | 登录后 52 个前端 JS 模块 |
| `rea-YCFS/bundle-auth/` | 登录后 JS/CSS 原始资产 |

### REA 静态分析统计（登录后）

- 文件：52 个 JS，全部解析成功，0 parse failure；
- AST 节点：359,523；
- 语义图节点达到 100,000 上限、单文件 20,000 上限；未知 45,883 条；
- 因此：**前端静态关系有截断，结论以头部注释、API 端点、运行时页面抓取交叉验证**。

---

## 2. 全局架构

```mermaid
flowchart LR
  subgraph Browser[浏览器: /YCFS_APP]
    M[mount.js 传输层/CSP 中继]
    S[shell.js 壳/导航/上传队列]
    C[chat.js 对话页 1.3MB]
    K[skills.js 技能库]
    E[envs.js 环境]
    F[files.js 文件]
    CE[coder-editor.js 代码者]
    T[tasks.js 任务]
    L[lit.js 文献速递]
    A[admin.js 后台]
  end

  subgraph Go[Go 服务端 internal/web]
    API[api_chat.go / api_skills.go / api_envs.go / api_files.go / api_tasks.go / api_lit.go / ...]
    AG[Agent 运行时 / 模型调度 / 提示词 / 计费]
    SK[internal/skills 技能库]
    ENV[环境与算力节点]
    DB[(账号/会话/文件/账单)]
  end

  subgraph Transfer[文件传输边缘]
    D1[ycfs-dayu.biomamba.cn:12204]
    D2[ycfs-files.biomamba.cn:34080]
    R[/api/transfer/relay 同源中继/]
  end

  Browser -->|POST /api/chat 每秒 tick| API
  Browser -->|GET /api/stream SSE| AG
  Browser -->|/api/skills /api/envs /api/model /api/files ...| API
  API --> AG
  API --> SK
  API --> ENV
  API --> DB
  M -->|一次性授权 + 直传| D1
  M --> D2
  M -->|CSP 拦截时| R
  R --> API
```

### 关键技术事实

1. **后端是 Go**：前端注释直接引用 `internal/web/api_chat.go`、`api_skills.go`、`api_skills_files.go`、`api_envs.go`、`api_lit.go`、`transfer.go`、`public_mount.go`、`server.go`、`internal/skills`。
2. **官方主站是 PHP**：短信登录请求打到 `/app.php?d=33&k=denglu&c=Shoujidenglu`（官网账号体系）。
3. **APP 与官网是两套账号**，通过 `/api/website-account` 做统一登录/绑定。
4. **旧版是 R Shiny**：大量注释以「R: R/mod_chat.R / mod_skills.R / mod_lit.R」对照，说明当前是 Shiny → Go 的逐页迁移。
5. **反向代理/边缘**：nginx 前置，存在 `client_max_body_size = 1 MiB`；文件直传放在独立边缘域名，APP 走 CSP + 同源中继兜底。

---

## 3. 内核一：前后端契约（最核心的设计）

前端不是 React/Vue，而是「**服务端说、客户端画**」：

```mermaid
sequenceDiagram
  participant U as 用户
  participant JS as 页面 JS
  participant GO as Go API
  participant SSE as /api/stream

  U->>JS: 点击/输入
  JS->>GO: POST /api/chat (状态 + act)
  GO-->>JS: JSON: HTML 片段 + 指纹 + 控件状态
  JS->>JS: dsappSetHTML 局部铺回 DOM

  loop 1 秒一拍 tick
    JS->>GO: POST /api/chat
    GO-->>JS: 状态/列表/历史/控制条/指纹
  end

  GO-->>SSE: 正文整段快照 + 思维链增量
  SSE-->>JS: SSE 帧
  JS->>JS: 只由 SSE 写正文，tick 不写正文
```

### 设计要点

- **`POST /api/chat` 是 tick，不是普通 RPC**：默认 1 秒一拍，返回当前页需要更新的 HTML 片段/控件/指纹。
- **`GET /api/stream?run=N&from=0` 是 SSE**：正文与思维链走 SSE；正文只由 SSE 写，避免 tick 旧快照把新正文「盖回去」。
- **`ctl_rev` 版本指纹**：服务端每拍回每一格指纹，前端只在「真的写进 DOM」后回记，避免刷新后控件偶发空白。
- **三态字段**：缺键 = 别动、空串 = 清空、非空 = 替换（`hist_more` / `hist_focus` / `modal`）。
- **服务端是唯一权限边界**：注释明确写「谁能看哪个对话、删对话要什么权限……全在服务端；这里放一条判断就是把安全边界挪到浏览器」。
- **前端大量防御性注释**：记录踩坑原因和测试守卫（如 `TestChatActTableMatchesSwitch`、`chat_wire_roster_test.go`、`probe_chat_live.py`），是典型的 AI 辅助/强测试驱动工程痕迹。

---

## 4. 内核二：Agent 工作台

### 4.1 会话里的四类参数

输入框下方控制条：**模型 / 算力 / 技能 / 自动执行**。

- **模型**：平台模型（运行态看到 `deepseek-v4.1-flash`，5 折，走「Biomamba服务器」）；也支持自带 Key / 自定义 Base URL / 代理 / 思考强度 / reasoning effort / temperature / max_tokens。
- **算力**：平台主机或远程服务器/云算力节点；每个会话可保存自己的算力选择。
- **技能**：按对话挂载；只影响勾选了该技能的会话。
- **自动执行**：Agent 自动多轮执行；注释提到最多 6 轮（`#chat-ctrl_notes` 状态提示）；设置页有 `agent_auto` / `agent_autofix` 偏置。
- 另有：**不设上限**开关（对应轮数/时长滑块）、**分析流程**、**定时任务**、**总结并生成报告**、**发布为教案**。

### 4.2 技能系统（Skills）

运行态实测：**共 2436 条技能，分页 10 条/页，244 页**。

- 技能 = 文件夹/技能包，核心是 `SKILL.md` + 配套文件；
- 支持：新建、上传压缩包/文件夹、拖放、导入预览、用一句话生成、另存为我的、查看正文、封面 16:9 裁剪、标签分类、拖拽排序；
- 权限：我的技能 / 公共技能库 / 收到的分享；公共技能只读，可另存为我的；
- 商业化：付费解锁、分享、下架/重新上架、售价 bit、作者分成；
- MCP：可上传 MCP 配置，但注释明确「MCP 配置仅保存，不会自动启动」；
- 技能推荐：关键词模式不耗 bit；模型识别模式按实际用量计费，无有效推荐不扣 bit；
- 分类面积：基因组与变异 354、实验流程与自动化 305、临床与医学 233、通用科研工具 225、数据与数据库 202、表观遗传与多组学 170、单细胞与空间 138、药物发现 128、序列与进化 116、可视化与报告 115、转录组 108、蛋白结构 96、文献检索 74、统计与机器学习 74、科研人物 55、微生物 42、文件与数据 1。

### 4.3 环境系统（Environments）

运行态实测：**11 个 conda 环境**（epigen、genome、metagenome、ml、protein、rnaseq、scRNA、spatial 等）+ 若干「平台主机模板」。

- **两层隔离**：基础环境（系统 R/Python 或某个 conda 环境）+ 对话私有层；对话里装的包只落在这个对话；
- 支持一键创建模板环境：单细胞、空转、转录组、基因组变异、表观遗传、微生物组、免疫组库、蛋白结构、机器学习、分子对接、基因集富集分析、基因组区间与信号轨迹；
- 支持 YAML 配置检查、上传配置、2 秒轮询构建进度、统计占用、删除；
- 选中的执行环境写 `localStorage["dsapp_exec_env"]`，跨页通过 `dsappSetExecEnv` 桥接；
- 远程服务器：支持 SSH 主机/端口/用户名/密码或私钥；注释称密码只在运行几秒内存在于内存和临时文件，平台会加密保存凭据（以产品说明为准）。

### 4.4 代码者（Code Workbench / Notebook）

- 页面内有「会话 / 代码者」双 tab；
- CodeMirror 编辑器，支持 R / Python / Bash / JavaScript，带 R 包/函数补全词表（静态导出表，非执行用户代码）；
- Notebook：单元格增删、代码/Markdown、运行 `/api/coder/notebook/cell-run`、保存、另存为、复验结果 `/api/coder/replay`；
- JupyterLab 入口：`/jupyter/s/{sid}/lab`（由服务端 `DSAPP_JUPYTER` 决定是否开启）；
- 支持并排脚本、会话间复用环境快照（V23.19 更新记录）；
- 子代理脚本建议：`/api/chat-script-proposals`，可一键采纳到编辑器。

### 4.5 任务与自动化

- **执行历史**：1.5 秒轮询，按账号可见性/筛选，查看实时输出、停止任务、删除；
- **分析流程**：可视化工作流运行、整理分析流程；
- **定时任务**：独立脚本加载，按时间调度；
- **自动执行**：Agent 多轮循环；
- **总结并生成报告**：选择格式后生成报告；
- **发布为教案**：把会话发布成可售/可分享的教程（lesson）；支持购买、分成、终身订阅免费解锁。

### 4.6 文献速递

- 检索项目：项目名、关键词、精读/略读、篇数、年份；
- 报告：题录、研究方法、主要发现、图表；下载 Markdown；转入分析会话；
- 学术前沿订阅：按条件生成，支持每天/每周/每月，邮件回执 1 秒轮询；
- 关联技能：检索框 + 技能勾选 + 查看正文；
- 后端：`/api/lit`、`/api/lit/paper`。

### 4.7 其他模块

- 论坛 `/api/forum`，可发帖、回复、图片；
- 全站搜索 `/api/search?q=`：对话/文件/技能/公开资源；
- 语音：ASR/TTS，`/api/voice/asr`、`/api/voice/tts`、SSE 播放；
- 云工具 `/api/cloudtool`，支持组学建库、文件上传；
- 帮助 `/api/help`、`/api/public-feature-help`；
- 后台管理 `/api/admin`：用户、团队、算力节点/负载、系统提示词、用户须知、导出 CSV。

---

## 5. 内核三：文件传输层

这是前端最复杂、注释最密的部分，设计目标是绕过 nginx 1 MiB 限制 + CSP 限制，同时保证授权安全。

### 5.1 三条上传路径

1. **直传主线路**：`https://ycfs-dayu.biomamba.cn:12204/transfer/upload`
2. **直传备用线路**：`https://ycfs-files.biomamba.cn:34080/transfer/upload`
3. **同源中继**：`/YCFS_APP/api/transfer/relay`（整包 ≤ 1 MiB）或分段暂存（> 1 MiB 的整份上传）

### 5.2 关键机制

- 先 `POST /api/transfer/grant` 拿一次性授权，再带授权直传；
- 直传前用 `HEAD /transfer/upload` 探测；Dayu 返回 `405 + X-YCFS-Direct: dayu-12204-v1`；
- 探测失败自动切换备用/中继，并写 `__Secure-ycfs-file-edge` Cookie 记录路由 90 秒；
- 被 CSP 拦截时监听 `securitypolicyviolation`，改走 `/api/transfer/relay`；
- 中继上限 `RELAY_MAX_BODY = 1048576`（与 Go 服务端 `transferRelayMaxBody` 对齐；测试会读前端常量）；
- 分段大小 `RELAY_PART = 1 MiB - 16 KiB`（与 Go `chatPartRelayMaxPart` 对齐）；
- 直传口 429 `transfer_busy` / 503 `transfer_unavailable` 按 `Retry-After` 退避重试；
- 分段中继用 `X-Relay-Offset / X-Relay-Total / X-Relay-Type`，服务端回 409 `relay_offset` 时接着发；
- 技能包上限 64 MB；单个技能文件 > 2 MB 不保存，提示放「文件」区。

### 5.3 上传端点

`/api/files/upload`、`/api/files/upload-part`、`/api/chat/upload-part`、`/api/chat/attach`、`/api/chat/upload-relay`、`/api/chat/upload-state`、`/api/skills/files`、`/api/envs/upload`、`/api/cloudtool/upload`、`/api/avatar`、`/api/voice/asr`、`/api/voice/tts`、`/api/invoices/upload`、`/api/promotion/evidence`。

---

## 6. 内核四：账号、认证与权限

### 6.1 账号体系

- **APP 账号**：邮箱/昵称 + 密码；注册要邮箱验证码（6 位）+ 强密码；支持微信登录、忘记密码（邮箱验证码重设）。
- **官网账号**：手机号密码/短信（实测验证码 4 位）+ 微信授权；官网接口是 PHP。
- **统一桥**：`/api/website-account` 支持 `status / enter / login / website / logout / preview / confirm / bind` 等动作；官网登录后回 APP 并绑定微信。
- 本地凭证：`localStorage` 的 `kouling` / `hyid` / `userinfo`，以 `{shu, shijian}` 形式保存；`sessionStorage` 存 `biomamba-account-intent`、`dsapp-pane` 等。
- **单点踢出**：`kicked` 时只清本浏览器凭证，跳 `/login?kicked=1`；每 10 秒/窗口聚焦检查 `/api/website-account status`。
- **401 统一守卫**：chat.js 顶部包住 `window.fetch` 与 XHR，任何 401 只跳一次登录页并带 `next` 回跳；静态资源、`/healthz`、`/login` 豁免；外域文件服务器 401 不算登录失效。

### 6.2 权限边界

- 对话、文件、技能、任务、账单的可见性由服务端按账号判定；
- 文件管理区按账号隔离；
- 管理员分「平台管理员 / 项目管理员」；**系统提示词接口 `/api/admin/prompt` 仅平台管理员**，注释明确说明防止「curl 一下拿到全部系统提示词正文」；
- 后台提示词支持场景切换：**对话 / 自动执行**；提示词按片段管理（key/label/body/scene），支持新增、保存、恢复默认、删除。

### 6.3 安全设计点

- 重置密码有 `registration_csrf` + `challenge` 隐藏字段；
- `safeNext` 只允许站内路径，防开放重定向；
- 上传授权一次性、直传域名固定白名单（HTTPS + 路径 `/transfer/upload` + 无 query/hash/userinfo）；
- 服务端渲染 HTML 片段，但前端使用 DOM/textContent 处理服务端 JSON，降低 XSS 面；
- 401 guard 防止并发请求排队跳转。

---

## 7. 内核五：计费与运营

- 账户单位 **bit**；新登录账号运行态显示 10.00 bit；
- 计费类型（`bit.js` 内置文案）：模型调用、任务算力、语音通话、任务评估、技能生成、算力计量、文件存储、上传、下载、技能推荐、内容修订、核对补扣等；
- 收入/支出类型：签到、注册赠额、邀请奖励、兑换券、推广奖励、在线充值、充值赠送、管理员发放、教案/技能成交分成、购买教案/技能、账号合并等；
- 页面：`/api/bit`、`/api/recharge`、`/api/invoices`、`/api/promotion`、`/api/account-usage`、`/api/session-bill`、`/api/channel-usage`、`/api/channel-cash`、`/api/bit/balance-alert`；
- 支付：微信支付 / 支付宝；开票；分享素材/推广活动；终身订阅；
- 模型线路计费：模型列表带折扣（运行态看到 5 折）、有模型线路故障后台定时复测（更新记录）。

---

## 8. API 面（106 个，按域归类）

### 账号/认证
`/api/website-account`、`/api/user-profile`、`/api/avatar`、`/api/account/notices`、`/api/account/forum-reply-mail`、`/api/account-usage`、`/api/api-access`、`/api/leave`

### 会话/Agent
`/api/chat`、`/api/chat/`、`/api/chat/messages`、`/api/chat/attach`、`/api/chat/upload-part`、`/api/chat/upload-relay`、`/api/chat/upload-state`、`/api/chat/reference-files`、`/api/chat-suggestions`、`/api/chat-script-proposals`、`/api/stream`、`/api/new-session`、`/api/session/status`、`/api/session-model`、`/api/session-bill`、`/api/search`、`/api/panel-size`、`/api/nav-order`

### 模型
`/api/model`、`/api/platform-models`、`/api/sync`、`/api/settings`、`/api/acceleration`、`/api/acceleration-selection`

### 技能/内容市场
`/api/skills`、`/api/skills/files`、`/api/content-market`、`/api/lesson`、`/api/share`、`/api/tutorial-cover`

### 环境/算力
`/api/envs`、`/api/envs/upload`、`/api/personal-compute`、`/api/personal-ocr/v1/`、`/api/compute-nodes`、`/api/compute-load`（后台）

### 文件/代码者
`/api/files`、`/api/files/upload`、`/api/files/upload-part`、`/api/files/upload-state`、`/api/server-files`、`/api/dl`、`/api/raw`、`/api/preview`、`/api/coder/document`、`/api/coder/notebook`、`/api/coder/notebook/cell-run`、`/api/coder/notebook/md-html`、`/api/coder/replay`、`/api/office/pptx-edit`、`/api/office/pptx-text`、`/api/report-page`、`/api/report-crop`

### 传输
`/api/transfer/grant`、`/api/transfer/relay`、`/api/transfer/diagnostic`

### 任务/自动化
`/api/tasks`、`/api/cloudtool`、`/api/cloudtool/access`、`/api/cloudtool/upload`

### 文献/论坛/语音
`/api/lit`、`/api/lit/paper`、`/api/forum`、`/api/forum-image`、`/api/voice`、`/api/voice/asr`、`/api/voice/tts`、`/api/voice/availability`

### 计费/运营
`/api/bit`、`/api/bit/balance-alert`、`/api/recharge`、`/api/invoices`、`/api/invoices/file`、`/api/invoices/upload`、`/api/promotion`、`/api/promotion/launch`、`/api/promotion/material`、`/api/promotion/share-settings`、`/api/promotion/evidence`、`/api/channel-usage`、`/api/channel-cash`

### 后台/帮助/其他
`/api/admin`、`/api/admin/prompt`、`/api/admin/teams`、`/api/admin/compute-nodes`、`/api/admin/compute-load`、`/api/help`、`/api/public-feature-help`、`/api/notice/preferences`、`/api/skin`、`/api/art/tree`、`/api/art/card`、`/api/art/delete`

---

## 9. 运行态实测（登录后）

| 项目 | 实测 |
|---|---|
| 账号 | 本人邮箱原账号（已重设密码后登录成功，敏感信息已脱敏） |
| 昵称 | 灵敏度加满 |
| 余额 | 10.00 bit |
| 默认模型 | `deepseek-v4.1-flash`，5 折，Biomamba服务器 |
| 技能库 | 2436 条，244 页，10 条/页 |
| 环境 | 11 个 conda 环境 + 模板环境 |
| 页面模块 | 会话、代码者、技能、环境、设置、帮助、文献速递、论坛、Biomamba_bit |

---

## 10. 安全与隔离设计总结

1. **权限永远在服务端**：前端只发状态与动作，不在客户端做可见性/角色判断。
2. **提示词平台管理员隔离**：普通项目管理员也拿不到系统提示词。
3. **文件隔离**：账号级文件区 + 会话级工作区 + 环境级隔离。
4. **上传最小权限**：一次性 grant → 指定边缘域名 → 固定路径 → 过期失效。
5. **SSE 与 tick 分离**：避免长正文与周期快照互相覆盖，减少重复传输。
6. **状态指纹/三态协议**：减少 HTML 全量重绘与用户体验抖动。
7. **迁移期双轨**：R Shiny 语义仍在服务端，Go 侧逐页补齐；大量测试用前端常量反向钉住后端上限，防止两端漂移。

---

## 11. 还没看到的部分（未知/边界）

诚实说明，以下内容**没有**通过本次前端逆向获得：

1. **Go 服务端源码/二进制未取得**：内部实现（Agent 循环、工具调用、模型路由、数据库 schema）只能从注释与 API 推断；
2. **系统提示词正文未取得**：`/api/admin/prompt` 仅平台管理员，未越权；
3. **模型供应商与密钥**：运行态只看到平台线路和模型名；用户自带 Key 的存储加密方式只能依据页面文案；
4. **R 旧版仓库**：只在注释中看到 `R/mod_*.R` 名称，未拿到源码；
5. **真实执行内核**：代码在哪台机器/容器跑、技能如何注入上下文、工具调用协议（OpenAI tools / MCP）未在公开前端出现；
6. **数据库与队列**：会话、任务、账单的存储与调度实现不可见。

---

## 12. 对「vibe coding」面试可聊的点

1. **这不是“一句话生成”的玩具**：它是把 AI Agent 工作流做成可计费、可隔离、可审计的 SaaS。
2. **代码风格是“注释驱动”**：每个前端文件头部都有极长的「为什么这样写 / 踩过的坑 / 对应 Go 文件 / 对应测试」；这类注释通常是 AI 辅助 + 强测试护栏的产物。
3. **前后端契约“服务端权威 + HTML 片段”**：不是主流 React 栈，但极大降低前端复杂度；代价是状态同步协议（tick / SSE / 指纹 / 三态）非常讲究。
4. **传输层是工程精华**：CSP、nginx 1MiB、直传边缘、一次性授权、分段中继、故障切换，是典型“生产环境逼出来的架构”。
5. **迁移工程**：R Shiny → Go，逐页搬迁，前端注释作为迁移文档，测试反向读取 JS 常量防止漂移。
6. **产品闭环**：模型/算力/技能/环境/文件/代码/任务/文献/论坛/计费/分享/教案，形成生信分析闭环。

---

## 13. 复现命令

```powershell
# 1. REA 分析公开页 JS
rea analyze-javascript-application "F:\AAA秋招\AAA方向\01生信岗位\rea-YCFS\js" \
  --detail summary --evidence_output "F:\AAA秋招\AAA方向\01生信岗位\rea-YCFS\evidence-js.json" --format json

# 2. REA 分析登录后 JS
rea analyze-javascript-application "F:\AAA秋招\AAA方向\01生信岗位\rea-YCFS\js-auth" \
  --detail summary --evidence_output "F:\AAA秋招\AAA方向\01生信岗位\rea-YCFS\evidence-auth-js.json" --format json

# 3. 提取 API 端点
node "F:\AAA秋招\AAA方向\01生信岗位\rea-YCFS\analyze-endpoints.mjs"
```
