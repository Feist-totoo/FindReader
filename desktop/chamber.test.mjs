import assert from "node:assert/strict";
import { chamber } from "../app/src/main/assets/atlas/chamber.js";
import { track } from "../app/src/main/assets/atlas/voyage.js";

// The arrival is part of the same 54-unit move, even if two shelves
// share one architectural style. Verify geometry in a DOM-free process.
const styles = new Set();
for (let style = 0; style < 6; style++) {
  const hall = chamber(style, null, null);
  const { root } = hall;
  const depths = new Set();
  const counts = [];
  for (const batch of root.children) {
    assert.ok(batch.isInstancedMesh);
    const finish = batch.geometry.getAttribute("finish");
    assert.equal(finish.count, batch.count);
    assert.equal(batch.instanceColor.count, batch.count);
    assert.ok(batch.instanceMatrix.array.every(Number.isFinite));
    for (let j = 0; j < batch.count; j++) {
      depths.add(Math.round(batch.instanceMatrix.array[16 * j + 14]));
    }
    counts.push(batch.count);
  }
  // Neither the open balcony nor the audience hall has an aisle
  // of tall columns. All chambers are built in depth.
  if (style === 0 || style === 3) {
    for (const batch of root.children) {
      if (batch.geometry.type !== "CylinderGeometry") continue;
      for (let i = 0; i < batch.count; i++) {
        assert.ok(Math.abs(batch.instanceMatrix.array[16 * i + 5]) < 4);
      }
    }
  }
  styles.add(counts.join("/"));
  assert.ok(root.children.length <= 12 && depths.size >= 10);
  hall.place(0, 1);
  assert.equal(root.visible, false);
  for (let frame = 54; frame <= 100; frame++) {
    const pos = track(frame / 100, style % 5, 1);
    hall.place(pos.travel - 54, 0);
    assert.equal(root.visible, true);
    assert.ok(Math.abs(root.position.z - 6 - (pos.travel - 60)) < 1e-8);
  }
  assert.equal(root.position.z, 0);
}
assert.equal(styles.size, 6);
console.log("Six distinct instanced halls, depth and final alignment OK");
