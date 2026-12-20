const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { JSDOM } = require("jsdom");
const { IDBFactory } = require("fake-indexeddb");
const { webcrypto } = require("node:crypto");
function setup(database = new IDBFactory()) {
  const w = new JSDOM('<div id="list"></div>', {
    url: "https://example.org",
    runScripts: "outside-only",
  }).window;
  Object.defineProperty(w, "crypto", { value: webcrypto });
  w.TextEncoder = TextEncoder;
  w.indexedDB = database;
  for (const file of [
    "library-store.js",
    "reader-core.js",
    "reading-tools.js",
    "catalogue-view.js",
    "downloads.js",
  ])
    w.eval(fs.readFileSync(path.join(__dirname, "../src", file), "utf8"));
  return w;
}
const detail = {
  bookUrl: "https://example.org/book",
  url: "https://example.org/1",
  bookTitle: "测试书",
  chapters: [1, 2, 3].map((i) => ({
    title: "第" + i + "章",
    url: "https://example.org/" + i,
  })),
};
test("book typography does not change global layout; gestures remain shared; disabling preserves the saved style", () => {
  const w = setup(),
    T = w.ReaderTools,
    global = w.FindReaderCore.settings({ fontIndex: 2, autoNext: true });
  const enabled = { enabled: true, layout: T.layout(global) };
  const next = T.changePreferences(global, enabled, {
    fontIndex: 9,
    margin: 32,
    autoNext: false,
  });
  assert.equal(next.shared.fontIndex, 2);
  assert.equal(next.effective.fontIndex, 9);
  assert.equal(next.shared.autoNext, false);
  assert.equal(
    T.preferences(next.shared, { ...next.style, enabled: false }).fontIndex,
    2,
  );
  assert.equal(T.preferences(next.shared, next.style).fontIndex, 9);
  assert.equal(
    T.changePreferences(global, null, { fontIndex: 4 }).shared.fontIndex,
    4,
  );
});
test("catalogue filters names and exact sequence numbers independently of reversed order", () => {
  const T = setup().ReaderTools,
    rows = ["第一卷 晨光", "第二卷 夜色", "第三卷 晨光"].map((title, i) => ({
      title,
      url: String(i),
    }));
  assert.equal(T.catalogue(rows, "２", true)[0].url, "1");
  assert.equal(T.catalogue(rows, "晨光", true)[0].ordinal, 3);
  assert.equal(T.catalogue(rows, "999").length, 0);
});
test("10,000 chapter picker remains bounded and locates the last/current chapter", () => {
  const w = setup(),
    el = w.document.getElementById("list"),
    view = new w.ReaderCatalogueView(el, () => {});
  view.set(
    Array.from({ length: 10000 }, (_, i) => ({
      title: "章" + i,
      url: String(i),
      ordinal: i + 1,
    })),
    "9999",
    new Set(["9999"]),
    true,
  );
  assert.ok(el.querySelectorAll("button").length < 80);
  assert.equal(el.querySelector('[aria-current="true"]').dataset.url, "9999");
  assert.equal(
    el.querySelector('[aria-current="true"] small').textContent,
    "已缓存",
  );
  view.set([], "", new Set());
  assert.match(el.textContent, /没有匹配/);
});
test("bookmark quote relocates after a paragraph is inserted and resolves repeated text near the original anchor", () => {
  const T = setup().ReaderTools;
  const mark = {
    anchor: { url: "one", index: 1, charOffset: 2 },
    quote: "晨光",
  };
  assert.equal(T.locateQuote(["前言", "旧段", "一束晨光落下"], mark).index, 2);
  assert.equal(T.locateQuote(["晨光", "一束晨光"], mark).index, 1);
  assert.equal(T.locateQuote(["新版正文"], mark).exact, false);
});
test("bookmarks survive store restart and cache clearing, update atomically with progress, and delete individually", async () => {
  const db = new IDBFactory(),
    w = setup(db),
    s = w.ReaderStore;
  const b = await s.addRemote(detail);
  const [mark] = await Promise.all([
    s.saveBookmark(b.id, {
      anchor: { url: detail.url, index: 2, charOffset: 8 },
      quote: "晨光",
      note: "想法",
    }),
    s.patch(b.id, { progress: { url: detail.url, ratio: 0.7 } }),
  ]);
  await s.clearCache(b.id);
  const resumed = await setup(db).ReaderStore.get(b.id);
  assert.equal(resumed.bookmarks[0].note, "想法");
  assert.equal(resumed.progress.ratio, 0.7);
  await s.saveBookmark(b.id, { ...mark, note: "修改" });
  assert.equal((await s.get(b.id)).bookmarks.length, 1);
  assert.equal((await s.get(b.id)).bookmarks[0].note, "修改");
  await s.removeBookmark(b.id, mark.id);
  assert.equal((await s.get(b.id)).bookmarks.length, 0);
});
test("reimporting the identical local book preserves marks, layout and progress", async () => {
  const s = setup().ReaderStore,
    book = {
      id: "same",
      kind: "local",
      title: "本地",
      chapters: [{ url: "local:1", title: "一" }],
      progress: { url: "local:1", ratio: 0 },
    };
  await s.importBook(book, [{ url: "local:1", content: "正文" }]);
  await s.saveBookmark(book.id, {
    anchor: { url: "local:1", index: 0 },
    quote: "正文",
  });
  await s.patch(book.id, {
    readerStyle: { enabled: true },
    progress: { url: "local:1", ratio: 0.5 },
  });
  await s.importBook(book, [{ url: "local:1", content: "正文" }]);
  const saved = await s.get(book.id);
  assert.equal(saved.bookmarks.length, 1);
  assert.equal(saved.readerStyle.enabled, true);
  assert.equal(saved.progress.ratio, 0.5);
});
test("cache epochs reject late writes after clearing and after removing then re-adding the same URL", async () => {
  const s = setup().ReaderStore,
    book = await s.addRemote(detail),
    article = {
      url: detail.url,
      content: "旧正文",
      cacheEpoch: book.cacheEpoch,
    };
  await s.cache(book.id, article);
  await s.clearCache(book.id);
  await assert.rejects(s.cache(book.id, article), /缓存已清除/);
  assert.equal(await s.cached(book.id, article.url), undefined);
  await s.remove(book.id);
  const replacement = await s.addRemote(detail);
  assert.notEqual(replacement.cacheEpoch, book.cacheEpoch);
  await assert.rejects(s.cache(book.id, article), /缓存已清除/);
});
test("legacy chapter records gain a generation before asynchronous navigation refresh", async () => {
  const w = setup(),
    s = w.ReaderStore,
    book = await s.addRemote(detail);
  const database = await new Promise((resolve, reject) => {
    const r = w.indexedDB.open("findreader-library", 1);
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
  await new Promise((resolve, reject) => {
    const tx = database.transaction(["books", "chapters"], "readwrite");
    const legacy = { ...book };
    delete legacy.cacheEpoch;
    tx.objectStore("books").put(legacy);
    tx.objectStore("chapters").put({
      key: book.id + "|" + detail.url,
      bookId: book.id,
      url: detail.url,
      content: "旧缓存",
    });
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
  });
  const cached = await s.cached(book.id, detail.url);
  assert.equal(cached.cacheEpoch, 0);
  await s.clearCache(book.id);
  await assert.rejects(
    s.cache(book.id, { ...cached, next: { url: "https://example.org/2" } }),
    /缓存已清除/,
  );
  assert.equal(await s.cached(book.id, detail.url), undefined);
  database.close();
});
function manager(w, store, loads, fail) {
  return w.ReaderDownloads.create({
    store,
    wait: async () => {},
    readCatalog: async () => [],
    fingerprint: (x) => x,
    load: async (url) => {
      loads.push(url);
      if (fail?.(url)) throw Error("offline");
      const i = Number(url.split("/").at(-1));
      return {
        url,
        content: "正文" + i,
        next:
          i < 3
            ? { url: "https://example.org/" + (i + 1), kind: "chapter" }
            : null,
      };
    },
    resolveNext: async () => ({ navigationState: "end", next: null }),
  });
}
test("download errors persist the exact next page and retry resumes without walking completed pages", async () => {
  const w = setup(),
    s = w.ReaderStore,
    b = await s.addRemote(detail),
    loads = [];
  const first = manager(w, s, loads, (url) => url.endsWith("/2"));
  await first.start(b.id);
  await first.settled(b.id);
  const failed = (await s.get(b.id)).download;
  assert.equal(failed.state, "error");
  assert.equal(failed.count, 1);
  assert.equal(failed.nextUrl, "https://example.org/2");
  const retried = [],
    second = manager(w, s, retried);
  await second.start(b.id);
  await second.settled(b.id);
  assert.deepEqual(retried, ["https://example.org/2", "https://example.org/3"]);
  assert.equal((await s.get(b.id)).download.count, 3);
  assert.equal((await s.get(b.id)).download.state, "done");
});
test("background restart marks orphaned downloads paused without fetching anything", async () => {
  const w = setup(),
    s = w.ReaderStore,
    b = await s.addRemote(detail),
    loads = [];
  await s.patch(b.id, {
    download: {
      version: 1,
      state: "running",
      count: 1,
      nextUrl: "https://example.org/2",
      chapterUrl: "https://example.org/2",
      seen: [detail.url],
      fingerprints: [await s.hash("正文1")],
    },
  });
  const resumed = manager(w, s, loads);
  await resumed.ready;
  assert.equal((await s.get(b.id)).download.state, "paused");
  assert.equal(loads.length, 0);
  await resumed.start(b.id);
  await resumed.settled(b.id);
  assert.equal(loads[0], "https://example.org/2");
});
test("download pause retains the completed-page checkpoint and prevents duplicate jobs", async () => {
  const w = setup(),
    s = w.ReaderStore,
    b = await s.addRemote(detail);
  let release, reached;
  const inside = new Promise((r) => (reached = r)),
    held = new Promise((r) => (release = r));
  const mgr = w.ReaderDownloads.create({
    store: s,
    wait: async () => {},
    fingerprint: (x) => x,
    load: async (url) => {
      reached();
      await held;
      return {
        url,
        content: "正文",
        next: { url: "https://example.org/2", kind: "chapter" },
      };
    },
  });
  await mgr.start(b.id);
  await inside;
  assert.equal((await mgr.start(b.id)).started, false);
  const cancelled = mgr.cancel(b.id);
  release();
  await cancelled;
  const saved = (await s.get(b.id)).download;
  assert.equal(saved.state, "paused");
  assert.equal(saved.count, 1);
  assert.equal(saved.nextUrl, "https://example.org/2");
});
test("resume retains loop evidence across interruptions", async () => {
  const w = setup(),
    s = w.ReaderStore,
    b = await s.addRemote(detail),
    loads = [];
  await s.patch(b.id, {
    download: {
      version: 1,
      state: "paused",
      count: 1,
      nextUrl: detail.url,
      seen: [detail.url],
    },
  });
  const mgr = manager(w, s, loads);
  await mgr.start(b.id);
  await mgr.settled(b.id);
  assert.equal(loads.length, 0);
  assert.match((await s.get(b.id)).download.message, /循环/);
});
