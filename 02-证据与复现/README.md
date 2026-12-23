# 02 · 证据与复现

## 1. REA Evidence

| 对象 | Evidence ID |
|---|---|
| 公开页 JS（8 模块） | `ev_16cc800dd0a13cd011de78e0c421612fb106a438bddb50209975161fb9f59ea6` |
| 公开页 summary | `ev_7b57f10cc5082cdb57244bb7ae86283e8b8f4292a040c639fd7c5ffac63ddf2a` |
| 登录后 JS（52 模块，3.33 MB） | `ev_1e78e22745d142451d9bcf93692370e89efba381526b0796d6f5b104740bafbd` |
| 登录后 summary | `ev_7c8984a4a3fdf39276c32f002ad4d3b0df24caf2d593344d66ff186295ebf704` |

> 完整体积较大（公开页约 18 MB、登录后约 187 MB），未直接放入仓库；本地路径：`rea-YCFS/evidence-js.json`、`rea-YCFS/evidence-auth-js.json`。

## 2. 文件

| 文件 | 内容 |
|---|---|
| [`endpoints.json`](endpoints.json) | 106 个端点 + 来源文件 |
| [`runtime-pages.json`](runtime-pages.json) | 技能库/环境页运行时文本 |
| [`runtime-models.json`](runtime-models.json) | 模型选择器运行时文本 |
| [`evidence-summary.json`](evidence-summary.json) | Evidence 元数据与统计 |
| [`置信度分级.md`](置信度分级.md) | ✅/◐/○ 三级定义 |
| [`REA复现命令.md`](REA复现命令.md) | 复现步骤 |

## 3. 采集时间与环境

- 采集日期：2026-12（按站点版本 `V23.21` 与系统时间记录）
- 浏览器：ego lite（Windows Chrome 158 UA）
- 工具：REA CLI 6.8.0
- 账号：本人账号（已登录；不在仓库中保存密码）

## 4. 置信度原则

- **已验证 ✅**：有静态字符串、运行时 DOM 文本或请求响应直接支撑；
- **推断 ◐**：来自注释、命名、错误文案、接口形状；
- **未知 ○**：前端不可见，需服务端源码/授权抓包。
