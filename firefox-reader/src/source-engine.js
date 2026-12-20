"use strict";
globalThis.ReaderSource = (() => {
  const F = ReaderSourceFormat,
    R = ReaderSourceRules;
  const escape = (s) =>
    String(s).replace(
      /[&<>"']/g,
      (c) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[c],
    );
  const nav = (root, url) =>
    root?.querySelector ? FindReaderNavigation(root, url) : {};
  const truthy = (value) => /^(true|1|是)$/i.test(value);
  const requestQueues = new Map();
  function field(root, rule, name, base = "", list = false) {
    try {
      return R.select(root, rule, list, base);
    } catch (e) {
      throw Error(name + "：" + e.message);
    }
  }
  function links(root, rule, name, base, templateBase = base) {
    try {
      return R.values(root, rule, false, templateBase)
        .map((v) => F.link(String(v), base))
        .filter(Boolean);
    } catch (e) {
      throw Error(name + "：" + e.message);
    }
  }
  function unsupported(s, stage) {
    const paths =
      {
        info: ["ruleBookInfo.init"],
        toc: ["ruleToc.preUpdateJs", "ruleToc.formatJs"],
        content: [
          "ruleContent.webJs",
          "ruleContent.sourceRegex",
          "ruleContent.imageDecode",
          "ruleContent.payAction",
          "ruleContent.callBackJs",
          "ruleBookContentDecoder",
          "ruleContentUrl",
        ],
      }[stage] || [];
    for (const path of paths) {
      const value = path.split(".").reduce((v, k) => v?.[k], s);
      if (!value) continue;
      if (path === "ruleBookInfo.init") {
        R.validate(value);
        continue;
      }
      throw Error(path + "：暂不支持此动态处理规则");
    }
  }
  async function stage(source, name, work) {
    try {
      return await work();
    } catch (e) {
      throw Error(
        (source.bookSourceName || "书源") + " · " + name + "：" + e.message,
      );
    }
  }
  async function request(
    s,
    url,
    fetchPage,
    context = {},
    base = s.bookSourceUrl,
    defaults = {},
  ) {
    const req = F.prepare(s, url, context, base, defaults);
    const delay = Math.min(10000, Math.max(0, Number(s.bookDelayTime) || 0));
    const serial = truthy(String(s.bookSingleThread));
    const key = s.bookSourceUrl || new URL(req.url).origin;
    const perform = async () => {
      try {
        return await fetchPage(req.url, req.options);
      } finally {
        if (delay) await new Promise((resolve) => setTimeout(resolve, delay));
      }
    };
    let response;
    if (serial || delay) {
      const pending = (requestQueues.get(key) || Promise.resolve())
        .catch(() => {})
        .then(perform);
      requestQueues.set(key, pending);
      try {
        response = await pending;
      } finally {
        if (requestQueues.get(key) === pending) requestQueues.delete(key);
      }
    } else response = await perform();
    if (!response || typeof response.html !== "string")
      throw Error("请求未返回可解析内容");
    if (/cf-chl-|Just a moment\.\.\./.test(response.html))
      throw Error("网站需要在原网页完成验证");
    return { ...response, url: F.absolute(response.url || req.url, req.url) };
  }
  function metadata(root, s, info, base, fallback = {}) {
    const mappings = info
      ? {
          title: [s.ruleBookName, "h1@text"],
          author: [s.ruleBookAuthor, ".author@text"],
          intro: [s.ruleIntroduce, "#intro@text||.description@text"],
          cover: [s.ruleCoverUrl, "meta[property='og:image']@content"],
          kind: [s.ruleBookKind],
          lastChapter: [s.ruleBookLastChapter],
          wordCount: [s.ruleBookWordCount],
        }
      : {
          title: [s.ruleSearchName, "h3@text||h2@text||a@text"],
          author: [s.ruleSearchAuthor, ".author@text"],
          intro: [s.ruleSearchIntroduce],
          cover: [s.ruleSearchCoverUrl, "img@data-src||img@src"],
          kind: [s.ruleSearchKind],
          lastChapter: [s.ruleSearchLastChapter],
          wordCount: [s.ruleSearchWordCount],
        };
    const result = {};
    for (const [key, [rule, defaultRule]] of Object.entries(mappings))
      result[key] =
        field(
          root,
          rule || (root?.nodeType ? defaultRule : "") || "",
          (info ? "ruleBookInfo." : "ruleSearch.") + key,
          base,
        ) ||
        fallback[key] ||
        "";
    if (result.cover) result.cover = F.link(result.cover, base)?.url || "";
    return result;
  }
  async function searchPage(source, keyword, fetchPage, pageNumber = 1) {
    const s = F.normalize(source, false);
    return stage(s, "搜索", async () => {
      if (!keyword?.trim()) throw Error("请输入关键词");
      if (!s.enable) throw Error("该书源已停用");
      if (!Number.isSafeInteger(pageNumber) || pageNumber < 1)
        throw Error("页码从 1 开始");
      if (!s.ruleSearchUrl) throw Error("未配置 searchUrl");
      const page = await request(
        s,
        s.ruleSearchUrl,
        fetchPage,
        {
          key: keyword.trim(),
          page: pageNumber + Number(s.searchPageOffset || 0),
        },
        s.bookSourceUrl,
        { method: s.searchMethod || "GET", body: s.searchBody || "" },
      );
      const root = R.parse(page.html);
      const items = field(
        root,
        s.ruleSearchList ||
          (root.nodeType ? ".bookbox,.book-item,.book-list li,article" : ""),
        "ruleSearch.bookList",
        page.url,
        true,
      );
      const books = [],
        seen = new Set();
      for (const item of items.slice(0, 100)) {
        const book = metadata(item, s, false, page.url);
        const target = links(
          item,
          s.ruleSearchNoteUrl || "a@href",
          "ruleSearch.bookUrl",
          page.url,
        )[0];
        if (book.title && target && !seen.has(target.url)) {
          books.push({ ...book, ...target });
          seen.add(target.url);
        }
      }
      const hasMore =
        books.length > 0 &&
        /searchPage|\{\{\s*page\s*\}\}|\{page\}/.test(
          s.ruleSearchUrl + s.searchBody,
        );
      return { books, page: pageNumber, hasMore };
    });
  }
  async function search(s, keyword, fetchPage, page = 1) {
    return (await searchPage(s, keyword, fetchPage, page)).books;
  }
  async function infoPage(s, result, fetchPage) {
    unsupported(s, "info");
    const page = await request(
      s,
      result.request || result.bookRequest || result.url || result.bookUrl,
      fetchPage,
    );
    let root = R.parse(page.html);
    if (s.ruleBookInfo.init) {
      const selected = field(
        root,
        s.ruleBookInfo.init,
        "ruleBookInfo.init",
        page.url,
        true,
      )[0];
      if (selected == null) throw Error("ruleBookInfo.init 未匹配详情根节点");
      root = typeof selected === "string" ? R.parse(selected) : selected;
    }
    const meta = metadata(root, s, true, page.url, {
      title: result.title || result.bookTitle,
      author: result.author || result.byline,
      intro: result.intro || result.description,
      cover: result.cover,
    });
    const toc = links(
      root,
      s.ruleTocUrl,
      "ruleBookInfo.tocUrl",
      page.url,
    )[0] || {
      url: page.url,
      request: result.request || result.bookRequest || page.url,
    };
    return {
      page,
      info: {
        ...meta,
        bookTitle: meta.title,
        byline: meta.author,
        description: meta.intro,
        bookUrl: page.url,
        bookRequest: result.request || result.bookRequest || page.url,
        tocUrl: toc.url,
        tocRequest: toc.request,
        site: s.bookSourceName || new URL(page.url).hostname,
        sourceConfig: s,
      },
    };
  }
  async function getBookInfo(source, result, fetchPage) {
    const s = F.normalize(source, false);
    return stage(
      s,
      "详情",
      async () => (await infoPage(s, result, fetchPage)).info,
    );
  }
  async function catalog(s, info, fetchPage, initialPage) {
    unsupported(s, "toc");
    const queue = [
        F.link(
          info.tocRequest || info.tocUrl || info.bookUrl || info.url,
          s.bookSourceUrl,
        ),
      ],
      seen = new Set(),
      chapters = new Map();
    const reverse = s.ruleChapterList.startsWith("-"),
      rule = reverse ? s.ruleChapterList.slice(1) : s.ruleChapterList;
    while (queue.length) {
      const target = queue.shift();
      if (!target || seen.has(target.request)) continue;
      if (seen.size >= 100) throw Error("目录超过 100 页，请分卷导入");
      seen.add(target.request);
      const page =
        initialPage && target.request === initialPage.url
          ? initialPage
          : await request(s, target.request, fetchPage);
      const root = R.parse(page.html);
      let entries;
      if (rule) {
        entries = [];
        for (const item of field(
          root,
          rule,
          "ruleToc.chapterList",
          info.bookUrl || page.url,
          true,
        )) {
          if (
            s.ruleToc.isVolume &&
            truthy(
              field(item, s.ruleToc.isVolume, "ruleToc.isVolume", page.url),
            )
          )
            continue;
          const title = field(
            item,
            s.ruleChapterName || "text",
            "ruleToc.chapterName",
            info.bookUrl || page.url,
          );
          const link = links(
            item,
            s.ruleChapterUrl || "a@href||href",
            "ruleToc.chapterUrl",
            page.url,
            info.bookUrl || page.url,
          )[0];
          if (title && link)
            entries.push({
              title,
              ...link,
              isVip: truthy(
                field(item, s.ruleToc.isVip || "", "ruleToc.isVip", page.url),
              ),
              isPay: truthy(
                field(item, s.ruleToc.isPay || "", "ruleToc.isPay", page.url),
              ),
            });
        }
      } else entries = nav(root, page.url).chapters || [];
      if (!entries.length)
        throw Error("目录没有匹配到章节；当前分页可能需要登录或规则已失效");
      for (const entry of entries) {
        const previous = chapters.get(entry.url);
        if (previous && previous.request !== entry.request)
          throw Error(
            "不同章节使用了相同地址和不同请求参数，暂不能可靠保存阅读进度",
          );
        if (!previous) chapters.set(entry.url, entry);
      }
      if (chapters.size > 10000) throw Error("目录超过 10000 章，请分卷导入");
      const more = s.ruleChapterUrlNext
        ? links(root, s.ruleChapterUrlNext, "ruleToc.nextTocUrl", page.url)
        : [F.link(nav(root, page.url).catalogNext, page.url)].filter(Boolean);
      for (const next of more) if (!seen.has(next.request)) queue.push(next);
    }
    const result = Array.from(chapters.values());
    if (!result.length)
      throw Error(
        "目录没有匹配到章节；请检查 ruleToc.chapterList 或在原网页完成登录",
      );
    return reverse ? result.reverse() : result;
  }
  async function getChapterList(source, info, fetchPage) {
    const s = F.normalize(source, false);
    return stage(s, "目录", () => catalog(s, info, fetchPage));
  }
  async function detail(source, result, fetchPage) {
    const s = F.normalize(source, false);
    const { info, page } = await stage(s, "详情", () =>
      infoPage(s, result, fetchPage),
    );
    const chapters = await stage(s, "目录", () =>
      catalog(s, info, fetchPage, page),
    );
    return { ...info, chapters, url: chapters[0].url };
  }
  async function chapter(source, url, book, fetchPage) {
    const s = F.normalize(source, false);
    return stage(s, "正文", async () => {
      unsupported(s, "content");
      const known = (book.chapters || []).find((c) => c.url === url);
      let target = F.link(known?.request || url, s.bookSourceUrl),
        first,
        last,
        next = null;
      const seen = new Set(),
        bodies = new Set(),
        contents = [];
      while (target) {
        if (seen.has(target.request)) throw Error("正文分页出现循环链接");
        if (seen.size >= 100) throw Error("本章分页超过 100 页");
        seen.add(target.request);
        const page = await request(s, target.request, fetchPage);
        const root = R.parse(page.html),
          navigation = nav(root, page.url);
        let article;
        if (!s.ruleBookContent) {
          article = FindReaderExtract(page.html, page.url);
          if (article.error) throw Error(article.error);
        } else {
          const raw = field(
            root,
            s.ruleBookContent,
            "ruleContent.content",
            book.bookUrl || book.url || page.url,
          );
          const cleaned = s.ruleContentReplace
            ? R.replace(raw, s.ruleContentReplace.replace(/^##/, ""))
            : raw;
          const html =
            /@(?:html|all)\b/.test(s.ruleBookContent) &&
            !/^@?json:|^\$/.test(s.ruleBookContent);
          article = {
            ...navigation,
            content: html
              ? cleaned
              : cleaned
                  .split(/\r?\n/)
                  .filter((x) => x.trim())
                  .map((x) => "<p>" + escape(x) + "</p>")
                  .join(""),
          };
        }
        if (!article.content)
          throw Error("本章没有可读正文，可能需要在原网页登录");
        const fingerprint = article.content
          .replace(/<[^>]*>/g, "")
          .replace(/\s+/g, "");
        if (bodies.has(fingerprint)) throw Error("正文分页重复，已停止加载");
        bodies.add(fingerprint);
        contents.push(article.content);
        if (
          contents.reduce((size, part) => size + part.length, 0) >
          16 * 1024 * 1024
        )
          throw Error("本章正文超过 16 MB");
        const title =
          field(root, s.ruleContentTitle, "ruleContent.title", page.url) ||
          known?.title ||
          root.querySelector?.("h1")?.textContent ||
          article.title ||
          book.bookTitle ||
          book.title;
        first ||= { ...article, title, url: page.url };
        last = { ...article, ...navigation };
        // Explicit nextContentUrl is same-chapter pagination. Generic navigation
        // remains lazy; a known next chapter is never downloaded by this loop.
        if (!s.ruleContentUrlNext) {
          next = article.next || navigation.next || null;
          break;
        }
        const following = links(
          root,
          s.ruleContentUrlNext,
          "ruleContent.nextContentUrl",
          page.url,
        ).find((x) => x.url !== page.url);
        if (!following) {
          next = article.next || navigation.next || null;
          break;
        }
        const chapterInToc = (book.chapters || []).find(
          (c) => c.url === following.url,
        );
        if (
          known &&
          chapterInToc &&
          book.chapters.indexOf(chapterInToc) < book.chapters.indexOf(known)
        )
          throw Error("正文分页跳回之前的章节，请检查规则");
        if (chapterInToc && chapterInToc.url !== url) {
          next = { ...following, kind: "chapter", label: "下一章" };
          break;
        }
        if (!known) {
          next = { ...following, kind: "page", label: "下一页" };
          break;
        }
        target = following;
      }
      if (!next && known) {
        const following = book.chapters[book.chapters.indexOf(known) + 1];
        if (following)
          next = { url: following.url, kind: "chapter", label: "下一章" };
      }
      return {
        ...first,
        content: contents.join("\n"),
        pagesVisited: seen.size,
        bookUrl: book.bookUrl || book.url,
        bookTitle: book.bookTitle || book.title,
        bookRequest: book.bookRequest,
        tocUrl: book.tocUrl,
        tocRequest: book.tocRequest,
        chapters: book.chapters,
        byline: book.byline || book.author,
        site: s.bookSourceName,
        next,
        navigationState: next
          ? "next"
          : known && book.chapters.at(-1) === known
            ? "end"
            : last.navigationState || "unknown",
        sourceConfig: s,
      };
    });
  }
  function create(source, fetchPage) {
    const s = F.normalize(source);
    return {
      source: s,
      diagnostics: F.diagnostics(s),
      search: (key, page = 1) => searchPage(s, key, fetchPage, page),
      getBookInfo: (result) => getBookInfo(s, result, fetchPage),
      getChapterList: (book) => getChapterList(s, book, fetchPage),
      getChapterContent: (url, book) => chapter(s, url, book, fetchPage),
    };
  }
  return {
    create,
    search,
    searchPage,
    detail,
    getBookInfo,
    getChapterList,
    chapter,
    select: R.select,
    absolute: F.absolute,
  };
})();
