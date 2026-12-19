# rattle.wiki 首页 + 仓库监控 + 留言板

## 目标
- 社区站首页：介绍 anthropics/rattle，展示项目进度（星标、复刻、开放议题/合并请求数、最近提交、最新议题与合并请求动态）
- 每 5 分钟自动抓取一次 GitHub 数据，无需手动更新
- 留言板：GitHub 登录后留言（作者可删自己的留言，管理员可删任意留言）
- 先本地跑通，之后一条命令部署到 Cloudflare

## 技术方案（单个 Cloudflare Worker，无前端构建）
- `wrangler.jsonc`：静态资源目录 `public/`，`/api/*` 交给 Worker；D1 数据库 `DB`；定时触发 `*/5 * * * *`
- `src/index.js`
  - `scheduled()`：调用 GitHub REST 接口（仓库信息、最近议题/合并请求、最近提交、发布），结果整体存成一条快照写入 D1；每轮追加一条指标记录到 `metrics`
  - `GET /api/status`：返回最新快照 + 最近动态
  - `GET /auth/login` → GitHub OAuth 授权（无额外权限范围，只读公开资料）；`GET /auth/callback` 换取用户信息后写入 HMAC 签名的会话 Cookie，不保存 GitHub 令牌；`POST /auth/logout`
  - `GET /api/me`：当前登录用户
  - `GET /api/messages`、`POST /api/messages`、`DELETE /api/messages/:id`：留言读写删；需登录，每人 30 秒 1 条，长度校验，校验 Origin 防跨站提交，前端转义输出
  - 本地密钥放 `.dev.vars`：`GITHUB_CLIENT_ID`、`GITHUB_CLIENT_SECRET`、`SESSION_SECRET`、可选 `ADMIN_LOGINS`
  - 首次访问时若还没有快照，后台立即抓取一次；本地用 `npm run fetch:local` 手动触发定时任务
- `migrations/0001_init.sql`：`snapshot`（最新快照）、`metrics`（星标等指标时间序列，画趋势）、`messages` 三张表
- `public/index.html` + `app.js` + `style.css`：纯静态页，前端拉接口渲染
- 可选密钥 `GITHUB_TOKEN`：未配置时匿名调用（每小时 60 次，5 分钟一轮约 4 次请求，够用）

## 步骤
- [x] 初始化 package.json、wrangler、D1 迁移
- [x] 实现抓取与快照存储
- [x] 实现 GitHub 登录与会话
- [x] 实现接口（状态、留言）
- [x] 首页与留言板前端
- [x] 本地运行，触发定时任务，浏览器验证页面与留言
- [x] 写部署说明（README）

- [x] 部署到 Cloudflare，绑定 rattle.wiki
- [ ] 线上 GitHub OAuth App + `wrangler secret put`（需站长本人操作）
- [x] 推送到 github.com/lovezm/rattle-wiki

## 回顾（2026-12-19）
- 本地：接口鉴权、跨站拦截、伪造会话、限流、空内容、转义均用 curl 与浏览器验证通过
- 线上：https://rattle.wiki 已上线，定时任务 `*/5 * * * *` 生效，首轮抓取成功（星标 6,251）
- D1 建在 ENAM 区域；若国内访问留言慢，可考虑以 `--location apac` 重建
- 留言登录在线上尚未开启，等 OAuth 密钥配置后自动出现登录按钮

## 中英双语（2026-12-19）
- [x] 默认英文；首次访问按浏览器语言自动识别（zh* → 中文）；顶栏按钮手动切换，选择存在 localStorage
- [x] 语言在页面头部内联脚本里决定，中文时先隐藏页面再替换文案，避免英文闪一下
- [x] 文案集中在 `public/i18n.js`；后端只返回错误码，前端按语言翻译；相对时间与数字用 Intl 本地化
- [x] 本地验证：中文浏览器自动显示中文、切换英文后刷新仍为英文、错误码正确；已部署到 rattle.wiki

## 留言置顶 + 右上角本站仓库星标（2026-12-19）
- [x] `migrations/0002_pin.sql`：messages 增加 pinned_at
- [x] `POST /api/messages/:id/pin`，仅 ADMIN_LOGINS 可用；置顶留言在第一页单独返回，排在最前
- [x] 本站仓库 `SITE_REPO` 星标走搜索接口（不占普通接口每小时 60 次额度）
- [x] 顶栏中小屏逐级收起，避免折行
- [x] 本地验证：普通用户 / 未登录 / 跨站置顶均被拒，管理员置顶、取消置顶、排序与分页正确

## 视觉改版 + 星标历史图（2026-12-19）
- [x] 参考 contentarchitecture.dev 的气质：纸色 + 深色区块交替、Geist 字体、等宽大写标签、点线账本、超大数字、橙色点缀
- [x] 原创字符艺术：类型论符号组成的旋转字符球体、浅深区块之间的字符溶解过渡
- [x] 星标历史图（24H / 7D / ALL），断轴显示开始记录前的“未记录”时段；默认 7D
- [x] GitHub 已不公开星标时间；每小时尝试从 ClickHouse 公开事件数据集补齐早期历史（目前数据集只到 12/16）
- [x] 指标不再只保留 180 天；接口按 24 小时原始 / 7 天按小时 / 更早按天返回
- [x] 本地与线上验证：桌面与手机布局、图表、置顶、登录按钮、字体加载
- 注意：/api/status 允许浏览器缓存 60 秒，接口格式变化后的第一分钟旧页面可能拿到旧格式数据

## 留言嵌套回复（2026-12-19）
- [x] `migrations/0004_replies.sql`：messages 增加 parent_id（直接回复对象）、root_id（所在楼层）、deleted_at（软删除占位）
- [x] `POST /api/messages` 支持 `parent_id`：父留言须存在且未删除；回复同样受 30 秒间隔与字数限制
- [x] 列表按顶层留言分页，本页楼层的回复一次性返回，前端组装成树
- [x] 删除：有回复的留言变为“该留言已删除”占位（同时取消置顶）；无回复则真删，并向上清理已无回复的占位
- [x] 置顶仅限未删除的顶层留言
- [x] 前端：行内回复框（Ctrl/⌘ + Enter 发送，切换语言保留草稿）；最多缩进两层，更深的回复在第二层平铺并标注“→ @某人”；置顶深色卡片内的回复配色；手机端缩小缩进与头像、头部整项换行
- [x] 本地验证：多级回复、父留言不存在 / 已删除 / 非法 id、跨站、未登录、越权删除、置顶回复被拒、软删除与连带清理、页面回复与删除、中英文、手机布局
- [x] 线上：迁移已应用，接口返回 replies，未登录回复返回 401

### 回顾
- 本地 wrangler dev 修改 .dev.vars 后需要重启才会生效（之前测试时改过管理员名单，服务一直沿用旧值）
