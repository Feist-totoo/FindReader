"use strict";
const inflight = new Map();
const originPattern = (url) => {
  const u = new URL(url);
  return u.protocol + "//" + u.hostname + "/*";
};
async function allowed(url) {
  if (!/^https?:\/\//i.test(url)) throw Error("不支持该链接");
  if (!(await browser.permissions.contains({ origins: [originPattern(url)] })))
    throw Error("需要访问此站点的权限，请点击“开启连续阅读”");
}
async function fetchPage(url, options = {}) {
  await allowed(url);
  const { charset: requestedCharset, ...requestOptions } = options;
  const controller = new AbortController(),
    timer = setTimeout(() => controller.abort(), 20000);
  try {
    const response = await fetch(url, {
      credentials: "include",
      ...requestOptions,
      signal: controller.signal,
    });
    await allowed(response.url);
    if (!response.ok) throw Error("网站返回 HTTP " + response.status);
    const reader = response.body.getReader(),
      chunks = [];
    let size = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > 4 * 1024 * 1024) {
        await reader.cancel();
        throw Error("网页超过 4 MB");
      }
      chunks.push(value);
    }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const part of chunks) {
      bytes.set(part, offset);
      offset += part.length;
    }
    const head = new TextDecoder().decode(bytes.slice(0, 4096));
    const charset =
      requestedCharset ||
      /charset\s*=\s*["']?([\w-]+)/i.exec(
        response.headers.get("content-type") || "",
      )?.[1] ||
      /charset\s*=\s*["']?([\w-]+)/i.exec(head)?.[1] ||
      "utf-8";
    return { html: new TextDecoder(charset).decode(bytes), url: response.url };
  } finally {
    clearTimeout(timer);
  }
}
async function rendered(url, navigationOnly = false) {
  await allowed(url);
  const tab = await browser.tabs.create({ url, active: false });
  try {
    const start = Date.now();
    let lastArticle;
    while (Date.now() - start < 20000) {
      await new Promise((r) => setTimeout(r, 750));
      const t = await browser.tabs.get(tab.id);
      if (t.status !== "complete") continue;
      await allowed(t.url || url);
      const response = await browser.scripting.executeScript({
        target: { tabId: tab.id },
        func: FindReaderExtract,
      });
      const article = response[0]?.result;
      if (article?.content || (navigationOnly && article?.chapters?.length)) {
        lastArticle = article;
        // Give delayed navigation a chance even when the body was server-rendered.
        if (
          article.next ||
          article.navigationState === "end" ||
          Date.now() - start >= 4500
        )
          return { ...article, rendered: true };
      }
    }
    if (lastArticle) return { ...lastArticle, rendered: true };
    throw Error(
      "正文尚未加载，或网站要求登录／验证。请在原网页完成后重新打开。",
    );
  } finally {
    await browser.tabs.remove(tab.id).catch(() => {});
  }
}
const catalogs = new Map();
async function readCatalog(url, refresh = false) {
  await allowed(url);
  if (refresh) catalogs.delete(url);
  if (!catalogs.has(url)) {
    if (catalogs.size >= 40) catalogs.delete(catalogs.keys().next().value);
    const promise = ReaderContinuation.catalog(url, fetchPage, (u) =>
      rendered(u, true),
    );
    catalogs.set(url, { time: Date.now(), promise });
    promise.catch(() => catalogs.delete(url));
  }
  const entry = catalogs.get(url);
  if (Date.now() - entry.time > 5 * 60 * 1000) return readCatalog(url, true);
  return entry.promise;
}
async function resolveNext(article, bookId, chapterUrl, refresh = false) {
  let book = bookId ? await ReaderStore.get(bookId) : null;
  if (article.next?.url && !refresh) return { next: article.next };
  let updated = article;
  // Old caches and page captures may predate asynchronously inserted navigation.
  if (!article.next || refresh) {
    const source = book?.sourceConfig || article.sourceConfig;
    updated = source
      ? await ReaderSource.chapter(
          source,
          article.url,
          book || article,
          fetchPage,
        )
      : await rendered(article.url);
    if (bookId)
      await ReaderStore.cache(bookId, {
        ...article,
        next: updated.next,
        navigationVersion: 2,
        navigationState: updated.navigationState,
        tocUrl: updated.tocUrl || article.tocUrl,
      });
  }
  if (updated.next?.url) return { next: updated.next, navigationState: "next" };
  let chapters = book?.catalog
    ? book.chapters
    : updated.chapters?.length
      ? updated.chapters
      : article.chapters || [];
  const toc =
    updated.tocUrl || article.tocUrl || (book?.catalog ? book.url : null);
  if (toc && (!chapters.length || refresh)) {
    const source = book?.sourceConfig || updated.sourceConfig;
    chapters = source
      ? await ReaderSource.getChapterList(source, book || updated, fetchPage)
      : await readCatalog(toc, refresh);
    if (bookId)
      book = await ReaderStore.patch(bookId, { chapters, catalog: true });
  }
  const next = ReaderContinuation.fromCatalog(chapters, updated, chapterUrl);
  const index = ReaderContinuation.chapterIndex(chapters, updated, chapterUrl);
  return {
    next,
    chapters,
    navigationState: next
      ? "next"
      : updated.navigationState === "end" ||
          (index >= 0 && index === chapters.length - 1)
        ? "end"
        : "unknown",
  };
}
async function load(url, bookId, dynamic = false) {
  if (bookId && !dynamic) {
    const cached = await ReaderStore.cached(bookId, url);
    if (cached) return cached;
  }
  const key = (bookId || "") + url + ":" + dynamic;
  if (inflight.has(key)) return inflight.get(key);
  const promise = (async () => {
    let article;
    const book = bookId ? await ReaderStore.get(bookId) : null;
    if (bookId && !book) throw Error("书籍已移除");
    if (dynamic || book?.renderMode === "browser")
      article = await rendered(url);
    else if (book?.sourceConfig)
      article = await ReaderSource.chapter(
        book.sourceConfig,
        url,
        book,
        fetchPage,
      );
    else {
      try {
        const page = await fetchPage(url);
        article = FindReaderExtract(page.html, page.url);
      } catch (error) {
        // A browser-rendered fallback also handles sites refusing background HTTP.
        if (/权限|不支持|4 MB/.test(error.message)) throw error;
      }
      if (!article?.content) article = await rendered(url);
    }
    if (!article?.content)
      throw Error(article?.error || "本页不是正文，请从目录选择章节");
    if (bookId) {
      article.cacheEpoch = book.cacheEpoch || 0;
      await ReaderStore.cache(bookId, article, article.cacheEpoch);
      if (article.rendered)
        await ReaderStore.patch(bookId, { renderMode: "browser" });
    }
    return article;
  })().finally(() => inflight.delete(key));
  inflight.set(key, promise);
  return promise;
}
async function remember(article, tabId) {
  const stored = await browser.storage.session.get(null);
  const captures = Object.entries(stored)
    .filter(([k]) => k.startsWith("article:"))
    .sort((a, b) => (a[1].created || 0) - (b[1].created || 0));
  if (captures.length >= 20)
    await browser.storage.session.remove(
      captures.slice(0, captures.length - 19).map(([k]) => k),
    );
  const token = crypto.randomUUID();
  await browser.storage.session.set({
    ["article:" + token]: {
      ...article,
      sourceTabId: tabId,
      created: Date.now(),
    },
  });
  return token;
}
browser.action.onClicked.addListener(async (tab) => {
  let token;
  if (/^https?:\/\//i.test(tab.url || ""))
    try {
      const response = await browser.scripting.executeScript({
        target: { tabId: tab.id },
        func: FindReaderExtract,
      });
      const article = response[0]?.result;
      if (article) token = await remember(article, tab.id);
    } catch {}
  await browser.tabs.create({
    url:
      browser.runtime.getURL("library.html") +
      (token ? "?capture=" + token : ""),
  });
});
const downloads = ReaderDownloads.create({
  store: ReaderStore,
  load,
  resolveNext,
  readCatalog,
  fingerprint: ReaderContinuation.fingerprint,
});
browser.runtime.onMessage.addListener((message, sender) => {
  if (
    sender.id !== browser.runtime.id ||
    !sender.url?.startsWith(browser.runtime.getURL(""))
  )
    return;
  const run = async () => {
    switch (message.type) {
      case "load":
        return load(message.url, message.bookId, message.dynamic);
      case "resolveNext":
        return resolveNext(
          message.article,
          message.bookId,
          message.chapterUrl,
          message.refresh,
        );
      case "saveProgress":
        return ReaderStore.patch(message.bookId, {
          progress: message.progress,
          updated: Date.now(),
        });
      case "searchSource":
        return ReaderSource.search(
          message.source,
          message.keyword,
          fetchPage,
          message.page,
        );
      case "searchSourcePage":
        return ReaderSource.searchPage(
          message.source,
          message.keyword,
          fetchPage,
          message.page,
        );
      case "sourceInfo":
        return ReaderSource.getBookInfo(
          message.source,
          message.result,
          fetchPage,
        );
      case "sourceToc":
        return ReaderSource.getChapterList(
          message.source,
          message.book,
          fetchPage,
        );
      case "sourceDetail":
        return ReaderSource.detail(message.source, message.result, fetchPage);
      case "sourceChapter":
        return ReaderSource.chapter(
          message.source,
          message.url,
          message.book,
          fetchPage,
        );
      case "toc": {
        return readCatalog(message.url, message.refresh);
      }
      case "download":
        return downloads.start(message.bookId);
      case "cancelDownload":
        return downloads.cancel(message.bookId);
      case "downloadStatus":
        await downloads.ready;
        return { running: downloads.running(message.bookId) };
      default:
        throw Error("未知操作");
    }
  };
  return run().then(
    (data) => ({ ok: true, data }),
    (error) => ({ ok: false, error: error.message }),
  );
});
browser.tabs.onRemoved.addListener(async (tabId) => {
  const all = await browser.storage.session.get(null);
  const keys = Object.entries(all)
    .filter(([k, v]) => k.startsWith("article:") && v.readerTabId === tabId)
    .map(([k]) => k);
  if (keys.length) await browser.storage.session.remove(keys);
});
