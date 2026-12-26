# SUBHUB — Cloudflare 原生 Workers 版

本项目不使用 Next.js、OpenNext、Prisma 或 SQLite。前端为 React + Vite，API 为 Hono，运行于 Cloudflare Workers；持久化数据使用 D1。包含会员中心、管理员后台、上游管理、公告及订阅入口，不包含套餐、订单、支付或操作日志功能。

## 本地开发

要求 Node.js 20.9+。

```bash
npm install
npx wrangler d1 create subhub-db
```

将创建结果中的 `database_id` 填入 `wrangler.jsonc`，然后：

```bash
npm run db:local
npm run dev
```

本地 Vite/Cloudflare 插件会运行 Worker 与 D1 本地模拟环境。

## GitHub + Cloudflare 部署

1. 将本项目推送到 GitHub。
2. 在 Cloudflare Workers Builds 中连接该 GitHub 仓库。
3. 构建命令 `npm run build`；部署命令 `npx wrangler deploy`。
4. 在 Cloudflare D1 创建全新的 `subhub-db`，将真实 `database_id` 写入 `wrangler.jsonc`。
5. 在 Worker 设置中绑定 D1，binding 名称必须为 `DB`；静态资源由 Vite/Cloudflare 插件配置。
6. 设置 Worker Secret：`AUTH_SECRET`（至少 32 字节随机值）。
7. 首次部署前执行 `npm run db:remote`，只会按当前结构初始化新数据库。项目不会创建任何预置用户；请通过受控的安全流程创建管理员账户后再开放访问。

请勿将账号密码或其他秘密写入源码、SQL 种子文件或版本库。公网部署前务必设置强随机 `AUTH_SECRET`，并通过受控渠道创建独立的管理员凭据。

## 当前边界 / 上线前必做

- 订阅内容目前仍为占位文本；需对接实际服务商 API 才能生成真实配置。
- 生产前还需增加登录限流、CSRF/Origin 校验、密码修改/重置流程、管理员操作二次确认、备份与恢复演练、监控告警。
- 用户密码使用 PBKDF2-HMAC-SHA256（100,000 次迭代，受 Cloudflare Workers WebCrypto 上限约束）；所有用户应设置独立强密码。

## 技术结构

- `src/react-app`：React SPA 与会员/管理界面
- `src/worker/index.ts`：Hono API Worker、Cookie 会话与 D1 数据访问
- `migrations/`：D1 SQL 迁移
- `wrangler.jsonc`：Worker、静态资源和 D1 绑定
