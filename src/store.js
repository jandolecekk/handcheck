import { existsSync, lstatSync, mkdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { codeOf, readPlain, refuseFakeFolder, UnusableFileError, writeWhole } from "./files.js";
import { validatePlan } from "./plan.js";

/** @import { State } from "./types.js" */

const SHOT_NAME = /^[a-z0-9-]+\.(?:png|jpg|webp|gif)$/;
const MAX_STATE = 64 * 1024 * 1024;
const COMMIT = /^[0-9a-f]{4,64}$/;

/** state.json cannot be read as a state. */
export class DamagedStateError extends Error {}

/** Everything handcheck keeps about one plan: `.handcheck/<name>/`. */
export class Store {
  /** @param {string} root @param {string} name */
  constructor(root, name) {
    this.home = path.join(root, ".handcheck");
    this.dir = path.join(this.home, name);
    this.shotsDir = path.join(this.dir, "shots");
    this.statePath = path.join(this.dir, "state.json");
    this.recordPath = path.join(this.dir, "record.md");
    this.lockPath = path.join(this.dir, "lock.json");
  }

  /** Makes the folders and keeps them out of git. */
  prepare() {
    this.#refuseLinks();
    mkdirSync(this.shotsDir, { recursive: true });
    // The one in our own folder counts even when somebody has changed the shared one.
    for (const dir of [this.home, this.dir]) ignoreAll(path.join(dir, ".gitignore"));
  }

  #refuseLinks() {
    for (const dir of [this.home, this.dir, this.shotsDir]) refuseFakeFolder(dir);
  }

  /** @returns {State} */
  load() {
    this.#refuseLinks();
    let source;
    try {
      source = readPlain(this.statePath, MAX_STATE).toString("utf8");
    } catch (error) {
      if (codeOf(error) === "ENOENT") return { version: 1, rounds: [] };
      throw error;
    }
    let data;
    try {
      data = JSON.parse(source);
    } catch {
      throw new DamagedStateError(`${this.statePath} is damaged.`);
    }
    if (typeof data?.version === "number" && data.version > 1) {
      throw new Error(`${this.statePath} comes from a newer handcheck. Update handcheck and run the command again.`);
    }
    if (!isState(data)) throw new DamagedStateError(`${this.statePath} is damaged.`);
    for (const round of data.rounds) {
      round.answers = Object.assign(Object.create(null), round.answers);
      for (const { shots } of Object.values(round.answers)) shots.forEach((name) => this.#refuseFakeShot(name));
    }
    return data;
  }

  /** The agent opens these files, so a link would lead it wherever the link goes. @param {string} name */
  #refuseFakeShot(name) {
    const stat = lstatSync(this.shotPath(name), { throwIfNoEntry: false });
    if (stat && !stat.isFile()) {
      throw new UnusableFileError(`${this.shotPath(name)} is a link or not a plain file. Remove it and run the command again.`);
    }
  }

  /** @param {State} state */
  save(state) {
    writeWhole(this.statePath, `${JSON.stringify(state, null, 2)}\n`);
  }

  /**
   * Moves a damaged state out of the way, so a new one can start and nothing is lost.
   * The record goes with it: it is the readable copy of the same rounds and the next round would rewrite it.
   * @returns {string} where the state is now
   */
  setAside() {
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    const target = path.join(this.dir, `state.damaged-${stamp}.json`);
    renameSync(this.statePath, target);
    if (existsSync(this.recordPath)) renameSync(this.recordPath, path.join(this.dir, `record.${stamp}.md`));
    return target;
  }

  /** @param {string} name */
  shotPath(name) {
    return path.join(this.shotsDir, name);
  }

  /** Never replaces a picture that is already there. @param {string} name @param {Uint8Array} bytes */
  addShot(name, bytes) {
    writeFileSync(this.shotPath(name), bytes, { flag: "wx", mode: 0o600 });
  }

  /** @param {string} name */
  removeShot(name) {
    rmSync(this.shotPath(name), { force: true });
  }
}

/** @param {string} file */
function ignoreAll(file) {
  // Look first: on Windows "wx" goes through a link that leads nowhere and makes the file at its other end.
  const stat = lstatSync(file, { throwIfNoEntry: false });
  if (stat && !stat.isFile()) {
    throw new UnusableFileError(`${file} is a link or not a plain file. Remove it and run the command again.`);
  }
  if (!stat) writeFileSync(file, "*\n", { flag: "wx" });
}

/**
 * The file is ours, but a crash, a hand edit or a merge can leave anything in it.
 * @param {any} data
 * @returns {data is State}
 */
function isState(data) {
  return (
    data?.version === 1 &&
    (data.plan === undefined || isInside(data.plan)) &&
    Array.isArray(data.rounds) &&
    data.rounds.every(isRound)
  );
}

/** A relative path that stays under the root. @param {unknown} value */
const isInside = (value) =>
  typeof value === "string" && !path.isAbsolute(value) && !value.split(/[\\/]/).includes("..") && !/\p{Cc}/u.test(value);

/** @param {any} round */
function isRound(round) {
  return (
    Number.isInteger(round?.number) &&
    isTime(round.startedAt) &&
    (round.sentAt === null || isTime(round.sentAt)) &&
    hasVersion(round) &&
    validatePlan({ title: "Any", steps: round.steps }).problems === null &&
    typeof round.answers === "object" &&
    round.answers !== null &&
    Object.keys(round.answers).every((id) => round.steps.some((/** @type {any} */ step) => step.id === id)) &&
    Object.values(round.answers).every(isAnswer) &&
    (round.comment === undefined || typeof round.comment === "string")
  );
}

/** @param {unknown} value */
const isTime = (value) => typeof value === "string" && !Number.isNaN(Date.parse(value));

/** @param {any} value */
const hasVersion = ({ commit, dirty }) =>
  (commit === null || (typeof commit === "string" && COMMIT.test(commit))) && typeof dirty === "boolean";

/** @param {any} answer */
const isAnswer = (answer) =>
  [null, "ok", "broken", "skipped"].includes(answer?.verdict) &&
  typeof answer.note === "string" &&
  hasVersion(answer) &&
  Array.isArray(answer.shots) &&
  answer.shots.every((/** @type {unknown} */ name) => typeof name === "string" && SHOT_NAME.test(name));
