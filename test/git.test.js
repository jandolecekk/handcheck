import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { gitRoot, gitState } from "../src/git.js";
import { tempDir } from "./helpers/temp.js";

/** @param {string} cwd @param {string[]} args */
const git = (cwd, ...args) =>
  execFileSync("git", ["-c", "user.name=Tester", "-c", "user.email=tester@example.com", "-c", "commit.gpgsign=false", ...args], {
    cwd,
    stdio: "ignore",
  });

test("knows the commit and whether something is on top of it", (t) => {
  const root = tempDir(t);
  const plan = path.join(root, "plans", "tea [1].json");
  mkdirSync(path.dirname(plan));
  writeFileSync(plan, "{}");

  git(root, "init", "-q");
  assert.equal(gitRoot(path.dirname(plan)), root);
  assert.deepEqual(gitState(root, plan), { commit: null, dirty: false }, "no commit yet, and the plan does not count");

  writeFileSync(path.join(root, "app.js"), "1");
  assert.deepEqual(gitState(root, plan), { commit: null, dirty: true });

  git(root, "add", "app.js");
  git(root, "commit", "-q", "--no-verify", "-m", "First");
  const clean = gitState(root, plan);
  assert.match(String(clean.commit), /^[0-9a-f]{4,40}$/);
  assert.equal(clean.dirty, false);

  writeFileSync(path.join(root, "app.js"), "2");
  assert.deepEqual(gitState(root, plan), { commit: clean.commit, dirty: true });
});

test("works outside git", (t) => {
  const dir = tempDir(t);
  writeFileSync(path.join(dir, "plan.json"), "{}");
  assert.equal(gitRoot(dir), null);
  assert.deepEqual(gitState(dir, path.join(dir, "plan.json")), { commit: null, dirty: false });
});
