import assert from "node:assert/strict";
import { test } from "node:test";
import { findPrivate } from "../scripts/guard.js";

// The samples are put together at run time, so this file passes the guard itself.
const at = "@";

test("finds home folders, e-mail addresses, keys and listed words", () => {
  const text = [
    ["", "Users", "somebody", "work"].join("/"),
    `write to somebody${at}corp.example.net`,
    `ghp${"_"}${"a".repeat(30)}`,
    "the Secretproject launch",
  ].join("\n");
  assert.deepEqual(
    findPrivate(text, ["secretproject"]).map((hit) => hit.line),
    [1, 2, 3, 4],
  );
});

test("lets placeholders and noreply addresses through", () => {
  assert.deepEqual(findPrivate(`/Users/you/app\nme${at}example.com\n1+me${at}users.noreply.github.com`), []);
});
