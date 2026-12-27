"use strict";
globalThis.ReaderStore = (() => {
  let database;
  const request = (req) =>
    new Promise((resolve, reject) => {
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  async function db() {
    if (!database)
      database = new Promise((resolve, reject) => {
        const r = indexedDB.open("findreader-library", 1);
        r.onupgradeneeded = () => {
          r.result.createObjectStore("books", { keyPath: "id" });
          const chapters = r.result.createObjectStore("chapters", {
            keyPath: "key",
          });
          chapters.createIndex("bookId", "bookId");
        };
        r.onsuccess = () => resolve(r.result);
        r.onerror = () => reject(r.error);
      });
    return database;
  }
  async function transaction(stores, operation) {
    const d = await db(),
      tx = d.transaction(stores, "readwrite");
    const complete = new Promise((resolve, reject) => {
      tx.oncomplete = resolve;
      tx.onabort = () => reject(tx.error || new Error("保存失败"));
      tx.onerror = () => reject(tx.error);
    });
    let result;
    try {
      result = await operation(tx);
    } catch (e) {
      tx.abort();
      await complete.catch(() => {});
      throw e;
    }
    await complete;
    return result;
  }
  async function hash(value) {
    const bytes = await crypto.subtle.digest(
      "SHA-256",
      typeof value === "string" ? new TextEncoder().encode(value) : value,
    );
    return Array.from(new Uint8Array(bytes), (b) =>
      b.toString(16).padStart(2, "0"),
    )
      .join("")
      .slice(0, 32);
  }
  async function get(id) {
    return request(
      (await db()).transaction("books").objectStore("books").get(id),
    );
  }
  async function all() {
    return (
      await request(
        (await db()).transaction("books").objectStore("books").getAll(),
      )
    ).sort((a, b) => (b.updated || 0) - (a.updated || 0));
  }
  async function patch(id, values) {
    return transaction(["books"], async (tx) => {
      const store = tx.objectStore("books"),
        b = await request(store.get(id));
      if (!b) throw Error("书籍已移除");
      Object.assign(b, values);
      store.put(b);
      return b;
    });
  }
  async function cached(id, url) {
    const tx = (await db()).transaction(["books", "chapters"]);
    // Read legacy chapter records and the current generation atomically. A
    // later cache clear must invalidate navigation refreshes of old records too.
    const [book, chapter] = await Promise.all([
      request(tx.objectStore("books").get(id)),
      request(tx.objectStore("chapters").get(id + "|" + url)),
    ]);
    return book && chapter
      ? { ...chapter, cacheEpoch: chapter.cacheEpoch ?? book.cacheEpoch ?? 0 }
      : undefined;
  }
  async function cache(id, article, epoch = article.cacheEpoch) {
    return transaction(["books", "chapters"], async (tx) => {
      const books = tx.objectStore("books"),
        book = await request(books.get(id));
      if (!book) throw Error("书籍已移除");
      if (epoch !== undefined && epoch !== (book.cacheEpoch || 0))
        throw Error("缓存已清除，请重新打开章节");
      tx.objectStore("chapters").put({
        ...article,
        cacheEpoch: book.cacheEpoch || 0,
        key: id + "|" + article.url,
        bookId: id,
      });
      if (!book.catalog && !book.chapters.some((c) => c.url === article.url))
        book.chapters.push({ title: article.title, url: article.url });
      book.cachedUrls = [...new Set([...(book.cachedUrls || []), article.url])];
      books.put(book);
      return book;
    });
  }
  async function add(article) {
    const id = await hash(article.bookUrl || article.url),
      existing = await get(id);
    if (existing) {
      await cache(id, article, existing.cacheEpoch || 0);
      return get(id);
    }
    const book = {
      id,
      title: article.bookTitle || article.title,
      author: article.byline || "",
      kind: "web",
      catalog: Boolean(article.chapters?.length),
      url: article.bookUrl || article.url,
      firstUrl: article.url,
      source: article.site,
      added: Date.now(),
      updated: Date.now(),
      chapters: article.chapters?.length
        ? article.chapters
        : [{ title: article.title, url: article.url }],
      cachedUrls: [],
      progress: { url: article.url, ratio: 0 },
      sourceConfig: article.sourceConfig || null,
      cacheEpoch: crypto.randomUUID(),
      bookRequest: article.bookRequest,
      tocUrl: article.tocUrl,
      tocRequest: article.tocRequest,
    };
    await transaction(["books"], (tx) => tx.objectStore("books").put(book));
    await cache(id, article, book.cacheEpoch);
    return get(id);
  }
  async function importBook(book, chapters) {
    book.cacheEpoch ||= crypto.randomUUID();
    await transaction(["books", "chapters"], async (tx) => {
      const existing = await request(tx.objectStore("books").get(book.id));
      if (existing) {
        const incoming = book;
        book = { ...incoming, ...existing };
        if (incoming.epubRevision) {
          // Import identity is the hash of the original EPUB. Keep user fields
          // while replacing stale navigation, even for earlier illustrated books.
          const previous = existing.spine || existing.chapters;
          const pages = incoming.spine || incoming.chapters;
          const textOnly =
            !existing.illustrated &&
            incoming.illustrated &&
            previous.length !== pages.length;
          const targets = textOnly ? pages.filter((c) => !c.gallery) : pages;
          const urls = new Map(
            previous.map((c, i) => [c.url, targets[i]?.url]),
          );
          const byUrl = new Map(chapters.map((c) => [c.url, c]));
          const move = (a) => {
            if (!a) return a;
            const next = { ...a, url: urls.get(a.url) || a.url };
            const part = byUrl.get(next.url);
            if (
              !existing.illustrated &&
              part?.pictures &&
              !part.gallery &&
              next.index > 0
            ) {
              // Old anchor indices counted text blocks only. The reader adds
              // one synthetic heading slot and now also counts each picture.
              const template = document.createElement("template");
              template.innerHTML = part.content;
              const heading = template.content.querySelector("h1,h2,h3");
              if (
                !part.continuation &&
                heading?.textContent.trim() === part.title &&
                !heading.querySelector("[data-epub-picture]")
              )
                heading.remove();
              const nodes = template.content.querySelectorAll(
                "p,h2,h3,h4,li,pre,span[data-epub-picture]",
              );
              for (let i = 0; i < nodes.length && i + 1 <= next.index; i++) {
                if (nodes[i].hasAttribute("data-epub-picture")) next.index++;
              }
            }
            return next;
          };
          book.chapters = incoming.chapters;
          book.spine = incoming.spine;
          book.firstUrl = incoming.firstUrl;
          book.illustrated = incoming.illustrated;
          book.epubRevision = incoming.epubRevision;
          book.progress = move(existing.progress);
          book.bookmarks = existing.bookmarks?.map((m) => ({
            ...m,
            anchor: move(m.anchor),
          }));
        }
      }
      tx.objectStore("books").put(book);
      for (const chapter of chapters)
        tx.objectStore("chapters").put({
          ...chapter,
          key: book.id + "|" + chapter.url,
          bookId: book.id,
        });
    });
    return book;
  }
  async function addRemote(detail) {
    const id = await hash(detail.bookUrl);
    const existing = await get(id);
    if (existing) return existing;
    const book = {
      id,
      title: detail.bookTitle,
      author: detail.byline || "",
      kind: "web",
      catalog: true,
      url: detail.bookUrl,
      firstUrl: detail.url,
      source: detail.site,
      sourceConfig: detail.sourceConfig,
      cacheEpoch: crypto.randomUUID(),
      bookRequest: detail.bookRequest,
      tocUrl: detail.tocUrl,
      tocRequest: detail.tocRequest,
      chapters: detail.chapters,
      cachedUrls: [],
      progress: { url: detail.url, ratio: 0 },
      added: Date.now(),
      updated: Date.now(),
    };
    await transaction(["books"], (tx) => tx.objectStore("books").put(book));
    return book;
  }
  async function remove(id) {
    await transaction(["books", "chapters"], async (tx) => {
      tx.objectStore("books").delete(id);
      const store = tx.objectStore("chapters");
      const keys = await request(store.index("bookId").getAllKeys(id));
      keys.forEach((key) => store.delete(key));
    });
  }
  async function clearCache(id) {
    await transaction(["books", "chapters"], async (tx) => {
      const books = tx.objectStore("books"),
        book = await request(books.get(id));
      if (!book || book.kind !== "web") return;
      const store = tx.objectStore("chapters");
      const keys = await request(store.index("bookId").getAllKeys(id));
      keys.forEach((k) => store.delete(k));
      book.cachedUrls = [];
      book.cacheEpoch = crypto.randomUUID();
      book.download = null;
      books.put(book);
    });
  }
  async function saveBookmark(id, input) {
    return transaction(["books"], async (tx) => {
      const store = tx.objectStore("books"),
        book = await request(store.get(id));
      if (!book) throw Error("先加入书架，再保存书签");
      if (!input.anchor?.url) throw Error("书签缺少章节位置");
      const marks = book.bookmarks || [],
        old = marks.find((m) => m.id === input.id);
      if (!old && marks.length >= 500) throw Error("每本书最多保存 500 个书签");
      const anchor = {};
      for (const key of [
        "index",
        "charOffset",
        "lineOffset",
        "fraction",
        "ratio",
      ])
        if (Number.isFinite(input.anchor[key]))
          anchor[key] = Math.max(0, input.anchor[key]);
      anchor.url = String(input.anchor.url);
      const mark = {
        id: old?.id || crypto.randomUUID(),
        anchor,
        title: String(input.title || "书签").slice(0, 300),
        quote: String(input.quote || "").slice(0, 2000),
        note: String(input.note || "").slice(0, 1000),
        created: old?.created || Date.now(),
        updated: Date.now(),
      };
      book.bookmarks = [...marks.filter((m) => m.id !== mark.id), mark];
      store.put(book);
      return mark;
    });
  }
  async function removeBookmark(id, markId) {
    return transaction(["books"], async (tx) => {
      const store = tx.objectStore("books"),
        book = await request(store.get(id));
      if (!book) return;
      book.bookmarks = (book.bookmarks || []).filter((m) => m.id !== markId);
      store.put(book);
    });
  }
  return {
    hash,
    get,
    all,
    patch,
    cached,
    cache,
    add,
    addRemote,
    importBook,
    remove,
    clearCache,
    saveBookmark,
    removeBookmark,
  };
})();
