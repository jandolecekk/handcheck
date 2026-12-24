import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, symlinkSync, writeFileSync } from "node:fs";
import http from "node:http";
import path from "node:path";
import { test } from "node:test";
import { LockedError, acquireLock, takeAway } from "../src/lock.js";
import { tempDir } from "./helpers/temp.js";

const lockFile = () => path.join(tempDir(), "lock.json");

/** @import { TestContext } from "node:test" */

/** @param {string} file @param {object} [more] */
const writeLock = (file, more) =>
  writeFileSync(
    file,
    JSON.stringify({ pid: process.pid, token: "other", url: null, startedAt: new Date().toISOString(), ...more }),
  );

const SESSION = JSON.stringify({ round: 1, steps: [] });

/** A server that accepts one key. Without a body it never answers. @param {TestContext} t @param {string} [body] */
async function serve(t, body) {
  const server = http.createServer((request, response) => {
    response.statusCode = request.headers["x-handcheck-key"] === "key" ? 200 : 403;
    if (body !== undefined) response.end(body);
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(null)));
  t.after(() => {
    server.close();
    server.closeAllConnections();
  });
  const address = /** @type {import("node:net").AddressInfo} */ (server.address());
  return `http://127.0.0.1:${address.port}/#key`;
}

/** The number of a process that has already ended. */
const deadPid = () => spawnSync(process.execPath, ["-e", ""]).pid;

test("one process gets the lock, the other one its address", async (t) => {
  const file = lockFile();
  const url = await serve(t, SESSION);
  const lock = await acquireLock(file);
  lock.publish(url);
  await assert.rejects(acquireLock(file), (error) => error instanceof LockedError && error.url === url);
  lock.release();
  assert.ok(!existsSync(file));
  (await acquireLock(file)).release();
});

test("of many at once exactly one wins", async () => {
  const file = lockFile();
  writeLock(file, { pid: deadPid() });
  const tries = await Promise.allSettled(Array.from({ length: 8 }, () => acquireLock(file, { patience: 100 })));
  assert.equal(tries.filter((one) => one.status === "fulfilled").length, 1);
  assert.deepEqual(readdirSync(path.dirname(file)), ["lock.json"]);
});

test("waits for the address of a process that is starting", async (t) => {
  const file = lockFile();
  const url = await serve(t, SESSION);
  const first = await acquireLock(file);
  const second = acquireLock(file);
  setTimeout(() => first.publish(url), 100);
  await assert.rejects(second, { url });
});

test("ignores a lock whose process is gone", async () => {
  const file = lockFile();
  writeLock(file, { pid: deadPid(), url: "http://127.0.0.1:9/#key" });
  const lock = await acquireLock(file);
  assert.equal(JSON.parse(readFileSync(file, "utf8")).pid, process.pid);
  lock.release();
});

test("ignores a lock whose process number now belongs to something else", async (t) => {
  const file = lockFile();
  for (const body of ["<h1>Some other app</h1>", "{}", "null"]) {
    writeLock(file, { url: await serve(t, body) });
    (await acquireLock(file)).release();
  }
  const { origin } = new URL(await serve(t, SESSION));
  writeLock(file, { url: `${origin}/#another-key` });
  (await acquireLock(file)).release();
});

test("leaves a busy process alone, but does not send anybody to its page", async (t) => {
  const file = lockFile();
  writeLock(file, { url: await serve(t) });
  await assert.rejects(
    acquireLock(file),
    (error) => error instanceof LockedError && error.url === null && /Process \d+ .* does not answer/.test(error.message),
  );
  assert.equal(JSON.parse(readFileSync(file, "utf8")).token, "other");
});

test("does not wait for a process that should have started long ago or will in the future", async () => {
  const file = lockFile();
  for (const startedAt of ["2020-01-01T00:00:00Z", "2099-01-01T00:00:00Z"]) {
    writeLock(file, { startedAt });
    const started = Date.now();
    (await acquireLock(file)).release();
    assert.ok(Date.now() - started < 1000);
  }
});

test("gives back a lock that somebody made in the meantime", () => {
  const file = lockFile();
  const stale = { pid: 1, token: "stale", url: null, startedAt: new Date().toISOString() };
  writeLock(file, { token: "newer" });
  takeAway(file, stale);
  assert.equal(JSON.parse(readFileSync(file, "utf8")).token, "newer");
  writeLock(file, stale);
  takeAway(file, stale);
  assert.deepEqual(readdirSync(path.dirname(file)), []);
});

test("ignores a lock that makes no sense", async () => {
  const file = lockFile();
  for (const source of ["", "{ half", "null", '{ "pid": -1 }']) {
    writeFileSync(file, source);
    (await acquireLock(file, { patience: 0 })).release();
  }
});

test("replaces a link instead of following it", { skip: process.platform === "win32" && "links need rights there" }, async () => {
  const file = lockFile();
  symlinkSync("/dev/zero", file);
  (await acquireLock(file, { patience: 0 })).release();
  assert.ok(!existsSync(file));
});

test("releases only its own lock", async () => {
  const file = lockFile();
  const lock = await acquireLock(file);
  writeLock(file);
  lock.release();
  assert.ok(existsSync(file));
  assert.throws(() => lock.publish("http://127.0.0.1:9/#key"), LockedError);
});
