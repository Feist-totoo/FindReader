import assert from "node:assert/strict";
import { layout } from "../app/src/main/assets/atlas/sky.js";
import { catalog } from "../app/src/main/assets/atlas/catalog.js";
assert.equal(catalog.length, 100);
assert.equal(new Set(catalog.map((a) => a[0])).size, 100);
import {
  aim,
  rotate,
  angles,
  direction,
} from "../app/src/main/assets/atlas/sphere.js";
import { Vector3 } from "../app/src/main/assets/atlas/three.js";
const min = layout(0);
assert.equal(min.length, 7);
const capacity = min.reduce((sum, b) => sum + b.slots.length, 0);
assert.equal(layout(capacity).length, 7);
assert.equal(layout(capacity + 1).length, 8);
const rad = Math.PI / 180;
for (const n of [
  0,
  1,
  capacity,
  capacity + 1,
  100,
  200,
  500,
  700,
  2000,
  5000,
]) {
  const sky = layout(n);
  let next = 0;
  for (const a of sky) {
    assert.equal(a.first, next);
    next += a.slots.length;
    assert(a.ps.every(([x, y]) => Math.hypot(x, y) < 1.001));
    assert(a.edges.every(([i, j]) => a.ps[i] && a.ps[j]));
    // Drift is at most .098 r east/west and .072 r north/south.
    assert(a.r > 0 && Math.abs(a.alt) <= 90 && Number.isFinite(a.az));
    if (a.id < min.length) assert.equal(a.alt, min[a.id].alt);
    for (const b of sky.slice(0, a.id)) {
      const [x, y] = [a.alt * rad, b.alt * rad];
      const gap =
        Math.acos(
          Math.sin(x) * Math.sin(y) +
            Math.cos(x) * Math.cos(y) * Math.cos((a.az - b.az) * rad),
        ) / rad;
      assert(gap >= 1.32 * (a.r + b.r));
    }
  }
  assert(next >= n);
}
// Guangzhou July evening: Ursa Major NW, Cygnus NE, Orion under water.
assert(min[0].az < 0 && min[0].alt > 0 && min[0].alt < 35);
assert(min[1].alt < -40);
assert(min[2].az > 0 && min[2].alt > 35);
const forward = (q) => new Vector3(0, 0, -1).applyQuaternion(q);
for (const sign of [-1, 1]) {
  const q = aim(35, 0);
  const start = forward(q);
  for (let k = 1; k <= 360; k++) {
    rotate(q, 0, sign, rad);
    if (k === 90 || k === 270) {
      const v = forward(q);
      assert(Math.abs(angles(v)[1]) > 89.99);
      // A horizontal drag still moves the view at either pole.
      assert(v.angleTo(forward(rotate(q.clone(), 10, 0, rad))) > 9.99 * rad);
    }
    assert(Math.abs(q.length() - 1) < 1e-9);
  }
  assert(start.distanceTo(forward(q)) < 1e-9);
}
for (const a of layout(700))
  assert(direction(a.az, a.alt).distanceTo(forward(aim(a.az, a.alt))) < 1e-9);
console.log(
  "100 patterns, growth, full sphere, clearance and pole rotations OK",
);
