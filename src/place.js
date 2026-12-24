import path from "node:path";
import { gitRoot, isTracked } from "./git.js";
import { planName } from "./plan.js";
import { Store } from "./store.js";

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
