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

// 后端返回错误码，前端按当前语言显示
class ApiError extends Error {
  constructor(data, status) {
    super(data.error || "unknown");
    this.data = { status, ...data };
  }
  get text() {
    const key = `err.${this.message}`;
    return t(key in dict.en ? key : "err.unknown", this.data);
  }
}

async function api(path, opts = {}) {
  const res = await fetch(path, { ...opts, headers: { "Content-Type": "application/json", ...(opts.headers || {}) } });
  if (res.status === 204) return null;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(data, res.status);
  return data;
}

// ---------- 图标 ----------
const ICONS = {
  issue_open: '<svg viewBox="0 0 16 16"><path d="M8 9.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Z"/><path d="M8 0a8 8 0 1 1 0 16A8 8 0 0 1 8 0ZM1.5 8a6.5 6.5 0 1 0 13 0 6.5 6.5 0 0 0-13 0Z"/></svg>',
  issue_closed: '<svg viewBox="0 0 16 16"><path d="M11.28 6.78a.75.75 0 0 0-1.06-1.06L7.25 8.69 5.78 7.22a.75.75 0 0 0-1.06 1.06l2 2a.75.75 0 0 0 1.06 0l3.5-3.5Z"/><path d="M16 8A8 8 0 1 1 0 8a8 8 0 0 1 16 0Zm-1.5 0a6.5 6.5 0 1 0-13 0 6.5 6.5 0 0 0 13 0Z"/></svg>',
  pr: '<svg viewBox="0 0 16 16"><path d="M1.5 3.25a2.25 2.25 0 1 1 3 2.122v5.256a2.251 2.251 0 1 1-1.5 0V5.372A2.25 2.25 0 0 1 1.5 3.25Zm5.677-.177L9.573.677A.25.25 0 0 1 10 .854V2.5h1A2.5 2.5 0 0 1 13.5 5v5.628a2.251 2.251 0 1 1-1.5 0V5a1 1 0 0 0-1-1h-1v1.646a.25.25 0 0 1-.427.177L7.177 3.427a.25.25 0 0 1 0-.354ZM3.75 2.5a.75.75 0 1 0 0 1.5.75.75 0 0 0 0-1.5Zm0 9.5a.75.75 0 1 0 0 1.5.75.75 0 0 0 0-1.5Zm8.25.75a.75.75 0 1 0 1.5 0 .75.75 0 0 0-1.5 0Z"/></svg>',
  merged: '<svg viewBox="0 0 16 16"><path d="M5.45 5.154A4.25 4.25 0 0 0 9.25 7.5h1.378a2.251 2.251 0 1 1 0 1.5H9.25A5.734 5.734 0 0 1 5 7.123v3.505a2.25 2.25 0 1 1-1.5 0V5.372a2.25 2.25 0 1 1 1.95-.218ZM4.25 13.5a.75.75 0 1 0 0-1.5.75.75 0 0 0 0 1.5Zm8.5-4.5a.75.75 0 1 0 0-1.5.75.75 0 0 0 0 1.5ZM5 3.25a.75.75 0 1 0 0 .005V3.25Z"/></svg>',
  comment: '<svg viewBox="0 0 16 16" width="12" height="12" style="fill:currentColor;vertical-align:-1px"><path d="M1 2.75C1 1.784 1.784 1 2.75 1h10.5c.966 0 1.75.784 1.75 1.75v7.5A1.75 1.75 0 0 1 13.25 12H9.06l-2.573 2.573A1.458 1.458 0 0 1 4 13.543V12H2.75A1.75 1.75 0 0 1 1 10.25Zm1.75-.25a.25.25 0 0 0-.25.25v7.5c0 .138.112.25.25.25h2a.75.75 0 0 1 .75.75v2.19l2.72-2.72a.749.749 0 0 1 .53-.22h4.5a.25.25 0 0 0 .25-.25v-7.5a.25.25 0 0 0-.25-.25Z"/></svg>',
  pin: '<svg viewBox="0 0 16 16"><path d="m11.294.984 3.722 3.722a1.75 1.75 0 0 1-.504 2.826l-1.327.613a3.089 3.089 0 0 0-1.533 1.533l-2.479 5.37a1.25 1.25 0 0 1-2.021.365L4.75 13.012 1.28 16.48a.749.749 0 0 1-1.275-.326.749.749 0 0 1 .215-.734l3.468-3.47-2.401-2.402a1.25 1.25 0 0 1 .365-2.021l5.37-2.479a3.089 3.089 0 0 0 1.533-1.533l.612-1.327a1.75 1.75 0 0 1 2.826-.504Z"/></svg>',
  github: '<svg viewBox="0 0 16 16"><path d="M8 0c4.42 0 8 3.58 8 8a8.013 8.013 0 0 1-5.45 7.59c-.4.08-.55-.17-.55-.38 0-.27.01-1.13.01-2.2 0-.75-.25-1.23-.54-1.48 1.78-.2 3.65-.88 3.65-3.95 0-.88-.31-1.59-.82-2.15.08-.2.36-1.02-.08-2.12 0 0-.67-.22-2.2.82-.64-.18-1.32-.27-2-.27-.68 0-1.36.09-2 .27-1.53-1.03-2.2-.82-2.2-.82-.44 1.1-.16 1.92-.08 2.12-.51.56-.82 1.28-.82 2.15 0 3.06 1.86 3.75 3.64 3.95-.23.2-.44.55-.51 1.07-.46.21-1.61.55-2.33-.66-.15-.24-.6-.83-1.23-.82-.67.01-.27.38.01.53.34.19.73.9.82 1.13.16.45.68 1.31 2.69.94 0 .67.01 1.3.01 1.49 0 .21-.15.45-.55.37A7.995 7.995 0 0 1 0 8c0-4.42 3.58-8 8-8Z"/></svg>',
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
  const stale = Date.now() - d.fetched_at > 15 * 60_000;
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
    const d = await api("/api/status");
    if (d.pending) {
      $("#sync").textContent = t("sync.first");
      setTimeout(loadStatus, 4000);
      return;
    }
    status = d;
    renderStatus();
  } catch (e) {
    $("#sync").textContent = t("sync.failed", { msg: e.text || e.message });
    $("#sync").classList.add("stale");
  }
}

