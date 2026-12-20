/* Runs only after an explicit extension action, in Firefox's isolated world. */
(() => {
  "use strict";
  const MAX_NODES = 60000,
    MAX_TEXT = 900000;
  if (
    document.querySelector(
      "#challenge-form,#cf-challenge-running,.cf-challenge",
    ) ||
    /^(?:just a moment|checking your browser)/i.test(document.title)
  )
    return {
      error: "网站正在验证访问，请在原网页完成验证后重试",
      url: location.href,
    };
  const navigation =
    typeof FindReaderNavigation === "function"
      ? FindReaderNavigation(document, location.href)
      : {};
  if (document.getElementsByTagName("*").length > MAX_NODES)
    return { error: "页面过大，请打开单篇文章或单章后重试。" };
  if (navigation.isCatalog)
    return {
      ...navigation,
      url: location.href,
      site: location.hostname,
      title:
        navigation.bookTitle ||
        document.querySelector("h1")?.textContent?.trim() ||
        document.title,
      bookUrl: navigation.bookUrl || location.href,
      type: "catalog",
    };
  const copy = document.cloneNode(true);
  copy
    .querySelectorAll(
      'script,style,noscript,iframe,form,button,input,textarea,select,nav,header,footer,aside,[hidden],[aria-hidden="true"],.advertisement,.ads,.ad-banner,.comment-list',
    )
    .forEach((el) => el.remove());
  const cleanText = (node) =>
    (node?.textContent || "").replace(/\s+/g, " ").trim();
  // Chapter containers are more reliable than article heuristics for short CJK chapters.
  const selectors = [
    "#chaptercontent",
    "#chapter-content",
    ".chapter-content",
    "#novelcontent",
    ".novel-content",
    ".forum-content",
    "#nr1",
    ".read-content",
    "#BookText",
    "#content",
    '[itemprop="articleBody"]',
  ];
  let chapter;
  for (const selector of selectors) {
    const el = copy.querySelector(selector);
    if (!el) continue;
    const text = cleanText(el);
    const linked = Array.from(el.querySelectorAll("a")).reduce(
      (n, a) => n + cleanText(a).length,
      0,
    );
    if (
      text.length >= 100 &&
      linked / Math.max(1, text.length) < 0.25 &&
      (!chapter || text.length > cleanText(chapter).length)
    )
      chapter = el;
  }
  let article;
  if (chapter) {
    chapter
      .querySelectorAll("a, .bottem, .chapter-nav, .page_chapter, .readpage")
      .forEach((el) => el.remove());
    article = {
      title:
        cleanText(copy.querySelector("h1,h3.text-center.m-3")) ||
        document.title,
      content: chapter.outerHTML,
      textContent: cleanText(chapter),
      byline: cleanText(copy.querySelector('[rel="author"],.author')),
    };
  } else {
    article = new Readability(copy, {
      charThreshold: 120,
      maxElemsToParse: MAX_NODES,
      keepClasses: false,
    }).parse();
  }
  if (!article || (article.textContent || "").trim().length < 100)
    return {
      ...navigation,
      error:
        "未找到足够的正文。请先打开文章或小说章节；若页面需要登录，请在原网页完成登录并加载正文。",
      url: location.href,
    };
  if (article.content.length > MAX_TEXT)
    return { error: "本页正文过长，请使用分章页面。", url: location.href };
  return {
    ...navigation,
    title: (article.title || document.title).slice(0, 500),
    content: article.content,
    byline: (article.byline || "").slice(0, 200),
    url: location.href,
    site: location.hostname,
    length: (article.textContent || "").length,
    language: document.documentElement.lang || "zh-CN",
  };
})();
