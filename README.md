# rattle.wiki

[anthropics/rattle](https://github.com/anthropics/rattle) 的社区文档站（非官方）。

- 首页展示项目介绍、星标趋势、议题 / 合并请求动态、最近提交
- 纯静态页面，没有数据库：GitHub Actions 每 5 分钟抓取一次 GitHub，生成 `status.json` 推到本仓库的 `data` 分支
- 留言板使用 [giscus](https://giscus.app)，留言保存在本仓库的 GitHub Discussions（Announcements 分类）

## 目录

```
public/                       静态页面（index.html、样式、脚本、giscus 主题）
src/index.js                  Worker：只把 data 分支上的 status.json 以 /data/status.json 转发出去，并缓存 1 分钟
scripts/update-data.mjs       抓取 GitHub 数据、维护星标曲线，生成 status.json
.github/workflows/update-data.yml   每 5 分钟运行上面的脚本，结果推到 data 分支
```

## 本地开发

```bash
npm install
npm run dev        # http://localhost:8787 ，数据直接读线上 data 分支
```

单独试跑数据脚本（第一个参数是上一份数据，不存在就从头开始）：

```bash
node scripts/update-data.mjs prev.json out.json
```

## 部署

```bash
npm run deploy
```

只有改页面或 Worker 时才需要部署；数据由 GitHub Actions 自动更新，不需要重新部署。
定时任务也可以在仓库的 Actions 页面手动运行（update-data → Run workflow）。

注意：GitHub 的定时任务高峰期可能延迟几分钟；仓库 60 天没有新提交时，定时任务会被 GitHub 自动停用，需要到 Actions 页面重新启用。
