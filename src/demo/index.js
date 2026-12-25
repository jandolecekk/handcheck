import { mkdtemp, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { say } from "../terminal.js";
import { BROKEN_STEP, demoPlan, FIXES } from "./plan.js";
import { serveApp } from "./server.js";

/** @import { Results } from "../types.js" */

/** Long enough to read the page that says the results are sent, before the next round comes over it. */
const WORK = 4000;

/**
 * Starts the made-up app and writes a plan for it.
 *
 * The folder stays after `close()`, because the record and the screenshots of the demo end up
 * in it. It is in the system's temporary folder, so the system clears it.
 *
 * @param {{ lang?: "en" | "cs", work?: number }} [options]
 */
export async function startDemo({ lang = "en", work = WORK } = {}) {
  const root = await mkdtemp(path.join(os.tmpdir(), "handcheck-demo-"));
  const app = await serveApp(lang);
  const planPath = path.join(root, "droop.json");
  let repaired = false;

  /** @param {string[]} [broken]  The steps that came back broken; each gets a word from the agent. */
  const writePlan = (broken = []) => {
    const plan = demoPlan(lang, app.address);
    const { repaired: done, nothing } = FIXES[lang];
    const steps = plan.steps.map((step) =>
      broken.includes(step.id) ? { ...step, fix: step.id === BROKEN_STEP ? done : nothing } : step,
    );
    return writeFile(planPath, `${JSON.stringify({ ...plan, steps }, null, 2)}\n`);
  };

  /**
   * Does what the agent would do with the results. True when there is a new round to open.
   * @param {Results} results
   */
  const answer = async ({ broken, done }) => {
    if (!broken.length) {
      if (!repaired) say("One step was really broken and nobody marked it. Run the demo again and look closer, or see the README.");
      else if (done) say("Every step is OK, so the agent is done. That was the whole loop.");
      return false;
    }
    if (broken.some(({ id }) => id === BROKEN_STEP)) {
      app.repair();
      repaired = true;
    }
    await writePlan(broken.map(({ id }) => id));
    say("The made-up agent is working on it. The next round opens in a moment.");
    // Does not hold the process when the person stops it meanwhile.
    await wait(work, undefined, { ref: false });
    return true;
  };

  try {
    await writePlan();
  } catch (error) {
    await app.close();
    throw error;
  }
  return { planPath, root, answer, close: app.close };
}
