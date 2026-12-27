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
  if (/^(ls|clear|next|prev|reboot)$/i.test(cmd))
    return { op: cmd.toLowerCase() };
  const page = cmd.match(/^ls\s+(\d+)$/i);
  if (page) return { op: "ls", term: "", page: Number(page[1]) };
  const paged = cmd.match(/^(ls|find\s+(.+?))\s+--page\s+(\d+)$/i);
  if (paged)
    return {
      op: paged[2] ? "find" : "ls",
      term: paged[2]?.trim() || "",
      page: Number(paged[3]),
    };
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

const per = 7;
export function pageOf(indexes, page) {
  const pages = Math.ceil(indexes.length / per);
  if (!Number.isInteger(page) || page < 1 || page > Math.max(1, pages))
    return null;
  return { pages, rows: indexes.slice((page - 1) * per, page * per) };
}
export function pageCommand(page, term = "") {
  return (term ? "find " + term : "ls") + " --page " + page;
}
export function progressOf(book) {
  const ratio =
    ((Number(book.ci) || 0) + (Number(book.ratio) || 0)) /
    Math.max(1, Number(book.count) || 1);
  return Math.max(0, Math.min(100, Math.floor(ratio * 100)));
}

// Keep the character grid, scrolling and input styles isolated from the host UI.
export function terminal({ stage, books, select, resume }) {
  const host = document.createElement("section");
  host.className = "terminal";
  const root = host.attachShadow({ mode: "open" });
  root.innerHTML = `<link rel="stylesheet" href="terminal.css">
<link rel="stylesheet" href="terminal-quick.css">
<div id="viewport" role="region" aria-label="书架终端记录" tabindex="-1">
<main>
  <pre id="banner" role="img" aria-label="FIND READER · 日出与书页" hidden></pre>
  <div class="identity" hidden><b>觅览</b><span class="path">~/books</span><span class="ready">本地书库</span><span>v1.5.6</span></div>
  <div id="tape" role="log" aria-live="polite" aria-relevant="additions"></div>
  <section id="composer" hidden>
    <form class="inputline" autocomplete="off">
      <span class="prompt">❯</span>
      <label class="field"><input aria-label="书架命令" placeholder=" " maxlength="160" enterkeyhint="go" spellcheck="false" autocorrect="off" autocapitalize="off"><span class="idle">输入命令或书名</span></label>
      <button class="submit" type="submit" aria-label="执行命令">↵</button>
      <span id="range" hidden></span>
    </form>
    <nav class="shortcuts" aria-label="快捷命令">
      <button data-cmd="ls" title="跳到书目页码">ls</button>
      <button data-cmd="find" title="搜索书名或作者">find</button>
      <button data-cmd="open" title="按书号阅读">open</button>
      <button data-cmd="help">帮助</button>
    </nav>
    <nav id="digits" aria-label="数字键盘" hidden>
      ${Array.from("1234567890", (n) => `<button data-key="${n}">${n}</button>`).join("")}
      <button data-key="Backspace" aria-label="退格" title="退格，空白时返回">
        <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round"><path d="M9 4h12a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H9L2 12zM12 9l6 6m0-6-6 6"/></svg>
      </button>
      <button data-key="Enter">确认</button>
    </nav>
  </section>
</main>
</div>
<button id="return" hidden>↓ 回到最新命令</button>
`;
  stage.append(host);
  const $ = (s) => root.querySelector(s);
  const log = $("#viewport"),
    tape = $("#tape"),
    banner = $("#banner"),
    identity = $(".identity"),
    composer = $("#composer"),
    field = $("input"),
    shortcuts = $(".shortcuts"),
    digits = $("#digits"),
    range = $("#range"),
    confirmKey = $('#digits [data-key="Enter"]'),
    jump = $("#return");
  const slow = !matchMedia("(prefers-reduced-motion: reduce)").matches;

  const pc = !window.NativeShelf;
  const events = new AbortController();
  const opts = { signal: events.signal };
  for (const link of root.querySelectorAll("link"))
    link.addEventListener("load", resize, opts);
  let timer,
    hold,
    disposed = false,
    started = false;
  const wait = (ms) =>
    new Promise((resolve) => {
      timer = setTimeout(resolve, slow ? ms : Math.min(30, ms));
    });
  const pad = (n) => String(n).padStart(2, "0");
  function el(parent, tag, cls, text = "") {
    const node = document.createElement(tag);
    node.className = cls;
    node.textContent = text;
    parent.append(node);
    return node;
  }
  function action(parent, txt, cmd, cls = "") {
    const b = el(parent, "button", cls, txt);
    b.type = "button";
    b.dataset.cmd = cmd;
    return b;
  }

  const all = books.map((_, i) => i);
  const lookup = new Map(books.map((b, i) => [b.id, i]));
  const selectBy = (term) => (term ? filterBooks(books, term) : all);
  let busy = true,
    scope = all,
    term = "",
    current = 1,
    history = [],
    hist = 0,
    active = null;
  const listCmd = (p) => pageCommand(p, term);
  const resumeKey = "atlas.cli.return";
  let records = [],
    latestList;
  // Only completed output is restorable. Replaying records must never invoke a native action.
  function snapshot() {
    if (!records.length) return null;
    return {
      records: records.slice(-12),
      page: current,
      query: term,
      history: history.slice(-60),
    };
  }
  const lastPage = () => Math.max(1, Math.ceil(scope.length / per));
  const endGap = () => log.scrollHeight - log.clientHeight - log.scrollTop;
  let follow = true,
    raf = 0;
  function tail() {
    if (disposed || !follow || raf) return;
    const frame = () => {
      raf = 0;
      if (!follow) return;
      const delta = endGap();
      if (!slow || delta <= 1) log.scrollTop = log.scrollHeight;
      else {
        log.scrollTop += Math.max(1, delta * 0.29);
        raf = requestAnimationFrame(frame);
      }
    };
    raf = requestAnimationFrame(frame);
  }
  function stopFollow() {
    follow = false;
    cancelAnimationFrame(raf);
    raf = 0;
    markEnd();
  }
  function markEnd() {
    jump.hidden = busy || follow || endGap() < 100;
  }
  log.addEventListener("scroll", markEnd, { passive: true });
  jump.onclick = () => {
    follow = true;
    tail();
  };
  // Draw the masthead with selectable text. One addressable cell per character.
  const letters = {
    F: ["1111", "1000", "1110", "1000", "1000"],
    I: ["111", "010", "010", "010", "111"],
    N: ["10001", "11001", "10101", "10011", "10001"],
    D: ["1110", "1001", "1001", "1001", "1110"],
    R: ["1110", "1001", "1110", "1010", "1001"],
    E: ["1111", "1000", "1110", "1000", "1111"],
    A: ["0110", "1001", "1111", "1001", "1001"],
  };
  const W = 108,
    H = 15;
  const art = Array.from({ length: H }, () =>
    Array.from({ length: W }, () => [" ", ""]),
  );
  function ink(x, y, text, color) {
    for (const char of text) {
      if (art[y] && x >= 0 && x < W && char !== " ") art[y][x] = [char, color];
      x++;
    }
  }
  function word(label, y, color) {
    let x = 0;
    for (const ch of label) {
      const glyph = letters[ch];
      glyph.forEach((bits, r) =>
        ink(
          x,
          y + r,
          [...bits].map((t) => (t === "1" ? "██" : "  ")).join(""),
          color,
        ),
      );
      x += glyph[0].length * 2 + 2;
    }
  }
  word("FIND", 2, "#f3e9d7");
  word("READER", 8, "#ffa377");
  const peach = "#ffab78",
    gold = "#ffcc91",
    paper = "#f4e7cf",
    shadow = "#ce785a";
  for (const [x, y, s] of [
    [46, 4, "+"],
    [54, 1, "."],
    [49, 6, "."],
    [61, 6, "'"],
    [68, 2, "*"],
    [77, 0, "."],
    [91, 1, "+"],
    [104, 3, "."],
    [97, 6, "*"],
    [62, 13, "."],
    [102, 13, "+"],
    [67, 14, "."],
  ])
    ink(x, y, s, gold);
  ink(81, 0, "|", gold);
  ink(72, 1, "\\       |       /", peach);
  ink(65, 3, "--", peach);
  ink(69, 3, "--", peach);
  ink(92, 3, "---", peach);
  ink(68, 5, "--", peach);
  ink(94, 5, "--", peach);
  ink(79, 2, "▄▄▄▄▄", gold);
  ink(75, 3, "▄███████████▄", gold);
  ink(73, 4, "▄███████████████▄", peach);
  ink(72, 5, "███████████████████", "#ff9967");
  ink(72, 6, "▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓", shadow);
  ink(72, 7, "░▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒░", "#995c48");
  for (let r = 0; r < 6; r++) {
    const col = r === 0 || r === 5 ? paper : r === 4 ? peach : "#ac9585";
    const left =
      r === 0 ? "▄▄████████▄▄" : r === 5 ? "▀▀▀▀▀▀▀▀▀▀▀▀" : "────────────";
    const right =
      r === 0 ? "▄▄████████▄▄" : r === 5 ? "▀▀▀▀▀▀▀▀▀▀▀▀" : "────────────";
    ink(63, 7 + r, left, col);
    ink(88, 7 + r, right, col);
    ink(75, 8 + r, r === 0 ? "▀██▄▄" : r === 5 ? "▀▀▀▀▄▄" : "───╲", col);
    ink(82, 8 + r, r === 0 ? "▄▄██▀" : r === 5 ? "▄▄▀▀▀▀" : " ╱───", col);
  }
  ink(61, 8, "▐", peach);
  ink(101, 8, "▌", peach);
  for (let y = 9; y <= 12; y++) {
    ink(61, y, "▐", peach);
    ink(101, y, "▌", peach);
    ink(80, y, "▌ ▐", paper);
  }
  ink(61, 13, "▀▀▀▀▀▀▀▀▀▀▀▀▀▀", shadow);
  ink(88, 13, "▀▀▀▀▀▀▀▀▀▀▀▀▀▀", shadow);
  ink(79, 14, "▀███▀", peach);
  // Android falls back to a CJK font for some block glyphs. Fit each run
  // to its own cells so its advance can never shift another letter.
  function sizeArt(latestOnly = false) {
    const w = banner.clientWidth;
    if (!w) return;
    const cell = w / W;
    const height = Math.min(
      cell * 2,
      Math.max(6.2, host.clientHeight * 0.0135),
    );
    banner.style.setProperty("--line-height", height + "px");
    const runs = (
      latestOnly ? banner.lastElementChild : banner
    ).querySelectorAll(".chars");
    const widths = Array.from(runs, (span) => span.offsetWidth);
    runs.forEach((span, i) => {
      const scale = (cell * span.textContent.length) / (widths[i] || 1);
      span.style.transform = "scale(" + scale + "," + height / 24 + ")";
    });
  }
  function drawLine(row) {
    const line = el(banner, "span", "line");
    for (let x = 0; x < row.length;) {
      const [ch, color] = row[x];
      let end = x + 1;
      while (end < row.length && row[end][0] === ch && row[end][1] === color)
        end++;
      if (color) {
        const span = el(line, "span", "chars", ch.repeat(end - x));
        span.style.color = color;
        span.style.left = (x * 100) / W + "%";
      }
      x = end;
    }
  }

  function resize() {
    const v = window.visualViewport;
    host.style.setProperty(
      "--ime",
      Math.max(0, v ? window.innerHeight - v.height - v.offsetTop : 0) + "px",
    );
    const h = host.clientHeight,
      short = innerHeight <= 745;
    const lineH = Math.min(
      ($("main").clientWidth / W) * 2,
      Math.max(6.2, h * 0.0135),
    );
    const row = Math.max(
      innerWidth <= 600 ? 38 : 32,
      Math.min(
        57,
        Math.floor(
          (h - H * lineH - (short ? 268 : innerWidth <= 600 ? 314 : 296)) / per,
        ),
      ),
    );
    host.style.setProperty("--row", row + "px");
    if (books.length >= 1000)
      host.style.setProperty("--num", String(books.length).length + 1 + "ch");
    sizeArt();
    if (root.activeElement === field) follow = true;
    if (follow) tail();
    markEnd();
  }
  function reset() {
    busy = true;
    follow = true;
    active = latestList = null;
    current = 1;
    scope = all;
    term = "";
    history = [];
    hist = 0;
    records = [];
    composer.hidden = identity.hidden = banner.hidden = jump.hidden = true;
    banner.replaceChildren();
    tape.replaceChildren();
    field.value = "";
    log.scrollTop = 0;
  }
  function completeBanner() {
    banner.hidden = identity.hidden = false;
    for (const row of art.slice(banner.childElementCount)) drawLine(row);
    sizeArt();
  }
  async function boot() {
    reset();
    await wait(330);
    banner.hidden = false;
    for (const row of art) {
      drawLine(row);
      sizeArt(true);
      await wait(44);
    }
    identity.hidden = false;
    await wait(320);
    await issue(listCmd(1));
  }

  function renderCommand(node, cmd) {
    node.replaceChildren();
    const tokens = cmd.split(/(\s+)/);
    for (const [i, t] of tokens.entries())
      el(
        node,
        "span",
        i === 0 ? "verb" : t.startsWith("--") ? "flag" : "arg",
        t,
      );
  }
  async function typeCommand(entry, cmd, auto) {
    const line = el(entry, "div", "command");
    el(line, "span", "prompt", "❯");
    const code = el(line, "span", "typing");
    if (auto && slow) {
      for (let n = 1; n <= cmd.length; n++) {
        renderCommand(code, cmd.slice(0, n));
        tail();
        await wait(Math.min(35, 350 / cmd.length));
      }
    } else renderCommand(code, cmd);
    code.classList.remove("typing");
  }
  async function loading(entry, msg) {
    const row = el(entry, "div", "wait"),
      star = el(row, "b", "", "✳");
    el(row, "span", "", msg);
    tail();
    const frames = "⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏";
    for (let t = 0; t < (slow ? 8 : 1); t++) {
      star.textContent = frames[t];
      await wait(68);
    }
    row.remove();
  }

  function thumbnail(parent, b) {
    if (!b.cover) return;
    const img = el(parent, "img", "");
    img.draggable = false;
    img.alt = "";
    img.loading = "lazy";
    img.onerror = () => img.remove();
    img.src = b.cover;
  }
  function bookRow(parent, i) {
    const b = books[i],
      percent = progressOf(b),
      num = pad(i + 1);
    const line = action(
      parent,
      "",
      "open " + num,
      "book" + (percent === 100 ? " done" : percent === 0 ? " fresh" : ""),
    );
    line.title = b.title + (b.author ? " · " + b.author : "");
    line.dataset.index = i;
    el(line, "span", "num", num);
    const title = el(line, "span", "title");
    thumbnail(title, b);
    el(title, "span", "name", b.title);
    el(line, "span", "who", b.author || "—");
    const progress = el(line, "span", "progress");
    const bar = el(progress, "span", "meter");
    bar.setAttribute("aria-hidden", "true");
    const n = Math.round(percent / 10);
    el(bar, "i", "", "▮".repeat(n));
    bar.append("▯".repeat(10 - n));
    el(progress, "span", "value", percent === 0 ? "未读" : percent + "%");
  }

  function resolve(cmd) {
    const { op, term: query = "", index, page = 1 } = parseCommand(cmd);
    if (["help", "reboot", "clear"].includes(op)) return { cmd, op };
    if (op === "next" || op === "prev")
      return {
        cmd,
        op: "list",
        query: term,
        page: current + (op === "next" ? 1 : -1),
      };
    if (op === "ls" || op === "find") return { cmd, op: "list", query, page };
    let i = index;
    if (i === undefined) {
      const hits = query ? selectBy(query) : pageOf(scope, current).rows;
      if (query && hits.length > 1) return { cmd, op: "list", query, page: 1 };
      i = hits[0];
    }
    return { cmd, op, id: books[i]?.id };
  }
  async function showPage(entry, record, live) {
    const { page, query } = record;
    const nextSet = query === term ? scope : selectBy(query);
    const result = pageOf(nextSet, page);
    if (!result) {
      el(
        entry,
        "div",
        "response",
        "页码范围为 1–" + Math.max(1, Math.ceil(nextSet.length / per)) + "。",
      );
      return;
    }
    const { pages, rows } = result;
    latestList = entry;
    current = page;
    scope = nextSet;
    term = query;
    const col = el(entry, "div", "column");
    for (const t of ["#", "书名", "作者", "进度"]) el(col, "span", "", t);
    tail();
    for (const i of rows) {
      if (live) await wait(60);
      bookRow(entry, i);
      tail();
    }
    if (!scope.length)
      el(
        entry,
        "div",
        "response",
        books.length
          ? "没有匹配的书籍，输入 ls 返回书目。"
          : pc
            ? "书架为空，拖入文件或点击上方导入。"
            : "书架为空，点上方 ＋ 添加书籍。",
      );
    if (live) await wait(55);
    const foot = el(entry, "div", "foot");
    el(foot, "span", "branch", "╰─");
    const count = el(foot, "span", "");
    count.append("第 ");
    el(count, "b", "", String(scope.length ? current : 0));
    count.append(" / " + (scope.length ? pages : 0) + " 页");
    el(foot, "span", "muted", "·");
    el(foot, "span", "", "共 " + scope.length + " 本");
    const links = el(foot, "span", "pages");
    if (!scope.length) {
      if (books.length) action(links, "全部书目", "ls");
    } else {
      const previous = action(links, "↑ 上一页", listCmd(current - 1), "prev");
      previous.disabled = current === 1;
      const next = action(links, "↓ 下一页", listCmd(current + 1));
      next.disabled = current === pages;
    }
  }
  function help(entry) {
    const box = el(entry, "div", "response"),
      table = el(box, "div", "guide");
    for (const [name, intro] of [
      ["ls", "回到全部书目"],
      ["ls 3", "列出第 3 页"],
      ["next / prev", "翻到下一页或上一页"],
      ["find 刘慈欣", "按书名或作者检索"],
      ["open 02", "阅读 02 号书"],
      ["show 02", "查看书籍和进度"],
      ["info 02", "管理封面和书籍"],
      ["clear", "清空命令记录"],
      ["reboot", "重新播放开机画面"],
    ]) {
      el(table, "code", "", name);
      el(table, "span", "", intro);
    }
    el(
      box,
      "p",
      "",
      pc
        ? "滚轮向下、↓ 或 Page Down 追加下一页，↑ 或 Page Up 追加上一页。右键管理书籍。"
        : "在最新书单上快速下滑到下一页，上滑回上一页。慢慢拖动可回看记录。长按书名管理书籍。",
    );
    action(box, "返回当前书单", listCmd(current));
  }

  function detail(entry, record) {
    const box = el(entry, "div", "response"),
      i = lookup.get(record.id),
      b = books[i];
    if (b) {
      thumbnail(box, b);
      el(box, "h2", "", b.title);
      const percent = progressOf(b);
      el(
        box,
        "div",
        "meta",
        [
          b.author,
          b.kind,
          b.count ? b.count + " 章" : "",
          percent ? "已读 " + percent + "%" : "未读",
        ]
          .filter(Boolean)
          .join("  ·  "),
      );
      action(box, "阅读", "open " + pad(i + 1));
      action(box, "管理", "info " + pad(i + 1));
      if (b.author) action(box, "搜索同作者", "find " + b.author);
    } else el(box, "p", "", "找不到这本书。");
    action(box, "返回书单", listCmd(current));
  }
  function nextEntry() {
    active?.classList.add("outdated");
    active = el(tape, "section", "entry");
    return active;
  }
  async function output(entry, record, live) {
    if (record.op === "list") await showPage(entry, record, live);
    else if (record.op === "help") help(entry);
    else if (record.op === "clear")
      el(entry, "div", "response", "命令记录已清空。");
    else detail(entry, record);
    records.push(record);
    history.push(record.cmd);
    hist = history.length;
  }
  function ready() {
    composer.hidden = false;
    busy = false;
    markEnd();
    tail();
  }
  async function issue(raw, auto = true) {
    const cmd = raw.trim();
    if (!cmd || disposed) return;
    const record = resolve(cmd),
      { op } = record;
    busy = true;
    follow = true;
    jump.hidden = true;
    const reserve = composer.hidden ? 0 : composer.offsetHeight;
    field.blur();
    composer.hidden = true;
    if (!digits.hidden) setPad("");
    const entry = nextEntry();
    if (reserve) entry.style.minHeight = reserve + "px";
    field.value = "";
    await typeCommand(entry, cmd, auto);
    await loading(
      entry,
      op === "list"
        ? record.query
          ? "正在检索书库"
          : "正在读取书目"
        : op === "reboot"
          ? "正在重启"
          : op === "help"
            ? "正在读取命令"
            : op === "clear"
              ? "正在清空记录"
              : "正在读取书籍",
    );
    if (op === "reboot") return boot();
    if (op === "clear") {
      latestList = null;
      tape.replaceChildren(entry);
      records = [];
      history = [];
    }
    await output(entry, record, true);
    entry.style.minHeight = "";
    ready();
    if (record.id && (op === "info" || op === "open")) {
      if (pc && op === "open") {
        try {
          sessionStorage.setItem(resumeKey, JSON.stringify(snapshot()));
        } catch {}
      }
      select(lookup.get(record.id), op === "info");
    }
  }
  // Cover updates can request focus in the same turn as a library refresh.
  // Finish painting the saved log before appending that new command.
  let restoring = false,
    pendingFocus = null;
  async function restore(saved) {
    restoring = true;
    completeBanner();
    term = saved.query;
    scope = selectBy(term);
    current = Math.min(lastPage(), saved.page);
    for (const record of saved.records) {
      const entry = nextEntry();
      await typeCommand(entry, record.cmd, false);
      await output(entry, record, false);
    }
    history = saved.history;
    hist = history.length;
    log.scrollTop = log.scrollHeight;
    restoring = false;
    ready();
    if (pendingFocus !== null) focus(pendingFocus);
  }
  function startBoot() {
    if (started || disposed) return;
    started = true;
    let saved = resume;
    if (pc)
      try {
        const data = sessionStorage.getItem(resumeKey);
        sessionStorage.removeItem(resumeKey);
        if (!saved && data) saved = JSON.parse(data);
      } catch {}
    if (saved?.records?.length) void restore(saved);
    else void boot();
  }
  function run(cmd, auto = true) {
    if (!busy && cmd) void issue(cmd, auto);
  }
  function turn(d) {
    if (busy || !scope.length || !digits.hidden) return;
    const n = current + d;
    if (n > 0 && n <= lastPage()) run(listCmd(n));
  }

  // Keep the command visible in the normal prompt. The numeric pad owns the
  // input while open, so a tap never brings up a second keyboard on Android.
  function setPad(op) {
    digits.hidden = range.hidden = !op;
    shortcuts.hidden = $(".submit").hidden = field.readOnly = !!op;
    field.inputMode = op ? "none" : "text";
    field.value = op ? op + " " : "";
    if (!op) {
      field.removeAttribute("aria-describedby");
      return;
    }
    const total = books.length;
    range.textContent = !total
      ? "书架为空"
      : op === "ls"
        ? "页码 1–" + Math.ceil(total / per)
        : "书号 1–" + total;
    field.setAttribute("aria-describedby", "range");
    confirmKey.disabled = op === "open";
  }
  function shortcut(op) {
    if (op === "help") return run("help");
    if (op === "find") field.value = "find ";
    else setPad(op);
    follow = true;
    field.focus({ preventScroll: true });
    field.setSelectionRange(field.value.length, field.value.length);
    log.scrollTop = log.scrollHeight;
  }
  function closePad() {
    field.blur();
    setPad("");
  }
  function padKey(key, repeat = false) {
    if (key === "Enter") {
      if (!repeat && !confirmKey.disabled) run(field.value, false);
      return;
    }
    if (key === "Backspace") {
      if (field.value.endsWith(" ")) {
        if (!repeat) closePad();
        return;
      }
      field.value = field.value.slice(0, -1);
    } else if (/^\d$/.test(key) && field.value.length < field.maxLength) {
      field.value += key;
    } else if (key === "Escape") return closePad();
    confirmKey.disabled = field.value === "open ";
  }
  digits.onclick = (event) => {
    const b = event.target.closest("[data-key]");
    if (!b || b.disabled || busy || digits.hidden) return;
    padKey(b.dataset.key);
    if (event.detail && !digits.hidden) field.focus({ preventScroll: true });
  };
  let suppressClickUntil = 0;
  log.addEventListener("click", (event) => {
    const b = event.target.closest("[data-cmd]");
    if (!b || b.disabled || busy) return;
    if (event.detail && performance.now() < suppressClickUntil) {
      event.preventDefault();
      return;
    }
    if (shortcuts.contains(b)) shortcut(b.dataset.cmd);
    else run(b.dataset.cmd);
  });
  composer.querySelector("form").onsubmit = (event) => {
    event.preventDefault();
    if (!digits.hidden) return padKey("Enter");
    const cmd = field.value.trim();
    if (cmd) run(cmd, false);
    else turn(1);
  };
  field.addEventListener("keydown", (e) => {
    if (e.isComposing) return;
    if (!digits.hidden) {
      if (e.key !== "Tab" && !e.ctrlKey && !e.altKey && !e.metaKey) {
        e.preventDefault();
        padKey(e.key, e.repeat);
      }
      return;
    }
    if (e.key === "Escape") {
      field.value = "";
      field.blur();
      return;
    }
    if (e.key === "PageUp" || e.key === "PageDown") {
      e.preventDefault();
      if (!e.repeat) turn(e.key === "PageDown" ? 1 : -1);
    }
    if (e.key === "ArrowUp" || e.key === "ArrowDown") {
      e.preventDefault();
      hist = Math.max(
        0,
        Math.min(history.length, hist + (e.key === "ArrowUp" ? -1 : 1)),
      );
      field.value = history[hist] || "";
    }
  });

  function key(e) {
    if (
      e.defaultPrevented ||
      e.isComposing ||
      e.ctrlKey ||
      e.altKey ||
      e.metaKey
    )
      return false;
    if (
      e.composedPath()[0].closest?.("button") &&
      (e.key === "Enter" || e.key === " ")
    )
      return false;
    if (!digits.hidden) {
      if (e.key === "Tab") return false;
      padKey(e.key, e.repeat);
      return true;
    }
    if (["ArrowDown", "ArrowRight", "PageDown", "Enter", " "].includes(e.key)) {
      if (!e.repeat) turn(1);
    } else if (["ArrowUp", "ArrowLeft", "PageUp"].includes(e.key)) {
      if (!e.repeat) turn(-1);
    } else if (e.key === "Home") {
      stopFollow();
      log.scrollTop = 0;
    } else if (e.key === "End") {
      follow = true;
      tail();
    } else if (e.key === "?") run("help");
    else if (e.key.length === 1 && !busy) {
      field.focus();
      if (e.key !== "/") field.value += e.key;
    } else return false;
    return true;
  }
  let wheelTime = -Infinity,
    wheelSum = 0,
    wheelMayTurn = false;
  log.addEventListener(
    "wheel",
    (e) => {
      if (!digits.hidden || e.ctrlKey || Math.abs(e.deltaX) > Math.abs(e.deltaY))
        return;
      const now = performance.now();
      if (now - wheelTime > 225) {
        wheelSum = 0;
        wheelMayTurn = !busy && endGap() < 4;
      }
      wheelTime = now;
      if (e.deltaY < 0) {
        stopFollow();
        wheelMayTurn = false;
        return;
      }
      if (wheelMayTurn && endGap() < 4 && current < lastPage()) {
        e.preventDefault();
        wheelSum += e.deltaY * (e.deltaMode ? 20 : 1);
        if (wheelSum >= 32) {
          wheelMayTurn = false;
          turn(1);
        }
      }
    },
    { passive: false },
  );
  // A decisive pull on the newest listing types a page command. A slow drag,
  // or a drag on earlier output, remains ordinary terminal scrollback.
  let drag = null;
  function start(x, y, target) {
    // On return from the reader the last command is "open", with the
    // current list just above it. Both areas still accept a page gesture.
    const onList =
      active?.contains(target) ||
      (latestList && target.closest(".entry") === latestList);
    if (
      busy ||
      !digits.hidden ||
      (!onList && tape.childElementCount !== 1) ||
      target.closest(".pages,#composer,.identity,button:not(.book)") ||
      endGap() > 5 ||
      lastPage() === 1
    )
      return null;
    return { x, y, at: performance.now(), mode: "pending" };
  }
  function move(x, y, e) {
    if (!drag) return;
    const dy = y - drag.y,
      dx = x - drag.x;
    if (drag.mode === "pending" && Math.hypot(dx, dy) > 7) {
      const dt = performance.now() - drag.at;
      const canTurn = dy > 0 ? current < lastPage() : current > 1;
      drag.mode =
        canTurn && Math.abs(dy) > Math.abs(dx) * 1.25 && dt < 210
          ? "turn"
          : "scroll";
    }
    if (drag.mode === "turn" && e.cancelable) e.preventDefault();
    if (drag.mode !== "turn" && dy > 0) stopFollow();
  }
  function finish(x, y) {
    if (!drag) return;
    const g = drag;
    drag = null;
    const dy = y - g.y,
      dx = x - g.x;
    if (g.mode === "scroll" || Math.abs(dy) < Math.abs(dx) * 1.3) return;
    if (Math.abs(dy) < 54) {
      if (g.mode === "turn") {
        suppressClickUntil = performance.now() + 400;
        stopFollow();
        log.scrollTop -= dy;
      }
      return;
    }
    suppressClickUntil = performance.now() + 490;
    if (performance.now() - g.at <= 700) turn(dy > 0 ? 1 : -1);
    else {
      stopFollow();
      log.scrollTop -= dy;
    }
  }
  log.addEventListener(
    "touchstart",
    (e) => {
      if (e.touches.length !== 1) {
        drag = null;
        return;
      }
      const t = e.touches[0];
      drag = start(t.clientX, t.clientY, e.target);
      if (!drag && !busy) stopFollow();
    },
    { passive: true },
  );
  log.addEventListener(
    "touchmove",
    (e) => {
      if (e.touches.length !== 1) {
        drag = null;
        return;
      }
      const t = e.touches[0];
      move(t.clientX, t.clientY, e);
    },
    { passive: false },
  );
  log.addEventListener(
    "touchend",
    (e) => {
      const t = e.changedTouches[0];
      if (t) finish(t.clientX, t.clientY);
    },
    { passive: true },
  );
  log.addEventListener("touchcancel", () => (drag = null));
  log.addEventListener("mousedown", (e) => {
    if (e.button === 0) drag = start(e.clientX, e.clientY, e.target);
  });

  window.addEventListener(
    "mousemove",
    (e) => {
      if (e.buttons === 1) move(e.clientX, e.clientY, e);
    },
    opts,
  );
  window.addEventListener("mouseup", (e) => finish(e.clientX, e.clientY), opts);
  window.visualViewport?.addEventListener("resize", resize, opts);
  function stopHold() {
    clearTimeout(hold?.timer);
    hold = null;
  }
  log.onpointerdown = (e) => {
    stopHold();
    const row = e.target.closest(".book");
    if (!row || busy || e.pointerType === "mouse" || !e.isPrimary) return;
    hold = {
      x: e.clientX,
      y: e.clientY,
      timer: setTimeout(() => {
        drag = null;
        stopHold();
        suppressClickUntil = performance.now() + 1200;
        run("info " + pad(Number(row.dataset.index) + 1));
      }, 490),
    };
  };
  log.onpointermove = (e) => {
    if (hold && Math.hypot(e.clientX - hold.x, e.clientY - hold.y) > 8)
      stopHold();
  };
  log.onpointerup = log.onpointercancel = stopHold;
  log.oncontextmenu = (e) => {
    e.stopPropagation();
    if (e.target === field) return;
    e.preventDefault();
    const row = e.target.closest(".book");
    if (
      row &&
      !hold &&
      e.pointerType !== "touch" &&
      performance.now() >= suppressClickUntil
    )
      run("info " + pad(Number(row.dataset.index) + 1));
  };
  function focus(i) {
    if (disposed) return;
    if (restoring) {
      pendingFocus = i;
      return;
    }
    if (busy) {
      clearTimeout(timer);
      if (active) active.remove();
      completeBanner();
      active = tape.lastElementChild;
    }
    void issue("show " + pad(i + 1));
  }
  return {
    draw() {},
    resize,
    startBoot,
    snapshot,
    focus,
    key,
    step: turn,
    enter: () => turn(1),
    back() {
      if (!digits.hidden) {
        closePad();
        return true;
      }
      if (root.activeElement === field) {
        field.blur();
        return true;
      }
      if (term && !busy) {
        run("ls");
        return true;
      }
      return false;
    },
    dispose() {
      disposed = true;
      events.abort();
      stopHold();
      clearTimeout(timer);
      cancelAnimationFrame(raf);
      host.remove();
    },
  };
}
