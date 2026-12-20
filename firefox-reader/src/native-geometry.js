"use strict";
// Direct mathematical port of GalleryCamera.kt, ConstellationField.kt and ShelfSearch.
globalThis.NativeGeometry = (() => {
  const rad = (x) => (x * Math.PI) / 180,
    wrap = (x) => ((x % 360) + 360) % 360,
    clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const direction = (a, e) => {
    a = rad(a);
    e = rad(e);
    return [Math.cos(e) * Math.sin(a), Math.sin(e), Math.cos(e) * Math.cos(a)];
  };
  const dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0),
    add = (a, b) => a.map((v, i) => v + b[i]),
    mul = (v, n) => v.map((x) => x * n);
  function offset(a, e, east, north) {
    const center = direction(a, e),
      len = Math.hypot(east, north);
    if (len < 1e-9) return center;
    a = rad(a);
    e = rad(e);
    const right = [Math.cos(a), 0, -Math.sin(a)],
      up = [
        -Math.sin(e) * Math.sin(a),
        Math.cos(e),
        -Math.sin(e) * Math.cos(a),
      ];
    return add(
      mul(center, Math.cos(rad(len))),
      mul(
        add(mul(right, east / len), mul(up, north / len)),
        Math.sin(rad(len)),
      ),
    );
  }
  function camera(a, e) {
    const forward = direction(a, e);
    a = rad(a);
    e = rad(e);
    const right = [Math.cos(a), 0, -Math.sin(a)],
      up = [
        -Math.sin(e) * Math.sin(a),
        Math.cos(e),
        -Math.sin(e) * Math.cos(a),
      ];
    return (point) => {
      const depth = dot(forward, point);
      return depth > 0.05
        ? { x: dot(right, point) / depth, y: -dot(up, point) / depth, depth }
        : null;
    };
  }
  class Field {
    constructor(count) {
      this.time = 0;
      this.bodies = [];
      const rows = Math.max(1, Math.ceil(Math.sqrt(count / 10)));
      let remaining = count;
      for (let row = 0; row < rows; row++) {
        const columns = Math.ceil(remaining / (rows - row)),
          elevation = 30 + ((row + 0.5) * 40) / rows;
        for (let column = 0; column < columns; column++)
          this.bodies.push({
            azimuth: wrap(((column + (row % 2) * 0.5) * 360) / columns),
            elevation,
            heading: this.bodies.length * 2.399963229728653,
            radius: 8,
          });
        remaining -= columns;
      }
      let radius = Math.min(8, 16 / rows);
      for (let i = 0; i < count; i++)
        for (let j = 0; j < i; j++)
          radius = Math.min(
            radius,
            (Math.acos(
              clamp(
                dot(
                  direction(this.bodies[i].azimuth, this.bodies[i].elevation),
                  direction(this.bodies[j].azimuth, this.bodies[j].elevation),
                ),
                -1,
                1,
              ),
            ) *
              180) /
              Math.PI /
              2.4,
          );
      this.bodies.forEach((b) => (b.radius = radius));
    }
    advance(seconds, active) {
      let remaining = clamp(seconds, 0, 0.2);
      const vectors = this.bodies.map((b) => direction(b.azimuth, b.elevation));
      while (remaining > 0) {
        const dt = Math.min(remaining, 1 / 30);
        remaining -= dt;
        this.time += dt;
        this.bodies.forEach((b, i) => {
          if (!active(i)) return;
          b.heading +=
            (Math.sin(this.time * 0.13 + i * 1.73) * 0.18 +
              Math.sin(this.time * 0.071 + i * 4.1) * 0.11) *
            dt;
          const speed =
              Math.min(0.16, b.radius * 0.045) * (0.8 + (i % 5) * 0.06),
            a = wrap(
              b.azimuth +
                (Math.cos(b.heading) * speed * dt) / Math.cos(rad(b.elevation)),
            ),
            e = b.elevation + Math.sin(b.heading) * speed * dt,
            next = direction(a, e),
            blocked = this.bodies.some(
              (o, j) =>
                j !== i &&
                dot(next, vectors[j]) >
                  Math.cos(rad((b.radius + o.radius) * 1.06)),
            );
          if (e < 30 + b.radius || e > 70 - b.radius) b.heading = -b.heading;
          else if (blocked) b.heading += Math.PI * 0.63;
          else {
            b.azimuth = a;
            b.elevation = e;
            vectors[i] = next;
          }
        });
      }
    }
  }
  const gallery = {
    max: (count) => Math.max(0, count - 1) * 90,
    clamp: (yaw, n) => clamp(yaw, 0, Math.max(0, n - 1) * 90),
    focal: (w) => w / (2 * Math.tan(rad(42))),
    damp(yaw, n) {
      const edge = this.clamp(yaw, n),
        excess = yaw - edge;
      return edge + (excess * 0.35) / (1 + (Math.abs(excess) * 0.35) / 12);
    },
    undamp(yaw, n) {
      const edge = this.clamp(yaw, n),
        excess = clamp(yaw - edge, -11.999, 11.999);
      return edge + excess / (0.35 * (1 - Math.abs(excess) / 12));
    },
    release(yaw, v, n) {
      if (yaw < 0) return 0;
      if (yaw > this.max(n)) return Math.max(0, n - 1);
      return clamp(
        v < -500
          ? Math.floor(yaw / 90) + 1
          : v > 500
            ? Math.ceil(yaw / 90) - 1
            : Math.round(yaw / 90),
        0,
        Math.max(0, n - 1),
      );
    },
    light(angle, right) {
      const t = clamp(1 - Math.abs((right ? angle : -angle) - 90) / 65, 0, 1);
      return t * t * (3 - 2 * t) * 0.42;
    },
    project(
      angle,
      w,
      h,
      bw = 240,
      bh = 360,
      fit = Math.min(1, w / 280, h / 440),
      vertical = 6,
    ) {
      if (w <= 0 || h <= 0 || Math.abs(angle) >= 89) return null;
      const s = Math.sin(rad(angle)),
        c = Math.cos(rad(angle)),
        r = this.focal(w),
        points = [];
      for (let i = 0; i < 4; i++) {
        const x = (i === 0 || i === 3 ? -0.5 : 0.5) * bw * fit,
          y = ((i < 2 ? -0.5 : 0.5) * bh + vertical) * fit,
          z = r * c - x * s;
        if (z < r * 0.05) return null;
        points.push([
          w * 0.5 + (r * (r * s + x * c)) / z,
          h * 0.5 + (r * y) / z,
        ]);
      }
      return points.every((p) => p[0] < 0) || points.every((p) => p[0] > w)
        ? null
        : points;
    },
  };
  // Solve the projective mapping from a rectangle onto the native camera's four corners.
  function homography(points, w, h) {
    const source = [
        [0, 0],
        [w, 0],
        [w, h],
        [0, h],
      ],
      a = [];
    for (let i = 0; i < 4; i++) {
      const [x, y] = source[i],
        [u, v] = points[i];
      a.push(
        [x, y, 1, 0, 0, 0, -u * x, -u * y, u],
        [0, 0, 0, x, y, 1, -v * x, -v * y, v],
      );
    }
    for (let col = 0; col < 8; col++) {
      let pivot = col;
      for (let row = col + 1; row < 8; row++)
        if (Math.abs(a[row][col]) > Math.abs(a[pivot][col])) pivot = row;
      [a[col], a[pivot]] = [a[pivot], a[col]];
      const d = a[col][col];
      if (Math.abs(d) < 1e-10) return null;
      for (let j = col; j <= 8; j++) a[col][j] /= d;
      for (let i = 0; i < 8; i++)
        if (i !== col) {
          const m = a[i][col];
          for (let j = col; j <= 8; j++) a[i][j] -= m * a[col][j];
        }
    }
    const q = a.map((row) => row[8]);
    return `matrix3d(${[q[0], q[3], 0, q[6], q[1], q[4], 0, q[7], 0, 0, 1, 0, q[2], q[5], 0, 1].join(",")})`;
  }
  function hash(s) {
    let h = 5381;
    for (let i = 0; i < s.length; i++)
      h = (Math.imul(h, 33) + s.charCodeAt(i)) | 0;
    return h;
  }
  const palette = [
      "#8c4a32",
      "#3e5a44",
      "#324a66",
      "#9c6b3c",
      "#8a713c",
      "#5c4128",
      "#6b4a56",
      "#2f5550",
    ],
    color = (h) => palette[((h % 8) + 8) % 8];
  const normalize = (s) =>
    s
      .normalize("NFKC")
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]/gu, "");
  function score(title, query) {
    const t = normalize(title),
      q = normalize(query);
    if (!q) return 0;
    if (t === q) return 1000;
    if (t.includes(q)) return 800 - t.indexOf(q);
    const words = query
      .trim()
      .split(/[\s，,、·/]+/)
      .map(normalize)
      .filter(Boolean);
    if (words.length > 1 && words.every((w) => t.includes(w))) return 600;
    if (q.length < 2) return null;
    let cursor = 0;
    for (const c of t) if (q[cursor] === c) cursor++;
    return cursor === q.length ? 300 - (t.length - q.length) : null;
  }
  return {
    rad,
    wrap,
    clamp,
    direction,
    offset,
    camera,
    dot,
    Field,
    gallery,
    homography,
    hash,
    color,
    score,
  };
})();
