import assert from "node:assert/strict";
import { shelfPlan, swipe } from "../app/src/main/assets/atlas/rooms.js";
import { facets } from "../app/src/main/assets/atlas/fracture.js";
import { random } from "../app/src/main/assets/atlas/materials.js";
import {
  filterBooks,
  parseCommand,
} from "../app/src/main/assets/atlas/terminal.js";
import { track } from "../app/src/main/assets/atlas/voyage.js";

// Both directions share a continuous track. The small settling movement
// at the end must release the camera and align with the incoming shelf.
for (let variant = 0; variant < 5; variant++) {
  for (const direction of [-1, 1]) {
    const start = track(0, variant, direction);
    assert.equal(start.travel, 0);
    assert.equal(start.depart, 0);
    assert.equal(start.assembly, 1);
    let prev = start;
    for (let frame = 1; frame <= 250; frame++) {
      const t = frame / 250;
      const pose = track(t, variant, direction);
      assert.ok(Object.values(pose).every(Number.isFinite));
      if (t < 0.82) assert.ok(pose.travel >= prev.travel);
      assert.ok(pose.depart >= prev.depart && pose.assembly <= prev.assembly);
      assert.ok(Math.abs(pose.travel - prev.travel) < 0.8);
      if (frame === 100) assert.ok(pose.roll * direction > 0.45);
      prev = pose;
    }
    assert.equal(prev.travel, 54);
    assert.equal(prev.assembly, 0);
    assert.equal(prev.depart, 1);
    for (const axis of ["x", "y", "roll", "yaw", "pitch", "speed"])
      assert.ok(Math.abs(prev[axis]) < 1e-8);
  }
}
for (const n of [
  0, 1, 2, 3, 4, 5, 6, 8, 12, 18, 21, 24, 25, 26, 30, 85, 211, 5063,
]) {
  const shelves = shelfPlan(n);
  assert.equal(shelves.length, Math.max(6, Math.ceil(n / 5)));
  let pos = 0;
  for (const { first, end } of shelves) {
    assert.equal(first, n < 6 ? 0 : pos);
    assert.ok(first <= end && end <= first + 5);
    pos = end;
  }
  assert.equal(pos, n);
}
assert.deepEqual(
  shelfPlan(30).map(({ name }) => name),
  ["长安", "佛罗伦萨", "伊斯法罕", "京都", "亚历山大", "雅典"],
);
assert.deepEqual(shelfPlan(31).at(-1), { first: 30, end: 31, name: "长安" });
assert.equal(swipe(11, -88, 392, 804), 1);
assert.equal(swipe(-11, 88, 392, 804), -1);
assert.equal(swipe(20, 11, 392, 804), 0);
for (const aspect of [0.392, 0.48, 1, 1.65, 2.25]) {
  for (const seed of [381, 19, 214, 3381]) {
    let area = 0;
    for (const { polygon } of facets(aspect, random(seed))) {
      assert.ok(polygon.length >= 3);
      let last = polygon.at(-1);
      for (const point of polygon) {
        area += (last[0] * point[1] - last[1] * point[0]) / 2;
        last = point;
      }
    }
    assert.ok(Math.abs(area - 4 * aspect) < 1e-8);
  }
}
const books = [
  { title: "夜航记", author: "林舟", kind: "TXT" },
  { title: "松间集", author: "宋青", kind: "EPUB" },
];
assert.deepEqual(filterBooks(books, "  夜航 txt "), [0]);
assert.deepEqual(filterBooks(books, "宋"), [1]);
assert.deepEqual(filterBooks(books, "不存在"), []);
console.log(
  "Book ranges, swipe direction, flight paths, fragment coverage and CLI matching OK",
);

assert.deepEqual(parseCommand(" info #002 "), { op: "info", index: 1 });
assert.deepEqual(parseCommand("12"), { op: "open", index: 11 });
assert.deepEqual(parseCommand("find 1984"), { op: "find", term: "1984" });
assert.deepEqual(parseCommand("夜航 船"), { op: "find", term: "夜航 船" });
assert.deepEqual(parseCommand("open 夜航 船"), { op: "open", term: "夜航 船" });
assert.deepEqual(parseCommand("NEXT"), { op: "next" });
