import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { renameSync, rmSync, writeFileSync } from "node:fs";
import http from "node:http";
import { codeOf, readPlain, writeWhole } from "./files.js";

/** @typedef {{ pid: number, token: string, url: string | null, startedAt: string }} LockInfo */

const ADDRESS = /^http:\/\/127\.0\.0\.1:\d+\/#[\w-]+$/;
const MAX_LOCK = 64 * 1024;
const ASK_EVERY = 50;
/** A process that has not told its address after this long will not do it any more, in ms. */
const MAX_START = 60_000;
const MAX_SESSION = 32 * 1024 * 1024;

/** Another handcheck has the plan. `url` is there only when its page answers. */
export class LockedError extends Error {
  /** @param {string} message @param {string | null} [url] */
  constructor(message, url = null) {
    super(message);
    this.url = url;
  }
}

const STARTING = "Another handcheck is just opening this plan. Try again in a moment.";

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
      if (other.url) {
        const reply = await ask(other.url);
        if (reply === "session") throw new LockedError(`This plan is already open at ${other.url}`, other.url);
        if (reply === "nothing") {
          throw new LockedError(`Process ${other.pid} has this plan open but does not answer. Try again, or end that process.`);
        }
      } else if (isStarting(other)) {
        if (Date.now() >= deadline) throw new LockedError(STARTING);
        await pause(ASK_EVERY);
        continue;
      }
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
      if (!isMine()) throw new LockedError(STARTING);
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

/** A time in the future cannot be true either, and waiting for it could take years. @param {LockInfo} info */
function isStarting({ startedAt }) {
  const age = Date.now() - Date.parse(startedAt);
  return age >= 0 && age < MAX_START;
}

/**
 * A process number is used again after a restart, and so is a port, so neither proves anything.
 * Only a handcheck that accepts the key of the lock and sends a session owns it.
 * "nothing" means it holds the port but is busy or paused. Better to leave that one alone.
 * @param {string} url
 * @returns {Promise<"session" | "nothing" | "stranger">}
 */
async function ask(url) {
  const { origin, hash } = new URL(url);
  const request = http.get(`${origin}/api/session`, {
    agent: false,
    signal: AbortSignal.timeout(1500),
    headers: { "x-handcheck-key": hash.slice(1) },
  });
  try {
    const [response] = /** @type {[http.IncomingMessage]} */ (await once(request, "response"));
    if (response.statusCode !== 200) return "stranger";
    const chunks = [];
    let size = 0;
    for await (const chunk of response) {
      size += chunk.length;
      if (size > MAX_SESSION) return "stranger";
      chunks.push(chunk);
    }
    const session = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    return Number.isInteger(session?.round) && Array.isArray(session.steps) ? "session" : "stranger";
  } catch (error) {
    return error instanceof Error && error.name === "AbortError" ? "nothing" : "stranger";
  } finally {
    request.on("error", () => {});
    request.destroy();
  }
}

/**
 * Removes a lock left by a process that is gone. Two processes may get here together, and the slower one
 * must not remove the new lock of the faster one, so it looks at what it took and puts it back.
 * @param {string} file
 * @param {LockInfo | null} stale
 */
export function takeAway(file, stale) {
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
