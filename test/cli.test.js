import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { Store } from "../src/store.js";
import { plan, step } from "./helpers/plans.js";
import { round } from "./helpers/rounds.js";
import { tempDir } from "./helpers/temp.js";

const BIN = fileURLToPath(new URL("../bin/handcheck.js", import.meta.url));

/**
 * Starts handcheck in its own process.
 * @param {string} cwd
 * @param {string[]} args
 * @param {{ script?: string, env?: Record<string, string> }} [options]
 */
function start(cwd, args, { script = BIN, env = {} } = {}) {
  const child = spawn(process.execPath, [script, ...args], { cwd, env: { ...process.env, ...env } });
  const output = { stdout: "", stderr: "" };
  child.stdout.setEncoding("utf8").on("data", (text) => (output.stdout += text));
  child.stderr.setEncoding("utf8").on("data", (text) => (output.stderr += text));
  /** @type {Promise<{ code: number | null, stdout: string, stderr: string }>} */
  const ended = new Promise((resolve) => child.once("close", (code) => resolve({ code, ...output })));
  return { child, output, ended };
}

/** @param {string} cwd @param {string[]} args */
const run = (cwd, ...args) => start(cwd, args).ended;

/** A folder outside git with a plan in it. @param {import("node:test").TestContext} t @param {unknown} [content] */
function project(t, content = plan(["a", "b"])) {
  const dir = tempDir(t);
  writeFileSync(path.join(dir, "tea.json"), typeof content === "string" ? content : JSON.stringify(content));
  return dir;
}

test("prints help and the version", async (t) => {
  const dir = tempDir(t);
  const help = await run(dir, "--help");
  assert.equal(help.code, 0);
  assert.match(help.stdout, /handcheck open <plan\.json>/);
  assert.equal(help.stderr, "");
  assert.equal((await run(dir, "record", "--help")).stdout, help.stdout);
  const { version } = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  assert.deepEqual(await run(dir, "--version"), { code: 0, stdout: `${version}\n`, stderr: "" });
});

test("wrong usage ends with 2 and says what to do", async (t) => {
  const dir = project(t);
  const cases = [
    [[], /Say what to do/],
    [["check"], /There is no command "check"/],
    [["record"], /Give one plan file: handcheck record plan\.json/],
    [["record", "a.json", "b.json"], /Give one plan file/],
    [["record", "tea.json", "--ok"], /Unknown option '--ok'\.\n/],
  ];
  for (const [args, message] of /** @type {[string[], RegExp][]} */ (cases)) {
    const { code, stdout, stderr } = await run(dir, ...args);
    assert.deepEqual([code, stdout], [2, ""], args.join(" "));
    assert.match(stderr, message);
    assert.match(stderr, /handcheck --help/);
  }
});

test("a plan that cannot be used ends with 2 and lists the problems", async (t) => {
  const missing = await run(tempDir(t), "record", "none.json");
  assert.equal(missing.code, 2);
  assert.match(missing.stderr, /no such file/);
  const wrong = await run(project(t, { title: "T", steps: [{ id: "a", title: "A" }] }), "record", "tea.json");
  assert.equal(wrong.code, 2);
  assert.match(wrong.stderr, /steps\[0\]\.do: missing\n {2}steps\[0\]\.expect: missing/);
});

test("prints the record", async (t) => {
  const dir = project(t);
  const none = await run(dir, "record", "tea.json");
  assert.deepEqual([none.code, none.stdout], [1, ""]);
  assert.match(none.stderr, /no record yet/);

  const store = new Store(dir, "tea");
  store.prepare();
  store.save({ version: 1, rounds: [round(1, ["a", step("b")], { a: "ok", b: "broken" })] });
  const { code, stdout, stderr } = await run(dir, "record", "tea.json");
  assert.deepEqual([code, stderr], [0, ""]);
  assert.match(stdout, /^# Hand check: Tea timer\n/);
  assert.ok(!stdout.includes(dir));

  writeFileSync(store.statePath, "{ half");
  const damaged = await run(dir, "record", "tea.json");
  assert.equal(damaged.code, 1);
  assert.match(damaged.stderr, /is damaged/);
  assert.equal(readFileSync(store.statePath, "utf8"), "{ half");
});
