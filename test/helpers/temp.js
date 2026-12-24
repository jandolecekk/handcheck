import { mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after } from "node:test";

/** @type {string[]} */
const made = [];

// Only after all tests: Windows does not remove a folder while a process a test started still sits in it.
after(() => {
  for (const dir of made) rmSync(dir, { recursive: true, force: true, maxRetries: 10 });
});

/** A new folder that is removed at the end of the test file. */
export function tempDir() {
  // The native variant also spells out short Windows names, the way git does.
  const dir = realpathSync.native(mkdtempSync(path.join(tmpdir(), "handcheck-test-")));
  made.push(dir);
  return dir;
}
