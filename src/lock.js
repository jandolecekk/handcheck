import { randomUUID } from "node:crypto";
import { renameSync, rmSync, writeFileSync } from "node:fs";
import http from "node:http";
import { codeOf, readPlain, writeWhole } from "./files.js";

/** @typedef {{ pid: number, token: string, url: string | null, startedAt: string }} LockInfo */

const ADDRESS = /^http:\/\/127\.0\.0\.1:\d+\/#[\w-]+$/;
const MAX_LOCK = 64 * 1024;
const ASK_EVERY = 50;

/** Another handcheck has the plan open. `url` is null while it is still starting. */
export class LockedError extends Error {
  /** @param {string | null} url */
  constructor(url) {
    super(url ? `This plan is already open at ${url}` : "Another handcheck is just opening this plan. Try again in a moment.");
    this.url = url;
  }
}

/**
 * Makes sure only one process works with a plan. Throws LockedError when another one has it.
 * @param {string} file
 * @param {{ patience?: number }} [options]  How long to wait for the address of a process that is starting, in ms.
 */
export async function acquireLock(file, { patience = 3000 } = {}) {
  /** @type {LockInfo} */
  const mine = { pid: process.pid, token: randomUUID(), url: null, startedAt: new Date().toISOString() };
  const deadline = Date.now() + patience;

  while (!create(file, mine)) {
    const other = read(file);
    if (other === "gone") continue;
    if (other && isRunning(other.pid)) {
      if (other.url && (await answers(other.url))) throw new LockedError(other.url);
      if (!other.url && Date.now() < deadline) {
        await pause(ASK_EVERY);
        continue;
      }
      if (!other.url && Date.now() - Date.parse(other.startedAt) < 60_000) throw new LockedError(null);
    } else if (!other && Date.now() < deadline) {
      // Unreadable: most likely its owner has made the file and is about to fill it.
      await pause(ASK_EVERY);
      continue;
    }
    takeAway(file, other);
  }

  const isMine = () => {
    const now = read(file);
    return now !== "gone" && now?.token === mine.token;
  };
  return {
    /** Tells a second handcheck where the page is. @param {string} url */
    publish(url) {
      if (!isMine()) throw new LockedError(null);
      writeWhole(file, JSON.stringify({ ...mine, url }));
    },
    release() {
      if (isMine()) rmSync(file, { force: true });
    },
  };
}

/** @param {string} file @param {LockInfo} info */
function create(file, info) {
  try {
    writeFileSync(file, JSON.stringify(info), { flag: "wx", mode: 0o600 });
    return true;
  } catch (error) {
    if (codeOf(error) === "EEXIST") return false;
    throw error;
  }
}

/** @param {string} file @returns {LockInfo | "gone" | null} null when it makes no sense */
function read(file) {
  try {
    const info = JSON.parse(readPlain(file, MAX_LOCK).toString("utf8"));
    const makesSense =
      Number.isInteger(info?.pid) &&
      info.pid > 0 &&
      typeof info.token === "string" &&
      (info.url === null || ADDRESS.test(info.url)) &&
      !Number.isNaN(Date.parse(info.startedAt));
    return makesSense ? info : null;
  } catch (error) {
    return codeOf(error) === "ENOENT" ? "gone" : null;
  }
}

/** @param {number} pid */
function isRunning(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return codeOf(error) === "EPERM";
  }
}

/**
 * A process number is used again after a restart, so a running process alone proves nothing.
 * Only the server that owns the lock accepts its key.
 * @param {string} url
 * @returns {Promise<boolean>}
 */
function answers(url) {
  const { origin, hash } = new URL(url);
  return new Promise((resolve) => {
    const request = http.get(`${origin}/api/session`, {
      agent: false,
      timeout: 1500,
      headers: { "x-handcheck-key": hash.slice(1) },
    });
    request.on("response", (response) => {
      response.resume();
      resolve(response.statusCode === 200);
    });
    request.on("timeout", () => {
      // It holds the port but is busy or paused. Better to leave it alone.
      resolve(true);
      request.destroy();
    });
    request.on("error", () => resolve(false));
  });
}

/**
 * Removes a lock left by a process that is gone. Two processes may get here together, and the slower one
 * must not remove the new lock of the faster one, so it looks at what it took and puts it back.
 * @param {string} file
 * @param {LockInfo | null} stale
 */
function takeAway(file, stale) {
  const taken = `${file}.${randomUUID()}.stale`;
  try {
    renameSync(file, taken);
  } catch (error) {
    if (codeOf(error) === "ENOENT") return;
    throw error;
  }
  const info = read(taken);
  if (info && info !== "gone" && info.token !== stale?.token) renameSync(taken, file);
  else rmSync(taken, { force: true });
}

/** @param {number} ms */
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
