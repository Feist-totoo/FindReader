const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { JSDOM } = require("jsdom");
const root = path.join(__dirname, "../src");
function dom(html) {
  return new JSDOM(html, {
    url: "https://example.com/chapter/1",
    runScripts: "outside-only",
  });
}
function load(window, file) {
  return window.eval(fs.readFileSync(path.join(root, file), "utf8"));
}
function extract(html) {
  const { window } = dom(html);
  load(window, "vendor/Readability.js");
  return load(window, "extract.js");
}
const paragraphs = Array.from(
  { length: 24 },
  (_, i) =>
    `<p>第${i + 1}段。小镇沿着山脚展开，晨光从窗台洒落。他翻开那本旧书，看到一行熟悉的字迹。这里是一段足够长的原创测试文字，用来验证中文正文提取与阅读模式的显示效果。</p>`,
).join("");
test("extracts Chinese chapter without ad/navigation and leaves original untouched", () => {
  const { window } = dom(
    `<h1>山间来信</h1><nav>广告导航</nav><div id="chaptercontent">${paragraphs}<script>bad()</script><div class="ads">垃圾广告</div></div>`,
  );
  const before = window.document.body.innerHTML;
  load(window, "vendor/Readability.js");
  const result = load(window, "extract.js");
  assert.equal(result.title, "山间来信");
  assert.ok(result.content.includes("小镇"));
  assert.ok(!result.content.includes("垃圾广告"));
  assert.ok(!result.content.includes("<script"));
  assert.equal(window.document.body.innerHTML, before);
});
test("generic article falls back to Mozilla Readability", () => {
  const result = extract(`<h1>测试文章</h1><article>${paragraphs}</article>`);
  assert.ok(result.length > 1000);
  assert.match(result.content, /晨光/);
});
test("login-only and empty pages return a useful failure", () => {
  assert.match(extract("<form>请输入密码</form>").error, /登录/);
  assert.ok(extract("<h1>空页</h1>").error);
});
test("large DOM is rejected before parsing", () => {
  assert.match(extract("<span></span>".repeat(60001)).error, /页面过大/);
});
test("sanitizes executable and remote content while retaining formatting", () => {
  const { window } = dom("");
  load(window, "vendor/purify.js");
  load(window, "reader-core.js");
  const fragment = window.FindReaderCore.content(
    '<p onclick="bad()">安全<strong>正文</strong></p><img src="https://tracker/x" onerror="bad()"><iframe src="https://bad"></iframe><svg onload="bad()"/><a href="javascript:bad()">危险</a><a href="/next">下章</a>',
    "https://example.com/a",
    window.DOMPurify,
  );
  const box = window.document.createElement("div");
  box.append(fragment);
  assert.equal(
    box.querySelector("script,img,iframe,svg,[onclick],[onerror]"),
    null,
  );
  assert.ok(box.querySelector("strong"));
  assert.ok(
    !box.querySelector("a").getAttribute("href")?.startsWith("javascript:"),
  );
  assert.equal(box.querySelectorAll("a")[1].href, "https://example.com/next");
});
test("BR chapters become independent paragraphs", () => {
  const { window } = dom("");
  load(window, "vendor/purify.js");
  load(window, "reader-core.js");
  const f = window.FindReaderCore.content(
    "<div>第一段<br><br>第二段<br>第三段</div>",
    "https://example.com",
    window.DOMPurify,
  );
  assert.equal(f.querySelectorAll("p").length, 3);
});
test("preferences clamp imported values and retain valid choices", () => {
  const { window } = dom("");
  load(window, "reader-core.js");
  const s = window.FindReaderCore.settings({
    font: 1000,
    leading: -8,
    theme: "evil",
    family: "url(x)",
    width: "bad",
  });
  assert.equal(s.font, 86 * .295);
  assert.equal(s.leading, 1.6);
  assert.equal(s.theme, "day");
  assert.equal(s.margin, 24);
  assert.equal(window.FindReaderCore.settings(null).font, 62 * .295);
});
test("manifest only grants gesture-triggered local reading permissions", () => {
  const m = JSON.parse(fs.readFileSync(path.join(root, "manifest.json")));
  assert.deepEqual(m.permissions, ["activeTab", "scripting", "storage"]);
  assert.equal(m.host_permissions, undefined);
  assert.deepEqual(
    m.browser_specific_settings.gecko.data_collection_permissions.required,
    ["none"],
  );
});
test("serialized injection function is self-contained", () => {
  const { window } = dom(
    `<h1>山间来信</h1><div id="chaptercontent">${paragraphs}</div>`,
  );
  load(window, "extractor-function.js");
  const serialized = window.FindReaderExtract.toString();
  delete window.FindReaderExtract;
  const result = window.eval("(" + serialized + ")()");
  assert.equal(result.title, "山间来信");
  assert.ok(result.length > 1000);
});
