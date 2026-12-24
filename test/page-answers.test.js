import assert from "node:assert/strict";
import { test } from "node:test";
import { count, lookUp, nextUnchecked, Refused, Saver, verdictOf } from "../web/answers.js";

/** @param {string} note @returns {import("../web/answers.js").Draft} */
const draft = (note) => ({ verdict: null, note });
const settle = () => new Promise((resolve) => setImmediate(resolve));

test("the next unchecked step goes round to the start", () => {
  assert.equal(nextUnchecked([null, "ok", null], 0), 2);
  assert.equal(nextUnchecked([null, "ok", "ok"], 2), 0);
  assert.equal(nextUnchecked(["ok", null, "ok"], 1), 1);
  assert.equal(nextUnchecked(["ok", "skipped"], 0), -1);
  assert.equal(nextUnchecked([], 0), -1);
});

test("a step called constructor has no answer until it gets one", () => {
  assert.equal(lookUp({}, "constructor"), undefined);
  assert.equal(lookUp({ constructor: 1 }, "constructor"), 1);
});

test("skipped and unchecked are never counted as OK", () => {
  assert.deepEqual(count(["ok", "skipped", null, "broken", null]), { ok: 1, broken: 1, skipped: 1, unchecked: 2 });
});

test("verdict keys work on keyboards that type letters in the digit row", () => {
  assert.equal(verdictOf({ key: "1", code: "Digit1", shiftKey: false }), "ok");
  assert.equal(verdictOf({ key: "ě", code: "Digit2", shiftKey: false }), "broken");
  assert.equal(verdictOf({ key: "3", code: "Digit3", shiftKey: true }), "skipped");
  assert.equal(verdictOf({ key: "3", code: "Numpad3", shiftKey: false }), "skipped");
  assert.equal(verdictOf({ key: "!", code: "Digit1", shiftKey: true }), null);
  assert.equal(verdictOf({ key: "4", code: "Digit4", shiftKey: false }), null);
});

test("typing is saved once, after a pause", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  /** @type {string[]} */
  const saved = [];
  const saver = new Saver(async (_, d) => saved.push(d.note), () => {}, { delay: 500 });
  saver.set("a", draft("h"));
  t.mock.timers.tick(300);
  saver.set("a", draft("hi"));
  t.mock.timers.tick(499);
  assert.deepEqual(saved, []);
  assert.equal(saver.state("a"), "saving");
  t.mock.timers.tick(1);
  await settle();
  assert.deepEqual(saved, ["hi"]);
  assert.equal(saver.state("a"), "saved");
});

test("text typed during a save goes out after it, never beside it", async () => {
  /** @type {string[]} */
  const sent = [];
  /** @type {(() => void)[]} */
  const answers = [];
  const saver = new Saver((_, d) => {
    sent.push(d.note);
    return new Promise((resolve) => answers.push(() => resolve(undefined)));
  }, () => {});
  saver.set("a", draft("one"), { now: true });
  saver.set("a", draft("two"), { now: true });
  assert.deepEqual(sent, ["one"]);
  answers[0]();
  await settle();
  assert.deepEqual(sent, ["one", "two"]);
  assert.equal(saver.state("a"), "saving");
  answers[1]();
  await settle();
  assert.equal(saver.state("a"), "saved");
});

test("a lost server keeps the text and tries again", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let up = false;
  /** @type {string[]} */
  const saved = [];
  const saver = new Saver(async (_, d) => {
    if (!up) throw new TypeError("no connection");
    saved.push(d.note);
  }, () => {}, { waits: [1000, 2000] });
  saver.set("a", draft("kept"), { now: true });
  await settle();
  assert.equal(saver.state("a"), "failed");
  assert.equal(saver.failing, true);
  assert.deepEqual(saver.unsaved(), [["a", draft("kept")]]);
  assert.equal(await saver.flush(), false);
  up = true;
  t.mock.timers.tick(2000);
  await settle();
  assert.deepEqual(saved, ["kept"]);
  assert.equal(saver.failing, false);
  assert.equal(await saver.flush(), true);
});

test("a refusal is not repeated until the text changes", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let calls = 0;
  const saver = new Saver(async () => {
    calls++;
    throw new Refused(409, "already sent");
  }, () => {}, { waits: [10] });
  saver.set("a", draft("late"), { now: true });
  await settle();
  t.mock.timers.tick(1000);
  await settle();
  assert.equal(calls, 1);
  assert.equal(saver.state("a"), "failed");
  saver.set("a", draft("shorter"));
  t.mock.timers.tick(1000);
  await settle();
  assert.equal(calls, 2);
});
