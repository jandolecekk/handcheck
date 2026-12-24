import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { assertPlan } from "./helpers/plan-shape.js";

const skill = await readFile(new URL("../skills/handcheck/SKILL.md", import.meta.url), "utf8");

test("the skill has a name and a description that fits the limit", () => {
  const head = skill.match(/^---\nname: (.+)\ndescription: (.+)\n---\n/);
  assert.ok(head, "frontmatter with name and description, one line each");
  assert.equal(head[1], "handcheck");
  assert.ok(head[2].length <= 1024, `description has ${head[2].length} characters`);
  // An unquoted YAML value ends the moment it contains ": " or " #".
  assert.doesNotMatch(head[2], /: | #/);
});

test("the plans in the skill are valid", () => {
  const blocks = [...skill.matchAll(/```json\n([\s\S]*?)```/g)].map((match) => JSON.parse(match[1]));
  assert.equal(blocks.length, 3);
  const [plan, good, bad] = blocks;
  assertPlan(plan);
  assertPlan({ title: "Good step", steps: [good] });
  assertPlan({ title: "Bad step", steps: [bad] });
});
