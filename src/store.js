import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { codeOf, writeWhole } from "./files.js";

/** @import { State } from "./types.js" */

const SHOT_NAME = /^[a-z0-9-]+\.(?:png|jpg|webp|gif)$/;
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
    mkdirSync(this.shotsDir, { recursive: true });
    const ignore = path.join(this.home, ".gitignore");
    if (!existsSync(ignore)) writeFileSync(ignore, "*\n");
  }

  /** @returns {State} */
  load() {
    let source;
    try {
      source = readFileSync(this.statePath, "utf8");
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
    for (const round of data.rounds) round.answers = Object.assign(Object.create(null), round.answers);
    return data;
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

/**
 * The file is ours, but a crash, a hand edit or a merge can leave anything in it.
 * @param {any} data
 * @returns {data is State}
 */
function isState(data) {
  return data?.version === 1 && Array.isArray(data.rounds) && data.rounds.every(isRound);
}

/** @param {any} round */
function isRound(round) {
  return (
    Number.isInteger(round?.number) &&
    isTime(round.startedAt) &&
    (round.sentAt === null || isTime(round.sentAt)) &&
    (round.commit === null || (typeof round.commit === "string" && COMMIT.test(round.commit))) &&
    typeof round.dirty === "boolean" &&
    Array.isArray(round.steps) &&
    round.steps.every(isStep) &&
    typeof round.answers === "object" &&
    round.answers !== null &&
    Object.values(round.answers).every(isAnswer)
  );
}

/** @param {unknown} value */
const isTime = (value) => typeof value === "string" && !Number.isNaN(Date.parse(value));

/** @param {any} step */
const isStep = (step) =>
  typeof step?.id === "string" &&
  typeof step.title === "string" &&
  typeof step.expect === "string" &&
  Array.isArray(step.do);

/** @param {any} answer */
const isAnswer = (answer) =>
  [null, "ok", "broken", "skipped"].includes(answer?.verdict) &&
  typeof answer.note === "string" &&
  Array.isArray(answer.shots) &&
  answer.shots.every((/** @type {unknown} */ name) => typeof name === "string" && SHOT_NAME.test(name));
