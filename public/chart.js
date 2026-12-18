// 星标历史图：纯 SVG，坐标轴 + 曲线 + 渐变填充 + 悬停提示（颜色跟随容器的 color）

const NS = "http://www.w3.org/2000/svg";
const HOUR = 3600_000, DAY = 86400_000;
const RANGES = { "1d": DAY, "7d": 7 * DAY, all: Infinity };

const el = (tag, attrs = {}, parent) => {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  parent?.appendChild(n);
  return n;
};

// 取整刻度：1 / 2 / 2.5 / 5 × 10^n
function niceTicks(min, max, count) {
  const raw = (max - min || 1) / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw);
  const lo = Math.floor(min / step) * step;
  const hi = Math.ceil(max / step) * step;
  const ticks = [];
  for (let v = lo; v <= hi + step / 2; v += step) ticks.push(Math.round(v * 1000) / 1000);
  return ticks;
}

function compact(n, locale) {
  return new Intl.NumberFormat(locale, { notation: n >= 10000 ? "compact" : "standard", maximumFractionDigits: 1 }).format(n);
}

/**
 * @param root     容器（内含 svg 与 .chart-tip）
 * @param points   [[ts, stars], ...] 按时间升序
 * @param created  仓库创建时间（毫秒）
 * @param range    "1d" | "7d" | "all"
 * @param locale   "en" | "zh-CN"
 * @param text     { gap, empty }
 * @returns        当前区间的 { first, last } 便于计算增量
 */
