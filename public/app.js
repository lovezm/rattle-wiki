// rattle.wiki 首页：拉取仓库状态并渲染，留言板交互，中英文切换

import { LANGS, dict, initialLang, saveLang } from "./i18n.js";
import { renderStarChart } from "./chart.js";

const $ = (s, el = document) => el.querySelector(s);

let lang = initialLang();
const t = (key, vars = {}) =>
  (dict[lang][key] ?? dict.en[key] ?? key).replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? "");
const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const fmt = (n) => (n == null ? "—" : Number(n).toLocaleString(LANGS[lang]));

function ago(time) {
  const s = Math.max(0, (Date.now() - new Date(time).getTime()) / 1000);
  const rtf = new Intl.RelativeTimeFormat(LANGS[lang], { numeric: "auto" });
  if (s < 60) return t("time.just_now");
  if (s < 3600) return rtf.format(-Math.floor(s / 60), "minute");
  if (s < 86400) return rtf.format(-Math.floor(s / 3600), "hour");
  if (s < 86400 * 30) return rtf.format(-Math.floor(s / 86400), "day");
  return new Date(time).toLocaleDateString(LANGS[lang]);
}

// ---------- 图标 ----------
const ICONS = {
  issue_open: '<svg viewBox="0 0 16 16"><path d="M8 9.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Z"/><path d="M8 0a8 8 0 1 1 0 16A8 8 0 0 1 8 0ZM1.5 8a6.5 6.5 0 1 0 13 0 6.5 6.5 0 0 0-13 0Z"/></svg>',
  issue_closed: '<svg viewBox="0 0 16 16"><path d="M11.28 6.78a.75.75 0 0 0-1.06-1.06L7.25 8.69 5.78 7.22a.75.75 0 0 0-1.06 1.06l2 2a.75.75 0 0 0 1.06 0l3.5-3.5Z"/><path d="M16 8A8 8 0 1 1 0 8a8 8 0 0 1 16 0Zm-1.5 0a6.5 6.5 0 1 0-13 0 6.5 6.5 0 0 0 13 0Z"/></svg>',
  pr: '<svg viewBox="0 0 16 16"><path d="M1.5 3.25a2.25 2.25 0 1 1 3 2.122v5.256a2.251 2.251 0 1 1-1.5 0V5.372A2.25 2.25 0 0 1 1.5 3.25Zm5.677-.177L9.573.677A.25.25 0 0 1 10 .854V2.5h1A2.5 2.5 0 0 1 13.5 5v5.628a2.251 2.251 0 1 1-1.5 0V5a1 1 0 0 0-1-1h-1v1.646a.25.25 0 0 1-.427.177L7.177 3.427a.25.25 0 0 1 0-.354ZM3.75 2.5a.75.75 0 1 0 0 1.5.75.75 0 0 0 0-1.5Zm0 9.5a.75.75 0 1 0 0 1.5.75.75 0 0 0 0-1.5Zm8.25.75a.75.75 0 1 0 1.5 0 .75.75 0 0 0-1.5 0Z"/></svg>',
  merged: '<svg viewBox="0 0 16 16"><path d="M5.45 5.154A4.25 4.25 0 0 0 9.25 7.5h1.378a2.251 2.251 0 1 1 0 1.5H9.25A5.734 5.734 0 0 1 5 7.123v3.505a2.25 2.25 0 1 1-1.5 0V5.372a2.25 2.25 0 1 1 1.95-.218ZM4.25 13.5a.75.75 0 1 0 0-1.5.75.75 0 0 0 0 1.5Zm8.5-4.5a.75.75 0 1 0 0-1.5.75.75 0 0 0 0 1.5ZM5 3.25a.75.75 0 1 0 0 .005V3.25Z"/></svg>',
  comment: '<svg viewBox="0 0 16 16" width="12" height="12" style="fill:currentColor;vertical-align:-1px"><path d="M1 2.75C1 1.784 1.784 1 2.75 1h10.5c.966 0 1.75.784 1.75 1.75v7.5A1.75 1.75 0 0 1 13.25 12H9.06l-2.573 2.573A1.458 1.458 0 0 1 4 13.543V12H2.75A1.75 1.75 0 0 1 1 10.25Zm1.75-.25a.25.25 0 0 0-.25.25v7.5c0 .138.112.25.25.25h2a.75.75 0 0 1 .75.75v2.19l2.72-2.72a.749.749 0 0 1 .53-.22h4.5a.25.25 0 0 0 .25-.25v-7.5a.25.25 0 0 0-.25-.25Z"/></svg>',
};

