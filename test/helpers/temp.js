import { mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

/** A folder that is removed when the test ends. @param {import("node:test").TestContext} t */
export function tempDir(t) {
  const dir = realpathSync(mkdtempSync(path.join(tmpdir(), "handcheck-test-")));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));
  return dir;
}
