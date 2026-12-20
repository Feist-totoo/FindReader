"use strict";
globalThis.ReaderClient = {
  async call(type, data = {}) {
    const result = await browser.runtime.sendMessage({ type, ...data });
    if (!result?.ok) throw Error(result?.error || "后台连接失败");
    return result.data;
  },
  permission(url) {
    const u = new URL(url);
    return browser.permissions.request({
      origins: [u.protocol + "//" + u.hostname + "/*"],
    });
  },
  async permitted(url) {
    const u = new URL(url);
    return browser.permissions.contains({
      origins: [u.protocol + "//" + u.hostname + "/*"],
    });
  },
  read(id, url) {
    location.href =
      browser.runtime.getURL("reader.html") +
      "?book=" +
      encodeURIComponent(id) +
      (url ? "&chapter=" + encodeURIComponent(url) : "");
  },
  shelf() {
    location.href = browser.runtime.getURL("library.html");
  },
  error(error) {
    const el = document.getElementById("notice");
    if (el) {
      el.textContent = error.message || String(error);
      el.hidden = false;
      clearTimeout(this.timer);
      this.timer = setTimeout(() => (el.hidden = true), 6500);
    }
  },
};
