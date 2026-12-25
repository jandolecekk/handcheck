import assert from "node:assert/strict";
import { test } from "node:test";
import { dueSteps, lastSeen, openRound } from "../src/rounds.js";
import { plan, step } from "./helpers/plans.js";
import { answer, round } from "./helpers/rounds.js";

/** @import { Plan, Round } from "../src/types.js" */

/** @param {Plan} plan @param {Round[]} rounds @param {{ also?: string[], all?: boolean }} [options] */
const due = (plan, rounds, options) => dueSteps(plan, rounds, options).map(({ id }) => id);

test("the first round holds every step", () => {
  assert.deepEqual(due(plan(["a", "b"]), []), ["a", "b"]);
});

test("broken and unchecked steps come back, OK and skipped ones do not", () => {
  const steps = ["ok", "broken", "skipped", "left", "noted"];
  const first = round(1, steps, { ok: "ok", broken: "broken", skipped: "skipped", noted: answer(null, { note: "hm" }) });
  assert.deepEqual(due(plan(steps), [first]), ["broken", "left", "noted"]);
});

test("a new step is due", () => {
  assert.deepEqual(due(plan(["new", "a"]), [round(1, ["a"], { a: "ok" })]), ["new"]);
});

test("an OK step is due again when what to do or expect changed", () => {
  const first = [round(1, [step("a", { where: "Home" })], { a: "ok" })];
  for (const change of [{ where: "Menu" }, { url: "http://localhost/" }, { do: ["Do a", "Wait"] }, { expect: "More" }]) {
    assert.deepEqual(due(plan([step("a", { where: "Home", ...change })]), first), ["a"], JSON.stringify(change));
  }
  assert.deepEqual(due(plan(["a"]), first), ["a"], "a removed field is a change too");
  for (const change of [{ title: "T" }, { before: "B" }, { cleanup: "C" }, { fix: "F" }, { beforeUrl: "http://x.test" }]) {
    assert.deepEqual(due(plan([step("a", { where: "Home", ...change })]), first), [], JSON.stringify(change));
  }
});

test("the order of fields in the plan file does not matter", () => {
  const { id, title, ...rest } = step("a", { where: "Home", url: "http://localhost/" });
  assert.deepEqual(due(plan([{ ...rest, title, id }]), [round(1, [{ id, title, ...rest }], { a: "ok" })]), []);
});

test("skipped steps come back only when asked for", () => {
  const first = [round(1, ["a", "b"], { a: "skipped", b: "ok" })];
  assert.deepEqual(due(plan([step("a", { expect: "Changed" }), "b"]), first), []);
  assert.deepEqual(due(plan(["a", "b"]), first, { also: ["a"] }), ["a"]);
  assert.deepEqual(due(plan(["a", "b"]), first, { all: true }), ["a", "b"]);
});

test("--also adds OK steps and keeps the order of the plan", () => {
  const first = [round(1, ["a", "b", "c"], { a: "ok", b: "broken", c: "ok" })];
  assert.deepEqual(due(plan(["a", "b", "c"]), first, { also: ["c", "a"] }), ["a", "b", "c"]);
});

test("the latest round decides", () => {
  const steps = ["fixed", "regressed", "untouched"];
  const rounds = [
    round(1, steps, { fixed: "broken", regressed: "ok", untouched: "ok" }),
    round(2, steps, { fixed: "ok", regressed: "broken" }),
  ];
  assert.deepEqual(due(plan(steps), rounds), ["regressed", "untouched"]);
});

test("an unsent round does not count yet", () => {
  const rounds = [round(1, ["a"], { a: "broken" }), round(2, ["a"], { a: "ok" }, { sentAt: null })];
  assert.equal(lastSeen(rounds).get("a")?.round.number, 1);
  assert.deepEqual(due(plan(["a"]), rounds), ["a"]);
});

test("a step called constructor is unchecked until someone checks it", () => {
  assert.deepEqual(due(plan(["constructor"]), [round(1, ["constructor"], {})]), ["constructor"]);
});

const place = { now: new Date("2026-02-01T08:00:00Z"), commit: "def456", dirty: true };

test("opens round 1 with a copy of the steps", () => {
  const { round: opened, rounds, continued } = openRound(plan(["a"]), [], place);
  assert.equal(continued, false);
  assert.deepEqual({ ...opened, answers: { ...opened?.answers } }, {
    number: 1,
    startedAt: "2026-02-01T08:00:00.000Z",
    sentAt: null,
    commit: "def456",
    dirty: true,
    steps: [step("a")],
    answers: {},
  });
  assert.equal(rounds.length, 1);
});

test("a sent round is followed by the next one with only the due steps", () => {
  const first = round(1, ["a", "b"], { a: "ok", b: "broken" });
  const opened = openRound(plan(["a", step("b", { fix: "Saved first" })]), [first], place);
  assert.equal(opened.round?.number, 2);
  assert.deepEqual(opened.round?.steps, [step("b", { fix: "Saved first" })]);
  assert.equal(opened.rounds[0], first);
});

