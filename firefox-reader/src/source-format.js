"use strict";
// Legado-compatible data/request boundary. No source text is evaluated as code.
globalThis.ReaderSourceFormat = (() => {
  const present = (v) => v != null && (typeof v !== "string" || v.trim() !== "");
  const bool = (v, fallback = true) =>
    !present(v)
      ? fallback
      : !["0", "false", "否"].includes(String(v).trim().toLowerCase());
  function object(value, field) {
    if (!present(value)) return {};
    if (typeof value === "string") {
      try {
        value = JSON.parse(value);
      } catch {
        throw Error(field + " 必须是 JSON 对象");
      }
    }
    if (!value || typeof value !== "object" || Array.isArray(value))
      throw Error(field + " 必须是 JSON 对象");
    return { ...value };
  }
  function absolute(value, base) {
    if (!value) return "";
    const url = new URL(value, base || undefined);
    if (!/^https?:$/.test(url.protocol) || url.username || url.password)
      throw Error("书源返回无效链接");
    url.hash = "";
    return url.href;
  }
  function normalize(input, strict = true) {
    const s = object(input, "书源");
    const alias = (to, ...from) => {
      if (!present(s[to])) s[to] = from.find(present) ?? "";
    };
    alias("bookSourceName", s.name);
    alias("bookSourceUrl", s.baseUrl, s.url);
    for (const group of [
      "ruleSearch",
      "ruleExplore",
      "ruleBookInfo",
      "ruleToc",
      "ruleContent",
    ])
      s[group] = object(s[group], group);
    const copy = (group, mapping) => {
      for (const [to, from] of Object.entries(mapping))
        alias(to, s[group][from]);
    };
    alias("ruleSearchUrl", s.searchUrl);
    copy("ruleSearch", {
      ruleSearchList: "bookList",
      ruleSearchName: "name",
      ruleSearchAuthor: "author",
      ruleSearchNoteUrl: "bookUrl",
      ruleSearchCoverUrl: "coverUrl",
      ruleSearchIntroduce: "intro",
      ruleSearchKind: "kind",
      ruleSearchLastChapter: "lastChapter",
      ruleSearchWordCount: "wordCount",
    });
    copy("ruleBookInfo", {
      ruleBookName: "name",
      ruleBookAuthor: "author",
      ruleIntroduce: "intro",
      ruleCoverUrl: "coverUrl",
      ruleTocUrl: "tocUrl",
      ruleBookKind: "kind",
      ruleBookLastChapter: "lastChapter",
      ruleBookWordCount: "wordCount",
    });
    copy("ruleToc", {
      ruleChapterList: "chapterList",
      ruleChapterName: "chapterName",
      ruleChapterUrl: "chapterUrl",
      ruleChapterUrlNext: "nextTocUrl",
    });
    copy("ruleContent", {
      ruleBookContent: "content",
      ruleContentUrlNext: "nextContentUrl",
      ruleContentTitle: "title",
      ruleContentReplace: "replaceRegex",
    });
    const hs = object(s.htmlSearch, "htmlSearch");
    for (const [to, from] of Object.entries({
      ruleSearchUrl: "url",
      ruleSearchList: "listSelector",
      ruleSearchName: "titleSelector",
      ruleSearchAuthor: "authorSelector",
      ruleSearchNoteUrl: "detailUrlSelector",
      ruleSearchCoverUrl: "coverSelector",
      searchMethod: "method",
      searchBody: "body",
      charset: "charset",
    }))
      alias(to, hs[from]);
    const hc = object(s.htmlChapters, "htmlChapters"),
      content = object(s.htmlContent, "htmlContent");
    for (const [to, from] of Object.entries({
      ruleChapterList: "listSelector",
      ruleChapterName: "nameSelector",
      ruleChapterUrl: "hrefSelector",
      ruleTocUrl: "tocUrlSelector",
      ruleChapterUrlNext: "nextPageSelector",
    }))
      alias(to, hc[from]);
    alias("ruleBookContent", content.textSelector);
    alias("ruleContentUrlNext", content.nextPageSelector);
    s.headers = {
      ...object(hs.headers, "htmlSearch.headers"),
      ...object(s.header, "header"),
      ...object(s.headers, "headers"),
    };
    s.enable = bool(present(s.enable) ? s.enable : s.enabled);
    s.enabled = s.enable;
    if (strict) {
      if (!String(s.bookSourceName).trim()) throw Error("缺少书源名称");
      if (!s.bookSourceUrl) throw Error("缺少书源地址");
    }
    if (s.bookSourceUrl) s.bookSourceUrl = absolute(s.bookSourceUrl);
    return s;
  }
  function diagnostics(source) {
    const found = [];
    function walk(value, path) {
      for (const [key, v] of Object.entries(value)) {
        const field = path ? path + "." + key : key;
        if (v && typeof v === "object") walk(v, field);
        else if (
          typeof v === "string" &&
          v.trim() &&
          (/jsLib|(?:Js|JavaScript)$|^ruleBookContentDecoder$|^ruleContentUrl$/.test(
            key,
          ) ||
            /@js\s*:|<\/?(?:web)?js>|javascript:|@(?:put|get):/i.test(v))
        )
          found.push({ field, message: "包含暂不支持的脚本或动态规则" });
      }
    }
    walk(source, "");
    if (!source.ruleSearchUrl)
      found.push({
        field: "searchUrl",
        message: "未配置搜索；可保留为详情／阅读书源",
      });
    return found;
  }
  function importJSON(text, existing = []) {
    if (new TextEncoder().encode(text).length > 2 * 1024 * 1024)
      throw Error("书源文件超过 2 MB");
    const parsed = JSON.parse(text.trim().replace(/^\uFEFF/, ""));
    const list = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed?.sources)
        ? parsed.sources
        : [parsed];
    if (!list.length || list.length > 500)
      throw Error("一次导入 1～500 个书源");
    const accepted = [],
      errors = [],
      warnings = [];
    list.forEach((raw, index) => {
      try {
        const source = normalize(raw);
        accepted.push(source);
        for (const d of diagnostics(source))
          warnings.push({ name: source.bookSourceName, ...d });
      } catch (e) {
        errors.push({
          index,
          name: raw?.bookSourceName || raw?.name || String(index + 1),
          message: e.message,
        });
      }
    });
    const merged = new Map();
    for (const s of existing) {
      try { merged.set(absolute(s.bookSourceUrl || s.baseUrl || s.url), s); }
      catch { /* An invalid old import must not prevent repairing the source list. */ }
    }
    accepted.forEach((s) => merged.set(s.bookSourceUrl, s));
    return {
      sources: Array.from(merged.values()),
      imported: accepted.length,
      errors,
      warnings,
    };
  }
  function splitURL(value) {
    if (typeof value !== "string" || !value.trim())
      throw Error("未配置请求地址");
    const match = /,\s*\{/.exec(value);
    return match
      ? {
          url: value.slice(0, match.index).trim(),
          options: object(value.slice(match.index + 1), "URL 请求参数"),
        }
      : { url: value.trim(), options: {} };
  }
  function link(value, base) {
    if (!value) return null;
    const parts = splitURL(value),
      url = absolute(parts.url, base);
    return {
      url,
      request: Object.keys(parts.options).length
        ? url + "," + JSON.stringify(parts.options)
        : url,
    };
  }
  function template(text, context, encode = false) {
    const value = String(text ?? "").replace(
      /\{\{\s*([^{}]+?)\s*\}\}|\{(keyword|page)\}|\b(searchKey|searchPage)\b/g,
      (_, expr, short, old) => {
        const key = (expr || short || old).trim();
        const name =
          { keyword: "key", searchKey: "key", searchPage: "page" }[key] || key;
        if (!Object.hasOwn(context, name))
          throw Error("不支持的模板变量：" + key);
        const replacement = String(context[name]);
        return encode ? encodeURIComponent(replacement) : replacement;
      },
    );
    if (/@js\s*:|<js>|javascript:/i.test(value))
      throw Error("请求地址包含暂不支持的脚本");
    return value;
  }
  function prepare(
    source,
    ruleURL,
    context = {},
    base = source.bookSourceUrl,
    defaults = {},
  ) {
    const parts = splitURL(ruleURL),
      opts = { ...defaults, ...parts.options };
    for (const key of [
      "webView",
      "webJs",
      "js",
      "bodyJs",
      "proxy",
      "serverID",
      "type",
    ])
      if (opts[key] && opts[key] !== "false")
        throw Error("暂不支持请求参数：" + key);
    const method = String(opts.method || "GET").toUpperCase();
    if (!["GET", "POST", "HEAD"].includes(method))
      throw Error("只支持 GET / POST / HEAD");
    const charset = opts.charset || source.charset || "";
    if (
      charset &&
      !/^(utf-?8|utf8)$/i.test(charset) &&
      context.key &&
      /[^\x00-\x7f]/.test(context.key)
    )
      throw Error(
        "暂不支持 " + charset + " 搜索词编码；响应正文可以按此编码读取",
      );
    const headers = {};
    const merged = {
      ...(source.httpUserAgent ? { "User-Agent": source.httpUserAgent } : {}),
      ...source.headers,
      ...object(opts.headers || opts.header, "请求 headers"),
    };
    for (const [key, raw] of Object.entries(merged)) {
      if (!/^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/.test(key))
        throw Error("请求头名称无效");
      if (
        /^(accept-charset|accept-encoding|access-control-request-.*|connection|content-length|cookie|date|dnt|expect|host|keep-alive|origin|referer|set-cookie|te|trailer|transfer-encoding|upgrade|via|proxy-.*|sec-.*)$/i.test(
          key,
        )
      )
        throw Error(
          "浏览器不能直接设置请求头 " + key + "，请使用网站登录会话或修改书源",
        );
      const v = template(raw, context);
      if (/[\r\n\0]/.test(v)) throw Error("请求头包含无效字符");
      headers[key.toLowerCase()] = v;
    }
    const options = {
      method,
      headers,
      charset,
      credentials: bool(source.enabledCookieJar) ? "include" : "omit",
    };
    if (method === "POST") {
      let body = opts.body ?? "";
      const json =
        typeof body === "object" ||
        /application\/json/i.test(headers["content-type"] || "");
      if (json) {
        if (typeof body === "string") {
          try {
            body = JSON.parse(body);
          } catch {
            throw Error("JSON 请求体格式无效");
          }
        }
        const fill = (v) =>
          typeof v === "string"
            ? template(v, context)
            : Array.isArray(v)
              ? v.map(fill)
              : v && typeof v === "object"
                ? Object.fromEntries(
                    Object.entries(v).map(([k, x]) => [k, fill(x)]),
                  )
                : v;
        options.body = JSON.stringify(fill(body));
        headers["content-type"] ||= "application/json";
      } else {
        options.body = template(body, context, true);
        headers["content-type"] ||=
          "application/x-www-form-urlencoded; charset=UTF-8";
      }
    }
    return { url: absolute(template(parts.url, context, true), base), options };
  }
  return {
    normalize,
    diagnostics,
    importJSON,
    absolute,
    link,
    prepare,
    template,
  };
})();
