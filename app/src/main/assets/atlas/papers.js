export const holdMs = 420;
export function paperHold(start, event) {
  // A busy WebView can deliver several earlier samples after the timer fired.
  const crossing =
    event
      .getCoalescedEvents?.()
      .find((p) => Math.hypot(p.clientX - start.x, p.clientY - start.y) > 10) ||
    event;
  return crossing.timeStamp - start.timeStamp >= holdMs;
}

// Each card lives in the 2 x 2 desk, in viewport-relative coordinates.
// Deck order, placed cards and drawer membership follow stable book ids.
export function papers({ stage, books, select, label, mode }) {
  function paper(i) {
    const book = books[i],
      el = document.createElement("section");
    el.className = "paper";
    el.innerHTML =
      '<small></small><strong></strong><em></em><div class="print"></div><div class="foot"><span></span><button aria-label="管理书籍">···</button></div>';
    el.querySelector("small").textContent =
      "ARCHIVE   /   " + String(i + 1).padStart(4, "0");
    el.querySelector("strong").textContent = book.title;
    el.querySelector("em").textContent = book.author || "佚名";
    const img = document.createElement(book.cover ? "img" : "div");
    if (book.cover) {
      img.alt = book.title;
      img.decoding = "async";
      img.draggable = false;
      img.src = book.cover;
      el.classList.add("photo");
    } else {
      img.className = "seal";
      img.textContent = book.title.slice(0, 2);
    }
    const entry = document.createElement("div");
    entry.className = "record";
    const date = new Date(book.added);
    const opened = book.ci > 0 || book.ratio > 0;
    const status = opened ? "读至第 " + (book.ci + 1) + " 章" : "未读";
    const added = Number.isFinite(date.getTime())
      ? date.toLocaleDateString("zh-CN")
      : "";
    entry.textContent = "入藏日期\n" + added + "\n\n阅读记录\n" + status;
    el.querySelector(".print").append(entry, img);
    el.querySelector("span").textContent =
      (book.kind || "TXT").toUpperCase() + "  ·  " + book.count + " 章";
    el.querySelector("button").onclick = () => select(i, true);
    return el;
  }
  const key = "atlas.desk.v2",
    byId = new Map(books.map((b, i) => [b.id, i]));
  let saved = {};
  try {
    saved = JSON.parse(localStorage.getItem(key)) || {};
  } catch {}
  const unpack = (ids) =>
    (ids || []).map((id) => byId.get(id)).filter((i) => i !== undefined);
  const archived = new Set(unpack(saved.archive));
  const history = [...new Set(unpack(saved.history))].filter(
    (i) => !archived.has(i),
  );
  const absent = new Set([...archived, ...history]);
  const order = new Set(unpack(saved.order));
  for (let i = 0; i < books.length; i++) if (!absent.has(i)) order.add(i);
  const deck = [...order].filter((i) => !absent.has(i));
  // Only manually placed cards occupy permanent desk slots. The pile has a
  // small, independent cache so reordering never fans its neighbours out.
  const pilePos = new Map(
    (saved.pile || [])
      .filter(([id]) => byId.has(id) && !absent.has(byId.get(id)))
      .map(([id, p]) => [byId.get(id), p]),
  );
  const slots = new Map(
    (saved.poses || [])
      .filter(([id]) => byId.has(id))
      .map(([id, p]) => [byId.get(id), p]),
  );
  for (const i of absent) slots.delete(i);
  const clamp = (v, b) => Math.max(-b, Math.min(v, b));
  // Viewport reads after a transform write can force style recalculation.
  // Use a single set of dimensions for the entire gesture.
  let width = innerWidth,
    height = innerHeight;
  let zoom = saved.zoom || 1.55,
    panX = saved.panX || 0,
    panY = saved.panY || 0;
  const desk = document.createElement("div"),
    lip = document.createElement("div"),
    meter = document.createElement("output"),
    drawer = document.createElement("aside");
  desk.className = "desk";
  meter.className = "meter";
  lip.className = "lip";
  lip.setAttribute("role", "button");
  lip.setAttribute("aria-label", "归档抽屉");
  lip.tabIndex = 0;
  drawer.className = "archive";
  drawer.hidden = true;
  stage.append(desk, lip, meter);
  document.body.append(drawer);
  let gesture,
    zoomTimer,
    fadeTimer,
    peak,
    restore,
    returnPose,
    lifted = false,
    hover = false;
  const feeder = paperFeeder(stage, (dir) => {
    if (gesture) return false;
    step(dir, { feed: true });
    return true;
  });
  const cards = new Map(),
    id = (i) => books[i].id;
  let saveTimer,
    dirty = false;
  // A gesture updates the in-memory deck immediately. Don't serialize a long
  // book list while the user is still flipping through it.
  function save() {
    clearTimeout(saveTimer);
    dirty = true;
    saveTimer = setTimeout(flush, 720);
  }
  function flush() {
    clearTimeout(saveTimer);
    if (!dirty && !zoomTimer) return;
    clearTimeout(zoomTimer);
    zoomTimer = null;
    try {
      localStorage.setItem(
        key,
        JSON.stringify({
          zoom,
          panX,
          panY,
          order: deck.map(id),
          history: history.map(id),
          archive: [...archived].map(id),
          pile: [...pilePos].map(([i, p]) => [id(i), p]),
          poses: [...slots].map(([i, p]) => [id(i), p]),
        }),
      );
      if (deck.length) sessionStorage.setItem("last-" + mode, id(deck[0]));
      dirty = false;
    } catch {}
  }
  function view() {
    const half = zoom / 2;
    panX = clamp(panX, (zoom - 1) / 2);
    panY = clamp(panY, (zoom - 1) / 2);
    desk.style.transform = `translate(${panX * width}px,${panY * height}px) scale(${half})`;
  }
  function pinch(x, y, u, v, ratio) {
    feeder.stop();
    const next = Math.max(1, Math.min(2, zoom * ratio)),
      k = next / zoom;
    panX = (u - width / 2) / width - k * ((x - width / 2) / width - panX);
    panY = (v - height / 2) / height - k * ((y - height / 2) / height - panY);
    zoom = next;
    view();
    meter.textContent = Math.round(zoom * 100) + "%";
    meter.classList.add("show");
    clearTimeout(fadeTimer);
    fadeTimer = setTimeout(() => meter.classList.remove("show"), 900);
    clearTimeout(zoomTimer);
    zoomTimer = setTimeout(save, 180);
  }
  function closePanel() {
    const was = !drawer.hidden;
    drawer.hidden = true;
    lip.classList.remove("open");
    return was;
  }
  function openPanel(focus) {
    feeder.stop();
    drawer.hidden = false;
    lip.classList.add("open");
    drawer.innerHTML =
      '<div class="drawerHead"><strong></strong><button aria-label="收起抽屉">×</button></div><div class="files"></div>';
    drawer.querySelector("strong").textContent = "归档  /  " + archived.size;
    drawer.querySelector("button").onclick = closePanel;
    const files = drawer.querySelector(".files");
    if (!archived.size) files.textContent = "将书卡拖到这里";
    for (const i of archived) {
      const row = document.createElement("div");
      row.innerHTML =
        '<button></button><button aria-label="放回桌面" title="放回桌面">↩</button>';
      row.children[0].textContent = books[i].title;
      row.children[0].onclick = () => select(i);
      const more = document.createElement("button");
      more.setAttribute("aria-label", "管理书籍");
      more.textContent = "···";
      more.onclick = () => select(i, true);
      row.append(more);
      row.children[1].onclick = () => {
        archived.delete(i);
        deck.unshift(i);
        closePanel();
        land(i);
      };
      files.append(row);
      if (i === focus) {
        row.classList.add("marked");
        row.scrollIntoView({ block: "center" });
      }
    }
  }
  lip.onkeydown = (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      e.stopPropagation();
      openPanel();
    }
  };
  function pose(i, k = deck.indexOf(i)) {
    if (slots.has(i)) return slots.get(i);
    if (pilePos.has(i)) return pilePos.get(i);
    // A few edges and titles peek out around the centre. Once a page is
    // visible, even its default pose is independent of the current z-order.
    const offsets = [
      [0, 0],
      [-0.205, -0.175],
      [0.24, 0.136],
      [0.135, -0.094],
      [-0.168, 0.115],
      [0.04, 0.02],
    ];
    const [x, y] = offsets[k ? 1 + ((i + 4) % 5) : 0];
    const q = k
      ? {
          x: x + Math.sin(7 * i + 1) * 0.03,
          y: y + Math.cos(3 * i + 1) * 0.024,
          a: Math.sin(5 * i + 2) * 12.5,
        }
      : { x, y, a: 0 };
    pilePos.set(i, q);
    return q;
  }
  function tx({ x, y, a, s = 1 }, scale = s, lift = 0) {
    return `translate(-50%,-50%) translate(${x * width}px,${y * height - lift}px) rotate(${a}deg) scale(${scale})`;
  }
  // Keep only the near neighbours. A returning card reuses the same DOM and
  // decoded image, even when the user reverses before it has left the desk.
  const spares = new Map(),
    outgoing = new Map(),
    motions = new Map();
  function acquire(i) {
    const el = spares.get(i) || paper(i);
    spares.delete(i);
    el.dataset.index = i;
    return el;
  }
  function park(i, el) {
    stopMotion(el);
    el.remove();
    el.inert = false;
    el.style.opacity = "";
    el.style.pointerEvents = "";
    cache(i, el);
  }
  function cache(i, el) {
    spares.set(i, el);
    if (spares.size > 5) spares.delete(spares.keys().next().value);
  }
  // Let the WebView load one incoming cover before it becomes visible.
  let idle;
  function warmNext() {
    idle = undefined;
    if (cards.size >= deck.length) return;
    const i = deck.find((index) => !cards.has(index));
    if (i === undefined || spares.has(i) || !books[i].cover) return;
    const el = paper(i);
    cache(i, el);
    el.querySelector("img")
      ?.decode?.()
      .catch(() => {});
  }
  function drawStack() {
    const visible = new Set();
    let pile = 0;
    const limit = Math.min(deck.length, 6 + slots.size);
    for (let k = 0; k < deck.length && visible.size < limit; k++) {
      const i = deck[k];
      if (!slots.has(i) && ++pile > 6) continue;
      visible.add(i);
      let el = cards.get(i);
      if (!el) {
        el = acquire(i);
        cards.set(i, el);
        desk.append(el);
      }
      el.style.transform = tx(pose(i, k));
      el.style.zIndex = deck.length - k;

      el.classList.toggle("front", k < 6);
    }
    for (const [i, el] of cards) {
      if (visible.has(i)) continue;
      park(i, el);
      cards.delete(i);
      pilePos.delete(i);
    }
    if (idle === undefined && cards.size < deck.length)
      idle = globalThis.requestIdleCallback?.(warmNext);
    const first = deck[0];
    feeder.update(books[first], history.length);
    label(
      first === undefined
        ? history.length
          ? "取回上一本"
          : archived.size
            ? "查看归档"
            : "暂无档案"
        : String(first + 1).padStart(2, "0") + "   /   " + books.length,
    );

    const text = "归档" + (archived.size ? " " + archived.size : "");
    if (lip.textContent !== text) lip.textContent = text;
    view();
  }
  function under(p) {
    const el = (p.target || document.elementFromPoint(p.x, p.y))?.closest(
      ".paper",
    );
    return el && desk.contains(el) && !el.inert
      ? Number(el.dataset.index)
      : undefined;
  }
  // Record the same sampled path sent to the compositor. On interruption we
  // can take over at the displayed pose without forcing layout or changing a
  // card's saved coordinates. A stale finish callback cannot remove its reuse.
  function stopMotion(el) {
    const motion = motions.get(el);
    if (!motion) return;
    motions.delete(el);
    const { animation, points, ms } = motion;
    const at =
      Math.max(0, Math.min(1, (animation.currentTime || 0) / ms)) *
      (points.length - 1);
    const j = Math.floor(at);
    const pos = mix(
      points[j],
      points[Math.min(j + 1, points.length - 1)],
      at - j,
    );
    animation.onfinish = null;
    animation.cancel();
    return pos;
  }
  function mix(p, q, u) {
    const lerp = (a, b) => a + (b - a) * u;
    return {
      x: lerp(p.x, q.x),
      y: lerp(p.y, q.y),
      a: lerp(p.a, q.a),
      s: lerp(p.s ?? 1, q.s ?? 1),
      o: lerp(p.o ?? 1, q.o ?? 1),
      crop:
        p.crop == null && q.crop == null
          ? undefined
          : lerp(p.crop ?? -0.2, q.crop ?? -0.2),
    };
  }
  function animate(el, points, ms, done) {
    stopMotion(el);
    const frames = points.map((p) => {
      const frame = { transform: tx(p), opacity: p.o ?? 1 };
      if (p.crop != null) frame.clipPath = `inset(${p.crop * 100}% -36px -36px)`;
      return frame;
    });
    const animation = el.animate(frames, {
      duration: ms,
      easing: "linear",
      fill: "backwards",
    });
    motions.set(el, { animation, points, ms });
    animation.onfinish = () => {
      if (motions.get(el)?.animation !== animation) return;
      motions.delete(el);
      done?.();
    };
  }
  function curve(path) {
    return Array.from({ length: 19 }, (_, k) => path(k / 18));
  }
  function settle(el, from, target, ms = 175) {
    el.style.transform = tx(target);
    animate(
      el,
      curve((u) => mix(from, target, 1 - (1 - u) ** 3)),
      ms,
    );
  }
  function startReturn(i, bend) {
    // A mid-flight reversal starts wherever the departing sheet currently is.
    const el = outgoing.get(i);
    if (el) {
      outgoing.delete(i);
      restore = el;
      returnPose = stopMotion(el);
    } else {
      restore = acquire(i);
      desk.append(restore);
      returnPose = null;
    }
    restore.inert = true;
    restore.style.pointerEvents = "none";
    restore.style.zIndex = deck.length + 2;
    restore.classList.add("front");

    return (
      returnPose || {
        x: bend * 0.29 - (2 * panX) / zoom,
        y: (-1.49 - 2 * panY) / zoom,
        a: bend * 47,
        s: 0.62,
        o: 1,
      }
    );
  }
  // In desk coordinates the roller stays fixed even with a panned or zoomed
  // desk. Align first, then progressively clip the sheet at the slot edge.
  function feedSheet(el, pose, returning, done) {
    const opening = feeder.opening;
    const slot = feeder.slot(el);
    const scale = Math.min(1, (slot.width * 2) / zoom / slot.pageWidth);
    const h = (slot.pageHeight * scale) / height;
    const mouth = {
      x: (-2 * panX) / zoom,
      y: (2 * (slot.y / height - 0.5 - panY)) / zoom,
      a: 0,
      s: scale,
    };
    const lead = { ...mouth, y: mouth.y + 0.63 * h, crop: -0.13 };
    const tail = { ...mouth, y: mouth.y - 0.7 * h, crop: 1.2, o: 0 };
    const points = curve((u) => {
      if (u <= 0.5) return mix(pose, lead, 1 - (1 - 2 * u) ** 2);
      const v = 2 * u - 1;
      return { ...mix(lead, tail, v), o: Math.min(1, (1 - v) * 6) };
    });
    if (returning) points.reverse();
    if (opening && returning) points.unshift(...Array(9).fill(points[0]));
    animate(el, points, (points.length - 1) * 10, done);
  }
  function flyOut(i, el, start, { vy = 0, vx = 0, cancelled, feed } = {}) {
    el.inert = true;
    el.style.pointerEvents = "none";
    el.style.zIndex = deck.length + 2;
    outgoing.set(i, el);
    el.style.opacity = "0";
    const finish = () => {
      outgoing.delete(i);
      park(i, el);
    };
    if (feed) return feedSheet(el, start, false, finish);
    const turn = (26 + Math.random() * 34) * (Math.random() < 0.5 ? -1 : 1);
    const drift = clamp(vx * 0.09 + (Math.random() - 0.5) * 0.38, 0.48);
    const endY = Math.min(start.y - 0.08, -(2 * panY + 1.68) / zoom);
    const distance = ((start.y - endY) * height * zoom) / 2;
    const ms = cancelled
      ? 165
      : Math.max(
          155,
          Math.min(320, distance / (1.35 + Math.max(0, -vy) * 0.3)),
        );
    const speed = Math.max(
      0.38,
      Math.min(1.6, (-vy * ms) / Math.max(1, distance)),
    );
    animate(
      el,
      curve((u) => {
        const t = u * (speed + (1 - speed) * u);
        return {
          x: start.x + drift * t + 0.045 * Math.sin(Math.PI * t),
          y: start.y + (endY - start.y) * t,
          a: start.a + turn * t,
          s: (start.s ?? 1) * (1 - 0.46 * t),
          o: (start.o ?? 1) * Math.min(1, 3 * (1 - t)),
        };
      }),
      ms,
      finish,
    );
  }
  function cancelReturn() {
    if (!restore) return;
    const i = Number(restore.dataset.index);
    if (returnPose) flyOut(i, restore, returnPose, { cancelled: true });
    else park(i, restore);
    restore = returnPose = null;
  }
  function land(i, velocity = 0, feed = false) {
    const target = {
      x: (-2 * panX) / zoom,
      y: (-2 * panY) / zoom,
      a: (Math.random() - 0.5) * 13,
    };
    slots.delete(i);
    pilePos.set(i, target);
    const bend = gesture?.bend ?? (Math.random() < 0.5 ? -1 : 1);
    const from = returnPose || startReturn(i, bend);
    const interrupted = !!returnPose;
    const el = restore;
    restore = returnPose = null;
    el.inert = false;
    el.style.pointerEvents = "";
    el.style.opacity = "";
    cards.set(i, el);
    drawStack();
    save();
    if (feed) {
      if (interrupted) return settle(el, from, target);
      return feedSheet(el, target, true);
    }
    const distance = Math.max(
      1,
      (Math.hypot((from.x - target.x) * width, (from.y - target.y) * height) *
        zoom) /
        2,
    );
    const ms = Math.max(
      180,
      Math.min(320, 162 + distance * 0.275 - velocity * 18),
    );
    const speed = Math.max(0.6, Math.min(2.25, (velocity * ms) / distance));
    animate(
      el,
      curve((t) => {
        const u = 1 - (1 - t) ** 2 * (1 + (2 - speed) * t - 3.15 * t * t);
        const arc = 16 * t * t * (1 - t) ** 2;
        const p = mix(from, target, u);
        p.x -= 0.046 * bend * arc;
        p.a -= bend * 7 * arc;
        p.s += 0.048 * arc;
        p.o = Math.min(1, p.o);
        return p;
      }),
      ms,
    );
  }
  function step(dir, swipe) {
    if (!swipe?.feed) feeder.stop();
    if (!dir || (gesture && !swipe)) return;
    closePanel();
    if (dir < 0) {
      if (!history.length) return;
      const i = history.pop();
      deck.unshift(i);
      land(i, swipe?.vy || 0, swipe?.feed);
      return;
    }
    if (!deck.length) return;
    const i = deck[0],
      el = cards.get(i);
    const start = peak || stopMotion(el) || pose(i);
    cards.delete(i);
    slots.delete(i);
    pilePos.delete(i);
    history.push(deck.shift());
    flyOut(i, el, start, swipe);
    drawStack();
    save();
  }
  function reset() {
    feeder.stop();
    cancelReturn();
    if (gesture?.kind === "flip" && peak && deck.length) {
      settle(cards.get(deck[0]), peak, pose(deck[0]));
    }
    peak = undefined;
    if (gesture?.el && lifted) {
      const { el, i, z } = gesture;
      el.style.transform = tx(pose(i));
      el.classList.remove("lifted");
      el.style.zIndex = z;
    }
    lip.classList.remove("drop");
    drawer.classList.remove("drop");
    if (hover) closePanel();
    if (dirty) save();
    lifted = hover = false;
    gesture = null;
  }
  function focus(i) {
    reset();
    if (archived.has(i)) {
      openPanel(i);
      return;
    }
    closePanel();
    const past = history.indexOf(i);
    if (past >= 0) {
      history.splice(past, 1);
      deck.unshift(i);
      land(i);
      return;
    }
    const k = deck.indexOf(i);
    if (k < 0) return;
    deck.splice(k, 1);
    deck.unshift(i);
    panX = panY = 0;
    if (slots.has(i)) {
      panX = (-slots.get(i).x * zoom) / 2;
      panY = (-slots.get(i).y * zoom) / 2;
    }
    drawStack();
    save();
    const el = cards.get(i);
    el.animate(
      [{ outline: "4px solid #ac634e" }, { outline: "4px solid transparent" }],
      { duration: 650 },
    );
  }
  function start(p) {
    feeder.stop();
    const edge =
      !document.documentElement?.classList.contains("quiet") &&
      (p.x >= width - 18 ||
        (p.target || document.elementFromPoint(p.x, p.y))?.closest(".lip"));
    const i = edge ? undefined : under(p),
      el = cards.get(i);
    clearTimeout(saveTimer);
    gesture = {
      i,
      el,
      at: el ? pose(i) : null,
      z: el?.style.zIndex,
      kind: edge ? "edge" : null,
      p,
      edge,
      px: panX,
      py: panY,
    };
  }
  function lift(active = true) {
    if (!gesture?.el) return;
    const { el, at, z } = gesture;
    if (active) {
      gesture.at = stopMotion(el) || at;
      gesture.halfX = (el.offsetWidth * 0.5) / width;
      gesture.halfY = (el.offsetHeight * 0.5) / height;
    }
    lifted = active;
    el.style.zIndex = active ? deck.length + 3 : z;
    gesture.kind = active ? "move" : null;
    el.classList.toggle("lifted", active);
    el.style.transform = tx(
      active ? gesture.at : pose(gesture.i),
      active ? 1.07 : 1,
      active ? 16 : 0,
    );
  }
  function drag(dx, dy) {
    if (!gesture) return;
    const { el, at, p, edge, px, py } = gesture;
    if (edge) {
      if (dx < -16) openIfClosed();
      return;
    }
    if (!gesture.kind || gesture.kind === "ignore") {
      // A small sideways deviation at contact must not swallow a vertical swipe.
      if (!el && zoom > 1 && deck.length) gesture.kind = "pan";
      else if (Math.abs(dy) > Math.abs(dx) * 1.08) gesture.kind = "flip";
      else gesture.kind = "ignore";
    }
    if (gesture.kind === "ignore") return;
    if (lifted) {
      const x = p.x + dx;
      if (
        !document.documentElement?.classList.contains("quiet") &&
        x > width - 32 &&
        drawer.hidden &&
        p.y + dy > height * 0.42 &&
        p.y + dy < height * 0.58
      ) {
        hover = true;
        openPanel();
      }
      const inDrawer = !drawer.hidden && dropZone({ x, y: p.y + dy });
      drawer.classList.toggle("drop", inDrawer);
      lip.classList.toggle("drop", inDrawer);
      if (!inDrawer && hover) {
        closePanel();
        hover = false;
      }
      peak = {
        x: at.x + (dx * 2) / zoom / width,
        y: at.y + (dy * 2) / zoom / height,
        a:
          at.a +
          clamp(
            (dx * (p.y / height - 0.5) - dy * (p.x / width - 0.5)) * 0.09,
            22,
          ),
      };
      el.style.transform = tx(peak, 1.075, 17);
      return;
    }
    if (gesture.kind === "pan") {
      gesture.pan = true;
      panX = px + dx / width;
      panY = py + dy / height;
      view();
      return;
    }
    if (!deck.length && !history.length) return;
    const top = deck[0];
    if (dy < 0) {
      if (restore) {
        cancelReturn();
        gesture.origin = null;
      }
      if (top === undefined) return;
      const el = cards.get(top);
      gesture.startPose ??= stopMotion(el) || pose(top);
      const pos = gesture.startPose;
      peak = {
        ...pos,
        x: pos.x + (dx * 0.4) / zoom / width,
        y: pos.y + (dy * 2) / zoom / height,
        a: pos.a + dy * 0.022,
      };
      el.style.transform = tx(peak);
    } else {
      if (peak && top !== undefined) {
        settle(cards.get(top), peak, pose(top));
        gesture.startPose = null;
      }
      peak = undefined;
      if (!history.length) return;
      if (!restore) {
        gesture.bend =
          (0.5 + 0.5 * Math.random()) * (Math.random() < 0.5 ? -1 : 1);
        gesture.origin = startReturn(history[history.length - 1], gesture.bend);
      }
      const t = Math.min(1, dy / (height * 0.45));
      const target = {
        x: -(2 * panX) / zoom,
        y: (-0.1 - 2 * panY) / zoom,
        a: gesture.bend * 4,
      };
      returnPose = mix(gesture.origin, target, t * (1.25 - 0.25 * t));
      restore.style.transform = tx(returnPose);
      restore.style.opacity = String(returnPose.o);
    }
  }
  function openIfClosed() {
    if (drawer.hidden) openPanel();
  }
  function dropZone(p) {
    if (drawer.hidden) return false;
    const rect = drawer.getBoundingClientRect();
    return (
      !drawer.hidden &&
      p.x > width - drawer.offsetWidth &&
      p.y >= rect.top &&
      p.y <= rect.bottom
    );
  }
  function release(dx, dy, d) {
    if (!gesture) return;
    const { el, at, i, p, edge, pan } = gesture;
    if (edge) {
      if (dx < -16 || Math.abs(dx) < 7) openIfClosed();
      reset();
      return;
    }
    if (pan) {
      save();
      reset();
      return;
    }
    if (lifted) {
      if (!peak) {
        reset();
        return;
      }
      if (dropZone({ x: p.x + dx, y: p.y + dy })) {
        archived.add(i);
        deck.splice(deck.indexOf(i), 1);
        slots.delete(i);
        reset();
        drawStack();
        openPanel(i);
        save();
        return;
      }
      const from = peak || at,
        vx = clamp(d.vx, 2.8),
        vy = clamp(d.vy, 2.8);
      const torque = clamp(
        (vx * (p.y / height - 0.5) - vy * (p.x / width - 0.5)) * 44 +
          vx * 7 +
          vy * 4,
        58,
      );
      const frames = [];
      let final;
      // Integrate decaying linear and angular velocity. Bounce at the desk edges.
      let { x, y, a } = from,
        ux = (vx * 2) / zoom / width,
        uy = (vy * 2) / zoom / height,
        spin = torque * 0.006;
      // Keep a grabbable part inside the current viewport at every zoom.
      const { halfX, halfY } = gesture;
      const bx = Math.min(0.93, 1 - halfX * 0.28),
        by = Math.min(0.94, 1 - halfY * 0.37);
      const bound = (v, b, pan, margin) =>
        clamp(
          clamp(v + (2 * pan) / zoom, 1 / zoom + margin) - (2 * pan) / zoom,
          b,
        );
      for (let k = 0; k <= 32; k++) {
        const u = k / 32;
        final = { x, y, a };
        frames.push({
          ...final,
          y: final.y - (17 * (1 - u) ** 5) / height,
          s: 1 + 0.075 * (1 - u) ** 5,
        });
        x += ux * 16;
        y += uy * 16;
        a += spin * 16;
        const xx = bound(x, bx, panX, halfX * 0.32),
          yy = bound(y, by, panY, halfY * 0.08);
        if (Math.abs(xx - x) > 0.00001) {
          x = xx;
          ux *= -0.34;
          spin *= -0.67;
        }
        if (Math.abs(yy - y) > 0.00001) {
          y = yy;
          uy *= -0.34;
          spin *= -0.67;
        }
        ux *= 0.875;
        uy *= 0.875;
        spin *= 0.89;
      }
      reset();
      pilePos.delete(i);
      slots.set(i, final);
      deck.splice(deck.indexOf(i), 1);
      deck.unshift(i);
      drawStack();
      save();
      animate(cards.get(i), frames, 512);
      return;
    }
    const flip =
      gesture.kind === "flip" &&
      !d.held &&
      Math.abs(dy) > Math.abs(dx) &&
      Math.abs(dy) > 14 &&
      Math.abs(dy) + Math.max(0, Math.sign(dy) * d.vy) * 85 >
        Math.min(74, height * 0.087);
    if (flip) {
      gesture.el = null;
      gesture.kind = null;
      step(dy < 0 ? 1 : -1, d);
    }
    reset();
  }
  drawStack();
  function pause() {
    feeder.stop();
    flush();
  }
  globalThis.addEventListener?.("pagehide", pause);
  return {
    flush: pause,
    start,
    lift,
    drag,
    release,
    step,
    focus,
    pinch,
    closePanel,
    back: () => feeder.stop() || closePanel(),
    resize() {
      feeder.stop();
      width = innerWidth;
      height = innerHeight;
      drawStack();
    },
    draw() {},
    cancel() {
      reset();
      drawStack();
    },
    tap(p, menu) {
      const edge =
        gesture?.edge ?? document.elementFromPoint(p.x, p.y)?.closest(".lip");
      const i = gesture?.i ?? under(p);
      gesture = null;
      if (dirty) save();
      if (edge) {
        openIfClosed();
        return;
      }
      if (closePanel()) return;
      if (i !== undefined) select(i, menu);
    },
    enter() {
      feeder.stop();
      if (deck.length) select(deck[0]);
      else if (history.length) step(-1);
      else openPanel();
    },
    dispose() {
      feeder.dispose();
      clearTimeout(fadeTimer);
      if (idle !== undefined) globalThis.cancelIdleCallback(idle);
      for (const el of motions.keys()) stopMotion(el);
      outgoing.clear();
      spares.clear();
      globalThis.removeEventListener?.("pagehide", pause);
      flush();
      drawer.remove();
    },
  };
}

