import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { DamagedStateError, Store } from "../src/store.js";
import { answer, round } from "./helpers/rounds.js";
import { tempDir } from "./helpers/temp.js";

/** @param {import("node:test").TestContext} t */
function newStore(t) {
  const store = new Store(tempDir(t), "tea");
  store.prepare();
  return store;
}

test("starts empty and gives back what it saved", (t) => {
  const store = newStore(t);
  assert.deepEqual(store.load(), { version: 1, rounds: [] });
  const state = { version: /** @type {const} */ (1), rounds: [round(1, ["constructor"], { constructor: answer("ok") })] };
  store.save(state);
  assert.deepEqual(store.load(), state);
  assert.deepEqual(readdirSync(store.dir).sort(), ["shots", "state.json"]);
});

test("answers have no inherited names", (t) => {
  const store = newStore(t);
  store.save({ version: 1, rounds: [round(1, ["constructor"], {})] });
  assert.equal(store.load().rounds[0].answers.constructor, undefined);
});

test("keeps its folder out of git", (t) => {
  const store = newStore(t);
  const ignore = path.join(store.home, ".gitignore");
  assert.equal(readFileSync(ignore, "utf8"), "*\n");
  writeFileSync(ignore, "mine\n");
  store.prepare();
  assert.equal(readFileSync(ignore, "utf8"), "mine\n");
});

test("recognises a damaged state and leaves it where it is", (t) => {
  const store = newStore(t);
  const good = round(1, ["a"], { a: "ok" });
  const damaged = [
    "",
    "{ half",
    "null",
    "{}",
    JSON.stringify({ version: 1, rounds: [{ ...good, steps: null }] }),
    JSON.stringify({ version: 1, rounds: [{ ...good, answers: { a: answer("ok", { shots: ["../../secret.png"] }) } }] }),
    JSON.stringify({ version: 1, rounds: [{ ...good, answers: { a: { ...answer("ok"), verdict: "fine" } } }] }),
  ];
  for (const source of damaged) {
    writeFileSync(store.statePath, source);
    assert.throws(() => store.load(), DamagedStateError, source);
    assert.equal(readFileSync(store.statePath, "utf8"), source);
  }
});

test("moves a damaged state aside together with its record", (t) => {
  const store = newStore(t);
  writeFileSync(store.statePath, "{ half");
  writeFileSync(store.recordPath, "# Old record");
  const target = store.setAside();
  assert.equal(readFileSync(target, "utf8"), "{ half");
  assert.deepEqual(store.load(), { version: 1, rounds: [] });
  const record = readdirSync(store.dir).find((name) => /^record\..+\.md$/.test(name));
  assert.equal(readFileSync(path.join(store.dir, String(record)), "utf8"), "# Old record");
  assert.ok(!existsSync(store.recordPath));
});

test("does not touch a state from a newer version", (t) => {
  const store = newStore(t);
  writeFileSync(store.statePath, '{ "version": 2 }');
  assert.throws(() => store.load(), (error) => !(error instanceof DamagedStateError) && /newer handcheck/.test(String(error)));
});

test("adds and removes a picture, and never replaces one", (t) => {
  const store = newStore(t);
  store.addShot("a.png", Buffer.from("one"));
  assert.throws(() => store.addShot("a.png", Buffer.from("two")));
  assert.equal(readFileSync(store.shotPath("a.png"), "utf8"), "one");
  store.removeShot("a.png");
  store.removeShot("a.png");
  assert.ok(!existsSync(store.shotPath("a.png")));
});
