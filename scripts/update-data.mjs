// 生成首页数据：抓取 GitHub 仓库动态，接上一份数据里的星标曲线，写出新的 status.json。
// 由 GitHub Actions 每 5 分钟运行一次（见 .github/workflows/update-data.yml），结果推到 data 分支。
// 用法：node scripts/update-data.mjs <上一份 status.json，可不存在> <输出路径>
// 环境变量：REPO（被跟踪的仓库）、SITE_REPO（本站仓库）、GITHUB_TOKEN（可选，提高接口额度）

import { existsSync, readFileSync, writeFileSync } from "node:fs";

const API = "https://api.github.com";

function gh(env, path) {
  const headers = {
    Accept: "application/vnd.github+json",
    "User-Agent": "rattle.wiki",
    "X-GitHub-Api-Version": "2022-11-28",
  };
  if (env.GITHUB_TOKEN) headers.Authorization = `Bearer ${env.GITHUB_TOKEN}`;
  return fetch(API + path, { headers }).then(async (res) => {
    if (!res.ok) throw new Error(`GitHub ${res.status} ${path}: ${(await res.text()).slice(0, 200)}`);
    return res.json();
  });
}

// 本站仓库星标：走搜索接口，额度与普通接口分开计算
const siteRepo = (env) =>
  gh(env, `/search/repositories?per_page=1&q=${encodeURIComponent(`repo:${env.SITE_REPO}`)}`).then((r) => {
    const repo = r.items?.[0];
    return repo ? { full_name: repo.full_name, url: repo.html_url, stars: repo.stargazers_count } : null;
  });

const count = (env, q) =>
  gh(env, `/search/issues?per_page=1&q=${encodeURIComponent(`repo:${env.REPO} ${q}`)}`).then((r) => r.total_count);

function toItem(i) {
  const pr = i.pull_request;
  let state = i.state;
  if (pr && pr.merged_at) state = "merged";
  else if (i.draft && state === "open") state = "draft";
  return {
    number: i.number,
    title: i.title,
    url: i.html_url,
    kind: pr ? "pr" : "issue",
    state,
    user: i.user?.login,
    avatar: i.user?.avatar_url,
    comments: i.comments,
    labels: (i.labels || []).map((l) => ({ name: l.name, color: l.color })),
    created_at: i.created_at,
    updated_at: i.updated_at,
    closed_at: i.closed_at,
  };
}

async function fetchSnapshot(env) {
  const repo = env.REPO;
  // 仓库信息必须成功，其余接口失败时降级为空
  const repoInfo = await gh(env, `/repos/${repo}`);
  const [issues, commits, releases, openIssues, closedIssues, openPrs, mergedPrs, site] = await Promise.allSettled([
    gh(env, `/repos/${repo}/issues?state=all&sort=updated&direction=desc&per_page=30`),
    gh(env, `/repos/${repo}/commits?per_page=10`),
    gh(env, `/repos/${repo}/releases?per_page=5`),
    count(env, "is:issue is:open"),
    count(env, "is:issue is:closed"),
    count(env, "is:pr is:open"),
    count(env, "is:pr is:merged"),
    env.SITE_REPO ? siteRepo(env) : Promise.resolve(null),
  ]);
  const val = (r, d) => (r.status === "fulfilled" ? r.value : d);
  for (const r of [issues, commits, releases, openIssues, closedIssues, openPrs, mergedPrs, site]) {
    if (r.status === "rejected") console.warn("部分抓取失败:", r.reason?.message);
  }

  const openPrCount = val(openPrs, null);
  return {
    site: val(site, null),
    repo: {
      full_name: repoInfo.full_name,
      url: repoInfo.html_url,
      description: repoInfo.description,
      language: repoInfo.language,
      license: repoInfo.license?.spdx_id,
      stars: repoInfo.stargazers_count,
      forks: repoInfo.forks_count,
      watchers: repoInfo.subscribers_count,
      created_at: repoInfo.created_at,
      pushed_at: repoInfo.pushed_at,
      default_branch: repoInfo.default_branch,
    },
    counts: {
      // open_issues_count 同时包含议题和合并请求，搜索失败时用它兜底
      open_issues: val(openIssues, openPrCount == null ? repoInfo.open_issues_count : repoInfo.open_issues_count - openPrCount),
      closed_issues: val(closedIssues, null),
      open_prs: openPrCount,
      merged_prs: val(mergedPrs, null),
    },
    activity: val(issues, []).map(toItem),
    commits: val(commits, []).map((c) => ({
      sha: c.sha.slice(0, 7),
      url: c.html_url,
      message: c.commit.message.split("\n")[0],
      author: c.author?.login || c.commit.author?.name,
      avatar: c.author?.avatar_url,
      date: c.commit.committer?.date || c.commit.author?.date,
    })),
    releases: val(releases, []).map((r) => ({
      tag: r.tag_name,
      name: r.name,
      url: r.html_url,
      published_at: r.published_at,
      prerelease: r.prerelease,
    })),
  };
}


