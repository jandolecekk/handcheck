import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import http from "node:http";
import net from "node:net";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { Store } from "../src/store.js";
import { images } from "./helpers/images.js";
import { plan, step } from "./helpers/plans.js";
import { commit, git, newRepo, write } from "./helpers/repo.js";
import { round } from "./helpers/rounds.js";
import { tempDir } from "./helpers/temp.js";
import { fakeWeb } from "./helpers/web.js";

/** @import { TestContext } from "node:test" */
/** @import { Plan } from "../src/types.js" */

const BIN = fileURLToPath(new URL("../bin/handcheck.js", import.meta.url));

/** The same command line with a made-up page. */
const WITH_FAKE_WEB = fileURLToPath(new URL("./helpers/run-cli.js", import.meta.url));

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

/** A folder outside git with a plan in it. @param {unknown} [content] */
function project(content = plan(["a", "b"])) {
  const dir = tempDir();
  writeFileSync(path.join(dir, "tea.json"), typeof content === "string" ? content : JSON.stringify(content));
  return dir;
}

test("prints help and the version", async () => {
  const dir = tempDir();
  const help = await run(dir, "--help");
  assert.equal(help.code, 0);
  assert.match(help.stdout, /handcheck open <plan\.json>/);
  assert.equal(help.stderr, "");
  assert.equal((await run(dir, "record", "--help")).stdout, help.stdout);
  const { version } = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  assert.deepEqual(await run(dir, "--version"), { code: 0, stdout: `${version}\n`, stderr: "" });
});

test("wrong usage ends with 2 and says what to do", async () => {
  const dir = project();
  const cases = [
    [[], /Say what to do/],
    [["chekc"], /There is no command "chekc"/],
    [["check"], /Give one plan file: handcheck check plan\.json/],
    [["check", "tea.json", "--all"], /handcheck check has no option --all/],
    [["record"], /Give one plan file: handcheck record plan\.json/],
    [["record", "a.json", "b.json"], /Give one plan file/],
    [["record", "tea.json", "--ok"], /Unknown option '--ok'\.\n/],
    [["record", "tea.json", "--all"], /handcheck record has no option --all/],
    [["open"], /Give one plan file: handcheck open plan\.json/],
    [["demo", "tea.json"], /handcheck demo takes no file/],
    [["demo", "--all"], /handcheck demo has no option --all/],
    [["open", "tea.json", "--lang", "de"], /--lang must be en or cs/],
    [["open", "tea.json", "--port", "80a"], /--port must be a number/],
    [["open", "tea.json", "--port", "70000"], /--port must be a number/],
    [["open", "tea.json", "--also", "a,__proto__"], /no step called __proto__/],
  ];
  for (const [args, message] of /** @type {[string[], RegExp][]} */ (cases)) {
    const { code, stdout, stderr } = await run(dir, ...args);
    assert.deepEqual([code, stdout], [2, ""], args.join(" "));
    assert.match(stderr, message);
    assert.match(stderr, /handcheck --help/);
  }
});

test("a plan that cannot be used ends with 2 and lists the problems", async () => {
  const missing = await run(tempDir(), "record", "none.json");
  assert.equal(missing.code, 2);
  assert.match(missing.stderr, /no such file/);
  const wrong = await run(project({ title: "T", steps: [{ id: "a", title: "A" }] }), "record", "tea.json");
  assert.equal(wrong.code, 2);
  assert.match(wrong.stderr, /steps\[0\]\.do: missing\n {2}steps\[0\]\.expect: missing/);
});

test("a plan cannot send commands to the terminal", async () => {
  const { stderr } = await run(project({ title: "T", steps: [], "\u001b]0;Hi\u0007\u001b[2J": 1 }), "record", "tea.json");
  assert.match(stderr, /\]0;Hi\[2J: unknown field/);
  assert.doesNotMatch(stderr.replaceAll("\n", ""), /\p{Cc}/u);
});

