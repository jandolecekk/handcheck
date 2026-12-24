import assert from "node:assert/strict";
import { existsSync, readdirSync, rmSync } from "node:fs";
import http from "node:http";
import net from "node:net";
import { test } from "node:test";
import { Check } from "../src/check.js";
import { PAGE_FILES, startServer } from "../src/server.js";
import { Store } from "../src/store.js";
import { images } from "./helpers/images.js";
import { plan } from "./helpers/plans.js";
import { answer, round } from "./helpers/rounds.js";
import { tempDir } from "./helpers/temp.js";
import { fakeWeb } from "./helpers/web.js";

/**
 * One request without the help of fetch, which would not let us send a wrong Host or a raw path.
 * @param {string} base
 * @param {{ method?: string, path?: string, headers?: Record<string, string>, body?: string | Buffer, agent?: http.Agent }} [options]
 * @returns {Promise<{ status: number, headers: http.IncomingHttpHeaders, body: Buffer, json: () => any }>}
 */
function ask(base, { method = "GET", path = "/", headers = {}, body, agent } = {}) {
  const { hostname, port } = new URL(base);
  return new Promise((resolve, reject) => {
    const request = http.request({ hostname, port, method, path, headers, agent }, (response) => {
      /** @type {Buffer[]} */
      const chunks = [];
      response.on("data", (chunk) => chunks.push(chunk));
      response.on("error", reject);
      response.on("end", () => {
        const all = Buffer.concat(chunks);
        resolve({ status: response.statusCode ?? 0, headers: response.headers, body: all, json: () => JSON.parse(String(all)) });
      });
    });
    request.on("error", reject);
    request.end(body);
  });
}

/** @param {import("node:test").TestContext} t @param {string[]} [steps] */
async function start(t, steps = ["a", "b"]) {
  const root = tempDir();
  const store = new Store(root, "tea");
  store.prepare();
  const rounds = [round(1, steps, {}, { sentAt: null })];
  const check = new Check({ plan: plan(steps), state: { version: 1, rounds }, store, language: "en", version });
  const server = await startServer({ check, webDir: fakeWeb(root) });
  t.after(() => server.close());
  const { origin, hash, port } = new URL(server.url);
  const key = { "x-handcheck-key": hash.slice(1) };
  return { server, store, origin, port, key };
}

test("serves the page and its fonts", async (t) => {
  const { origin } = await start(t);
  const expected = {
    "/": ["text/html; charset=utf-8", "this is index.html"],
    "/?from=somewhere": ["text/html; charset=utf-8", "this is index.html"],
    "/app.js": ["text/javascript; charset=utf-8", "this is app.js"],
    "/ticket.js": ["text/javascript; charset=utf-8", "this is ticket.js"],
    "/style.css": ["text/css; charset=utf-8", "this is style.css"],
    "/favicon.svg": ["image/svg+xml", "this is favicon.svg"],
    "/fonts/text.woff2": ["font/woff2", "this is a font"],
  };
  for (const [path, [type, body]] of Object.entries(expected)) {
    const answer = await ask(origin, { path });
    assert.deepEqual([answer.status, answer.headers["content-type"], String(answer.body)], [200, type, body], path);
  }
  assert.equal((await ask(origin, { method: "HEAD" })).status, 200);
});

const version = () => ({ commit: null, dirty: false });

const WEB = new URL("../web/", import.meta.url);

test("the list has every file of the page", { skip: !existsSync(new URL("index.html", WEB)) && "the page is not here" }, () => {
  const files = readdirSync(WEB, { withFileTypes: true }).filter((entry) => entry.isFile());
  assert.deepEqual(files.map(({ name }) => name).sort(), [...PAGE_FILES].sort());
});

test("serves nothing outside the list", async (t) => {
  const { origin } = await start(t);
  const paths = [
    "/secret.txt",
    "/fonts/license.txt",
    "/fonts/",
    "/index.html/..",
    "/../package.json",
    "/fonts/../secret.txt",
    "/%2e%2e/package.json",
    "/fonts/..%2fsecret.txt",
    "/constructor",
    "//app.js",
  ];
  for (const path of paths) assert.equal((await ask(origin, { path })).status, 404, path);
  assert.equal((await ask(origin, { method: "POST" })).status, 404);
});

