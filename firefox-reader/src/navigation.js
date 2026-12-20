"use strict";
// Layered semantic links and ordered catalogs; never guess chapter IDs or execute inline code.
function FindReaderNavigation(doc, base) {
  const current = new URL(base);
  current.hash = "";
  let resolutionBase = current.href;
  try {
    const declared = new URL(
      doc.querySelector("base[href]")?.getAttribute("href") || base,
      base,
    );
    if (declared.origin === current.origin) resolutionBase = declared.href;
  } catch {}
  function url(value, self = false) {
    if (!value || /^(?:#|javascript:|data:)/i.test(value.trim())) return null;
    try {
      const u = new URL(value, resolutionBase);
      u.hash = "";
      return /^https?:$/.test(u.protocol) &&
        !u.username &&
        !u.password &&
        u.origin === current.origin &&
        (self || u.href !== current.href)
        ? u.href
        : null;
    } catch {
      return null;
    }
  }
  const excluded =
    '.ads,.advertisement,.ad-banner,.comment-list,.comments,[role="comment"],.recommend,.recommendations';
  const hidden =
    '[hidden],[aria-hidden="true"],.disabled,[disabled],[aria-disabled="true"]';
  const norm = (s) =>
    (s || "")
      .normalize("NFKC")
      .toLowerCase()
      .replace(/[\s　＞>»‹〈《》→←〈〉:：\[\]【】()（）]/g, "");
  const pageLabel =
    /^(?:下一?[页頁]|后一?页|後一?頁|nextpage|続き|次のページ)(?:$|[·—-]|\d)/;
  const chapterLabel =
    /^(?:下一?[章節节篇回]|后一?章|nextchapter|次の話)(?:$|第|[·—-]|\d)/;
  const tocLabel =
    /^(?:返回|回到|查看|全部|完整|全书|全書|章节|章節|本书|本書|小说|小說)?(?:目录|目錄|章节列表|章節列表|章节|章節|contents|tableofcontents)(?:$|\d)/;
  function href(el, self = false) {
    const values = [
      el.getAttribute("href"),
      el.getAttribute("data-href"),
      el.getAttribute("data-url"),
      el.getAttribute("value"),
    ];
    values.push(
      /(?:location(?:\.href)?\s*=\s*|location\.(?:assign|replace)\(\s*)["']([^"']+)["']/.exec(
        el.getAttribute("onclick") || "",
      )?.[1],
    );
    // hlib's public reader uses rp(parameter, page), not an anchor. Decode only
    // the literal arguments documented by its existing Legado adapter.
    if (
      current.hostname === "hlib.cc" &&
      /^\/[ns]\/[^/]+/.test(current.pathname)
    ) {
      const rp = /^\s*rp\(\s*['"]([\w-]+)['"]\s*,\s*(\d+)\s*\)\s*;?\s*$/.exec(
        el.getAttribute("onclick") || "",
      );
      if (rp) {
        const u = new URL(current);
        u.searchParams.set(rp[1], rp[2]);
        values.push(u.href);
      }
    }
    for (const value of values) {
      const found = url(value, self);
      if (found) return found;
    }
    return null;
  }
  const next = [],
    previous = [],
    toc = [],
    chapters = [];
  let disabledNext = false;
  for (const a of doc.querySelectorAll(
    'a,button,[role="button"],link[rel],input[type="button"]',
  )) {
    if (a.closest(excluded)) continue;
    const labels = [
      a.textContent,
      a.getAttribute("aria-label"),
      a.title,
      a.getAttribute("value"),
      a.querySelector("img[alt]")?.alt,
    ].map(norm);
    for (const raw of [a.textContent, a.title, a.getAttribute("aria-label")]) {
      const prefix = /^(下一?[页頁章節节篇回])(?:\s|[：:])/u.exec(
        (raw || "").trim(),
      );
      if (prefix) labels.push(norm(prefix[1]));
    }
    const rel = (a.getAttribute("rel") || "").toLowerCase().split(/\s+/);
    const semantic = (a.id + " " + a.className).toLowerCase();
    let kind,
      score = 0,
      via;
    if (labels.some((s) => pageLabel.test(s))) {
      kind = "page";
      score = 120;
      via = "page-label";
    } else if (labels.some((s) => chapterLabel.test(s))) {
      kind = "chapter";
      score = 100;
      via = "chapter-label";
    } else if (rel.includes("next")) {
      kind = "page";
      score = 115;
      via = "rel";
    } else if (
      labels.some((s) =>
        /^(?:next|下一步|下页|下頁|继续阅读|繼續閱讀)$/.test(s),
      )
    ) {
      kind = "page";
      score = 90;
      via = "label";
    } else if (
      /(?:^|[\s_-])(?:nextchapter|chapter-next|readnext|nextpage|pagenext|next-page|next)(?:$|[\s_-])/.test(
        semantic,
      )
    ) {
      kind = /chapter/.test(semantic) ? "chapter" : "page";
      score = 70;
      via = "semantic";
    }
    if (
      !kind &&
      current.hostname === "hlib.cc" &&
      a.matches("#content nav .btn-group > button:last-child") &&
      /\brp\(/.test(a.getAttribute("onclick") || "")
    ) {
      kind = "page";
      score = 125;
      via = "hlib-rp";
    }
    const target = href(a);
    if (a.closest(hidden)) {
      if (kind && !a.closest('[hidden],[aria-hidden="true"]'))
        disabledNext = true;
      continue;
    }
    if (target && kind)
      next.push({
        url: target,
        kind,
        label: kind === "page" ? "下一页" : "下一章",
        score,
        via,
      });
    if (!target) continue;
    if (
      rel.includes("prev") ||
      labels.some((s) =>
        /^(?:上一?[页頁章節节篇回]|前一[页頁章]|prev|previous(?:page|chapter)?)/.test(
          s,
        ),
      )
    )
      previous.push({ url: target, label: "上一页" });
    if (labels.some((s) => tocLabel.test(s))) toc.push(target);
  }
  for (const pager of doc.querySelectorAll(
    '.pagination,.pager,.pages,.page-list,.page_chapter,.readpage,[role="navigation"]',
  )) {
    if (pager.closest(excluded)) continue;
    const active = pager.querySelector(
      '[aria-current="page"],.current,.active,.on,strong',
    );
    const number = Number(active?.textContent.trim());
    if (!Number.isInteger(number) || number < 1) continue;
    const a = Array.from(pager.querySelectorAll("a[href]")).find(
      (a) => Number(a.textContent.trim()) === number + 1,
    );
    const target = a && !a.closest(hidden) && href(a);
    if (target)
      next.push({
        url: target,
        label: "下一页",
        kind: "page",
        score: 110,
        via: "numbered-pagination",
      });
  }
  const catalogSelector =
    "#chapterList,#chapter-list,#list,.chapter-list,.chapters,.chapterlist,.book-chapters,.volume-list,.catalog,.catalog-list,#catalog,.book_list,#readerlists";
  const addChapter = (a) => {
    if (a.closest(excluded + "," + hidden)) return;
    const target = href(a, true),
      title = a.textContent.trim();
    if (
      target &&
      title &&
      !tocLabel.test(norm(title)) &&
      !pageLabel.test(norm(title)) &&
      !chapterLabel.test(norm(title)) &&
      !/^(?:上一|下一|首页|尾页|末页|返回)/.test(title)
    )
      chapters.push({ title, url: target });
  };
  for (const list of doc.querySelectorAll(catalogSelector))
    for (const a of list.querySelectorAll("a[href]")) addChapter(a);
  if (current.hostname === "hlib.cc" && /^\/s\/[^/]+/.test(current.pathname)) {
    for (const a of doc.querySelectorAll(
      ".container .row.flex-lg-row-reverse .col-lg-9 ul > * > div:nth-child(2) > a[href]",
    ))
      addChapter(a);
  }
  if (!chapters.length)
    for (const list of doc.querySelectorAll("dl,ul,ol")) {
      if (list.closest(excluded)) continue;
      const links = Array.from(list.querySelectorAll("a[href]"));
      const numbered = links.filter((a) =>
        /^(?:第[\d一二三四五六七八九十百千万零〇两]+[章回节節卷篇]|chapter\s*\d+|#\d+\s)/i.test(
          a.textContent.trim(),
        ),
      );
      if (numbered.length >= 3 && numbered.length / links.length >= 0.65)
        numbered.forEach(addChapter);
    }
  for (const select of doc.querySelectorAll("select")) {
    const options = Array.from(select.options);
    const selected = options.findIndex((o) => href(o, true) === current.href);
    if (selected < 0) continue;
    const isChapter =
      /chapter|catalog|章节|章節|目录|目錄/.test(
        select.id +
          " " +
          select.className +
          " " +
          select.getAttribute("aria-label"),
      ) || options.some((o) => /^第.+[章回节節]/.test(o.textContent.trim()));
    if (isChapter) options.forEach(addChapter);
    const target = options[selected + 1] && href(options[selected + 1]);
    if (target)
      next.push({
        url: target,
        label: isChapter ? "下一章" : "下一页",
        kind: isChapter ? "chapter" : "page",
        score: isChapter ? 85 : 110,
        via: "select",
      });
  }
  let unique = Array.from(
    new Map(chapters.map((c) => [c.url, c])).values(),
  ).slice(0, 10000);
  const ordinal = (c) =>
    Number(/^(?:第\s*|#|chapter\s*)(\d+)/i.exec(c.title)?.[1]);
  if (
    unique.length > 1 &&
    Number.isFinite(ordinal(unique[0])) &&
    ordinal(unique[0]) > ordinal(unique.at(-1))
  )
    unique.reverse();
  const index = unique.findIndex((c) => c.url === current.href);
  // Catalog fallback is performed after the rendered-page check in the background;
  // doing it here could skip continuation links that JavaScript has not inserted yet.
  next.sort((a, b) => b.score - a.score);
  const meta = (name) =>
    doc.querySelector(`meta[property="${name}"],meta[name="${name}"]`)
      ?.content || "";
  const bookLink =
    (current.hostname === "hlib.cc"
      ? doc.querySelector(
          '.col-lg-3 li.list-group-item.text-center a[href^="/s/"]',
        )
      : null) ||
    doc.querySelector(
      '.book-title a,.bookname a,.breadcrumb a[href*="book"],.breadcrumbs a[href*="book"]',
    );
  const bookTitle =
    meta("og:novel:book_name") || bookLink?.textContent?.trim() || "";
  const bookUrl =
    url(meta("og:novel:book_url"), true) ||
    toc[0] ||
    (bookLink ? href(bookLink, true) : null);
  const isCatalog =
    (unique.length >= 2 ||
      (current.hostname === "hlib.cc" &&
        /^\/s\//.test(current.pathname) &&
        unique.length)) &&
    index < 0 &&
    !doc.querySelector(
      '#chaptercontent,#chapter-content,.chapter-content,#novelcontent,.novel-content,[itemprop="articleBody"]',
    );
  const catalogPages = isCatalog
    ? Array.from(
        doc.querySelectorAll(
          ".pagination a[href],.pager a[href],.pages a[href],select option[value],nav .btn-group button",
        ),
      )
        .filter(
          (a) =>
            /^(?:\d+|第\s*\d+\s*页|下一页|下一頁|上一页|上一頁|首页|首頁|尾页|末页)$/.test(
              a.textContent.trim(),
            ) ||
            (current.hostname === "hlib.cc" &&
              /\brp\(/.test(a.getAttribute("onclick") || "")),
        )
        .filter((a) => !a.closest(hidden))
        .map((a) => href(a))
        .filter(Boolean)
    : [];
  return {
    navigationVersion: 2,
    next: next[0] || null,
    previous: previous[0] || null,
    tocUrl: toc[0] || bookUrl || null,
    bookTitle,
    bookUrl,
    chapters: unique,
    isCatalog,
    catalogPages,
    navigationState: next.length ? "next" : disabledNext ? "end" : "unknown",
    catalogNext: isCatalog && next[0]?.kind === "page" ? next[0].url : null,
  };
}
