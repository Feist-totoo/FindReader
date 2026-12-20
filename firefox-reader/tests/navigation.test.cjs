const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { JSDOM } = require("jsdom");
const root = require("node:path").join(__dirname, "../src");
function setup(html = "", url = "https://example.org/ch/1.html") {
  const w = new JSDOM(html, { url, runScripts: "outside-only" }).window;
  for (const file of [
    "navigation.js",
    "continuation.js",
    "source-format.js",
    "source-rules.js",
    "source-engine.js",
    "extractor-function.js",
  ])
    w.eval(
      fs.readFileSync(root + "/" + file, "utf8") +
        (file === "navigation.js"
          ? ";globalThis.FindReaderNavigation=FindReaderNavigation;"
          : ""),
    );
  return w;
}
function nav(html, url) {
  const w = setup(html, url);
  return w.FindReaderNavigation(w.document, w.location.href);
}
const body =
  '<div id="chaptercontent">' +
  "<p>测试正文，只用于检查连续阅读，不包含任何网站作品。</p>".repeat(10) +
  "</div>";
test("head rel, aria labels, images, suffix labels and literal button destinations", () => {
  for (const html of [
    '<link rel="next" href="/p2">',
    '<a aria-label="下一页" href="/p2">➜</a>',
    '<a href="/p2"><img alt="下一页"></a>',
    '<a href="/p2">下一章：山间来信</a>',
    "<button onclick=\"location.href='/p2'\">下一页</button>",
    '<button data-url="/p2">Next page</button>',
  ])
    assert.equal(nav(html).next.url, "https://example.org/p2");
});
test("numeric active pagination and chapter select are contextual", () => {
  assert.equal(
    nav(
      '<div class="pagination"><b class="active">5</b><a href="/p6">6</a></div>',
    ).next.url,
    "https://example.org/p6",
  );
  assert.equal(nav('<div>5<a href="/ad">6</a></div>').next, null);
  const n = nav(
    '<select id="chapter"><option value="/ch/1.html">第1章</option><option value="/ch/2.html">第2章</option></select>',
  );
  assert.equal(n.next.kind, "chapter");
  assert.equal(n.chapters.length, 2);
});
test("current catalog entry is retained and inline body is not mistaken for a catalog", () => {
  const n = nav(
    body +
      '<div id="list"><a href="/ch/1.html">第一章</a><a href="/ch/2.html">第二章</a></div>',
  );
  assert.equal(n.chapters.length, 2);
  assert.equal(n.isCatalog, false);
  assert.equal(n.next, null);
});
test("catalog capture is metadata, not a fake chapter body", () => {
  const w = setup();
  const n = w.FindReaderExtract(
    '<h1>样书</h1><div id="list"><a href="/a">第一章</a><a href="/b">第二章</a></div>',
    "https://example.org/toc",
  );
  assert.equal(n.type, "catalog");
  assert.equal(n.content, undefined);
  assert.equal(n.chapters.length, 2);
});
test("hlib rp parsing is host-scoped and handles an icon-only final button", () => {
  const h =
    '<div id="content"><nav><div class="btn-group"><button onclick="rp(\'p\', 4);">上一页</button><button onclick="rp(\'p\', 6);"><svg></svg></button></div></nav></div>';
  assert.equal(
    nav(h, "https://hlib.cc/n/123?p=5").next.url,
    "https://hlib.cc/n/123?p=6",
  );
  assert.equal(nav(h, "https://example.org/n/123?p=5").next, null);
  assert.equal(
    nav(
      h.replace("rp('p', 6);", "rp('p', 6);evil()"),
      "https://hlib.cc/n/123?p=5",
    ).next,
    null,
  );
});
test("hlib series sidebar discovers a catalog without an explicit directory label", () => {
  const n = nav(
    '<div class="col-lg-3"><li class="list-group-item text-center"><a href="/s/abc">测试系列</a></li></div>',
    "https://hlib.cc/n/123",
  );
  assert.equal(n.tocUrl, "https://hlib.cc/s/abc");
  assert.equal(n.bookTitle, "测试系列");
});
test("comments, ads, hidden links, other origins and self links cannot win", () => {
  const n = nav(
    '<div class="comments"><a href="/bad">下一页</a></div><a hidden href="/bad2">下一页</a><a href="https://bad.org">下一页</a><a href="#">下一页</a>',
  );
  assert.equal(n.next, null);
  assert.equal(n.navigationState, "unknown");
  assert.equal(nav("<button disabled>下一章</button>").navigationState, "end");
});
test("catalog fallback maps an existing split-page chapter without inventing IDs", () => {
  const w = setup(),
    chapters = [
      { url: "https://m.cylmoe.com/chapter/214697/1669576.html" },
      { url: "https://m.cylmoe.com/chapter/214697/1777000.html" },
    ];
  assert.equal(
    w.ReaderContinuation.fromCatalog(chapters, {
      url: "https://m.cylmoe.com/chapter/214697/1669576_5.html",
    }).url,
    chapters[1].url,
  );
  assert.equal(
    w.ReaderContinuation.fromCatalog(chapters, {
      url: "https://m.cylmoe.com/chapter/214697/999_5.html",
    }),
    null,
  );
});
test("paginated catalog follows links, deduplicates, stops cycles and never fetches chapter bodies", async () => {
  const w = setup(),
    calls = [];
  const html = {
    "https://example.org/toc":
      '<div id="list"><a href="/a">第1章</a><a href="/b">第2章</a></div><a href="/toc?p=2">下一页</a>',
    "https://example.org/toc?p=2":
      '<div id="list"><a href="/b">第2章</a><a href="/c">第3章</a></div><a href="/toc">下一页</a>',
  };
  const chapters = await w.ReaderContinuation.catalog(
    "https://example.org/toc",
    async (url) => {
      calls.push(url);
      return { url, html: html[url] };
    },
  );
  assert.equal(chapters.length, 3);
  assert.equal(calls.length, 2);
  assert.deepEqual(
    Array.from(chapters, (c) => c.url),
    ["https://example.org/a", "https://example.org/b", "https://example.org/c"],
  );
});
test("catalog fetch failure is not reported as a complete partial list", async () => {
  const w = setup();
  let calls = 0;
  await assert.rejects(
    w.ReaderContinuation.catalog("https://example.org/toc", async (url) => {
      if (calls++) throw Error("offline");
      return {
        url,
        html: '<div id="list"><a href="/a">一</a><a href="/b">二</a></div><a href="/toc2">下一页</a>',
      };
    }),
    /offline/,
  );
});
test("markup-only differences do not defeat duplicate body detection", () => {
  const w = setup();
  assert.equal(
    w.ReaderContinuation.fingerprint("<p>相同 正文</p>"),
    w.ReaderContinuation.fingerprint("<div><span>相同正文</span></div>"),
  );
});
test("ambiguous page-like chapter URLs do not choose an arbitrary catalog entry", () => {
  const w = setup();
  const chapters = [
    { url: "https://example.org/book?p=1" },
    { url: "https://example.org/book?p=2" },
  ];
  assert.equal(
    w.ReaderContinuation.fromCatalog(chapters, {
      url: "https://example.org/book?p=3",
    }),
    null,
  );
});
test("empty content rule still honors the configured next-page rule", async () => {
  const w = setup();
  const result = await w.ReaderSource.chapter(
    { ruleContentUrlNext: ".continue@href" },
    "https://example.org/ch/1.html",
    { bookTitle: "测试" },
    async (url) => ({
      url,
      html: body + '<a class="continue" href="/p2">更多</a>',
    }),
  );
  assert.equal(result.next.url, "https://example.org/p2");
  assert.ok(result.content);
});
test("source nextTocUrl gathers all catalog pages and resolves each page base", async () => {
  const w = setup(),
    calls = [];
  const source = {
    ruleChapterList: ".entries a",
    ruleChapterName: "a@text",
    ruleChapterUrl: "a@href",
    ruleToc: { nextTocUrl: ".continue@href" },
  };
  const result = await w.ReaderSource.detail(
    source,
    { url: "https://example.org/book", title: "测试" },
    async (url) => {
      calls.push(url);
      return {
        url,
        html: url.endsWith("/book")
          ? '<div class="entries"><a href="/a">第一章</a></div><a class="continue" href="/catalog/2">更多</a>'
          : '<div class="entries"><a href="three">第二章</a></div>',
      };
    },
  );
  assert.equal(result.chapters.length, 2);
  assert.equal(result.chapters[1].url, "https://example.org/catalog/three");
  assert.equal(calls.length, 2);
});