// The rocker owns its pointer and timer. It only requests ordinary deck
// steps, so manual swipes and the two feed directions share a single history.
function paperFeeder(stage, step) {
  const printer = document.createElement("div"),
    rocker = document.createElement("div");
  printer.className = globalThis.NativeShelf
    ? "paper-printer"
    : "paper-printer desktop";
  printer.innerHTML =
    '<i></i><output aria-live="off"></output><span></span><div class="paper-slot"></div>';
  const screen = printer.querySelector("output");
  rocker.className = "paper-rocker";
  rocker.setAttribute("role", "group");
  rocker.setAttribute("aria-label", "快速翻阅");
  let active, pointer, timer, slot;
  function stop() {
    if (!active) return false;
    clearTimeout(timer);
    active.classList.remove("pressed");
    active = pointer = slot = null;
    printer.classList.remove("feeding");
    return true;
  }
  function control(dir, label) {
    const key = document.createElement("button");
    key.title = label;
    key.setAttribute("aria-label", label);
    key.innerHTML =
      '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 7-6 7 6m-14 6 7-6 7 6"/></svg>';
    rocker.append(key);
    function advance(delay = 195) {
      if (active !== key || key.ariaDisabled === "true") return;
      if (!step(dir)) return stop();
      if (key.ariaDisabled !== "true") timer = setTimeout(advance, delay);
    }
    function start(id) {
      if (active || key.ariaDisabled === "true") return;
      active = key;
      pointer = id;
      printer.classList.add("feeding");
      key.classList.add("pressed");
      advance(340);
    }
    key.onpointerdown = (event) => {
      if (event.button !== 0 || !event.isPrimary || active) return;
      event.preventDefault();
      key.setPointerCapture(event.pointerId);
      start(event.pointerId);
    };
    key.onpointerup = key.onpointercancel = key.onlostpointercapture = (e) => {
      if (e.pointerId === pointer) stop();
    };
    key.onkeydown = (e) => {
      if (e.key !== " " && e.key !== "Enter") return;
      e.preventDefault();
      if (!e.repeat) start(e.key);
    };
    key.onkeyup = (e) => {
      if (active === key && pointer === e.key) stop();
    };
    key.onblur = () => {
      if (active === key && typeof pointer === "string") stop();
    };
    key.onclick = (e) => {
      if (!active && !e.detail && !e.pointerType) {
        start();
        stop();
      }
    };
    return key;
  }
  const up = control(1, "按住连续收纸"),
    down = control(-1, "按住连续吐回");
  rocker.oncontextmenu = (e) => {
    e.preventDefault();
    e.stopPropagation();
  };
  stage.append(printer, rocker);
  globalThis.addEventListener?.("blur", stop);
  return {
    stop,
    get opening() {
      return !slot;
    },
    slot(el) {
      // Measure once per press, never during the repeating steps.
      return (slot ??= {
        y: printer.offsetTop + printer.offsetHeight - 10,
        width: printer.offsetWidth * 0.7,
        pageWidth: el.offsetWidth,
        pageHeight: el.offsetHeight,
      });
    },
    update(book, count) {
      rocker.hidden = !book && !count;
      up.ariaDisabled = String(!book);
      down.ariaDisabled = String(!count);
      screen.textContent = book?.title || "已全部收起";
    },
    dispose() {
      stop();
      globalThis.removeEventListener?.("blur", stop);
      printer.remove();
      rocker.remove();
    },
  };
}
