// rattle.wiki 动效：入场、字符背景、旋转字符球体、字符溶解过渡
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

  // ---------- 旋转字符球体 ----------
  const sphere = document.getElementById("sphere");
  if (sphere) {
    const ctx = sphere.getContext("2d");
    const TEXT = "REQUIRES · ENSURES · TOTAL · ∀ λ ⊢ ∎ · ANTT · MIR · X86-64 · PROVEN · RATTLE · ";
    const HOT = new Set(["∀", "λ", "⊢", "∎"]);
    let W, H, cw, ch, cols, rows, R, frame, raf, t0 = performance.now();
    let zbuf, cbuf, lbuf;

    const resize = () => {
      const box = sphere.getBoundingClientRect();
      W = box.width; H = box.height;
      sphere.width = W * DPR; sphere.height = H * DPR;
      ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
      const fs = W < 600 ? 10 : 12;
      ctx.font = `500 ${fs}px ${MONO}`;
      cw = ctx.measureText("M").width; ch = fs * 1.2;
      cols = Math.ceil(W / cw); rows = Math.ceil(H / ch);
      R = Math.min(H * 0.4, W * 0.36);
      zbuf = new Float32Array(cols * rows);
      cbuf = new Array(cols * rows);
      lbuf = new Float32Array(cols * rows);
      ctx.textBaseline = "top";
    };

    const draw = (now) => {
      const t = (now - t0) / 1000;
      const A = t * 0.35, B = 0.42 + Math.sin(t * 0.25) * 0.12;
      const cA = Math.cos(A), sA = Math.sin(A), cB = Math.cos(B), sB = Math.sin(B);
      zbuf.fill(Infinity);
      cbuf.fill(undefined);
      const lat = Math.round((Math.PI * R) / ch);
      const lon = Math.round((2 * Math.PI * R) / cw);
      const cx = W / 2, cy = H / 2 - 10;
      // 光源（朝向观察者的左上方）
      const Lx = -0.45, Ly = -0.55, Lz = -0.7;
      for (let i = 0; i < lat; i++) {
        for (let si = 0; si < 2; si++) {
          const phi = ((i + 0.25 + si * 0.5) / lat) * Math.PI;
          const sp = Math.sin(phi), cp = Math.cos(phi);
          const lonHere = Math.max(6, Math.round(lon * sp));
          for (let j = 0; j < lonHere; j++) {
            const ch_ = TEXT[(i * 7 + j) % TEXT.length];
            if (ch_ === " ") continue;
            for (let sj = 0; sj < 2; sj++) {
              const th = ((j + 0.25 + sj * 0.5) / lonHere) * Math.PI * 2;
              // 球面法向量，先绕 Y 轴转 A，再绕 X 轴转 B
              let x = sp * Math.cos(th), y = cp, z = sp * Math.sin(th);
              const x1 = x * cA + z * sA, z1 = -x * sA + z * cA;
              const y2 = y * cB - z1 * sB, z2 = y * sB + z1 * cB;
              if (z2 > 0.15) continue; // 背面
              const px = Math.floor((cx + x1 * R) / cw), py = Math.floor((cy + y2 * R) / ch);
              if (px < 0 || py < 0 || px >= cols || py >= rows) continue;
              const k = py * cols + px;
              if (z2 < zbuf[k]) {
                zbuf[k] = z2;
                cbuf[k] = ch_;
                lbuf[k] = Math.max(0, x1 * Lx + y2 * Ly + z2 * Lz);
              }
            }
          }
        }
      }
      ctx.clearRect(0, 0, W, H);
      for (let k = 0; k < cbuf.length; k++) {
        const c = cbuf[k];
        if (!c) continue;
        const l = lbuf[k];
        const a = 0.12 + Math.pow(l, 1.4) * 0.88;
        ctx.fillStyle = HOT.has(c) ? `rgba(255, 91, 31, ${Math.min(1, a + 0.2)})` : `rgba(236, 233, 226, ${a})`;
        ctx.fillText(c, (k % cols) * cw, Math.floor(k / cols) * ch);
      }
    };

    const loop = (now) => {
      frame = (frame + 1) | 0;
      if (frame % 2 === 0) draw(now); // 约 30 帧
      raf = requestAnimationFrame(loop);
    };
    resize();
    new ResizeObserver(() => { resize(); draw(performance.now()); }).observe(sphere);
    if (reduce) draw(performance.now());
    else whenVisible(sphere, () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(loop); }, () => cancelAnimationFrame(raf));
    document.fonts?.ready.then(() => { resize(); draw(performance.now()); });
  }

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