test("every response has the security headers", async (t) => {
  const { origin } = await start(t);
  for (const path of ["/", "/nothing", "/api/session"]) {
    const { headers } = await ask(origin, { path });
    assert.match(String(headers["content-security-policy"]), /^default-src 'none'; script-src 'self';.*frame-ancestors 'none'$/);
    assert.equal(headers["cross-origin-resource-policy"], "same-origin");
    assert.equal(headers["x-content-type-options"], "nosniff");
    assert.equal(headers["referrer-policy"], "no-referrer");
    assert.equal(headers["cache-control"], "no-store");
    assert.equal(headers["access-control-allow-origin"], undefined);
  }
});

test("the API wants the right key", async (t) => {
  const { origin, key } = await start(t);
  assert.equal((await ask(origin, { path: "/api/session" })).status, 403);
  for (const wrong of ["", "nope", `${key["x-handcheck-key"]}x`]) {
    const headers = { "x-handcheck-key": wrong };
    const answer = await ask(origin, { path: "/api/session", headers });
    assert.equal(answer.status, 403);
    assert.match(answer.json().error, /key/);
  }
  const inAddress = `/api/session?key=${key["x-handcheck-key"]}`;
  assert.equal((await ask(origin, { path: inAddress })).status, 403);
});

test("refuses other hosts and other sites", async (t) => {
  const { origin, port, key } = await start(t);
  const status = async (/** @type {Record<string, string>} */ headers, path = "/") =>
    (await ask(origin, { path, headers: { ...key, ...headers } })).status;

  assert.equal(await status({ host: `localhost:${port}`, origin: `http://localhost:${port}` }), 200);
  assert.equal(await status({ origin }), 200);
  for (const host of ["evil.example", `evil.example:${port}`, "127.0.0.1", "127.0.0.1:1", `127.0.0.1:${port}.evil.example`]) {
    assert.equal(await status({ host }), 403, host);
    assert.equal(await status({ host }, "/api/session"), 403, host);
  }
  for (const other of ["null", "", "http://evil.example", `https://127.0.0.1:${port}`, `http://localhost:1`]) {
    assert.equal(await status({ origin: other }), 403, other);
  }
});

test("says so when the port is taken", async (t) => {
  const { port, store } = await start(t);
  const rounds = [round(1, ["a"], {}, { sentAt: null })];
  const check = new Check({ plan: plan(["a"]), state: { version: 1, rounds }, store, language: "en", version });
  await assert.rejects(startServer({ check, webDir: fakeWeb(tempDir()), port: Number(port) }), { code: "EADDRINUSE" });
});

const json = { "content-type": "application/json" };

/** @param {string} verdict @param {string} [note] */
const put = (verdict, note = "") => JSON.stringify({ verdict, note });

test("saves an answer and shows it in the session", async (t) => {
  const { origin, key, store } = await start(t);
  const headers = { ...key, ...json };
  const saved = await ask(origin, { method: "PUT", path: "/api/answers/a", headers, body: put("ok", "Žluťoučký ☕") });
  assert.equal(saved.status, 200);
  assert.equal(saved.json().answer.note, "Žluťoučký ☕");
  const session = (await ask(origin, { path: "/api/session", headers: key })).json();
  assert.deepEqual(session.answers.a, saved.json().answer);
  assert.deepEqual(store.load().rounds[0].answers.a, saved.json().answer);
});

test("refuses answers it cannot use", async (t) => {
  const { origin, key } = await start(t);
  const send = async (/** @type {string} */ body, path = "/api/answers/a", headers = json) =>
    (await ask(origin, { method: "PUT", path, headers: { ...key, ...headers }, body })).status;
  assert.equal(await send("{ half"), 400);
  assert.equal(await send(put("fine")), 400);
  assert.equal(await send(put("ok"), "/api/answers/nope"), 404);
  assert.equal(await send(put("ok"), "/api/answers/__proto__"), 404);
  assert.equal(await send(put("ok"), "/api/answers/a", { "content-type": "text/plain" }), 415);
  assert.equal(await send(put("ok", "x".repeat(64 * 1024))), 413);
  assert.equal(await send(put("ok", "x".repeat(6000))), 400);
});

