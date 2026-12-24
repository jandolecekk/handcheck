import assert from "node:assert/strict";
import { test } from "node:test";
import { dueSteps, lastSeen } from "../src/rounds.js";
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
