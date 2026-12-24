import assert from "node:assert/strict";
import { test } from "node:test";
import { Check, Refusal } from "../src/check.js";
import { Store } from "../src/store.js";
import { plan, step } from "./helpers/plans.js";
import { answer, round } from "./helpers/rounds.js";
import { tempDir } from "./helpers/temp.js";

/** @import { Plan, Round } from "../src/types.js" */

/** @param {import("node:test").TestContext} t @param {Plan} ofPlan @param {Round[]} rounds */
function open(t, ofPlan, rounds) {
  const store = new Store(tempDir(t), "tea");
  store.prepare();
  const check = new Check({ plan: ofPlan, state: { version: 1, rounds }, store, language: "en" });
  /** What the disk says about the open round. */
  const saved = () => /** @type {Round} */ (store.load().rounds.at(-1));
  return { check, store, saved };
}

/** @param {number} status */
const refusal = (status) => (/** @type {unknown} */ error) => error instanceof Refusal && error.status === status;

const unsent = { sentAt: null };

test("the session has what the page needs", (t) => {
  const steps = ["a", "b", step("c", { fix: "Fixed" })];
  const { check } = open(t, plan(steps, { summary: "Rings." }), [
    round(1, ["a", "b", "c"], { a: "ok", b: "skipped", c: answer("broken", { note: "No", shots: ["c.png"] }) }),
    round(2, ["c"], {}),
    round(3, [step("c", { fix: "Fixed" })], {}, { ...unsent, dirty: true }),
  ]);
  assert.deepEqual(JSON.parse(JSON.stringify(check.session())), {
    title: "Tea timer",
    summary: "Rings.",
    language: "en",
    round: 3,
    commit: "abc0003",
    dirty: true,
    steps: [step("c", { fix: "Fixed" })],
    answers: {},
    previous: { c: { round: 1, verdict: "broken", note: "No", shots: ["c.png"] } },
    passed: [{ id: "a", title: "Title of a", round: 1 }],
  });
});

test("saves an answer to the disk right away", (t) => {
  /** @type {string} */
  const id = "constructor";
  const { check, saved } = open(t, plan([id]), [round(1, [id], {}, unsent)]);
  const given = check.setAnswer(id, { verdict: "broken", note: "Too quiet" });
  assert.equal(given.verdict, "broken");
  assert.deepEqual(saved().answers[id], given);
  check.setAnswer(id, { verdict: null, note: "" });
  assert.equal(saved().answers[id].verdict, null);
});

test("refuses answers that make no sense", (t) => {
  const { check, saved } = open(t, plan(["a"]), [round(1, ["a"], {}, unsent)]);
  for (const input of [null, [], "ok", {}, { verdict: "ok" }, { verdict: "fine", note: "" }, { verdict: "ok", note: 1 }]) {
    assert.throws(() => check.setAnswer("a", input), refusal(400), JSON.stringify(input));
  }
  assert.throws(() => check.setAnswer("a", { verdict: "ok", note: "x".repeat(5001) }), refusal(400));
  for (const id of ["b", "__proto__", "constructor"]) {
    assert.throws(() => check.setAnswer(id, { verdict: "ok", note: "" }), refusal(404), id);
  }
  check.setAnswer("a", { verdict: "ok", note: "x".repeat(5000) });
  assert.equal(saved().answers.a.note.length, 5000);
});

test("an answer that could not be saved is not kept in memory either", (t) => {
  const { check, store } = open(t, plan(["a"]), [round(1, ["a"], {}, unsent)]);
  t.mock.method(store, "save", () => {
    throw new Error("disk full");
  });
  assert.throws(() => check.setAnswer("a", { verdict: "ok", note: "" }), /disk full/);
  assert.deepEqual(Object.keys(check.session().answers), []);
});
