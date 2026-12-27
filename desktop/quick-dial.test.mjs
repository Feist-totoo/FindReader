import assert from "node:assert/strict";
import test from "node:test";
import { quickDial } from "../app/src/main/assets/atlas/quick-dial.js";

// Model only capture, dimensions and the next animation frame. These tests
// exercise the same handlers as WebView without needing a WebGL context.
function node() {
  const parts = new Map();
  return {
    style: {},
    children: [],
    classList: { add() {}, remove() {} },
    append(...children) {
      this.children.push(...children);
    },
    appendChild(child) {
      this.append(child);
      return child;
    },
    querySelector(selector) {
      if (!parts.has(selector)) parts.set(selector, node());
      return parts.get(selector);
    },
    contains(child) {
      return this === child;
    },
    getBoundingClientRect: () => ({ x: -100, y: 225, width: 200, height: 50 }),
    setAttribute() {},
    setPointerCapture() {},
    focus() {},
    blur() {},
    remove() {},
  };
}
function fixture(scope) {
  let frame;
  globalThis.document = { createElement: node };
  globalThis.matchMedia = () => ({ matches: false });
  globalThis.requestAnimationFrame = (fn) => {
    frame = fn;
    return 1;
  };
  globalThis.cancelAnimationFrame = () => {
    frame = null;
  };
  const stage = node(),
    results = [];
  const dial = quickDial({
    stage,
    scope,
    books: Array.from({ length: 60 }, (_, i) => ({ title: String(i) })),
    initial: () => 7,
    detail: (i) => String(i),
    finish: (i) => results.push(i),
  });
  const [tab, panel] = stage.children;
  const center = panel.querySelector(".dialTarget");
  const event = (x, y, time) => ({
    currentTarget: panel,
    pointerId: 1,
    isPrimary: true,
    button: 0,
    target: center,
    clientX: x,
    clientY: y,
    timeStamp: time,
    stopPropagation() {},
  });
  tab.onclick({ detail: 0 });
  return { dial, panel, results, center, event, tab, frame: () => frame };
}

test("touching a moving watch stops on the visible book without committing", () => {
  const { dial, panel, results, center, event, frame } = fixture(false);
  panel.onpointerdown(event(230, 350, 0));
  panel.onpointermove(event(230, 200, 30));
  panel.onpointerup(event(230, 200, 32));
  assert.equal(center.title, "10");
  frame()(performance.now() + 35);
  const stopped = Number(center.title);
  assert.ok(stopped > 10);
  panel.onpointerdown(event(210, 250, 70));
  assert.equal(frame(), null);
  panel.onpointerup(event(210, 250, 90));
  assert.deepEqual(results, []);
  panel.onpointerdown(event(220, 250, 100));
  panel.onpointerup(event(100, 250, 120));
  assert.deepEqual(results, [stopped]);
  assert.equal(dial.close(), false);
  dial.dispose();
});

test("telescope stays parked until a center press and discards cancelled previews", () => {
  const { dial, panel, results, center, event, tab } = fixture(true);
  dial.key({ key: "End" });
  panel.onwheel({ deltaY: 120, preventDefault() {}, stopPropagation() {} });
  assert.equal(center.title, "59");
  assert.deepEqual(results, []);
  panel.onpointerdown(event(220, 250, 0));
  panel.onpointerup(event(100, 250, 50));
  assert.deepEqual(results, [null]);
  tab.onclick({ detail: 0 });
  assert.equal(center.title, "7");
  dial.key({ key: "PageUp" });
  assert.equal(center.title, "0");
  panel.onpointerdown(event(210, 250, 100));
  panel.onpointerup(event(210, 250, 160));
  assert.deepEqual(results, [null, 0]);
  dial.dispose();
});