test("unknown requests end with 404", async (t) => {
  const { origin, key } = await start(t);
  const requests = [
    ["GET", "/api/"],
    ["GET", "/api/answers/a"],
    ["POST", "/api/session"],
    ["GET", "/api/session/more"],
    ["PUT", "/api/answers/a/shots/x/y"],
    ["POST", "/api/answers/a/other"],
    ["DELETE", "/api/answers/a/shots/none.png"],
    ["GET", "/api/shots/none.png"],
    ["GET", "/api/shots/..%2fstate.json"],
    ["GET", "/api/shots/../state.json"],
  ];
  for (const [method, path] of requests) {
    assert.equal((await ask(origin, { method, path, headers: key })).status, 404, `${method} ${path}`);
  }
});

test("takes, shows and removes a screenshot", async (t) => {
  const { origin, key, store } = await start(t);
  const added = await ask(origin, { method: "POST", path: "/api/answers/a/shots", headers: key, body: images.webp });
  const { name, answer } = added.json();
  assert.deepEqual(answer.shots, [name]);

  const shown = await ask(origin, { path: `/api/shots/${name}`, headers: key });
  assert.equal(shown.headers["content-type"], "image/webp");
  assert.deepEqual(shown.body, images.webp);
  assert.equal((await ask(origin, { path: `/api/shots/${name}` })).status, 403, "a screenshot needs the key too");

  rmSync(store.shotPath(name));
  assert.equal((await ask(origin, { path: `/api/shots/${name}`, headers: key })).status, 404);

  const removed = await ask(origin, { method: "DELETE", path: `/api/answers/a/shots/${name}`, headers: key });
  assert.deepEqual(removed.json().answer.shots, []);
});

test("believes the bytes of a picture, not its label", async (t) => {
  const { origin, key, store } = await start(t);
  const send = async (/** @type {string | Buffer} */ body) =>
    (await ask(origin, { method: "POST", path: "/api/answers/a/shots", headers: { ...key, "content-type": "image/png" }, body })).status;
  assert.equal(await send("<script>alert(1)</script>"), 415);
  assert.equal(await send(""), 415);
  assert.equal(await send(Buffer.concat([images.png, Buffer.alloc(10 * 1024 * 1024)])), 413);
  assert.deepEqual(readdirSync(store.shotsDir), []);
  assert.equal(await send(Buffer.concat([images.png, Buffer.alloc(10 * 1024 * 1024 - images.png.length)])), 200);
});

test("stops an endless upload that does not say its size", async (t) => {
  const { origin, port, key } = await start(t);
  const socket = net.connect(Number(port), "127.0.0.1");
  t.after(() => socket.destroy());
  let answer = "";
  socket.on("data", (data) => (answer += data));
  socket.on("error", () => {});
  socket.write(
    `POST /api/answers/a/shots HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\nTransfer-Encoding: chunked\r\n` +
      `x-handcheck-key: ${key["x-handcheck-key"]}\r\n\r\n`,
  );
  const chunk = Buffer.alloc(1024 * 1024);
  let sent = 0;
  const pump = () => {
    if (socket.destroyed) return;
    socket.write("100000\r\n");
    socket.write(chunk);
    sent++;
    socket.write("\r\n", () => setImmediate(pump));
  };
  pump();
  await new Promise((resolve) => socket.once("close", resolve));
  assert.ok(sent < 200, `${sent} MB went through`);
  if (answer) assert.match(answer, /^HTTP\/1\.1 413 /);
  assert.equal((await ask(origin)).status, 200, "the server goes on");
});

