const { test } = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path"),
  { JSDOM } = require("jsdom"),
  { indexedDB } = require("fake-indexeddb"),
  { webcrypto } = require("node:crypto");
const root = path.join(__dirname, "../src");
function setup() {
  const { window: w } = new JSDOM("", {
    url: "https://example.org/one",
    runScripts: "outside-only",
  });
  w.indexedDB = indexedDB;
  w.Uint8Array = Uint8Array;
  Object.defineProperty(w, "crypto", { value: webcrypto });
  w.TextEncoder = TextEncoder;
  w.TextDecoder = TextDecoder;
  w.structuredClone = structuredClone;
  const load = (f) => w.eval(fs.readFileSync(path.join(root, f), "utf8"));
  load("library-store.js");
  w.eval(
    fs.readFileSync(path.join(root, "navigation.js"), "utf8") +
      ";globalThis.FindReaderNavigation=FindReaderNavigation;",
  );
  load("vendor/fflate.js");
  load("importer.js");
  load("source-format.js");
  load("source-rules.js");
  load("source-engine.js");
  return w;
}
test("navigation prioritizes continuation page over next chapter and rejects ads, cross-origin, self links", () => {
  const w = setup(),
    doc = new w.DOMParser().parseFromString(
      '<a href="/two">下一章</a><a href="/one?page=2">下一页</a><a href="/one#x" rel="next">next</a><a href="https://bad.org/a">下一页</a><div class="ads"><a href="/ad">下一页</a></div>',
      "text/html",
    );
  const nav = w.FindReaderNavigation(doc, "https://example.org/one");
  assert.equal(nav.next.url, "https://example.org/one?page=2");
  assert.equal(nav.next.kind, "page");
});
test("last chapter does not invent next URLs; catalog keeps order and removes duplicates", () => {
  const w = setup(),
    d = new w.DOMParser().parseFromString(
      '<div id="list"><a href="/a">一</a><a href="/b">二</a><a href="/a">一</a></div><a href="#">下一章</a>',
      "text/html",
    );
  const n = w.FindReaderNavigation(d, "https://example.org/toc");
  assert.equal(n.next, null);
  assert.equal(n.chapters.length, 2);
  assert.equal(n.chapters[1].title, "二");
});
test("stored shelf survives store instance and retains cache, rename, progress; removal deletes content", async () => {
  const w = setup(),
    s = w.ReaderStore,
    a = {
      url: "https://example.org/test/1",
      bookUrl: "https://example.org/test",
      title: "一",
      bookTitle: "书架测试",
      content: "<p>正文</p>",
    };
  const b = await s.add(a);
  await s.patch(b.id, {
    title: "改名",
    progress: { url: a.url, index: 3, ratio: 0.4 },
  });
  await s.cache(b.id, { ...a, url: "https://example.org/test/2", title: "二" });
  const other = setup().ReaderStore;
  assert.equal((await other.get(b.id)).title, "改名");
  assert.equal((await other.get(b.id)).cachedUrls.length, 2);
  assert.equal((await other.get(b.id)).progress.index, 3);
  await other.clearCache(b.id);
  assert.equal((await other.get(b.id)).cachedUrls.length, 0);
  assert.equal(await other.cached(b.id, a.url), undefined);
  await other.remove(b.id);
  assert.equal(await other.get(b.id), undefined);
});
test("TXT imports headings and escapes executable text; GB18030 fallback supported", async () => {
  const w = setup(),
    parsed = await w.ReaderImport.txt(
      "样章.txt",
      new TextEncoder().encode(
        "第一章 山间\n<script>hello</script>\n第二章 来信\n正文",
      ),
    );
  assert.equal(parsed.chapters.length, 2);
  assert.match(parsed.chapters[0].content, /&lt;script&gt;/);
  assert.equal(parsed.book.kind, "local");
  assert.equal(
    w.ReaderImport.decode(new Uint8Array([0xd6, 0xd0, 0xce, 0xc4])),
    "中文",
  );
});
test("EPUB follows spine order, metadata and nested relative paths", async () => {
  const w = setup(),
    enc = (s) => new TextEncoder().encode(s),
    bytes = w.fflate.zipSync({
      "META-INF/container.xml": enc(
        '<container><rootfiles><rootfile full-path="OPS/book.opf"/></rootfiles></container>',
      ),
      "OPS/book.opf": enc(
        '<package xmlns:dc="http://purl.org/dc/elements/1.1/"><metadata><dc:title>山间来信</dc:title><dc:creator>测试作者</dc:creator></metadata><manifest><item id="a" href="text/a.xhtml"/><item id="b" href="text/b.xhtml"/></manifest><spine><itemref idref="b"/><itemref idref="a"/></spine></package>',
      ),
      "OPS/text/a.xhtml": enc("<h1>甲</h1><p>第一段</p>"),
      "OPS/text/b.xhtml": enc("<h1>乙</h1><p>第二段</p>"),
    });
  const result = await w.ReaderImport.epub("book.epub", bytes);
  assert.equal(result.book.title, "山间来信");
  assert.equal(result.book.author, "测试作者");
  assert.equal(result.chapters[0].title, "乙");
  assert.equal(result.chapters[1].title, "甲");
});
test("import selection limits reject >9 files and mixed ZIP; ZIP includes nested TXT", async () => {
  const w = setup();
  await assert.rejects(
    w.ReaderImport.files(Array.from({ length: 10 }, () => ({ name: "a.txt" }))),
    /9/,
  );
  await assert.rejects(
    w.ReaderImport.files([{ name: "a.zip" }, { name: "b.txt" }]),
    /单独/,
  );
  const data = w.fflate.zipSync({
    "folder/one.txt": new TextEncoder().encode("第一章 测试\n原创正文"),
    "ignored.png": new Uint8Array([1]),
  });
  const result = await w.ReaderImport.files([
    {
      name: "all.zip",
      size: data.length,
      arrayBuffer: async () => data.buffer,
    },
  ]);
  assert.equal(result.books.length, 1);
  assert.equal(result.errors.length, 0);
  await w.ReaderStore.remove(result.books[0].id);
});
test("declarative source CSS and JSONPath work; executable rules rejected", () => {
  const w = setup(),
    d = new w.DOMParser().parseFromString(
      '<article><a href="/book">作品</a></article>',
      "text/html",
    );
  assert.equal(w.ReaderSource.select(d, "article@a@text"), "作品");
  assert.equal(
    w.ReaderSource.select({ data: { title: "作品" } }, "$.data.title"),
    "作品",
  );
  assert.throws(() => w.ReaderSource.select(d, "@js:alert(1)"), /脚本/);
});
test("catalog ordering is not polluted by continuation-page caches", async () => {
  const s = setup().ReaderStore;
  const book = await s.addRemote({
    bookUrl: "https://example.org/catalog-book",
    bookTitle: "目录测试",
    url: "https://example.org/c1",
    chapters: [
      { title: "一", url: "https://example.org/c1" },
      { title: "二", url: "https://example.org/c2" },
    ],
  });
  await s.cache(book.id, {
    title: "一（续）",
    url: "https://example.org/c1_2",
    content: "<p>分页</p>",
  });
  const saved = await s.get(book.id);
  assert.equal(saved.chapters.length, 2);
  assert.equal(saved.chapters[1].url, "https://example.org/c2");
  assert.equal(saved.cachedUrls.length, 1);
  await s.remove(book.id);
});
test("Novelia-style JSON source supports aliases, templates, catalog and paragraph arrays", async () => {
  const w = setup(),
    source = JSON.parse(
      fs.readFileSync(path.join(root, "book-sources.json"), "utf8"),
    )[1];
  const fetchPage = async (url) => ({
    url,
    html: JSON.stringify(
      url.includes("/chapter/")
        ? { gptParagraphs: ["第一段", "第二段"] }
        : url.includes("query=")
          ? {
              items: [
                {
                  titleZh: "",
                  titleJp: "春",
                  providerId: "syosetu",
                  novelId: "n1",
                },
              ],
            }
          : {
              titleZh: "春日",
              authors: [{ name: "测试作者" }],
              toc: [
                { titleZh: "第一章", chapterId: "1" },
                { titleZh: "第二章", chapterId: "2" },
              ],
            },
    ),
  });
  const result = await w.ReaderSource.search(source, "春", fetchPage);
  assert.equal(result[0].title, "春");
  assert.equal(result[0].url, "https://n.novelia.cc/api/novel/syosetu/n1");
  const detail = await w.ReaderSource.detail(source, result[0], fetchPage);
  assert.equal(detail.chapters.length, 2);
  assert.equal(detail.byline, "测试作者");
  assert.equal(
    detail.chapters[0].url,
    "https://n.novelia.cc/api/novel/syosetu/n1/chapter/1",
  );
  const article = await w.ReaderSource.chapter(
    source,
    detail.chapters[0].url,
    detail,
    fetchPage,
  );
  assert.equal(article.content, "<p>第一段</p><p>第二段</p>");
});
test("EPUB identity changes when body changes even if metadata and byte length match", async () => {
  const w = setup();
  assert.notEqual(
    await w.ReaderStore.hash(new Uint8Array([1, 2, 3])),
    await w.ReaderStore.hash(new Uint8Array([1, 2, 4])),
  );
});
