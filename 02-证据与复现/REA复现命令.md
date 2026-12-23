# REA 复现命令

> 前提：本机已安装 Node.js、`rea` CLI（6.8.0）与 ego-browser；登录态使用本人账号。

## 1. 采集前端资产（ego-browser）

脚本见本地工作区 `rea-YCFS/round-04.mjs`、`round-27.mjs`：

- 未登录：抓 `/YCFS_APP/` 与 `/register` 的静态 JS/CSS；
- 登录后：抓 `/YCFS_APP/?pane=chat` 的 52 个 JS 模块与运行时资源清单。

> 说明：这些采集脚本只访问公开页面与本人已登录页面，不导出 cookie/token。

## 2. 静态重建（REA）

```powershell
# 公开页 JS
rea analyze-javascript-application "F:\AAA秋招\AAA方向\01生信岗位\rea-YCFS\js" `
  --detail summary `
  --evidence_output "F:\AAA秋招\AAA方向\01生信岗位\rea-YCFS\evidence-js.json" `
  --format json

# 登录后 JS（52 模块）
rea analyze-javascript-application "F:\AAA秋招\AAA方向\01生信岗位\rea-YCFS\js-auth" `
  --detail summary `
  --evidence_output "F:\AAA秋招\AAA方向\01生信岗位\rea-YCFS\evidence-auth-js.json" `
  --format json
```

## 3. 提取端点

```powershell
node "F:\AAA秋招\AAA方向\01生信岗位\rea-YCFS\analyze-endpoints.mjs"
```

## 4. 运行时验证

- 登录后打开「技能」页：统计“共 2436 条，第 1 / 244 页”；
- 打开「环境」页：统计 11 个 conda 环境；
- 打开会话页模型选择器：默认 `deepseek-v4.1-flash`（5 折，Biomamba服务器）；
- 账号余额：10.00 bit。

## 5. 证据边界

- 未调用 `/api/admin/prompt`；
- 未做任何越权请求；
- 未在仓库保存 token、cookie、密码。
