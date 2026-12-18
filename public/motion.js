// rattle.wiki 动效：入场、字符背景、字符溶解过渡
(() => {
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const DPR = Math.min(window.devicePixelRatio || 1, 2);
  const MONO = '"Geist Mono", ui-monospace, "SF Mono", Menlo, Consolas, monospace';

  // ---------- 入场 ----------
  const io = new IntersectionObserver(
    (entries) => entries.forEach((e) => e.isIntersecting && (e.target.classList.add("in"), io.unobserve(e.target))),
    { rootMargin: "0px 0px -8% 0px" }
  );
  document.querySelectorAll("[data-reveal]").forEach((el) => {
    // 首屏内的元素直接显示，其余滚动到再出现
    if (el.getBoundingClientRect().top < innerHeight) el.classList.add("in");
    else io.observe(el);
  });

  // ---------- 字符背景：Rattle 代码片段铺满 ----------
  const SNIPPET =
    "pub fn at(&self, index: usize) -> &T requires { index < length self.now } ensures { specs.IsAt self.now index result.now } " +
    "#[total] theorem compile_correct : run (compile e) = eval e := by simp ∎ fn decompress(src: &[u8]) -> Vec<u8> ensures { inflate src = result } ";
  document.querySelectorAll(".ascii-bg").forEach((pre) => {
    const rows = [];
    for (let i = 0; i < 90; i++) {
      const off = (i * 37) % SNIPPET.length;
      rows.push((SNIPPET.slice(off) + SNIPPET + SNIPPET).slice(0, 320));
    }
    pre.textContent = rows.join("\n");
  });

  // 仅在可见时运行动画
  const whenVisible = (el, start, stop) =>
    new IntersectionObserver(([e]) => (e.isIntersecting ? start() : stop())).observe(el);

  // ---------- 字符溶解过渡（浅色 ↔ 深色） ----------
  const GLYPHS = "RATTLEANTTREQUIRESENSURES∀λ⊢∎01#*+=:.";
  document.querySelectorAll("canvas.dissolve").forEach((cv) => {
    const ctx = cv.getContext("2d");
    const down = cv.dataset.dir !== "up";
    const css = getComputedStyle(document.documentElement);
    const DARK = css.getPropertyValue("--dark").trim() || "#1f1f1e";
    const INK = css.getPropertyValue("--ink-3").trim() || "#8c877d";
    const LIGHT = css.getPropertyValue("--on-dark-2").trim() || "#a6a299";
    let W, H, cw, ch, cols, rows, cells, timer;

    const resize = () => {
      const box = cv.getBoundingClientRect();
      W = box.width; H = box.height;
      cv.width = W * DPR; cv.height = H * DPR;
      ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
      ctx.font = `500 11px ${MONO}`;
      ctx.textBaseline = "middle";
      cw = Math.ceil(ctx.measureText("M").width + 2); ch = 15;
      cols = Math.ceil(W / cw); rows = Math.ceil(H / ch);
      cells = Array.from({ length: cols * rows }, () => ({ r: Math.random(), g: GLYPHS[(Math.random() * GLYPHS.length) | 0] }));
      paint();
    };

    const paint = () => {
      ctx.clearRect(0, 0, W, H);
      for (let y = 0; y < rows; y++) {
        let t = rows === 1 ? 1 : y / (rows - 1);
        if (!down) t = 1 - t;
        const p = Math.pow(t, 1.5); // 越靠近深色区，越多深色方块
        for (let x = 0; x < cols; x++) {
          const c = cells[y * cols + x];
          const px = x * cw, py = y * ch;
          if (c.r < p) {
            ctx.fillStyle = DARK;
            ctx.fillRect(px, py, cw + 0.5, ch + 0.5);
            if (c.r > p * 0.55) { ctx.fillStyle = LIGHT; ctx.fillText(c.g, px + 1, py + ch / 2); }
          } else if (c.r < p + 0.12 * (1 - p) + 0.02) {
            ctx.fillStyle = INK;
            ctx.fillText(c.g, px + 1, py + ch / 2);
          }
        }
      }
    };

    const tick = () => {
      // 每次随机改动少量格子，形成细碎的闪烁
      for (let i = 0; i < cells.length * 0.04; i++) {
        const c = cells[(Math.random() * cells.length) | 0];
        c.r = Math.min(1, Math.max(0, c.r + (Math.random() - 0.5) * 0.25));
        c.g = GLYPHS[(Math.random() * GLYPHS.length) | 0];
      }
      paint();
    };

    resize();
    new ResizeObserver(resize).observe(cv);
    if (!reduce) whenVisible(cv, () => { clearInterval(timer); timer = setInterval(tick, 140); }, () => clearInterval(timer));
  });
})();
