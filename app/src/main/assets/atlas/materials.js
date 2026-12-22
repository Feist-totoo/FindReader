import * as T from "./three.js";
export const mod = (x, n) => ((x % n) + n) % n;
export function random(seed) {
  return () =>
    ((seed = (Math.imul(seed, 1664525) + 1013904223) | 0) >>> 0) / 4294967296;
}
export function texture(w, h, paint) {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const t = new T.CanvasTexture(canvas);
  t.colorSpace = T.SRGBColorSpace;
  t.anisotropy = 4;
  paint(canvas.getContext("2d"), w, h, t);
  return t;
}
export function grain(c, w, h, base, intensity = 1) {
  c.fillStyle = base;
  c.fillRect(0, 0, w, h);
  const r = random(35);
  for (let i = 0; i < 4500; i++) {
    c.fillStyle = r() < 0.5 ? "#ffdf9a" : "#100500";
    c.globalAlpha = r() * 0.14 * intensity;
    c.fillRect(r() * w, r() * h, r() * w * 0.28, 0.8 + r() * 1.4);
  }
  c.globalAlpha = 1;
}
export function center(c, value, x, y, size, max, color = "#ffdf99") {
  c.font = "600 " + size + 'px "Noto Serif CJK SC","Songti SC",serif';
  c.fillStyle = color;
  c.textAlign = "center";
  c.textBaseline = "middle";
  c.fillText(value, x, y, max);
}
// Quiet cloth bindings. The legible title is a screen-space label, so
// lighting, foreshortening and custom cover art cannot obscure it.
export function cover(book, i, style) {
  return texture(384, 512, (c, w, h, t) => {
    const r = random(i * 1511 + 45);
    const scheme = [
      ["#253e52", "#934730", "#315855"],
      ["#492531", "#294553", "#50422e"],
      ["#163259", "#007276", "#452443"],
      ["#4b6964", "#293751", "#964831"],
      ["#054451", "#6c3328", "#242a3b"],
      ["#224469", "#256069", "#663541"],
    ][style];
    grain(c, w, h, scheme[i % 3], 0.51);
    const gold = "#f5d596",
      cx = 202;
    c.strokeStyle = gold;
    c.lineWidth = 3;
    c.strokeRect(32, 16, 336, 480);
    c.fillStyle = "#07060247";
    c.fillRect(0, 0, 23, h);
    c.fillStyle = "#fbe2a86a";
    c.fillRect(24, 0, 3, h);
    c.save();
    c.translate(cx, 165);
    const kind = mod(i + style, 5);
    if (kind === 1) {
      // Sail under a waxing moon
      c.fillStyle = gold;
      c.beginPath();
      c.arc(48, -55, 40, 0, 7);
      c.fill();
      c.fillStyle = scheme[i % 3];
      c.beginPath();
      c.arc(64, -68, 37, 0, 7);
      c.fill();
      c.fillStyle = "#f3dfb9";
      c.beginPath();
      c.moveTo(-18, -96);
      c.lineTo(-18, 54);
      c.lineTo(-108, 54);
      c.fill();
      c.beginPath();
      c.moveTo(-9, -42);
      c.lineTo(-9, 54);
      c.lineTo(63, 54);
      c.fill();
      c.fillStyle = gold;
      c.beginPath();
      c.moveTo(-115, 63);
      c.lineTo(96, 63);
      c.lineTo(52, 91);
      c.lineTo(-87, 91);
      c.fill();
      for (let j = 0; j < 28; j++)
        c.fillRect(-151 + r() * 241, 99 + r() * 50, 17 + r() * 47, 2);
    } else if (kind === 2) {
      for (let d of [-1, 1]) {
        c.beginPath();
        c.moveTo(d * 44, 131);
        c.lineTo(-d * 6, -122);
        c.stroke();
        for (let k = 0; k < 5; k++) {
          c.beginPath();
          c.ellipse(d * (k * 10 + 13), k * 45 - 92, 10, 33, d * 0.66, 0, 7);
          c.fillStyle = k % 2 ? gold : "#c6b485";
          c.fill();
        }
      }
    } else if (kind === 3) {
      c.strokeStyle = gold;
      for (let j = 0; j < 3; j++) {
        c.beginPath();
        c.ellipse(0, 0, 112 - j * 7, 43 + j * 8, j * 0.96, 0, 7);
        c.stroke();
      }
      for (const [x, y, r] of [
        [0, 0, 24],
        [111, 0, 9],
        [-39, -82, 6],
        [-27, 97, 5],
      ]) {
        c.fillStyle = gold;
        c.beginPath();
        c.arc(x, y, r, 0, 7);
        c.fill();
      }
    } else if (kind === 0) {
      c.fillStyle = style === 0 ? "#f5bd74" : "#ffeac3";
      c.beginPath();
      c.arc(38, -24, 64, 0, 7);
      c.fill();
      for (let j = 0; j < 4; j++) {
        c.beginPath();
        c.moveTo(-168, 155);
        for (let x = -168; x <= 164; x += 4)
          c.lineTo(
            x,
            24 + j * 31 + Math.sin(x * 0.023 + i + j * 2) * 29 - r() * 8,
          );
        c.lineTo(164, 155);
        c.fillStyle = ["#9ea895", "#516e69", "#304654", "#1b2f3d"][j];
        c.fill();
      }
      for (let j = 0; j < 4; j++) {
        c.beginPath();
        c.moveTo(-118 + j * 18, -50 + j * 9);
        c.lineTo(-110 + j * 18, -46 + j * 9);
        c.lineTo(-102 + j * 18, -51 + j * 9);
        c.stroke();
      }
    } else {
      c.beginPath();
      c.arc(0, 0, 102, 0, 7);
      c.stroke();
      c.rotate(r() * 3);
      for (let j = 0; j < (style === 2 ? 8 : 12); j++) {
        c.rotate(Math.PI / (style === 2 ? 4 : 6));
        c.beginPath();
        c.moveTo(0, 0);
        c.lineTo(-21, -57);
        c.lineTo(0, -91);
        c.lineTo(21, -57);
        c.closePath();
        c.stroke();
      }
      c.fillStyle = gold;
      c.beginPath();
      c.arc(0, 0, style === 4 ? 41 : 16, 0, 7);
      c.fill();
    }
    c.restore();
    if (book.cover) paintPhoto(c, t, book.cover, w, h, 0.72);
  });
}
// Preserve the whole illustration. A cropped, dim copy fills any margins.
function paintPhoto(c, t, url, w, h, portion) {
  const img = new Image();
  function cancel() {
    img.onload = img.onerror = null;
    t.removeEventListener("dispose", cancel);
  }
  t.addEventListener("dispose", cancel);
  img.onerror = cancel;
  img.onload = () => {
    cancel();
    const height = h * portion,
      x = w / img.width,
      y = height / img.height;
    c.save();
    c.fillStyle = "#161719";
    c.fillRect(0, 0, w, h);
    c.beginPath();
    c.rect(0, 0, w, height);
    c.clip();
    for (const scale of [Math.max(x, y), Math.min(x, y)]) {
      c.globalAlpha = scale > Math.min(x, y) ? 0.23 : 1;
      const dw = img.width * scale,
        dh = img.height * scale;
      c.drawImage(img, (w - dw) / 2, (height - dh) / 2, dw, dh);
    }
    c.restore();
    t.needsUpdate = true;
  };
  img.src = url;
}
export function placard(url) {
  return texture(384, 512, (c, w, h, t) => paintPhoto(c, t, url, w, h, 1));
}
export function binding(b, i) {
  return texture(640, 898, (c, w, h) => {
    const color = ["#1b334c", "#2a463d", "#72362a", "#453146"][i % 4];
    grain(c, w, h, color, 1.1);
    const r = random(i * 13);
    for (let x = 1; x < w; x += 3) {
      c.fillStyle = r() > 0.5 ? "#fff2d30e" : "#0302001a";
      c.fillRect(x, 0, 1, h);
    }
    const wear = c.createLinearGradient(0, 0, w, 0);
    [
      "#09050994",
      "#b37c4938",
      "#1e0d0536",
      "#0000",
      "#e3c78442",
      "#301604cc",
    ].forEach((a, j) =>
      wear.addColorStop([0, 0.04, 0.085, 0.18, 0.989, 1][j], a),
    );
    c.fillStyle = wear;
    c.fillRect(0, 0, w, h);
    c.strokeStyle = "#bea36a7d";
    c.lineWidth = 2;
    c.strokeRect(68, 26, 547, h - 52);
    c.fillStyle = "#e6cd99";
    c.fillRect(410, 43, 145, 549);
    c.lineWidth = 4;
    c.strokeStyle = "#614225";
    c.strokeRect(420, 53, 125, 529);
    const title = [...(b?.title || "待展")].slice(0, 8),
      size = Math.min(84, 480 / title.length);
    title.forEach((a, j) =>
      center(c, a, 483, 84 + size * (j + 0.5), size, 99, "#27180e"),
    );
    c.strokeStyle = "#b23623";
    c.lineWidth = 6;
    c.strokeRect(84, 733, 114, 115);
    [..."觅览珍藏"].forEach((a, j) =>
      center(
        c,
        a,
        166 - 51 * Math.floor(j / 2),
        765 + 51 * (j % 2),
        46,
        44,
        "#ab371e",
      ),
    );
  });
}
