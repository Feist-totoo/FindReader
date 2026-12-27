import assert from "node:assert/strict";
import { papers, paperHold } from "../app/src/main/assets/atlas/papers.js";

const start = { x: 200, y: 400, timeStamp: 100 };
assert.equal(
  paperHold(start, {
    timeStamp: 760,
    getCoalescedEvents: () => [
      { clientX: 201, clientY: 402, timeStamp: 120 },
      { clientX: 201, clientY: 350, timeStamp: 185 },
    ],
  }),
  false,
);
assert.equal(paperHold(start, { timeStamp: 670 }), true);
assert.equal(paperHold(start, { timeStamp: 381 }), false);

// A compact DOM shim. Hit testing, event dispatch and layout are also
// exercised separately in the packaged desktop app.
const node = () => ({
  children: [],
  style: {},
  dataset: {},
  classList: { add() {}, remove() {}, toggle() {} },
  setAttribute() {},
  setPointerCapture() {},
  offsetTop: 70,
  remove() {
    if (this.parent)
      this.parent.children = this.parent.children.filter((x) => x !== this);
  },
  scrollIntoView() {},
  getAnimations() {
    return [];
  },
  animate(frames, opts) {
    this.frames = frames;
    this.motion = {
      currentTime: 0,
      duration: opts.duration,
      cancel() {
        this.cancelled = true;
      },
    };
    return this.motion;
  },
  replaceChildren() {
    this.children = [];
  },
  append(...els) {
    this.children.push(...els);
    els.forEach((el) => (el.parent = this));
  },
  set innerHTML(v) {
    this.children = v.startsWith("<button") ? [node(), node()] : [];
  },
  querySelector(sel) {
    if (sel === "output") return (this.screen ??= node());
    return node();
  },
  contains(el) {
    return this.children.includes(el);
  },
  closest(sel) {
    return sel === ".paper" && this.className === "paper" ? this : null;
  },
  offsetWidth: 280,
  offsetHeight: 450,
  getBoundingClientRect() {
    return { left: 120, right: 400, top: 92, bottom: 704 };
  },
});
globalThis.innerWidth = 400;
globalThis.innerHeight = 800;
const stage = node();
const card = (k = 0) =>
  stage.children[0].children
    .filter((el) => !el.inert)
    .sort((a, b) => b.style.zIndex - a.style.zIndex)[k];
let hit = 0,
  selected = -1,
  index,
  saved;
