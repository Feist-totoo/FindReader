import { ramp } from "./voyage.js";

// A queued destination never changes this rate. Dropped frames and returning
// from a suspended WebView must not fast-forward through an entire shot.
export const flightMs = 3200;
export function frameDelta(last, now) {
  return Math.min(96, Math.max(0, now - last));
}
const releasePhase = 0.28;
export const openingMs = 1580;

export function createWatch() {
  return {
    age: 0,
    leaving: 0,
    travel: 0,
    offset: 0,
    lastOffset: 0,
    impulse: 0,
    velocity: 0,
    twist: 0,
  };
}

// Foreground watch, book geometry, travelling rings and lens all sample
// this one clock. Selection changes add momentum, never reverse the tunnel.
export function advanceWatch(clock, dt, committed) {
  const opening = Math.min(dt, openingMs - clock.age);
  clock.age += opening;
  if (committed) clock.leaving += dt - opening;
  const a = clock.age,
    b = clock.leaving;
  const freeze = ramp(0, 155, a) * (1 - ramp(405, 1050, a));
  const emerge = ramp(370, 1230, a);
  const tear = ramp(390, openingMs, a);
  const center = ramp(0, 735, b);
  const merge = ramp(735, 1480, b);
  const surge = ramp(790, 1670, b);
  // Smoothly pick up the original travelling speed. After this shoulder the
  // same 3200 ms per unit interval applies all the way through the landing.
  const lead = Math.max(0, b - 785);
  const run = lead < 400 ? (lead * lead) / 800 : lead - 200;
  const phase = Math.min(1, releasePhase * tear + run / flightMs);
  const bridge = ramp(0.38, 0.55, phase);
  const veil = ramp(0.075, 0.234, phase) * (1 - bridge);
  const distance = clock.offset - clock.lastOffset;
  clock.lastOffset = clock.offset;
  clock.impulse = Math.min(
    1,
    clock.impulse * Math.exp(-dt / 660) + Math.abs(distance) * 0.18,
  );
  clock.velocity +=
    (clock.impulse - clock.velocity) * (1 - Math.exp(-dt / 225));
  const follow = 1 - Math.exp(-dt / 570);
  clock.twist += (0.135 * Math.tanh(clock.offset / 9) - clock.twist) * follow;
  const drift = 1.15 + 1.48 * clock.velocity;
  clock.travel += (dt / 1000) * veil * (drift + 12.8 * surge);
  return {
    phase,
    freeze,
    emerge,
    center,
    merge,
    bridge,
    veil,
    surge,
    distance: clock.travel,
    twist: clock.twist,
    impact: ramp(940, 1450, b) * (1 - ramp(1450, 1910, b)),
    captions: (1 - ramp(375, 555, a)) * (1 - center),
    list: ramp(690, 1270, a) * (1 - ramp(0, 335, b)),
  };
}
