"use strict";
globalThis.ReaderDownloads = {
  create({
    store,
    load,
    resolveNext,
    readCatalog,
    fingerprint,
    wait = (ms) => new Promise((r) => setTimeout(r, ms)),
  }) {
    const jobs = new Map();
    const ready = (async () => {
      for (const book of await store.all()) {
        if (book.download?.state === "running")
          await store.patch(book.id, {
            download: {
              ...book.download,
              state: "paused",
              message: "上次下载已中断，可继续",
            },
          });
      }
    })();
    async function run(bookId, job) {
      let checkpoint;
      try {
        let book = await store.get(bookId);
        if (!book || book.kind !== "web") throw Error("只支持在线书籍下载");
        const previous = book.download;
        checkpoint =
          previous?.version === 1 &&
          previous.nextUrl &&
          previous.state !== "done"
            ? { ...previous }
            : null;
        if (!checkpoint) {
          if (!book.catalog && book.url && book.url !== book.firstUrl) {
            const chapters = await readCatalog(book.url);
            book = await store.patch(bookId, { chapters, catalog: true });
          }
          const url =
            book.catalog && book.chapters.length
              ? book.chapters[0].url
              : book.firstUrl;
          checkpoint = {
            version: 1,
            nextUrl: url,
            chapterUrl: url,
            count: 0,
            seen: [],
            fingerprints: [],
          };
        }
        const seen = new Set(checkpoint.seen || []),
          bodies = new Set(checkpoint.fingerprints || []);
        await store.patch(bookId, {
          download: { ...checkpoint, state: "running", message: "" },
        });
        let processed = 0;
        while (checkpoint.nextUrl && processed < 2000 && !job.cancel) {
          const url = checkpoint.nextUrl;
          if (seen.has(url)) throw Error("发现循环链接，下载已停止");
          const article = await load(url, bookId);
          const digest = await store.hash(fingerprint(article.content));
          if (bodies.has(digest)) throw Error("网站返回重复正文，下载已停止");
          let result = { next: article.next };
          if (!result.next)
            result = await resolveNext(article, bookId, checkpoint.chapterUrl);
          if (!result.next && result.navigationState !== "end")
            throw Error("未找到后续章节，请刷新目录后继续");
          seen.add(url);
          bodies.add(digest);
          processed++;
          checkpoint = {
            version: 1,
            count: checkpoint.count + 1,
            nextUrl: result.next?.url || null,
            chapterUrl:
              result.next?.kind === "chapter"
                ? result.next.url
                : checkpoint.chapterUrl,
            seen: Array.from(seen),
            fingerprints: Array.from(bodies),
          };
          await store.patch(bookId, {
            download: { ...checkpoint, state: "running", message: "" },
          });
          if (checkpoint.nextUrl && !job.cancel) await wait(700);
        }
        await store.patch(bookId, {
          download: {
            ...checkpoint,
            state: !checkpoint.nextUrl
              ? "done"
              : job.cancel
                ? "paused"
                : "limited",
            message: "",
          },
        });
      } catch (e) {
        await store
          .patch(bookId, {
            download: { ...checkpoint, state: "error", message: e.message },
          })
          .catch(() => {});
      } finally {
        jobs.delete(bookId);
      }
    }
    async function start(bookId) {
      await ready;
      if (jobs.has(bookId)) return { started: false };
      const job = { cancel: false };
      jobs.set(bookId, job);
      job.done = run(bookId, job);
      return { started: true };
    }
    async function cancel(bookId) {
      await ready;
      const job = jobs.get(bookId);
      if (job) {
        job.cancel = true;
        await job.done;
      }
      return { cancelled: true };
    }
    return {
      start,
      cancel,
      ready,
      running: (id) => jobs.has(id),
      settled: (id) => jobs.get(id)?.done || Promise.resolve(),
    };
  },
};
