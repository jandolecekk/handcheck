import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { rootOf } from "../src/place.js";
import { newRepo, write } from "./helpers/repo.js";
import { tempDir } from "./helpers/temp.js";

test("the root follows from the plan", () => {
  const repo = newRepo({ "app/plans/tea.json": "{}", ".handcheck/tea.json": "{}" });
  assert.equal(rootOf(path.join(repo, "app", "plans", "tea.json")), repo);
  assert.equal(rootOf(path.join(repo, ".handcheck", "tea.json")), repo);

  const plain = tempDir();
  write(plain, { ".handcheck/tea.json": "{}", "plans/tea.json": "{}" });
  assert.equal(rootOf(path.join(plain, ".handcheck", "tea.json")), plain);
  assert.equal(rootOf(path.join(plain, "plans", "tea.json")), path.join(plain, "plans"));
});