globalThis.document = {
  createElement: node,
  body: node(),
  elementFromPoint: () => card(hit),
};
globalThis.sessionStorage = { setItem() {} };
globalThis.localStorage = {
  getItem: () => saved,
  setItem: (key, value) => {
    saved = value;
  },
};
const books = Array.from({ length: 12 }, (_, i) => ({
  id: String(i),
  title: "书籍" + i,
  count: 1,
}));
const input = {
  stage,
  books,
  mode: "minimal",
  initial: 0,
  label: (s) => (index = parseInt(s)),
  select: (i) => (selected = i),
};
let deck = papers(input);
function swipe(x, y, held = false, vx = 0, vy = 0) {
  deck.start({ x: 200, y: 400 });
  if (held) deck.lift();
  deck.drag(x, y);
  deck.release(x, y, { held, vx, vy });
}
const original = card();
const sibling = card(1);
swipe(100, 100, true, 0.42, 0.28);
assert.equal(original, card());
assert.equal(sibling, card(1));
assert.equal(index, 1);
const pose = card().style.transform;
assert.match(pose, /rotate\(-?[1-9]/);
assert.equal(card().frames.length, 33);
hit = 1;
deck.start({ x: 181, y: 410 });
deck.tap({ x: 181, y: 410 }, false);
assert.equal(selected, 1);
swipe(-100, -34, true);
assert.equal(index, 2);
assert.equal(card(1).style.transform, pose);
hit = 0;
swipe(0, -200);
assert.equal(index, 1);
assert.equal(card().style.transform, pose);
swipe(0, 210);
assert.equal(index, 2);
assert.match(card().style.transform, /translate\(0px,0px\)/);
const lowerPose = card(1).style.transform;
const upperPose = card().style.transform;
deck.dispose();
stage.replaceChildren();
deck = papers(input);
assert.equal(card(1).style.transform, lowerPose);
assert.equal(card().style.transform, upperPose);
swipe(0, -13);
assert.equal(index, 2);
swipe(4, -27, false, 0, -0.95);
assert.equal(index, 1);
deck.pinch(200, 400, 200, 400, 5);
assert.equal(stage.children[2].textContent, "200%");
deck.pinch(200, 400, 200, 400, 0.14);
assert.equal(stage.children[2].textContent, "100%");
swipe(192, 0, true);
deck.flush();
assert.deepEqual(JSON.parse(saved).archive, ["0"]);
deck.dispose();
stage.replaceChildren();
deck = papers(input);
deck.focus(0);
assert.equal(document.body.children.at(-1).hidden, false);
assert.ok(!stage.children[0].children.some((el) => el.dataset.index === 0));
deck.back();
for (let i = 0; i < 11; i++) deck.step(1);
deck.flush();
assert.deepEqual(JSON.parse(saved).order, []);
assert.equal(JSON.parse(saved).history.length, 11);
deck.step(1);
deck.step(-1);
deck.flush();
assert.equal(JSON.parse(saved).order.length, 1);
assert.equal(JSON.parse(saved).history.length, 10);
deck.dispose();
console.log(
  "Desk placement, inertial rotation, lower card selection, zoom, archive and restore OK",
);

// Reverse while the top sheet is still leaving. Keep both the DOM node and
// the in-flight transform. No old finish callback may remove a recalled sheet.
stage.replaceChildren();
saved = undefined;
deck = papers(input);
const paper = card(),
  second = card(1);
swipe(0, -112, false, 0, -1.2);
const flight = paper.motion,
  staleFinish = flight.onfinish;
flight.currentTime = flight.duration / 2;
deck.start({ x: 200, y: 400 });
deck.drag(0, 90);
assert.equal(flight.cancelled, true);
assert.equal(
  stage.children[0].children.filter((n) => n.dataset.index === 0).length,
  1,
);
const preview = paper.style.transform;
deck.release(0, 90, { held: false, vx: 0, vy: 1.1 });
assert.equal(card(), paper);
assert.equal(paper.frames[0].transform, preview);
staleFinish();
assert.equal(card(), paper);
assert.equal(card(1), second);
const landing = paper.motion;
landing.currentTime = landing.duration / 2;
hit = 1;
deck.start({ x: 216, y: 492 });
deck.drag(0, -31);
assert.equal(landing.cancelled, true);
deck.release(0, -31, { held: false, vx: 0, vy: 0 });
assert.equal(card(), paper);
assert.equal(card(1), second);
deck.flush();
assert.equal(JSON.parse(saved).poses.length, 0);
assert.deepEqual(JSON.parse(saved).history, []);

// A short pull is cancelled and the original node is still reusable.
hit = 0;
swipe(0, -180);
paper.motion.onfinish();
assert.ok(!stage.children[0].contains(paper));
swipe(0, 22);
assert.equal(card(), second);
assert.ok(paper.inert);
deck.step(-1);
assert.equal(card(), paper);
for (let n = 0; n < 32; n++) {
  deck.step(1);
  deck.step(-1);
}
assert.equal(card(), paper);
assert.equal(card(1), second);
assert.equal(
  stage.children[0].children.filter((n) => n.dataset.index === 0).length,
  1,
);
// A feeder reversal must use the same stack and invalidate any pending
// animation completion for the sheet now coming back through the rollers.
const printer = stage.children.find((n) =>
  n.className.startsWith("paper-printer"),
);
const [up, down] = stage.children.find(
  (n) => n.className === "paper-rocker",
).children;
const pointer = {
  pointerId: 3,
  button: 0,
  isPrimary: true,
  preventDefault() {},
};
assert.equal(printer.screen.textContent, books[0].title);
up.onpointerdown(pointer);
assert.equal(card(), second);
assert.equal(printer.screen.textContent, books[1].title);
assert.equal(deck.back(), true);
up.onpointerup(pointer);
down.onpointerdown(pointer);
down.onpointercancel(pointer);
assert.equal(card(), paper);
assert.equal(printer.screen.textContent, books[0].title);
assert.equal(down.ariaDisabled, "true");
up.onkeydown({ key: "Enter", preventDefault() {} });
up.onkeyup({ key: "Enter" });
assert.equal(card(), second);
deck.step(-1);
assert.equal(card(), paper);
deck.dispose();
assert.deepEqual(JSON.parse(saved).history, []);
console.log(
  "Reversals, short swipes, parked cards and stale animation callbacks OK",
);
