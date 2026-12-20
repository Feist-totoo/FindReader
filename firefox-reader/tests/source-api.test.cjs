const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { JSDOM } = require("jsdom");
const root = path.join(__dirname, "../src");
function setup() {
  const w = new JSDOM("", {
    url: "https://example.org",
    runScripts: "outside-only",
  }).window;
  w.TextEncoder = TextEncoder;
  for (const file of [
    "source-format.js",
    "source-rules.js",
    "navigation.js",
    "source-engine.js",
    "extractor-function.js",
  ])
    w.eval(
      fs.readFileSync(path.join(root, file), "utf8") +
        (file === "navigation.js"
          ? ";globalThis.FindReaderNavigation=FindReaderNavigation;"
          : ""),
    );
  return w;
}
const source = {
  bookSourceName: "接口测试",
  bookSourceUrl: "https://example.org",
  enabled: true,
  header: JSON.stringify({ "X-Source": "fixture" }),
  searchUrl:
    '/search, {"method":"POST","body":"q={{key}}&page={{page}}","headers":{"X-Stage":"search"}}',
  ruleSearch: {
    bookList: "class.books@tag.li",
    name: "a@text##^书名：##",
    bookUrl: "a@href",
    author: "small@text",
    intro: ".intro@text",
    coverUrl: "img@src",
    kind: ".kind@text",
  },
  ruleBookInfo: {
    name: "h1@text",
    author: ".author@text",
    intro: "#intro@text",
    tocUrl: "#toc@href",
  },
  ruleToc: {
    chapterList: "#list@li",
    chapterName: "a@text",
    chapterUrl: "a@href",
    isVolume: "data-volume",
    nextTocUrl: ".pages a@href",
  },
  ruleContent: {
    title: "h1@text",
    content: "#content@text",
    replaceRegex: "删除这一行##",
    nextContentUrl: ".continue@href",
  },
};
function fixture() {
  const pages = {
    "/search":
      '<ul class="books"><li><a href="/book">书名：山间来信</a><small>林间</small><img src="/cover.png"><span class="kind">原创</span><p class="intro">简介</p></li></ul>',
    "/book":
      '<h1>山间来信</h1><span class="author">林间</span><p id="intro">原创测试书</p><a id="toc" href="/toc/1">目录</a>',
    "/toc/1":
      '<ul id="list"><li data-volume="true"><a href="/volume">第一卷</a></li><li><a href="/c1">第一章</a></li></ul><nav class="pages"><a href="/toc/2">2</a><a href="/toc/3">3</a></nav>',
    "/toc/2":
      '<ul id="list"><li><a href="/c1">第一章</a></li><li><a href="/c2">第二章</a></li></ul><nav class="pages"><a href="/toc/1">1</a></nav>',
    "/toc/3": '<ul id="list"><li><a href="/c3">第三章</a></li></ul>',
    "/c1":
      '<h1>第一章</h1><div id="content"><p>窗外的第一束光。</p><p>删除这一行</p></div><a class="continue" href="/c1_2">后半章</a>',
    "/c1_2":
      '<h1>第一章（续）</h1><div id="content">他收到一封来信。</div><a class="continue" href="/c2">下一章</a>',
    "/c2": '<h1>第二章</h1><div id="content">夜色降临。</div>',
  };
  const calls = [];
  const fetchPage = async (url, options) => {
    calls.push({ url, options });
    const html = pages[new URL(url).pathname];
    if (html == null) throw Error("fixture missing: " + url);
    return { url, html };
  };
  return { pages, calls, fetchPage };
}