// 星标曲线降采样：近 24 小时保留原始点，1~7 天每小时一个点，更早每天一个点（取每段最后一个）
const HOUR = 3600_000, DAY = 86400_000;
export function compactSeries(points, now) {
  const out = [];
  let lastKey = null;
  for (const p of points) {
    const age = now - p[0];
    const key = age < DAY ? `r${p[0]}` : age < 7 * DAY ? `h${Math.floor(p[0] / HOUR)}` : `d${Math.floor(p[0] / DAY)}`;
    if (key === lastKey) out[out.length - 1] = p;
    else out.push(p);
    lastKey = key;
  }
  return out;
}

// 补齐“开始记录之前”的星标历史。GitHub 已不公开每个星标的时间，
// 改用 ClickHouse 公开的 GitHub 事件数据集（点星即 WatchEvent）按小时累计；
// 数据集有几天延迟，没补齐前每次都试一下，补齐后打上标记不再请求
const CLICKHOUSE = "https://play.clickhouse.com/?user=play";
// since：自行记录的起点，早于它的点全部由这里重新生成（可重复执行，数据集追上多少补多少）
async function backfill(env, series, since) {
  const until = Math.floor(since / 1000);
  const sql = `SELECT toUnixTimestamp(toStartOfHour(created_at)) AS h, count() AS c,
      (SELECT toUnixTimestamp(max(created_at)) FROM github_events) AS ingested
    FROM github_events
    WHERE repo_name = '${env.REPO.replace(/'/g, "")}' AND event_type = 'WatchEvent' AND created_at < toDateTime(${until})
    GROUP BY h ORDER BY h FORMAT JSONCompact`;
  const res = await fetch(CLICKHOUSE, { method: "POST", body: sql, headers: { "User-Agent": "rattle.wiki" } });
  if (!res.ok) throw new Error(`ClickHouse ${res.status}`);
  const rows = (await res.json()).data || [];
  if (!rows.length) return { series, done: false };
  // 只取数据集已完整收录的小时，按小时末尾记累计值
  const ingested = rows[0][2] * 1000;
  const early = [];
  let total = 0;
  for (const [h, c] of rows) {
    total += Number(c);
    const ts = (h + 3600) * 1000;
    if (ts > ingested || ts >= since) break;
    early.push([ts, total]);
  }
  // 数据集已收录到记录起点之后，就算补齐了
  return { series: [...early, ...series.filter((p) => p[0] >= since)], done: ingested >= since };
}

async function main() {
  const [prevPath, outPath] = process.argv.slice(2);
  if (!outPath) throw new Error("用法：node scripts/update-data.mjs <上一份 status.json> <输出路径>");
  const env = {
    REPO: process.env.REPO || "anthropics/rattle",
    SITE_REPO: process.env.SITE_REPO || "",
    GITHUB_TOKEN: process.env.GITHUB_TOKEN || "",
  };
  const prev = prevPath && existsSync(prevPath) ? JSON.parse(readFileSync(prevPath, "utf8")) : {};
  const data = await fetchSnapshot(env);
  const now = Date.now();
  let series = [...(prev.stars_series || []), [now, data.repo.stars]];
  const recordedSince = prev.recorded_since ?? series[0][0];
  let backfilled = prev.backfilled === true;
  if (!backfilled) {
    try {
      ({ series, done: backfilled } = await backfill(env, series, recordedSince));
    } catch (e) {
      console.warn("早期星标历史补齐失败:", e.message);
    }
  }
  const out = { fetched_at: now, ...data, stars_series: compactSeries(series, now), recorded_since: recordedSince, backfilled };
  writeFileSync(outPath, JSON.stringify(out));
  console.log(`已生成 ${outPath}：stars ${data.repo.stars}，曲线 ${out.stars_series.length} 点，早期历史${backfilled ? "已补齐" : "未补齐"}`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