// ---------- 账号 ----------
let me = null;
let authEnabled = false;
const loginHref = () => `/auth/login?return=${encodeURIComponent("/#guestbook")}`;

function renderAccount() {
  const el = $("#account");
  if (me) {
    el.innerHTML = `<img src="${esc(me.avatar)}&s=52" alt="" /><span>${esc(me.login)}</span><button class="btn ghost" id="logout">${t("account.logout")}</button>`;
    $("#logout").onclick = async () => {
      await api("/auth/logout", { method: "POST" });
      me = null;
      renderAccount();
      renderComposer();
      renderMessages();
    };
  } else if (authEnabled) {
    el.innerHTML = `<a class="btn" href="${loginHref()}">${ICONS.github}${t("account.login")}</a>`;
  } else {
    el.innerHTML = "";
  }
}

// ---------- 留言板 ----------
let pinned = []; // 置顶留言，始终排在最前
let messages = [];
let hasMore = false;
let total = 0;
const MAX = 1000;

function renderComposer() {
  const el = $("#composer");
  const draft = $("#body")?.value || ""; // 切换语言时保留正在输入的内容
  if (!authEnabled) {
    el.innerHTML = `<div class="composer-login">${t("composer.disabled")}</div>`;
    return;
  }
  if (!me) {
    el.innerHTML = `<div class="composer-login"><span>${t("composer.prompt")}</span>
      <a class="btn" href="${loginHref()}">${ICONS.github}${t("account.login")}</a></div>`;
    return;
  }
  el.innerHTML = `<form class="composer-form" id="form">
      <img src="${esc(me.avatar)}&s=72" alt="" />
      <div>
        <textarea id="body" maxlength="${MAX}" placeholder="${esc(t("composer.placeholder"))}" required></textarea>
        <div class="composer-actions"><span id="hint"></span><button class="btn" type="submit">${t("composer.submit")}</button></div>
      </div>
    </form>`;
  const form = $("#form"), ta = $("#body"), hint = $("#hint");
  const updateHint = () => {
    hint.textContent = `${[...ta.value].length} / ${MAX}`;
    hint.className = "";
  };
  ta.value = draft;
  updateHint();
  ta.addEventListener("input", updateHint);
  ta.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) form.requestSubmit();
  });
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = form.querySelector("button");
    btn.disabled = true;
    try {
      const { message } = await api("/api/messages", { method: "POST", body: JSON.stringify({ body: ta.value }) });
      messages.unshift(message);
      total++;
      ta.value = "";
      updateHint();
      renderMessages();
    } catch (err) {
      hint.textContent = err.text || err.message;
      hint.className = "err";
    } finally {
      btn.disabled = false;
    }
  });
}

// ---------- 留言树 ----------
const MAX_INDENT = 2; // 最多缩进两层，更深的回复在第二层按时间平铺并标注“回复 @某人”
let replies = []; // 当前已加载楼层的全部回复（按 id 正序）
let replyTo = null; // 正在回复的留言 id
let replyDraft = "";

