import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import { Check, Refusal } from "../src/check.js";
import { Store } from "../src/store.js";
import { images } from "./helpers/images.js";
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

test("keeps screenshots next to the answer", (t) => {
  const { check, store, saved } = open(t, plan(["a"]), [round(1, ["a"], {}, unsent)]);
  const first = check.addShot("a", images.png);
  assert.match(first.name, /^r1-a-[0-9a-f]{8}\.png$/);
  assert.deepEqual(first.answer.shots, [first.name]);
  assert.equal(first.answer.verdict, null);

  check.setAnswer("a", { verdict: "broken", note: "See the picture" });
  const second = check.addShot("a", images.jpg);
  assert.deepEqual({ ...second.answer, at: "" }, {
    verdict: "broken",
    note: "See the picture",
    shots: [first.name, second.name],
    at: "",
  });
  assert.deepEqual(readFileSync(store.shotPath(first.name)), images.png);
  assert.deepEqual(check.findShot(second.name), { file: store.shotPath(second.name), type: "image/jpeg" });

  assert.deepEqual(check.removeShot("a", first.name).shots, [second.name]);
  assert.ok(!existsSync(store.shotPath(first.name)));
  assert.deepEqual(saved().answers.a.shots, [second.name]);
  assert.throws(() => check.removeShot("a", first.name), refusal(404));
});

test("refuses other files and too many pictures", (t) => {
  const { check, store } = open(t, plan(["a"]), [round(1, ["a"], {}, unsent)]);
  assert.throws(() => check.addShot("a", Buffer.from("<svg/>")), refusal(415));
  assert.throws(() => check.addShot("b", images.png), refusal(404));
  for (let i = 0; i < 10; i++) check.addShot("a", images.gif);
  assert.throws(() => check.addShot("a", images.gif), refusal(400));
  assert.equal(readdirSync(store.shotsDir).length, 10);
});

test("finds only screenshots it knows, from any round", (t) => {
  const { check } = open(t, plan(["a"]), [
    round(1, ["a"], { a: answer("broken", { shots: ["r1-a-1.webp"] }) }),
    round(2, ["a"], {}, unsent),
  ]);
  assert.equal(check.findShot("r1-a-1.webp").type, "image/webp");
  for (const name of ["r1-a-2.webp", "../state.json", "state.json", ""]) {
    assert.throws(() => check.findShot(name), refusal(404), name);
  }
  assert.throws(() => check.removeShot("a", "r1-a-1.webp"), refusal(404), "an earlier round stays as it was");
});

test("a screenshot whose answer could not be saved leaves no file", (t) => {
  const { check, store } = open(t, plan(["a"]), [round(1, ["a"], {}, unsent)]);
  t.mock.method(store, "save", () => {
    throw new Error("disk full");
  });
  assert.throws(() => check.addShot("a", images.png), /disk full/);
  assert.deepEqual(readdirSync(store.shotsDir), []);
});

test("sends once and then nothing can change", (t) => {
  const { check, saved } = open(t, plan(["a", "b"]), [round(1, ["a", "b"], {}, unsent)]);
  const { name } = check.addShot("a", images.png);
  assert.throws(() => check.send(), refusal(400), "a picture is not a verdict");
  check.setAnswer("a", { verdict: "broken", note: "No" });
  const results = check.send();
  assert.deepEqual(results.broken[0].shots, [name]);
  assert.deepEqual(results.unchecked, [{ id: "b", title: "Title of b", note: "" }]);
  assert.ok(saved().sentAt);
  assert.throws(() => check.send(), refusal(409));
  assert.throws(() => check.setAnswer("a", { verdict: "ok", note: "" }), refusal(409));
  assert.throws(() => check.addShot("a", images.png), refusal(409));
  assert.throws(() => check.removeShot("a", name), refusal(409));
});

test("the round stays open when sending could not be saved", (t) => {
  const { check, store } = open(t, plan(["a"]), [round(1, ["a"], { a: "ok" }, unsent)]);
  const save = t.mock.method(store, "save", () => {
    throw new Error("disk full");
  });
  assert.throws(() => check.send(), /disk full/);
  save.mock.restore();
  assert.equal(check.send().done, true);
});
