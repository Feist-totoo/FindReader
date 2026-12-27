"use strict";
// Images are hydrated only from local EPUB blobs, after sanitizing the chapter.
globalThis.ReaderPictures = (() => {
  function mount(content, chapter) {
    content.querySelectorAll("span[data-epub-picture]").forEach((marker) => {
      const index = Number(marker.dataset.epubPicture);
      const pic = chapter.pictures[index];
      if (
        !pic ||
        !(pic.blob instanceof Blob) ||
        marker.textContent !== "\uFFFC"
      )
        return;
      const img = document.createElement("img");
      img.className = "epub-image";
      if (pic.note) img.classList.add("epub-note");
      if (pic.width >= pic.height && !chapter.gallery)
        img.classList.add("landscape");
      img.width = pic.width;
      img.height = pic.height;
      img.alt = "插图 " + (index + 1);
      img.dataset.picture = index;
      img.loading = "lazy";
      img.decoding = "async";
      img.draggable = false;
      img.tabIndex = 0;
      img.setAttribute("role", "button");
      img.setAttribute("aria-label", "放大" + img.alt);
      img.onerror = () => {
        img.alt = "插图无法解码";
      };
      img.src = URL.createObjectURL(pic.blob);
      marker.replaceWith(img);
    });
  }
  function release(section) {
    section
      .querySelectorAll("img.epub-image")
      .forEach((image) => URL.revokeObjectURL(image.src));
  }
  function size(container, paged) {
    const height = paged
      ? container.clientHeight
      : Math.max(1, innerHeight - 54);
    container.style.setProperty(
      "--picture-height",
      Math.max(1, height - 1) + "px",
    );
  }
  function hit(image, x, y) {
    const r = image.getBoundingClientRect();
    const w = Number(image.getAttribute("width")),
      h = Number(image.getAttribute("height"));
    const scale = Math.min(r.width / w, r.height / h);
    return (
      Math.abs(x - r.left - r.width / 2) <= (w * scale) / 2 &&
      Math.abs(y - r.top - r.height / 2) <= (h * scale) / 2
    );
  }
  function open(source) {
    if (document.querySelector(".picture-viewer")) return;
    const dialog = document.createElement("dialog");
    dialog.className = "picture-viewer";
    dialog.setAttribute("aria-label", source.alt);
    const image = new Image();
    image.alt = source.alt;
    image.src = source.src;
    image.draggable = false;
    const bar = document.createElement("div");
    bar.className = "picture-tools";
    const points = new Map();
    let scale = 1,
      x = 0,
      y = 0,
      initial = null,
      lastTap = null;
    const clamp = (value, max) => Math.min(max, Math.max(-max, value));
    const width = () => dialog.clientWidth,
      height = () => dialog.clientHeight;
    const naturalW = Number(source.getAttribute("width")),
      naturalH = Number(source.getAttribute("height"));
    function draw() {
      const base = Math.min(width() / naturalW, height() / naturalH);
      const w = naturalW * base,
        h = naturalH * base;
      x = clamp(x, Math.max(0, (w * scale - width()) / 2));
      y = clamp(y, Math.max(0, (h * scale - height()) / 2));
      image.style.width = w + "px";
      image.style.height = h + "px";
      image.style.transform =
        "translate(" + x + "px," + y + "px) scale(" + scale + ")";
      reset.textContent = Math.round(scale * 100) + "%";
      dialog.classList.toggle("magnified", scale > 1);
    }
    function zoom(next, px = width() / 2, py = height() / 2) {
      next = Math.min(64, Math.max(1, next));
      x += (px - width() / 2 - x) * (1 - next / scale);
      y += (py - height() / 2 - y) * (1 - next / scale);
      scale = next;
      draw();
    }
    function control(label, glyph, callback) {
      const button = document.createElement("button");
      button.textContent = glyph;
      button.setAttribute("aria-label", label);
      button.title = label;
      button.onclick = callback;
      bar.append(button);
      return button;
    }
    control("缩小", "−", () => zoom(scale / 1.5));
    const reset = control("适应窗口", "100%", () => zoom(1));
    control("放大", "＋", () => zoom(scale * 1.5));
    control("关闭大图", "×", () => dialog.close());
    function center() {
      const [a, b] = points.values();
      if (!b) return { ...a, distance: 0 };
      return {
        x: (a.x + b.x) / 2,
        y: (a.y + b.y) / 2,
        distance: Math.hypot(b.x - a.x, b.y - a.y),
      };
    }
    dialog.onpointerdown = (e) => {
      if (
        e.target.closest("button,.picture-tools") ||
        e.button !== 0 ||
        points.size === 2
      )
        return;
      dialog.setPointerCapture(e.pointerId);
      points.set(e.pointerId, { x: e.clientX, y: e.clientY });
      initial = points.size === 1 ? center() : null;
      if (!initial) lastTap = null;
    };
    dialog.onpointermove = (e) => {
      if (!points.has(e.pointerId)) return;
      const before = center();
      points.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const after = center();
      if (initial && Math.hypot(after.x - initial.x, after.y - initial.y) > 6)
        initial = null;
      x += after.x - before.x;
      y += after.y - before.y;
      if (before.distance > 1 && after.distance > 1)
        zoom((scale * after.distance) / before.distance, after.x, after.y);
      else draw();
    };
    dialog.onpointerup = (e) => {
      if (!points.delete(e.pointerId) || !initial) return;
      if (
        lastTap &&
        e.timeStamp - lastTap.time < 320 &&
        Math.hypot(initial.x - lastTap.x, initial.y - lastTap.y) < 32
      ) {
        zoom(scale > 1 ? 1 : 2.5, initial.x, initial.y);
        lastTap = null;
      } else lastTap = { ...initial, time: e.timeStamp };
      initial = null;
    };
    dialog.onpointercancel = dialog.onlostpointercapture = (e) =>
      points.delete(e.pointerId);
    dialog.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        zoom(scale * Math.exp(-e.deltaY * 0.0025), e.clientX, e.clientY);
      },
      { passive: false },
    );
    dialog.onkeydown = (e) => {
      e.stopPropagation();
      if (e.key === "Escape") return;
      if (e.key === "+" || e.key === "=") zoom(scale * 1.5);
      else if (e.key === "-") zoom(scale / 1.5);
      else if (e.key === "0") zoom(1);
      else if (e.key.startsWith("Arrow")) {
        x += e.key === "ArrowLeft" ? 64 : e.key === "ArrowRight" ? -64 : 0;
        y += e.key === "ArrowUp" ? 64 : e.key === "ArrowDown" ? -64 : 0;
        draw();
      } else return;
      e.preventDefault();
    };
    dialog.onclose = () => {
      removeEventListener("resize", draw);
      dialog.remove();
    };
    dialog.append(image, bar);
    document.body.append(dialog);
    dialog.showModal();
    addEventListener("resize", draw);
    draw();
  }
  return { mount, release, size, hit, open };
})();
