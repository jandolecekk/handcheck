import assert from "node:assert/strict";
import { test } from "node:test";
import { browserCommand } from "../src/browser.js";

test("passes the address as one argument on every system", () => {
  const url = "http://127.0.0.1:4000/#key&calc";
  for (const platform of /** @type {const} */ (["darwin", "linux", "win32", "freebsd"])) {
    const [command, args] = browserCommand(url, platform);
    assert.doesNotMatch(command, /cmd|sh$/);
    assert.equal(args.at(-1), url);
  }
});
