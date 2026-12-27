import { terminal } from "./terminal.js";
import { rooms } from "./rooms.js";
import { sky } from "./sky.js";
import { papers, paperHold, holdMs } from "./papers.js";
const $ = (s) => document.querySelector(s),
  stage = $("#stage"),
  tour = $("#tour"),
  caption = $("#caption");
let books = [],
  mode,
  scene,
  paused = false,
  latest = "",
  frame = 0,
  down,
  timer,
  interval,
  slide,
  pointer;
const pc = !window.NativeShelf;
const quiet = $("#quiet");
function hideControls(hidden) {
  document.documentElement.classList.toggle("quiet", hidden);
  const text = hidden ? "显示书架按钮" : "隐藏书架按钮";
  quiet.title = text;
  quiet.setAttribute("aria-label", text);
  quiet.setAttribute("aria-pressed", String(hidden));
  window.NativeShelf?.controls?.(hidden);
  scene?.resize?.();
  if (hidden) scene?.closePanel?.();
}
quiet.onclick = () => {
  hideControls(!document.documentElement.classList.contains("quiet"));
  quiet.blur();
};
const lessons = {
  antique: [
    "书阁",
    ["穿过书阁", "上下或左右滑动换架。点下方架号，直接选架。", "fly"],
    [
      "时空怀表",
      "从左侧拉出怀表，上下拨动选书，按住停下。向左划，穿越至选中的书。",
      "fly",
    ],
    ["取一本书", "轻点书封阅读，长按管理。", "tap"],
  ],
  minimal: [
    "简约",
    [
      "翻阅档案",
      "上划丢出顶层卡，下划按原顺序取回。点卡片的 ··· 管理封面。",
      "drag",
    ],
    [
      "铺开桌面",
      "双指缩放，拖动空白处平移。长按至纸张抬起后自由摆放，轻点露出的纸张阅读。",
      "fly",
    ],
    [
      "快速翻阅",
      "按住左下方的上键，打印机连续收走顶层卡。按住下键按原序吐回，松手即停。",
      "tap",
    ],
    [
      "归档",
      "从右缘向左拉开抽屉。把纸张拖入抽屉归档，点抽屉内的箭头取回。",
      "drag",
    ],
  ],
  gallery: [
    "收藏馆",
    ["环视展厅", "左右拖动转身，每次转过 90°。", "turn"],
    ["展览列表", "点底部「广场」，按书名直接前往展柜。", "tap"],
    ["走近古籍", "点展品或铭牌阅读，长按查看详情。", "tap"],
  ],
  cli: [
    "CLI",
    [
      "终端书架",
      pc
        ? "滚轮向下或按 ↓ 追加下一页，按 ↑ 追加上一页。点击阅读，右键管理。"
        : "在最新书单上快速下滑到下一页，上滑到上一页。点击阅读，长按管理。",
      "tap",
    ],
    [
      "命令行",
      "点 ls 输入页码，点 open 输入书号。用 find 搜书，退格删空后再按一次返回。",
      "drag",
    ],
  ],
  galaxy: [
    "星空",
    [
      "环顾星空",
      "自由环视，双指缩放。越过水面，看广州夏夜另一侧的星空。",
      "turn",
    ],
    ["进入星座", "点星座看星名。灰点为空，十字星已点亮。", "star"],
    [
      "天文望远镜",
      "从左侧拉出望远镜，上下滑动选书。点镜心转向目标，稍停后自动放大。",
      "star",
    ],
    ["抵达星辰", "点十字星展开介绍，点气泡阅读。点下方返回。", "fly"],
  ],
};
function guide(n = 1) {
  scene?.closePanel?.();
  slide = n;
  const steps = lessons[mode],
    [title, body, gesture] = steps[n];
  tour.hidden = false;
  $("#num").textContent =
    steps[0] + "    /    0" + n + " — 0" + (steps.length - 1);
  $("#demo").className = gesture;
  $("#tour h2").textContent = title;
  $("#tour p").textContent = pc
    ? body
        .replace("横滑", "滚轮或方向键")
        .replace("长按管理", "右键管理")
        .replace("长按查看", "右键查看")
        .replace("双指", mode === "minimal" ? "Ctrl + 滚轮" : "滚轮")
        .replace("左右拖动", "方向键或拖动")
        .replace("上划", "按 ↓ ")
        .replace("下划", "按 ↑ ")
    : body;
  $("#advance").textContent = n === steps.length - 1 ? "开始体验" : "下一页";
}
function dismiss() {
  tour.hidden = true;
  document.activeElement?.blur();
  localStorage.setItem("tour-" + mode, "1");
  scene?.startBoot?.();
}
$("#skip").onclick = dismiss;
$("#advance").onclick = () =>
  slide === lessons[mode].length - 1 ? dismiss() : guide(slide + 1);
