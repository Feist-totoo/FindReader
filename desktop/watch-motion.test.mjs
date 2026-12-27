import test from "node:test";
import assert from "node:assert/strict";
import {
  createWatch,
  advanceWatch,
  openingMs,
  frameDelta,
  flightMs,
} from "../app/src/main/assets/atlas/watch-motion.js";

test("clock holds the unbroken room, then opens the passage without changing the selection", () => {
  const clock = createWatch();
  const hold = advanceWatch(clock, 175, false);
  assert.equal(hold.freeze, 1);
  assert.equal(hold.phase, 0);
  assert.equal(hold.emerge, 0);
  assert.equal(hold.captions, 1);
  assert.deepEqual(advanceWatch(clock, 175, false), hold);
  const crack = advanceWatch(clock, 540, false);
  assert.ok(crack.emerge > 0 && crack.emerge < 1);
  assert.ok(crack.veil > 0 && crack.veil < 1);
  const cruise = advanceWatch(clock, openingMs - 890, false);
  assert.equal(cruise.emerge, 1);
  assert.equal(cruise.veil, 1);
  assert.equal(cruise.list, 1);
  assert.equal(cruise.center, 0);
});

test("the corridor advances at rest and bounds impulses from very large selections in either direction", () => {
  const clock = createWatch();
  let p = advanceWatch(clock, openingMs, false);
  for (let j = 0; j < 640; j++) {
    if (j === 50) clock.offset = 100000;
    if (j === 102) clock.offset = -99999;
    const next = advanceWatch(clock, 16, false);
    const speed = (next.distance - p.distance) / 0.016;
    assert.ok(speed >= 1.14 && speed <= 2.64);
    assert.ok(Math.abs(next.twist - p.twist) < 0.01);
    assert.equal(p.phase, next.phase);
    p = next;
  }
  assert.ok(clock.velocity < 0.001);
});

test("an early confirmation completes the reveal, centers the watch and absorbs it before landing", () => {
  const clock = createWatch();
  const early = advanceWatch(clock, 240, true);
  assert.equal(early.center, 0);
  advanceWatch(clock, openingMs - 240, true);
  const aligned = advanceWatch(clock, 735, true);
  assert.equal(aligned.center, 1);
  assert.equal(aligned.merge, 0);
  assert.equal(aligned.list, 0);
  let prev = aligned;
  for (let t = 745; t <= 3500; t += 10) {
    const p = advanceWatch(clock, 10, true);
    assert.ok(
      p.phase >= prev.phase && p.phase - prev.phase <= 10 / flightMs + 1e-9,
    );
    assert.ok(p.merge >= prev.merge && p.center === 1);
    if (t > 1480) assert.equal(p.merge, 1);
    if (t < 3200) assert.ok(p.phase < 1);
    prev = p;
  }
  assert.equal(prev.phase, 1);
  assert.equal(prev.veil, 0);
  assert.equal(prev.impact, 0);
});

test("the frame clock never catches up a paused scene in a single frame", () => {
  assert.equal(frameDelta(140, 100), 0);
  assert.equal(frameDelta(140, 173), 33);
  assert.ok(frameDelta(140, 60000) < 100);
  assert.equal(flightMs, 3200);
});
