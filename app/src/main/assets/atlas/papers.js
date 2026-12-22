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
export function papers({ stage, books, select, label, initial, mode }) {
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
    lifted = false,
    hover = false;
  const cards = new Map(),
    id = (i) => books[i].id;
  let saveTimer;
  function save() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(flush, 120);
  }
  function flush() {
    clearTimeout(saveTimer);
    clearTimeout(zoomTimer);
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
    } catch {}
  }
  function view() {
    const half = zoom / 2;
    panX = clamp(panX, (zoom - 1) / 2);
    panY = clamp(panY, (zoom - 1) / 2);
    desk.style.transform = `translate(${panX * innerWidth}px,${panY * innerHeight}px) scale(${half})`;
  }
  function pinch(x, y, u, v, ratio) {
    const next = Math.max(1, Math.min(2, zoom * ratio)),
      k = next / zoom;
    panX =
      (u - innerWidth / 2) / innerWidth -
      k * ((x - innerWidth / 2) / innerWidth - panX);
    panY =
      (v - innerHeight / 2) / innerHeight -
      k * ((y - innerHeight / 2) / innerHeight - panY);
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
  function tx({ x, y, a }, scale = 1, lift = 0) {
    return `translate(-50%,-50%) translate(${x * innerWidth}px,${y * innerHeight - lift}px) rotate(${a}deg) scale(${scale})`;
  }
  function drawStack() {
    const visible = new Set();
    let pile = 0;
    for (let k = 0; k < deck.length; k++) {
      const i = deck[k];
      if (!slots.has(i) && ++pile > 6) continue;
      visible.add(i);
      let el = cards.get(i);
      if (!el) {
        el = paper(i);
        el.dataset.index = i;
        cards.set(i, el);
        desk.append(el);
      }
      el.style.transform = tx(pose(i, k));
      el.style.zIndex = deck.length - k;
      el.classList.toggle("stacked", !!k && !slots.has(i));
    }
    for (const [i, el] of cards) {
      if (visible.has(i)) continue;
      el.remove();
      cards.delete(i);
      pilePos.delete(i);
    }
    const first = deck[0];
    label(
      first === undefined
        ? history.length
          ? "取回上一本"
          : archived.size
            ? "查看归档"
            : "暂无档案"
        : String(first + 1).padStart(2, "0") + "   /   " + books.length,
    );
    if (first !== undefined) sessionStorage.setItem("last-" + mode, id(first));
    lip.textContent = "归档" + (archived.size ? " " + archived.size : "");
    view();
  }
  function under(p) {
    const el = document.elementFromPoint(p.x, p.y)?.closest(".paper");
    return el && desk.contains(el) && !el.inert
      ? Number(el.dataset.index)
      : undefined;
  }
  function tween(el, frames, ms = 430, done) {
    const a = el.animate(frames, {
      duration: ms,
      easing: "cubic-bezier(.18,.7,.28,1)",
    });
    if (done) a.onfinish = done;
  }
  function land(i, preview) {
    // Return to the centre of the visible desk without moving its other cards.
    const target = {
      x: (-2 * panX) / zoom,
      y: (-2 * panY) / zoom,
      a: (Math.random() - 0.5) * 13,
    };
    // Restored sheets form a pile too. Keep the manually placed set bounded
    // to pages the user deliberately scattered.
    slots.delete(i);
    pilePos.set(i, target);
    const bend = gesture?.bend ?? (Math.random() < 0.5 ? -1 : 1);
    const from =
      preview?.style.transform ||
      tx(
        { x: target.x + 0.36 * bend, y: target.y - 1.72 / zoom, a: bend * 63 },
        0.55,
      );
    preview?.remove();
    restore = null;
    drawStack();
    save();
    const el = cards.get(i);
    tween(
      el,
      [
        { transform: from },
        {
          transform: tx(
            {
              ...target,
              x: target.x - 0.055 * bend,
              y: target.y - 0.12,
              a: target.a - 10 * bend,
            },
            1.04,
          ),
          offset: 0.65,
        },
        {
          transform: tx({
            ...target,
            y: target.y + 0.018,
            a: target.a + bend * 2,
          }),
          offset: 0.89,
        },
        { transform: tx(target) },
      ],
      485,
    );
  }
  function step(dir, fromSwipe = false) {
    if (!dir || (gesture && !fromSwipe)) return;
    closePanel();
    if (dir < 0) {
      if (!history.length) return;
      const i = history.pop();
      deck.unshift(i);
      land(i, restore);
      return;
    }
    if (!deck.length) return;
    const i = deck[0],
      el = cards.get(i),
      start = peak || pose(i);
    el.getAnimations().forEach((a) => a.cancel());
    cards.delete(i);
    slots.delete(i);
    pilePos.delete(i);
    history.push(deck.shift());
    drawStack();
    save();
    el.inert = true;
    el.style.pointerEvents = "none";
    el.style.zIndex = deck.length + 2;
    const turn = (26 + Math.random() * 43) * (Math.random() < 0.5 ? -1 : 1);
    const drift = (Math.random() - 0.5) * 0.63;
    const frames = [];
    for (let j = 0; j <= 16; j++) {
      const u = j / 16;
      frames.push({
        transform: tx(
          {
            x: start.x + drift * u + 0.085 * Math.sin(Math.PI * u),
            y:
              start.y -
              (start.y + (2 * panY + 1.78) / zoom) * u -
              0.11 * Math.sin(Math.PI * u),
            a: start.a + turn * u,
          },
          1 - 0.55 * u,
        ),
        opacity: Math.min(1, 4 * (1 - u)),
      });
    }
    tween(el, frames, 460, () => el.remove());
  }
  function reset() {
    restore?.remove();
    restore = undefined;
    peak = undefined;
    if (gesture?.kind === "flip" && deck.length)
      cards.get(deck[0]).style.transform = tx(pose(deck[0]));
    if (gesture?.el) {
      const { el, at, z } = gesture;
      el.style.transform = tx(at);
      el.classList.remove("lifted");
      el.style.zIndex = z;
    }
    lip.classList.remove("drop");
    drawer.classList.remove("drop");
    if (hover) closePanel();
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
    tween(
      el,
      [
        { filter: "brightness(1)" },
        { filter: "brightness(1.17)", boxShadow: "0 0 0 6px #ac634e" },
        { filter: "brightness(1)" },
      ],
      880,
    );
  }
  function start(p) {
    const edge =
      !document.documentElement?.classList.contains("quiet") &&
      (p.x >= innerWidth - 18 ||
        document.elementFromPoint(p.x, p.y)?.closest(".lip"));
    const i = edge ? undefined : under(p),
      el = cards.get(i);
    if (el && el.getAnimations().length) {
      // Catch an in-flight sheet where it currently appears.
      const rect = el.getBoundingClientRect(),
        m = new DOMMatrix(getComputedStyle(el).transform);
      const at = {
        x:
          (((rect.left + rect.right) / 2 / innerWidth - 0.5 - panX) * 2) / zoom,
        y:
          (((rect.top + rect.bottom) / 2 / innerHeight - 0.5 - panY) * 2) /
          zoom,
        a: (Math.atan2(m.b, m.a) * 180) / Math.PI,
      };
      el.getAnimations().forEach((a) => a.cancel());
      el.style.transform = tx(at);
      pilePos.delete(i);
      slots.set(i, at);
    }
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
    lifted = active;
    el.style.zIndex = active ? deck.length + 3 : z;
    gesture.kind = active ? "move" : null;
    el.classList.toggle("lifted", active);
    el.style.transform = tx(at, active ? 1.07 : 1, active ? 16 : 0);
  }
  function drag(dx, dy) {
    if (!gesture) return;
    const { el, at, p, edge, px, py } = gesture;
    if (edge) {
      if (dx < -16) openIfClosed();
      return;
    }
    if (!gesture.kind) {
      // Lock the first deliberate direction until release, including reversals.
      if (!el && zoom > 1 && deck.length) gesture.kind = "pan";
      else if (Math.abs(dy) > Math.abs(dx) * 1.08) gesture.kind = "flip";
      else gesture.kind = "ignore";
    }
    if (gesture.kind === "ignore") return;
    if (lifted) {
      const x = p.x + dx;
      if (
        !document.documentElement?.classList.contains("quiet") &&
        x > innerWidth - 32 &&
        drawer.hidden &&
        p.y + dy > innerHeight * 0.42 &&
        p.y + dy < innerHeight * 0.58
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
        x: at.x + (dx * 2) / zoom / innerWidth,
        y: at.y + (dy * 2) / zoom / innerHeight,
        a:
          at.a +
          clamp(
            (dx * (p.y / innerHeight - 0.5) - dy * (p.x / innerWidth - 0.5)) *
              0.09,
            22,
          ),
      };
      el.style.transform = tx(peak, 1.075, 17);
      return;
    }
    if (gesture.kind === "pan") {
      gesture.pan = true;
      panX = px + dx / innerWidth;
      panY = py + dy / innerHeight;
      view();
      return;
    }
    if (!deck.length && !history.length) return;
    const top = deck[0];
    if (dy < 0) {
      restore?.remove();
      restore = undefined;
      if (top === undefined) return;
      const pos = pose(top);
      peak = {
        x: pos.x + (dx * 0.4) / zoom / innerWidth,
        y: pos.y + (dy * 2) / zoom / innerHeight,
        a: pos.a + dy * 0.022,
      };
      cards.get(top).style.transform = tx(peak);
    } else {
      if (top !== undefined) cards.get(top).style.transform = tx(pose(top));
      peak = undefined;
      if (!history.length) return;
      if (!restore) {
        gesture.bend =
          (0.5 + 0.5 * Math.random()) * (Math.random() < 0.5 ? 1 : -1);
        restore = paper(history[history.length - 1]);
        restore.style.zIndex = deck.length + 1;
        restore.inert = true;
        desk.append(restore);
      }
      const k = Math.max(0.16, 1 - dy / (innerHeight * 0.42));
      restore.style.transform = tx(
        {
          x: gesture.bend * 0.23 * k - (2 * panX) / zoom,
          y: (-1.48 * k - 2 * panY) / zoom,
          a: gesture.bend * 41 * k,
        },
        1 - 0.38 * k,
      );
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
      p.x > innerWidth - drawer.offsetWidth &&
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
        (vx * (p.y / innerHeight - 0.5) - vy * (p.x / innerWidth - 0.5)) * 44 +
          vx * 7 +
          vy * 4,
        58,
      );
      const frames = [];
      let final;
      // Integrate decaying linear and angular velocity. Bounce at the desk edges.
      let { x, y, a } = from,
        ux = (vx * 2) / zoom / innerWidth,
        uy = (vy * 2) / zoom / innerHeight,
        spin = torque * 0.006;
      // Keep a grabbable part inside the current viewport at every zoom.
      const halfX = (el.offsetWidth * 0.5) / innerWidth,
        halfY = (el.offsetHeight * 0.5) / innerHeight;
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
          transform: tx(final, 1 + 0.075 * (1 - u) ** 5, 17 * (1 - u) ** 5),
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
      cards.get(i).animate(frames, { duration: 512, easing: "linear" });
      return;
    }
    const flip =
      gesture.kind === "flip" &&
      !d.held &&
      Math.abs(dy) > Math.abs(dx) &&
      Math.abs(dy) > 14 &&
      Math.abs(dy) + Math.max(0, Math.sign(dy) * d.vy) * 85 >
        Math.min(74, innerHeight * 0.087);
    if (flip) {
      gesture.el = null;
      gesture.kind = null;
      step(dy < 0 ? 1 : -1, true);
    } else if (peak && deck.length) {
      tween(
        cards.get(deck[0]),
        [{ transform: tx(peak) }, { transform: tx(pose(deck[0])) }],
        195,
      );
    }
    reset();
  }
  drawStack();
  globalThis.addEventListener?.("pagehide", flush);
  return {
    flush,
    start,
    lift,
    drag,
    release,
    step,
    focus,
    pinch,
    closePanel,
    back: closePanel,
    resize: drawStack,
    draw() {},
    cancel() {
      reset();
      drawStack();
    },
    tap(p, menu) {
      const edge =
        gesture?.edge || document.elementFromPoint(p.x, p.y)?.closest(".lip");
      const i = gesture?.i ?? under(p);
      gesture = null;
      if (edge) {
        openIfClosed();
        return;
      }
      if (closePanel()) return;
      if (i !== undefined) select(i, menu);
    },
    enter() {
      if (deck.length) select(deck[0]);
      else if (history.length) step(-1);
      else openPanel();
    },
    dispose() {
      clearTimeout(fadeTimer);
      globalThis.removeEventListener?.("pagehide", flush);
      flush();
      drawer.remove();
    },
  };
}
