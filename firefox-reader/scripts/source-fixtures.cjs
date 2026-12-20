// Original, deterministic content served only on localhost for integration tests.
const seen = [];
module.exports = function sourceFixtures(req, res) {
  const url = new URL(req.url, "http://127.0.0.1:8769");
  if (!url.pathname.startsWith("/legado/")) return false;
  if (url.pathname === "/legado/requests") {
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify(seen));
    return true;
  }
  if (req.headers["x-source"] !== "legado-fixture") {
    res.writeHead(403);
    res.end("Missing source header");
    return true;
  }
  seen.push(url.pathname + url.search);
  if (url.pathname === "/legado/search") {
    if (req.method !== "POST") {
      res.writeHead(405);
      res.end();
      return true;
    }
    let body = "";
    req.on("data", (data) => {
      body += data;
    });
    req.on("end", () => {
      const params = new URLSearchParams(body);
      if (params.get("q") !== "来信 &中文") {
        res.writeHead(400);
        res.end("Encoding mismatch");
        return;
      }
      res.setHeader("Content-Type", "application/json");
      const page = Number(params.get("page"));
      res.end(
        JSON.stringify({
          items:
            page > 2
              ? []
              : [
                  {
                    title: page === 1 ? "山间来信" : "另一封来信",
                    author: "测试作者",
                    url: page === 1 ? "/legado/book" : "/legado/book2",
                  },
                ],
        }),
      );
    });
    return true;
  }
  if (url.pathname === "/legado/gbk") {
    res.setHeader("Content-Type", "text/html");
    res.end(
      Buffer.concat([
        Buffer.from('<div id="content">'),
        Buffer.from([0xd6, 0xd0, 0xce, 0xc4]),
        Buffer.from("</div>"),
      ]),
    );
    return true;
  }
  const paragraph = (n) =>
    `<p>第${n}段：这是一封来自山间的信。晨光穿过窗台，读者在书页上停留。这些文字仅用于检查扩展内的正文排版和连续加载。</p>`;
  const html = {
    "/legado/book":
      '<h1>山间来信</h1><p id="intro">书源接口的本地测试</p><a id="toc" href="/legado/toc?page=1">目录</a>',
    "/legado/ch1":
      '<h1>第一章</h1><div id="content">测试净化标记' +
      Array.from({ length: 20 }, (_, i) => paragraph(i)).join("") +
      '</div><a class="continue" href="/legado/ch1_2">下一页</a>',
    "/legado/ch1_2":
      '<h1>第一章（续）</h1><div id="content">同章分页合并成功。</div><a class="continue" href="/legado/ch2">下一章</a>',
    "/legado/ch2":
      '<h1>第二章</h1><div id="content">第二章自动接续成功。</div>',
  };
  if (url.pathname === "/legado/toc") {
    res.end(
      url.searchParams.get("page") === "1"
        ? '<ul id="list"><li><a href="/legado/ch1">第一章</a></li></ul><nav class="pages"><a href="/legado/toc?page=2">第二页目录</a></nav>'
        : '<ul id="list"><li><a href="/legado/ch1">第一章</a></li><li><a href="/legado/ch2">第二章</a></li></ul>',
    );
  } else if (html[url.pathname]) res.end(html[url.pathname]);
  else {
    res.writeHead(404);
    res.end("Unknown fixture");
  }
  return true;
};
