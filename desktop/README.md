# desktop · 灵敏度加满的工作台 Windows 客户端

这是一个 **.NET 9 + WinForms + WebView2** 的原生桌面壳，不使用 Electron。

它加载的前端和 Web 端是**同一份 `web/dist`**：

- 网页端：`http://127.0.0.1:8000/`
- 桌面端：同一个地址，包在原生窗口里，按 F5 刷新、Ctrl+Shift+I 打开开发者工具、F11 最大化。

## 自包含运行

安装包里同时带有 `ycfs-backend.exe`（PyInstaller 打包的 FastAPI 后端）：

- 桌面端启动时先探测配置地址；
- 若不可用，就在本机 `127.0.0.1` 找空闲端口（从 8000 起）启动内置后端；
- 等待 `/api/health` 通过后再加载界面；
- 退出桌面端时只关闭它自己启动的后端进程；
- 数据目录：`%LOCALAPPDATA%\YcfsWorkbench\data`（不写安装目录）。

如果 8000 上已经有健康的开发后端，它会直接复用，不会重复启动。

## 配置

`appsettings.json`（跟 exe 放在一起）：

```json
{ "webUrl": "http://127.0.0.1:8000/" }
```

也可用环境变量覆盖：

```powershell
$env:YCFS_WEB_URL = "https://your-domain.example/"
```

## 构建

需要 .NET 9 SDK、Python 3.10+、PyInstaller，以及 WebView2 Runtime（Windows 10/11 通常自带）。

```powershell
# 1) 前端
cd web
npm run build

# 2) 内置后端 exe
cd ..\server
python -m pip install pyinstaller
python -m PyInstaller --noconfirm --clean --onefile --name ycfs-backend `
  --add-data "..\web\dist;web\dist" `
  --add-data "app\data;app\data" `
  --collect-all uvicorn --collect-all fastapi --collect-all starlette `
  --collect-submodules app --hidden-import multipart run_server.py

# 3) 桌面客户端（会把 server\dist\ycfs-backend.exe 一起带进发布目录）
cd ..\desktop\YcfsWorkbench
dotnet publish -c Release -r win-x64 --self-contained true `
  -p:PublishSingleFile=false -p:DebugType=None -p:DebugSymbols=false `
  -o publish\win-x64
```

## 生成安装包

需要 Inno Setup 6：

```powershell
cd desktop\installer
& "$env:LOCALAPPDATA\Programs\Inno Setup 6\ISCC.exe" YcfsWorkbench.iss
```

输出：

```text
desktop\dist-installer\YcfsWorkbench-Setup-0.1.0.exe
```

## 已验证

- `dotnet build -c Release`：成功（0 errors）；
- `dotnet publish win-x64 self-contained`：成功；
- Inno Setup 编译安装包：成功（约 36.7 MB）；
- 静默安装 `/VERYSILENT`：退出码 0；
- 安装后的 `YcfsWorkbench.exe`：进程正常存活，WebView2 数据目录创建成功。

## 边界

- 安装包目前是 **Windows x64**；Linux 继续使用浏览器访问同一套 Web。
- 桌面端是**薄客户端**：后端仍然需要单独运行 `server/`（FastAPI），或者指向已部署的云端地址。
- 没有内嵌 DSH/后端二进制，因此安装包很小；真正的 Agent 能力在服务端。
