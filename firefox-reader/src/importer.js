"use strict";
globalThis.ReaderImport = (() => {
  const MAX = 100 * 1024 * 1024,
    escape = (s) =>
      s.replace(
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
  function decode(bytes) {
    try {
      return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    } catch {
      return new TextDecoder("gb18030").decode(bytes);
    }
  }
  function unzip(bytes) {
    let total = 0;
    return fflate.unzipSync(bytes, {
      filter: (entry) => {
        total += entry.originalSize;
        if (total > MAX || entry.originalSize > MAX)
          throw Error("解压后超过 100 MB，请拆分导入");
        return !entry.name.endsWith("/");
      },
    });
  }
  function localBook(id, title, author, chapters, cover) {
    const now = Date.now();
    return {
      id,
      title,
      author: author || "",
      cover,
      kind: "local",
      catalog: true,
      added: now,
      updated: now,
      firstUrl: chapters[0].url,
      url: chapters[0].url,
      chapters: chapters.map((c) => ({ title: c.title, url: c.url })),
      cachedUrls: chapters.map((c) => c.url),
      progress: { url: chapters[0].url, ratio: 0 },
    };
  }
  async function txt(name, bytes) {
    const text = decode(bytes)
      .replace(/^\uFEFF/, "")
      .replace(/\r\n?/g, "\n");
    if (!text.trim()) throw Error(name + " 是空文件");
    const id = await ReaderStore.hash(name + "|" + text),
      title = name.replace(/\.txt$/i, "");
    const chapters = [];
    let lines = [],
      heading = title,
      size = 0;
    const flush = () => {
      if (!lines.length) return;
      chapters.push({
        title: heading,
        url: "local:" + id + "/" + chapters.length,
        content: lines
          .filter((x) => x.trim())
          .map((x) => "<p>" + escape(x.trim()) + "</p>")
          .join(""),
        site: "本地 TXT",
      });
      lines = [];
      size = 0;
    };
    for (const line of text.split("\n")) {
      if (
        /^\s*(第[零〇一二三四五六七八九十百千万两\d]+[章节卷回部篇].{0,45}|chapter\s+\d+.{0,45})\s*$/i.test(
          line,
        )
      ) {
        flush();
        heading = line.trim();
      } else {
        if (size > 16000) {
          flush();
          heading = title + " · " + (chapters.length + 1);
        }
        lines.push(line);
        size += line.length;
      }
    }
    flush();
    if (!chapters.length) throw Error("没有正文");
    return { book: localBook(id, title, "", chapters), chapters };
  }
  function xml(text) {
    const d = new DOMParser().parseFromString(text, "application/xml");
    if (d.querySelector("parsererror")) throw Error("EPUB 目录格式损坏");
    return d;
  }
  function resolve(base, href) {
    const url = new URL(href, "https://epub.invalid/" + base);
    if (url.origin !== "https://epub.invalid")
      throw Error("EPUB 包含外部正文链接");
    return decodeURIComponent(url.pathname.slice(1));
  }
  // Reserve layout without decoding every page of an illustrated book.
  function raster(data) {
    if (!data || data.length < 12) return null;
    const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
    const tag = (i, n) => String.fromCharCode(...data.subarray(i, i + n));
    const make = (mime, width, height) => {
      if (
        !width ||
        !height ||
        width * height > 120000000 ||
        Math.max(width, height) > 65535
      )
        return null;
      return {
        width,
        height,
        blob: new Blob([data], { type: "image/" + mime }),
      };
    };
    if (
      view.getUint32(0) === 0x89504e47 &&
      tag(12, 4) === "IHDR" &&
      data.length >= 24
    )
      return make("png", view.getUint32(16), view.getUint32(20));
    if (/^GIF8[79]a$/.test(tag(0, 6)))
      return make("gif", view.getUint16(6, true), view.getUint16(8, true));
    if (tag(0, 2) === "BM" && data.length >= 26)
      return make(
        "bmp",
        view.getUint32(18, true),
        Math.abs(view.getInt32(22, true)),
      );
    if (tag(0, 4) === "RIFF" && tag(8, 4) === "WEBP" && data.length >= 30) {
      if (tag(12, 4) === "VP8X")
        return make(
          "webp",
          1 + (view.getUint32(24, true) & 0xffffff),
          1 + (view.getUint32(26, true) >>> 8),
        );
      if (tag(12, 4) === "VP8L") {
        const size = view.getUint32(21, true);
        return make("webp", 1 + (size & 16383), 1 + ((size >>> 14) & 16383));
      }
      if (tag(12, 4) === "VP8 ")
        return make(
          "webp",
          view.getUint16(26, true) & 16383,
          view.getUint16(28, true) & 16383,
        );
    }
    if (view.getUint16(0) === 0xffd8) {
      for (let i = 2; i + 9 < data.length && data[i] === 255; ) {
        if (data[i + 1] === 255) {
          i++;
          continue;
        }
        const type = data[i + 1],
          length = view.getUint16(i + 2);
        if (length < 2 || type === 0xda || i + 2 + length > data.length) break;
        if (type >= 0xc0 && type <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(type))
          return make("jpeg", view.getUint16(i + 7), view.getUint16(i + 5));
        i += 2 + length;
      }
    }
    return null;
  }
  function imageResolver(files) {
    const resources = new Map();
    function get(base, link, nested = false) {
      if (!link || link.startsWith("#")) return null;
      try {
        const inline = /^data:image\/[\w.+-]+;base64,/i.test(link);
        if (!inline && /^(?:[a-z][\w+.-]*:|\/\/)/i.test(link)) return null;
        const path = inline ? link : resolve(base, link);
        if (resources.has(path)) return resources.get(path);
        if (resources.size >= 20000) return null;
        let image;
        if (inline) {
          if (path.length > 16 * 1024 * 1024) return null;
          image = raster(
            Uint8Array.from(atob(path.split(",")[1]), (c) => c.charCodeAt(0)),
          );
        } else if (!nested && /\.svg$/i.test(path) && files[path]) {
          const el = xml(
            new TextDecoder().decode(files[path]),
          ).getElementsByTagNameNS("*", "image")[0];
          image = get(
            path,
            el?.getAttribute("xlink:href") || el?.getAttribute("href"),
            true,
          );
        } else image = raster(files[path]);
        resources.set(path, image);
        return image;
      } catch {
        return null;
      }
    }
    return get;
  }
  // A TOC is a sparse set of destinations, never a filter on the reading order.
  function navigation(pkg, items, opf, spine, read) {
    const all = Array.from(items.values());
    const paths = new Set(
      spine.flatMap((item) => {
        try {
          return [resolve(opf, item.getAttribute("href"))];
        } catch {
          return [];
        }
      }),
    );
    const nav = all.find((item) =>
      item.getAttribute("properties")?.split(/\s+/).includes("nav"),
    );
    const ncx =
      items.get(pkg.querySelector("spine")?.getAttribute("toc")) ||
      all.find(
        (item) =>
          item.getAttribute("media-type") === "application/x-dtbncx+xml" ||
          /\.ncx$/i.test(item.getAttribute("href")),
      );
    for (const item of [nav, ncx]) {
      if (!item) continue;
      const starts = new Map();
      try {
        const path = resolve(opf, item.getAttribute("href")),
          doc = xml(read(path));
        function add(src, label) {
          if (!src || !label?.trim()) return;
          try {
            const target = resolve(path, src.trim());
            if (paths.has(target) && !starts.has(target))
              starts.set(target, label.trim().replace(/\s+/g, " "));
          } catch {
            /* malformed or external destination */
          }
        }
        if (item === nav) {
          const menus = Array.from(doc.getElementsByTagNameNS("*", "nav"));
          const toc =
            menus.find(
              (m) =>
                m.getAttribute("epub:type")?.split(/\s+/).includes("toc") ||
                m.getAttribute("role") === "doc-toc",
            ) ||
            (menus.length === 1 && !menus[0].hasAttribute("epub:type")
              ? menus[0]
              : null);
          for (const a of toc?.getElementsByTagNameNS("*", "a") || [])
            add(a.getAttribute("href"), a.textContent);
        } else {
          const menu = doc.getElementsByTagNameNS("*", "navMap")[0];
          for (const point of menu?.getElementsByTagNameNS("*", "navPoint") ||
            []) {
            const child = (tag) =>
              Array.from(point.children).find((c) => c.localName === tag);
            add(
              child("content")?.getAttribute("src"),
              child("navLabel")?.textContent,
            );
          }
        }
        if (starts.size) return starts;
      } catch {
        /* Try NCX if the EPUB 3 navigation resource is invalid. */
      }
    }
    return new Map();
  }
  async function epub(name, bytes) {
    const files = unzip(bytes),
      read = (p) => {
        if (!files[p]) throw Error("EPUB 缺少文件：" + p);
        return new TextDecoder().decode(files[p]);
      };
    const container = xml(read("META-INF/container.xml")),
      opf = container.querySelector("rootfile")?.getAttribute("full-path");
    if (!opf) throw Error("找不到 EPUB 根目录");
    const packageDoc = xml(read(opf)),
      items = new Map(
        Array.from(packageDoc.querySelectorAll("manifest item"), (el) => [
          el.getAttribute("id"),
          el,
        ]),
      );
    const title =
        packageDoc.getElementsByTagNameNS("*", "title")[0]?.textContent ||
        name.replace(/\.epub$/i, ""),
      author =
        packageDoc.getElementsByTagNameNS("*", "creator")[0]?.textContent || "",
      id = await ReaderStore.hash(bytes),
      chapters = [];
    const image = imageResolver(files);
    let spine = Array.from(packageDoc.querySelectorAll("spine itemref"))
      .filter((ref) => ref.getAttribute("linear") !== "no")
      .map((ref) => items.get(ref.getAttribute("idref")))
      .filter(Boolean);
    if (!spine.length) {
      const all = Array.from(items.values());
      spine = all.filter(
        (el) =>
          /html/i.test(el.getAttribute("media-type")) &&
          !el.getAttribute("properties")?.includes("nav"),
      );
      if (!spine.length)
        spine = all.filter((el) =>
          /^image\//i.test(el.getAttribute("media-type")),
        );
    }
    const starts = navigation(packageDoc, items, opf, spine, read);
    let count = 0;
    for (const item of spine) {
      const href = item.getAttribute("href");
      if (!href || /^(?:[a-z][\w+.-]*:|\/\/)/i.test(href)) continue;
      const path = resolve(opf, href);
      if (!files[path]) continue;
      const template = document.createElement("template");
      const pictures = [];
      // An inert template prevents the original markup from fetching external resources.
      const direct =
        /^image\//i.test(item.getAttribute("media-type")) ||
        /\.(png|jpe?g|webp|bmp|gif|svg)$/i.test(path);
      if (direct) {
        const img = document.createElement("img");
        img.setAttribute("src", href);
        template.content.append(img);
      } else template.innerHTML = read(path);
      const root = template.content;
      const heading =
        root.querySelector("h1,h2,h3")?.textContent.trim() ||
        root.querySelector("title")?.textContent.trim();
      root
        .querySelectorAll(
          "script,style,nav,iframe,form,noscript,base,title,meta,link,svg defs",
        )
        .forEach((el) => el.remove());
      root
        .querySelectorAll("[data-epub-picture]")
        .forEach((el) => el.removeAttribute("data-epub-picture"));
      for (const el of root.querySelectorAll("img,image,object,embed")) {
        if (!root.contains(el)) continue;
        let picture;
        for (const key of [
          "data-src",
          "data-original",
          "src",
          "xlink:href",
          "href",
          "data",
        ]) {
          picture = image(direct ? opf : path, el.getAttribute(key)?.trim());
          if (picture) break;
        }
        if (!picture) {
          if (el.localName === "object") el.replaceWith(...el.childNodes);
          else el.replaceWith(el.getAttribute("alt") || "");
          continue;
        }
        if (++count > 60000) throw Error("EPUB 插图数量过多");
        const marker = document.createElement("span");
        marker.dataset.epubPicture = String(pictures.length);
        marker.textContent = "\uFFFC";
        const note =
          el.closest('.duokan-footnote,[role="doc-noteref"]') ||
          el.closest("a")?.getAttribute("epub:type") === "noteref";
        pictures.push(note ? { ...picture, note: true } : picture);
        const svg = el.closest("svg");
        if (svg) svg.before(marker);
        else el.replaceWith(marker);
      }
      root.querySelectorAll("svg,source").forEach((el) => el.remove());
      const gallery = !root.textContent.replace(/\uFFFC/g, "").trim();
      if (gallery && !pictures.length) continue;
      if (gallery)
        root.replaceChildren(...root.querySelectorAll("[data-epub-picture]"));
      chapters.push({
        path,
        title:
          starts.get(path) ||
          heading ||
          (gallery ? "插图 " : "第 ") +
            (chapters.length + 1) +
            (gallery ? "" : " 节"),
        url: "local:" + id + "/" + chapters.length,
        content: template.innerHTML,
        ...(pictures.length ? { pictures, gallery } : {}),
        site: "本地 EPUB",
        byline: author,
      });
    }
    if (!chapters.length) throw Error("EPUB 没有可读正文或插图");
    let cover;
    const coverId = packageDoc
      .querySelector('meta[name="cover"]')
      ?.getAttribute("content");
    const coverItem =
      items.get(coverId) ||
      Array.from(items.values()).find((el) =>
        el.getAttribute("properties")?.includes("cover-image"),
      );
    if (
      coverItem &&
      !/^(?:[a-z][\w+.-]*:|\/\/)/i.test(coverItem.getAttribute("href"))
    ) {
      const data = files[resolve(opf, coverItem.getAttribute("href"))],
        mime = coverItem.getAttribute("media-type");
      if (
        data &&
        data.length < 2 * 1024 * 1024 &&
        /^image\/(png|jpeg|webp|gif)$/.test(mime)
      ) {
        let binary = "";
        for (let i = 0; i < data.length; i += 8192)
          binary += String.fromCharCode(...data.subarray(i, i + 8192));
        cover = "data:" + mime + ";base64," + btoa(binary);
      }
    }
    const book = localBook(id, title, author, chapters, cover);
    if (starts.size) {
      const toc = book.chapters.filter((c, i) => starts.has(chapters[i].path));
      if (toc.length) {
        book.spine = book.chapters;
        book.chapters = toc;
        let current = toc[0];
        chapters.forEach((chapter, i) => {
          const listed = starts.has(chapter.path);
          if (listed) current = book.spine[i];
          chapter.tocUrl = book.spine[i].tocUrl = current.url;
          chapter.continuation = !listed;
        });
      }
    }
    book.epubRevision = 2;
    if (count) {
      book.illustrated = true;
      (book.spine || book.chapters).forEach((entry, i) => {
        if (chapters[i].gallery) entry.gallery = true;
      });
    }
    return { book, chapters };
  }
  async function files(selected, onProgress = () => {}) {
    if (!selected.length) return [];
    if (selected.length > 9) throw Error("一次最多选择 9 个文件");
    const zip = selected.filter((f) => /\.zip$/i.test(f.name));
    if (zip.length && selected.length !== 1) throw Error("ZIP 请单独选择一个");
    const entries = [];
    for (const f of selected) {
      if (f.size > MAX) throw Error("单文件不能超过 100 MB");
      const bytes = new Uint8Array(await f.arrayBuffer());
      if (/\.zip$/i.test(f.name)) {
        for (const [name, data] of Object.entries(unzip(bytes)))
          if (/\.(txt|epub)$/i.test(name) && !name.startsWith("__MACOSX/"))
            entries.push({ name: name.split("/").at(-1), bytes: data });
      } else entries.push({ name: f.name, bytes });
    }
    if (!entries.length) throw Error("没有找到 TXT 或 EPUB");
    const result = [],
      errors = [];
    for (const [i, entry] of entries.entries()) {
      onProgress(`${i + 1} / ${entries.length} · ${entry.name}`);
      try {
        const parsed = /\.epub$/i.test(entry.name)
          ? await epub(entry.name, entry.bytes)
          : /\.txt$/i.test(entry.name)
            ? await txt(entry.name, entry.bytes)
            : null;
        if (!parsed) throw Error("只支持 TXT／EPUB");
        await ReaderStore.importBook(parsed.book, parsed.chapters);
        result.push(parsed.book);
      } catch (e) {
        errors.push(entry.name + ": " + e.message);
      }
      await new Promise((r) => setTimeout(r, 0));
    }
    return { books: result, errors };
  }
  return { files, txt, epub, decode, unzip };
})();
