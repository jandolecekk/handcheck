import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { PlanError, planName, readPlan, validatePlan } from "../src/plan.js";
import { plan, step } from "./helpers/plans.js";
import { tempDir } from "./helpers/temp.js";

/** @param {unknown} data */
const problems = (data) => validatePlan(data).problems;

test("accepts a full plan and turns a single action into a list", () => {
  const full = {
    title: "Language menu",
    summary: "The menu switches the whole app.",
    language: "cs",
    steps: [
      {
        id: "switch-language",
        title: "Switch the language",
        where: "Settings",
        url: "http://localhost:3000/settings",
        beforeUrl: "https://example.com/settings",
        do: "Pick German",
        before: "Nothing changed",
        expect: "The page is in German",
        cleanup: "Switch back",
        fix: "The choice is saved first",
      },
    ],
  };
  const result = validatePlan(full);
  assert.equal(result.problems, null);
  assert.deepEqual(result.plan?.steps[0].do, ["Pick German"]);
  assert.equal(full.steps[0].do, "Pick German");
});

test("reports every problem at once, each with its path", () => {
  assert.deepEqual(
    problems({
      titel: "typo",
      language: "de",
      steps: [
        { id: "Bad Id", title: " ", do: [], expect: 5 },
        { id: "a", title: "A", do: ["x", ""], expect: "y", url: "javascript:alert(1)", note: "?" },
        { id: "a", title: "A", do: 7 },
        "nope",
      ],
    }),
    [
      "title: missing",
      'language: must be "en" or "cs"',
      "titel: unknown field",
      "steps[0].id: must be 1 to 64 lowercase letters, digits or dashes, with no dash at either end",
      "steps[0].title: is empty",
      "steps[0].expect: must be text",
      "steps[0].do: is empty",
      "steps[1].url: must be an http or https address",
      "steps[1].note: unknown field",
      "steps[1].do[1]: is empty",
      "steps[2].expect: missing",
      "steps[2].do: must be text or a list of texts",
      "steps[2].id: already used by steps[1]",
      "steps[3]: must be an object",
    ],
  );
});

test("refuses what is not a plan at all", () => {
  for (const data of [null, [], "text", 3]) assert.deepEqual(problems(data), ["plan: must be a JSON object"]);
  assert.deepEqual(problems({ title: "T", steps: {} }), ["steps: must be a list"]);
});

test("keeps to the limits", () => {
  const ids = (/** @type {number} */ n) => Array.from({ length: n }, (_, i) => `s${i}`);
  assert.equal(problems(plan(ids(100))), null);
  assert.deepEqual(problems(plan(ids(101))), ["steps: must have 1 to 100 steps"]);
  assert.deepEqual(problems(plan([])), ["steps: must have 1 to 100 steps"]);
  assert.equal(problems(plan([step("a".repeat(64), { expect: "x".repeat(2000) })])), null);
  assert.deepEqual(problems(plan([step("a", { expect: "x".repeat(2001) })])), [
    "steps[0].expect: is longer than 2000 characters",
  ]);
  for (const id of ["a".repeat(65), "", "-x", "x-", "-"]) assert.equal(problems(plan([id]))?.length, 1, id);
  const actions = (/** @type {number} */ n) => plan([step("a", { do: Array(n).fill("x") })]);
  assert.equal(problems(actions(50)), null);
  assert.deepEqual(problems(actions(51)), ["steps[0].do: has more than 50 items"]);
});

test("is not fooled by names every object has", () => {
  assert.equal(problems(plan(["constructor", "valueof"])), null);
  assert.equal(problems(plan(["__proto__"]))?.length, 1);
  const inherited = JSON.parse('{ "title": "T", "steps": [], "__proto__": 1, "constructor": 2 }');
  assert.deepEqual(problems(inherited)?.slice(0, 2), ["__proto__: unknown field", "constructor: unknown field"]);
});

test("reads a plan file, also one with a byte order mark", () => {
  const file = path.join(tempDir(), "plan.json");
  writeFileSync(file, `\uFEFF${JSON.stringify(plan(["a"]))}`);
  assert.equal(readPlan(file).title, "Tea timer");
});

test("says what is wrong with a plan file", () => {
  const file = path.join(tempDir(), "plan.json");
  assert.throws(() => readPlan(file), (error) => error instanceof PlanError && /no such file/.test(error.message));
  assert.throws(() => readPlan(path.dirname(file)), (error) => error instanceof PlanError && /not a plain file/.test(error.message));
  writeFileSync(file, "{ nope");
  assert.throws(() => readPlan(file), /is not valid JSON/);
  writeFileSync(file, '{ "title": "T" }');
  assert.throws(() => readPlan(file), /has 1 problem\(s\):\n {2}steps: missing/);
});

test("a hopeless plan does not flood the terminal", () => {
  const file = path.join(tempDir(), "plan.json");
  writeFileSync(file, JSON.stringify({ title: "T", steps: Array(2000).fill({ ["x".repeat(500)]: 1 }) }));
  assert.throws(
    () => readPlan(file),
    (error) => error instanceof PlanError && error.message.split("\n").length === 52 && /\n {2}and \d+ more$/.test(error.message) && error.message.length < 10_000,
  );
});

test("names the state folder after the plan file", () => {
  const names = {
    "plans/language-menu.json": "language-menu",
    "Příliš žluťoučký.JSON": "Příliš-žluťoučký",
    ".gitignore.json": "gitignore",
    "...json": "plan",
    "a b & c.json": "a-b-c",
    ["čaj.json".normalize("NFD")]: "čaj".normalize("NFC"),
    "con.json": "plan-con",
    "LPT1.v2.json": "plan-LPT1.v2",
    "console.json": "console",
    "notes.v2.json": "notes.v2",
  };
  for (const [file, name] of Object.entries(names)) assert.equal(planName(file), name);
});