function buildTree() {
  const byId = new Map(), kids = new Map();
  for (const m of [...pinned, ...messages, ...replies]) byId.set(m.id, m);
  for (const r of replies) {
    if (!kids.has(r.parent_id)) kids.set(r.parent_id, []);
    kids.get(r.parent_id).push(r);
  }
  return { byId, kids };
}

function descendants(id, tree, out = []) {
  for (const c of tree.kids.get(id) || []) {
    out.push(c);
    descendants(c.id, tree, out);
  }
  return out;
}

function replyFormHTML(m) {
  return `<form class="reply-form" data-parent="${m.id}">
      <textarea maxlength="${MAX}" placeholder="${esc(t("msg.reply_placeholder", { user: m.login }))}" required></textarea>
      <div class="composer-actions"><span class="hint"></span>
        <span class="reply-btns"><button class="btn ghost cancel" type="button">${t("msg.cancel")}</button><button class="btn" type="submit">${t("msg.reply_submit")}</button></span>
      </div>
    </form>`;
}

// owner：平铺模式下所在列表的上层留言，父留言不是它时才标注回复对象
function msgHTML(m, depth, tree, owner = null) {
  const deleted = m.deleted_at != null;
  const isPinned = depth === 0 && m.pinned_at != null;
  let children = "";
  if (owner === null) {
    const flat = depth + 1 >= MAX_INDENT;
    const list = flat ? descendants(m.id, tree).sort((a, b) => a.id - b.id) : tree.kids.get(m.id) || [];
    if (list.length) children = `<ul class="msg-replies">${list.map((c) => msgHTML(c, depth + 1, tree, flat ? m.id : null)).join("")}</ul>`;
  }
  if (deleted) {
    return `<li class="msg-item deleted"><span class="avatar-ph"></span><div><div class="msg-body">${t("msg.deleted")}</div>${children}</div></li>`;
  }
  const parent = owner !== null && m.parent_id !== owner ? tree.byId.get(m.parent_id) : null;
  const canDel = me && (me.id === m.user_id || me.admin);
  return `<li class="msg-item${isPinned ? " pinned" : ""}" id="m${m.id}">
      <img src="${esc(m.avatar)}&s=72" alt="" loading="lazy" />
      <div>
        <div class="msg-head">
          <a class="who" href="https://github.com/${esc(m.login)}" target="_blank" rel="noopener">${esc(m.login)}</a>
          ${parent ? `<span class="reply-to">→ @${esc(parent.deleted_at ? "—" : parent.login)}</span>` : ""}
          <time title="${new Date(m.created_at).toLocaleString(LANGS[lang])}">${ago(m.created_at)}</time>
          ${isPinned ? `<span class="pin-badge">${ICONS.pin}${t("msg.pinned")}</span>` : ""}
          <span class="msg-actions">
            ${authEnabled ? `<button class="reply" data-id="${m.id}">${t("msg.reply")}</button>` : ""}
            ${me?.admin && depth === 0 ? `<button class="pin" data-id="${m.id}" data-pinned="${isPinned}">${t(isPinned ? "msg.unpin" : "msg.pin")}</button>` : ""}
            ${canDel ? `<button class="del" data-id="${m.id}">${t("msg.delete")}</button>` : ""}
          </span>
        </div>
        <div class="msg-body">${esc(m.body)}</div>
        ${me && replyTo === m.id ? replyFormHTML(m) : ""}
        ${children}
      </div>
    </li>`;
}

function renderMessages(focusReply = false) {
  $("#msg-count").textContent = total ? t("guestbook.count", { n: fmt(total) }) : "";
  const tree = buildTree();
  if (replyTo !== null && !tree.byId.has(replyTo)) replyTo = null;
  const list = [...pinned, ...messages];
  $("#messages").innerHTML = list.length
    ? list.map((m) => msgHTML(m, 0, tree)).join("")
    : `<li class="empty">${t("msg.empty")}</li>`;
  $("#more").hidden = !hasMore;
  const ta = $(".reply-form textarea");
  if (ta) {
    ta.value = replyDraft;
    updateReplyHint(ta);
    if (focusReply) ta.focus();
  }
}

function updateReplyHint(ta, error) {
  const hint = ta.form.querySelector(".hint");
  hint.textContent = error || `${[...ta.value].length} / ${MAX}`;
  hint.className = error ? "hint err" : "hint";
}

$("#messages").addEventListener("input", (e) => {
  if (!e.target.matches(".reply-form textarea")) return;
  replyDraft = e.target.value;
  updateReplyHint(e.target);
});

