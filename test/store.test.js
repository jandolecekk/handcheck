import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, symlinkSync, truncateSync, writeFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { DamagedStateError, Store } from "../src/store.js";
import { answer, round } from "./helpers/rounds.js";
import { tempDir } from "./helpers/temp.js";

function newStore() {
  const store = new Store(tempDir(), "tea");
  store.prepare();
  return store;
}

test("starts empty and gives back what it saved", () => {
  const store = newStore();
  assert.deepEqual(store.load(), { version: 1, rounds: [] });
  const state = { version: /** @type {const} */ (1), rounds: [round(1, ["constructor"], { constructor: answer("ok") })] };
  store.save(state);
  assert.deepEqual(store.load(), state);
  assert.deepEqual(readdirSync(store.dir).sort(), [".gitignore", "shots", "state.json"]);
});

test("answers have no inherited names", () => {
  const store = newStore();
  store.save({ version: 1, rounds: [round(1, ["constructor"], {})] });
  assert.equal(store.load().rounds[0].answers.constructor, undefined);
});

test("keeps its folder out of git", () => {
  const store = newStore();
  const ignore = path.join(store.home, ".gitignore");
  assert.equal(readFileSync(ignore, "utf8"), "*\n");
  assert.equal(readFileSync(path.join(store.dir, ".gitignore"), "utf8"), "*\n");
  writeFileSync(ignore, "mine\n");
  store.prepare();
  assert.equal(readFileSync(ignore, "utf8"), "mine\n");
});

test("recognises a damaged state and leaves it where it is", () => {
  const store = newStore();
  const good = round(1, ["a"], { a: "ok" });
  const step = good.steps[0];
  const damaged = [
    JSON.stringify({ version: 1, plan: "../other.json", rounds: [] }),
    JSON.stringify({ version: 1, plan: "/other.json", rounds: [] }),
    JSON.stringify({ version: 1, rounds: [{ ...good, steps: [{ ...step, id: "\u001b[2J" }] }] }),
    JSON.stringify({ version: 1, rounds: [{ ...good, steps: [{ ...step, fix: 5 }] }] }),
    JSON.stringify({ version: 1, rounds: [{ ...good, comment: 5 }] }),
    JSON.stringify({ version: 1, rounds: [{ ...good, answers: { "\u001b[2J": answer("ok") } }] }),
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

test("moves a damaged state aside together with its record", () => {
  const store = newStore();
  writeFileSync(store.statePath, "{ half");
  writeFileSync(store.recordPath, "# Old record");
  const target = store.setAside();
  assert.equal(readFileSync(target, "utf8"), "{ half");
  assert.deepEqual(store.load(), { version: 1, rounds: [] });
  const record = readdirSync(store.dir).find((name) => /^record\..+\.md$/.test(name));
  assert.equal(readFileSync(path.join(store.dir, String(record)), "utf8"), "# Old record");
  assert.ok(!existsSync(store.recordPath));
});

test("does not touch a state from a newer version", () => {
  const store = newStore();
  writeFileSync(store.statePath, '{ "version": 2 }');
  assert.throws(() => store.load(), (error) => !(error instanceof DamagedStateError) && /newer handcheck/.test(String(error)));
});

test("adds and removes a picture, and never replaces one", () => {
  const store = newStore();
  store.addShot("a.png", Buffer.from("one"));
  assert.throws(() => store.addShot("a.png", Buffer.from("two")));
  assert.equal(readFileSync(store.shotPath("a.png"), "utf8"), "one");
  store.removeShot("a.png");
  store.removeShot("a.png");
  assert.ok(!existsSync(store.shotPath("a.png")));
});

/** Makes a link, or says why it cannot. Windows allows links to files only to some. */
const canLink = (() => {
  const dir = tempDir();
  try {
    symlinkSync(path.join(dir, "x"), path.join(dir, "y"));
    return true;
  } catch {
    return false;
  }
})();

test("does not go through links that came with a repository", { skip: !canLink && "no links here" }, () => {
  const outside = tempDir();
  writeFileSync(path.join(outside, "state.json"), "private");
  for (const place of ["home", "dir", "shotsDir"]) {
    const store = new Store(tempDir(), "tea");
    const link = { home: store.home, dir: store.dir, shotsDir: store.shotsDir }[place] ?? "";
    mkdirSync(path.dirname(link), { recursive: true });
    symlinkSync(outside, link, "junction");
    assert.throws(() => store.prepare(), /is a link or not a folder/, place);
    assert.throws(() => store.load(), /is a link or not a folder/, place);
  }
  assert.deepEqual(readdirSync(outside), ["state.json"]);

  const ignored = new Store(tempDir(), "tea");
  mkdirSync(ignored.home);
  symlinkSync(path.join(outside, "made"), path.join(ignored.home, ".gitignore"));
  assert.throws(() => ignored.prepare(), /\.gitignore is a link/);
  assert.ok(!existsSync(path.join(outside, "made")));

  const store = newStore();
  symlinkSync(path.join(outside, "state.json"), store.statePath);
  assert.throws(() => store.load(), (error) => !(error instanceof DamagedStateError) && /is a link/.test(String(error)));

  rmSync(store.statePath);
  store.save({ version: 1, rounds: [round(1, ["a"], { a: answer("broken", { shots: ["x.png"] }) })] });
  symlinkSync(path.join(outside, "state.json"), store.shotPath("x.png"));
  assert.throws(() => store.load(), /x\.png is a link/);
});

test("does not read a state of an absurd size", () => {
  const store = newStore();
  writeFileSync(store.statePath, "");
  truncateSync(store.statePath, 65 * 1024 * 1024);
  assert.throws(() => store.load(), /is bigger than 65536 KB/);
});