export function renderStarChart(root, { points, created, range, locale, text }) {
  const svg = root.querySelector("svg");
  const tip = root.querySelector(".chart-tip");
  svg.replaceChildren();
  tip.hidden = true;

  const now = Date.now();
  const from = range === "all" ? created : Math.max(now - RANGES[range], created);
  const pts = points.filter(([ts]) => ts >= from);
  const W = Math.max(280, root.clientWidth);
  const H = W < 560 ? 200 : 260;
  svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
  svg.setAttribute("width", W);
  svg.setAttribute("height", H);

  if (pts.length < 2) {
    el("text", { x: W / 2, y: H / 2, "text-anchor": "middle", class: "chart-empty" }, svg).textContent = text.empty;
    return null;
  }

  const M = { l: 48, r: 18, t: 14, b: 28 };
  const iw = W - M.l - M.r, ih = H - M.t - M.b;
  const firstTs = pts[0][0];
  // 开始记录之前的空白段（仅“全部”视图显示）
  const showGap = range === "all" && firstTs - created > HOUR;
  const x0 = showGap ? created : firstTs;
  const x1 = pts[pts.length - 1][0];
  const vals = pts.map((p) => p[1]);
  let y0 = range === "all" ? 0 : Math.min(...vals);
  let y1 = Math.max(...vals);
  if (y1 - y0 < 4) { y0 = Math.max(0, y0 - 2); y1 += 2; }
  const yt = niceTicks(y0, y1, 4);
  y0 = yt[0]; y1 = yt[yt.length - 1];

  // 断轴：未记录的时段只占一小段宽度，其余留给真实数据
  const gapW = showGap ? Math.min(iw * 0.16, 140) : 0;
  const dx0 = M.l + gapW, diw = iw - gapW;
  const X = (ts) =>
    ts < firstTs ? M.l + ((ts - x0) / (firstTs - x0 || 1)) * gapW : dx0 + ((ts - firstTs) / (x1 - firstTs || 1)) * diw;
  const invX = (px) =>
    px < dx0 ? x0 + ((px - M.l) / (gapW || 1)) * (firstTs - x0) : firstTs + ((px - dx0) / diw) * (x1 - firstTs);
  const Y = (v) => M.t + ih - ((v - y0) / (y1 - y0 || 1)) * ih;

  // 渐变填充
  const id = `g${Math.random().toString(36).slice(2, 8)}`;
  const defs = el("defs", {}, svg);
  const grad = el("linearGradient", { id: `${id}-fill`, x1: 0, y1: 0, x2: 0, y2: 1 }, defs);
  el("stop", { offset: "0%", "stop-color": "currentColor", "stop-opacity": 0.14 }, grad);
  el("stop", { offset: "100%", "stop-color": "currentColor", "stop-opacity": 0 }, grad);

  // 纵轴网格与刻度
  const grid = el("g", { class: "chart-grid" }, svg);
  for (const v of yt) {
    el("line", { x1: M.l, x2: W - M.r, y1: Y(v), y2: Y(v) }, grid);
    el("text", { x: M.l - 10, y: Y(v) + 4, "text-anchor": "end" }, grid).textContent = compact(v, locale);
  }

  // 横轴刻度（只标真实数据段；断轴左侧标仓库创建日期）
  const span = x1 - firstTs;
  const fmtX = new Intl.DateTimeFormat(locale, span <= 2 * DAY ? { hour: "2-digit", minute: "2-digit", hour12: false } : { month: "short", day: "numeric" });
  const nx = Math.max(2, Math.min(6, Math.floor(diw / 110)));
  for (let i = 0; i <= nx; i++) {
    const ts = firstTs + (span * i) / nx;
    const t = el("text", { x: X(ts), y: H - 8, "text-anchor": i === 0 ? "start" : i === nx ? "end" : "middle" }, grid);
    t.textContent = fmtX.format(ts);
  }
  if (showGap && gapW > 60) {
    el("text", { x: M.l, y: H - 8, "text-anchor": "start" }, grid).textContent =
      new Intl.DateTimeFormat(locale, { month: "short", day: "numeric" }).format(x0);
  }

  // 空白段：虚线 + 说明
  if (showGap) {
    const gx = X(firstTs);
    el("rect", { x: M.l, y: M.t, width: gx - M.l, height: ih, class: "chart-gap-bg" }, svg);
    el("line", { x1: X(created), y1: Y(0), x2: gx, y2: Y(pts[0][1]), class: "chart-gap" }, svg);
    // 断轴标记
    el("path", { d: `M${gx - 5},${M.t + ih + 5}l4,-10M${gx + 1},${M.t + ih + 5}l4,-10`, class: "chart-gap" }, svg);
    if (gx - M.l > 70) {
      el("text", { x: (M.l + gx) / 2, y: M.t + 18, "text-anchor": "middle", class: "chart-gap-text" }, svg).textContent = text.gap;
    }
  }

  // 曲线与填充
  const d = pts.map(([ts, v], i) => `${i ? "L" : "M"}${X(ts).toFixed(1)},${Y(v).toFixed(1)}`).join("");
  el("path", { d: `${d}L${X(x1).toFixed(1)},${Y(y0)}L${X(firstTs).toFixed(1)},${Y(y0)}Z`, fill: `url(#${id}-fill)` }, svg);
  el("path", { d, class: "chart-line" }, svg);

  // 最新点
  const [lx, ly] = [X(x1), Y(pts[pts.length - 1][1])];
  el("circle", { cx: lx, cy: ly, r: 9, class: "chart-pulse" }, svg);
  el("circle", { cx: lx, cy: ly, r: 3.5, class: "chart-dot" }, svg);

  // 悬停
  const cross = el("g", { class: "chart-cross", visibility: "hidden" }, svg);
  const vline = el("line", { y1: M.t, y2: M.t + ih }, cross);
  const hdot = el("circle", { r: 4.5 }, cross);
  const fmtTip = new Intl.DateTimeFormat(locale, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false });
  const nf = new Intl.NumberFormat(locale);

  const move = (clientX) => {
    const box = svg.getBoundingClientRect();
    const px = ((clientX - box.left) / box.width) * W;
    if (px < M.l || px > W - M.r) return leave();
    const ts = invX(px);
    let html, cx, cy;
    if (showGap && ts < firstTs) {
      cx = px; cy = M.t + ih / 2;
      html = `<span class="t">${fmtTip.format(ts)}</span><span class="v muted">${text.gap}</span>`;
      hdot.setAttribute("visibility", "hidden");
    } else {
      // 二分查找最近点
      let lo = 0, hi = pts.length - 1;
      while (hi - lo > 1) { const mid = (lo + hi) >> 1; pts[mid][0] < ts ? (lo = mid) : (hi = mid); }
      const p = Math.abs(pts[lo][0] - ts) < Math.abs(pts[hi][0] - ts) ? pts[lo] : pts[hi];
      cx = X(p[0]); cy = Y(p[1]);
      html = `<span class="t">${fmtTip.format(p[0])}</span><span class="v">★ ${nf.format(p[1])}</span>`;
      hdot.setAttribute("visibility", "visible");
      hdot.setAttribute("cx", cx); hdot.setAttribute("cy", cy);
    }
    vline.setAttribute("x1", cx); vline.setAttribute("x2", cx);
    cross.setAttribute("visibility", "visible");
    tip.innerHTML = html;
    tip.hidden = false;
    const scale = box.width / W;
    const left = Math.min(Math.max(cx * scale, 70), box.width - 70);
    tip.style.left = `${left}px`;
    tip.style.top = `${Math.max(cy * scale - 14, 0)}px`;
  };
  const leave = () => { cross.setAttribute("visibility", "hidden"); tip.hidden = true; };
  const hit = el("rect", { x: 0, y: 0, width: W, height: H, fill: "transparent" }, svg);
  hit.addEventListener("mousemove", (e) => move(e.clientX));
  hit.addEventListener("mouseleave", leave);
  hit.addEventListener("touchmove", (e) => move(e.touches[0].clientX), { passive: true });
  hit.addEventListener("touchend", leave);

  return { first: pts[0], last: pts[pts.length - 1] };
}