test("an answer and screenshots sent together all stay", async (t) => {
  const { origin, key, store } = await start(t);
  const shots = Array.from({ length: 6 }, () =>
    ask(origin, { method: "POST", path: "/api/answers/a/shots", headers: key, body: images.png }),
  );
  const notes = ["one", "two", "three"].map((note) =>
    ask(origin, { method: "PUT", path: "/api/answers/a", headers: { ...key, ...json }, body: put("broken", note) }),
  );
  for (const answer of await Promise.all([...shots, ...notes])) assert.equal(answer.status, 200);
  const saved = store.load().rounds[0].answers.a;
  assert.equal(saved.shots.length, 6);
  assert.equal(saved.verdict, "broken");
});

test("sending answers the page, then closes the server", async (t) => {
  const { server, origin, key } = await start(t);
  const agent = new http.Agent({ keepAlive: true });
  t.after(() => agent.destroy());
  const early = await ask(origin, { method: "POST", path: "/api/send", headers: key, agent });
  assert.equal(early.status, 400);
  assert.match(early.json().error, /at least one step/);

  await ask(origin, { method: "PUT", path: "/api/answers/a", headers: { ...key, ...json }, body: put("ok"), agent });
  const answer = await ask(origin, { method: "POST", path: "/api/send", headers: key, agent });
  assert.equal(answer.status, 200);
  assert.deepEqual(answer.json().results, await server.sent);
  assert.deepEqual(answer.json().results.counts, { ok: 1, broken: 0, skipped: 0, unchecked: 1 });
  await server.close();
  await assert.rejects(ask(origin), { code: "ECONNREFUSED" });
});

test("of two sends at once one gets 409", async (t) => {
  const { origin, key } = await start(t);
  await ask(origin, { method: "PUT", path: "/api/answers/a", headers: { ...key, ...json }, body: put("ok") });
  const sockets = [0, 1].map(() => ask(origin, { method: "POST", path: "/api/send", headers: key, agent: new http.Agent() }));
  const answers = await Promise.allSettled(sockets);
  const statuses = answers.flatMap((one) => (one.status === "fulfilled" ? [one.value.status] : []));
  assert.equal(statuses.filter((status) => status === 200).length, 1);
  assert.ok(statuses.every((status) => status === 200 || status === 409));
});

test("a connection that never ends does not keep the server open", async (t) => {
  const { server, port } = await start(t);
  const socket = net.connect(Number(port), "127.0.0.1");
  socket.on("error", () => {});
  t.after(() => socket.destroy());
  await new Promise((resolve) => socket.once("connect", resolve));
  socket.write("GET / HTTP/1.1\r\nHost: slow");
  await new Promise((resolve) => setTimeout(resolve, 50));
  const started = Date.now();
  await server.close();
  assert.ok(Date.now() - started < 3000);
});

// Windows takes an answer of any size on loopback at once, so there is no moment to look at.
const slowReader = { skip: process.platform === "win32" && "Windows does not hold the answer back" };

test("the results come out only after the page has its answer", slowReader, async (t) => {
  const store = new Store(tempDir(), "tea");
  store.prepare();
  // Far more than the system keeps for a connection nobody reads.
  const note = "x".repeat(1024 * 1024);
  const steps = Array.from({ length: 30 }, (_, i) => `s${i}`);
  const answers = Object.fromEntries(steps.map((id) => [id, answer("broken", { note })]));
  const state = { version: /** @type {const} */ (1), rounds: [round(1, steps, answers, { sentAt: null })] };
  const check = new Check({ plan: plan(steps), state, store, language: "en", version });
  const server = await startServer({ check, webDir: fakeWeb(tempDir()) });
  t.after(() => server.close());
  let out = false;
  void server.sent.then(() => (out = true));

  const { port, hash } = new URL(server.url);
  /** @type {http.IncomingMessage} */
  const response = await new Promise((resolve, reject) => {
    const headers = { "x-handcheck-key": hash.slice(1) };
    http.request({ host: "127.0.0.1", port, method: "POST", path: "/api/send", headers }, resolve).on("error", reject).end();
  });
  await new Promise((resolve) => setTimeout(resolve, 200));
  assert.equal(out, false);
  let size = 0;
  for await (const chunk of response) size += chunk.length;
  assert.ok(size > 30 * note.length);
  assert.equal((await server.sent).counts.broken, 30);
});