function select(i, menu = false) {
  if (books[i])
    (window.NativeShelf || window.Desktop).select(books[i].id, menu);
}
function label(text) {
  caption.textContent = text;
  caption.title = text;
}
function resolveStyle(style) {
  return Object.prototype.hasOwnProperty.call(lessons, style) ? style : "cli";
}
function mount(style, list) {
  style = resolveStyle(style);
  const version =
    style +
    JSON.stringify(list, (key, value) =>
      (style === "antique" || style === "gallery") &&
      (key === "ci" || key === "ratio")
        ? undefined
        : value,
    );
  if (version === latest) return;
  latest = version;
  const switched = style !== mode;
  cancel();
  points.clear();
  const resume =
    !switched &&
    scene?.snapshot &&
    books.length === list.length &&
    list.every((book, i) => book.id === books[i].id)
      ? scene.snapshot()
      : null;
  scene?.dispose?.();
  scene = null;
  stage.replaceChildren();
  mode = style;
  books = list;
  document.body.className = mode;
  stage.title = "";
  const input = {
    resume,
    stage,
    books,
    select,
    label,
    mode,
    initial: Math.max(
      0,
      list.findIndex((b) => b.id === sessionStorage.getItem("last-" + mode)),
    ),
  };
  try {
    scene = (
      mode === "cli"
        ? terminal
        : mode === "minimal"
          ? papers
          : mode === "galaxy"
            ? sky
            : rooms
    )(input);
    scene.resize();
    scene.draw(performance.now());
  } catch (e) {
    console.error(e);
    window.NativeShelf?.fallback();
    if (pc) {
      scene = papers(input);
      document.body.className = "minimal";
      stage.title = "显卡不支持 3D，已启用档案视图";
    }
    return;
  }
  requestDraw();
  if (switched) {
    tour.hidden = true;
    if (!localStorage.getItem("tour-" + mode)) guide();
  }
  if (tour.hidden) scene.startBoot?.();
}
let raf = null;
function requestDraw() {
  if (raf === null && !paused && scene && mode !== "cli" && mode !== "minimal")
    raf = requestAnimationFrame(tick);
}
function tick(t) {
  raf = null;
  requestDraw();
  if (
    raf !== null &&
    t - frame >=
      (mode === "antique" ? 1000 / 65 : mode === "galaxy" ? 0 : 1000 / 50)
  ) {
    frame = t;
    scene.draw(t);
  }
}
function cancel() {
  clearTimeout(timer);
  clearInterval(interval);
  if (down) scene?.cancel?.();
  down = pointer = null;
}
function point(e) {
  return { x: e.clientX, y: e.clientY, t: performance.now() };
}
const points = new Map();
stage.onpointerdown = (e) => {
  if (mode === "cli" || e.target.closest("button") || e.button !== 0) return;
  if (down && !points.size) cancel();
  stage.setPointerCapture(e.pointerId);
  points.set(e.pointerId, point(e));
  if (points.size > 1) {
    cancel();
    return;
  }
  down = point(e);
  down.timeStamp = e.timeStamp;
  if (scene.lift) down.target = e.target;
  pointer = e.pointerId;
  down.last = point(e);
  down.vx = down.vy = 0;
  scene.start?.(down);
  timer = setTimeout(() => {
    if (!down || down.moved) return;
    down.held = true;
    if (scene.lift) scene.lift();
    else scene.tap(down, true);
  }, holdMs);
};
function beginMovement(e) {
  if (
    down.moved ||
    Math.hypot(e.clientX - down.x, e.clientY - down.y) <= (scene.lift ? 10 : 7)
  )
    return;
  down.moved = true;
  clearTimeout(timer);
  if (scene.lift) {
    const held = paperHold(down, e);
    if (held !== !!down.held) scene.lift(held);
    down.held = held;
  }
}
stage.onpointermove = (e) => {
  if (!points.has(e.pointerId)) return;
  const p = point(e),
    prev = points.get(e.pointerId);
  points.set(e.pointerId, p);
  if (points.size === 2) {
    const other = [...points.values()].find((x) => x !== p);
    const dist = (x) => Math.hypot(other.x - x.x, other.y - x.y);
    if (scene.pinch) {
      scene.pinch(
        (other.x + prev.x) / 2,
        (other.y + prev.y) / 2,
        (other.x + p.x) / 2,
        (other.y + p.y) / 2,
        dist(p) / Math.max(1, dist(prev)),
      );
    } else scene.zoom?.(dist(p) - dist(prev));
    return;
  }
  if (!down || pointer !== e.pointerId) return;
  const dx = p.x - down.x,
    dy = p.y - down.y,
    dt = Math.max(5, e.timeStamp - (down.lastEvent ?? down.timeStamp));
  down.lastEvent = e.timeStamp;
  down.vx = 0.35 * down.vx + (0.65 * (p.x - down.last.x)) / dt;
  down.vy = 0.35 * down.vy + (0.65 * (p.y - down.last.y)) / dt;
  down.last = p;
  beginMovement(e);
  if (down.moved) scene.drag?.(dx, dy, down);
};
stage.onlostpointercapture = (e) => {
  points.delete(e.pointerId);
  if (e.pointerId === pointer) cancel();
};
stage.onpointerup = (e) => {
  points.delete(e.pointerId);
  if (!down || pointer !== e.pointerId) return;
  beginMovement(e);
  const d = down;
  down = null;
  cancel();
  if (performance.now() - d.last.t > 85) d.vx = d.vy = 0;
  if (
    d.moved &&
    scene.lift &&
    (d.last.x !== e.clientX || d.last.y !== e.clientY)
  )
    scene.drag(e.clientX - d.x, e.clientY - d.y, d);
  if (d.moved || d.held) scene.release?.(e.clientX - d.x, e.clientY - d.y, d);
  else scene.tap(d, false);
};
stage.onpointercancel = (e) => {
  points.delete(e.pointerId);
  cancel();
};
stage.oncontextmenu = (e) => {
  e.preventDefault();
  if (pc) scene.tap?.(point(e), true);
};
let wheel = 0;
stage.onwheel = (e) => {
  if (mode === "cli") return;
  e.preventDefault();
  if (down || points.size) return;
  if (scene.pinch && (e.ctrlKey || e.metaKey))
    return scene.pinch(
      e.clientX,
      e.clientY,
      e.clientX,
      e.clientY,
      Math.exp(-e.deltaY * 0.0025),
    );
  if (scene.zoom) return scene.zoom(-e.deltaY * 0.25);
  if (performance.now() > wheel) {
    scene.step(Math.sign(e.deltaY || e.deltaX));
    wheel = performance.now() + 300;
  }
};
for (const [id, dir] of [
  ["prev", -1],
  ["next", 1],
]) {
  const b = $("#" + id);
  b.onpointerdown = (e) => {
    if (points.size) return;
    b.setPointerCapture(e.pointerId);
    scene.step(dir);
    if (mode === "minimal")
      timer = setTimeout(
        () => (interval = setInterval(() => scene.step(dir), 170)),
        380,
      );
  };
  b.onlostpointercapture = cancel;
  b.onclick = (e) => {
    if (!e.detail) scene.step(dir);
  };
}
caption.onclick = () => {
  caption.blur();
  scene.enter();
};
addEventListener("resize", () => scene?.resize());
addEventListener("keydown", (e) => {
  if (
    e.composedPath()[0].matches?.("input,textarea,select") ||
    document.querySelector("dialog[open]") ||
    !scene
  )
    return;
  if (e.key === "Escape" && tour.hidden) {
    if (!scene.back?.()) hideControls(false);
    return;
  }
  if (e.key === "Enter" && e.composedPath()[0].closest?.("button")) return;
  if (!tour.hidden) {
    if (e.key === "Escape") dismiss();
    else if (e.key === "Enter") {
      e.preventDefault();
      $("#advance").click();
    }
    return;
  }
  if (scene.key?.(e)) {
    e.preventDefault();
    return;
  }
  if (
    [
      "ArrowRight",
      "ArrowDown",
      "ArrowLeft",
      "ArrowUp",
      "PageUp",
      "PageDown",
    ].includes(e.key)
  )
    scene.step(
      ["ArrowRight", "ArrowDown", "PageDown"].includes(e.key) ? 1 : -1,
    );
  else if (e.key === "Enter") {
    e.preventDefault();
    scene.enter(true);
  } else if (e.key === "Escape") scene.back?.();
  else if (e.key === "F1") {
    e.preventDefault();
    guide();
  }
});
window.atlas = {
  resolveStyle,
  mount,
  guide,
  back() {
    if (!tour.hidden) {
      dismiss();
      return true;
    }
    if (scene?.back?.()) return true;
    if (document.documentElement.classList.contains("quiet")) {
      hideControls(false);
      return true;
    }
    return false;
  },
  focus(id) {
    const i = books.findIndex((b) => b.id === id);
    if (i >= 0) {
      dismiss();
      scene.focus(i);
    }
  },
  pause(v) {
    paused = v;
    if (v) {
      cancel();
      points.clear();
      scene?.flush?.();
    } else requestDraw();
  },
};
window.dispatchEvent(new Event("atlas-ready"));
