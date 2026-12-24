import assert from "node:assert/strict";
import http from "node:http";
import { test } from "node:test";
import { Check } from "../src/check.js";
import { startServer } from "../src/server.js";
import { Store } from "../src/store.js";
import { plan } from "./helpers/plans.js";
import { round } from "./helpers/rounds.js";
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
  const root = tempDir(t);
  const store = new Store(root, "tea");
  store.prepare();
  const rounds = [round(1, steps, {}, { sentAt: null })];
  const check = new Check({ plan: plan(steps), state: { version: 1, rounds }, store, language: "en" });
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
  const check = new Check({ plan: plan(["a"]), state: { version: 1, rounds }, store, language: "en" });
  await assert.rejects(startServer({ check, webDir: fakeWeb(tempDir(t)), port: Number(port) }), { code: "EADDRINUSE" });
});