function itemIcon(it) {
  if (it.kind === "pr") return it.state === "merged" ? ICONS.merged : ICONS.pr;
  return it.state === "closed" ? ICONS.issue_closed : ICONS.issue_open;
}

// ---------- 静态文案 ----------
function applyStatic() {
  document.documentElement.lang = LANGS[lang];
  document.title = t("meta.title");
  document.querySelector('meta[name="description"]').content = t("meta.desc");
  document.querySelectorAll("[data-i18n]").forEach((el) => (el.textContent = t(el.dataset.i18n)));
  // 仅用于词典中自带标记的固定文案（不含用户输入）
  document.querySelectorAll("[data-i18n-html]").forEach((el) => (el.innerHTML = t(el.dataset.i18nHtml)));
  document.querySelectorAll("[data-i18n-title]").forEach((el) => (el.title = t(el.dataset.i18nTitle)));
}

// ---------- 仓库状态 ----------
let status = null;
let filter = "all";

// 数字滚动到新值（首次从 0 开始）
const NUM_KEYS = new Set(["stars", "forks", "watchers", "open_issues", "open_prs"]);
function animateNumber(el, to) {
  const from = Number(el.dataset.v || 0);
  el.dataset.v = to;
  if (from === to || matchMedia("(prefers-reduced-motion: reduce)").matches) return (el.textContent = fmt(to));
  const start = performance.now(), dur = from ? 900 : 1600;
  const step = (now) => {
    const p = Math.min(1, (now - start) / dur);
    const e = p === 1 ? 1 : 1 - Math.pow(2, -10 * p); // easeOutExpo
    el.textContent = fmt(Math.round(from + (to - from) * e));
    if (p < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

function setStat(k, text, cls) {
  const el = $(`[data-k="${k}"]`);
  if (!el) return;
  el.textContent = text;
  el.className = el.className.replace(/\s?up\b/, "") + (cls ? ` ${cls}` : "");
}

// ---------- 星标历史图 ----------
let chartRange = "7d";
const RANGE_TEXT = { "1d": "24H", "7d": "7D", all: "ALL" };

function renderChart() {
  if (!status) return;
  const points = status.stars_series || [];
  const res = renderStarChart($("#chart"), {
    points,
    created: new Date(status.repo.created_at).getTime(),
    range: chartRange,
    locale: LANGS[lang],
    text: { gap: t("chart.gap"), empty: t("chart.empty") },
  });
  $("#chart-now").textContent = fmt(status.repo.stars);
  const deltaEl = $("#chart-delta");
  if (res) {
    const delta = res.last[1] - res.first[1];
    deltaEl.textContent = `${delta >= 0 ? "+" : ""}${fmt(delta)} · ${RANGE_TEXT[chartRange]}`;
    deltaEl.classList.toggle("up", delta > 0);
  } else deltaEl.textContent = "";
}

document.querySelectorAll(".range").forEach((btn) =>
  btn.addEventListener("click", () => {
    document.querySelectorAll(".range").forEach((b) => b.classList.toggle("active", b === btn));
    chartRange = btn.dataset.range;
    renderChart();
  })
);
// 容器宽度变化时重画（坐标按像素计算）
let lastChartWidth = 0;
new ResizeObserver(([entry]) => {
  const w = Math.round(entry.contentRect.width);
  if (w !== lastChartWidth) { lastChartWidth = w; renderChart(); }
}).observe($("#chart"));

function renderStatus() {
  const d = status;
  const { repo, counts } = d;
  const series = d.stars_series || [];
  const nums = { stars: repo.stars, forks: repo.forks, watchers: repo.watchers, open_issues: counts.open_issues, open_prs: counts.open_prs };
  for (const k of NUM_KEYS) {
    const el = $(`[data-k="${k}"]`);
    if (el && nums[k] != null) animateNumber(el, nums[k]);
  }
  // 左上角品牌卡片里滚动的实时数据
  // 文本重复两遍，配合 translateX(-50%) 做无缝循环
  const tick = `★ ${fmt(repo.stars)} · FORKS ${fmt(repo.forks)} · ISSUES ${fmt(counts.open_issues)} · PRS ${fmt(counts.open_prs)} · ${t("sync.done", { t: ago(d.fetched_at) }).toUpperCase()} · `;
  $("#ticker").textContent = tick + tick;
  setStat("closed_issues", counts.closed_issues != null ? t("stat.closed", { n: fmt(counts.closed_issues) }) : "");
  setStat("merged_prs", counts.merged_prs != null ? t("stat.merged", { n: fmt(counts.merged_prs) }) : "");

  // 近 24 小时星标增量（series 为 [ts, stars]）
  const dayAgo = Date.now() - 86400_000;
  const base = series.find(([ts]) => ts >= dayAgo) || series[0];
  if (base && series.length > 1) {
    const delta = repo.stars - base[1];
    const hours = Math.max(1, Math.round((Date.now() - base[0]) / 3600_000));
    setStat("stars_delta", t("stat.delta", { d: `${delta >= 0 ? "+" : ""}${fmt(delta)}`, h: Math.min(hours, 24) }), delta > 0 ? "up" : "");
  } else {
    setStat("stars_delta", t("stat.collecting"));
  }
  renderChart();

  if (d.site) {
    const star = $("#repo-star");
    star.href = d.site.url;
    $("#site-stars").textContent = fmt(d.site.stars);
  }

  const sync = $("#sync");
  const stale = Date.now() - d.fetched_at > 30 * 60_000;
  sync.classList.toggle("stale", stale);
  sync.textContent = t("sync.done", { t: ago(d.fetched_at) });

  renderFeed();

  $("#commits").innerHTML = d.commits.length
    ? d.commits
        .map(
          (c) => `<li><a class="msg" href="${esc(c.url)}" target="_blank" rel="noopener" title="${esc(c.message)}">${esc(c.message)}</a>
          <span class="meta"><span class="sha">${esc(c.sha)}</span> · ${esc(c.author)} · ${ago(c.date)}</span></li>`
        )
        .join("")
    : `<li class="empty">${t("empty.commits")}</li>`;

  $("#releases").innerHTML = d.releases.length
    ? d.releases
        .map(
          (r) => `<li><a href="${esc(r.url)}" target="_blank" rel="noopener"><strong>${esc(r.tag)}</strong> ${esc(r.name && r.name !== r.tag ? r.name : "")}</a>
          <div class="meta">${r.prerelease ? `${t("release.pre")} · ` : ""}${ago(r.published_at)}</div></li>`
        )
        .join("")
    : `<li class="empty">${t("empty.releases")}</li>`;
}

function renderFeed() {
  if (!status) return;
  const items = status.activity.filter((it) => filter === "all" || it.kind === filter);
  $("#feed").innerHTML = items.length
    ? items
        .map((it) => {
          const labels = it.labels
            .slice(0, 3)
            .map((l) => `<span class="label" style="color:#${esc(l.color)};border-color:#${esc(l.color)}66">${esc(l.name)}</span>`)
            .join("");
          return `<li class="feed-item">
            <span class="feed-icon s-${it.state}">${itemIcon(it)}</span>
            <div>
              <a class="feed-title" href="${esc(it.url)}" target="_blank" rel="noopener">${esc(it.title)}</a>
              <div class="feed-meta">
                <span class="num">#${it.number}</span>
                <span>${esc(t("feed.opened", { user: it.user, t: ago(it.created_at) }))}</span>
                ${it.comments ? `<span>${ICONS.comment} ${it.comments}</span>` : ""}
                ${labels}
              </div>
            </div>
            <div class="feed-side"><span class="badge s-${it.state}">${t(`kind.${it.kind}`)} · ${t(`state.${it.state}`)}</span><br />${t("feed.updated", { t: ago(it.updated_at) })}</div>
          </li>`;
        })
        .join("")
    : `<li class="empty">${t("empty.feed")}</li>`;
}

document.querySelectorAll(".tab[data-filter]").forEach((btn) =>
  btn.addEventListener("click", () => {
    document.querySelectorAll(".tab[data-filter]").forEach((b) => b.classList.toggle("active", b === btn));
    filter = btn.dataset.filter;
    renderFeed();
  })
);

async function loadStatus() {
  try {
    const res = await fetch("/data/status.json");
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    status = await res.json();
    renderStatus();
  } catch (e) {
    $("#sync").textContent = t("sync.failed", { msg: e.message });
    $("#sync").classList.add("stale");
  }
}

// ---------- 留言板（giscus，存放在本站仓库的 GitHub Discussions） ----------
const GISCUS = {
  repo: "lovezm/rattle-wiki",
  repoId: "R_kgDOWY-6zg",
  category: "Announcements", // 公告类：只有站长和 giscus 能新建讨论，访客可以评论和回复
  categoryId: "DIC_kwDOWY-6zs4DN9Zs",
  term: "Guestbook",
};
const GISCUS_LANG = { en: "en", zh: "zh-CN" };

function mountGiscus() {
  const box = $("#giscus");
  const frame = box.querySelector("iframe.giscus-frame");
  // 已加载时直接切换语言，不重新加载
  if (frame) {
    frame.contentWindow.postMessage({ giscus: { setConfig: { lang: GISCUS_LANG[lang] } } }, "https://giscus.app");
    return;
  }
  const s = document.createElement("script");
  const attrs = {
    "data-repo": GISCUS.repo,
    "data-repo-id": GISCUS.repoId,
    "data-category": GISCUS.category,
    "data-category-id": GISCUS.categoryId,
    "data-mapping": "specific",
    "data-term": GISCUS.term,
    "data-strict": "1",
    "data-reactions-enabled": "1",
    "data-emit-metadata": "0",
    "data-input-position": "top",
    "data-theme": `${location.origin}/giscus.css`,
    "data-lang": GISCUS_LANG[lang],
    "data-loading": "lazy",
  };
  for (const [k, v] of Object.entries(attrs)) s.setAttribute(k, v);
  s.src = "https://giscus.app/client.js";
  s.crossOrigin = "anonymous";
  s.async = true;
  box.append(s);
}

// ---------- 语言切换 ----------
function renderAll() {
  applyStatic();
  if (status) renderStatus();
  mountGiscus();
}

$("#lang-toggle").addEventListener("click", () => {
  lang = lang === "en" ? "zh" : "en";
  saveLang(lang);
  renderAll();
});

// ---------- 启动 ----------
applyStatic();
document.documentElement.classList.remove("i18n-pending");
// 每分钟刷新一次数据；页面在后台时暂停，切回来再补一次
let lastLoad = Date.now();
const tick = () => {
  if (document.hidden || Date.now() - lastLoad < 55_000) return;
  lastLoad = Date.now();
  loadStatus();
};
loadStatus();
setInterval(tick, 60_000);
document.addEventListener("visibilitychange", tick);
mountGiscus();
