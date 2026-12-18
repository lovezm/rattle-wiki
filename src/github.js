// 抓取 GitHub 仓库数据，整理成首页需要的快照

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

export async function fetchSnapshot(env) {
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

// 定时任务入口：抓取并写入 D1
export async function refresh(env) {
  const data = await fetchSnapshot(env);
  const now = Date.now();
  await env.DB.batch([
    env.DB.prepare(
      "INSERT INTO snapshot (id, fetched_at, data) VALUES (1, ?1, ?2) ON CONFLICT(id) DO UPDATE SET fetched_at = ?1, data = ?2"
    ).bind(now, JSON.stringify(data)),
    env.DB.prepare("INSERT OR REPLACE INTO metrics (ts, stars, forks, open_issues, open_prs) VALUES (?, ?, ?, ?, ?)").bind(
      now,
      data.repo.stars,
      data.repo.forks,
      data.counts.open_issues ?? 0,
      data.counts.open_prs ?? 0
    ),
  ]);
  return { fetched_at: now, stars: data.repo.stars };
}

// 补齐“开始自行记录之前”的星标历史。
// GitHub 已不公开每个星标的时间，这里改用 ClickHouse 公开的 GitHub 事件数据集（点星即 WatchEvent），
// 按小时累计。数据集有几天延迟，所以每小时尝试一次，补齐后不再请求。
const CLICKHOUSE = "https://play.clickhouse.com/?user=play";

export async function backfillStarHistory(env) {
  const first = await env.DB.prepare("SELECT MIN(ts) AS ts FROM metrics").first();
  if (!first?.ts) return { skipped: "no metrics yet" };
  const last = await env.DB.prepare("SELECT MAX(ts) AS ts FROM star_history").first();
  // 已补到开始记录前一小时以内，无需再补
  if (last?.ts && last.ts >= first.ts - 3600_000) return { skipped: "complete" };

  const repo = env.REPO.replace(/'/g, "");
  const until = Math.floor(first.ts / 1000);
  const sql = `SELECT toUnixTimestamp(toStartOfHour(created_at)) AS h, count() AS c,
      (SELECT toUnixTimestamp(max(created_at)) FROM github_events) AS ingested
    FROM github_events
    WHERE repo_name = '${repo}' AND event_type = 'WatchEvent' AND created_at < toDateTime(${until})
    GROUP BY h ORDER BY h FORMAT JSONCompact`;
  const res = await fetch(CLICKHOUSE, { method: "POST", body: sql, headers: { "User-Agent": "rattle.wiki" } });
  if (!res.ok) throw new Error(`ClickHouse ${res.status}`);
  const rows = (await res.json()).data || [];
  if (!rows.length) return { skipped: "dataset not caught up" };

  // 只写入数据集已完整收录的小时，按小时末尾记累计值
  const ingested = rows[0][2] * 1000;
  let total = 0;
  const stmts = [];
  for (const [h, c] of rows) {
    total += Number(c);
    const ts = (h + 3600) * 1000;
    if (ts > ingested || ts >= first.ts) break;
    stmts.push(env.DB.prepare("INSERT OR REPLACE INTO star_history (ts, stars) VALUES (?, ?)").bind(ts, total));
  }
  if (stmts.length) await env.DB.batch(stmts);
  return { inserted: stmts.length };
}
