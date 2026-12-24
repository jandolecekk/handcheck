import assert from "node:assert/strict";
import { test } from "node:test";
import { buildResults } from "../src/results.js";
import { plan, step } from "./helpers/plans.js";
import { answer, round } from "./helpers/rounds.js";

test("sorts every step under its latest verdict", () => {
  const rounds = [
    round(1, ["a", "b", "c", "d"], { a: answer("ok", { note: "Nice" }), b: "broken", c: answer("skipped", { note: "No phone" }) }),
    round(2, ["b", "d"], { b: answer("broken", { note: "Still", shots: ["b.png"] }), d: answer(null, { note: "Which one?" }) }),
  ];
  assert.deepEqual(buildResults(plan(["a", "b", "c", "d"]), rounds), {
    title: "Tea timer",
    round: 2,
    done: false,
    counts: { ok: 1, broken: 1, skipped: 1, unchecked: 1 },
    broken: [{ id: "b", title: "Title of b", expect: "Expect b", note: "Still", shots: ["b.png"] }],
    skipped: [{ id: "c", title: "Title of c", note: "No phone" }],
    unchecked: [{ id: "d", title: "Title of d", note: "Which one?" }],
    ok: ["a"],
    okNotes: [{ id: "a", note: "Nice" }],
  });
});

test("is done only when every step is OK", () => {
  const rounds = [round(1, ["a", "b"], { a: "ok", b: "skipped" })];
  assert.equal(buildResults(plan(["a", "b"]), rounds).done, false);
  const done = buildResults(plan(["a", "b"]), [...rounds, round(2, ["b"], { b: "ok" })]);
  assert.equal(done.done, true);
  assert.deepEqual(done.ok, ["a", "b"]);
  assert.ok(!("okNotes" in done));
});

test("an older OK does not cover a step that was put back and left unchecked", () => {
  const rounds = [round(1, ["a"], { a: "ok" }), round(2, ["a"], {})];
  assert.equal(buildResults(plan(["a"]), rounds).counts.unchecked, 1);
});

test("an OK does not cover a step that has changed since", () => {
  const results = buildResults(plan([step("a", { expect: "More" })]), [round(1, ["a"], { a: "ok" })]);
  assert.equal(results.counts.ok, 0);
  assert.equal(results.done, false);
});

test("steps that left the plan are not counted", () => {
  const results = buildResults(plan(["a"]), [round(1, ["a", "gone"], { a: "ok", gone: "broken" })]);
  assert.deepEqual(results.counts, { ok: 1, broken: 0, skipped: 0, unchecked: 0 });
  assert.equal(results.done, true);
});
