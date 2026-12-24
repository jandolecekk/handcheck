import assert from "node:assert/strict";
import { test } from "node:test";
import { isLanguage, languages, texts } from "../web/i18n.js";

/** Every text with its path, nested groups included. @param {object} group @param {string} [path] @returns {[string, unknown][]} */
const flat = (group, path = "") =>
  Object.entries(group).flatMap(([key, value]) =>
    value && typeof value === "object" ? flat(value, `${path}${key}.`) : [[path + key, value]]);

const en = new Map(flat(texts.en));
const cs = new Map(flat(texts.cs));

test("English and Czech have the same texts of the same kind", () => {
  assert.deepEqual([...cs.keys()], [...en.keys()]);
  for (const [key, value] of en) {
    const other = cs.get(key);
    assert.equal(typeof other, typeof value, key);
    if (typeof value === "function" && typeof other === "function") assert.equal(other.length, value.length, key);
    if (typeof value === "string") assert.ok(value.trim() && String(other).trim(), key);
  }
});

test("Czech uses the right form for one, a few and many", () => {
  const t = texts.cs;
  assert.deepEqual([1, 2, 4, 5, 22].map(t.goesBack), [
    "1 krok jde zpátky agentovi k opravě",
    "2 kroky jdou zpátky agentovi k opravě",
    "4 kroky jdou zpátky agentovi k opravě",
    "5 kroků jde zpátky agentovi k opravě",
    "22 kroků jde zpátky agentovi k opravě",
  ]);
  assert.deepEqual([1, 3, 10].map(t.shotCountText), ["1 snímek", "3 snímky", "10 snímků"]);
});

test("English uses one and many", () => {
  assert.deepEqual([1, 2].map(texts.en.areUnchecked), ["1 step is not checked", "2 steps are not checked"]);
});

test("only the languages on offer are accepted", () => {
  for (const [code] of languages) assert.ok(isLanguage(code));
  for (const other of ["de", "", null, undefined]) assert.equal(isLanguage(other), false);
});
