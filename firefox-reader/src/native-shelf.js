"use strict";
// Browser port of MainActivity's shelf Views, CloudShelfView and HemisphereSkyView.
// CSS pixels are Android dp; NativeGeometry retains the original camera equations.
globalThis.NativeShelf = class NativeShelf {
  constructor(root, { read, manage, onPosition }) {
    this.root = root;
    this.read = read;
    this.manage = manage;
    this.onPosition = onPosition;
    this.books = [];
    this.style = "cloud";
    this.index = 0;
    this.yaw = 0;
    this.pitch = 50;
    this.zoom = 1;
    this.focused = -1;
    this.time = 0;
    this.last = 0;
    this.frame = 0;
    this.nodes = [];
    this.alive = true;
    this.canvas = document.createElement("canvas");
    this.canvas.className = "shelf-canvas";
    this.canvas.setAttribute("aria-hidden", "true");
    this.ctx = this.canvas.getContext("2d");
    this.layer = document.createElement("div");
    this.layer.className = "native-layer";
    root.replaceChildren(this.canvas, this.layer);
    this.resize = new ResizeObserver(() => this.layout());
    this.resize.observe(root);
    this.reduced = matchMedia("(prefers-reduced-motion: reduce)");
    root.addEventListener("pointerdown", (e) => this.down(e));
    root.addEventListener("pointermove", (e) => this.move(e));
    root.addEventListener("pointerup", (e) => this.up(e));
    root.addEventListener("pointercancel", () => this.cancelGesture());
    root.addEventListener(
      "click",
      (e) => {
        if (performance.now() < (this.suppressClickUntil || 0)) {
          e.preventDefault();
          e.stopImmediatePropagation();
        }
      },
      true,
    );
    root.addEventListener("keydown", (e) => {
      if (["ArrowLeft", "ArrowRight"].includes(e.key)) {
        e.preventDefault();
        this.navigate(e.key === "ArrowRight" ? 1 : -1);
      }
    });
    document.addEventListener("visibilitychange", () => {
      this.last = 0;
      if (document.hidden) {
        cancelAnimationFrame(this.frame);
        this.stopHold();
      } else this.tick();
    });
    fetch("constellations.json")
      .then((r) => r.json())
      .then((p) => {
        this.patterns = p;
        if (this.style === "galaxy") this.build();
      });
    this.tick();
  }
  get w() {
    return this.root.clientWidth;
  }
  get h() {
    return this.root.clientHeight;
  }
  count() {
    return this.style === "minimal" || this.style === "gallery"
      ? Math.max(1, this.books.length)
      : Math.max(
          this.style === "galaxy" ? 7 : 1,
          Math.ceil(this.books.length / 7),
        );
  }
  set(books, style) {
    const changed =
      this.style !== style ||
      this.books.map((b) => [b.id, b.title, b.cover].join("|")).join("\n") !==
        books.map((b) => [b.id, b.title, b.cover].join("|")).join("\n");
    this.books = books;
    if (this.style !== style) {
      this.index = 0;
      this.yaw = 0;
      this.pitch = 50;
      this.zoom = 1;
      this.focused = -1;
    }
    this.style = style;
    this.index = Math.min(this.index, this.count() - 1);
    this.root.dataset.style = style;
    if (changed) this.build();
    this.position();
  }
  element(tag, cls, text) {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text != null) el.textContent = text;
    return el;
  }
  cover(book, hash, title, cls = "native-cover") {
    const cover = this.element("span", cls);
    cover.style.background = `linear-gradient(135deg,${NativeGeometry.color(hash)},${NativeGeometry.color(hash >>> 5)})`;
    if (
      book.cover &&
      /^data:image\/(png|jpeg|webp|gif);base64,/.test(book.cover)
    ) {
      const img = this.element("img");
      img.src = book.cover;
      img.alt = "";
      cover.append(img);
    } else cover.append(this.element("span", "native-cover-title", title));
    return cover;
  }
  bookButton(book, i, cls) {
    const el = this.element("button", "book " + cls);
    el.dataset.id = book.id;
    el.dataset.index = i;
    el.setAttribute("aria-label", book.title);
    el.oncontextmenu = (e) => {
      e.preventDefault();
      this.manage(book);
    };
    el.onclick = () => {
      if (this.style === "minimal" && i !== this.index) this.go(i);
      else if (this.style === "gallery" && Math.abs(this.yaw - i * 90) > 0.5)
        this.go(i);
      else this.read(book);
    };
    return el;
  }
  build() {
    this.pageLayer?.getAnimations().forEach((a) => a.cancel());
    this.turning = false;
    this.pageLayer = null;
    this.cancelGesture();
    this.travel = null;
    this.layer.replaceChildren();
    this.nodes = [];
    this.focusId = null;
    this.card = null;
    this.layer.style.opacity = "1";
    this.layer.style.transform = "";
    if (this.style === "galaxy") {
      this.buildSky();
      return;
    }
    if (!this.books.length && this.style !== "antique") {
      this.layer.append(this.element("div", "native-empty", "0本"));
      this.draw();
      return;
    }
    if (this.style === "minimal") {
      const tray = this.element("div", "arc-tray");
      this.layer.append(tray);
      this.books.forEach((b, i) => {
        const card = this.bookButton(b, i, "arc-card"),
          inner = this.element("span", "arc-inner"),
          hash = NativeGeometry.hash(b.id + b.title),
          chip = this.element("span", "arc-chip");
        chip.style.background = NativeGeometry.color(hash);
        inner.append(
          chip,
          this.element("span", "arc-number", String(i + 1).padStart(2, "0")),
          this.cover(b, hash, b.title.slice(0, 6)),
          this.element("strong", "arc-title", b.title),
        );
        card.append(inner);
        this.layer.append(card);
        this.nodes.push(card);
      });
      for (const direction of [-1, 1]) {
        const button = this.element(
          "button",
          "arc-switch " + (direction < 0 ? "previous" : "following"),
          direction < 0 ? "‹" : "›",
        );
        button.setAttribute("aria-label", direction < 0 ? "上一本" : "下一本");
        button.onclick = () => {
          if (!this.held) this.navigate(direction);
        };
        button.onpointerdown = (e) => {
          e.stopPropagation();
          this.stopHold();
          this.held = false;
          let count = 0;
          const repeat = () => {
            this.held = true;
            this.navigate(direction);
            this.hold = setTimeout(repeat, ++count > 6 ? 95 : 160);
          };
          this.hold = setTimeout(repeat, 500);
        };
        for (const event of ["pointerup", "pointercancel", "pointerleave"])
          button.addEventListener(event, () => this.stopHold());
        this.layer.append(button);
      }
    } else if (this.style === "antique") {
      const cabinet = this.element("div", "antique-cabinet");
      this.pageLayer = this.element("div", "antique-pages");
      cabinet.append(this.pageLayer);
      this.layer.append(cabinet);
      const desk = this.element("canvas", "antique-desk");
      desk.width = 340;
      desk.height = 66;
      this.drawDesk(desk.getContext("2d"));
      this.layer.append(desk);
      this.buildAntique();
    } else if (this.style === "cloud") {
      this.pageLayer = this.element("div", "cloud-layer");
      this.layer.append(this.pageLayer);
      this.buildCloud();
    } else if (this.style === "gallery") {
      this.books.forEach((b, i) => {
        const bay = this.bookButton(b, i, "gallery-bay"),
          hash = NativeGeometry.hash(b.id),
          pedestal = this.element("img", "gallery-pedestal");
        pedestal.src = "native-pedestal.svg";
        pedestal.alt = "";
        const glass = this.element("img", "gallery-glass");
        glass.src = "native-glass.svg";
        glass.alt = "";
        const plaque = this.element("span", "gallery-plaque");
        plaque.append(
          this.element("small", "", String(i + 1).padStart(3, "0")),
          this.element("strong", "", b.title),
        );
        bay.append(pedestal, this.cover(b, hash, b.title), glass, plaque);
        this.layer.append(bay);
        this.nodes.push(bay);
      });
      this.yaw = this.index * 90;
    }
    this.layout();
    this.position();
  }
  buildAntique() {
    this.pageLayer.replaceChildren();
    this.nodes = [];
    const books = this.books.slice(this.index * 7, this.index * 7 + 7);
    for (let row = 0; row < 2; row++) {
      const shelf = this.element("div", "antique-shelf"),
        rack = this.element("div", "antique-rack");
      (row === 0 ? books.slice(0, 4) : books.slice(4, 7)).forEach((b, slot) => {
        const i = this.index * 7 + (row === 0 ? slot : slot + 4),
          hash = NativeGeometry.hash(b.id + b.title),
          width =
            row === 0
              ? Math.min(70, Math.trunc((this.w - 72) / 4 - 8))
              : Math.min(80, Math.trunc((this.w - 72) / 3 - 16)),
          card = this.bookButton(b, i, "antique-book"),
          title = /[\u4e00-\u9fff]/.test(b.title)
            ? Array.from(b.title.replace(/\s/g, ""))
                .slice(0, width < 60 ? 5 : 7)
                .join("\n")
            : b.title;
        card.style.width = width + "px";
        card.style.height = Math.trunc(width * 1.52) + "px";
        card.style.marginInline = (row === 0 ? 4 : 8) + "px";
        card.style.rotate = ((hash % 9) - 4) * 0.9 + "deg";
        card.style.fontSize =
          (width < 75
            ? b.title.length > 7
              ? 10
              : 11.5
            : b.title.length > 7
              ? 11.5
              : 13) + "px";
        card.append(this.cover(b, hash, title));
        rack.append(card);
        this.nodes.push(card);
      });
      shelf.append(rack, this.element("div", "antique-board"));
      this.pageLayer.append(shelf);
    }
  }
  buildCloud() {
    this.pageLayer.replaceChildren();
    this.nodes = [];
    this.focusId = null;
    const colors = ["#ffffff", "#f9dfd3", "#435973", "#fff0e5"];
    this.books.slice(this.index * 7, this.index * 7 + 7).forEach((b, j) => {
      const card = this.bookButton(b, this.index * 7 + j, "cloud-book");
      card.style.setProperty("--cloud", colors[this.index % 4]);
      const cloud = this.element("span", "cloud-shape");
      for (let n = 0; n < 4; n++) cloud.append(this.element("i", "cloud-part"));
      card.append(cloud, this.cover(b, NativeGeometry.hash(b.id), b.title));
      this.pageLayer.append(card);
      this.nodes.push(card);
    });
    this.layoutCloud();
  }
  layoutCloud() {
    const top = 100,
      rows = Math.max(1, Math.ceil(this.nodes.length / 2)),
      cell = Math.max(112, this.h - top - 68) / rows,
      scale = Math.min(1, cell / 124, this.w / 320);
    this.nodes.forEach((node, i) => {
      const solo = i === this.nodes.length - 1 && this.nodes.length % 2 === 1;
      node.nativeX = this.w * (solo ? 0.5 : i % 2 === 0 ? 0.26 : 0.74) - 66;
      node.nativeY = top + cell * (Math.floor(i / 2) + 0.5) - 56;
      node.nativeScale = scale;
    });
    this.paintCloud();
  }
  paintCloud() {
    if (!this.pageLayer) return;
    const t = this.time;
    this.nodes.forEach((node, i) => {
      const selected = node.dataset.id === this.focusId,
        x = this.focusId
          ? selected
            ? (this.w - 132) / 2
            : node.nativeX
          : node.nativeX +
            (this.reduced.matches ? 0 : Math.sin(t * 0.21 + i * 2.1) * 8),
        y = this.focusId
          ? selected
            ? (this.h - 112) / 2
            : node.nativeY
          : node.nativeY +
            (this.reduced.matches ? 0 : Math.sin(t * 0.34 + i * 1.7) * 5),
        scale = this.focusId ? (selected ? 1.5 : 0.85) : node.nativeScale;
      node.style.transform = `translate(${x}px,${y}px) scale(${scale})`;
      node.style.opacity = this.focusId && !selected ? ".18" : "1";
      node.style.zIndex = selected ? "2" : "1";
    });
  }
  layout() {
    if (!this.w || !this.h) return;
    const d = Math.min(devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(this.w * d);
    this.canvas.height = Math.round(this.h * d);
    this.ctx.setTransform(d, 0, 0, d, 0, 0);
    if (this.style === "minimal") this.layoutMinimal(false);
    if (this.style === "cloud") this.layoutCloud();
    if (this.style === "antique" && this.pageLayer) this.buildAntique();
    if (this.style === "gallery") this.layoutGallery();
    this.draw();
  }
  layoutMinimal(animate = true, drag = 0) {
    const n = this.nodes.length,
      sink = Math.min(this.h * 0.31, Math.max(0, this.h * 0.5 - 165 - 60));
    this.nodes.forEach((node, i) => {
      let o = (i - this.index + n) % n;
      if (o > n / 2) o -= n;
      node.hidden = Math.abs(o) > 4;
      node.inert = Math.abs(o) > 4;
      node.style.transition =
        animate && !this.reduced.matches
          ? `transform ${this.held ? 100 : 240}ms cubic-bezier(.15,.7,.2,1),opacity 240ms`
          : "none";
      const ao = Math.abs(o),
        dir = o > 0 ? 1 : -1,
        x =
          o === 0 ? drag : dir * (86 + Math.min(ao - 1, 3) * 62) + drag * 0.25,
        y = o === 0 ? 0 : sink,
        rotate = o === 0 ? drag * 0.03 : dir * (8 + Math.min(ao, 4) * 2.2);
      node.style.transform = `translate(${x}px,${y}px) rotate(${rotate}deg)`;
      node.style.zIndex = String(o === 0 ? 60 : 40 - Math.min(ao, 8));
      node.style.opacity =
        o === 0 ? "1" : String(Math.max(0.4, 1 - (ao - 1) * 0.2));
      node.setAttribute("aria-current", o === 0 ? "true" : "false");
    });
  }
  layoutGallery() {
    const g = NativeGeometry.gallery;
    this.root.dataset.yaw = this.yaw.toFixed(3);
    this.nodes.forEach((node, i) => {
      const angle = i * 90 - this.yaw,
        corners = g.project(angle, this.w, this.h),
        matrix = corners && NativeGeometry.homography(corners, 240, 360);
      node.hidden = !matrix;
      node.inert = Math.abs(angle) >= 0.5;
      node.style.transform = matrix || "";
      node.style.zIndex = String(1000 - Math.round(Math.abs(angle)));
    });
    this.draw();
  }
  position() {
    this.onPosition?.(this.index, this.count(), this.style);
    this.root.dataset.index = this.index;
    this.root.dataset.sky = this.index % 4;
  }
  navigate(delta) {
    if (this.style === "galaxy") {
      if (this.focused >= 0) this.overview();
      else {
        this.yaw = NativeGeometry.wrap(this.yaw + delta * 50);
        this.draw();
      }
      return;
    }
    const n = this.count(),
      target =
        this.style === "minimal" || this.style === "antique"
          ? (this.index + delta + n) % n
          : NativeGeometry.clamp(this.index + delta, 0, n - 1);
    this.go(target);
  }
  go(target, done = () => {}) {
    target = NativeGeometry.clamp(target, 0, this.count() - 1);
    if (this.style === "minimal") {
      this.index = target;
      this.layoutMinimal();
      this.position();
      done();
      return;
    }
    if (this.style === "gallery") {
      this.index = target;
      this.animate(
        280,
        { yaw: this.yaw },
        { yaw: target * 90 },
        () => {
          this.layoutGallery();
        },
        done,
        2.8,
      );
      this.position();
      return;
    }
    if (this.turning) return;
    const direction = target >= this.index ? 1 : -1;
    if (target === this.index || this.reduced.matches) {
      this.index = target;
      this.style === "antique" ? this.buildAntique() : this.buildCloud();
      this.position();
      this.draw();
      done();
      return;
    }
    this.turning = true;
    const layer = this.pageLayer,
      antique = this.style === "antique";
    layer.style.transformOrigin =
      direction > 0 ? "left center" : "right center";
    const from = this.skyColors(),
      to = this.skyColors(target);
    this.skyTransition = { from, to, start: performance.now() };
    const out = layer.animate(
      [
        { opacity: 1, transform: "none" },
        {
          opacity: 0,
          transform: antique
            ? `perspective(1800px) rotateY(${-direction * 66}deg)`
            : `translateX(${-direction * this.w * 0.18}px)`,
        },
      ],
      { duration: 150, fill: "forwards", easing: "ease-out" },
    );
    out.finished
      .then(() => {
        out.cancel();
        this.index = target;
        antique ? this.buildAntique() : this.buildCloud();
        this.position();
        const incoming = layer.animate(
          [
            {
              opacity: 0,
              transform: antique
                ? `perspective(1800px) rotateY(${direction * 66}deg)`
                : `translateX(${direction * this.w * 0.18}px)`,
            },
            { opacity: 1, transform: "none" },
          ],
          { duration: 240, easing: "cubic-bezier(.15,.7,.2,1)" },
        );
        incoming.finished
          .then(() => {
            this.turning = false;
            done();
          })
          .catch(() => {});
      })
      .catch(() => (this.turning = false));
  }
  animate(duration, start, end, update, done = () => {}, power = 3.6) {
    if (this.reduced.matches) {
      Object.assign(this, end);
      update();
      done();
      return;
    }
    this.travel = {
      startTime: performance.now(),
      duration,
      start,
      end,
      update,
      done,
      power,
    };
  }
  focus(id) {
    const i = this.books.findIndex((b) => b.id === id);
    if (i < 0) return;
    if (this.style === "galaxy") {
      this.focusGroup(Math.floor(i / 7), () => {
        const p = this.project(this.starVector(Math.floor(i / 7), i % 7));
        if (p) this.showCard(this.books[i], p);
      });
      return;
    }
    if (
      this.style === "gallery" &&
      Math.abs(i * 90 - this.yaw) > 180 &&
      !this.reduced.matches
    ) {
      this.layer
        .animate([{ opacity: 1 }, { opacity: 0.1 }], { duration: 120 })
        .finished.then(() => {
          this.yaw = i * 90 - (i * 90 > this.yaw ? 90 : -90);
          this.go(i);
          this.layer.animate([{ opacity: 0.1 }, { opacity: 1 }], {
            duration: 280,
          });
        });
      return;
    }
    this.go(
      this.style === "minimal" || this.style === "gallery"
        ? i
        : Math.floor(i / 7),
      () => {
        if (this.style === "cloud") {
          this.focusId = id;
          this.nodes.forEach(
            (n) =>
              (n.style.transition = this.reduced.matches
                ? "none"
                : "transform 280ms cubic-bezier(.15,.7,.2,1),opacity 280ms"),
          );
          this.paintCloud();
        } else if (this.style === "antique") {
          const node = this.nodes.find((n) => n.dataset.id === id);
          if (node && !this.reduced.matches)
            node.animate(
              [
                { transform: "translateY(-14px) scale(1.06)" },
                { transform: "none" },
              ],
              { duration: 280, easing: "ease-out" },
            );
        }
      },
    );
  }
  down(e) {
    if (e.button !== 0 || e.target.closest(".arc-switch,.star-back,.star-card"))
      return;
    this.travel = null;
    this.drag = {
      x: e.clientX,
      y: e.clientY,
      lastX: e.clientX,
      lastY: e.clientY,
      time: performance.now(),
      velocity: 0,
      yaw: NativeGeometry.gallery.undamp(this.yaw, this.books.length),
      moved: false,
      target: e.target.closest(".book"),
    };
    this.press = setTimeout(() => {
      if (this.drag && !this.drag.moved) {
        this.drag.long = true;
        const target = this.drag.target;
        if (target) this.manage(this.books[Number(target.dataset.index)]);
        else if (this.style === "galaxy") {
          const star = this.findStar(e.offsetX, e.offsetY);
          if (star) this.manage(star.book);
        }
      }
    }, 500);
  }
  move(e) {
    const d = this.drag;
    if (!d) return;
    const dx = e.clientX - d.x,
      dy = e.clientY - d.y,
      now = performance.now();
    if (Math.hypot(dx, dy) > 8) {
      d.moved = true;
      clearTimeout(this.press);
    }
    if (!d.moved) return;
    if (this.style === "galaxy" && this.focused < 0) {
      const focal =
        ((this.w * 0.5) / Math.tan(NativeGeometry.rad(37.5))) * this.zoom;
      this.yaw = NativeGeometry.wrap(
        this.yaw +
          (((d.lastX - e.clientX) / focal) * 180) /
            Math.PI /
            Math.max(0.35, Math.cos(NativeGeometry.rad(this.pitch))),
      );
      this.pitch = NativeGeometry.clamp(
        this.pitch - (((d.lastY - e.clientY) / focal) * 180) / Math.PI,
        20,
        80,
      );
      this.draw();
    } else if (Math.abs(dx) > Math.abs(dy) * 1.2) {
      if (this.style === "minimal") this.layoutMinimal(false, dx);
      if (this.style === "gallery") {
        this.yaw = NativeGeometry.gallery.damp(
          d.yaw - (dx * 90) / Math.max(1, this.w * 0.78),
          this.books.length,
        );
        this.layoutGallery();
      }
    }
    if (now > d.time)
      d.velocity = ((e.clientX - d.lastX) / (now - d.time)) * 1000;
    d.lastX = e.clientX;
    d.lastY = e.clientY;
    d.time = now;
  }
  up(e) {
    const d = this.drag;
    if (!d) return;
    clearTimeout(this.press);
    const dx = e.clientX - d.x,
      dy = e.clientY - d.y;
    this.drag = null;
    if (d.moved || d.long) this.suppressClickUntil = performance.now() + 400;
    if (this.style === "gallery") {
      if (d.moved)
        this.go(
          NativeGeometry.gallery.release(
            this.yaw,
            d.velocity,
            this.books.length,
          ),
        );
    } else if (this.style === "minimal" && d.moved) {
      if (Math.abs(dx) > 70 || Math.abs(d.velocity) > 800)
        this.navigate(
          (Math.abs(d.velocity) > 800 ? d.velocity : dx) < 0 ? 1 : -1,
        );
      else this.layoutMinimal();
    } else if (
      ["antique", "cloud"].includes(this.style) &&
      Math.abs(dx) > (this.style === "cloud" ? 45 : 42) &&
      Math.abs(dx) > Math.abs(dy) * 1.3
    )
      this.navigate(dx < 0 ? 1 : -1);
    else if (this.style === "cloud" && this.focusId && !d.target) {
      this.focusId = null;
      this.buildCloud();
    } else if (this.style === "galaxy" && !d.moved && !d.long) {
      const r = this.root.getBoundingClientRect(),
        x = e.clientX - r.left,
        y = e.clientY - r.top;
      if (this.focused < 0) {
        const candidates = this.field.bodies
          .map((b, i) => {
            const p = this.project(
                NativeGeometry.direction(b.azimuth, b.elevation),
              ),
              edge = this.project(
                NativeGeometry.offset(b.azimuth, b.elevation, b.radius, 0),
              );
            if (!p) return null;
            const distance = Math.hypot(p.x - x, p.y - y),
              radius = edge ? Math.hypot(edge.x - p.x, edge.y - p.y) : 0;
            return distance < radius + 12 ? { i, distance } : null;
          })
          .filter(Boolean)
          .sort((a, b) => a.distance - b.distance);
        if (candidates[0]) this.focusGroup(candidates[0].i);
      } else {
        const star = this.findStar(x, y);
        if (star) this.showCard(star.book, star.point);
      }
    }
  }
  cancelGesture() {
    clearTimeout(this.press);
    this.drag = null;
    this.stopHold();
  }
  stopHold() {
    clearTimeout(this.hold);
  }
  skyColors(index = this.index) {
    return [
      ["#9bcff5", "#e9f5ff"],
      ["#66426e", "#f5a480"],
      ["#071022", "#223551"],
      ["#eabdc1", "#f7e8cd"],
    ][index % 4];
  }
  tick(now = performance.now()) {
    cancelAnimationFrame(this.frame);
    if (document.hidden) return;
    const dt = this.last ? Math.min(0.1, (now - this.last) / 1000) : 0;
    this.last = now;
    if (!this.reduced.matches) this.time += dt;
    if (this.travel) {
      const t = this.travel,
        f =
          1 -
          Math.pow(1 - Math.min(1, (now - t.startTime) / t.duration), t.power);
      for (const key of Object.keys(t.end))
        this[key] = t.start[key] + (t.end[key] - t.start[key]) * f;
      t.update();
      if (f >= 1) {
        this.travel = null;
        t.done();
      }
    }
    if (this.style === "galaxy" && this.field && !this.reduced.matches) {
      this.field.advance(dt, (i) => this.books.length >= (i + 1) * 7);
      if (this.focused >= 0 && !this.travel && !this.drag) {
        this.yaw = this.field.bodies[this.focused].azimuth;
        this.pitch = this.field.bodies[this.focused].elevation;
      }
    }
    if (this.style === "cloud") this.paintCloud();
    this.draw();
    this.frame = requestAnimationFrame((t) => this.tick(t));
  }
  gradient(c, x0, y0, x1, y1, colors) {
    const g = c.createLinearGradient(x0, y0, x1, y1);
    colors.forEach((color, i) =>
      g.addColorStop(i / (colors.length - 1), color),
    );
    return g;
  }
  draw() {
    const c = this.ctx,
      w = this.w,
      h = this.h;
    if (!w || !h) return;
    c.clearRect(0, 0, w, h);
    if (this.style === "cloud") {
      let colors = this.skyColors();
      if (this.skyTransition) {
        const t = Math.min(
            1,
            (performance.now() - this.skyTransition.start) / 390,
          ),
          lerp = (a, b) => {
            const channels = [1, 3, 5].map((i) =>
              Math.round(
                parseInt(a.slice(i, i + 2), 16) * (1 - t) +
                  parseInt(b.slice(i, i + 2), 16) * t,
              ),
            );
            return `rgb(${channels})`;
          };
        colors = this.skyTransition.from.map((v, i) =>
          lerp(v, this.skyTransition.to[i]),
        );
        if (t >= 1) this.skyTransition = null;
      }
      c.fillStyle = this.gradient(c, 0, 0, 0, h, colors);
      c.fillRect(0, 0, w, h);
      const x = w * 0.78,
        y = h * 0.17,
        g = c.createRadialGradient(x, y, 0, x, y, 88);
      g.addColorStop(0, this.index % 4 === 2 ? "#8cb5eb22" : "#fff8dc44");
      g.addColorStop(1, this.index % 4 === 2 ? "#8cb5eb00" : "#fff8dc00");
      c.fillStyle = g;
      c.beginPath();
      c.arc(x, y, 88, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = this.index % 4 === 2 ? "#dce7ffbb" : "#fff8deaa";
      c.beginPath();
      c.arc(x, y, 22, 0, 7);
      c.fill();
    } else if (this.style === "gallery") this.drawGallery(c, w, h);
    else if (this.style === "galaxy" && this.field) this.drawSky(c, w, h);
  }
  drawGallery(c, w, h) {
    const G = NativeGeometry.gallery;
    c.fillStyle = "#100b06";
    c.fillRect(0, 0, w, h);
    c.fillStyle = this.gradient(c, 0, h * 0.72, 0, h, ["#1d140c", "#0d0805"]);
    c.fillRect(0, h * 0.72, w, h * 0.28);
    let left = 0,
      right = 0;
    for (
      let i = Math.max(0, Math.floor(this.yaw / 90) - 1);
      i <= Math.min(this.books.length - 1, Math.ceil(this.yaw / 90) + 1);
      i++
    ) {
      const a = i * 90 - this.yaw;
      left = Math.max(left, G.light(a, false));
      right = Math.max(right, G.light(a, true));
      const strength = NativeGeometry.clamp(1 - Math.abs(a) / 55, 0, 1);
      if (!strength) continue;
      c.save();
      c.translate(G.focal(w) * Math.tan(NativeGeometry.rad(a)), 0);
      c.globalAlpha = strength;
      const glow = c.createRadialGradient(
        w * 0.5,
        h * 0.2,
        0,
        w * 0.5,
        h * 0.2,
        w * 0.55,
      );
      glow.addColorStop(0, "#ffe0a024");
      glow.addColorStop(1, "transparent");
      c.fillStyle = glow;
      c.fillRect(0, 0, w, h * 0.7);
      const breath = this.reduced.matches
        ? 1
        : 0.9 - 0.1 * Math.cos((this.time * Math.PI) / 5.5);
      c.fillStyle = this.gradient(c, 0, 0, 0, h * 0.62, [
        `rgba(255,230,172,${0.337 * breath})`,
        `rgba(255,230,172,${0.125 * breath})`,
        "transparent",
      ]);
      c.beginPath();
      c.moveTo(w * 0.5 - 45, 0);
      c.lineTo(w * 0.5 + 45, 0);
      c.lineTo(w * 0.5 + 115, h * 0.62);
      c.lineTo(w * 0.5 - 115, h * 0.62);
      c.closePath();
      c.fill();
      c.restore();
    }
    for (const [isRight, strength] of [
      [false, left],
      [true, right],
    ]) {
      c.save();
      c.globalAlpha = strength;
      c.translate(isRight ? w - 90 : 0, 0);
      c.scale(1, h / 180);
      const g = c.createRadialGradient(
        isRight ? 99 : -9,
        67.5,
        0,
        isRight ? 99 : -9,
        67.5,
        112.5,
      );
      g.addColorStop(0, "#ffd18a60");
      g.addColorStop(0.5, "#e8af5520");
      g.addColorStop(1, "transparent");
      c.fillStyle = g;
      c.fillRect(0, 0, 90, 180);
      c.restore();
    }
    this.root.dataset.leftLight = left.toFixed(3);
    this.root.dataset.rightLight = right.toFixed(3);
    c.strokeStyle = "#c9a25e24";
    c.lineWidth = 1;
    const nearest = Math.round(G.clamp(this.yaw, this.books.length) / 90);
    for (let wall = nearest - 1; wall <= nearest + 1; wall++) {
      const a = wall * 90 + 45 - this.yaw;
      if (Math.abs(a) >= 80) continue;
      const x = w * 0.5 + G.focal(w) * Math.tan(NativeGeometry.rad(a));
      if (x < 0 || x > w) continue;
      const depth = 1 / (1.4142 * Math.cos(NativeGeometry.rad(a))),
        ceil = h * 0.5 - h * 0.4 * depth,
        floor = h * 0.5 + h * 0.28 * depth;
      c.beginPath();
      c.moveTo(x, ceil);
      c.lineTo(x, floor);
      c.lineTo(w * 0.5 + (x - w * 0.5) * 2.2, h);
      c.stroke();
    }
  }
  drawDesk(c) {
    const ellipse = (x, y, rx, ry, color) => {
      c.fillStyle = color;
      c.beginPath();
      c.ellipse(x, y, rx, ry, 0, 0, 7);
      c.fill();
    };
    ellipse(70, 46, 34, 12, "#2e2318");
    ellipse(70, 42.5, 26, 8, "#171310");
    c.strokeStyle = "#51402a";
    c.lineWidth = 1.6;
    c.beginPath();
    c.ellipse(70, 46, 34, 12, 0, 0, 7);
    c.stroke();
    c.fillStyle = "#7a5a34";
    c.beginPath();
    [
      [150, 8],
      [158, 12],
      [138, 56],
      [132, 60],
      [134, 52],
    ].forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
    c.closePath();
    c.fill();
    c.strokeStyle = "#4a3620";
    c.stroke();
    ellipse(132, 60, 4.5, 4.5, "#14100c");
    c.fillStyle = "#b99c6b";
    c.fillRect(148, 6, 10, 5);
    c.fillStyle = "#191512";
    c.beginPath();
    c.roundRect(205, 40, 30, 12, 2);
    c.fill();
    c.strokeStyle = "#4a423a";
    c.stroke();
    c.fillStyle = "#ede2c8";
    c.beginPath();
    c.roundRect(255, 34, 60, 22, 3);
    c.fill();
    c.strokeStyle = "#b9a582";
    c.stroke();
    c.strokeStyle = "#c9ba98";
    c.beginPath();
    c.moveTo(262, 34);
    c.lineTo(262, 56);
    c.moveTo(312, 34);
    c.lineTo(312, 56);
    c.stroke();
  }
  buildSky() {
    if (!this.patterns) return;
    const G = NativeGeometry;
    this.field = new G.Field(Math.max(7, Math.ceil(this.books.length / 7)));
    this.offsets = this.field.bodies.map((_, i) => {
      const a = G.rad(((i * 17) % 42) - 21);
      return this.patterns[i % 100].points.map((p) => [
        p[0] * Math.cos(a) - p[1] * Math.sin(a),
        p[0] * Math.sin(a) + p[1] * Math.cos(a),
      ]);
    });
    this.dust = Array.from({ length: 480 }, (_, i) =>
      G.direction(
        G.wrap(i * 137.507764),
        (Math.asin((i + 0.5) / 480) * 180) / Math.PI,
      ),
    );
    this.focused = -1;
    this.zoom = 1;
    this.back = this.element("button", "star-back", "‹");
    this.back.hidden = true;
    this.back.setAttribute("aria-label", "返回星图");
    this.back.onclick = () => {
      if (this.card) {
        this.card.remove();
        this.card = null;
      } else this.overview();
    };
    this.layer.append(this.back);
    const accessible = this.element("div", "sr-only star-accessibility");
    this.field.bodies.forEach((_, i) => {
      const b = this.element("button", "", `星座 ${i + 1}`);
      b.onclick = () => this.focusGroup(i);
      accessible.append(b);
    });
    this.layer.append(accessible);
    this.root.dataset.constellations = this.field.bodies.length;
    this.layout();
  }
  project(vector) {
    const p = NativeGeometry.camera(this.yaw, this.pitch)(vector);
    if (!p) return null;
    const f = ((this.w * 0.5) / Math.tan(NativeGeometry.rad(37.5))) * this.zoom;
    return { x: this.w * 0.5 + p.x * f, y: this.h * 0.5 + 30 + p.y * f };
  }
  starVector(i, slot) {
    const b = this.field.bodies[i],
      p = this.offsets[i][slot];
    return NativeGeometry.offset(
      b.azimuth,
      b.elevation,
      p[0] * b.radius * 0.72,
      -p[1] * b.radius * 0.72,
    );
  }
  findStar(x, y) {
    if (this.focused < 0 || this.travel) return null;
    return this.offsets[this.focused]
      .map((_, slot) => {
        const book = this.books[this.focused * 7 + slot],
          point = this.project(this.starVector(this.focused, slot));
        return book && point
          ? { book, point, d: Math.hypot(point.x - x, point.y - y) }
          : null;
      })
      .filter((p) => p && p.d <= 30)
      .sort((a, b) => a.d - b.d)[0];
  }
  focusGroup(i, done = () => {}) {
    if (this.focused < 0) {
      this.savedYaw = this.yaw;
      this.savedPitch = this.pitch;
    }
    this.focused = i;
    this.back.hidden = false;
    const b = this.field.bodies[i],
      targetYaw =
        this.yaw + (NativeGeometry.wrap(b.azimuth - this.yaw + 180) - 180);
    this.animate(
      420,
      { yaw: this.yaw, pitch: this.pitch, zoom: this.zoom },
      { yaw: targetYaw, pitch: b.elevation, zoom: 22 / b.radius },
      () => this.draw(),
      () => {
        this.root.dataset.focused = i;
        this.accessibleStars();
        done();
      },
    );
  }
  accessibleStars() {
    this.layer.querySelector(".star-slots")?.remove();
    if (this.focused < 0) return;
    const list = this.element("div", "sr-only star-slots");
    this.books
      .slice(this.focused * 7, this.focused * 7 + 7)
      .forEach((book, j) => {
        const b = this.element("button", "", book.title);
        b.onclick = () =>
          this.showCard(book, this.project(this.starVector(this.focused, j)));
        list.append(b);
      });
    this.layer.append(list);
  }
  overview() {
    this.card?.remove();
    this.card = null;
    this.focused = -1;
    this.root.dataset.focused = "-1";
    this.layer.querySelector(".star-slots")?.remove();
    this.animate(
      420,
      { yaw: this.yaw, pitch: this.pitch, zoom: this.zoom },
      {
        yaw:
          this.yaw + NativeGeometry.wrap(this.savedYaw - this.yaw + 180) - 180,
        pitch: this.savedPitch,
        zoom: 1,
      },
      () => this.draw(),
      () => (this.back.hidden = true),
    );
  }
  showCard(book, p) {
    this.card?.remove();
    const card = this.element("div", "star-card"),
      cover = this.cover(book, NativeGeometry.hash(book.id), book.title),
      button = this.element("button", "star-read", "阅读");
    button.setAttribute("aria-label", "阅读 " + book.title);
    button.onclick = () => this.read(book);
    card.append(cover);
    if (book.cover) card.append(this.element("strong", "", book.title));
    card.append(button);
    card.oncontextmenu = (e) => {
      e.preventDefault();
      this.manage(book);
    };
    this.layer.append(card);
    this.card = card;
    if (!this.reduced.matches)
      card.animate(
        [
          {
            transform: `translate(${(p.x - this.w / 2) * 0.65}px,${(p.y - this.h / 2) * 0.65}px) scale(.92)`,
            opacity: 0,
          },
          { transform: "none", opacity: 1 },
        ],
        { duration: 280, easing: "cubic-bezier(.15,.7,.2,1)" },
      );
  }
  drawSky(c, w, h) {
    const G = NativeGeometry,
      g = c.createRadialGradient(
        w * 0.5,
        h * 0.45,
        0,
        w * 0.5,
        h * 0.45,
        Math.max(w, h) * 0.75,
      );
    g.addColorStop(0, "#132541");
    g.addColorStop(0.5, "#080f22");
    g.addColorStop(1, "#030713");
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
    const project = (v) => this.project(v);
    c.strokeStyle = "#3f638c18";
    c.lineWidth = 0.65;
    const curve = (points) => {
      c.beginPath();
      let connected = false;
      points.forEach((v) => {
        const p = project(v);
        if (!p || Math.abs(p.x) > w * 4 || Math.abs(p.y) > h * 4) {
          connected = false;
          return;
        }
        if (connected) c.lineTo(p.x, p.y);
        else c.moveTo(p.x, p.y);
        connected = true;
      });
      c.stroke();
    };
    for (const e of [30, 50, 70])
      curve(Array.from({ length: 121 }, (_, i) => G.direction(i * 3, e)));
    for (let a = 0; a < 360; a += 45)
      curve(Array.from({ length: 31 }, (_, i) => G.direction(a, i * 3)));
    const circle = (p, r, color) => {
      c.fillStyle = color;
      c.beginPath();
      c.arc(p.x, p.y, r, 0, Math.PI * 2);
      c.fill();
    };
    this.dust.forEach((v, i) => {
      const p = project(v);
      if (p)
        circle(
          p,
          i % 9 === 0 ? 0.9 : 0.55,
          i % 9 === 0 ? "#8ea9cf88" : "#5a709740",
        );
    });
    const focal = ((w * 0.5) / Math.tan(G.rad(37.5))) * this.zoom;
    this.field.bodies.forEach((body, i) => {
      if (!project(G.direction(body.azimuth, body.elevation))) return;
      const targetZoom = 22 / body.radius,
        fade =
          this.focused < 0 || this.focused === i
            ? 1
            : G.clamp(1 - (this.zoom - 1) / (targetZoom - 1), 0, 1);
      if (fade < 0.01) return;
      const points = this.offsets[i].map((_, j) =>
        project(this.starVector(i, j)),
      );
      if (
        !points.some(
          (p) => p && p.x >= -40 && p.x <= w + 40 && p.y >= 0 && p.y <= h,
        )
      )
        return;
      const lit = G.clamp(this.books.length - i * 7, 0, 7),
        pulse =
          lit === 7 && !this.reduced.matches
            ? 0.78 + Math.sin(this.time * 1.35 + i * 2.3) * 0.22
            : 1;
      c.lineWidth = lit > 0 ? 0.85 : 0.65;
      this.patterns[i % 100].lines.forEach(([a, b]) => {
        if (!points[a] || !points[b]) return;
        c.globalAlpha = fade * pulse;
        c.strokeStyle = a < lit && b < lit ? "#96b9f7aa" : "#5e739e48";
        c.beginPath();
        c.moveTo(points[a].x, points[a].y);
        c.lineTo(points[b].x, points[b].y);
        c.stroke();
      });
      const glow = Math.min(12, focal * Math.tan(G.rad(body.radius * 0.12)));
      points.forEach((p, j) => {
        if (!p) return;
        const has = j < lit;
        c.globalAlpha = fade * (has ? pulse : 1);
        if (has) {
          const g = c.createRadialGradient(
            p.x,
            p.y,
            0,
            p.x,
            p.y,
            Math.max(0.1, glow),
          );
          g.addColorStop(0, "#8bafff88");
          g.addColorStop(0.5, "#8bafff18");
          g.addColorStop(1, "transparent");
          circle(p, glow, g);
        }
        circle(
          p,
          Math.min(glow * 0.28, has ? 2.1 : 1.4),
          has ? "#e0ecff" : "#6b7c9c80",
        );
      });
      c.globalAlpha = 1;
      if (this.zoom < 1.5) {
        const p = project(
          G.offset(body.azimuth, body.elevation, 0, -body.radius * 0.87),
        );
        if (p) {
          c.fillStyle = "#8294b590";
          c.font = `${Math.min(10, glow * 1.6)}px system-ui`;
          c.textAlign = "center";
          c.fillText(String(lit), p.x, p.y);
        }
      }
    });
    c.globalAlpha = 1;
  }
};
