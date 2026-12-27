# SUBHUB

SUBHUB 是一套运行于 Cloudflare Workers 的会员与订阅管理应用。项目采用 React、TypeScript 和 Vite 构建前端，使用 Hono 提供 API，并通过 Cloudflare D1 保存业务数据。

## 功能范围

- 会员账号：邮箱验证码注册、邮箱与密码登录、邮箱验证码找回密码，以及登录后的密码修改。
- 会员服务：会员资料、VIP 授权与续期、订阅链接管理。
- 管理后台：会员、授权码、上游服务和公告管理。
- 订阅输出：支持 Clash、V2ray、Sing-box、Shadowrocket 和 Quantumult X 格式。

当前版本不包含套餐、订单、支付或操作日志功能。

## 技术组成

| 部分 | 技术或服务 |
| --- | --- |
| 前端 | React、TypeScript、Vite |
| API | Hono、Cloudflare Workers |
| 数据存储 | Cloudflare D1 |
| 邮件验证码 | Brevo Transactional Email API |
| 静态资源 | Cloudflare Workers Assets |

## 运行要求

- Node.js 20.9 或更高版本
- npm
- Cloudflare 账户，以及 Workers、D1 的使用权限
- 邮箱验证码功能所需的 Brevo API Key 和已验证发件邮箱

## 本地开发

安装依赖并应用本地 D1 迁移：

```bash
npm install
npm run db:local
```

启动本地开发环境：

```bash
npm run dev
```

Vite Cloudflare 插件会运行 Worker 和 D1 的本地模拟环境。若要在本地测试邮件验证码功能，请通过未纳入版本控制的 `.dev.vars` 文件配置所需邮件变量；不要将密钥提交到仓库。

## Cloudflare 配置

`wrangler.jsonc` 定义 Worker 名称、入口文件、静态资源绑定和 D1 数据库绑定。D1 绑定名称必须为 `DB`，静态资源绑定名称为 `ASSETS`。

部署到新环境时，可创建 D1 数据库并将 Cloudflare 返回的数据库 ID 填入 `wrangler.jsonc`：

```bash
npx wrangler d1 create subhub-db
```

已有环境应沿用其对应的数据库 ID，不要在生产部署时替换为新数据库。

Worker 需要配置以下环境变量：

| 名称 | 用途 | 要求 |
| --- | --- | --- |
| `AUTH_SECRET` | 签发和验证会话 Cookie | 必填；使用至少 32 字节的随机值 |
| `BREVO_API_KEY` | 调用 Brevo 发送验证码邮件 | 必填；以 Worker Secret 保存 |
| `BREVO_SENDER_EMAIL` | Brevo 已验证的发件邮箱 | 必填 |
| `BREVO_SENDER_NAME` | 邮件发件人显示名称 | 可选；默认显示为 `SUBHUB` |

不要将 API Key、会话密钥或用户凭据写入源码、迁移文件或版本库。

## 部署

首次部署或数据库结构更新前，确认 `wrangler.jsonc` 指向目标 D1 数据库，并应用远程迁移：

```bash
npm run db:remote
```

使用 Wrangler CLI 构建并部署：

```bash
npm run deploy
```

`npm run deploy` 会先执行生产构建，再运行 `wrangler deploy`。使用 Cloudflare Workers Builds 时，可将构建命令设为 `npm run build`，部署命令设为 `npx wrangler deploy`。

项目不会创建预置管理员账号。开放公网访问前，必须通过受控流程配置管理员账号，并确认 Worker Secrets、D1 绑定和邮件发件人均已完成设置。

## 账号与会话

注册和找回密码均使用邮箱验证码。验证码有效期为 10 分钟，连续错误次数和请求频率均有限制。注册尝试也设有频率限制。

会员密码长度要求为 10–128 位。登录后的会员可验证当前密码并直接修改密码，无需再次获取邮箱验证码。密码使用 PBKDF2-HMAC-SHA256 哈希存储。

会话由服务端签发并通过安全 Cookie 保存。勾选“保持登录”时，会话最长为 90 天；未勾选时最长为 30 天。管理员和会员会话分别管理。

## 订阅机制与运行边界

订阅接口会选择后台配置中首个状态为“正常”的上游，并根据订阅协议设置请求参数后转发上游响应。订阅内容、节点质量及客户端兼容性由上游服务提供。启用订阅前，应配置有效的公网 HTTPS 上游，并分别验证所需客户端格式。

生产环境仍需完善登录失败限流与异常尝试防护、CSRF/Origin 校验、管理员高风险操作二次确认、备份与恢复演练，以及监控告警。邮箱验证码请求和注册尝试目前已有频率限制。

## 项目结构

```text
src/react-app/       React 前端与会员、管理界面
src/worker/index.ts  Hono API、会话验证与 D1 数据访问
migrations/          D1 数据库迁移
wrangler.jsonc       Worker、静态资源和 D1 配置
```
