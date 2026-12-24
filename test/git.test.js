import assert from "node:assert/strict";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { gitRoot, isTracked, versionReader } from "../src/git.js";
import { git, newRepo } from "./helpers/repo.js";
import { tempDir } from "./helpers/temp.js";

test("knows the commit and whether something is on top of it", () => {
  const root = tempDir();
  const plan = path.join(root, "plans", "tea [1].json");
  mkdirSync(path.dirname(plan));
  writeFileSync(plan, "{}");

  git(root, "init", "-q");
  assert.equal(gitRoot(path.dirname(plan)), root);
  assert.deepEqual(versionReader(root, plan)(), { commit: null, dirty: false }, "no commit yet, and the plan does not count");

  writeFileSync(path.join(root, "app.js"), "1");
  assert.deepEqual(versionReader(root, plan)(), { commit: null, dirty: true });

  git(root, "add", "app.js");
  git(root, "commit", "-q", "--no-verify", "-m", "First");
  const clean = versionReader(root, plan)();
  assert.match(String(clean.commit), /^[0-9a-f]{4,40}$/);
  assert.equal(clean.dirty, false);

  writeFileSync(path.join(root, "app.js"), "2");
  assert.deepEqual(versionReader(root, plan)(), { commit: clean.commit, dirty: true });
});

test("a repository that git cannot read is never clean", () => {
  const root = newRepo();
  writeFileSync(path.join(root, ".git", "index"), "garbage");
  assert.equal(versionReader(root, path.join(root, "app.js"))().dirty, true);
});

test("works outside git", () => {
  const dir = tempDir();
  writeFileSync(path.join(dir, "plan.json"), "{}");
  assert.equal(gitRoot(dir), null);
  assert.deepEqual(versionReader(dir, path.join(dir, "plan.json"))(), { commit: null, dirty: false });
});

test("sees what git tracks in a folder or in its place", () => {
  const root = newRepo({ ".Handcheck/Tea/state.json": "{}", ".handcheck/teapot.json": "{}", "links/x": "a file" });
  assert.ok(isTracked(root, ".handcheck/tea"), "letter case does not matter");
  assert.ok(isTracked(root, "links/x/more"), "a tracked link can stand for the whole folder");
  assert.ok(!isTracked(root, ".handcheck/teapot"), "a plan may be in the repository");
  assert.ok(!isTracked(tempDir(), ".handcheck/tea"));
});

test("runs no program from the settings of a repository", { skip: process.platform === "win32" && "needs sh" }, () => {
  const root = newRepo();
  const proof = path.join(root, "proof");
  git(root, "config", "core.fsmonitor", `touch '${proof}'; false`);
  versionReader(root, path.join(root, "app.js"))();
  assert.ok(!existsSync(proof));
});

test("GIT_DIR from outside does not change the repository", (t) => {
  const [one, other] = [newRepo(), newRepo()];
  process.env.GIT_DIR = path.join(other, ".git");
  t.after(() => delete process.env.GIT_DIR);
  mkdirSync(path.join(one, "deep"));
  assert.equal(gitRoot(path.join(one, "deep")), one);
});
