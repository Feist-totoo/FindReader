// Local-only adapter for the existing extension reader.
function storage(area) {
  return {
    async get(k) {
      return { [k]: JSON.parse(area.getItem(k) || "null") ?? undefined };
    },
    async set(values) {
      for (const [k, v] of Object.entries(values))
        area.setItem(k, JSON.stringify(v));
    },
    async remove(k) {
      area.removeItem(k);
    },
  };
}
window.browser = {
  runtime: {
    getURL(name) {
      return new URL(
        name === "library.html" ? "index.html" : name,
        location.href,
      ).href;
    },
    async sendMessage(msg) {
      if (msg.type === "saveProgress") {
        await ReaderStore.patch(msg.bookId, {
          progress: msg.progress,
          updated: Date.now(),
        });
        return { ok: true };
      }
      return { ok: false, error: "仅支持本地书籍" };
    },
  },
  permissions: { request: async () => false, contains: async () => false },
  storage: { local: storage(localStorage), session: storage(sessionStorage) },
  tabs: { getCurrent: async () => ({ id: 1 }) },
};
addEventListener(
  "keydown",
  (e) => {
    if (document.querySelector(".picture-viewer[open]")) return;
    if (e.ctrlKey && e.key === "f") {
      e.preventDefault();
      document.getElementById("text-search").click();
    }
    if (e.altKey && e.key === "ArrowLeft") {
      e.stopImmediatePropagation();
      e.preventDefault();
      document.querySelector(".brand").click();
    }
  },
  true,
);
