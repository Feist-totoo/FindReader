// A local bookshelf command palette. Commands map only to the reader's UI.
export function filterBooks(books, query) {
  const terms = query.toLowerCase().trim().split(/\s+/);
  const indexes = [];
  books.forEach((b, i) => {
    const text = [b.title, b.author, b.kind].join(" ").toLowerCase();
    if (terms.every((term) => text.includes(term))) indexes.push(i);
  });
  return indexes;
}

export function terminal({ stage, books, select, label, initial, mode }) {
  const root = document.createElement("section");
  root.className = "terminal";
  root.innerHTML = `<div class="ttyTitle"><svg aria-hidden="true" width="64" height="43" viewBox="0 0 64 43" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round"><path d="M32 38C24 33 14 33 3 34V5Q24 4 32 10Q40 4 61 5V34Q44 32 32 38V10"/><path d="M11 13l6 6-6 6M20 25h6m18 0h10M42 15h12"/></svg><div><strong>觅览 <span>/ CLI</span></strong><small>LOCAL LIBRARY</small></div><code></code></div>
 <div class="ttyPath"><span>reader</span>@<span>milan</span>  <b>~/books</b> $ <output>ls</output><button type="button" aria-label="查看命令">[?]</button></div>
 <div class="ttyHelp" hidden><b>ls</b>全部书籍<b>find 词</b>书名、作者、格式<b>open 编号</b>阅读<b>info 编号</b>管理<b>next / prev</b>选择下一本或上一本</div>
 <div class="ttyHead"><span>#</span><span>书名</span><span>格式</span><span>进度</span></div>
 <div class="ttyRows" aria-label="书目"></div>
 <div class="ttyStatus" role="status"></div>
 <form autocomplete="off"><span>❯</span><input spellcheck="false" aria-label="书架命令" placeholder="书名、编号或 help" enterkeyhint="go"><button type="submit" aria-label="执行">↵</button></form>`;
  stage.append(root);
  const $ = (s) => root.querySelector(s),
    rows = $(".ttyRows"),
    field = $("input"),
    help = $(".ttyHelp"),
    status = $(".ttyStatus");
  const all = books.map((_, i) => i),
    num = (i) => String(i + 1).padStart(3, "0");
  let list = all,
    cursor = initial,
    query = "",
    perPage = 1,
    press,
    blockClick = false;
  function render(flash = false) {
    const start = Math.floor(cursor / perPage) * perPage;
    rows.replaceChildren();
    $("code").textContent = list.length + " / " + books.length;
    $("output").textContent = query ? "find " + query : "ls";
    for (const i of list.slice(start, start + perPage)) {
      const b = books[i],
        el = document.createElement("button");
      el.type = "button";
      el.dataset.book = i;
      el.innerHTML = "<small></small><span></span><em></em><samp></samp>";
      el.children[0].textContent = num(i);
      el.children[1].textContent = b.title;
      el.children[2].textContent = (b.kind || "TXT").toUpperCase();
      const progress = Math.max(
        0,
        Math.min(1, ((b.ci || 0) + (b.ratio || 0)) / Math.max(1, b.count || 1)),
      );
      el.children[3].textContent = progress
        ? Math.max(0.1, Math.round(progress * 1000) / 10) + "%"
        : "—";
      el.title = b.title + "  " + (b.author || "");
      el.setAttribute("aria-current", String(i === list[cursor]));
      el.onclick = () => {
        if (!blockClick) open(i);
      };
      rows.append(el);
    }
    const i = list[cursor],
      b = books[i];
    status.textContent = b
      ? num(i) +
        "  " +
        b.title +
        "  ·  " +
        (b.author || "佚名") +
        "  ·  " +
        (b.count || 0) +
        " 章"
      : books.length
        ? "没有匹配项，输入 ls 返回"
        : "书架为空";
    label(b ? "open " + num(i) : "ls");
    if (b) sessionStorage.setItem("last-" + mode, b.id);
    if (flash) {
      rows.animate([{ clipPath: "inset(0 0 98%)" }, { clipPath: "inset(0)" }], {
        duration: 290,
        easing: "steps(12,end)",
      });
      rows
        .querySelector("[aria-current=true]")
        ?.animate([{ filter: "brightness(2.5)" }, { filter: "none" }], {
          duration: 610,
        });
    }
  }
  function resize() {
    const vv = window.visualViewport;
    root.style.bottom =
      vv && vv.height < innerHeight - 80
        ? Math.ceil(innerHeight - vv.height + 10) + "px"
        : "";
    perPage = Math.max(1, Math.floor(rows.clientHeight / 45));
    render();
  }
  function focus(i) {
    field.value = "";
    field.blur();
    help.hidden = true;
    query = "";
    list = all;
    cursor = i;
    resize();
    render(true);
  }
  function step(d) {
    if (!list.length) return;
    cursor = (cursor + (d % list.length) + list.length) % list.length;
    render();
  }
  function open(i = list[cursor], menu = false) {
    if (books[i]) {
      cursor = list.indexOf(i);
      render();
      field.blur();
      select(i, menu);
    } else focus(0);
  }
  function back() {
    if (document.activeElement === field) {
      field.blur();
      return true;
    }
    if (!help.hidden) {
      help.hidden = true;
      resize();
      return true;
    }
    if (query) {
      focus(list[cursor] ?? initial);
      return true;
    }
    return false;
  }
  function execute(value) {
    const cmd = value.trim();
    field.value = "";
    if (cmd === "help" || cmd === "?") {
      help.hidden = !help.hidden;
      resize();
      return;
    }
    if (!help.hidden) {
      help.hidden = true;
      resize();
    }
    if (/^(ls|clear)$/i.test(cmd)) {
      focus(0);
      return;
    }
    if (/^(next|prev)$/i.test(cmd)) {
      step(cmd.toLowerCase() === "next" ? 1 : -1);
      return;
    }
    if (!cmd || cmd === "open") {
      open();
      return;
    }
    const no = cmd.match(/^(?:(open|info)\s+)?#?(\d+)$/i);
    if (no && books[Number(no[2]) - 1]) {
      const i = Number(no[2]) - 1;
      focus(i);
      open(i, no[1]?.toLowerCase() === "info");
      return;
    }
    query = cmd.replace(/^(find|open)\s+/i, "");
    list = filterBooks(books, query);
    cursor = 0;
    render(true);
    if (list.length === 1 && /^open\s+/i.test(cmd)) open();
  }
  $("form").onsubmit = (e) => {
    e.preventDefault();
    execute(field.value);
  };
  $(".ttyPath button").onclick = () => execute("help");
  field.onkeydown = (e) => {
    if (e.isComposing) return;
    if (e.key === "Escape") {
      e.preventDefault();
      field.value = "";
      field.blur();
      back();
    }
    if (["ArrowDown", "ArrowUp"].includes(e.key)) {
      e.preventDefault();
      step(e.key === "ArrowDown" ? 1 : -1);
    }
  };
  rows.onpointerdown = (e) => {
    clearTimeout(press?.timer);
    blockClick = false;
    const row = e.target.closest("button");
    press = { x: e.clientX, y: e.clientY };
    if (row && e.button === 0)
      press.timer = setTimeout(() => {
        blockClick = true;
        open(Number(row.dataset.book), true);
      }, 490);
  };
  rows.onpointermove = (e) => {
    if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 8) {
      clearTimeout(press.timer);
      blockClick = true;
    }
  };
  rows.onpointerup = (e) => {
    if (!press) return;
    clearTimeout(press.timer);
    const dy = e.clientY - press.y;
    if (Math.abs(dy) > 36) {
      blockClick = true;
      step(-Math.sign(dy) * perPage);
    }
    press = null;
  };
  rows.onpointercancel = () => {
    clearTimeout(press?.timer);
    press = null;
  };
  root.oncontextmenu = (e) => {
    e.preventDefault();
    e.stopPropagation();
    const item = e.target.closest("[data-book]");
    if (item && e.pointerType !== "touch" && !blockClick)
      open(Number(item.dataset.book), true);
  };
  window.visualViewport?.addEventListener("resize", resize);
  return {
    resize,
    step,
    focus,
    draw() {},
    back,
    enter: () => open(),
    key(e) {
      if (e.key === "PageUp" || e.key === "PageDown") {
        step(e.key === "PageDown" ? perPage : -perPage);
        return true;
      }
      if (
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        e.key.length === 1 &&
        !e.target.closest("button:focus-visible")
      ) {
        field.focus();
        if (e.key !== "/") field.value += e.key;
        return true;
      }
      return false;
    },
    dispose() {
      clearTimeout(press?.timer);
      window.visualViewport?.removeEventListener("resize", resize);
      root.remove();
    },
  };
}
