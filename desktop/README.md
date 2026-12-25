# desktop · 灵敏度加满的工作台 Windows 客户端

这是一个 **.NET 9 + WinForms + WebView2** 的原生桌面壳，不使用 Electron。

它加载的前端和 Web 端是**同一份 `web/dist`**：

- 网页端：`http://127.0.0.1:8000/`
- 桌面端：同一个地址，包在原生窗口里，按 F5 刷新、Ctrl+Shift+I 打开开发者工具、F11 最大化。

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

需要 .NET 9 SDK，以及 WebView2 Runtime（Windows 10/11 通常自带）。

```powershell
cd desktop\YcfsWorkbench
dotnet build -c Release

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