test("prints the record", async (t) => {
  const dir = project();
  const none = await run(dir, "record", "tea.json");
  assert.deepEqual([none.code, none.stdout], [1, ""]);
  assert.match(none.stderr, /no record yet/);

  const store = new Store(dir, "tea");
  store.prepare();
  store.save({ version: 1, rounds: [round(1, ["a", step("b")], { a: "ok", b: "broken" })] });
  const { code, stdout, stderr } = await run(dir, "record", "tea.json");
  assert.deepEqual([code, stderr], [0, ""]);
  assert.match(stdout, /^# Hand check: `Tea timer`\n/);
  assert.ok(!stdout.includes(dir));

  writeFileSync(store.statePath, "{ half");
  const damaged = await run(dir, "record", "tea.json");
  assert.equal(damaged.code, 1);
  assert.match(damaged.stderr, /is damaged/);
  assert.equal(readFileSync(store.statePath, "utf8"), "{ half");
});

/** Runs `open` until the page is up. @param {TestContext} t @param {string} dir @param {string[]} args */
const open = (t, dir, ...args) => openPage(t, dir, ["open", "tea.json", "--no-browser", ...args]);

/**
 * @param {TestContext} t
 * @param {string} dir
 * @param {string[]} args
 * @param {Record<string, string>} [env]
 */
async function openPage(t, dir, args, env = {}) {
  const web = fakeWeb(tempDir());
  const started = start(dir, args, { script: WITH_FAKE_WEB, env: { FAKE_WEB: web, ...env } });
  t.after(() => {
    started.child.kill("SIGKILL");
    return started.ended;
  });
  const url = await waitForAddress(started);
  const { origin, hash } = new URL(url);
  /** @param {string} method @param {string} address @param {object | Buffer} [body] */
  const api = async (method, address, body) => {
    const headers = { "x-handcheck-key": hash.slice(1), ...(Buffer.isBuffer(body) ? {} : { "content-type": "application/json" }) };
    const content = body === undefined ? undefined : Buffer.isBuffer(body) ? new Uint8Array(body) : JSON.stringify(body);
    const response = await fetch(`${origin}/api${address}`, { method, headers, body: content });
    return response.json();
  };
  return {
    ...started,
    url,
    api,
    mark: (/** @type {string} */ id, /** @type {string | null} */ verdict, note = "") => api("PUT", `/answers/${id}`, { verdict, note }),
  };
}

/** @param {ReturnType<typeof start>} started @returns {Promise<string>} */
function waitForAddress({ child, output, ended }) {
  return new Promise((resolve, reject) => {
    child.stderr.on("data", () => {
      const url = output.stderr.match(/^Open (http\S+)$/m)?.[1];
      if (url) resolve(url);
    });
    void ended.then(({ stderr }) => reject(new Error(`handcheck ended early: ${stderr}`)));
  });
}

/** The address of the round after the first one. @param {ReturnType<typeof start>} started @returns {Promise<string>} */
function nextAddress({ child, output, ended }) {
  return new Promise((resolve, reject) => {
    const look = () => {
      const second = [...output.stderr.matchAll(/^Open (http\S+)$/gm)][1];
      if (second) resolve(second[1]);
    };
    child.stderr.on("data", look);
    look();
    void ended.then(({ stderr }) => reject(new Error(`handcheck ended early: ${stderr}`)));
  });
}

/** @param {string} dir @param {Plan} content */
const rewrite = (dir, content) => writeFileSync(path.join(dir, "tea.json"), JSON.stringify(content));

test("goes through two rounds until everything is OK", async (t) => {
  const dir = project(plan(["a", "b", "c"], { language: "cs" }));
  const first = await open(t, dir);
  assert.equal((await first.api("GET", "/session")).language, "cs");
  await first.mark("a", "ok", "Nice");
  await first.mark("b", "broken", "No sound");
  const { name } = await first.api("POST", "/answers/b/shots", images.png);
  await first.mark("c", "skipped");
  const { results } = await first.api("POST", "/send");
  assert.deepEqual(results.broken[0].shots, [name], "the page gets names, not paths");

  const one = await first.ended;
  assert.equal(one.code, 0, one.stderr);
  const printed = JSON.parse(one.stdout);
  const store = new Store(dir, "tea");
  assert.deepEqual(printed.broken, [
    { id: "b", title: "Title of b", expect: "Expect b", note: "No sound", shots: [store.shotPath(name)] },
  ]);
  assert.deepEqual(readFileSync(printed.broken[0].shots[0]), images.png);
  assert.deepEqual([printed.round, printed.done, printed.ok, printed.okNotes], [1, false, ["a"], [{ id: "a", note: "Nice", shots: [] }]]);
  assert.equal(printed.record, store.recordPath);
  assert.match(readFileSync(printed.record, "utf8"), /## Round 1/);
  assert.ok(!existsSync(store.lockPath));

  rewrite(dir, plan(["a", step("b", { fix: "Turned it on" }), "c"]));
  const second = await open(t, dir, "--also", "c", "--lang", "en");
  assert.match(second.output.stderr, /^Round 1 was sent on [\d-]+ [\d:]+ UTC\. handcheck record tea\.json --json prints its results\.$/m);
  const before = readFileSync(store.statePath, "utf8");
  const shown = await run(dir, "record", "tea.json", "--json");
  assert.deepEqual([shown.code, shown.stderr], [0, ""]);
  assert.deepEqual(JSON.parse(shown.stdout).broken, printed.broken);
  assert.equal(JSON.parse(shown.stdout).record, store.recordPath);
  assert.equal(readFileSync(store.statePath, "utf8"), before, "it only reads");
  const session = await second.api("GET", "/session");
  assert.deepEqual(session.steps.map((/** @type {{ id: string }} */ { id }) => id), ["b", "c"]);
  assert.deepEqual([session.language, session.round, session.previous.b.note], ["en", 2, "No sound"]);
  await second.mark("b", "ok");
  await second.mark("c", "ok");
  await second.api("POST", "/send");
  assert.equal(JSON.parse((await second.ended).stdout).done, true);

  const third = await run(dir, "open", "tea.json", "--no-browser");
  assert.equal(third.code, 0);
  assert.match(third.stderr, /Nothing left to check: every step is OK/);
  assert.deepEqual(JSON.parse(third.stdout).counts, { ok: 3, broken: 0, skipped: 0, unchecked: 0 });
});

test("stdout stays clean and the key stays out of the record and the state", async (t) => {
  const dir = project();
  const page = await open(t, dir);
  assert.equal(page.output.stdout, "");
  await page.mark("a", "ok", "red \u001b[31m");
  await page.api("POST", "/send");
  const { stdout } = await page.ended;
  assert.match(stdout, /"red \\u001b\[31m"/);
  const store = new Store(dir, "tea");
  const key = new URL(page.url).hash.slice(1);
  for (const text of [stdout, readFileSync(store.statePath, "utf8"), readFileSync(store.recordPath, "utf8")]) {
    assert.ok(!text.includes(key));
  }
});

test("a second open prints the address of the first one", async (t) => {
  const dir = project();
  const page = await open(t, dir);
  const second = await run(dir, "open", "tea.json", "--no-browser");
  assert.deepEqual([second.code, second.stdout], [1, ""]);
  assert.ok(second.stderr.includes(page.url));
  assert.match(second.stderr, /handcheck record tea\.json --json prints them/);
  await page.mark("a", "ok");
  assert.equal(new Store(dir, "tea").load().rounds.length, 1);
});

test("goes on after its process was killed", async (t) => {
  const dir = project();
  const page = await open(t, dir);
  await page.mark("a", "broken", "Half done");
  page.child.kill("SIGKILL");
  await page.ended;
  const again = await open(t, dir);
  assert.match(again.output.stderr, /Round 1 continues: 2 steps/);
  assert.equal((await again.api("GET", "/session")).answers.a.note, "Half done");
});

test("Ctrl+C keeps the answers", { skip: process.platform === "win32" && "a signal just kills there" }, async (t) => {
  const dir = project();
  const page = await open(t, dir);
  await page.mark("a", "ok", "Kept\nsafe");
  await page.api("POST", "/answers/a/shots", images.png);
  await page.mark("b", "ok");
  page.child.kill("SIGINT");
  const { code, stdout, stderr } = await page.ended;
  assert.deepEqual([code, stdout], [130, ""]);
  assert.match(stderr, /The answers are kept/);
  const store = new Store(dir, "tea");
  assert.ok(!existsSync(store.lockPath));
  assert.equal(store.load().rounds[0].answers.a.note, "Kept\nsafe");

  rewrite(dir, plan([step("a", { expect: "Something else" }), "b"]));
  const again = await open(t, dir, "--also", "b");
  assert.match(again.output.stderr, /Step a changed .* is gone, with its screenshots\.\n {2}Its note was: Kept \/ safe\n/);
  assert.match(again.output.stderr, /need a new verdict, their notes and screenshots stay: b\n/);
  assert.deepEqual(readdirSync(store.shotsDir), []);
  const { answers } = await again.api("GET", "/session");
  assert.deepEqual([Object.keys(answers), answers.b.verdict], [["b"], null]);
});

test("moves a damaged state aside and says so", async (t) => {
  const dir = project();
  const store = new Store(dir, "tea");
  store.prepare();
  writeFileSync(store.statePath, "{ half");
  const page = await open(t, dir);
  const moved = page.output.stderr.match(/is damaged\. It was moved to (.+\.json) and/)?.[1];
  assert.equal(readFileSync(String(moved), "utf8"), "{ half");
});

test("says when the port is taken", async (t) => {
  const page = await open(t, project());
  const { port } = new URL(page.url);
  const web = fakeWeb(tempDir());
  const other = await start(project(), ["open", "tea.json", "--no-browser", "--port", port], {
    script: WITH_FAKE_WEB,
    env: { FAKE_WEB: web },
  }).ended;
  assert.equal(other.code, 1);
  assert.match(other.stderr, new RegExp(`Port ${port} is taken`));
});

/** A folder with a stand-in for one module of handcheck. @param {string} file @param {string} source */
function fakePart(file, source) {
  const dir = tempDir();
  writeFileSync(path.join(dir, "package.json"), '{ "type": "module" }');
  mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
  writeFileSync(path.join(dir, file), source);
  return dir;
}

test("the demo runs the same way in its own folder and cleans up", async (t) => {
  const root = project(plan(["a"]));
  const parts = fakePart(
    "demo/index.js",
    `import { writeFileSync } from "node:fs";
    export const startDemo = async ({ lang }) => ({
      planPath: ${JSON.stringify(path.join(root, "tea.json"))},
      root: ${JSON.stringify(root)},
      answer: async ({ done }) => {
        if (done) return false;
        writeFileSync(${JSON.stringify(path.join(root, "tea.json"))}, JSON.stringify(${JSON.stringify(plan([step("a", { fix: "Repaired" })]))}));
        return true;
      },
      close: async () => console.error("demo closed after " + lang),
    });`,
  );
  const cwd = tempDir();
  const page = await openPage(t, cwd, ["demo", "--no-browser", "--lang", "cs"], { FAKE_PARTS: parts });
  assert.equal((await page.api("GET", "/session")).language, "cs");
  await page.mark("a", "broken");
  await page.api("POST", "/send");

  const second = await nextAddress(page);
  const headers = { "x-handcheck-key": new URL(second).hash.slice(1), "content-type": "application/json" };
  const { origin } = new URL(second);
  const session = await (await fetch(`${origin}/api/session`, { headers })).json();
  assert.deepEqual([session.round, session.steps[0].fix], [2, "Repaired"]);
  await fetch(`${origin}/api/answers/a`, { method: "PUT", headers, body: JSON.stringify({ verdict: "ok", note: "" }) });
  await fetch(`${origin}/api/send`, { method: "POST", headers });
  const { code, stdout, stderr } = await page.ended;
  assert.equal(code, 0);
  assert.deepEqual(stdout.trim().split(/\n(?=\{)/).map((one) => JSON.parse(one).done), [false, true]);
  assert.match(stderr, /demo closed after cs/);
  assert.ok(existsSync(path.join(root, ".handcheck", "tea", "record.md")));
  assert.ok(!existsSync(path.join(cwd, ".handcheck")));
});

test("installs the skill and says how it went", async () => {
  const parts = fakePart(
    "install-skill.js",
    `export const installSkill = async ({ force }) => ({ path: "/skills/handcheck", status: force ? "updated" : process.env.STATUS });`,
  );
  const install = (/** @type {string} */ status, /** @type {string[]} */ ...args) =>
    start(parts, ["install-skill", ...args], { script: WITH_FAKE_WEB, env: { FAKE_PARTS: parts, STATUS: status } }).ended;

  assert.deepEqual(await install("installed"), { code: 0, stdout: "The skill is installed in /skills/handcheck.\n", stderr: "" });
  assert.match((await install("unchanged")).stdout, /is up to date/);
  const refused = await install("refused");
  assert.deepEqual([refused.code, refused.stdout], [1, ""]);
  assert.match(refused.stderr, /Use --force to overwrite it/);
  assert.match((await install("refused", "--force")).stdout, /is updated/);
});

test("verdicts that came with a repository do not count", async () => {
  const dir = newRepo({
    ".handcheck/tea.json": JSON.stringify(plan(["a"])),
    ".handcheck/tea/state.json": JSON.stringify({ version: 1, rounds: [round(1, ["a"], { a: "ok" })] }),
  });
  for (const command of ["open", "record"]) {
    const { code, stdout, stderr } = await run(dir, command, ".handcheck/tea.json", ...(command === "open" ? ["--no-browser"] : []));
    assert.deepEqual([code, stdout], [1, ""], command);
    assert.match(stderr, /Git tracks files in \.handcheck\/tea,/);
  }
});

test("the folder a command runs in does not matter", async (t) => {
  const app = newRepo({ "deep/tea.json": JSON.stringify(plan(["a"])) });
  const elsewhere = newRepo();
  const file = path.join(app, "deep", "tea.json");
  const page = await openPage(t, elsewhere, ["open", file, "--no-browser"]);
  await page.mark("a", "ok");
  await page.api("POST", "/send");
  assert.equal(JSON.parse((await page.ended).stdout).record, path.join(app, ".handcheck", "tea", "record.md"));
  assert.ok(!existsSync(path.join(elsewhere, ".handcheck")));
  assert.equal((await run(elsewhere, "record", file)).code, 0);
  assert.equal((await run(path.join(app, "deep"), "record", "tea.json")).code, 0);
});

test("two plans with one name do not share rounds, a renamed plan keeps them", async (t) => {
  const dir = newRepo({ "x/tea.json": JSON.stringify(plan(["a"])), "y/tea.json": JSON.stringify(plan(["a"])) });
  const page = await openPage(t, dir, ["open", "x/tea.json", "--no-browser"]);
  await page.mark("a", "ok");
  await page.api("POST", "/send");
  await page.ended;
  for (const args of [["open", "y/tea.json", "--no-browser"], ["record", "y/tea.json"]]) {
    const { code, stdout, stderr } = await run(dir, ...args);
    assert.deepEqual([code, stdout], [2, ""]);
    assert.match(stderr, /belong to another plan, x\/tea\.json\. .* for example tea-2\.json/);
  }
  rmSync(path.join(dir, "x", "tea.json"));
  const moved = await run(dir, "open", "y/tea.json", "--no-browser");
  assert.equal(JSON.parse(moved.stdout).done, true);
  assert.equal(new Store(dir, "tea").load().plan, "y/tea.json");
});

test("the record says which commit each verdict was given on", { skip: process.platform === "win32" && "a signal just kills there" }, async (t) => {
  const dir = newRepo({ "app.js": "1", "tea.json": JSON.stringify(plan(["a", "b"])) });
  const one = git(dir, "rev-parse", "--short", "HEAD");
  const first = await open(t, dir);
  await first.mark("a", "ok");
  first.child.kill("SIGINT");
  await first.ended;
  write(dir, { "app.js": "2" });
  const two = commit(dir, "app.js");
  const second = await open(t, dir);
  assert.equal((await second.api("GET", "/session")).commit, two);
  await second.mark("b", "ok");
  await second.api("POST", "/send");
  const { record } = JSON.parse((await second.ended).stdout);
  const rows = readFileSync(record, "utf8").split("\n").filter((line) => line.startsWith("| "));
  assert.deepEqual(rows.slice(1).map((row) => row.split("|")[4].trim()), [`\`${one}\``, `\`${two}\``]);
});

const signals = { skip: process.platform === "win32" && "a signal just kills there" };

test("SIGTERM ends it as tidily as Ctrl+C", signals, async (t) => {
  const dir = project();
  const page = await open(t, dir);
  page.child.kill("SIGTERM");
  assert.equal((await page.ended).code, 130);
  assert.ok(!existsSync(new Store(dir, "tea").lockPath));
});

test("results sent at the moment of a stop still come out", signals, async (t) => {
  const page = await open(t, project());
  await page.mark("a", "broken", "Just in time");
  const { port, hash } = new URL(page.url);
  const socket = net.connect(Number(port), "127.0.0.1");
  socket.on("error", () => {});
  socket.write(`POST /api/send HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\nx-handcheck-key: ${hash.slice(1)}\r\n`);
  await new Promise((resolve) => setTimeout(resolve, 100));
  page.child.kill("SIGTERM");
  await new Promise((resolve) => setTimeout(resolve, 100));
  socket.write("\r\n");
  const { code, stdout } = await page.ended;
  assert.equal(code, 0);
  assert.equal(JSON.parse(stdout).broken[0].note, "Just in time");
});

test("does not claim the answers are kept when they are not", signals, async (t) => {
  const dir = project();
  const page = await open(t, dir);
  await page.mark("a", "ok");
  rmSync(path.join(dir, ".handcheck"), { recursive: true });
  page.child.kill("SIGINT");
  const { code, stderr } = await page.ended;
  assert.equal(code, 1);
  assert.match(stderr, /could not be saved/);
  assert.doesNotMatch(stderr, /answers are kept; run/);
});

test("a closed stdout is no reason for a stack trace", async (t) => {
  const dir = project();
  const page = await open(t, dir);
  page.child.stdout.destroy();
  await page.mark("a", "ok");
  await page.api("POST", "/send");
  const { code, stderr } = await page.ended;
  assert.equal(code, 1);
  assert.match(stderr, /could not be written \(\w+\)\. handcheck record <plan\.json> --json/);
  assert.doesNotMatch(stderr, /\n {4}at /);
  assert.equal(JSON.parse((await run(dir, "record", "tea.json", "--json")).stdout).counts.ok, 1);
});

test("opens the browser unless told not to", async (t) => {
  const opened = path.join(tempDir(), "opened");
  const one = await openPage(t, project(), ["open", "tea.json"], { FAKE_BROWSER: opened });
  await one.mark("a", "ok");
  assert.equal(readFileSync(opened, "utf8"), one.url);

  rmSync(opened);
  const two = await openPage(t, project(), ["open", "tea.json", "--no-browser"], { FAKE_BROWSER: opened });
  await two.mark("a", "ok");
  assert.ok(!existsSync(opened));

  const three = await openPage(t, project(), ["open", "tea.json"]);
  await three.mark("a", "ok");
  assert.match(three.output.stderr, /The browser did not open\. Open the address above yourself\./);
});

test("--lang beats the language of the plan", async (t) => {
  const page = await open(t, project(plan(["a"], { language: "cs" })), "--lang", "en");
  assert.equal((await page.api("GET", "/session")).language, "en");
});

test("check looks at the plan and its local addresses and leaves nothing behind", async (t) => {
  const app = http.createServer((request, response) => response.writeHead(request.url === "/gone" ? 404 : 200).end());
  await new Promise((resolve) => app.listen(0, "127.0.0.1", () => resolve(undefined)));
  t.after(() => app.close());
  const { port } = /** @type {net.AddressInfo} */ (app.address());
  const good = step("a", { url: `http://127.0.0.1:${port}/#top`, beforeUrl: "https://example.com/old" });

  const dir = project(plan([good]));
  const fine = await run(dir, "check", "tea.json");
  assert.deepEqual([fine.code, fine.stderr], [0, ""]);
  assert.match(fine.stdout, /^The plan is valid: 1 step\.\nLocal addresses that answer: 1\.\nNot on this computer, so not tried:\n {2}https:\/\/example\.com\/old\n$/);
  assert.deepEqual(readdirSync(dir), ["tea.json"]);

  rewrite(dir, plan([good, step("b", { url: `http://127.0.0.1:${port}/gone` })]));
  const gone = await run(dir, "check", "tea.json");
  assert.deepEqual([gone.code, gone.stdout], [1, ""]);
  assert.match(gone.stderr, /steps\[1\]\.url: http:\/\/127\.0\.0\.1:\d+\/gone answers with 404/);

  rewrite(dir, plan([]));
  assert.equal((await run(dir, "check", "tea.json")).code, 2);
});

test("Ctrl+C between two rounds of the demo ends it", signals, async (t) => {
  const root = project(plan(["a"]));
  const parts = fakePart(
    "demo/index.js",
    `const app = setInterval(() => {}, 1000);
    export const startDemo = async () => ({
      planPath: ${JSON.stringify(path.join(root, "tea.json"))},
      root: ${JSON.stringify(root)},
      answer: () => (console.error("working"), new Promise(() => {})),
      close: () => (clearInterval(app), console.error("demo closed")),
    });`,
  );
  const page = await openPage(t, tempDir(), ["demo", "--no-browser"], { FAKE_PARTS: parts });
  const working = new Promise((resolve) => page.child.stderr.on("data", () => /working/.test(page.output.stderr) && resolve(undefined)));
  await page.mark("a", "broken");
  await page.api("POST", "/send");
  await working;
  page.child.kill("SIGINT");
  const { code, stderr } = await page.ended;
  assert.equal(code, 130);
  assert.match(stderr, /demo closed/);
});

test("a note outside the steps comes out with the results", async (t) => {
  const dir = project();
  const page = await open(t, dir);
  await page.mark("a", "ok");
  assert.deepEqual(await page.api("PUT", "/comment", { note: "The logo is blurry" }), { comment: "The logo is blurry" });
  await page.api("POST", "/send");
  const printed = JSON.parse((await page.ended).stdout);
  assert.equal(printed.comment, "The logo is blurry");
  assert.match(readFileSync(printed.record, "utf8"), /Outside the steps: `The logo is blurry`/);
});
