"use strict";
globalThis.ShelfScene = (() => {
  let frame,
    patterns = [],
    state = { style: "minimal", books: [], index: 0 },
    yaw = 0,
    targetYaw = 0,
    onSelect = () => {},
    hits = [];
  fetch("constellations.json")
    .then((r) => r.json())
    .then((data) => (patterns = data))
    .catch(() => {});
  const canvas = document.getElementById("stars"),
    ctx = canvas.getContext("2d"),
    rad = Math.PI / 180;
  const project = (az, alt, w, h) => {
    const delta = ((az - yaw + 540) % 360) - 180;
    if (Math.abs(delta) > 77) return null;
    return {
      x: w / 2 + Math.tan(delta * rad) * w * 0.45,
      y: h * 0.55 - ((alt - 50) * h) / 85,
      scale: Math.cos(delta * rad),
    };
  };
  function draw(time) {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      time = 0;
      yaw = targetYaw;
    }
    const ratio = Math.min(devicePixelRatio, 2),
      w = innerWidth,
      h = innerHeight;
    if (
      canvas.width !== Math.round(w * ratio) ||
      canvas.height !== Math.round(h * ratio)
    ) {
      canvas.width = Math.round(w * ratio);
      canvas.height = Math.round(h * ratio);
    }
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, w, h);
    hits = [];
    yaw += (targetYaw - yaw) * 0.07;
    for (let i = 0; i < 100; i++) {
      const x = ((((Math.sin(i * 79.3) * 43758.5) % 1) + 1) % 1) * w,
        y = ((((Math.sin(i * 39.7) * 2356.3) % 1) + 1) % 1) * h;
      ctx.fillStyle = `rgba(175,207,248,${0.15 + 0.35 * (0.5 + 0.5 * Math.sin(time / 3500 + i))})`;
      ctx.fillRect(x, y, 1, 1);
    }
    const n = Math.max(7, Math.ceil(state.books.length / 7)),
      cols = Math.ceil(Math.sqrt(n * 6)),
      rows = Math.ceil(n / cols),
      cellX = 360 / cols,
      cellY = 40 / rows,
      r = Math.min(4, cellX * 0.3, cellY * 0.3);
    for (let i = 0; i < n; i++) {
      const full = state.books.length >= (i + 1) * 7,
        az =
          (i % cols) * cellX +
          (full ? Math.sin(time / 37000 + i) * r * 0.35 : 0),
        alt =
          30 +
          cellY * (Math.floor(i / cols) + 0.5) +
          (full ? Math.sin(time / 49000 + i * 7) * r * 0.35 : 0),
        center = project(az, alt, w, h);
      if (!center) continue;
      const pattern = patterns[i % 100],
        points = pattern?.points || [
          [0, 0],
          [1, 1],
          [0.2, 1],
        ];
      const xs = points.map((p) => p[0]),
        ys = points.map((p) => p[1]),
        minX = Math.min(...xs),
        minY = Math.min(...ys),
        dx = Math.max(...xs) - minX || 1,
        dy = Math.max(...ys) - minY || 1;
      const screen = points.map((p) =>
        project(
          az + ((p[0] - minX) / dx - 0.5) * r * 2,
          alt + ((p[1] - minY) / dy - 0.5) * r * 2,
          w,
          h,
        ),
      );
      ctx.strokeStyle = i === state.index ? "#aecfffa0" : "#8baee538";
      ctx.lineWidth = 1;
      for (const [a, b] of pattern?.lines || [
        [0, 1],
        [1, 2],
      ]) {
        if (!screen[a] || !screen[b]) continue;
        ctx.beginPath();
        ctx.moveTo(screen[a].x, screen[a].y);
        ctx.lineTo(screen[b].x, screen[b].y);
        ctx.stroke();
      }
      screen.forEach((p, j) => {
        if (!p) return;
        const lit = state.books.length > i * 7 + j,
          alpha = full
            ? 0.55 + 0.45 * Math.sin(time / 1700 + i + j) ** 2
            : lit
              ? 0.9
              : 0.2;
        ctx.fillStyle = `rgba(195,223,255,${alpha})`;
        ctx.shadowBlur = lit ? 12 : 0;
        ctx.shadowColor = "#8bbfff";
        ctx.beginPath();
        ctx.arc(p.x, p.y, lit ? 2.5 : 1.4, 0, 7);
        ctx.fill();
      });
      ctx.shadowBlur = 0;
      ctx.font = "11px system-ui";
      ctx.fillStyle = "#9bb6d199";
      ctx.textAlign = "center";
      ctx.fillText(
        pattern?.name || "星座 " + (i + 1),
        center.x,
        center.y + (r * h) / 85 + 22,
      );
      hits.push({ i, x: center.x, y: center.y });
    }
    if (state.style === "galaxy" && !document.hidden)
      frame = requestAnimationFrame(draw);
  }
  function update(next, select) {
    state = next;
    onSelect = select;
    cancelAnimationFrame(frame);
    document.body.dataset.sky = next.index % 4;
    document.body.style.setProperty(
      "--left-light",
      next.index > 0 ? "#d8ac6830" : "transparent",
    );
    document.body.style.setProperty(
      "--right-light",
      (next.index + 1) * 6 < next.books.length ? "#d8ac6830" : "transparent",
    );
    if (next.style === "galaxy") {
      const cols = Math.ceil(
        Math.sqrt(Math.max(7, Math.ceil(next.books.length / 7)) * 6),
      );
      targetYaw = ((next.index % cols) * 360) / cols;
      frame = requestAnimationFrame(draw);
    }
  }
  let start;
  document.getElementById("stage").addEventListener("pointerdown", (e) => {
    if (state.style === "galaxy" && !e.target.closest(".book"))
      start = { x: e.clientX, y: e.clientY, yaw: targetYaw };
  });
  addEventListener("pointermove", (e) => {
    if (start) targetYaw = start.yaw - (e.clientX - start.x) * 0.18;
  });
  addEventListener("pointerup", (e) => {
    if (!start) return;
    if (Math.abs(e.clientX - start.x) < 8) {
      const hit = hits.find(
        (h) => Math.hypot(h.x - e.clientX, h.y - e.clientY) < 55,
      );
      if (hit) onSelect(hit.i);
    }
    start = null;
  });
  document.addEventListener("visibilitychange", () => {
    cancelAnimationFrame(frame);
    if (!document.hidden && state.style === "galaxy")
      frame = requestAnimationFrame(draw);
  });
  return { update };
})();
