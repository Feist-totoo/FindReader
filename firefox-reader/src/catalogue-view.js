"use strict";
// Fixed-height window: even a 10,000-chapter catalogue keeps fewer than 80 buttons.
globalThis.ReaderCatalogueView = class {
  constructor(container, select) {
    this.container = container;
    this.select = select;
    this.rows = [];
    container.addEventListener("scroll", () => this.render());
    container.addEventListener("keydown", (event) => {
      const index = Number(event.target.dataset.row);
      const step =
        event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
      if (!step || !Number.isInteger(index)) return;
      const next = Math.max(0, Math.min(this.rows.length - 1, index + step));
      event.preventDefault();
      this.locateIndex(next);
      container
        .querySelector(`[data-row="${next}"]`)
        ?.focus({ preventScroll: true });
    });
  }
  set(rows, current, cached, centre = false) {
    this.rows = rows;
    this.current = current;
    this.cached = cached;
    this.window = null;
    // Restore the full scroll extent before locating: the previous filter may
    // have shown only one row, which would clamp scrollTop to zero.
    this.container.scrollTop = 0;
    this.render();
    if (centre) this.locate(current);
  }
  locateIndex(index) {
    this.container.scrollTop = Math.max(
      0,
      index * 56 - (this.container.clientHeight || 420) / 2 + 28,
    );
    this.render();
  }
  locate(url) {
    this.locateIndex(
      Math.max(
        0,
        this.rows.findIndex((c) => c.url === url),
      ),
    );
  }
  render() {
    const el = this.container,
      start = Math.max(0, Math.floor(el.scrollTop / 56) - 6),
      end = Math.min(
        this.rows.length,
        start + Math.min(80, Math.ceil((el.clientHeight || 420) / 56) + 12),
      );
    if (this.window?.start === start && this.window.end === end) return;
    this.window = { start, end };
    const focused = el.contains(document.activeElement)
      ? document.activeElement.dataset.row
      : null;
    const top = document.createElement("div"),
      bottom = document.createElement("div");
    top.style.height = start * 56 + "px";
    bottom.style.height = Math.max(0, this.rows.length - end) * 56 + "px";
    const fragment = document.createDocumentFragment();
    fragment.append(top);
    for (let i = start; i < end; i++) {
      const row = this.rows[i],
        button = document.createElement("button"),
        title = document.createElement("span"),
        status = document.createElement("small");
      title.textContent = row.title;
      status.textContent = this.cached?.has(row.url) ? "已缓存" : "";
      button.dataset.url = row.url;
      button.dataset.row = i;
      button.setAttribute("aria-current", String(row.url === this.current));
      button.title = row.ordinal + ". " + row.title;
      button.onclick = () => this.select(row);
      button.append(title, status);
      fragment.append(button);
    }
    fragment.append(bottom);
    if (!this.rows.length) {
      const empty = document.createElement("p");
      empty.textContent = "没有匹配章节";
      fragment.append(empty);
    }
    el.replaceChildren(fragment);
    if (focused != null)
      el.querySelector(`[data-row="${Number(focused)}"]`)?.focus({
        preventScroll: true,
      });
  }
};