test("Legado stringified groups, booleans, aliases and unknown fields round-trip without changing input", () => {
  const F = setup().ReaderSourceFormat;
  const raw = {
    ...source,
    enabled: "false",
    ruleSearch: JSON.stringify(source.ruleSearch),
    ruleSearchName: "h2@text",
    extra: { untouched: 1 },
  };
  const normalized = F.normalize(raw);
  assert.equal(normalized.enable, false);
  assert.equal(normalized.ruleSearchName, "h2@text");
  assert.equal(normalized.ruleSearchNoteUrl, "a@href");
  assert.equal(normalized.headers["X-Source"], "fixture");
  assert.equal(normalized.extra.untouched, 1);
  assert.equal(typeof raw.ruleSearch, "string");
  assert.equal(F.normalize({ ...source, ruleToc: "  " }).ruleChapterList, "");
  assert.equal(F.normalize({ ...source, enabled: " False " }).enable, false);
});
test("import merges by normalized URL, retains old sources, reports invalid entries and script fields", () => {
  const F = setup().ReaderSourceFormat;
  const previous = [
    {
      ...source,
      bookSourceUrl: "https://kept.example",
      bookSourceName: "保留",
    },
    source,
  ];
  const report = F.importJSON(
    "\uFEFF" +
      JSON.stringify({
        sources: [
          {
            ...source,
            bookSourceName: "更新",
            ruleContent: { content: "@js:result" },
          },
          { bookSourceName: "坏源" },
        ],
      }),
    previous,
  );
  assert.equal(report.sources.length, 2);
  assert.equal(report.sources[0].bookSourceName, "保留");
  assert.equal(report.sources[1].bookSourceName, "更新");
  assert.equal(report.imported, 1);
  assert.equal(report.errors.length, 1);
  assert.ok(report.warnings.some((d) => d.field === "ruleContent.content"));
});
test("request builder handles POST form, page offset, case-insensitive headers and JSON escaping", () => {
  const F = setup().ReaderSourceFormat,
    s = F.normalize(source);
  const req = F.prepare(s, s.ruleSearchUrl, { key: "中文 &?#", page: 2 });
  assert.equal(req.url, "https://example.org/search");
  assert.equal(
    req.options.body,
    "q=" + encodeURIComponent("中文 &?#") + "&page=2",
  );
  assert.equal(req.options.headers["x-source"], "fixture");
  assert.equal(req.options.headers["x-stage"], "search");
  const json = F.prepare(
    s,
    '/api,{"method":"POST","body":{"query":"{{key}}"},"headers":{"x-SOURCE":"override"}}',
    { key: '文"\\\n字' },
  );
  assert.deepEqual(JSON.parse(json.options.body), { query: '文"\\\n字' });
  assert.equal(json.options.headers["x-source"], "override");
  assert.equal(json.options.headers["content-type"], "application/json");
  assert.equal(F.prepare(s, "/a").options.charset, "");
});
test("requests reject unsupported code/options/headers and never silently use the wrong keyword encoding", () => {
  const F = setup().ReaderSourceFormat,
    s = F.normalize(source);
  for (const url of [
    "@js:result",
    '/a,{"webView":true}',
    '/a,{"method":"DELETE"}',
    '/a,{"headers":{"Cookie":"secret"}}',
    '/a?q={{key}},{"charset":"gbk"}',
  ])
    assert.throws(() => F.prepare(s, url, { key: "中文" }));
  assert.throws(
    () => F.prepare(s, "/a?q={{java.ajax('url')}}", {}),
    /模板变量/,
  );
  assert.throws(() => F.absolute("javascript:alert(1)", s.bookSourceUrl));
  assert.throws(() => F.absolute("https://user:secret@example.org"));
});
test("CSS list chains, legacy indexes, attributes with operators and replacement preserve selector semantics", () => {
  const w = setup(),
    R = w.ReaderSourceRules;
  const doc = R.parse(
    '<ul class="items"><li lang="zh-CN"><a href="/a">作者：一</a></li><li><a href="/b">作者：二</a></li></ul>',
  );
  assert.equal(R.select(doc, "@css:class.items@tag.li", true).length, 2);
  assert.equal(R.select(doc, "class.items@tag.li.1@a@text##^作者：##"), "二");
  assert.equal(R.select(doc, "li[-1]@a@href"), "/b");
  assert.equal(R.select(doc, "li[lang|=zh]@a@text"), "作者：一");
  assert.equal(R.select(doc, ".missing@text||li.0@text"), "作者：一");
  assert.equal(R.select(doc, "li.0@text&&li.1@text"), "作者：一\n作者：二");
  assert.equal(R.select(doc, "li@a", true).length, 2);
});
test("XPath list/value/scalar extraction and union operate against the selected item", () => {
  const R = setup().ReaderSourceRules;
  const doc = R.parse(
    '<ol><li><a href="/one">第一章</a></li><li><a href="/two">第二章</a></li></ol>',
  );
  const nodes = R.select(doc, "@xpath://li", true);
  assert.equal(nodes.length, 2);
  assert.equal(R.select(nodes[1], "@xpath:.//a/@href"), "/two");
  assert.equal(R.select(doc, "@xpath:count(//li)"), "2");
  assert.equal(
    R.select(doc, "@xpath://li[1]/a/text() | //li[2]/a/text()"),
    "第一章\n第二章",
  );
});
test("JSONPath quoted keys, wildcards, slices and fallback support JSON APIs without eval", () => {
  const R = setup().ReaderSourceRules,
    data = { "book.data": [{ title: "一" }, { title: "二" }] };
  assert.equal(R.select(data, "$['book.data'][1].title"), "二");
  assert.equal(R.select(data, "@json:$['book.data'][*].title"), "一\n二");
  assert.equal(R.select(data, "$.missing||$['book.data'][0:1].title"), "一");
  assert.throws(() => R.select(data, "$[?(@.id===evil())]"), /JSONPath/);
});
test("four-stage adapter searches, fetches metadata, collects all TOC pages and merges only one chapter", async () => {
  const w = setup(),
    f = fixture(),
    api = w.ReaderSource.create(source, f.fetchPage);
  const results = await api.search("来信", 2);
  assert.equal(results.books.length, 1);
  assert.equal(results.hasMore, true);
  assert.equal(results.books[0].title, "山间来信");
  assert.equal(results.books[0].cover, "https://example.org/cover.png");
  assert.ok(f.calls[0].options.body.endsWith("page=2"));
  const info = await api.getBookInfo(results.books[0]);
  assert.equal(info.byline, "林间");
  assert.equal(f.calls.length, 2, "details must not fetch chapters or catalog");
  const chapters = await api.getChapterList(info);
  assert.deepEqual(
    Array.from(chapters, (c) => c.url),
    ["/c1", "/c2", "/c3"].map((p) => "https://example.org" + p),
  );
  assert.ok(
    !f.calls.some((c) => c.url.includes("/c1")),
    "catalog must not download bodies",
  );
  const article = await api.getChapterContent(chapters[0].url, {
    ...info,
    chapters,
  });
  assert.equal(article.pagesVisited, 2);
  assert.ok(
    article.content.includes("第一束光") &&
      article.content.includes("一封来信"),
  );
  assert.ok(!article.content.includes("删除这一行"));
  assert.equal(article.next.url, "https://example.org/c2");
  assert.ok(
    !f.calls.some((c) => c.url.endsWith("/c2")),
    "next chapter remains lazy",
  );
  for (const call of f.calls)
    assert.equal(call.options.headers["x-source"], "fixture");
});
test("detail wrapper and existing source data still feed the original reader shape", async () => {
  const w = setup(),
    f = fixture();
  const result = await w.ReaderSource.detail(
    source,
    { url: "https://example.org/book", title: "旧标题" },
    f.fetchPage,
  );
  assert.equal(result.bookTitle, "山间来信");
  assert.equal(result.url, "https://example.org/c1");
  assert.equal(result.chapters.length, 3);
  assert.equal(result.tocUrl, "https://example.org/toc/1");
});
test("catalog reverses a descending source after deduplication and does not disguise partial failure", async () => {
  const w = setup(),
    f = fixture(),
    reversed = {
      ...source,
      ruleToc: { ...source.ruleToc, chapterList: "-#list@li" },
    };
  const chapters = await w.ReaderSource.getChapterList(
    reversed,
    { tocUrl: "https://example.org/toc/1" },
    f.fetchPage,
  );
  assert.equal(chapters[0].url, "https://example.org/c3");
  delete f.pages["/toc/3"];
  await assert.rejects(
    w.ReaderSource.getChapterList(
      source,
      { tocUrl: "https://example.org/toc/1" },
      f.fetchPage,
    ),
    /目录.*fixture missing/,
  );
  await assert.rejects(
    w.ReaderSource.getChapterList(
      source,
      { tocUrl: "https://example.org/book" },
      f.fetchPage,
    ),
    /目录没有匹配到章节/,
  );
});
test("continuation loops and repeated bodies fail instead of caching an incomplete chapter", async () => {
  const w = setup(),
    f = fixture(),
    book = { chapters: [{ url: "https://example.org/c1" }] };
  f.pages["/c1_2"] =
    '<div id="content">窗外的第一束光。</div><a class="continue" href="/c1">回到开头</a>';
  await assert.rejects(
    w.ReaderSource.chapter(source, book.chapters[0].url, book, f.fetchPage),
    /正文分页重复/,
  );
  f.pages["/c1_2"] =
    '<div id="content">不同的第二页。</div><a class="continue" href="/c1">回到开头</a>';
  await assert.rejects(
    w.ReaderSource.chapter(source, book.chapters[0].url, book, f.fetchPage),
    /循环链接/,
  );
});
test("per-chapter request options are replayed while navigation URLs stay valid HTTP links", async () => {
  const w = setup(),
    f = fixture();
  const request = 'https://example.org/c2,{"method":"POST","body":"chapter=2"}';
  const book = {
    chapters: [{ title: "二", url: "https://example.org/c2", request }],
  };
  const article = await w.ReaderSource.chapter(
    source,
    book.chapters[0].url,
    book,
    f.fetchPage,
  );
  assert.equal(f.calls[0].options.method, "POST");
  assert.equal(f.calls[0].options.body, "chapter=2");
  assert.equal(article.navigationState, "end");
  assert.equal(article.url, "https://example.org/c2");
});
test("errors name the source, stage and failing rule instead of reporting no results", async () => {
  const w = setup(),
    f = fixture(),
    s = {
      ...source,
      ruleSearch: { ...source.ruleSearch, bookList: "@js:java.ajax('x')" },
    };
  await assert.rejects(
    w.ReaderSource.search(s, "测试", f.fetchPage),
    /接口测试 · 搜索：ruleSearch.bookList.*脚本/,
  );
  await assert.rejects(
    w.ReaderSource.chapter(
      { ...source, ruleContent: { content: "#content@text", webJs: "result" } },
      "https://example.org/c1",
      {},
      f.fetchPage,
    ),
    /ruleContent.webJs/,
  );
});
