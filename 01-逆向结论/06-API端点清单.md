# 06 · API 端点清单

> 从登录后 52 个前端模块提取，共 **106 个** `/api/*` 端点；原始数据见 [`../02-证据与复现/endpoints.json`](../02-证据与复现/endpoints.json)（含来源文件）。

## 账号 / 认证

`/api/website-account`、`/api/user-profile`、`/api/avatar`、`/api/account/notices`、`/api/account/forum-reply-mail`、`/api/account-usage`、`/api/api-access`、`/api/leave`

## 会话 / Agent

`/api/chat`、`/api/chat/`、`/api/chat/messages`、`/api/chat/attach`、`/api/chat/upload-part`、`/api/chat/upload-relay`、`/api/chat/upload-state`、`/api/chat/reference-files`、`/api/chat-suggestions`、`/api/chat-script-proposals`、`/api/stream`、`/api/new-session`、`/api/session/status`、`/api/session-model`、`/api/session-bill`、`/api/search`、`/api/panel-size`、`/api/nav-order`

## 模型

`/api/model`、`/api/platform-models`、`/api/sync`、`/api/settings`、`/api/acceleration`、`/api/acceleration-selection`

## 技能 / 内容市场

`/api/skills`、`/api/skills/files`、`/api/content-market`、`/api/lesson`、`/api/share`、`/api/tutorial-cover`、`/api/tutorial-cover/custom/`

## 环境 / 算力

`/api/envs`、`/api/envs/upload`、`/api/personal-compute`、`/api/personal-ocr/v1/`、`/api/admin/compute-nodes`、`/api/admin/compute-load`

## 文件 / 代码者

`/api/files`、`/api/files/upload`、`/api/files/upload-part`、`/api/files/upload-state`、`/api/server-files`、`/api/dl`、`/api/raw`、`/api/preview`、`/api/coder/document`、`/api/coder/notebook`、`/api/coder/notebook/cell-run`、`/api/coder/notebook/md-html`、`/api/coder/replay`、`/api/office/pptx-edit`、`/api/office/pptx-text`、`/api/report-page`、`/api/report-crop`

## 传输

`/api/transfer/grant`、`/api/transfer/relay`、`/api/transfer/diagnostic`

## 任务 / 自动化 / 云工具

`/api/tasks`、`/api/cloudtool`、`/api/cloudtool/access`、`/api/cloudtool/upload`

## 文献 / 论坛 / 语音

`/api/lit`、`/api/lit/paper`、`/api/forum`、`/api/forum-image`、`/api/voice`、`/api/voice/asr`、`/api/voice/tts`、`/api/voice/availability`

## 计费 / 运营

`/api/bit`、`/api/bit/balance-alert`、`/api/recharge`、`/api/invoices`、`/api/invoices/file`、`/api/invoices/upload`、`/api/promotion`、`/api/promotion/launch`、`/api/promotion/material`、`/api/promotion/share-settings`、`/api/promotion/evidence`、`/api/channel-usage`、`/api/channel-cash`

## 后台 / 帮助 / 其他

`/api/admin`、`/api/admin/prompt`、`/api/admin/teams`、`/api/help`、`/api/public-feature-help`、`/api/notice/preferences`、`/api/skin`、`/api/art/tree`、`/api/art/card`、`/api/art/delete`

## 置信度

- ✅ 端点字符串均来自前端模块静态提取；部分带模板参数（如 `?sid=`）未展开；
- ◐ 动作参数/返回结构仅从调用点与注释推断，未逐条实测；
- ○ 后台端点权限与返回内容未验证。
