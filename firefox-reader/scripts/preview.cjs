// Local deterministic fixtures. No mock browser APIs; exercise the installed extension.
const http = require("node:http");
const sourceFixtures = require("./source-fixtures.cjs");
function chapter(number, next) {
  const title =
    number === 1
      ? "第一章 山间"
      : number === 2
        ? "第一章 山间（续）"
        : "第二章 来信";
  const paragraphs = Array.from(
    { length: 25 },
    (_, i) =>
      `<p>第${number}页第${i + 1}段。山间的清晨总是很安静，窗外的薄雾渐渐散开，阳光沿着书页移动。他想起很久以前的一封来信，那些没有说完的话，终于有了新的答案。我们把这一页慢慢读完，再出发。</p>`,
  ).join("");
  return (
    '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta property="og:novel:book_name" content="山间来信"><meta property="og:novel:book_url" content="/toc"><title>' +
    title +
    "</title><h1>" +
    title +
    '</h1><nav>站点导航 广告</nav><article id="chaptercontent">' +
    paragraphs +
    '</article><nav><a href="/toc">目录</a> ' +
    next +
    "</nav></html>"
  );
}
http
  .createServer((req, res) => {
    const p = new URL(req.url, "http://localhost").pathname;
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    if (sourceFixtures(req, res)) return;
    if (p === "/fixture.html")
      res.end(
        chapter(1, '<a href="/page2">下一页</a><a href="/chapter2">下一章</a>'),
      );
    else if (p === "/page2")
      res.end(chapter(2, '<a href="/chapter2">下一章</a>'));
    else if (p === "/chapter2") res.end(chapter(3, ""));
    else if (p === "/late-nav")
      res.end(
        chapter(7, '<span id="late"></span>') +
          '<script>setTimeout(()=>{let a=document.createElement("a");a.href="/page2";a.setAttribute("aria-label","下一页");a.textContent="→";document.querySelector("#late").append(a)},1800)</script>',
      );
    else if (p === "/catalog-pages") {
      const second = new URL(req.url, "http://localhost").searchParams.has(
        "page",
      );
      res.end(
        '<h1>分页目录样书</h1><div class="catalog-list">' +
          (second
            ? '<a href="/chapter2">第3章</a><a href="/last">第4章</a>'
            : '<a href="/fixture.html">第1章</a><a href="/page2">第2章</a>') +
          '</div><nav class="pagination"><a href="/catalog-pages">1</a><a href="/catalog-pages?page=2">2</a></nav>',
      );
    } else if (p === "/short-first")
      res.end(
        '<h1>短页</h1><div id="chaptercontent"><p>' +
          "原创短页，用来检查无需滑动便自动加载后续。".repeat(6) +
          '</p></div><a href="/short-second" aria-label="下一页">→</a>',
      );
    else if (p === "/short-second")
      res.end(chapter(8, "<button disabled>下一章</button>"));
    else if (p === "/unknown")
      res.end(chapter(9, "").replaceAll("/toc", "/unknown"));
    else if (p === "/last")
      res.end(chapter(10, "<button disabled>下一章</button>"));
    else if (p === "/dynamic")
      res.end(
        '<!doctype html><meta charset="utf-8"><title>动态章节</title><div id="root"></div><script>setTimeout(()=>document.getElementById("root").innerHTML=' +
          JSON.stringify(chapter(6, "")) +
          ",200)</script>",
      );
    else if (p === "/loop") res.end(chapter(4, '<a href="/loop2">下一页</a>'));
    else if (p === "/loop2") res.end(chapter(5, '<a href="/loop">下一页</a>'));
    else if (p === "/search")
      res.end(
        '<div class="book-item"><a href="/source-book"><h3>书源样书</h3></a><small>测试作者</small></div>',
      );
    else if (p === "/source-book")
      res.end(
        '<h1>书源样书</h1><p class="author">测试作者</p><p class="intro">用于完整书源流程的原创测试。</p><div id="list"><a href="/fixture.html">第一章</a><a href="/chapter2">第二章</a></div>',
      );
    else if (p === "/toc")
      res.end(
        '<div id="chapterList"><a href="/fixture.html">第一章 山间</a><a href="/chapter2">第二章 来信</a></div>',
      );
    else {
      res.writeHead(404);
      res.end("Not found");
    }
  })
  .listen(8769, "127.0.0.1", () =>
    console.log("Fixture server ready on http://127.0.0.1:8769/fixture.html"),
  );
