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
        b.chapters.findIndex((c) => c.url === b.progress?.url),
      ),
      ratio: b.progress?.ratio || 0,
      added: b.added,
      cover: b.cover,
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
    $("#details h2").textContent = b.title;
    $("#details p").textContent =
      (b.author || "佚名") + "   ·   " + b.chapters.length + " 章";
    $("#read").onclick = () => this.select(id, false);
    $("#remove").onclick = async () => {
      if (confirm("移出《" + b.title + "》？原文件不会被删除。")) {
        await ReaderStore.remove(id);
        details.close();
        await load();
      }
    };
    $("#close").onclick = () => details.close();
    details.showModal();
  },
};
async function add(files) {
  if (busy || !files.length) return;
  $("#files").value = "";
  if (files.length>9 || (files.length>1 && files.some(f=>/\.(rar|zip)$/i.test(f.name))))
    return notice("一次可选 1–9 本书，或单独一个 ZIP / RAR");
  busy=true;
  const errors=[];
  let count=0;
  async function save(file) {
    if(!file.size)throw Error("文件为空");
    if(/\.txt$/i.test(file.name))
      await streamTxt(file,p=>notice(file.name+"  "+p+"%",true));
    else if(/\.epub$/i.test(file.name)){
      const result=await ReaderImport.files([file]);
      if(result.errors.length)throw Error(result.errors[0]);
    }else throw Error("支持 TXT、EPUB、Word、PDF、ZIP 和 RAR");
    count++;
  }
  try {
    for (const file of files) {
      try {
        notice("正在导入 "+file.name,true);
        if(/\.(pdf|docx?|rar|zip)$/i.test(file.name))
          errors.push(...(await extractDocuments(file,save)).map(s=>file.name+" · "+s));
        else await save(file);
      } catch(e){errors.push(file.name+" · "+e.message)}
    }
    await load();
    notice("已添加 "+count+" 本"+(errors.length?"　"+errors.slice(0,4).join(" / "):""));
  }finally{busy=false}
}
$("#add").onclick=()=>$("#files").click();
$("#files").onchange=e=>add([...e.target.files]);
const hint=$("#dropHint");
window.ondragover=e=>{
  e.preventDefault();
  if(!busy&&e.dataTransfer.types.includes("Files"))hint.hidden=false;
};
window.ondragleave=e=>{if(!e.relatedTarget)hint.hidden=true};
window.ondrop=e=>{
  e.preventDefault();
  hint.hidden=true;
  add([...e.dataTransfer.files]);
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
