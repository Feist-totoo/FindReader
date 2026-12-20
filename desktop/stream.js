// Stage chapter records in small transactions. Publish the book only after EOF.
async function streamTxt(file, progress) {
  const id = crypto.randomUUID(),
    chapterList = [],
    title = file.name.replace(/\.txt$/i, "");
  const probe = new Uint8Array(await file.slice(0, 131072).arrayBuffer());
  let encoding =
    probe[0] === 255 && probe[1] === 254
      ? "utf-16le"
      : probe[0] === 254 && probe[1] === 255
        ? "utf-16be"
        : "utf-8";
  try {
    new TextDecoder(encoding, { fatal: true }).decode(probe, { stream: true });
  } catch {
    encoding = "gb18030";
  }
  const decoder = new TextDecoder(encoding),
    reader = file.stream().getReader();
  let body = "",
    chapter = title,
    author = "",
    bookName = title,
    tail = "",
    number = 0,
    batch = [],
    size = 0,
    part = 1,
    continued = false;
  const flush = () => {
    if (!body.trim()) return;
    const url = "local:" + id + "/" + chapterList.length,
      head = chapter + (part > 1 ? " · " + part : "");
    const content =
      "<p>" +
      body
        .trim()
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;")
        .replace(/\n+/g, "</p><p>") +
      "</p>";
    batch.push({ title: head, url, content, site: "本地 TXT" });
    chapterList.push({ title: head, url });
    body = "";
  };
  function append(line, fragment) {
    if (!continued) number++;
    const s = line.trim();
    if (!continued && number <= 60 && s.length < 500) {
      if (/^书名[：:]/.test(s)) bookName = s.slice(3).trim() || title;
      if (/^作者[：:]/.test(s)) author = s.slice(3).trim();
      if (!body && !chapterList.length && /^(作者|书名)[：:]/.test(s)) return;
    }
    if (
      !fragment &&
      !continued &&
      s.length < 80 &&
      /^(第\s*[零〇一二三四五六七八九十百千万两壹贰叁肆伍陆柒捌玖拾佰仟\d]+\s*[章节回卷集部篇季话幕讲折]|chapter\s*\d+|序章|尾声)/i.test(
        s,
      )
    ) {
      flush();
      chapter = s;
      part = 1;
    } else if (s) {
      if (body.length + s.length > 24576) {
        flush();
        part++;
      }
      body += (body && !continued ? "\n" : "") + s;
    }
    continued = fragment;
  }
  const db = await new Promise((resolve, reject) => {
    const r = indexedDB.open("findreader-library", 1);
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
  try {
    while (true) {
      const { done, value } = await reader.read();
      size += value?.length || 0;
      tail += decoder.decode(value, { stream: !done });
      const lines = tail.split(/\r\n?|\n/);
      tail = lines.pop();
      for (const line of lines) append(line, false);
      while (tail.length > 24000) {
        const cut = /[\uD800-\uDBFF]/.test(tail[23999]) ? 24001 : 24000;
        append(tail.slice(0, cut), true);
        tail = tail.slice(cut);
      }
      if (done) {
        append(tail, false);
        flush();
      }
      if (batch.length >= 20 || done) {
        await new Promise((resolve, reject) => {
          const tx = db.transaction("chapters", "readwrite");
          tx.oncomplete = resolve;
          tx.onabort = () => reject(tx.error);
          const store = tx.objectStore("chapters");
          for (const ch of batch)
            store.put({ ...ch, key: id + "|" + ch.url, bookId: id });
        });
        batch = [];
        progress(Math.floor((size / file.size) * 100));
      }
      if (done) break;
    }
    if (!chapterList.length) throw Error("没有可读正文");
    const url = chapterList[0].url,
      now = Date.now();
    await ReaderStore.importBook(
      {
        id,
        title: bookName,
        author,
        kind: "local",
        catalog: true,
        added: now,
        updated: now,
        firstUrl: url,
        url,
        chapters: chapterList,
        cachedUrls: chapterList.map((c) => c.url),
        progress: { url, ratio: 0 },
      },
      [],
    );
  } catch (e) {
    await ReaderStore.remove(id);
    throw e;
  } finally {
    db.close();
    reader.releaseLock();
  }
}
