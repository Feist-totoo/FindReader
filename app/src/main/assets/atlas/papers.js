export const holdMs = 420;
export function paperHold(start, event) {
  // A busy WebView can deliver several earlier samples after the timer fired.
  const crossing =
    event
      .getCoalescedEvents?.()
      .find((p) => Math.hypot(p.clientX - start.x, p.clientY - start.y) > 7) ||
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
    if (book.cover) img.src = book.cover;
    else {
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
  const order = new Set(unpack(saved.order));
  for (let i = 0; i < books.length; i++) if (!archived.has(i)) order.add(i);
  const deck = [...order].filter((i) => !archived.has(i));
  const slots = new Map(
    (saved.poses || [])
      .filter(([id]) => byId.has(id))
      .map(([id, p]) => [byId.get(id), p]),
  );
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
  function save() {
    clearTimeout(zoomTimer);
    try {
      localStorage.setItem(
        key,
        JSON.stringify({
          zoom,
          panX,
          panY,
          order: deck.map(id),
          archive: [...archived].map(id),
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
    return k
      ? {
          x: Math.sin(7 * i + 1) * Math.min(7, k) * 0.016,
          y: Math.cos(3 * i + 1) * Math.min(7, k) * 0.013,
          a: Math.sin(5 * i + 2) * Math.min(k, 7) * 3.8,
        }
      : { x: 0, y: 0, a: 0 };
  }
  function tx({ x, y, a }, scale = 1, lift = 0) {
    return `translate(-50%,-50%) translate(${x * innerWidth}px,${y * innerHeight - lift}px) rotate(${a}deg) scale(${scale})`;
  }
  function drawStack() {
    cards.clear();
    desk.replaceChildren();
    // Virtualize the untouched pile. Always keep every hand-placed card on the desk.
    let pile = 0;
    for (let k = 0; k < deck.length; k++) {
      const i = deck[k];
      if (!slots.has(i) && ++pile > 8) continue;
      const el = paper(i);
      el.dataset.index = i;
      el.style.transform = tx(pose(i, k));
      el.style.zIndex = deck.length - k;
      if (k && !slots.has(i)) el.classList.add("stacked");
      desk.append(el);
      cards.set(i, el);
    }
    const first = deck[0];
    label(
      first === undefined
        ? archived.size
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
  function inFlight(el, dx, dy, angle, returning) {
    const frames = [];
    for (let j = 0; j <= 20; j++) {
      const u = j / 20;
      const p = returning ? 1 - u : u;
      frames.push({
        transform: tx(
          {
            x: dx * p + 0.14 * Math.sin(p * Math.PI),
            y: dy * p - 0.28 * Math.sin(p * Math.PI),
            a: angle * p,
          },
          1 - 0.48 * p,
        ),
        opacity: Math.min(1, 4 * (1 - p)),
      });
    }
    tween(el, frames, 570, returning ? undefined : () => el.remove());
  }
  function land(i, from) {
    panX = panY = 0;
    slots.set(i, { x: 0, y: 0, a: 0 });
    drawStack();
    save();
    const el = cards.get(i);
    if (from) {
      tween(
        el,
        [
          { transform: from },
          {
            transform: tx(
              { x: gesture.bend * 0.048, y: -0.085, a: gesture.bend * 8 },
              1.052,
            ),
            offset: 0.65,
          },
          {
            transform: tx({ x: 0, y: 0.008, a: -gesture.bend * 2 }, 1),
            offset: 0.88,
          },
          { transform: el.style.transform },
        ],
        445,
      );
    } else
      inFlight(
        el,
        (Math.random() - 0.5) * 0.92,
        -1.42,
        (Math.random() - 0.5) * 128,
        true,
      );
  }
  function step(dir) {
    if (!deck.length || !dir) return;
    closePanel();
    if (dir < 0) {
      const i = deck.pop();
      deck.unshift(i);
      land(i, restore?.style.transform);
      restore = null;
      return;
    }
    const i = deck.shift(),
      el = cards.get(i),
      at = slots.get(i);
    slots.delete(i);
    deck.push(i);
    drawStack();
    save();
    el.inert = true;
    el.style.zIndex = deck.length + 2;
    desk.append(el);
    const a = (24 + Math.random() * 55) * (Math.random() < 0.5 ? -1 : 1),
      dx = (Math.random() - 0.5) * 0.68;
    const start = peak || at || { x: 0, y: 0, a: 0 };
    const frames = [];
    for (let j = 0; j <= 20; j++) {
      const u = j / 20;
      frames.push({
        transform: tx(
          {
            x: start.x + dx * u + 0.13 * Math.sin(Math.PI * u),
            y: start.y - (start.y + 1.55) * u - 0.19 * Math.sin(Math.PI * u),
            a: start.a + a * u,
          },
          1 - 0.55 * u,
        ),
        opacity: Math.min(1, 4 * (1 - u)),
      });
    }
    tween(el, frames, 520, () => el.remove());
  }
  function reset() {
    restore?.remove();
    restore = undefined;
    peak = undefined;
    if (gesture?.el) {
      const { el, at, z } = gesture;
      el.style.transform = tx(at);
      el.style.boxShadow = "";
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
    const k = deck.indexOf(i);
    if (k < 0) return;
    deck.push(...deck.splice(0, k));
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
      p.x >= innerWidth - 28 ||
      document.elementFromPoint(p.x, p.y)?.closest(".lip");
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
      slots.set(i, at);
    }
    gesture = {
      i,
      el,
      at: el ? pose(i) : null,
      z: el?.style.zIndex,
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
    el.style.boxShadow = active ? "12px 34px 52px #24170466" : "";
    el.style.transform = tx(at, active ? 1.07 : 1, active ? 16 : 0);
  }
  function drag(dx, dy) {
    if (!gesture) return;
    const { el, at, p, edge, px, py } = gesture;
    if (edge) {
      if (dx < -16) openIfClosed();
      return;
    }
    if (lifted) {
      const x = p.x + dx;
      if (
        x > innerWidth - 38 &&
        drawer.hidden &&
        p.y + dy > innerHeight * 0.12 &&
        p.y + dy < innerHeight * 0.88
      ) {
        hover = true;
        openPanel();
      }
      const inDrawer = dropZone({ x, y: p.y + dy });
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
    if (!el && zoom > 1) {
      gesture.pan = true;
      panX = px + dx / innerWidth;
      panY = py + dy / innerHeight;
      view();
      return;
    }
    if (!deck.length || Math.abs(dx) > Math.abs(dy)) return;
    const top = deck[0];
    if (dy < 0) {
      restore?.remove();
      restore = undefined;
      const pos = pose(top);
      peak = {
        x: pos.x + (dx * 0.4) / zoom / innerWidth,
        y: pos.y + (dy * 2) / zoom / innerHeight,
        a: pos.a + dy * 0.022,
      };
      cards.get(top).style.transform = tx(peak);
    } else {
      cards.get(top).style.transform = tx(pose(top));
      if (!restore) {
        gesture.bend =
          (0.5 + 0.5 * Math.random()) * (Math.random() < 0.5 ? 1 : -1);
        restore = paper(deck[deck.length - 1]);
        restore.style.zIndex = deck.length + 1;
        restore.inert = true;
        desk.append(restore);
      }
      const k = Math.max(0.16, 1 - dy / (innerHeight * 0.65));
      restore.style.transform = tx(
        { x: gesture.bend * 0.23 * k, y: -1.45 * k, a: gesture.bend * 41 * k },
        1 - 0.38 * k,
      );
    }
  }
  function openIfClosed() {
    if (drawer.hidden) openPanel();
  }
  function dropZone(p) {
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
        spin = torque * 0.009;
      const bx = 1 - el.offsetWidth / 2 / innerWidth,
        by = 1 - el.offsetHeight / 2 / innerHeight;
      for (let k = 0; k <= 32; k++) {
        const u = k / 32;
        final = { x, y, a };
        frames.push({
          transform: tx(final, 1 + 0.075 * (1 - u) ** 5, 17 * (1 - u) ** 5),
        });
        x += ux * 16;
        y += uy * 16;
        a += spin * 16;
        if (Math.abs(x) > bx) {
          x = clamp(x, bx);
          ux *= -0.34;
          spin *= -0.67;
        }
        if (Math.abs(y) > by) {
          y = clamp(y, by);
          uy *= -0.34;
          spin *= -0.67;
        }
        ux *= 0.875;
        uy *= 0.875;
        spin *= 0.89;
      }
      reset();
      // Freeze visible neighbours before changing the z-order.
      for (const j of cards.keys()) if (!slots.has(j)) slots.set(j, pose(j));
      slots.set(i, final);
      deck.splice(deck.indexOf(i), 1);
      deck.unshift(i);
      drawStack();
      save();
      cards.get(i).animate(frames, { duration: 512, easing: "linear" });
      return;
    }
    if (peak && deck.length)
      cards.get(deck[0]).style.transform = tx(pose(deck[0]));
    if (
      !d.held &&
      Math.abs(dy) > Math.abs(dx) &&
      Math.abs(dy) + Math.max(0, Math.sign(dy) * d.vy) * 95 >
        Math.min(74, innerHeight * 0.087)
    )
      step(dy < 0 ? 1 : -1);
    reset();
  }
  drawStack();
  return {
    start,
    lift,
    drag,
    release,
    step,
    focus,
    pinch,
    closePanel,
    back: closePanel,
    resize: view,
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
      else openPanel();
    },
    dispose() {
      clearTimeout(fadeTimer);
      save();
      drawer.remove();
    },
  };
}
