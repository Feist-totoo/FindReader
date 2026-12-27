import { quickDial } from "./quick-dial.js";
import { catalog } from "./catalog.js";
import { mod } from "./materials.js";
import {
  D,
  aim,
  direction,
  angles,
  rotate,
  position,
  levelTween,
} from "./sphere.js";
import { panorama } from "./panorama.js";
// Asterisms are labelled separately, not counted as extra IAU constellations.
const patterns = [
  [
    "北斗七星",
    "Big Dipper",
    [
      [-0.95, -0.35],
      [-0.61, -0.28],
      [-0.35, -0.04],
      [-0.1, 0.02],
      [0.51, -0.06],
      [0.42, 0.41],
      [0.01, 0.38],
    ],
    true,
  ],
  [
    "夏季大三角",
    "Summer Triangle",
    [
      [-0.7, -0.39],
      [0.52, -0.6],
      [0.1, 0.92],
    ],
    true,
  ],
  [
    "冬季大三角",
    "Winter Triangle",
    [
      [-0.64, -0.2],
      [0.58, -0.44],
      [0.09, 0.78],
    ],
    true,
  ],
  [
    "冬季六边形",
    "Winter Hexagon",
    [
      [0, -0.9],
      [0.65, -0.3],
      [0.6, 0.4],
      [0, 0.95],
      [-0.62, 0.47],
      [-0.74, -0.37],
    ],
    true,
  ],
  [
    "秋季四边形",
    "Great Square",
    [
      [-0.65, -0.62],
      [0.7, -0.59],
      [0.6, 0.62],
      [-0.66, 0.65],
    ],
    true,
  ],
  [
    "春季大曲线",
    "Spring Arc",
    [
      [-0.91, -0.12],
      [-0.66, -0.4],
      [-0.37, -0.47],
      [0.35, -0.21],
      [0.73, 0.6],
    ],
  ],
  [
    "猎户腰带",
    "Orion’s Belt",
    [
      [-0.85, 0.25],
      [0, 0],
      [0.84, -0.26],
    ],
  ],
  [
    "仙后五王",
    "Cassiopeia W",
    [
      [-0.89, -0.31],
      [-0.47, 0.29],
      [0, -0.16],
      [0.45, 0.32],
      [0.92, -0.33],
    ],
  ],
  [
    "北十字",
    "Northern Cross",
    [
      [0, -0.95],
      [0, -0.35],
      [-0.65, -0.39],
      [0.65, -0.31],
      [0, -0.35],
      [0.05, 0.97],
    ],
  ],
  [
    "镰刀",
    "Sickle",
    [
      [0.11, 0.86],
      [0.22, 0.23],
      [-0.3, -0.23],
      [-0.31, -0.61],
      [0.06, -0.9],
      [0.49, -0.71],
    ],
  ],
  [
    "茶壶",
    "Teapot",
    [
      [-0.9, 0.02],
      [-0.37, -0.1],
      [-0.1, -0.54],
      [0.32, -0.19],
      [0.8, -0.21],
      [0.74, 0.19],
      [0.43, 0.23],
      [0.49, 0.53],
      [-0.46, 0.55],
      [-0.37, -0.1],
    ],
  ],
  [
    "衣架",
    "Coathanger",
    [
      [-0.94, -0.15],
      [-0.6, -0.15],
      [-0.27, -0.13],
      [0.04, -0.12],
      [0.36, -0.12],
      [0.94, -0.15],
      [0.04, -0.12],
      [0, 0.42],
      [-0.24, 0.52],
      [-0.36, 0.27],
    ],
  ],
];
for (const [name, en, ps, closed] of patterns) {
  const radius = Math.max(1, ...ps.map(([x, y]) => Math.hypot(x, y)));
  const lines = ps.slice(1).map((_, i) => [i, i + 1]);
  if (closed) lines.push([ps.length - 1, name === "北斗七星" ? 3 : 0]);
  catalog.push([name, en, ps.map(([x, y]) => [x / radius, y / radius]), lines]);
}
const facts = [
  "北斗七星是大熊座的一部分，斗口两星指向北极星。",
  "腰带三星下方的剑鞘中藏着猎户座大星云。",
  "天津四与织女星、牛郎星组成夏季大三角。",
  "五颗亮星的连线呈 W 形，隔北极星与北斗相望。",
  "织女星是主星，附近有环状星云 M57。",
  "狮子头部的亮星排列成一把反向的镰刀。",
  "红色的心宿二位于蝎心，是一颗红超巨星。",
];
// Original faceted silhouettes. Coordinates in the tangent plane of each figure.
const figures = [
  "-99,-6 -85,-21 -55,-47 -20,-63 13,-67 39,-52 64,-40 72,-47 79,-36 97,-20 90,-11 64,-12 45,4 37,29 49,50 30,51 10,26 4,6 -26,8 -39,38 -31,55 -56,53 -64,28 -59,-4 -80,-10",
  "-16,-52 -13,-73 0,-86 14,-76 10,-53 37,-47 64,-66 72,-89 80,-67 57,-35 35,-23 17,7 38,55 54,81 29,74 0,29 -27,58 -53,77 -46,55 -20,12 -31,-29 -56,-36 -68,-68 -59,-82 -48,-51",
  "-98,-52 -61,-45 -16,-16 -4,-21 9,-76 26,-82 37,-71 18,-66 16,-21 49,-49 94,-52 60,-16 26,3 14,29 27,64 0,52 -24,64 -12,28 -29,6 -64,-12",
  "-89,-53 -40,-14 -14,-72 22,-15 89,-62 65,28 42,46 -52,46 -68,27",
  "-64,-62 -25,-47 -46,-22 -36,23 0,64 40,17 46,-30 23,-48 62,-60 72,-14 62,43 0,88 -62,45 -73,-12",
  "-78,-15 -87,-50 -60,-69 -30,-68 -11,-47 38,-38 72,-10 82,-44 96,-37 89,4 61,13 48,51 69,54 62,66 26,61 31,14 -15,15 -52,64 -75,61 -49,4",
  "-90,-65 -64,-32 -44,-59 -43,-17 -12,9 25,29 68,8 64,-27 48,-18 59,-54 88,-29 86,26 49,60 -4,51 -51,14 -64,-5 -93,-19",
].map((s) => s.split(" ").map((p) => p.split(",").map(Number)));
const clamp = (x, l, h) => Math.max(l, Math.min(x, h));
function farthest(ps) {
  const chosen = [0];
  while (chosen.length < Math.min(7, ps.length)) {
    let best = -1,
      at;
    ps.forEach(([x, y], i) => {
      const d = Math.min(
        ...chosen.map((k) => Math.hypot(x - ps[k][0], y - ps[k][1])),
      );
      if (d > best) {
        best = d;
        at = i;
      }
    });
    if (best < 0.01) break;
    chosen.push(at);
  }
  return chosen;
}
export function layout(n) {
  const items = [];
  let used = 0;
  while (items.length < 7 || used < n) {
    const id = items.length,
      [name, en, ps, edges] = catalog[id % catalog.length],
      slots = farthest(ps);
    items.push({
      id,
      name,
      en,
      ps,
      edges,
      slots,
      first: used,
      full: used + slots.length <= n,
    });
    used += slots.length;
  }
  return position(items);
}
export function sky({ stage, books, label, select, initial, mode }) {
  const canvas = document.createElement("canvas"),
    c = canvas.getContext("2d"),
    paint = panorama();
  stage.append(canvas);
  let reveal = 0,
    w,
    h,
    cam = { q: aim(0, 0), fov: 88 },
    motion,
    dx0 = 0,
    dy0 = 0,
    level = 0,
    current = 0,
    chosen = -1,
    hit = [],
    last = 0,
    vx = 0,
    vy = 0;
  const items = layout(books.length);
  const info = document.createElement("div");
  info.style.cssText =
    "position:absolute;bottom:max(15%,86px);white-space:pre-line;left:50%;transform:translateX(-50%);text-align:center;width:min(91%,540px);text-shadow:0 2px 6px #000;color:#e0e9ff;line-height:1.8;font-size:12px;pointer-events:none";
  stage.append(info);
  const bubble = document.createElement("section");
  bubble.className = "starNote";
  bubble.hidden = true;
  bubble.innerHTML =
    '<button class="starRead"><img alt=""><span><small></small><strong></strong><em></em><span></span></span></button><button class="starMenu" aria-label="管理书籍与封面">···</button>';
  const read = bubble.querySelector(".starRead");
  read.onclick = () => select(chosen);
  bubble.querySelector(".starMenu").onclick = () => select(chosen, true);
  stage.append(bubble);
  function describe(book, b) {
    const img = read.querySelector("img");
    img.hidden = !book.cover;
    if (book.cover) img.src = book.cover;
    else img.removeAttribute("src");
    read.querySelector("small").textContent =
      b.name + "   /   " + String(chosen - b.first + 1).padStart(2, "0");
    read.querySelector("strong").textContent = book.title;
    read.querySelector("em").textContent = book.author || "佚名";
    read.querySelector("span span").textContent =
      (book.kind || "TXT").toUpperCase() +
      "  ·  " +
      book.count +
      " 章  ·  " +
      (book.ci || book.ratio ? "读至第 " + (book.ci + 1) + " 章" : "未读");
  }
  const target = () => items[current];
  function update() {
    const b = target(),
      book = books[chosen];
    label(
      level === 0
        ? b.name + "   ·   " + b.en
        : level === 1
          ? "‹   返回星空"
          : "‹   " + b.name,
    );
    info.hidden = level === 2;
    bubble.hidden = true;
    if (level === 2) describe(book, b);
    info.textContent =
      level === 2
        ? book.author || "佚名"
        : level === 1
          ? b.name + "   ·   " + b.en
          : [
              facts[b.id % 100],
              catalog[b.id % 100][4] || "星群 · 亮星构成的图形，并非独立星座",
            ]
              .filter(Boolean)
              .join("\n");
  }
  function resize() {
    w = stage.clientWidth;
    h = stage.clientHeight;
    const scale = Math.min(devicePixelRatio, 2);
    canvas.width = w * scale;
    canvas.height = h * scale;
    c.setTransform(scale, 0, 0, scale, 0, 0);
    last = 0;
  }
  function goto(az, alt, fov, duration = 900) {
    vx = vy = 0;
    motion = {
      at: performance.now(),
      duration,
      from: { ...cam, q: cam.q.clone() },
      to: { q: aim(az, alt), fov },
    };
  }
  function vector(b, [x, y], t) {
    const a =
      b.az +
      (b.full && !level
        ? b.r *
          0.07 *
          (Math.sin(t * 0.00016 + b.id) + 0.4 * Math.sin(t * 0.00039))
        : 0);
    const e =
      b.alt +
      (b.full && !level ? b.r * 0.072 * Math.cos(t * 0.00018 + b.id * 4) : 0);
    const ang = Math.hypot(x, y) * b.r * D;
    if (!ang) return [a, e];
    const bearing = Math.atan2(x, -y);
    const lat = Math.asin(
      Math.sin(e * D) * Math.cos(ang) +
        Math.cos(e * D) * Math.sin(ang) * Math.cos(bearing),
    );
    return [
      a +
        Math.atan2(
          Math.sin(bearing) * Math.sin(ang) * Math.cos(e * D),
          Math.cos(ang) - Math.sin(e * D) * Math.sin(lat),
        ) /
          D,
      lat / D,
    ];
  }
  function constellation(i) {
    return items.findIndex((b) => i >= b.first && i < b.first + b.slots.length);
  }
  let frozenAt = null;
  const scope = quickDial({
    stage,
    books,
    scope: true,
    initial: () =>
      chosen >= 0
        ? chosen
        : target().first < books.length
          ? target().first
          : initial,
    detail: (i) => items[constellation(i)].name,
    onOpen() {
      frozenAt = performance.now();
      vx = vy = 0;
    },
    finish(i) {
      if (motion) motion.at += performance.now() - frozenAt;
      frozenAt = null;
      if (i !== null) focus(i, true);
    },
  });
  function focus(i, throughScope = false) {
    chosen = i;
    current = constellation(i);
    const b = target();
    level = 2;
    sessionStorage.setItem("last-" + mode, books[i].id);
    const star = vector(b, b.ps[b.slots[i - b.first]], 0);
    const zoom = Math.min(100, (b.r * 0.85) / Math.min(1, w / h));
    if (
      throughScope &&
      !matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      // Keep the star on the optical axis through the pause and the zoom.
      goto(...star, Math.max(82, cam.fov), 520);
      // Frame nearby stars too, accounting for the narrow axis on a phone.
      const radius = Math.tan(b.r * D) * 1.55;
      const field = (2 * Math.atan(radius / Math.min(1, w / h))) / D;
      motion.lock = { star, zoom: Math.min(68, field) };
      reveal = 0;
    } else goto(...star, zoom, throughScope ? 120 : 880);
    update();
  }
  function show(id, l = 1) {
    reveal = l ? performance.now() : 0;
    level = l;
    current = mod(id, items.length);
    chosen = -1;
    const b = target();
    goto(
      b.az,
      b.alt - (l ? 0 : 8 * Math.cos(b.alt * D)),
      l
        ? (2 * Math.atan((Math.tan(b.r * D) * 1.33) / Math.min(1, w / h))) / D
        : 88,
    );
    update();
  }
  function back() {
    if (scope?.close()) return true;
    if (!level) return false;
    show(current, level - 1);
    return true;
  }
  function step(d) {
    scope?.close();
    if (level === 2) focus(mod(chosen + d, books.length));
    else show(current + d, level);
  }
  function enter(key) {
    if (level && !key) return back();
    if (level === 0) show(current);
    else if (level === 1) {
      if (books[target().first]) focus(target().first);
      else back();
    } else select(chosen);
  }
  function draw(t) {
    if (frozenAt !== null && last) return;
    if (!motion && !vx && !vy && last && t - last < 32) return;
    const dt = Math.min(t - last, 50);
    last = t;
    if (motion && frozenAt === null) {
      const { at, duration, from, to } = motion,
        u = clamp((t - at) / duration, 0, 1),
        p = u * u * (3 - 2 * u);
      cam.q.copy(levelTween(from.q, to.q, p));
      cam.fov = from.fov + (to.fov - from.fov) * p;
      if (u === 1) {
        if (motion.lock) {
          const { star, zoom } = motion.lock;
          goto(...star, zoom, 750);
          motion.at += 260;
          reveal = motion.at;
        } else {
          motion = null;
          if (level === 2) bubble.hidden = false;
        }
      }
    } else if (vx || vy) {
      rotate(cam.q, vx * dt, vy * dt, (cam.fov * D) / h);
      const decay = Math.exp(-dt / 215);
      vx *= decay;
      vy *= decay;
      if (Math.hypot(vx, vy) < 0.004) vx = vy = 0;
    }
    const f = (h * 0.5) / Math.tan((cam.fov * D) / 2);
    function star(x, y, r, glint, alpha) {
      c.globalAlpha = alpha;
      if (glint) {
        const g = c.createRadialGradient(x, y, 0, x, y, r * 5);
        g.addColorStop(0, "#dcfaff");
        g.addColorStop(0.23, "#77baff73");
        g.addColorStop(1, "#4970ff00");
        c.fillStyle = g;
        c.fillRect(x - r * 5, y - r * 5, r * 10, r * 10);
        c.fillStyle = "#fff";
        c.beginPath();
        for (let j = 0; j < 8; j++) {
          const k = r * (j % 2 ? 0.45 : 3.3);
          c.lineTo(
            x + Math.cos((j * Math.PI) / 4) * k,
            y + Math.sin((j * Math.PI) / 4) * k,
          );
        }
        c.fill();
      }
      c.fillStyle = glint ? "#fff" : "#dce3ea";
      c.beginPath();
      c.arc(x, y, r, 0, 7);
      c.fill();
      c.globalAlpha = 1;
    }
    const { project, forward } = paint(c, w, h, f, cam.q, t, star);
    const point = (b, p) => project(direction(...vector(b, p, t)));
    let nearest = Infinity,
      best = current;
    hit = [];
    const text = (s, x, y, size, color) => {
      c.font = size + 'px "Microsoft YaHei",sans-serif';
      c.textAlign = "center";
      c.shadowColor = "#000";
      c.shadowBlur = 5;
      c.fillStyle = color;
      c.fillText(s, x, y, w * 0.84);
      c.shadowBlur = 0;
    };
    const names = [];
    for (const b of items) {
      if (level && current !== b.id && !motion) continue;
      const origin = point(b, [0, 0]);
      if (!origin) continue;
      const [ox, oy] = origin,
        R = f * Math.tan(b.r * D),
        dist = Math.hypot(ox - w / 2, oy - h / 2);
      if (dist < nearest) {
        best = b.id;
        nearest = dist;
      }
      if (ox < -2 * R || ox > w + 2 * R || oy < -2 * R || oy > h + 2 * R)
        continue;
      const points = b.ps.map((p) => point(b, p));
      if (!level) hit.push([ox, oy, b.id, Math.max(29, R * 1.25)]);
      const art = figures[b.id % 100],
        intensity =
          level === 2
            ? 0.085
            : level === 1
              ? 0.48
              : clamp(1 - dist / Math.max(w * 0.8, h * 0.57), 0, 1);
      if (art && intensity > 0) {
        c.save();
        // Project the two local tangent axes so the artwork rolls with the lines.
        const right = point(b, [0.02, 0]),
          down = point(b, [0, 0.02]);
        if (right && down) {
          c.transform(
            (right[0] - ox) * 0.6,
            (right[1] - oy) * 0.6,
            (down[0] - ox) * 0.6,
            (down[1] - oy) * 0.6,
            ox,
            oy,
          );
        } else {
          c.translate(ox, oy);
          c.scale(R * 0.012, R * 0.012);
        }
        c.beginPath();
        art.forEach(([x, y]) => c.lineTo(x, y));
        c.closePath();
        c.clip();
        c.fillStyle = "#b1ccff";
        c.globalAlpha = 0.17 * intensity;
        c.fillRect(-100, -100, 200, 200);
        for (let i = 0; i < art.length; i++) {
          c.globalAlpha =
            intensity *
            (0.15 + 0.38 * Math.abs(Math.sin(i * 27 + t * 0.00024)));
          c.fillStyle = i % 2 ? "#8baae8" : "#cfe1ff";
          c.beginPath();
          c.moveTo(-10, -13);
          c.lineTo(...art[i]);
          c.lineTo(...art[(i + 1) % art.length]);
          c.fill();
        }
        c.restore();
      }
      c.beginPath();
      for (const [i, j] of b.edges)
        if (points[i] && points[j]) {
          c.moveTo(...points[i]);
          const u = reveal ? clamp((t - reveal - 14 * i) / 620, 0, 1) : 1;
          const [x, y] = points[i];
          c.lineTo(x + (points[j][0] - x) * u, y + (points[j][1] - y) * u);
        }
      c.strokeStyle = "rgba(185,220,255," + (0.22 + 0.53 * intensity) + ")";
      c.lineWidth = 1.1;
      c.stroke();
      const occupied = [];
      points.forEach((p, j) => {
        if (!p) return;
        const [x, y] = p,
          slot = b.slots.indexOf(j),
          i = b.first + slot,
          on = slot >= 0 && books[i],
          pulse = 0.5 + 0.5 * Math.sin(t * 0.0026 + i);
        const rad =
          level === 2 && i === chosen
            ? 5
            : level
              ? 2.7
              : clamp(R * 0.038, 0.86, 1.9);
        star(
          x,
          y,
          on ? rad * (2.15 + 0.53 * pulse) : rad,
          !!on,
          on ? 0.77 + 0.23 * pulse : slot < 0 ? 0.58 : 0.9,
        );
        if (
          level &&
          current === b.id &&
          on &&
          (!motion || (t - motion.at) / motion.duration > 0.56)
        ) {
          if (level === 2 && i !== chosen) return;
          hit.push([x, y, i, 32]);
          if (level === 2) return;
          const title = [...books[i].title],
            short = title.slice(0, 8).join("") + (title.length > 8 ? "…" : "");
          const tw = Math.min(w * 0.84, short.length * 14 + 12),
            tx = clamp(x, tw / 2 + 3, w - tw / 2 - 3);
          for (const dy of [33, -29, 52, -48, 71, -67]) {
            const ty = y + dy;
            if (
              ty < 80 ||
              ty > h * 0.81 ||
              occupied.some(
                ([xx, yy, ww]) =>
                  Math.abs(xx - tx) < (ww + tw) / 2 && Math.abs(yy - ty) < 17,
              )
            )
              continue;
            occupied.push([tx, ty, tw]);
            c.fillStyle = "rgba(10,21,50,.84)";
            c.beginPath();
            if (c.roundRect) c.roundRect(tx - tw / 2, ty - 16, tw, 22, 9);
            else c.rect(tx - tw / 2, ty - 16, tw, 22);
            c.fill();
            text(short, tx, ty, 13, "#f7f2d5");
            hit.push([tx, ty - 6, i, 17, tw]);
            break;
          }
        }
      });
      if (!level && (R > 22 || b.id === current)) {
        const bottom = Math.max(
          oy + R,
          ...points.filter(Boolean).map((p) => p[1]),
        );
        names.push({ id: b.id, name: b.name, x: ox, y: bottom + 26, dist });
      }
    }
    if (!level && !motion && best !== current) {
      current = best;
      update();
    }
    if (!level) {
      const placed = [];
      for (const { id, name, x, y } of names.sort((a, b) => a.dist - b.dist)) {
        const width = name.length * 15;
        if (
          x < width / 2 ||
          x > w - width / 2 ||
          y < 120 ||
          y > h - Math.max(86, h * 0.15) - 51
        )
          continue;
        if (
          placed.some(
            (p) =>
              Math.abs(p.x - x) < (width + p.width) / 2 + 12 &&
              Math.abs(p.y - y) < 22,
          )
        )
          continue;
        placed.push({ x, y, width });
        text(name, x, y, 15, "#e3edff");
        hit.push([x, y - 6, id, 17, width]);
      }
      const [az, alt] = angles(forward);
      const heading = mod(Math.round(az), 360);
      text(
        (alt >= 0 ? "广州夏夜" : "水下 · 地球另一侧") +
          "   /   " +
          (Math.abs(alt) > 89
            ? alt > 0
              ? "天顶"
              : "天底"
            : ["北", "东北", "东", "东南", "南", "西南", "西", "西北"][
                mod(Math.round(heading / 45), 8)
              ] +
              " " +
              heading +
              "°    /    仰角 " +
              Math.round(alt) +
              "°"),
        w / 2,
        94,
        12,
        "#9daeda",
      );
    }
  }
  if (initial)
    current = items.findIndex(
      (b) => initial >= b.first && initial < b.first + b.slots.length,
    );
  cam.q = aim(target().az, target().alt - 8 * Math.cos(target().alt * D));
  update();
  return {
    draw,
    resize,
    focus(i) {
      scope?.close();
      focus(i);
    },
    key: scope?.key,
    closePanel: scope?.close,
    dispose: scope?.dispose,
    step,
    enter,
    back,
    start() {
      if (level === 2) return;
      vx = vy = dx0 = dy0 = 0;
      motion = null;
    },
    drag(dx, dy) {
      if (level === 2) return;
      rotate(cam.q, dx - dx0, dy - dy0, (cam.fov * D) / h);
      dx0 = dx;
      dy0 = dy;
    },
    release(dx, dy, d) {
      if (!level) {
        const cap = Math.max(1, Math.hypot(d.vx, d.vy) / 1.8);
        vx = d.vx / cap;
        vy = d.vy / cap;
      }
    },
    zoom(d) {
      if (level === 2) return;
      motion = null;
      vx = vy = 0;
      cam.fov = clamp(cam.fov * Math.exp(-d * 0.004), 3, 110);
    },
    tap({ x, y }, menu) {
      if (level === 2 && motion) return;
      let best = Infinity,
        id = -1;
      for (const [u, v, i, r, width = 0] of hit) {
        const d = Math.hypot(Math.max(0, Math.abs(u - x) - width / 2), v - y);
        if (d < r && d < best) {
          id = i;
          best = d;
        }
      }
      if (id < 0) {
        back();
        return;
      }
      if (!level) show(id);
      else if (menu || (level === 2 && id === chosen)) select(id, menu);
      else focus(id);
    },
  };
}
