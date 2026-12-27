"use strict";
(async () => {
  const $ = (id) => document.getElementById(id),
    params = new URL(location.href).searchParams,
    token = params.get("id");
  let bookId = params.get("book"),
    book,
    data,
    sharedPrefs = FindReaderCore.settings(
      (await browser.storage.local.get("preferences")).preferences,
    ),
    prefs = sharedPrefs,
    bookStyle,
    preferenceWrites = Promise.resolve(),
    pages = [],
    seen = new Set(),
    busy = false,
    failed = false,
    ready = false,
    page = 0,
    saveTimer,
    autoTimer,
    sourceTabId,
    permission = false;
  const discovered = new Set();
  let catalogAttempted = false;
  const customAssets = (await browser.storage.local.get("readerAssets"))
    .readerAssets || { fonts: [], themes: [] };
  let menuOpen = false,
    settingsOpen = false,
    reverseToc = false,
    autoSpeed = 1,
    autoPaused = false,
    wakeLock,
    wakeTimer,
    loadedFont;
  const article = $("article"),
    reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const anchorSelector = "p,h2,h3,h4,li,pre,img.epub-image";
  const elements = () => Array.from(article.querySelectorAll(anchorSelector));
  const paged = () => prefs.mode !== "scroll";
  const stride = () => $("reading-window").clientWidth + 40;
  function activeSection() {
    const sections = Array.from(article.children);
    const bounds = $("reading-window").getBoundingClientRect();
    return (
      sections.find((s) => {
        const r = s.getBoundingClientRect();
        return paged()
          ? r.right > bounds.left + 5 && r.left < bounds.right
          : r.bottom > 8;
      }) || sections.at(-1)
    );
  }
  // Use a character on the first visible line, rather than a paragraph percentage.
  // A long paragraph can span many pages; percentages drift when fonts change.
  function characterRect(el, offset) {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      if (offset < node.length) {
        const range = document.createRange();
        range.setStart(node, offset);
        range.setEnd(node, offset + 1);
        return range.getBoundingClientRect();
      }
      offset -= node.length;
    }
    return null;
  }
  function visibleCharacter(el, bounds) {
    if (!el?.textContent.length) return {};
    let lo = 0,
      hi = el.textContent.length - 1;
    while (lo < hi) {
      const mid = Math.floor((lo + hi) / 2),
        r = characterRect(el, mid);
      if (r && (paged() ? r.right > bounds.left + 5 : r.bottom > 12)) hi = mid;
      else lo = mid + 1;
    }
    const r = characterRect(el, lo);
    return r
      ? { charOffset: lo, lineOffset: r.top - (paged() ? bounds.top : 8) }
      : {};
  }
  function anchor() {
    const list = elements(),
      bounds = $("reading-window").getBoundingClientRect();
    let el = list.find((e) => {
      const r = e.getBoundingClientRect();
      return paged()
        ? r.right > bounds.left + 5 && r.left < bounds.right
        : r.bottom > 8;
    });
    if (el && !el.matches("img")) {
      const image = Array.from(el.querySelectorAll("img.epub-image")).find(
        (img) => {
          const r = img.getBoundingClientRect();
          return paged()
            ? r.left >= bounds.left - 1 &&
                r.left < bounds.right &&
                r.top < bounds.top + 12
            : r.top <= 12 && r.bottom > 8;
        },
      );
      if (image) el = image;
    }
    const section = el?.closest(".chapter") || activeSection();
    const candidates = section
      ? Array.from(section.querySelectorAll(anchorSelector))
      : [];
    const rect = el?.getBoundingClientRect();
    return {
      url: section?.dataset.url || data?.url,
      index: Math.max(0, candidates.indexOf(el)),
      ...visibleCharacter(el, bounds),
      fraction: rect
        ? Math.max(0, Math.min(1, (8 - rect.top) / rect.height))
        : 0,
      ratio: paged()
        ? page / Math.max(1, pageCount() - 1)
        : scrollY /
          Math.max(1, document.documentElement.scrollHeight - innerHeight),
      updated: Date.now(),
    };
  }
  function restore(a) {
    if (!a) return;
    const section =
      Array.from(article.children).find((s) => s.dataset.url === a.url) ||
      article.firstElementChild;
    if (!section) return;
    const target = section.querySelectorAll(anchorSelector)[a.index];
    const el = target && !target.hidden ? target : section;
    const textRect = Number.isInteger(a.charOffset)
      ? characterRect(el, a.charOffset)
      : null;
    const r = textRect || el.getBoundingClientRect();
    if (paged()) {
      page = Math.floor(
        (r.left -
          $("reading-window").getBoundingClientRect().left +
          page * stride()) /
          stride(),
      );
      showPage();
    } else
      scrollTo(
        0,
        a.ratio === 0
          ? 0
          : Math.max(
              0,
              scrollY +
                r.top +
                (textRect
                  ? -(a.lineOffset || 0)
                  : r.height * (a.fraction || 0)) -
                8,
            ),
      );
  }
  function pageCount() {
    return Math.max(1, Math.ceil((article.scrollWidth + 40) / stride()));
  }
  function showPage() {
    page = Math.max(0, Math.min(page, pageCount() - 1));
    article.style.transform = paged()
      ? `translateX(${-page * stride()}px)`
      : "none";
    progress();
  }
  function progress() {
    if (!data) return;
    const available = Math.max(
      0,
      document.documentElement.scrollHeight - innerHeight,
    );
    const ratio = paged()
      ? page / Math.max(1, pageCount() - 1)
      : Math.min(1, scrollY / Math.max(1, available));
    const section = activeSection(),
      chapters = book?.chapters || data.chapters || [],
      activeUrl = section?.dataset.tocUrl || section?.dataset.url,
      ci = chapters.findIndex((c) => c.url === activeUrl);
    const sr = section?.getBoundingClientRect();
    const within = paged()
      ? ratio
      : sr
        ? Math.max(
            0,
            Math.min(
              1,
              (8 - sr.top) / Math.max(1, sr.height - innerHeight + 42),
            ),
          )
        : ratio;
    const fraction =
      prefs.scope === "book" &&
      ci >= 0 &&
      (book?.catalog || book?.kind === "local" || data.chapters?.length)
        ? (ci + within) / chapters.length
        : within;
    $("progress-label").textContent = (fraction * 100).toFixed(1) + "%";
    if (document.activeElement !== $("chapter-progress"))
      $("chapter-progress").value = Math.round(fraction * 1000);
    $("prev-chapter").disabled = ci === 0;
    $("next-chapter").disabled =
      ci >= 0 && ci === chapters.length - 1 && (book?.spine || !nextLink());
    document
      .querySelectorAll("#toc-list button")
      .forEach((b) =>
        b.setAttribute("aria-current", b.dataset.url === activeUrl),
      );
  }

  async function save() {
    if (!ready || !data) return;
    const a = anchor();
    if (bookId)
      await ReaderClient.call("saveProgress", { bookId, progress: a });
    else {
      const key = "progress:" + (await ReaderStore.hash(a.url));
      await browser.storage.local.set({ [key]: a });
    }
  }
  function apply(keep = true) {
    const a = keep && data ? anchor() : null,
      theme =
        NativeThemes[prefs.theme] ||
        customAssets.themes.find((t) => t.key === prefs.theme) ||
        NativeThemes.day;
    document.body.dataset.theme = prefs.theme;
    document.body.dataset.mode = prefs.mode;
    const style = document.documentElement.style;
    for (const [key, value] of Object.entries(theme))
      if (/^#[0-9a-f]{6,8}$/i.test(value)) style.setProperty("--" + key, value);
    document.body.style.backgroundSize = theme.background ? "cover" : "";
    style.setProperty(
      "--gradient",
      theme.background
        ? `url("${theme.background}")`
        : theme.gradient
          ? `linear-gradient(${theme.gradient.join(",")})`
          : theme.bg,
    );
    style.setProperty("--font", prefs.font + "px");
    style.setProperty("--leading", prefs.leading);
    style.setProperty("--paragraph", prefs.paragraph + "em");
    style.setProperty("--margin", prefs.margin + "px");
    style.setProperty("--info-height", prefs.info ? "34px" : "0px");
    const font = customAssets.fonts.find((f) => f.key === prefs.family);
    if (font && loadedFont !== font.key)
      new FontFace("ImportedReader", `url(${font.data})`)
        .load()
        .then((f) => {
          document.fonts.forEach((old) => {
            if (old.family === "ImportedReader") document.fonts.delete(old);
          });
          document.fonts.add(f);
          loadedFont = font.key;
          if (a) restore(a);
        })
        .catch(ReaderClient.error);
    style.setProperty(
      "--family",
      font
        ? '"ImportedReader",serif'
        : prefs.family === "song" || prefs.family === "kai"
          ? '"Noto Serif CJK SC","Songti SC",serif'
          : 'Roboto,"Noto Sans CJK SC","Microsoft YaHei",system-ui,sans-serif',
    );
    style.setProperty("--weight", prefs.family === "hei" ? "700" : "400");
    style.setProperty("--italic", prefs.family === "kai" ? "italic" : "normal");
    $("font-value").value = FindReaderCore.fonts[prefs.fontIndex];
    $("font-before").textContent =
      FindReaderCore.fonts[Math.max(0, prefs.fontIndex - 1)];
    $("font-after").textContent =
      FindReaderCore.fonts[Math.min(11, prefs.fontIndex + 1)];
    $("font-before").disabled = $("smaller").disabled = prefs.fontIndex === 0;
    $("font-after").disabled = $("larger").disabled = prefs.fontIndex === 11;
    $("font-name").textContent =
      font?.name ||
      { system: "系统字体", song: "宋体", hei: "黑体", kai: "楷体" }[
        prefs.family
      ];
    $("auto-next").checked = prefs.autoNext;
    $("book-style").checked = !!bookStyle?.enabled;
    $("book-style").disabled = !bookId;
    $("tap-side").checked = prefs.tapSide;
    $("show-info").checked = prefs.info;
    $("progress-scope").value = prefs.scope;
    $("keep-screen").value = prefs.keepScreen;
    $("bottom-info").hidden = !prefs.info;
    $("theme-button").setAttribute("aria-pressed", prefs.theme === "night");
    $("theme-icon").className =
      "icon " + (prefs.theme === "night" ? "sun" : "moon");
    $("theme-label").textContent = prefs.theme === "night" ? "日间" : "夜间";
    document.querySelectorAll("[data-theme]").forEach((b) => {
      if (b.tagName !== "BUTTON") return;
      b.setAttribute("aria-pressed", b.dataset.theme === prefs.theme);
      b.style.background = NativeThemes[b.dataset.theme]?.bg || theme.bg;
    });
    document
      .querySelectorAll("button[data-mode]")
      .forEach((b) =>
        b.setAttribute("aria-pressed", b.dataset.mode === prefs.mode),
      );
    requestAnimationFrame(() => {
      ReaderPictures.size($("reading-window"), paged());
      if (a) restore(a);
      else showPage();
    });
  }
  function change(update) {
    const next = ReaderTools.changePreferences(sharedPrefs, bookStyle, update);
    sharedPrefs = next.shared;
    bookStyle = next.style;
    prefs = next.effective;
    apply();
    persistPreferences();
  }
  function persistPreferences() {
    const shared = structuredClone(sharedPrefs),
      style = structuredClone(bookStyle || { enabled: false });
    const id = bookId;
    preferenceWrites = preferenceWrites
      .catch(() => {})
      .then(async () => {
        await browser.storage.local.set({ preferences: shared });
        if (id) await ReaderStore.patch(id, { readerStyle: style });
      });
    preferenceWrites.catch(ReaderClient.error);
  }
  $("book-style").onchange = () => {
    if (!bookId) return;
    bookStyle = {
      enabled: $("book-style").checked,
      layout: bookStyle?.layout || ReaderTools.layout(prefs),
    };
    prefs = ReaderTools.preferences(sharedPrefs, bookStyle);
    apply();
    persistPreferences();
  };
  function append(next) {
    if (seen.has(next.url)) throw Error("已到末尾：下一页链接指向已读页面");
    if (
      book?.kind !== "local" &&
      pages.some(
        (p) =>
          ReaderContinuation.fingerprint(p.content) ===
          ReaderContinuation.fingerprint(next.content),
      )
    )
      throw Error("下一页返回重复正文，已停止接续");
    const section = document.createElement("section");
    section.className = "chapter";
    section.dataset.url = next.url;
    if (next.tocUrl) section.dataset.tocUrl = next.tocUrl;
    const title = document.createElement("h2");
    title.className = "chapter-title";
    title.textContent =
      pages.length && pages.at(-1)?.next?.kind === "page"
        ? next.title + " · 续页"
        : next.title;
    const illustrated = book?.kind === "local" && next.pictures?.length;
    const gallery = illustrated && next.gallery;
    if (gallery) section.classList.add("epub-gallery");
    if (illustrated) section.dataset.title = next.title;
    if (
      !pages.length &&
      !gallery &&
      (!book?.spine || next.url === book.firstUrl)
    ) {
      const heading = document.createElement("div");
      heading.className = "book-heading";
      heading.textContent =
        "《" + (book?.title || data.bookTitle || data.title) + "》";
      section.append(heading);
      const meta = document.createElement("div");
      meta.className = "book-byline";
      meta.textContent = [
        "作者：" + (data.byline || book?.author || ""),
        "来源：" + (data.site || "本地书籍"),
        "网址：" +
          (book?.kind === "local"
            ? book.title
            : data.bookUrl || data.url || ""),
      ].join("\n");
      section.append(meta);
    }
    const content = FindReaderCore.content(next.content, next.url, DOMPurify);
    content.querySelectorAll("p").forEach((p) => {
      const first = p.firstChild;
      if (first?.nodeType === Node.TEXT_NODE)
        first.textContent = first.textContent.replace(/^[\s\u3000]+/, "");
    });
    if (illustrated && !next.continuation) {
      const heading = content.querySelector("h1,h2,h3");
      if (
        heading?.textContent.trim() === next.title &&
        !heading.querySelector("[data-epub-picture]")
      )
        heading.remove();
    }
    // Keep the title slot in the anchor sequence for older bookmarks.
    if (!gallery) {
      if (
        next.continuation ||
        (next.tocUrl &&
          !illustrated &&
          content.querySelector("h1,h2,h3")?.textContent.trim() === next.title)
      ) {
        title.hidden = true;
        title.textContent = "";
      }
      section.append(title);
    }
    if (illustrated) {
      ReaderPictures.mount(content, next);
      ReaderPictures.size($("reading-window"), paged());
    }
    section.append(content);
    article.append(section);
    seen.add(next.url);
    pages.push(next);
    buildToc();
    updateContinuation();
    progress();
  }
  function nextLink() {
    const last = pages.at(-1);
    if (!last) return null;
    if (last.next?.url) return last.next;
    // An undiscovered continuation page must be checked before advancing the catalog.
    if (book?.kind !== "local") return null;
    const chapters = book
      ? book.catalog || book.kind === "local"
        ? book.spine || book.chapters
        : []
      : data?.chapters || [];
    return ReaderContinuation.fromCatalog(chapters, last, last.chapterUrl);
  }
  function updateContinuation() {
    const next = nextLink();
    $("enable-auto").hidden = permission || book?.kind === "local";
    document.body.dataset.loadError = String(failed);
    $("load-next").hidden =
      !next &&
      (book?.kind === "local" ||
        (pages.at(-1)?.navigationResolved &&
          pages.at(-1)?.navigationState === "end"));
    $("load-next").textContent = next?.label || "重新识别后续";
    $("end").hidden = !!next;
    const ended =
      book?.kind === "local" ||
      (pages.at(-1)?.navigationResolved &&
        pages.at(-1)?.navigationState === "end");
    $("end").textContent = ended
      ? "— 已到末尾 —"
      : "— 暂未识别后续，可重新检测 —";
    if (!busy && !failed)
      $("load-state").textContent = next
        ? ""
        : ended
          ? "已到末尾"
          : "暂未识别后续";
  }
  async function nextChapter(dynamic = false) {
    if (busy) return;
    if (!permission && book?.kind !== "local") return;
    let next = nextLink();
    if (!next && book?.kind === "local") return;
    busy = true;
    failed = false;
    $("render-load").hidden = true;
    $("load-state").textContent = next
      ? "正在加载" + next.label + "…"
      : "正在识别后续…";
    try {
      const last = pages.at(-1);
      if (!next) {
        discovered.add(last.url);
        const result = await ReaderClient.call("resolveNext", {
          article: last,
          bookId,
          chapterUrl: last.chapterUrl,
          refresh: dynamic,
        });
        last.next = result.next;
        last.navigationState = result.navigationState;
        last.navigationResolved = true;
        if (result.chapters?.length) {
          data.chapters = result.chapters;
          if (bookId) book = await ReaderStore.get(bookId);
          buildToc();
        }
        next = result.next;
        if (!next) {
          if (result.navigationState !== "end") {
            failed = true;
            $("load-state").textContent =
              "未找到后续，可在原网页确认后重新检测";
            $("render-load").hidden = false;
          }
          return;
        }
      }
      const loaded =
        book?.kind === "local"
          ? await ReaderStore.cached(bookId, next.url)
          : await ReaderClient.call(
              !bookId && data.sourceConfig ? "sourceChapter" : "load",
              !bookId && data.sourceConfig
                ? { source: data.sourceConfig, url: next.url, book: data }
                : { url: next.url, bookId, dynamic },
            );
      if (!loaded) throw Error("本地章节缺失");
      loaded.chapterUrl =
        next.kind === "page" ? last.chapterUrl || last.url : loaded.url;
      if (bookId && book?.kind !== "local")
        await ReaderStore.cache(bookId, loaded);
      const before = anchor();
      append(loaded);
      while (pages.length > 12 && pages[0].url !== before.url) {
        pages.shift();
        ReaderPictures.release(article.firstElementChild);
        article.firstElementChild.remove();
      }
      restore(before);
      $("load-state").textContent = "已接续 " + loaded.title;
    } catch (e) {
      failed = true;
      if (/未授权|授权|权限/.test(e.message)) permission = false;
      $("load-state").textContent = e.message;
      $("render-load").hidden = book?.kind === "local";
    } finally {
      busy = false;
      updateContinuation();
      if (!failed) setTimeout(maybeNext, 100);
    }
  }
  function maybeNext() {
    if (!ready || busy || failed || document.hidden) return;
    if (!prefs.autoNext) {
      const tail = pages.at(-1);
      const next = nextLink();
      if (
        !book?.spine ||
        !next ||
        book.spine.find((c) => c.url === next.url)?.tocUrl !== tail?.tocUrl
      )
        return;
    }
    const last = pages.at(-1);
    if (!nextLink() && discovered.has(last?.url)) return;
    if (
      paged()
        ? page >= pageCount() - 2
        : scrollY + innerHeight >= document.documentElement.scrollHeight - 400
    )
      nextChapter();
  }
  async function openChapter(url) {
    await save();
    await preferenceWrites.catch(() => {});
    if (bookId) ReaderClient.read(bookId, url);
    else {
      const next = data.sourceConfig
        ? await ReaderClient.call("sourceChapter", {
            source: data.sourceConfig,
            url,
            book: data,
          })
        : await ReaderClient.call("load", { url });
      const id = crypto.randomUUID();
      await browser.storage.session.set({ ["article:" + id]: next });
      location.href = "reader.html?id=" + id;
    }
  }
  async function refreshCatalog() {
    if (
      catalogAttempted ||
      !permission ||
      book?.kind === "local" ||
      data?.sourceConfig
    )
      return;
    const url = data?.tocUrl || (book?.catalog ? book.url : null);
    if (!url) return;
    catalogAttempted = true;
    try {
      const chapters = await ReaderClient.call("toc", { url });
      data.chapters = chapters;
      if (bookId)
        book = await ReaderStore.patch(bookId, { chapters, catalog: true });
      buildToc();
      updateContinuation();
    } catch (e) {
      $("toc-kind").textContent = "目录未完整获取 · 可重试";
      $("fetch-toc").title = e.message;
    }
  }
  const tocView = new ReaderCatalogueView($("toc-list"), (chapter) => {
    const section = Array.from(article.children).find(
      (s) => s.dataset.url === chapter.url,
    );
    $("toc").close();
    if (section)
      restore({ url: chapter.url, index: 0, charOffset: 0, ratio: 0.01 });
    else openChapter(chapter.url).catch(ReaderClient.error);
  });
  function currentChapterURL() {
    const section = activeSection();
    const loaded = pages.find((p) => p.url === section?.dataset.url);
    return loaded?.tocUrl || loaded?.chapterUrl || loaded?.url || data?.url;
  }
  function buildToc(centre = false) {
    const chapters = book?.chapters?.length
      ? book.chapters
      : data?.chapters?.length
        ? data.chapters
        : pages.map((p) => ({ title: p.title, url: p.url }));
    const rows = ReaderTools.catalogue(
      chapters,
      $("toc-search").value,
      reverseToc,
    );
    const cached = new Set(
      book?.kind === "local"
        ? chapters.map((c) => c.url)
        : [...(book?.cachedUrls || []), ...pages.map((p) => p.url)],
    );
    $("toc-count").textContent = rows.length + " / " + chapters.length;
    tocView.set(rows, currentChapterURL(), cached, centre);
  }
  $("toc-search").oninput = () => buildToc();
  $("toc-current").onclick = () => {
    $("toc-search").value = "";
    buildToc(true);
  };
  const bookmarks = ReaderBookmarks({
    article,
    anchor,
    restore,
    openChapter,
    state: () => ({ bookId, book, data }),
    updateBook: (value) => {
      book = value;
    },
    closeMenu: () => menu(false),
    catalogue: () => buildToc(true),
  });
  function turn(forward) {
    if (prefs.mode === "rtl") forward = !forward;
    if (paged()) {
      if (
        !forward &&
        page === 0 &&
        book?.kind === "local" &&
        book.illustrated
      ) {
        const parts = book.spine || book.chapters;
        const index = parts.findIndex((c) => c.url === pages[0]?.url);
        if (index > 0) {
          const url = parts[index - 1].url;
          sessionStorage.setItem("epubPrevious", url);
          openChapter(url).catch(ReaderClient.error);
          return;
        }
      }
      if (forward && page >= pageCount() - 1) {
        nextChapter().then(() => {
          if (page < pageCount() - 1) page++;
          showPage();
        });
      } else {
        page += forward ? 1 : -1;
        showPage();
      }
    } else
      scrollBy({
        top: (forward ? 1 : -1) * Math.max(120, innerHeight - 120),
        behavior: reduced ? "instant" : "smooth",
      });
    maybeNext();
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => save().catch(ReaderClient.error), 400);
  }
  function menu(show = !menuOpen) {
    menuOpen = show;
    document.body.dataset.menu = String(show);
    document.querySelector(".masthead").inert = !show;
    $("reader-menu").inert = !show;
    if (show) $("find-bar").hidden = true;
  }
  $("settings-button").onclick = () => {
    settingsOpen = !settingsOpen;
    $("settings").hidden = !settingsOpen;
    $("chapter-nav").hidden = settingsOpen;
    $("settings-button").setAttribute("aria-expanded", settingsOpen);
  };
  for (const id of ["smaller", "font-before"])
    $(id).onclick = () => change({ fontIndex: prefs.fontIndex - 1 });
  for (const id of ["larger", "font-after"])
    $(id).onclick = () => change({ fontIndex: prefs.fontIndex + 1 });
  document
    .querySelectorAll("button[data-mode]")
    .forEach((b) => (b.onclick = () => change({ mode: b.dataset.mode })));
  document
    .querySelectorAll("button[data-theme]")
    .forEach((b) => (b.onclick = () => change({ theme: b.dataset.theme })));
  let dayTheme = prefs.theme === "night" ? "day" : prefs.theme;
  $("theme-button").onclick = () => {
    if (prefs.theme !== "night") dayTheme = prefs.theme;
    change({ theme: prefs.theme === "night" ? dayTheme : "night" });
  };
  $("auto-next").onchange = (e) => {
    change({ autoNext: e.target.checked });
    maybeNext();
  };
  $("tap-side").onchange = (e) => change({ tapSide: e.target.checked });
  $("show-info").onchange = (e) => change({ info: e.target.checked });
  $("progress-scope").onchange = (e) => change({ scope: e.target.value });
  async function keepAwake() {
    clearTimeout(wakeTimer);
    await wakeLock?.release();
    wakeLock = null;
    if (prefs.keepScreen === "system" || document.hidden) return;
    if (!navigator.wakeLock) {
      $("keep-screen").disabled = true;
      $("wake-row").title = "此 Firefox 版本不提供屏幕常亮接口";
      return;
    }
    try {
      wakeLock = await navigator.wakeLock.request("screen");
      if (prefs.keepScreen !== "always")
        wakeTimer = setTimeout(
          () => wakeLock?.release(),
          Number(prefs.keepScreen) * 60000,
        );
    } catch (e) {
      ReaderClient.error(e);
    }
  }
  $("keep-screen").onchange = (e) => {
    change({ keepScreen: e.target.value });
    keepAwake();
  };
  if (!navigator.wakeLock) {
    $("keep-screen").disabled = true;
    $("wake-row").title = "此 Firefox 版本不提供屏幕常亮接口";
  }
  $("toc-button").onclick = () => {
    menu(false);
    bookmarks.tab(false);
    $("toc").showModal();
    requestAnimationFrame(() => buildToc(true));
  };
  $("toc-sort").onclick = () => {
    reverseToc = !reverseToc;
    buildToc(true);
  };
  $("more-panel").onclick = () => $("more").showModal();
  document
    .querySelectorAll("[data-close]")
    .forEach((b) => (b.onclick = () => b.closest("dialog").close()));
  document.querySelectorAll("dialog").forEach((d) =>
    d.addEventListener("click", (e) => {
      const r = d.getBoundingClientRect();
      if (
        e.target === d &&
        (e.clientX < r.left ||
          e.clientX > r.right ||
          e.clientY < r.top ||
          e.clientY > r.bottom)
      )
        d.close();
    }),
  );
  const chapterList = () =>
    book?.chapters?.length
      ? book.chapters
      : data?.chapters?.length
        ? data.chapters
        : pages;
  async function chapterStep(delta) {
    const chapters = chapterList(),
      i = chapters.findIndex((c) => c.url === currentChapterURL()),
      next = chapters[i + delta];
    if (next) {
      menu(false);
      await openChapter(next.url);
    } else if (delta > 0) {
      const count = pages.length;
      await nextChapter();
      if (pages.length > count) {
        menu(false);
        restore({ url: pages.at(-1).url, index: 0, ratio: 1 });
      }
    }
  }
  $("prev-chapter").onclick = () => chapterStep(-1).catch(ReaderClient.error);
  $("next-chapter").onclick = () => chapterStep(1).catch(ReaderClient.error);
  $("chapter-progress").onchange = async (e) => {
    try {
      const f = Number(e.target.value) / 1000,
        chapters = chapterList();
      if (
        prefs.scope === "book" &&
        chapters.length > 1 &&
        (book?.catalog || book?.kind === "local" || data.chapters?.length)
      ) {
        const i = Math.min(
          chapters.length - 1,
          Math.floor(f * chapters.length),
        );
        await openChapter(chapters[i].url);
      } else if (paged()) {
        page = Math.round(f * (pageCount() - 1));
        showPage();
      } else {
        const section = activeSection(),
          r = section.getBoundingClientRect();
        scrollTo(
          0,
          scrollY + r.top + f * Math.max(0, r.height - innerHeight + 42) - 8,
        );
      }
    } catch (err) {
      ReaderClient.error(err);
    }
  };
  function openPanel(title) {
    $("sub-title").textContent = title;
    $("sub-body").replaceChildren();
    $("sub-sheet").showModal();
  }
  function chips(label, items, current, select) {
    const heading = document.createElement("h3");
    heading.className = "section-label";
    heading.textContent = label;
    const row = document.createElement("div");
    row.className = "chip-row";
    for (const [key, text] of items) {
      const b = document.createElement("button");
      b.className = "chip";
      b.textContent = text;
      b.setAttribute("aria-pressed", key === current);
      b.onclick = () => {
        select(key);
        row
          .querySelectorAll("button")
          .forEach((c) => c.setAttribute("aria-pressed", c === b));
      };
      row.append(b);
    }
    $("sub-body").append(heading, row);
    return row;
  }
  function sheetAction(label, fn) {
    const b = document.createElement("button");
    b.className = "sheet-action";
    b.textContent = label;
    b.onclick = fn;
    $("sub-body").append(b);
  }
  $("spacing-panel").onclick = () => {
    openPanel("间距");
    chips(
      "行间距",
      [1.6, 1.8, 2.02, 2.24, 2.5].map((n) => [n, String(n)]),
      prefs.leading,
      (n) => change({ leading: n }),
    );
    chips(
      "段间距",
      [
        [0.4, "紧凑"],
        [0.9, "标准"],
        [1.4, "宽松"],
      ],
      prefs.paragraph,
      (n) => change({ paragraph: n }),
    );
    chips(
      "页边距",
      [
        [16, "窄"],
        [24, "标准"],
        [32, "宽"],
      ],
      prefs.margin,
      (n) => change({ margin: n }),
    );
  };
  $("font-panel").onclick = () => {
    openPanel("字体");
    chips(
      "内置字体",
      [
        ["system", "默认"],
        ["song", "宋体"],
        ["hei", "黑体"],
        ["kai", "楷体"],
      ],
      prefs.family,
      (family) => change({ family }),
    );
    if (customAssets.fonts.length)
      chips(
        "本地字体",
        customAssets.fonts.map((f) => [f.key, f.name]),
        prefs.family,
        (family) => change({ family }),
      );
    sheetAction("导入字体", () => $("font-file").click());
  };
  $("background-panel").onclick = () => {
    openPanel("背景");
    for (const [label, keys] of [
      ["纯色", ["day", "cream", "green", "pink", "grey", "paper"]],
      ["纹理画境", ["dune", "nightimg"]],
      ["本地主题", customAssets.themes.map((t) => t.key)],
    ]) {
      if (!keys.length) continue;
      const row = chips(
        label,
        keys.map((k) => [
          k,
          (NativeThemes[k] || customAssets.themes.find((t) => t.key === k))
            .name,
        ]),
        prefs.theme,
        (theme) => change({ theme }),
      );
      Array.from(row.children).forEach((b, i) => {
        const t =
            NativeThemes[keys[i]] ||
            customAssets.themes.find((t) => t.key === keys[i]),
          swatch = document.createElement("span");
        swatch.className = "theme-preview";
        swatch.textContent = "觅";
        swatch.style.background = t.gradient
          ? `linear-gradient(${t.gradient.join(",")})`
          : t.bg;
        swatch.style.color = t.fg;
        b.prepend(swatch);
      });
    }
    sheetAction("导入主题 ZIP", () => $("theme-file").click());
  };
  const fileData = (file) =>
    new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(r.result);
      r.onerror = reject;
      r.readAsDataURL(file);
    });
  $("font-file").onchange = async (e) => {
    try {
      const f = e.target.files[0];
      if (!f) return;
      if (f.size > 20 * 1024 * 1024) throw Error("字体文件不能超过 20 MB");
      const data = await fileData(f),
        key = "custom:" + crypto.randomUUID();
      await new FontFace("ValidateReader", `url(${data})`).load();
      customAssets.fonts.push({
        key,
        name: f.name.replace(/\.[^.]+$/, ""),
        data,
      });
      await browser.storage.local.set({ readerAssets: customAssets });
      document.fonts.forEach((f) => {
        if (f.family === "ImportedReader") document.fonts.delete(f);
      });
      change({ family: key });
      $("sub-sheet").close();
    } catch (err) {
      ReaderClient.error(err);
    }
    e.target.value = "";
  };
  $("theme-file").onchange = async (e) => {
    try {
      const file = e.target.files[0];
      if (!file) return;
      if (file.size > 20 * 1024 * 1024) throw Error("主题包不能超过 20 MB");
      let size = 0;
      const entries = fflate.unzipSync(
        new Uint8Array(await file.arrayBuffer()),
        {
          filter: (f) => {
            size += f.originalSize;
            if (size > 40 * 1024 * 1024) throw Error("主题解压后过大");
            return /\.(json|png|jpe?g|webp)$/i.test(f.name);
          },
        },
      );
      const name = Object.keys(entries).find((k) =>
        /(^|\/)(theme|skin|manifest)\.json$/i.test(k),
      );
      if (!name)
        throw Error("主题包缺少 theme.json / skin.json / manifest.json");
      const root = JSON.parse(new TextDecoder().decode(entries[name])),
        r = root.reader || root.readerTheme || root,
        c = r.colors || root.colors || r,
        theme = {
          ...(NativeThemes[r.base || root.base] || NativeThemes.day),
          key: "custom:" + crypto.randomUUID(),
          name: r.name || root.name || file.name,
        };
      const color = (v) =>
        /^#[0-9a-f]{8}$/i.test(v)
          ? "#" + v.slice(3) + v.slice(1, 3)
          : /^#[0-9a-f]{6}$/i.test(v)
            ? v
            : null;
      for (const k of Object.keys(NativeThemes.day)) {
        if (color(c[k])) theme[k] = color(c[k]);
      }
      const gradient = c.bgGradient || r.bgGradient;
      if (
        Array.isArray(gradient) &&
        gradient.length > 1 &&
        gradient.every(color)
      )
        theme.gradient = gradient.map(color);
      const skin = r.skin || root.skin || r,
        base = name.slice(0, name.lastIndexOf("/") + 1),
        bg = [
          skin.bgImage,
          "bg.png",
          "bg.jpg",
          "background.png",
          "background.jpg",
        ]
          .filter(Boolean)
          .map((p) => base + p)
          .find((p) => entries[p]);
      if (bg)
        theme.background = await fileData(
          new Blob([entries[bg]], {
            type: /\.png$/i.test(bg)
              ? "image/png"
              : /\.webp$/i.test(bg)
                ? "image/webp"
                : "image/jpeg",
          }),
        );
      customAssets.themes.push(theme);
      await browser.storage.local.set({ readerAssets: customAssets });
      change({ theme: theme.key });
      $("sub-sheet").close();
    } catch (err) {
      ReaderClient.error(err);
    }
    e.target.value = "";
  };
  $("enable-auto").onclick = () => {
    if (!data) {
      const url = book?.progress?.url || book?.firstUrl;
      if (url)
        ReaderClient.permission(url)
          .then((granted) => {
            if (granted) location.reload();
          })
          .catch(ReaderClient.error);
      return;
    }
    ReaderClient.permission(nextLink()?.url || data.url)
      .then((granted) => {
        permission = granted;
        updateContinuation();
        if (granted) {
          refreshCatalog();
          maybeNext();
        }
      })
      .catch(ReaderClient.error);
  };
  $("load-next").onclick = () => {
    if (!permission && book?.kind !== "local")
      ReaderClient.permission(nextLink()?.url || data.url).then((granted) => {
        permission = granted;
        if (granted) nextChapter();
      });
    else nextChapter();
  };
  $("render-load").onclick = () => nextChapter(true);
  $("add-book").onclick = async () => {
    try {
      if (bookId) {
        ReaderClient.shelf();
        return;
      }
      book = await ReaderStore.add(data);
      bookId = book.id;
      bookStyle = book.readerStyle;
      prefs = ReaderTools.preferences(sharedPrefs, bookStyle);
      apply();
      for (const p of pages) {
        p.cacheEpoch = book.cacheEpoch || 0;
        await ReaderStore.cache(bookId, p);
      }
      await save();
      history.replaceState(null, "", "reader.html?book=" + bookId);
      $("add-book").textContent = "已入书架";
    } catch (e) {
      ReaderClient.error(e);
    }
  };
  $("fetch-toc").onclick = () => {
    const url = data?.tocUrl || book?.url;
    if (!url) return;
    ReaderClient.permission(url)
      .then(async (granted) => {
        if (!granted) return;
        permission = true;
        const source = book?.sourceConfig || data?.sourceConfig;
        const chapters = source
          ? await ReaderClient.call("sourceToc", { source, book: book || data })
          : await ReaderClient.call("toc", { url, refresh: true });
        if (bookId)
          book = await ReaderStore.patch(bookId, { chapters, catalog: true });
        else data.chapters = chapters;
        buildToc();
        updateContinuation();
      })
      .catch(ReaderClient.error);
  };
  $("original").onclick = async () => {
    await save();
    if (sourceTabId != null)
      try {
        await browser.tabs.update(sourceTabId, { active: true });
        return;
      } catch {}
    if (/^https?:/.test(data?.url || ""))
      await browser.tabs.create({
        url: activeSection()?.dataset.url || data.url,
      });
  };
  $("forget").onclick = async () => {
    if (bookId)
      await ReaderStore.patch(bookId, {
        progress: { url: data.url, ratio: 0 },
      });
    scrollTo(0, 0);
    page = 0;
    showPage();
    ReaderClient.error("已回到章节开头");
  };
  let lastAutoTurn = 0;
  function auto(start) {
    clearInterval(autoTimer);
    $("auto-hud").hidden = !start;
    if (!start) return;
    menu(false);
    autoPaused = false;
    $("auto-pause").firstElementChild.className = "icon pause";
    lastAutoTurn = Date.now();
    autoTimer = setInterval(() => {
      if (
        document.hidden ||
        autoPaused ||
        document.querySelector("dialog[open]")
      )
        return;
      if (paged()) {
        if (Date.now() - lastAutoTurn >= 8000 / autoSpeed) {
          lastAutoTurn = Date.now();
          turn(prefs.mode !== "rtl");
        }
      } else scrollBy(0, autoSpeed * 1.2);
      maybeNext();
    }, 40);
  }
  $("auto-start").onclick = () => auto(true);
  $("auto-close").onclick = () => auto(false);
  $("auto-pause").onclick = () => {
    autoPaused = !autoPaused;
    $("auto-pause").firstElementChild.className =
      "icon " + (autoPaused ? "play" : "pause");
  };
  for (const [id, delta] of [
    ["auto-up", 0.5],
    ["auto-down", -0.5],
  ])
    $(id).onclick = () => {
      autoSpeed = Math.max(
        0.5,
        Math.min(5, Math.round((autoSpeed + delta) * 10) / 10),
      );
      $("auto-speed").value = autoSpeed.toFixed(1) + "x";
    };
  let touch,
    suppressTap = 0;
  $("top").addEventListener("pointerdown", (e) => {
    touch = { x: e.clientX, y: e.clientY };
  });
  $("top").addEventListener("pointerup", (e) => {
    if (!touch) return;
    const dx = e.clientX - touch.x,
      dy = e.clientY - touch.y;
    touch = null;
    if (Math.hypot(dx, dy) > 12) {
      suppressTap = Date.now() + 400;
      if (paged() && Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) {
        document.body.dataset.turn = "true";
        turn(dx < 0);
        setTimeout(() => delete document.body.dataset.turn, 200);
      }
    }
  });
  article.addEventListener("keydown", (e) => {
    if (e.target.matches("img.epub-image") && ["Enter", " "].includes(e.key)) {
      e.preventDefault();
      ReaderPictures.open(e.target);
    }
  });
  $("top").addEventListener("click", (e) => {
    if (e.target.matches("img.epub-image")) {
      e.preventDefault();
      if (Date.now() >= suppressTap) {
        if (ReaderPictures.hit(e.target, e.clientX, e.clientY))
          ReaderPictures.open(e.target);
        else menu();
      }
      return;
    }
    if (
      Date.now() < suppressTap ||
      e.target.closest("button,a,input") ||
      getSelection()?.toString()
    )
      return;
    if (!$("find-bar").hidden) {
      $("find-bar").hidden = true;
      return;
    }
    if (!$("auto-hud").hidden) {
      autoPaused = !autoPaused;
      return;
    }
    if (
      prefs.tapSide &&
      !menuOpen &&
      (e.clientX < innerWidth * 0.28 || e.clientX > innerWidth * 0.72)
    ) {
      turn(e.clientX > innerWidth * 0.5);
      return;
    }
    menu();
  });
  addEventListener("keydown", (e) => {
    if (e.target.matches("input,textarea,select") || e.target.closest("dialog"))
      return;
    if (e.key === "Escape") {
      menu(false);
      $("find-bar").hidden = true;
      auto(false);
    }
    if (["ArrowRight", "PageDown", "ArrowLeft", "PageUp"].includes(e.key)) {
      e.preventDefault();
      turn(["ArrowRight", "PageDown"].includes(e.key));
    }
  });
  let findQuery = "",
    findUrl = "",
    findOffset = -1;
  $("text-search").onclick = () => {
    menu(false);
    $("find-bar").hidden = false;
    $("find-input").focus();
  };
  $("find-close").onclick = () => {
    $("find-bar").hidden = true;
    article
      .querySelectorAll("mark")
      .forEach((m) => m.replaceWith(m.textContent));
    article.normalize();
  };
  $("find-bar").onsubmit = async (e) => {
    e.preventDefault();
    try {
      const query = $("find-input").value.trim();
      if (!query) return;
      article
        .querySelectorAll("mark")
        .forEach((m) => m.replaceWith(m.textContent));
      article.normalize();
      const chapters = book?.spine || chapterList(),
        start = chapters.findIndex(
          (c) => c.url === activeSection()?.dataset.url,
        ),
        ordered = [
          ...chapters.slice(Math.max(0, start)),
          ...chapters.slice(0, Math.max(0, start)),
        ];
      if (query !== findQuery) {
        findUrl = "";
        findOffset = -1;
        findQuery = query;
      }
      let found = false;
      for (const chapter of ordered) {
        let section = Array.from(article.children).find(
            (s) => s.dataset.url === chapter.url,
          ),
          detached;
        if (!section) {
          const cached = bookId
            ? await ReaderStore.cached(bookId, chapter.url)
            : null;
          if (!cached) continue;
          detached = document.createElement("section");
          detached.append(
            FindReaderCore.content(cached.content, cached.url, DOMPurify),
          );
          section = detached;
        }
        const walker = document.createTreeWalker(section, NodeFilter.SHOW_TEXT);
        let node,
          offset = 0;
        while ((node = walker.nextNode())) {
          const text = node.textContent;
          let at = text.indexOf(query);
          while (at >= 0) {
            if (chapter.url !== findUrl || offset + at > findOffset) {
              if (detached) {
                await browser.storage.session.set({
                  pendingFind: { bookId, url: chapter.url, query },
                });
                await openChapter(chapter.url);
                return;
              }
              const range = document.createRange();
              range.setStart(node, at);
              range.setEnd(node, at + query.length);
              const mark = document.createElement("mark");
              range.surroundContents(mark);
              findUrl = chapter.url;
              findOffset = offset + at;
              if (paged()) {
                page = Math.floor(
                  (mark.getBoundingClientRect().left -
                    $("reading-window").getBoundingClientRect().left +
                    page * stride()) /
                    stride(),
                );
                showPage();
              } else {
                mark.scrollIntoView({ block: "center" });
              }
              found = true;
              break;
            }
            at = text.indexOf(query, at + query.length);
          }
          if (found) break;
          offset += text.length;
        }
        if (found) break;
      }
      if (!found) {
        findUrl = "";
        findOffset = -1;
        ReaderClient.error(
          "已查找到末尾，再点一次从头查找；在线书籍仅查找已缓存正文",
        );
      }
    } catch (err) {
      ReaderClient.error(err);
    }
  };
  const clock = () => {
    $("clock").textContent = new Date().toLocaleTimeString("zh-CN", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    });
  };
  clock();
  const clockTimer = setInterval(clock, 30000);
  if (navigator.getBattery)
    navigator
      .getBattery()
      .then((b) => {
        const update = () => {
          $("battery").hidden = false;
          $("battery").firstElementChild.style.width =
            Math.round(b.level * 100) + "%";
          $("battery").title = Math.round(b.level * 100) + "%";
        };
        update();
        b.addEventListener("levelchange", update);
      })
      .catch(() => {});
  addEventListener("visibilitychange", () => {
    if (!document.hidden) keepAwake();
  });
  addEventListener(
    "scroll",
    () => {
      progress();
      maybeNext();
      clearTimeout(saveTimer);
      saveTimer = setTimeout(() => save().catch(() => {}), 600);
    },
    { passive: true },
  );
  addEventListener("resize", () => apply());
  addEventListener("pagehide", (event) => {
    save().catch(() => {});
    clearInterval(autoTimer);
    clearInterval(clockTimer);
    if (!event.persisted) ReaderPictures.release(article);
    wakeLock?.release();
  });
  document.querySelector(".brand").onclick = async (event) => {
    event.preventDefault();
    await save().catch(() => {});
    await preferenceWrites.catch(() => {});
    ReaderClient.shelf();
  };
  try {
    let saved;
    if (bookId) {
      book = await ReaderStore.get(bookId);
      if (!book) throw Error("这本书已移除");
      bookStyle = book.readerStyle;
      prefs = ReaderTools.preferences(sharedPrefs, bookStyle);
      const url = params.get("chapter") || book.progress?.url || book.firstUrl;
      data = await ReaderStore.cached(bookId, url);
      if (!data) data = await ReaderClient.call("load", { url, bookId });
      saved = params.has("chapter") ? null : book.progress;
      $("add-book").textContent = "书架";
    } else {
      data = (await browser.storage.session.get("article:" + token))[
        "article:" + token
      ];
      if (!data) throw Error("请从书架或网页重新打开本书");
      sourceTabId = data.sourceTabId;
      const current = await browser.tabs.getCurrent();
      await browser.storage.session.set({
        ["article:" + token]: { ...data, readerTabId: current.id },
      });
      saved = (
        await browser.storage.local.get(
          "progress:" + (await ReaderStore.hash(data.url)),
        )
      )["progress:" + (await ReaderStore.hash(data.url))];
    }
    if (data.error || !data.content) throw Error(data.error || "正文为空");
    permission =
      book?.kind === "local" || (await ReaderClient.permitted(data.url));
    $("title").textContent = book?.title || data.bookTitle || data.title;
    document.title = $("title").textContent + " · 觅览";
    $("drawer-title").textContent = $("title").textContent;
    $("drawer-cover").textContent = $("title").textContent.slice(0, 10);
    if (/^data:image\//.test(book?.cover || "")) {
      const img = document.createElement("img");
      img.src = book.cover;
      img.alt = "";
      $("drawer-cover").replaceChildren(img);
    }
    $("toc-kind").textContent =
      book?.kind === "local" ? "本地书籍" : "章节目录";
    $("fetch-toc").hidden = book?.kind === "local";
    $("original").hidden = book?.kind === "local";
    apply(false);
    append(data);
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        if (
          book?.illustrated &&
          params.get("chapter") &&
          sessionStorage.getItem("epubPrevious") === data.url
        ) {
          sessionStorage.removeItem("epubPrevious");
          page = pageCount() - 1;
          showPage();
        } else restore(saved);
        ready = true;
        progress();
        keepAwake();
        bookmarks.restorePending().catch(ReaderClient.error);
        refreshCatalog();
        maybeNext();
        browser.storage.session
          .get("pendingFind")
          .then(async ({ pendingFind: f }) => {
            if (f && f.bookId === bookId && f.url === data.url) {
              await browser.storage.session.remove("pendingFind");
              $("find-input").value = f.query;
              $("find-bar").hidden = false;
              $("find-bar").requestSubmit();
            }
          });
      }),
    );
  } catch (e) {
    $("title").textContent = "暂时无法打开";
    $("error").textContent = e.message;
    $("error").hidden = false;
    menu(true);
    if (book?.kind === "web") {
      $("enable-auto").hidden = false;
      $("enable-auto").textContent = "允许访问并重试";
    }
  }
})();
