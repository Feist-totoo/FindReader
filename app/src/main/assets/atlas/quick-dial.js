// Both instruments use the same bounded inertial strip. The room or sky is
// only a destination once the user commits the highlighted title.
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const marks = (n, r) =>
  Array.from(
    { length: n },
    (_, i) =>
      `<path d="M0 -${r} v${i % 5 ? 3 : 8}" transform="rotate(${(360 * i) / n})"/>`,
  ).join("");
const numerals = [
  "XII",
  "I",
  "II",
  "III",
  "IV",
  "V",
  "VI",
  "VII",
  "VIII",
  "IX",
  "X",
  "XI",
];
const telescope = `<g fill="none" stroke="currentColor" stroke-linejoin="round" stroke-linecap="round" stroke-width="1.6">
  <path d="M6 15l-3 1-1-3 3-1m8 1L6 16l-2-5 7-3m5-2 4-2 3 8-4 1zM11 7l5-2 3 9-5 1zM12 15l-4 7m5-7 4 7"/></g>`;

function instrument(scope) {
  const face = scope
    ? `<g stroke="currentColor" opacity=".8" fill="none">
        <circle r="83" stroke-dasharray="1 7"/><path d="M-90 0h21M90 0H69M0 90V77M0-90v10"/>
        <path d="M-58 -9v-4h6m104 0h6v4m0 18v4h-6m-104 0h-6V9" stroke-width="1"/>
      </g><g transform="translate(-7 -78) scale(.59)">${telescope}</g>
      <path fill="#e4f7ff" d="M0 65l1.1 5 4 1-4 1L0 77l-1-5-4-1 4-1z"/>`
    : `<g fill="currentColor" font-family="Georgia,serif" font-size="11" text-anchor="middle">
        ${numerals.map((s, i) => `<text transform="rotate(${i * 30})" y="-70">${s}</text>`).join("")}
      </g><circle r="66" fill="none" stroke="currentColor" opacity=".5"/>
      <circle r="49" fill="none" stroke="currentColor" stroke-dasharray="1 2" opacity=".6"/>
      <g class="watchHands">
        <path d="M-63 0L-27 -3 -11 -1 11 -2 30 -5 63 0 30 5 11 2z" stroke="#6d4515" fill="#f7d791"/>
        <path d="M-39 30L0 -1 34 -22 39 -30 28 -29Z" fill="#e0b66c"/>
        <path d="M24 85L-24 -85" stroke="#f3ad6c"/>
      </g><circle r="5" fill="#f8df9c" stroke="#955c23" stroke-width="2"/>`;
  return `<svg viewBox="-100 -100 200 200" aria-hidden="true">
    <g stroke="currentColor" stroke-width=".65">${marks(scope ? 120 : 60, 95)}</g>
    ${face}</svg>`;
}

