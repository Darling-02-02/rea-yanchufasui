# 06 · 外部 DSH 内核承载

本项目现在有一个独立的 DSH Web 内核启动器，专门承载 `rea-yanchufasui` 工作台。

## 与桌面端的隔离

| 项目 | 桌面端 | 外部端 |
|---|---|---|
| DSH_HOME | 用户原来的桌面 DSH | `rea-yanchufasui/dsh-external/.dsh` |
| 端口 | 不改 | `3097` |
| workspace.json | 不改 | 外部目录独立一份 |
| sessions / memories / logs | 不改 | 外部目录独立一份 |
| plugin node_modules | 不复制数据；只通过 junction 复用依赖 | 外部运行状态仍在自己的 `.dsh` |
| 工作区 | 用户原桌面项目 | `rea-yanchufasui` |

## 启动

### Windows

```powershell
cd F:\AAA秋招\AAA方向\01生信岗位\rea-yanchufasui
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/start-external-dsh.ps1
```

### Linux/macOS

```bash
cd rea-yanchufasui
bash scripts/start-external-dsh.sh
```

启动后访问终端输出的：

```text
http://127.0.0.1:3097/?token=...
```

## 当前验证结果

- 外部 DSH Web 正常启动；
- 页面中只出现 `rea-yanchufasui external DSH workbench` 工作区；
- 外部 `DSH_HOME`：`dsh-external/.dsh`；
- 桌面 DSH 的 `.dsh` 没有被作为外部实例的运行目录；
- Magpie 配置指向本机 `http://127.0.0.1:3425/v1`；
- 不兼容插件会被 DSH 自己跳过，不影响外部 Web 壳启动。

## 和真实复刻 Web 的关系

- 真实复刻系统：`http://127.0.0.1:8000/`
- 外部 DSH Web：`http://127.0.0.1:3097/?token=...`
- 外部 DSH 的 workspace 指向仓库根目录，因此它可以作为工作台的独立 Agent 内核；
- 两者不是同一个服务：8000 是复刻系统，3097 是 DSH 内核。

## 重要边界

外部 DSH 的依赖目录通过 junction 复用已有插件安装，避免再次复制大体积 `node_modules`；但运行数据、会话、工作区和存储全部写入 `dsh-external/.dsh`。不要把桌面端的 `.dsh` 直接设置给外部启动器。

---

## 融合工作台（你的 Electron workbench 壳 + 隔离 DSH + 复刻 Web）

`workbench-shell/` 是从 `lingmindu-workbench/我的工作台/外壳` 复制来的 Electron 壳（MIT，版权声明保留在 `workbench-shell/LICENSE`）。原仓库与桌面端 DSH 都没有被修改。

### 一条命令启动

```powershell
cd F:\AAA秋招\AAA方向\01生信岗位\rea-yanchufasui
node workbench-shell/scripts/start-fused-workbench.mjs
```

它做四件事：

1. 以 `DSH_HOME=dsh-external/.dsh` 启动**隔离的外部 DSH**（端口 3097）；
2. 从子进程输出里捕获本次 token，写入 `dsh-external/.dsh/external-token.json`；
3. 改写 `workbench-shell/scenarios/ycfs.json`（复刻 Web 面板，指向 `http://127.0.0.1:8000/`）；
4. 拉起 Electron 壳，注入 `DSH_EXTERNAL_URL` / `DSH_EXTERNAL_TOKEN` / `YCFS_INITIAL_SCENE=ycfs`。

壳启动后：

- 顶部场景栏多一个 **YCFS** 场景，整屏内嵌真实复刻 Web；
- 内置 **DSH 引擎** 标签通过 `harness:url` 走带 token 的外部 DSH 地址；
- 壳自己**不再启动任何 DSH**（`startServer()` 直接复用外部实例），因此不会碰桌面端。

### 复刻后端仍需单独运行

```powershell
cd F:\AAA秋招\AAA方向\01生信岗位\rea-yanchufasui
.\start.ps1        # FastAPI + web/dist，127.0.0.1:8000
```

### 本轮实测

- 融合壳启动成功：日志 `engine ready 0.1s`、`窗口可见 302ms`、guard 复核 `port=3097 listening+dsh=true token=有`；
- 隔离 DSH 进程与融合壳进程同时存活，token 已落盘（端口 3097）；
- 复刻后端 8000 保持运行；
- 桌面端 `C:\Users\Darling\.dsh` 未被写入。

### 已知限制

- 外部 DSH 的 profile 里有 2 个与当前 DSH 版本不兼容的插件被自动跳过（`dsh-lan-proxy`、`dsh-find-plugin`），`dsh-ops` 因配置段不兼容未激活；Web 壳与工作区不受影响；
- 融合壳的 DSH 标签依赖本次 token，外部 DSH 重启后需要重新执行融合启动脚本；
- `workbench-shell/` 只复制了外壳源码，不含 `node_modules`（Electron 运行时复用 `dsh-external/.dsh/electron`）。
