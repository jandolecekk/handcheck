import { realpathSync, statSync } from "node:fs";
import path from "node:path";
import { gitRoot, isTracked } from "./git.js";
import { PlanError, planName } from "./plan.js";
import { Store } from "./store.js";

/** @import { State } from "./types.js" */

/**
 * The folder that gets .handcheck. It follows from the plan alone, so it does not matter where the command runs:
 * the root of the plan's repository, otherwise the folder around .handcheck or simply the folder of the plan.
 * @param {string} planPath
 */
export function rootOf(planPath) {
  const dir = path.dirname(planPath);
  const repository = gitRoot(dir);
  if (repository) return repository;
  for (let at = dir; at !== path.dirname(at); at = path.dirname(at)) {
    if (path.basename(at) === ".handcheck") return path.dirname(at);
  }
  return dir;
}

/**
 * Finds the folder with the state of a plan and makes sure it is the person's own.
 * @param {string} planPath
 * @param {string} root
 */
export function findStore(planPath, root) {
  const name = planName(planPath);
  const folder = `.handcheck/${name}`;
  if (isTracked(root, folder)) {
    throw new Error(
      `Git tracks files in ${folder}, so the verdicts in it may be somebody else's. ` +
        "Remove that folder from the repository, or give the plan another file name.",
    );
  }
  return new Store(root, name);
}

/**
 * The plan file relative to the root, the way state.json names it.
 * @param {string} planPath
 * @param {string} root
 */
export function planKey(planPath, root) {
  const real = path.join(realpathSync.native(path.dirname(planPath)), path.basename(planPath));
  return path.relative(realpathSync.native(root), real).split(path.sep).join("/").normalize("NFC");
}

/**
 * Two plans can end up with the same folder, and an OK for one must not count for the other.
 * When the other file is gone, it was most likely renamed or moved, so its rounds go on here.
 * @param {State} state
 * @param {string} planPath
 * @param {string} root
 */
export function refuseOtherPlan(state, planPath, root) {
  if (!state.plan || state.plan === planKey(planPath, root)) return;
  const other = statSync(path.join(root, state.plan), { throwIfNoEntry: false, bigint: true });
  const mine = statSync(planPath, { bigint: true });
  // The same file under another name: letter case or accents written another way.
  if (!other || (other.ino === mine.ino && other.dev === mine.dev)) return;
  const { name, ext } = path.parse(planPath);
  throw new PlanError(
    `The rounds in .handcheck/${planName(planPath)} belong to another plan, ${state.plan}. ` +
      `Give this plan a file name of its own, for example ${name}-2${ext}.`,
  );
}
