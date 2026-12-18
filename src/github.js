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
    // 指标只保留 180 天
    env.DB.prepare("DELETE FROM metrics WHERE ts < ?").bind(now - 180 * 86400_000),
  ]);
  return { fetched_at: now, stars: data.repo.stars };
}
