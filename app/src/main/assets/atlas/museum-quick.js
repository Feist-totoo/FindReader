// The plaza is a sibling of the WebGL stage. Its scroll gestures never cross
// the stage's pointer-capture boundary or turn an exhibit behind the list.
export function museumQuick({ stage, books, scene }) {
  const caption = document.getElementById("caption");
  const panel = document.createElement("dialog");
  panel.className = "museum-plaza";
  panel.id = "museum-plaza";
  panel.setAttribute("aria-labelledby", "museum-heading");
  panel.innerHTML = `
    <div class="museum-heading">
      <svg viewBox="0 0 24 24" width="23" height="23" fill="none"
        stroke="currentColor" stroke-linejoin="round" stroke-width="1.45" aria-hidden="true">
        <path d="M2 8 12 2.5 22 8H2ZM5 10v8m4.7-8v8m4.6-8v8m4.7-8v8M3 18.5h18M1 21.5h22"/>
      </svg>
      <h2 id="museum-heading">展览列表</h2>
      <small></small>
      <button type="button" aria-label="关闭展览列表">×</button>
    </div>
    <div class="museum-list"><div></div></div>`;
  const list = panel.querySelector(".museum-list");
  const track = list.firstElementChild;
  const total = books.length;
  panel.querySelector("small").textContent = total + " 册";
  caption.disabled = !total;
  caption.setAttribute("aria-haspopup", "dialog");
  caption.setAttribute("aria-controls", panel.id);
  stage.parentElement.append(panel);

  // Keep only the visible rows and a buffer on each side. Preserve the actual
  // focused node when scrolling so keyboard and touch can be used together.
  const height = 72;
  track.style.height = total * height + "px";
  const rows = new Map();
  let current, cursor;
  function row(i) {
    const book = books[i],
      selected = i === current;
    const button = document.createElement("button");
    button.type = "button";
    button.tabIndex = i === cursor ? 0 : -1;
    button.dataset.index = i;
    button.style.top = i * height + "px";
    button.style.height = height + "px";
    button.setAttribute("aria-current", String(selected));
    button.innerHTML =
      "<span></span><div><strong></strong><small></small></div><em></em>";
    button.firstElementChild.textContent = String(i + 1).padStart(3, "0");
    button.querySelector("strong").textContent = book.title || "未命名";
    button.querySelector("small").textContent =
      book.author || book.kind || "佚名";
    button.lastElementChild.textContent = selected ? "当前" : "›";
    button.title = book.title || "未命名";
    track.append(button);
    rows.set(i, button);
  }
  function paint() {
    if (!panel.open) return;
    const first = Math.max(0, Math.floor(list.scrollTop / height) - 6);
    const end = Math.min(
      total,
      Math.ceil((list.scrollTop + list.clientHeight) / height) + 6,
    );
    for (const [i, button] of rows) {
      if ((i < first || i >= end) && button !== document.activeElement) {
        button.remove();
        rows.delete(i);
      }
    }
    for (let i = first; i < end; i++) if (!rows.has(i)) row(i);
  }
  function locate(i, center = false) {
    const top = i * height;
    if (center) {
      const above = Math.floor((list.clientHeight / height - 1) / 2);
      list.scrollTop = top - Math.max(0, above) * height;
    } else if (top < list.scrollTop) list.scrollTop = top;
    else if (top + height > list.scrollTop + list.clientHeight)
      list.scrollTop = top + height - list.clientHeight;
    if (rows.has(cursor)) rows.get(cursor).tabIndex = -1;
    cursor = i;
    paint();
    const button = rows.get(i);
    button.tabIndex = 0;
    button.focus({ preventScroll: true });
  }
  function close() {
    if (!panel.open) return false;
    panel.close();
    return true;
  }
  panel.querySelector("button").onclick = close;
  panel.onclick = (e) => {
    if (e.target === panel) close();
  };
  track.onclick = (e) => {
    const button = e.target.closest("button");
    if (button && close()) scene.focus(Number(button.dataset.index));
  };
  panel.onkeydown = (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const i = Number(e.target.dataset.index ?? cursor);
    const page = Math.max(1, Math.floor(list.clientHeight / height));
    const destination = {
      ArrowUp: i - 1,
      ArrowDown: i + 1,
      PageUp: i - page,
      PageDown: i + page,
      Home: 0,
      End: total - 1,
    }[e.key];
    if (typeof destination === "number") {
      e.preventDefault();
      locate(Math.max(0, Math.min(total - 1, destination)));
    }
  };
  list.onscroll = paint;
  const resize = new ResizeObserver(() => {
    if (!panel.open) return;
    // Keep a visible keyboard target after rotating into a shorter viewport.
    if (rows.get(cursor) === document.activeElement) locate(cursor);
    else paint();
  });
  panel.onclose = () => {
    if (panel.open) return;
    resize.disconnect();
    rows.clear();
    track.replaceChildren();
  };
  return {
    open(index) {
      if (!total || panel.open) return;
      current = index;
      rows.clear();
      track.replaceChildren();
      panel.showModal();
      locate(index, true);
      resize.observe(list);
    },
    close,
    dispose() {
      resize.disconnect();
      close();
      panel.remove();
      caption.disabled = false;
      caption.removeAttribute("aria-haspopup");
      caption.removeAttribute("aria-controls");
    },
  };
}