$("#messages").addEventListener("keydown", (e) => {
  if (e.target.matches(".reply-form textarea") && e.key === "Enter" && (e.metaKey || e.ctrlKey)) e.target.form.requestSubmit();
});

$("#messages").addEventListener("submit", async (e) => {
  const form = e.target.closest(".reply-form");
  if (!form) return;
  e.preventDefault();
  const ta = form.querySelector("textarea");
  const btn = form.querySelector('button[type="submit"]');
  btn.disabled = true;
  try {
    const { message } = await api("/api/messages", {
      method: "POST",
      body: JSON.stringify({ body: ta.value, parent_id: Number(form.dataset.parent) }),
    });
    replies.push(message);
    total++;
    replyTo = null;
    replyDraft = "";
    renderMessages();
  } catch (err) {
    updateReplyHint(ta, err.text || err.message);
    btn.disabled = false;
  }
});

$("#messages").addEventListener("click", async (e) => {
  const replyBtn = e.target.closest(".reply");
  if (replyBtn) {
    if (!me) return (location.href = loginHref());
    const id = Number(replyBtn.dataset.id);
    if (replyTo !== id) replyDraft = "";
    replyTo = replyTo === id ? null : id;
    renderMessages(true);
    return;
  }
  if (e.target.closest(".reply-form .cancel")) {
    replyTo = null;
    replyDraft = "";
    renderMessages();
    return;
  }
  const pinBtn = e.target.closest(".pin");
  if (pinBtn) {
    pinBtn.disabled = true;
    try {
      const pin = pinBtn.dataset.pinned !== "true";
      await api(`/api/messages/${pinBtn.dataset.id}/pin`, { method: "POST", body: JSON.stringify({ pinned: pin }) });
      await loadMessages(); // 置顶状态影响排序，重新拉取第一页
    } catch (err) {
      alert(err.text || err.message);
      pinBtn.disabled = false;
    }
    return;
  }
  const btn = e.target.closest(".del");
  if (!btn || !confirm(t("msg.confirm_delete"))) return;
  try {
    const id = Number(btn.dataset.id);
    const { removed, soft } = await api(`/api/messages/${id}`, { method: "DELETE" });
    total--;
    // 有回复的留言变为占位；被移除的留言（含已无回复的上层占位）从列表中去掉
    const gone = new Set(removed);
    const keep = (m) => !gone.has(m.id);
    const wasPinned = pinned.some((m) => m.id === soft);
    pinned = pinned.filter(keep);
    messages = messages.filter(keep);
    replies = replies.filter(keep);
    if (wasPinned) return await loadMessages(); // 置顶留言被删后服务端已取消置顶，重新排序
    const m = soft != null && buildTree().byId.get(soft);
    if (m) Object.assign(m, { body: "", deleted_at: Date.now(), pinned_at: null });
    renderMessages();
  } catch (err) {
    alert(err.text || err.message);
  }
});

async function loadMessages(more = false) {
  const before = more && messages.length ? `?before=${messages[messages.length - 1].id}` : "";
  const d = await api(`/api/messages${before}`);
  messages = more ? messages.concat(d.messages) : d.messages;
  replies = more ? replies.concat(d.replies || []) : d.replies || [];
  if (!more) pinned = d.pinned || [];
  hasMore = d.has_more;
  total = d.total;
  renderMessages();
}
$("#more").addEventListener("click", () => loadMessages(true));

// ---------- 语言切换 ----------
function renderAll() {
  applyStatic();
  if (status) renderStatus();
  renderAccount();
  renderComposer();
  renderMessages();
}

$("#lang-toggle").addEventListener("click", () => {
  lang = lang === "en" ? "zh" : "en";
  saveLang(lang);
  renderAll();
});

// ---------- 启动 ----------
applyStatic();
document.documentElement.classList.remove("i18n-pending");
(async () => {
  // 每分钟刷新一次；页面在后台时暂停，切回来再补一次
  let lastLoad = Date.now();
  const tick = () => {
    if (document.hidden || Date.now() - lastLoad < 55_000) return;
    lastLoad = Date.now();
    loadStatus();
  };
  loadStatus();
  setInterval(tick, 60_000);
  document.addEventListener("visibilitychange", tick);
  try {
    const d = await api("/api/me");
    me = d.user;
    authEnabled = d.auth_enabled;
  } catch {}
  renderAccount();
  renderComposer();
  loadMessages().catch(() => ($("#messages").innerHTML = `<li class="empty">${t("msg.load_failed")}</li>`));
})();
