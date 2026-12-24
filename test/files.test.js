import assert from "node:assert/strict";
import { linkSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { writeWhole } from "../src/files.js";
import { tempDir } from "./helpers/temp.js";

test("a file is replaced whole, not rewritten in place", () => {
  const dir = tempDir();
  const file = path.join(dir, "state.json");
  writeFileSync(file, "old");
  // A second name of the old file shows whether anybody wrote into it.
  linkSync(file, path.join(dir, "witness"));
  writeWhole(file, "new");
  assert.equal(readFileSync(file, "utf8"), "new");
  assert.equal(readFileSync(path.join(dir, "witness"), "utf8"), "old");
  assert.deepEqual(readdirSync(dir).sort(), ["state.json", "witness"]);
});

test("a write that fails leaves nothing behind", () => {
  const dir = tempDir();
  mkdirSync(path.join(dir, "taken", "by-a-folder"), { recursive: true });
  assert.throws(() => writeWhole(path.join(dir, "taken"), "new"));
  assert.deepEqual(readdirSync(dir), ["taken"]);
});
