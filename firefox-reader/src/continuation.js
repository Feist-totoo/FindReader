"use strict";
// Shared by reading and explicit downloads so both follow the same chapter/page order.
globalThis.ReaderContinuation = (() => {
  function chapterIndex(chapters, article, chapterUrl) {
    const canonical = (value) => {
      try {
        const u = new URL(value);
        u.hash = "";
        u.pathname = u.pathname.replace(/_\d+(\.(?:s?html?))$/i, "$1");
        for (const key of ["page", "p", "pageno"]) u.searchParams.delete(key);
        return u.href;
      } catch {
        return value;
      }
    };
    let index = chapters.findIndex((c) => c.url === article.url);
    if (index < 0 && chapterUrl)
      index = chapters.findIndex((c) => c.url === chapterUrl);
    if (index < 0) {
      const matching = chapters
        .map((c, i) => (canonical(c.url) === canonical(article.url) ? i : -1))
        .filter((i) => i >= 0);
      if (matching.length === 1) index = matching[0];
    }
    if (index < 0) {
      // Some readers use a changing opaque query key for page numbers. Only match
      // by path if exactly one catalog chapter owns it (not query-based chapters).
      const path = (value) => {
        try {
          const u = new URL(value);
          return u.origin + u.pathname;
        } catch {
          return value;
        }
      };
      const matching = chapters
        .map((c, i) => (path(c.url) === path(article.url) ? i : -1))
        .filter((i) => i >= 0);
      if (matching.length === 1) index = matching[0];
    }
    return index;
  }
  function fromCatalog(chapters, article, chapterUrl) {
    const index = chapterIndex(chapters, article, chapterUrl),
      item = chapters[index + 1];
    return index >= 0 && item
      ? { url: item.url, kind: "chapter", label: "下一章", via: "catalog" }
      : null;
  }
  async function catalog(start, fetchPage, renderNavigation) {
    const queue = [start],
      visited = new Set(),
      chapters = new Map();
    while (queue.length) {
      const url = queue.shift();
      if (visited.has(url)) continue;
      if (visited.size >= 100)
        throw Error("目录超过 100 页，请使用站点书源规则分卷导入");
      visited.add(url);
      let nav;
      try {
        const page = await fetchPage(url);
        nav = FindReaderNavigation(
          new DOMParser().parseFromString(page.html, "text/html"),
          page.url,
        );
        visited.add(page.url);
      } catch (error) {
        if (!renderNavigation) throw error;
        nav = await renderNavigation(url);
      }
      if (!nav?.chapters?.length && renderNavigation)
        nav = await renderNavigation(url);
      if (!nav?.chapters?.length)
        throw Error("未识别到目录，可能需要在原网页加载完整列表或完成验证");
      for (const item of nav.chapters) chapters.set(item.url, item);
      if (chapters.size > 10000) throw Error("目录超过 10000 章，请分卷导入");
      for (const next of [nav.catalogNext, ...(nav.catalogPages || [])]) {
        if (
          next &&
          new URL(next).origin === new URL(start).origin &&
          !visited.has(next) &&
          !queue.includes(next)
        )
          queue.push(next);
      }
      if (queue.length) await new Promise((r) => setTimeout(r, 200));
    }
    const result = Array.from(chapters.values());
    const ordinal = (c) =>
      Number(/^(?:第\s*|#|chapter\s*)(\d+)/i.exec(c.title)?.[1]);
    const numbers = result.map(ordinal);
    if (
      numbers.length > 1 &&
      numbers.every(Number.isFinite) &&
      new Set(numbers).size === numbers.length
    )
      result.sort((a, b) => ordinal(a) - ordinal(b));
    return result;
  }
  function fingerprint(content) {
    return new DOMParser()
      .parseFromString(content || "", "text/html")
      .body.textContent.replace(/\s+/g, "")
      .trim();
  }
  return { chapterIndex, fromCatalog, catalog, fingerprint };
})();
