// What docs/design.md says about a plan, written down a second time on purpose:
// the plans we ship are checked against the contract, not against our own validator.
import assert from "node:assert/strict";

const PLAN_FIELDS = ["title", "summary", "language", "steps"];
const STEP_FIELDS = ["id", "title", "where", "url", "beforeUrl", "do", "before", "expect", "cleanup", "fix"];

/** @param {unknown} value @param {string} path */
function assertText(value, path) {
  assert.ok(typeof value === "string" && value.trim() !== "", `${path}: should be a text`);
  assert.ok(value.length <= 2000, `${path}: too long`);
}

/** @param {any} plan */
export function assertPlan(plan) {
  for (const key of Object.keys(plan)) assert.ok(PLAN_FIELDS.includes(key), `${key}: unknown field`);
  assertText(plan.title, "title");
  if ("summary" in plan) assertText(plan.summary, "summary");
  if ("language" in plan) assert.ok(["en", "cs"].includes(plan.language), "language: en or cs");
  assert.ok(Array.isArray(plan.steps) && plan.steps.length >= 1 && plan.steps.length <= 100, "steps: 1 to 100");

  const ids = new Set();
  for (const [i, step] of plan.steps.entries()) {
    const path = `steps[${i}]`;
    for (const key of Object.keys(step)) assert.ok(STEP_FIELDS.includes(key), `${path}.${key}: unknown field`);
    assert.match(step.id, /^(?!-)[a-z0-9-]{1,64}(?<!-)$/, `${path}.id`);
    assert.ok(!ids.has(step.id), `${path}.id: used twice`);
    ids.add(step.id);
    for (const key of ["title", "expect"]) assertText(step[key], `${path}.${key}`);
    for (const key of ["where", "before", "cleanup", "fix"]) if (key in step) assertText(step[key], `${path}.${key}`);
    const actions = [step.do].flat();
    assert.ok(actions.length >= 1 && actions.length <= 50, `${path}.do: 1 to 50 actions`);
    for (const action of actions) assertText(action, `${path}.do`);
    for (const key of ["url", "beforeUrl"]) {
      if (key in step) assert.match(new URL(step[key]).protocol, /^https?:$/, `${path}.${key}`);
    }
  }
}