export function quickDial({
  stage,
  books,
  scope = false,
  cinematic = false,
  initial,
  detail,
  onOpen,
  preview,
  finish,
}) {
  if (!books.length) return null;
  const title = scope ? "天文望远镜" : "时空怀表";
  const tab = document.createElement("button");
  tab.className = "dialTab";
  tab.title = "向右拉出" + title;
  tab.setAttribute("aria-label", tab.title);
  tab.innerHTML = `<svg width="23" height="23" viewBox="0 0 24 24" aria-hidden="true">${
    scope
      ? telescope
      : '<g stroke="currentColor" fill="none" stroke-width="1.6" stroke-linecap="round"><circle cx="12" cy="14" r="8.4"/><path d="M10 2h4m-2 0v3m6 3 2-2M12 9v5l4 2"/></g>'
  }</svg><i></i>`;
  const panel = document.createElement("div");
  panel.className = "dialPanel " + (scope ? "telescope" : "pocket");
  panel.hidden = true;
  panel.setAttribute("role", "region");
  panel.setAttribute("aria-label", title);
  panel.innerHTML = `<div class="dialRig">
      <div class="instrument">${instrument(scope)}</div>
      <div class="dialTape">
        <small></small>
        <div class="dialWindow"><div class="dialRows"></div></div>
        <button class="dialTarget"></button>
        <span class="dialCue">${scope ? "轻点镜心定位" : "←  左划穿越"}</span>
      </div>
    </div>
    <button class="dialClose" aria-label="收起">×</button>`;
  stage.append(tab, panel);
  const get = (s) => panel.querySelector(s),
    rig = get(".dialRig"),
    ring = get(".instrument"),
    hands = get(".watchHands"),
    tape = get(".dialRows"),
    strip = get(".dialTape"),
    status = get("small"),
    target = get(".dialTarget"),
    dismiss = get(".dialClose");
  const rows = Array.from({ length: 7 }, () =>
    tape.appendChild(document.createElement("span")),
  );
  const heading = document.createElement("b");
  rows[3].append(heading);
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  let position = 0,
    origin = 0,
    speed = 0,
    last = 0,
    raf = 0,
    press,
    active = -1;
  const limit = books.length - 1;
  const index = () => clamp(Math.round(position), 0, limit);
  function paint(value) {
    position = clamp(value, 0, limit);
    const i = index();
    if (i !== active) {
      active = i;
      for (let j = 0; j < rows.length; j++) {
        const b = books[i + j - 3];
        (j === 3 ? heading : rows[j]).textContent = b?.title || "";
      }
      status.textContent =
        detail(i) + "   ·   " + (i + 1) + " / " + books.length;
      target.setAttribute(
        "aria-label",
        (scope ? "定位 " : "穿越到 ") + books[i].title,
      );
      target.title = books[i].title;
    }
    tape.style.transform = `translate3d(0,${((i - position) * 100) / rows.length}%,0)`;
    if (hands) hands.style.transform = `rotate(${position * -18}deg)`;
    preview?.(position - origin);
  }
  function halt() {
    cancelAnimationFrame(raf);
    raf = speed = 0;
  }
  function coast(now) {
    const dt = clamp(now - last, 1, 50);
    last = now;
    speed *= Math.exp(-dt / 260);
    if (Math.abs(speed) > 0.0016 && position > 0 && position < limit)
      paint(position + speed * dt);
    else if (Math.abs(position - index()) > 0.006)
      paint(index() + (position - index()) * Math.exp(-dt / 48));
    else {
      paint(index());
      halt();
      return;
    }
    raf = requestAnimationFrame(coast);
  }
  // Keep the actual dial and its hand angle through the hand-off. The
  // renderer drives the pose, so a delayed WebGL frame cannot lose the watch.
  let flying = false,
    staged = false;
  function hide() {
    flying = false;
    stage.classList.remove("dialing");
    panel.hidden = true;
    if (staged) {
      panel.inert = false;
      panel.classList.remove("transit");
      ring.style.cssText =
        strip.style.cssText =
        dismiss.style.cssText =
        panel.style.cssText =
          "";
      staged = false;
    }
  }
  function present({ emerge, center, merge, list }) {
    if (!staged || panel.hidden) return;
    if (flying && merge >= 1) return hide();
    const arc = Math.sin(Math.PI * center);
    const x = center * 50;
    const turn = -19 * (1 - emerge) + 7 * arc + 24 * merge;
    const scale = (0.92 + 0.08 * emerge + 0.035 * arc) * (1 - merge * 0.91);
    ring.style.transform =
      "translate3d(calc(" +
      x +
      "vw - " +
      (1 - emerge) * 56 +
      "%)," +
      -5 * arc +
      "%,0) perspective(900px) rotateY(" +
      (-26 * (1 - emerge) + 14 * arc) +
      "deg) rotate(" +
      turn +
      "deg) scale(" +
      scale +
      ")";
    ring.style.opacity = String(Math.min(1, emerge * 6) * (1 - merge * merge));
    ring.style.setProperty("--absorb", String(merge));
    strip.style.opacity = String(list);
    strip.style.transform = "translate(" + (list - 1) * 14 + "%,-50%)";
    dismiss.style.opacity = String(list);
    panel.style.setProperty("--shade", String(0.38 * list));
  }
  function open() {
    if (!panel.hidden || tab.disabled) return;
    onOpen?.();
    staged = cinematic && !reduced.matches;

    origin = clamp(initial(), 0, limit);
    panel.hidden = false;
    if (staged) present({ emerge: 0, center: 0, merge: 0, list: 0 });
    stage.classList.add("dialing");
    active = -1;
    paint(origin);
    target.focus({ preventScroll: true });
  }
  function close(commit = false) {
    if (panel.hidden || flying) return false;
    halt();
    press = null;
    if (commit && staged) {
      flying = true;
      panel.inert = true;
      panel.classList.add("transit");
      paint(index());
    } else hide();
    rig.classList.remove("dragging");
    rig.style.transform = "";
    finish(commit ? index() : null);
    return true;
  }
  function change(n) {
    halt();
    paint(n);
  }
  function key(e) {
    if (panel.hidden || flying) return false;
    switch (e.key) {
      case "ArrowDown":
      case "ArrowRight":
        change(index() + 1);
        break;
      case "ArrowUp":
      case "ArrowLeft":
        change(index() - 1);
        break;
      case "PageDown":
        change(index() + 10);
        break;
      case "PageUp":
        change(index() - 10);
        break;
      case "Home":
        change(0);
        break;
      case "End":
        change(limit);
        break;
      case "Enter":
        close(true);
        break;
      default:
        return false;
    }
    return true;
  }
  function start(e) {
    e.stopPropagation();
    if (press || e.button !== 0 || !e.isPrimary) return;
    const pull = e.currentTarget === tab;
    if (pull && tab.disabled) return;
    const stop = !!raf;
    halt();
    const x = e.clientX,
      y = e.clientY;
    e.currentTarget.setPointerCapture(e.pointerId);
    if (pull) open();
    if (panel.hidden) return;
    const rect = ring.getBoundingClientRect(),
      cx = rect.x + rect.width / 2,
      cy = rect.y + rect.height / 2;
    press = {
      id: e.pointerId,
      x,
      y,
      cx,
      cy,
      stop,
      pull,
      angle: Math.atan2(y - cy, x - cx),
      turn:
        !scope && ring.contains(e.target) && Math.hypot(x - cx, y - cy) > 22,
      at: position,
      t: e.timeStamp,
      hit: e.target,
      unit: rows[3].getBoundingClientRect().height || 44,
    };
    if (pull && !staged) rig.style.transform = "translate3d(-95%,0,0)";
    rig.classList.add("dragging");
  }
  function move(e) {
    const p = press;
    if (!p || p.id !== e.pointerId) return;
    const dx = e.clientX - p.x,
      dy = e.clientY - p.y;
    if (p.pull) {
      if (staged) return;
      rig.style.transform = `translate3d(${Math.min(0, -95 + dx * 0.77)}%,0,0)`;
      return;
    }
    if (!p.axis) {
      if (Math.hypot(dx, dy) < 7) return;
      p.axis = dx < -5 && -dx > Math.abs(dy) * 1.3 ? "exit" : "dial";
    }
    if (p.axis === "exit") {
      if (staged) {
        strip.style.translate = Math.max(-42, Math.min(0, dx * 0.33)) + "px";
        return;
      }
      rig.style.transform = `translate3d(${Math.min(0, dx)}px,0,0)`;
      return;
    }
    const before = position;
    if (p.turn) {
      const a = Math.atan2(e.clientY - p.cy, e.clientX - p.cx);
      const delta = a - p.angle;
      paint(
        position -
          (Math.atan2(Math.sin(delta), Math.cos(delta)) * 10) / Math.PI,
      );
      p.angle = a;
    } else paint(p.at - dy / p.unit);
    const dt = Math.max(5, e.timeStamp - p.t);
    speed = clamp(
      speed * 0.28 + (0.72 * (position - before)) / dt,
      -0.095,
      0.095,
    );
    p.t = e.timeStamp;
  }
  function release(e) {
    const p = press;
    if (!p || p.id !== e.pointerId) return;
    if (!p.axis && !p.pull) move(e);
    press = null;
    rig.classList.remove("dragging");
    rig.style.transform = "";
    if (p.pull) {
      tab.blur();
      return;
    }
    if (p.axis === "exit") {
      if (staged) strip.style.translate = "";
      if (e.clientX - p.x < -45) close(!scope);
      return;
    }
    if (!p.axis) {
      if (p.stop) return change(index());
      if (target.contains(p.hit)) return close(true);
      if (tape.contains(p.hit))
        return change(index() + Math.round((p.y - p.cy) / p.unit));
      return change(index());
    }
    if (e.timeStamp - p.t > 85 || reduced.matches) speed = 0;
    last = performance.now();
    raf = requestAnimationFrame(coast);
  }
  for (const el of [panel, tab]) {
    el.onpointerdown = start;
    el.onpointermove = move;
    el.onpointerup = release;
    el.oncontextmenu = (e) => {
      e.preventDefault();
      e.stopPropagation();
    };
    el.onlostpointercapture = el.onpointercancel = (e) => {
      if (press?.id !== e.pointerId) return;
      const pull = press.pull;
      press = null;
      rig.classList.remove("dragging");
      rig.style.transform = "";
      if (staged) strip.style.translate = "";
      if (pull) close();
      else change(index());
    };
  }
  dismiss.onpointerdown = (e) => e.stopPropagation();
  dismiss.onclick = () => close();
  tab.onclick = (e) => {
    if (!e.detail) open();
  };
  target.onclick = (e) => {
    if (!e.detail) close(true);
  };
  panel.onwheel = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (!press) change(index() + Math.sign(e.deltaY || e.deltaX));
  };
  return {
    close: () => close(),
    present,
    key,
    set busy(v) {
      tab.disabled = !!v;
      if (!v && flying) hide();
    },
    dispose() {
      halt();
      press = null;
      stage.classList.remove("dialing");
      panel.remove();
      tab.remove();
    },
  };
}
