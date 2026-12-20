"use strict";
(async () => {
  const $ = (id) => document.getElementById(id),
    names = {
      antique: "藏書閣",
      minimal: "简约",
      gallery: "收藏馆",
      cloud: "云端",
      galaxy: "星海",
    };
  let books = [],
    style =
      (await browser.storage.local.get("shelfStyle")).shelfStyle || "cloud",
    capture,
    selected,
    poll;
  if (style === "wood") style = "antique";
  if (!names[style]) style = "cloud";
  const shelf = new NativeShelf($("books"), {
    read,
    manage,
    onPosition: (i, n, s) => {
      $("shelf-page").textContent = `${i + 1} / ${n}`;
      document.body.dataset.sky = i % 4;
      $("shelf-footer").hidden = !["minimal", "antique", "cloud"].includes(s);
      $("shelf-prev").hidden = $("shelf-next").hidden = s !== "antique";
    },
  });
  async function refresh() {
    books = (await ReaderStore.all()).sort((a, b) => a.added - b.added);
    render();
  }
  function render() {
    document.body.dataset.style = style;
    $("style-title").textContent = names[style];
    $("count").textContent = books.length + " 本";
    shelf.set(books, style);
    document
      .querySelectorAll("button[data-style]")
      .forEach((b) =>
        b.setAttribute("aria-pressed", b.dataset.style === style),
      );
  }
  async function read(book) {
    try {
      const url = book.progress?.url || book.firstUrl;
      if (
        book.kind === "web" &&
        !book.cachedUrls?.includes(url) &&
        !(await ReaderClient.permission(url))
      )
        return;
      ReaderClient.read(book.id);
    } catch (e) {
      ReaderClient.error(e);
    }
  }
  $("shelf-prev").onclick = () => shelf.navigate(-1);
  $("shelf-next").onclick = () => shelf.navigate(1);
  $("style-toggle").onclick = () => $("styles").showModal();
  document.querySelectorAll("button[data-style]").forEach(
    (b) =>
      (b.onclick = () => {
        style = b.dataset.style;
        browser.storage.local.set({ shelfStyle: style });
        $("styles").close();
        render();
        if (!matchMedia("(prefers-reduced-motion: reduce)").matches)
          $("books").animate(
            [
              { opacity: 0, transform: "scale(.95)" },
              { opacity: 1, transform: "none" },
            ],
            { duration: 300, easing: "ease-out" },
          );
      }),
  );
  $("add-toggle").onclick = () => $("add").showModal();
  document
    .querySelectorAll("[data-close]")
    .forEach((b) => (b.onclick = () => b.closest("dialog").close()));
  document.querySelectorAll("dialog").forEach((d) =>
    d.addEventListener("click", (e) => {
      if (e.target === d) {
        const r = d.getBoundingClientRect();
        if (
          e.clientX < r.left ||
          e.clientX > r.right ||
          e.clientY < r.top ||
          e.clientY > r.bottom
        )
          d.close();
      }
    }),
  );
  $("search-toggle").onclick = () => {
    $("search-panel").showModal();
    $("search").focus();
    search();
  };
  $("search-close").onclick = () => $("search-panel").close();
  function search() {
    const results = books
      .map((book) => ({
        book,
        score: NativeGeometry.score(book.title, $("search").value),
      }))
      .filter((r) => r.score !== null)
      .sort((a, b) => b.score - a.score);
    $("search-count").textContent = results.length;
    $("search-results").replaceChildren();
    for (const { book } of results) {
      const b = document.createElement("button");
      b.textContent = book.title;
      b.onclick = () => {
        $("search-panel").close();
        setTimeout(() => shelf.focus(book.id), 220);
      };
      $("search-results").append(b);
    }
  }
  $("search").oninput = search;
  $("local-import").onclick = () => $("files").click();
  $("files").onchange = async (e) => {
    try {
      $("local-import").disabled = true;
      const result = await ReaderImport.files(
        Array.from(e.target.files),
        (text) => ($("import-status").textContent = text),
      );
      if (!result.books) return;
      $("import-status").textContent =
        "已导入 " +
        result.books.length +
        " 本" +
        (result.errors.length ? "；" + result.errors.join("；") : "");
      await refresh();
    } catch (err) {
      $("import-status").textContent = err.message;
    } finally {
      $("local-import").disabled = false;
      e.target.value = "";
    }
  };
  async function manage(book) {
    selected = await ReaderStore.get(book.id);
    $("manage-title").textContent = selected.title;
    $("book-name").value = selected.title;
    for (const id of ["download", "cancel-download", "clear-cache"])
      $(id).hidden = selected.kind !== "web";
    $("manage").showModal();
    updateDownload();
    clearInterval(poll);
    poll = setInterval(updateDownload, 1400);
  }
  async function updateDownload() {
    if (!$("manage").open || !selected) {
      clearInterval(poll);
      return;
    }
    const b = await ReaderStore.get(selected.id);
    if (!b) return;
    const d = b.download;
    const active = (await ReaderClient.call("downloadStatus", { bookId: b.id }))
      .running;
    $("download").disabled = active;
    $("cancel-download").hidden = b.kind !== "web" || !active;
    $("download").textContent =
      d && ["paused", "error", "limited"].includes(d.state)
        ? "继续下载"
        : "下载全书";
    const labels = {
      running: "正在下载",
      paused: "已暂停",
      done: "已完成",
      limited: "已达单次 2000 页上限",
      error: "下载中断",
    };
    $("download-status").textContent = d
      ? (labels[d.state] || "") +
        " · " +
        (d.count || b.cachedUrls?.length || 0) +
        " 页" +
        (d.message ? " · " + d.message : "")
      : (b.cachedUrls?.length || 0) + " 页已缓存";
  }
  $("book-read").onclick = () => read(selected);
  $("rename").onclick = async () => {
    const title = $("book-name").value.trim();
    if (!title) return;
    await ReaderStore.patch(selected.id, { title });
    $("manage-title").textContent = title;
    await refresh();
    ReaderClient.error("书名已更新");
  };
  $("cover-pick").onclick = () => $("cover-file").click();
  $("cover-file").onchange = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      if (
        file.size > 2 * 1024 * 1024 ||
        !/^image\/(png|jpeg|webp)$/.test(file.type)
      )
        throw Error("请选择 2 MB 以内的 PNG／JPG／WebP");
      const cover = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });
      await ReaderStore.patch(selected.id, { cover });
      await refresh();
      ReaderClient.error("封面已更新");
    } catch (err) {
      ReaderClient.error(err);
    }
    e.target.value = "";
  };
  $("download").onclick = () => {
    ReaderClient.permission(selected.firstUrl)
      .then(async (granted) => {
        if (!granted) return;
        await ReaderClient.call("download", { bookId: selected.id });
        updateDownload();
      })
      .catch(ReaderClient.error);
  };
  $("cancel-download").onclick = () =>
    ReaderClient.call("cancelDownload", { bookId: selected.id })
      .then(updateDownload)
      .catch(ReaderClient.error);
  $("clear-cache").onclick = async () => {
    if (!confirm("清除已下载正文？书籍和阅读进度会保留。")) return;
    await ReaderClient.call("cancelDownload", { bookId: selected.id });
    await ReaderStore.clearCache(selected.id);
    await refresh();
    updateDownload();
  };
  $("remove").onclick = async () => {
    if (!confirm("将《" + selected.title + "》和缓存移出书架？")) return;
    await ReaderClient.call("cancelDownload", { bookId: selected.id });
    await ReaderStore.remove(selected.id);
    $("manage").close();
    await refresh();
  };
  const token = new URL(location.href).searchParams.get("capture");
  if (token) {
    capture = (await browser.storage.session.get("article:" + token))[
      "article:" + token
    ];
    if (capture) {
      $("capture").hidden = false;
      $("capture-title").textContent = capture.title || "当前网页";
      if (capture.type === "catalog") {
        $("capture-title").textContent =
          capture.title + " · " + capture.chapters.length + " 章";
        $("capture-read").textContent = "从首章阅读";
      } else if (capture.error || !capture.content) {
        $("capture-error").hidden = false;
        $("capture-error").textContent = capture.error || "没有识别到正文";
        $("capture-read").disabled = true;
        $("capture-add").disabled = true;
      }
    }
  }
  async function prepareCapture() {
    if (capture.type !== "catalog") return capture;
    if (!(await ReaderClient.permission(capture.url)))
      throw Error("需要站点权限才能获取全书目录");
    const chapters = await ReaderClient.call("toc", { url: capture.url });
    if (!chapters.length) throw Error("目录为空");
    const first = await ReaderClient.call("load", { url: chapters[0].url });
    return {
      ...first,
      chapters,
      bookUrl: capture.bookUrl || capture.url,
      bookTitle: capture.bookTitle || capture.title,
    };
  }
  $("capture-read").onclick = async () => {
    try {
      const article = await prepareCapture();
      await browser.storage.session.set({ ["article:" + token]: article });
      location.href = "reader.html?id=" + encodeURIComponent(token);
    } catch (e) {
      ReaderClient.error(e);
    }
  };
  $("capture-add").onclick = async () => {
    try {
      await ReaderStore.add(await prepareCapture());
      await refresh();
      $("capture-add").textContent = "已入架";
      $("capture-add").disabled = true;
    } catch (e) {
      ReaderClient.error(e);
    }
  };
  $("capture-close").onclick = () => ($("capture").hidden = true);
  let detail;
  let sources =
    (await browser.storage.local.get("sources")).sources ||
    (await fetch("book-sources.json").then((r) => r.json()));
  sources = sources.map((s) => {
    try {
      return ReaderSourceFormat.normalize(s);
    } catch (e) {
      return { ...s, enable: false, importError: e.message };
    }
  });
  let sourceSearch = null,
    searchGeneration = 0;
  function sourceDiagnostics() {
    const s = sources[Number($("source-select").value)];
    $("source-diagnostics").textContent = s
      ? s.importError ||
        ReaderSourceFormat.diagnostics(s)
          .map((d) => d.field + "：" + d.message)
          .join("\n")
      : "";
  }
  $("source-select").onchange = () => {
    searchGeneration++;
    sourceSearch = null;
    $("source-more").hidden = true;
    $("source-results").replaceChildren();
    sourceDiagnostics();
  };
  function sourceOptions() {
    $("source-select").replaceChildren();
    for (const [i, s] of sources.entries()) {
      const option = document.createElement("option");
      option.value = i;
      option.disabled = s.enable === false || s.enabled === false;
      option.textContent = s.bookSourceName || s.name || s.bookSourceUrl;
      $("source-select").append(option);
    }
    const firstEnabled = sources.findIndex(
      (s) => s.enable !== false && s.enabled !== false,
    );
    $("source-select").value = firstEnabled < 0 ? "" : String(firstEnabled);
    sourceDiagnostics();
  }
  $("source-open").onclick = () => {
    $("add").close();
    sourceOptions();
    $("sources").showModal();
  };
  $("source-import").onclick = () => $("source-file").click();
  $("source-file").onchange = async (e) => {
    try {
      const file = e.target.files[0];
      if (!file) return;
      if (file.size > 2 * 1024 * 1024) throw Error("书源文件过大");
      const report = ReaderSourceFormat.importJSON(await file.text(), sources);
      if (!report.imported)
        throw Error(
          report.errors.map((e) => e.name + "：" + e.message).join("\n"),
        );
      sources = report.sources;
      await browser.storage.local.set({ sources });
      searchGeneration++;
      sourceSearch = null;
      $("source-more").hidden = true;
      sourceOptions();
      const message =
        "已导入 " +
        report.imported +
        " 个书源" +
        (report.errors.length ? "，失败 " + report.errors.length + " 个" : "");
      ReaderClient.error(message);
      $("source-diagnostics").textContent = [
        message,
        ...report.errors.map((e) => e.name + "：" + e.message),
        ...report.warnings.map(
          (e) => e.name + " · " + e.field + "：" + e.message,
        ),
      ].join("\n");
    } catch (err) {
      ReaderClient.error(err);
    }
    e.target.value = "";
  };
  $("source-search").onsubmit = (e) => {
    e.preventDefault();
    const source = sources[Number($("source-select").value)];
    if (!source) {
      ReaderClient.error("请先导入 JSON 书源");
      return;
    }
    const keyword = $("source-keyword").value.trim();
    let request;
    try {
      request = ReaderSourceFormat.prepare(
        source,
        source.ruleSearchUrl,
        { key: keyword, page: 1 + Number(source.searchPageOffset || 0) },
        source.bookSourceUrl,
        { method: source.searchMethod || "GET", body: source.searchBody || "" },
      );
    } catch (err) {
      ReaderClient.error(err);
      return;
    }
    ReaderClient.permission(request.url)
      .then(async (granted) => {
        if (!granted) return;
        sourceSearch = {
          source,
          keyword,
          page: 0,
          generation: ++searchGeneration,
          urls: new Set(),
        };
        $("source-results").textContent = "搜索中…";
        await moreSourceResults();
      })
      .catch((e) => {
        $("source-results").textContent = e.message;
      });
  };
  async function moreSourceResults() {
    const current = sourceSearch;
    if (!current || current.loading) return;
    current.loading = true;
    $("source-more").disabled = true;
    try {
      const report = await ReaderClient.call("searchSourcePage", {
        source: current.source,
        keyword: current.keyword,
        page: current.page + 1,
      });
      if (current.generation !== searchGeneration) return;
      if (!current.page) $("source-results").replaceChildren();
      let added = 0;
      for (const result of report.books) {
        if (current.urls.has(result.url)) continue;
        current.urls.add(result.url);
        added++;
        const row = document.createElement("div");
        row.className = "source-result";
        const title = document.createElement("strong");
        title.textContent = result.title;
        const author = document.createElement("small");
        author.textContent = result.author || "";
        const button = document.createElement("button");
        button.textContent = "查看详情";
        button.onclick = () =>
          ReaderClient.permission(result.url)
            .then(async (granted) => {
              if (!granted) return;
              button.disabled = true;
              try {
                detail = await ReaderClient.call("sourceDetail", {
                  source: current.source,
                  result,
                });
                showDetail();
              } finally {
                button.disabled = false;
              }
            })
            .catch(ReaderClient.error);
        row.append(title, author, button);
        $("source-results").append(row);
      }
      current.page = report.page;
      $("source-more").hidden = !report.hasMore || !added;
      if (!current.urls.size) $("source-results").textContent = "没有结果";
    } catch (e) {
      if (current.generation === searchGeneration) {
        if (!current.page) $("source-results").textContent = e.message;
        ReaderClient.error(e);
      }
    } finally {
      current.loading = false;
      if (current.generation === searchGeneration)
        $("source-more").disabled = false;
    }
  }
  $("source-more").onclick = moreSourceResults;

  function showDetail() {
    $("detail-title").textContent = detail.bookTitle;
    $("detail-author").textContent = detail.byline || detail.site;
    $("detail-description").textContent = detail.description || "";
    $("detail-add").textContent = "加入书架";
    $("detail-chapters").replaceChildren();
    for (const chapter of detail.chapters) {
      const b = document.createElement("button");
      b.textContent = chapter.title;
      b.onclick = () => previewChapter(chapter.url);
      $("detail-chapters").append(b);
    }
    $("detail").showModal();
  }
  function previewChapter(url) {
    ReaderClient.permission(url)
      .then(async (granted) => {
        if (!granted) return;
        ReaderClient.error("正在加载正文…");
        const article = await ReaderClient.call("sourceChapter", {
          source: detail.sourceConfig,
          url,
          book: detail,
        });
        const token = crypto.randomUUID();
        await browser.storage.session.set({
          ["article:" + token]: { ...article, created: Date.now() },
        });
        location.href = "reader.html?id=" + token;
      })
      .catch(ReaderClient.error);
  }
  $("detail-read").onclick = () => previewChapter(detail.url);
  $("detail-add").onclick = async () => {
    try {
      await ReaderStore.addRemote(detail);
      $("detail-add").textContent = "已加入书架";
      await refresh();
    } catch (e) {
      ReaderClient.error(e);
    }
  };
  $("detail-original").onclick = () =>
    browser.tabs.create({ url: detail.bookUrl });
  await refresh();
  addEventListener("pageshow", () => refresh());
})();
