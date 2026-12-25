import path from "node:path";
import { Check } from "./check.js";
import { codeOf, writeWhole } from "./files.js";
import { versionReader } from "./git.js";
import { acquireLock, LockedError } from "./lock.js";
import { findStore, planKey, refuseOtherPlan } from "./place.js";
import { buildRecord, minute } from "./record.js";
import { buildResults, withShotPaths } from "./results.js";
import { openRound } from "./rounds.js";
import { startServer } from "./server.js";
import { DamagedStateError } from "./store.js";
import { say } from "./terminal.js";

/** @import { Store } from "./store.js" */
/** @import { Answer, Language, Plan, Results, Round } from "./types.js" */

/** What the commands print: the results with places on this computer. @typedef {Results & { record: string }} Outcome */

/** @param {Store} store @param {Results} results @returns {Outcome} */
export const withPlaces = (store, results) => ({
  ...withShotPaths(results, (name) => store.shotPath(name)),
  record: store.recordPath,
});

/** The command that shows the last results again. @param {string} planPath */
const showAgain = (planPath) => {
  const file = path.relative(process.cwd(), planPath);
  return `handcheck record ${/^[\w./\\-]+$/.test(file) ? file : JSON.stringify(file)} --json`;
};

/** The person closing the page's round without sending it. SIGHUP is left alone; the answers are on the disk anyway. */
const STOP_SIGNALS = /** @type {const} */ (["SIGINT", "SIGTERM"]);

/**
 * Opens the page for one round and waits for the person.
 * @param {object} options
 * @param {Plan} options.plan
 * @param {string} options.planPath
 * @param {string} options.root  The folder that gets .handcheck.
 * @param {string} options.webDir
 * @param {Language} options.language
 * @param {string[]} options.also
 * @param {boolean} options.all
 * @param {number} [options.port]
 * @param {typeof import("./browser.js").openBrowser | null} options.browse  Opens the browser; null leaves that to the person.
 * @returns {Promise<Outcome | null>}  null when it was stopped before the results were sent
 */
export async function openCheck({ plan, planPath, root, webDir, language, also, all, port, browse }) {
  const store = findStore(planPath, root);
  store.prepare();
  const lock = await acquireLock(store.lockPath).catch((error) => {
    if (error instanceof LockedError && error.url) {
      error.message += `\nWhen the results have been sent there, ${showAgain(planPath)} prints them.`;
    }
    throw error;
  });
  const stopped = listenForStop();
  try {
    const before = loadState(store);
    refuseOtherPlan(before, planPath, root);
    const version = versionReader(root, planPath);
    const opened = openRound(plan, before.rounds, { ...version(), now: new Date(), also, all });
    const { rounds, round, dropped, reopened, lostComment } = opened;
    /** @type {import("./types.js").State} */
    const state = { version: 1, plan: planKey(planPath, root), rounds };
    store.save(state);
    for (const { id, answer } of dropped) {
      answer.shots.forEach((name) => store.removeShot(name));
      say(droppedText(id, answer));
    }
    if (lostComment?.trim()) say(`The unsent round is gone. Its note outside the steps was: ${onOneLine(lostComment)}`);
    if (reopened.length) say(`These steps need a new verdict, their notes and screenshots stay: ${reopened.join(", ")}`);

    if (!round) {
      const results = buildResults(plan, rounds);
      say(nothingLeft(results));
      return finish(store, plan, rounds, results);
    }

    const sent = opened.continued ? null : rounds.at(-2);
    if (sent?.sentAt) say(`Round ${sent.number} was sent on ${minute(sent.sentAt)}. ${showAgain(planPath)} prints its results.`);

    const check = new Check({ plan, state, store, language, version });
    const server = await startOn(port, { check, webDir });
    try {
      lock.publish(server.url);
      const left = round.steps.length;
      say(`Round ${round.number}${opened.continued ? " continues" : ""}: ${left} ${left === 1 ? "step" : "steps"} to check.`);
      say(`Open ${server.url}`);
      say("Waiting for the results. Ctrl+C stops it and keeps the answers.");
      if (browse) browse(server.url, () => say("The browser did not open. Open the address above yourself."));

      await Promise.race([server.sent, stopped]);
      // The results may have been sent at the very moment of the stop, so look only when no request can come any more.
      await server.close();
      if (round.sentAt) return finish(store, plan, rounds, buildResults(plan, rounds));
      if (!check.isSaved()) throw new Error(`Stopped, but the last answers could not be saved in ${store.dir}.`);
      say("Stopped. The answers are kept; run the same command to go on.");
      return null;
    } finally {
      await server.close();
    }
  } finally {
    lock.release();
  }
}

/** @param {Store} store */
function loadState(store) {
  try {
    return store.load();
  } catch (error) {
    if (!(error instanceof DamagedStateError)) throw error;
    say(`${error.message} It was moved to ${store.setAside()} and the rounds start again from 1.`);
    return store.load();
  }
}

/** @param {number | undefined} port @param {{ check: Check, webDir: string }} options */
async function startOn(port, options) {
  try {
    return await startServer({ ...options, port });
  } catch (error) {
    if (codeOf(error) === "EADDRINUSE") throw new Error(`Port ${port} is taken. Pick another --port or leave it out.`);
    if (codeOf(error) === "EACCES" && port) throw new Error(`Port ${port} is not allowed. Pick another --port or leave it out.`);
    throw error;
  }
}

/** @param {string} note */
const onOneLine = (note) => note.trim().replace(/\s*\n\s*/g, " / ");

/** The last chance to read what the person wrote. @param {string} id @param {Answer} answer */
function droppedText(id, { note, shots }) {
  const lines = [`Step ${id} changed or left the plan, so its unsent answer is gone${shots.length ? ", with its screenshots" : ""}.`];
  if (note.trim()) lines.push(`  Its note was: ${onOneLine(note)}`);
  return lines.join("\n");
}

/** @param {Results} results */
function nothingLeft({ done, counts }) {
  if (done) return "Nothing left to check: every step is OK.";
  const skipped = counts.skipped === 1 ? "1 step stays skipped" : `${counts.skipped} steps stay skipped`;
  return `Nothing left to check, but ${skipped}. Use --also <id,id> or --all to bring steps back.`;
}

/** @param {Store} store @param {Plan} plan @param {Round[]} rounds @param {Results} results @returns {Outcome} */
function finish(store, plan, rounds, results) {
  try {
    writeWhole(store.recordPath, buildRecord(plan, rounds));
  } catch (error) {
    // The results are safe in the state, so this is no reason to hold them back.
    say(`The record could not be written (${codeOf(error)}). Run handcheck record to print it.`);
  }
  return withPlaces(store, results);
}

/**
 * Turns the first Ctrl+C into a tidy end, also while the results are being printed.
 * The second one works as usual, in case the tidy end hangs.
 * @returns {Promise<void>}
 */
export const listenForStop = () =>
  new Promise((resolve) => {
    for (const signal of STOP_SIGNALS) process.once(signal, () => resolve());
  });
