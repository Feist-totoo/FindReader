import { Quaternion, Vector3 } from "./three.js";
import { anchors } from "./summer.js";

export const D = Math.PI / 180;
const up = new Vector3(0, 1, 0);
const east = new Vector3(1, 0, 0);

// +X east, +Y zenith, -Z north. A level camera has two degrees of freedom.
// The right axis stays horizontal, even where forward has no azimuth.
export function heading(q) {
  const right = east.clone().applyQuaternion(q);
  const forward = new Vector3(0, 0, -1).applyQuaternion(q);
  return [Math.atan2(right.z, right.x) / D, angles(forward)[1]];
}
export function levelTween(from, to, p) {
  const [az, alt] = heading(from);
  const [a, b] = heading(to);
  const shortest = ((a - az + 540) % 360) - 180;
  return aim(az + shortest * p, alt + (b - alt) * p);
}
export function aim(az, alt) {
  return new Quaternion()
    .setFromAxisAngle(up, -az * D)
    .multiply(new Quaternion().setFromAxisAngle(east, alt * D));
}
export function direction(az, alt) {
  const c = Math.cos(alt * D);
  return new Vector3(
    c * Math.sin(az * D),
    Math.sin(alt * D),
    -c * Math.cos(az * D),
  );
}
export function angles(v) {
  return [Math.atan2(v.x, -v.z) / D, Math.atan2(v.y, Math.hypot(v.x, v.z)) / D];
}
export function rotate(q, dx, dy, radiansPerPixel) {
  const [az, alt] = heading(q);
  const scale = radiansPerPixel / D;
  return q.copy(
    aim(az - dx * scale, Math.max(-90, Math.min(90, alt + dy * scale))),
  );
}

// Preserve the original seven and book ordering. Overlapping asterisms
// (e.g. Orion's belt within Orion) move to the nearest open patch.
export function position(items) {
  const centers = [];
  for (const b of items.slice(0, anchors.length)) {
    const [az, alt] = anchors[b.id];
    const basis = aim(az, alt);
    let limit = Math.cos(12 * D);
    let p = direction(az, alt);
    for (let i = 1; centers.some((c) => c.dot(p) > limit); i++) {
      if (i % 500 === 0) limit = (limit + 1) / 2;
      const a = i * 2.39996323,
        d = Math.sqrt(i % 500) * 0.046;
      p = new Vector3(
        Math.sin(d) * Math.cos(a),
        Math.sin(d) * Math.sin(a),
        -Math.cos(d),
      ).applyQuaternion(basis);
    }
    centers.push(p);
  }
  // Keep existing centers when the library grows beyond 100. Seeded
  // sampling with a shrinking exclusion radius avoids rows and duplicates.
  for (let i = anchors.length; i < items.length; i++) {
    let gap = 1.86 / Math.sqrt(i),
      p;
    for (let k = 0; ; k++) {
      const j = i * 119 + k;
      const y = ((j * 0.754877666247) % 1) * 2 - 1;
      p = direction(j * 137.507764, Math.asin(y) / D);
      if (!centers.some((c) => c.distanceToSquared(p) < gap * gap)) break;
      if (k % 32 === 31) gap *= 0.82;
    }
    centers.push(p);
  }
  items.forEach((b, i) => {
    const p = centers[i];
    [b.az, b.alt] = angles(p);
    let dot = -1;
    for (let j = 0; j < centers.length; j++)
      if (i !== j) dot = Math.max(dot, p.dot(centers[j]));
    // Fit unequal artwork radii including drift, silhouette and a small gutter.
    b.r = Math.min(
      13 + 3 * Math.cos(i * 2.7),
      (0.365 * Math.acos(Math.min(1, dot))) / D,
    );
  });
  return items;
}
