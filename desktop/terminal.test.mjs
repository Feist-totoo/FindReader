import test from "node:test";
import assert from "node:assert/strict";
import {
  filterBooks,
  pageOf,
  pageCommand,
  parseCommand,
  progressOf,
} from "../app/src/main/assets/atlas/terminal.js";

test("CLI lists seven books per page and rejects requests outside the library", () => {
  const ids = Array.from({ length: 17 }, (_, i) => i);
  assert.deepEqual(pageOf(ids, 1), { pages: 3, rows: ids.slice(0, 7) });
  assert.deepEqual(pageOf(ids, 2), { pages: 3, rows: ids.slice(7, 14) });
  assert.deepEqual(pageOf(ids, 3), { pages: 3, rows: [14, 15, 16] });
  for (const n of [0, -1, 1.5, 4, Infinity]) assert.equal(pageOf(ids, n), null);
  assert.deepEqual(pageOf([], 1), { pages: 0, rows: [] });
  assert.equal(pageOf(ids.slice(0, 14), 3), null);
});
test("CLI echoes page commands and keeps global book numbers after filtering", () => {
  const books = Array.from({ length: 17 }, (_, i) => ({
    title: i % 2 ? "诗选 " + i : "山水",
    author: "王维",
  }));
  const filter = "王维 诗选";
  const numbers = filterBooks(books, filter);
  assert.deepEqual(pageOf(numbers, 2), { pages: 2, rows: [15] });
  assert.equal(pageCommand(2, filter), "find 王维 诗选 --page 2");
  assert.deepEqual(parseCommand(pageCommand(2, filter)), {
    op: "find",
    term: filter,
    page: 2,
  });
  assert.deepEqual(parseCommand(pageCommand(1)), {
    op: "ls",
    term: "",
    page: 1,
  });
  assert.deepEqual(parseCommand("open 16"), { op: "open", index: 15 });
  assert.deepEqual(parseCommand("reboot"), { op: "reboot" });
  assert.deepEqual(parseCommand("find 1984 --page 2"), {
    op: "find",
    term: "1984",
    page: 2,
  });
});
test("CLI numeric shortcuts accept page numbers for ls and book numbers for open", () => {
  const ids = Array.from({ length: 17 }, (_, i) => i);
  assert.deepEqual(parseCommand("LS 02"), parseCommand("ls --page 2"));
  assert.deepEqual(
    pageOf(ids, parseCommand("ls 2").page).rows,
    ids.slice(7, 14),
  );
  assert.equal(pageOf(ids, parseCommand("ls 0").page), null);
  assert.equal(pageOf(ids, parseCommand("ls 4").page), null);
  assert.deepEqual(parseCommand("open 02"), { op: "open", index: 1 });
  assert.deepEqual(parseCommand("12"), parseCommand("open 12"));
  assert.deepEqual(parseCommand("find 12"), { op: "find", term: "12" });
});
test("CLI derives bounded book progress from chapter and in-chapter progress", () => {
  assert.equal(progressOf({}), 0);
  assert.equal(progressOf({ ci: 2, ratio: 0.5, count: 10 }), 25);
  assert.equal(progressOf({ ci: -1, ratio: 0, count: 2 }), 0);
  assert.equal(progressOf({ ci: 4, ratio: 1, count: 5 }), 100);
  assert.equal(progressOf({ ci: 7, ratio: 1, count: 2 }), 100);
});
