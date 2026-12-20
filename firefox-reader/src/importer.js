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
    for (const ref of packageDoc.querySelectorAll("spine itemref")) {
      if (ref.getAttribute("linear") === "no") continue;
      const item = items.get(ref.getAttribute("idref"));
      if (!item) continue;
      const path = resolve(opf, item.getAttribute("href")),
        doc = new DOMParser().parseFromString(read(path), "text/html");
      doc
        .querySelectorAll("script,style,nav,iframe,form")
        .forEach((el) => el.remove());
      if (!doc.body.textContent.trim()) continue;
      chapters.push({
        title:
          doc.querySelector("h1,h2,h3,title")?.textContent.trim() ||
          "第 " + (chapters.length + 1) + " 节",
        url: "local:" + id + "/" + chapters.length,
        content: doc.body.innerHTML,
        site: "本地 EPUB",
        byline: author,
      });
    }
    if (!chapters.length) throw Error("EPUB 没有可读文字章节");
    let cover;
    const coverId = packageDoc
      .querySelector('meta[name="cover"]')
      ?.getAttribute("content");
    const coverItem =
      items.get(coverId) ||
      Array.from(items.values()).find((el) =>
        el.getAttribute("properties")?.includes("cover-image"),
      );
    if (coverItem) {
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
    return { book: localBook(id, title, author, chapters, cover), chapters };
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
