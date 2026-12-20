import { Vector3 } from "./three.js";
import { D, direction } from "./sphere.js";
import { field } from "./summer.js";
import { random } from "./materials.js";

// Ray-cast the sky at low resolution and draw all stars at display resolution.
// Both sky and ripples use world directions; neither has a seam at a pole.
export function panorama() {
  const rand = random(748);
  const stars = field.map(([az, alt, mag]) => [
    direction(az, alt),
    0.38 + 1.56 * Math.max(0, 1 - mag / 6.3) ** 1.7,
    rand() * 7,
  ]);
  for (let i = 0; i < 3000; i++) {
    stars.push([
      direction(rand() * 360, Math.asin(2 * rand() - 1) / D),
      0.23 + rand() * 0.41,
      rand() * 7,
    ]);
  }
  const surface = document.createElement("canvas");
  const ctx = surface.getContext("2d");
  const pole = direction(286.93, 39.27);
  const waves = Array.from({ length: 1800 }, () => {
    const a = rand() * 360,
      h = -rand() * 5;
    return [direction(a, h), direction(a + 0.16 + rand() * 1.7, h), rand() * 7];
  });
  const noise = Float32Array.from({ length: 65536 }, () => rand());
  function mist(x, y, z) {
    const i = Math.floor(x),
      j = Math.floor(y),
      k = Math.floor(z);
    const a = x - i,
      b = y - j,
      h = z - k,
      p = i + 157 * j + 1951 * k;
    const row = (q) => (1 - a) * noise[q & 65535] + a * noise[(q + 1) & 65535];
    return (
      (1 - h) * ((1 - b) * row(p) + b * row(p + 157)) +
      h * ((1 - b) * row(p + 1951) + b * row(p + 2108))
    );
  }
  let buf, lastView;
  function background(c, w, h, f, right, up, forward) {
    const scale = 278 / Math.max(w, h);
    const cw = Math.ceil(w * scale),
      ch = Math.ceil(h * scale);
    if (!buf || cw !== surface.width || ch !== surface.height) {
      surface.width = cw;
      surface.height = ch;
      buf = ctx.createImageData(cw, ch);
    }
    const view = [w, h, f, right.x, right.y, right.z, up.x, up.y, up.z];
    if (lastView && view.every((v, i) => v === lastView[i])) {
      c.drawImage(surface, 0, 0, w, h);
      return;
    }
    lastView = view;
    const data = buf.data;
    let at = 0;
    for (let j = 0; j < ch; j++) {
      const v = ((0.5 - (j + 0.5) / ch) * h) / f;
      const ax = forward.x + up.x * v,
        ay = forward.y + up.y * v,
        az = forward.z + up.z * v;
      for (let i = 0; i < cw; i++) {
        const u = (((i + 0.5) / cw - 0.5) * w) / f,
          r = 1 / Math.sqrt(1 + v * v + u * u);
        const x = (ax + right.x * u) * r,
          y = (ay + right.y * u) * r,
          z = (az + right.z * u) * r;
        const lat = Math.abs(y),
          galactic = x * pole.x + y * pole.y + z * pole.z,
          band = Math.abs(galactic);
        const haze = 1 / (1 + lat * lat * 24),
          rim = 1 / (1 + lat * lat * 2100);
        const water = y < 0;
        let light = 0;
        if (band < 0.59) {
          const dust =
            mist(6 * x, 6 * y, 6 * z) * 0.52 +
            mist(16 * x, 16 * y, 16 * z) * 0.32 +
            mist(48 * x, 48 * y, 48 * z) * 0.16;
          const lane = galactic + 0.105 * (mist(11 * x, 11 * y, 11 * z) - 0.5);
          light =
            (1 - band / 0.59) ** 2 *
            (0.37 + 1.7 * dust * dust) *
            (1 - 0.43 / (1 + lane * lane * 1400));
        }
        data[at++] = 5 + 15 * haze + 37 * rim + light * (water ? 17 : 63);
        data[at++] =
          (water ? 17 : 10) +
          (water ? 31 : 17) * haze +
          67 * rim +
          light * (water ? 72 : 65);
        data[at++] = (water ? 35 : 39) + 34 * haze + 69 * rim + 96 * light;
        data[at++] = 255;
      }
    }
    ctx.putImageData(buf, 0, 0);
    c.drawImage(surface, 0, 0, w, h);
  }
  return function draw(c, w, h, f, q, t, star) {
    const right = new Vector3(1, 0, 0).applyQuaternion(q);
    const up = new Vector3(0, 1, 0).applyQuaternion(q);
    const forward = new Vector3(0, 0, -1).applyQuaternion(q);
    function project(p) {
      const depth = forward.dot(p);
      if (depth < 0.025) return null;
      return [
        w * 0.5 + (f * right.dot(p)) / depth,
        h * 0.5 - (f * up.dot(p)) / depth,
      ];
    }
    background(c, w, h, f, right, up, forward);
    for (const [v, r, phase] of stars) {
      const p = project(v);
      if (p && p[0] >= 0 && p[0] < w && p[1] >= 0 && p[1] < h)
        star(...p, r, r > 1.41, 0.61 + 0.26 * Math.sin(phase + t * 0.001));
    }
    c.strokeStyle = "#a3eaff";
    for (const [v, end, phase] of waves) {
      const p = project(v);
      if (!p || p[0] < -35 || p[0] > w + 35 || p[1] < -35 || p[1] > h + 35)
        continue;
      const b = project(end);
      if (!b) continue;
      const a = 0.5 + 0.5 * Math.sin(t * 0.0016 + phase);
      c.globalAlpha = (0.04 + 0.4 * a * a) * Math.exp(v.y * 23);
      c.lineWidth = 0.55 + 1.4 * a;
      c.beginPath();
      c.moveTo(...p);
      c.lineTo(...b);
      c.stroke();
    }
    c.globalAlpha = 1;
    return { project, forward };
  };
}
