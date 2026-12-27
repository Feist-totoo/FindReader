const $ = (s) => document.querySelector(s);
let list = [],
  mode = localStorage.getItem("style"),
  busy = false,
  timeout;
function notice(msg, persist = false) {
  clearTimeout(timeout);
  $("#notice").textContent = msg;
  $("#notice").hidden = false;
  if (!persist) timeout = setTimeout(() => ($("#notice").hidden = true), 4200);
}
const coverUrls = new Map();
function artwork(b) {
  return coverUrls.get(b.id) || b.cover;
}
async function normalizeCover(file) {
  if (!file.size || file.size > 48 * 1024 * 1024)
    throw Error("请选择 48 MB 以内的图片");
  const image = await createImageBitmap(file, {
    imageOrientation: "from-image",
  });
  try {
    const canvas = document.createElement("canvas");
    const k = Math.min(1, 900 / Math.max(image.width, image.height));
    canvas.width = Math.max(1, Math.round(image.width * k));
    canvas.height = Math.max(1, Math.round(image.height * k));
    const c = canvas.getContext("2d");
    c.fillStyle = "#fff";
    c.fillRect(0, 0, canvas.width, canvas.height);
    c.imageSmoothingQuality = "high";
    c.drawImage(image, 0, 0, canvas.width, canvas.height);
    const jpeg = await new Promise((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", 0.92),
    );
    if (!jpeg) throw Error("封面转换失败");
    return jpeg;
  } finally {
    image.close();
  }
}
function switchTo(key) {
  mode = atlas.resolveStyle(key);
  localStorage.setItem("style", mode);
  document
    .querySelectorAll("nav button")
    .forEach((b) => b.classList.toggle("active", b.dataset.mode === mode));
  $("#count").textContent = list.length + " 本";
  atlas.mount(
    mode,
    list.map((b) => ({
      id: b.id,
      title: b.title,
      author: b.author,
      kind: b.cover ? "EPUB" : "本地",
      count: b.chapters.length,
      ci: Math.max(
        0,
        b.chapters.findIndex((c) => c.url === (b.spine?.find(part=>part.url===b.progress?.url)?.tocUrl || b.progress?.url)),
      ),
      ratio: b.progress?.ratio || 0,
      added: b.added,
      cover: artwork(b),
    })),
  );
}
async function load() {
  list = (await ReaderStore.all()).sort((a, b) => a.added - b.added);
  if (!list.length && !localStorage.getItem("welcomed")) {
    const { book, chapters } = await ReaderImport.txt(
      "觅览 · 快捷键.txt",
      new TextEncoder().encode(
        "第一章 导入文件\n用鼠标拖动，或用方向键和滚轮切换书架。右键管理，回车阅读。按 F1 重播当前书架演示。\n拖入 TXT、EPUB、Word、PDF 或单个 ZIP、RAR，或按 Ctrl+O 选择文件。按 Ctrl+F 搜索书籍。\n第二章 阅读\n单击中央呼出阅读工具。方向键或 PageUp、PageDown 翻页，Ctrl+F 查找，Alt+← 返回书架。",
      ),
    );
    await ReaderStore.importBook(book, chapters);
    list = [book];
    localStorage.setItem("welcomed", "yes");
  }
  for (const url of coverUrls.values()) URL.revokeObjectURL(url);
  coverUrls.clear();
  for (const b of list)
    if (b.customCover instanceof Blob)
      coverUrls.set(b.id, URL.createObjectURL(b.customCover));
  switchTo(mode);
}
window.Desktop = {
  select(id, menu) {
    if (!menu) {
      sessionStorage.setItem("last-" + mode, id);
      location.href = "reader.html?book=" + encodeURIComponent(id);
      return;
    }
    const b = list.find((b) => b.id === id),
      details = $("#details");
    if (!b) return;
    $("#details h2").textContent = b.title;
    $("#details p").textContent =
      (b.author || "佚名") + "   ·   " + b.chapters.length + " 章";
    if (!details.open) details.showModal();
    const picker = $("#pickCover"),
      upload = $("#uploadCover"),
      reset = $("#resetCover"),
      preview = $("#preview"),
      status = $("#coverStatus");
    status.textContent = "";
    preview.hidden = !artwork(b);
    if (artwork(b)) preview.src = artwork(b);
    else preview.removeAttribute("src");
    reset.hidden = !b.customCover;
    upload.textContent = b.customCover ? "更换封面" : "自定义封面";
    upload.onclick = () => {
      picker.value = "";
      picker.click();
    };
    picker.onchange = () => {
      if (picker.files[0]) change(picker.files[0]);
    };
    reset.onclick = () => change(null);
    async function change(file) {
      const actions = [...details.querySelectorAll("button")];
      actions.forEach((btn) => (btn.disabled = true));
      details.oncancel = (e) => e.preventDefault();
      try {
        status.textContent = "正在更新封面…";
        await ReaderStore.patch(id, {
          customCover: file ? await normalizeCover(file) : null,
        });
        details.close();
        await load();
        atlas.focus(id);
      } catch (e) {
        status.textContent =
          e.name === "InvalidStateError" ? "无法读取这张图片" : e.message;
      } finally {
        actions.forEach((btn) => (btn.disabled = false));
        details.oncancel = null;
      }
    }
    $("#read").onclick = () => this.select(id, false);
    $("#remove").onclick = async () => {
      if (confirm("移出《" + b.title + "》？原文件不会被删除。")) {
        await ReaderStore.remove(id);
        details.close();
        await load();
      }
    };
    $("#close").onclick = () => details.close();
  },
};
async function add(files) {
  if (busy || !files.length) return;
  $("#files").value = "";
  if (
    files.length > 9 ||
    (files.length > 1 && files.some((f) => /\.(rar|zip)$/i.test(f.name)))
  )
    return notice("一次可选 1–9 本书，或单独一个 ZIP / RAR");
  busy = true;
  const errors = [];
  let count = 0;
  async function save(file) {
    if (!file.size) throw Error("文件为空");
    if (/\.txt$/i.test(file.name))
      await streamTxt(file, (p) => notice(file.name + "  " + p + "%", true));
    else if (/\.epub$/i.test(file.name)) {
      const result = await ReaderImport.files([file]);
      if (result.errors.length) throw Error(result.errors[0]);
    } else throw Error("支持 TXT、EPUB、Word、PDF、ZIP 和 RAR");
    count++;
  }
  try {
    for (const file of files) {
      try {
        notice("正在导入 " + file.name, true);
        if (/\.(pdf|docx?|rar|zip)$/i.test(file.name))
          errors.push(
            ...(await extractDocuments(file, save)).map(
              (s) => file.name + " · " + s,
            ),
          );
        else await save(file);
      } catch (e) {
        errors.push(file.name + " · " + e.message);
      }
    }
    await load();
    notice(
      "已添加 " +
        count +
        " 本" +
        (errors.length ? "　" + errors.slice(0, 4).join(" / ") : ""),
    );
  } finally {
    busy = false;
  }
}
$("#add").onclick = () => $("#files").click();
$("#files").onchange = (e) => add([...e.target.files]);
const hint = $("#dropHint");
window.ondragover = (e) => {
  e.preventDefault();
  if (!busy && e.dataTransfer.types.includes("Files")) hint.hidden = false;
};
window.ondragleave = (e) => {
  if (!e.relatedTarget) hint.hidden = true;
};
window.ondrop = (e) => {
  e.preventDefault();
  hint.hidden = true;
  if (!document.querySelector("dialog[open]")) add([...e.dataTransfer.files]);
};
$("#help").onclick = () => atlas.guide();
for (const b of document.querySelectorAll("nav button"))
  b.onclick = () => {
    switchTo(b.dataset.mode);
    b.blur();
  };
function results() {
  const terms = $("#keyword").value.toLowerCase().trim().split(/\s+/),
    box = $("#results");
  box.replaceChildren();
  for (const b of list.filter((b) =>
    terms.every((s) => (b.title + " " + b.author).toLowerCase().includes(s)),
  )) {
    const btn = document.createElement("button");
    btn.textContent = b.title + "   ·   " + (b.author || "佚名");
    if (artwork(b)) {
      const img = new Image();
      img.alt = "";
      img.loading = "lazy";
      img.src = artwork(b);
      btn.prepend(img);
    }
    btn.onclick = () => {
      $("#finder").close();
      atlas.focus(b.id);
    };
    box.append(btn);
  }
  if (!box.children.length) box.textContent = "未找到相关书籍";
}
$("#keyword").oninput = results;
$("#search").onclick = () => {
  $("#finder").showModal();
  $("#keyword").select();
  results();
};
window.onkeydown = (e) => {
  if (e.key === "Enter" && e.target === $("#keyword")) {
    $("#results button")?.click();
    return;
  }
  if (e.ctrlKey && ["f", "o"].includes(e.key)) {
    e.preventDefault();
    $(e.key === "f" ? "#search" : "#add").click();
  }
};
addEventListener("atlas-ready", () => load().catch((e) => notice(e.message)));
