import assert from "node:assert/strict";
import { test } from "node:test";
import { hole, piece, rosette } from "../web/paper.js";

/** @param {string} path */
const arcs = (path) => path.match(/A/g)?.length ?? 0;

/** Where the half holes of one horizontal edge start and end. @param {string} path @param {number} y */
const notchesAt = (path, y) =>
  [...path.matchAll(/L([\d.]+) ([\d.]+)A[\d.]+ [\d.]+ 0 0 0 ([\d.]+) ([\d.]+)/g)]
    .filter((m) => Number(m[2]) === y && Number(m[4]) === y)
    .map((m) => [Number(m[1]), Number(m[3])].sort((a, b) => a - b).join("-"))
    .sort();

test("the half holes of two stubs meet to make whole ones", () => {
  const stub = piece(300, 50, { top: "perforated", bottom: "perforated" });
  assert.equal(notchesAt(stub, 0).length, 30);
  assert.deepEqual(notchesAt(stub, 50), notchesAt(stub, 0));
  const taller = piece(300, 81, { top: "perforated" });
  assert.deepEqual(notchesAt(taller, 0), notchesAt(stub, 50));
});

test("a cut edge is straight", () => {
  assert.equal(piece(100, 40), "M0 0L100 0L100 40L0 40L0 0Z");
});

test("paper is drawn the same way every time and never with a broken number", () => {
  for (const [w, h] of [[300, 50], [44, 64], [1, 1]]) {
    const draw = () => piece(w, h, { top: "torn", right: "perforated", bottom: "torn", left: "torn" });
    assert.equal(draw(), draw());
    assert.ok(arcs(draw()) > 0);
    assert.doesNotMatch(draw(), /NaN|Infinity|undefined/);
  }
});

test("the three verdicts have three different holes", () => {
  const holes = /** @type {const} */ (["ok", "broken", "skipped"]).map((verdict) => hole(verdict, 20, 20, 24));
  assert.equal(new Set(holes).size, 3);
  for (const path of holes) assert.match(path, /^M.*Z$/);
});

test("the rosette closes on itself", () => {
  const path = rosette(50, 50, 40);
  assert.match(path, /^M90 50L/);
  assert.doesNotMatch(path, /NaN/);
});
