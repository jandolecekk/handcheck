import assert from "node:assert/strict";
import { test } from "node:test";
import { safeJson, withoutActing } from "../src/terminal.js";

test("takes out what a terminal would obey", () => {
  assert.equal(withoutActing("a\u001b[2Jb\u0007\u009b31m\u202Ec\u{E0041}"), "a[2Jb31mc");
  assert.equal(withoutActing("👩‍💻 Žluťoučký"), "👩‍💻 Žluťoučký");
});

test("the printed JSON hides nothing and loses nothing", () => {
  const value = { note: "a\n\u001b[31m \u009b \u202E \u{E0041} 👩‍💻 ☕" };
  const text = safeJson(value);
  assert.deepEqual(JSON.parse(text), value);
  assert.doesNotMatch(text.replaceAll("\n", ""), /[\p{Cc}\p{Cf}]/u);
  assert.match(text, /\\u001b\[31m \\u009b \\u202e \\udb40\\udc41/);
});
