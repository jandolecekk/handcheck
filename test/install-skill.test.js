import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { installSkill } from "../src/install-skill.js";

const original = await readFile(new URL("../skills/handcheck/SKILL.md", import.meta.url), "utf8");

/** @param {import("node:test").TestContext} t */
async function temporaryHome(t) {
  const home = await mkdtemp(path.join(os.tmpdir(), "handcheck-home-"));
  t.after(() => rm(home, { recursive: true, force: true }));
  const folder = path.join(home, ".claude", "skills", "handcheck");
  return { home, folder, file: path.join(folder, "SKILL.md") };
}

test("installs into an empty home, then finds nothing to do", async (t) => {
  const { home, folder, file } = await temporaryHome(t);
  assert.deepEqual(await installSkill({ home }), { path: folder, status: "installed" });
  assert.equal(await readFile(file, "utf8"), original);
  assert.deepEqual(await installSkill({ home }), { path: folder, status: "unchanged" });
});

test("keeps a changed copy unless forced, and never touches other files", async (t) => {
  const { home, folder, file } = await temporaryHome(t);
  await installSkill({ home });
  await writeFile(file, "my own version");
  await writeFile(path.join(folder, "notes.md"), "mine");

  assert.equal((await installSkill({ home })).status, "refused");
  assert.equal(await readFile(file, "utf8"), "my own version");

  assert.equal((await installSkill({ home, force: true })).status, "updated");
  assert.equal(await readFile(file, "utf8"), original);
  assert.equal(await readFile(path.join(folder, "notes.md"), "utf8"), "mine");
});

test("does not write into a linked folder, not even with force", async (t) => {
  const { home, folder } = await temporaryHome(t);
  const elsewhere = path.join(home, "elsewhere");
  await mkdir(elsewhere);
  await mkdir(path.dirname(folder), { recursive: true });
  // A junction needs no administrator rights on Windows; other systems ignore the type.
  await symlink(elsewhere, folder, "junction");

  assert.equal((await installSkill({ home, force: true })).status, "refused");
  assert.deepEqual(await readdir(elsewhere), []);
});

test("replaces a linked file and leaves what it pointed to", { skip: process.platform === "win32" }, async (t) => {
  const { home, folder, file } = await temporaryHome(t);
  const elsewhere = path.join(home, "elsewhere.md");
  await writeFile(elsewhere, "not yours");
  await mkdir(folder, { recursive: true });
  await symlink(elsewhere, file);

  assert.equal((await installSkill({ home })).status, "refused");
  assert.equal((await installSkill({ home, force: true })).status, "updated");
  assert.equal(await readFile(elsewhere, "utf8"), "not yours");
  assert.equal(await readFile(file, "utf8"), original);
});

test("refuses when a file stands in the way", async (t) => {
  const { home, folder } = await temporaryHome(t);
  await mkdir(path.dirname(folder), { recursive: true });
  await writeFile(folder, "a file");
  assert.equal((await installSkill({ home, force: true })).status, "refused");
});
