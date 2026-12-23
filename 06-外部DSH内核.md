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
