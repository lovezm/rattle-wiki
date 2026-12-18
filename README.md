# rattle.wiki

[anthropics/rattle](https://github.com/anthropics/rattle) 的社区文档站（非官方）。

- 首页展示项目介绍、星标趋势、议题 / 合并请求动态、最近提交
- Cloudflare Worker 定时任务每 5 分钟抓取一次 GitHub，数据存 D1
- 留言板：GitHub 登录后留言，作者可删除自己的留言，`ADMIN_LOGINS` 中的管理员可删除任意留言

## 目录

```
src/index.js       路由、状态接口、留言接口、定时任务入口
src/github.js      GitHub 数据抓取与快照写入
src/auth.js        GitHub OAuth 登录与签名会话 Cookie
public/            首页静态文件（无需构建）
migrations/        D1 数据库结构
```

## 本地开发

```bash
npm install
cp .dev.vars.example .dev.vars   # 填写 SESSION_SECRET，登录相关可先留空
npm run db:migrate:local
npm run dev                      # http://localhost:8787
npm run fetch:local              # 另开终端，手动触发一次抓取
```

本地测试登录：在 GitHub 新建一个 OAuth App（Settings → Developer settings → OAuth Apps），
回调地址填 `http://localhost:8787/auth/callback`，把 Client ID / Secret 填进 `.dev.vars` 后重启。

## 部署到 Cloudflare

```bash
npx wrangler login
npx wrangler d1 create rattle-wiki          # 把输出的 database_id 填进 wrangler.jsonc
npm run db:migrate:remote
npx wrangler secret put SESSION_SECRET       # openssl rand -hex 32 生成
npx wrangler secret put GITHUB_CLIENT_ID     # 线上 OAuth App，回调 https://rattle.wiki/auth/callback
npx wrangler secret put GITHUB_CLIENT_SECRET
npx wrangler secret put ADMIN_LOGINS         # 可选
npx wrangler secret put GITHUB_TOKEN         # 可选，提高 GitHub 接口额度
npm run deploy
```

`wrangler.jsonc` 中的 `routes` 会把 Worker 绑定到 `rattle.wiki` 并自动创建 DNS 解析。