test("there is no round when nothing is due", () => {
  const rounds = [round(1, ["a", "b"], { a: "ok", b: "skipped" })];
  assert.deepEqual(openRound(plan(["a", "b"]), rounds, place), { rounds, round: null, continued: false, dropped: [], reopened: [], lostComment: null });
});

test("an unsent round goes on: it moves to the current commit, its answers keep theirs", () => {
  const unsent = round(1, ["a", "b"], { a: answer("ok", { note: "nice", shots: ["x.png"] }) }, { sentAt: null });
  const opened = openRound(plan(["a", "b"]), [unsent], place);
  assert.equal(opened.continued, true);
  assert.deepEqual(opened.round, { ...unsent, commit: "def456", dirty: true });
  assert.equal(opened.round?.answers.a.commit, "abc0001");
  assert.deepEqual(opened.dropped, []);
});

test("an unsent answer is dropped when any text of its step changed", () => {
  const unsent = round(1, ["a", "b", "c"], { a: "ok", b: "ok", c: "ok" }, { sentAt: null });
  const opened = openRound(plan([step("a", { expect: "Other" }), step("b", { before: "New" }), "c"]), [unsent], place);
  assert.deepEqual(Object.keys(opened.round?.answers ?? {}), ["c"]);
  assert.deepEqual(opened.dropped, [
    { id: "a", answer: unsent.answers.a },
    { id: "b", answer: unsent.answers.b },
  ]);
  assert.equal(opened.round?.steps[0].expect, "Other");
  assert.equal(Object.keys(unsent.answers).length, 3, "the input stays as it was");
});

test("an unsent round takes in new steps and lets go of removed ones", () => {
  const first = round(1, ["a", "b", "c"], { a: "broken", b: "broken", c: "ok" });
  const unsent = round(2, ["a", "b"], { a: "ok", b: "ok" }, { sentAt: null });
  const opened = openRound(plan(["new", "a", "c"]), [first, unsent], place);
  assert.equal(opened.round?.number, 2);
  assert.deepEqual(opened.round?.steps.map(({ id }) => id), ["new", "a"]);
  assert.deepEqual(opened.dropped.map(({ id }) => id), ["b"]);
});

test("--also and --all add to an unsent round too", () => {
  const first = round(1, ["a", "b", "c"], { a: "broken", b: "ok", c: "skipped" });
  const rounds = [first, round(2, ["a"], { a: "ok" }, { sentAt: null })];
  const ids = (/** @type {object} */ more) =>
    openRound(plan(["a", "b", "c"]), rounds, { ...place, ...more }).round?.steps.map(({ id }) => id);
  assert.deepEqual(ids({}), ["a"]);
  assert.deepEqual(ids({ also: ["b"] }), ["a", "b"]);
  assert.deepEqual(ids({ all: true }), ["a", "b", "c"]);
});

test("asking for a step again clears its unsent verdict and keeps the rest", () => {
  const given = { a: answer("ok", { note: "Fine", shots: ["a.png"] }), b: answer("ok"), c: answer(null, { note: "Hm" }) };
  const rounds = [round(1, ["a", "b", "c"], given, { sentAt: null })];
  const one = openRound(plan(["a", "b", "c"]), rounds, { ...place, also: ["a"] });
  assert.deepEqual(one.reopened, ["a"]);
  assert.deepEqual(one.round?.answers.a, { ...given.a, verdict: null, commit: null });
  assert.deepEqual(one.round?.answers.b, given.b);
  const all = openRound(plan(["a", "b", "c"]), rounds, { ...place, all: true });
  assert.deepEqual(all.reopened, ["a", "b"]);
  assert.deepEqual(all.round?.answers.c, given.c);
  assert.equal(rounds[0].answers.a.verdict, "ok", "the input stays as it was");
});

test("an unsent round disappears when its last step left the plan", () => {
  const first = round(1, ["a", "b"], { a: "ok", b: "broken" });
  const opened = openRound(plan(["a"]), [first, round(2, ["b"], {}, { sentAt: null })], place);
  assert.equal(opened.round, null);
  assert.deepEqual(opened.rounds, [first]);
});

test("the unsent note outside the steps goes on with its round, or is handed back", () => {
  const unsent = round(1, ["a"], {}, { sentAt: null, comment: "Blurry logo" });
  const now = { now: new Date(), commit: null, dirty: false };
  const same = openRound(plan(["a"]), [unsent], now);
  assert.deepEqual([same.round?.comment, same.lostComment], ["Blurry logo", null]);

  const earlier = round(1, ["b"], { b: "ok" });
  const gone = openRound(plan(["b"]), [earlier, { ...unsent, number: 2 }], now);
  assert.deepEqual([gone.round, gone.lostComment], [null, "Blurry logo"]);
});
