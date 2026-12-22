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

export function parseCommand(value) {
  const cmd = value.trim();
  if (cmd === "?" || /^help$/i.test(cmd)) return { op: "help" };
  if (/^(ls|clear|next|prev)$/i.test(cmd)) return { op: cmd.toLowerCase() };
  const m = cmd.match(/^(find|open|info|show)(?:\s+(.+))?$/i);
  const op = m
    ? m[1].toLowerCase()
    : !cmd || /^#?\d+$/.test(cmd)
      ? "open"
      : "find";
  const term = m ? m[2] || "" : cmd;
  if (op !== "find" && /^#?\d+$/.test(term))
    return { op, index: Number(term.replace("#", "")) - 1 };
  return { op, term };
}

export function terminal({ stage, books, select, label, initial, mode }) {
  const root = document.createElement("section");
  root.className = "terminal";
  root.innerHTML = `<div class="ttyLog" aria-label="命令记录" tabindex="0">
    <div class="ttyHead">
    <svg viewBox="0 0 52 40" width="48" height="40" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round" aria-hidden="true"><path d="M26 36Q17 30 3 32V5Q18 3 26 9Q34 3 49 5V32Q34 30 26 36V9M10 13l5 5-5 5m6 0h5m10-8h12m-12 6h8"/></svg>
    <div><strong>觅览 <span>CLI</span></strong><small>~/books</small></div><code></code></div>
    <div class="ttyEntries"></div></div>
    <form autocomplete="off"><span>❯</span><input spellcheck="false" maxlength="256" aria-label="书架命令" placeholder="输入书名、编号或命令" enterkeyhint="go"><button type="submit" aria-label="执行">↵</button></form>
    <div class="ttyShortcuts"><button data-cmd="ls">ls <span>书目</span></button><button data-cmd="info">info <span>管理</span></button><button data-cmd="help">? <span>帮助</span></button><button data-cmd="clear">clear</button></div>`;
  stage.append(root);
  const $ = (s) => root.querySelector(s),
    log = $(".ttyLog"),
    entries = $(".ttyEntries"),
    field = $("input");
  const all = books.map((_, i) => i),
    index = new Map(books.map((b, i) => [b.id, i]));
  const num = (i) => String(i + 1).padStart(3, "0");
  $("code").textContent = books.length + " 本";
  const key = "atlas.terminal.v1";
  let state;
  try {
    state = JSON.parse(sessionStorage.getItem(key));
  } catch {}
  let i = index.get(state?.id) ?? initial,
    query = state?.query || "",
    list = query ? filterBooks(books, query) : all;
  let history = state?.history || [],
    pos = history.length,
    transcript = [],
    timer,
    press,
    blocked = false,
    busy = false;
  function remember() {
    try {
      sessionStorage.setItem(
        key,
        JSON.stringify({
          history: history.slice(-60),
          transcript: transcript.slice(-12),
          id: books[i]?.id,
          query,
        }),
      );
      if (books[i]) sessionStorage.setItem("last-" + mode, books[i].id);
    } catch {}
  }
  function element(parent, tag, name, text) {
    const n = document.createElement(tag);
    n.className = name;
    if (text !== undefined) n.textContent = text;
    parent.append(n);
    return n;
  }
  function cursor(j) {
    i = j;
    label(books[i] ? "open " + num(i) : "ls");
    for (const node of root.querySelectorAll(".ttyRow.active"))
      node.classList.remove("active");
    entries
      .querySelector(".ttyBlock:last-child [data-book='" + i + "']")
      ?.classList.add("active");
  }
  function row(parent, j, detail = false) {
    const b = books[j];
    const item = element(parent, "div", "ttyRow" + (detail ? " detail" : ""));
    item.dataset.book = j;
    const read = element(item, "button", "ttyBook");
    element(read, "code", "", num(j));
    if (b.cover) {
      const img = element(read, "img", "");
      img.loading = "lazy";
      img.decoding = "async";
      img.alt = "";
      img.draggable = false;
      img.src = b.cover;
    }
    const desc = element(read, "span", "");
    element(desc, "strong", "", b.title);
    element(
      desc,
      "small",
      "",
      (b.author || "佚名") +
        "  ·  " +
        (b.kind || "TXT").toUpperCase() +
        (detail ? "  ·  " + b.count + " 章" : ""),
    );
    const percent = Math.min(
      100,
      Math.floor((((b.ci || 0) + (b.ratio || 0)) * 100) / Math.max(1, b.count)),
    );
    element(read, "em", "", percent ? percent + "%" : "未读");
    const menu = element(item, "button", "ttyMenu", "···");
    menu.setAttribute("aria-label", "管理《" + b.title + "》与封面");
  }
  // Each result owns its continuation. Scrolling an old query never changes the
  // current command's selection. Only render a batch when the tail is visible.
  const observer = new IntersectionObserver(
    (events) => {
      for (const e of events) {
        if (e.isIntersecting && entries.lastElementChild?.contains(e.target))
          e.target.more();
      }
    },
    { root: log, rootMargin: "100px" },
  );
  function rows(parent, ids) {
    if (!ids.length) {
      element(
        parent,
        "div",
        "ttyEmpty",
        books.length ? "没有匹配的书籍" : "书架为空",
      );
      return;
    }
    const more = element(parent, "button", "ttyMore");
    let n = 0;
    function batch() {
      observer.unobserve(more);
      const stop = Math.min(ids.length, n + 24);
      const frag = document.createDocumentFragment();
      while (n < stop) row(frag, ids[n++]);
      parent.insertBefore(frag, more);
      if (n === ids.length) more.remove();
      else {
        more.textContent = "↓  " + n + " / " + ids.length;
        if (entries.lastElementChild.contains(more)) observer.observe(more);
      }
    }
    more.more = more.onclick = batch;
    batch();
  }
  function prompt(command) {
    // Freeze older sentinels before appending. A newly visible old sentinel
    // must never push a newer result below the keyboard.
    observer.disconnect();
    const block = element(entries, "section", "ttyBlock");
    const line = element(block, "div", "ttyEcho");
    element(line, "b", "", "❯");
    element(line, "code", "", command);
    return block;
  }
  function show(block, entry, ids) {
    const j = index.get(entry.id);
    const out = element(block, "div", "ttyOut");
    switch (entry.type) {
      case "help":
        for (const [cmd, message] of [
          ["ls", "全部书目"],
          ["find 词", "书名、作者或格式"],
          ["open 3", "阅读第 3 本"],
          ["info 3", "管理书籍与封面"],
          ["next / prev", "切换选中项"],
          ["clear", "清屏"],
        ]) {
          const line = element(out, "div", "ttyHint");
          element(line, "code", "", cmd);
          element(line, "span", "", message);
        }
        break;
      case "list":
        rows(out, ids ?? (entry.query ? filterBooks(books, entry.query) : all));
        break;
      case "clear":
        element(out, "div", "ttyEmpty", "已清屏");
        break;
      default:
        if (j !== undefined) row(out, j, true);
        else element(out, "div", "ttyEmpty", "未找到该书");
    }
  }
  function reveal(block) {
    if (block === entries.firstElementChild) {
      log.scrollTop = 0;
      return;
    }
    function align() {
      if (!block.isConnected || block !== entries.lastElementChild) return;
      const top =
        block.getBoundingClientRect().top -
        log.getBoundingClientRect().top +
        log.scrollTop;
      log.scrollTop = top - 8;
    }
    align();
    // Chromium only resolves intrinsic row sizes after the first layout pass.
    requestAnimationFrame(align);
  }
  function run(command, automatic = true) {
    if (busy) return;
    const cmd = command.trim() || (books[i] ? "open " + num(i) : "ls");
    const { op, term, index: target } = parseCommand(cmd);
    busy = true;
    if (history[history.length - 1] !== cmd) history.push(cmd);
    pos = history.length;
    if (op === "clear") {
      observer.disconnect();
      entries.replaceChildren();
      transcript = [];
    }
    const block = prompt(cmd);
    const echo = block.querySelector("code");
    const pending = element(block, "div", "ttyWait", "处理中");
    pending.setAttribute("role", "status");
    if (automatic && !matchMedia("(prefers-reduced-motion: reduce)").matches)
      echo.animate(
        [{ clipPath: "inset(0 100% 0 0)" }, { clipPath: "inset(0 0% 0 0)" }],
        { duration: 120, easing: "steps(" + Math.min(24, cmd.length) + ")" },
      );
    reveal(block);
    timer = setTimeout(
      () => {
        pending.remove();
        let type = op,
          j,
          ids;
        if (op === "ls" || op === "find") {
          query = term || "";
          list = ids = query ? filterBooks(books, query) : all;
          j = op === "ls" && list.includes(i) ? i : list[0];
          type = "list";
        } else if (op === "next" || op === "prev") {
          if (list.length)
            j =
              list[
                (list.indexOf(i) + (op === "next" ? 1 : -1) + list.length) %
                  list.length
              ];
        } else if (["info", "open", "show"].includes(op)) {
          if (term) {
            ids = filterBooks(books, term);
            j = ids[0];
            if (ids.length !== 1) {
              type = "list";
              query = term;
              list = ids;
            }
          } else j = target ?? i;
          if (books[j] && !list.includes(j)) {
            query = "";
            list = all;
          }
        }
        const entry = { cmd, type, query, id: books[j]?.id };
        if (type === "list" || entry.id) i = j;
        show(block, entry, ids);
        cursor(i);
        transcript.push(entry);
        remember();
        reveal(block);
        if ((type === "open" || type === "info") && entry.id) {
          field.blur();
          timer = setTimeout(() => {
            busy = false;
            select(j, type === "info");
          }, 140);
        } else busy = false;
      },
      automatic ? 265 : 185,
    );
  }
  const choose = (j, menu) => run((menu ? "info " : "open ") + num(j));
  const step = (d) => run(d > 0 ? "next" : "prev");
  function back() {
    if (document.activeElement === field) {
      field.blur();
      return true;
    }
    if (query) {
      run("ls");
      return true;
    }
    return false;
  }
  $("form").onsubmit = (e) => {
    e.preventDefault();
    if (busy) return;
    run(field.value, false);
    field.value = "";
  };
  field.onkeydown = (e) => {
    if (e.isComposing) return;
    if (e.key === "Escape") {
      field.value = "";
      field.blur();
      return;
    }
    if (e.key === "ArrowUp" || e.key === "ArrowDown") {
      e.preventDefault();
      pos = Math.max(
        0,
        Math.min(history.length, pos + (e.key === "ArrowUp" ? -1 : 1)),
      );
      field.value = history[pos] || "";
    }
  };
  root.onclick = (e) => {
    const action = e.target.closest("[data-cmd]");
    if (action) {
      run(action.dataset.cmd);
      return;
    }
    const item = e.target.closest("[data-book]");
    if (item && (!blocked || !e.detail))
      choose(Number(item.dataset.book), !!e.target.closest(".ttyMenu"));
  };
  log.onpointerdown = (e) => {
    clearTimeout(press?.timer);
    blocked = false;
    const item = e.target.closest("[data-book]");
    if (!item || e.button !== 0) return;
    press = {
      x: e.clientX,
      y: e.clientY,
      timer: setTimeout(() => {
        blocked = true;
        choose(Number(item.dataset.book), true);
      }, 490),
    };
  };
  log.onpointermove = (e) => {
    if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 9) {
      clearTimeout(press.timer);
      blocked = true;
    }
  };
  log.onpointerup = log.onpointercancel = () => {
    clearTimeout(press?.timer);
    press = null;
  };
  root.oncontextmenu = (e) => {
    if (e.target === field) {
      e.stopPropagation();
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    const item = e.target.closest("[data-book]");
    if (item && e.pointerType !== "touch" && !blocked)
      choose(Number(item.dataset.book), true);
  };
  function resize() {
    const v = window.visualViewport;
    root.style.setProperty(
      "--ime",
      Math.max(0, v ? window.innerHeight - v.height - v.offsetTop : 0) + "px",
    );
  }
  window.visualViewport?.addEventListener("resize", resize);
  cursor(i);
  if (state?.transcript?.length) {
    for (const entry of state.transcript) {
      if (entry.id && !index.has(entry.id) && entry.type !== "list") continue;
      show(prompt(entry.cmd), entry);
      transcript.push(entry);
    }
    if (entries.lastElementChild) {
      cursor(i);
      reveal(entries.lastElementChild);
    }
  }
  if (!transcript.length) run("ls");
  return {
    resize,
    step,
    draw() {},
    back,
    enter: () => run(""),
    focus(j) {
      if (busy) {
        clearTimeout(timer);
        busy = false;
        entries.querySelector(".ttyWait")?.parentElement.remove();
      }
      run("show " + num(j));
    },
    key(e) {
      if (e.key === "PageUp" || e.key === "PageDown") {
        log.scrollBy(
          0,
          log.clientHeight * 0.9 * (e.key === "PageDown" ? 1 : -1),
        );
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
      clearTimeout(timer);
      clearTimeout(press?.timer);
      observer.disconnect();
      window.visualViewport?.removeEventListener("resize", resize);
      root.remove();
    },
  };
}
