import { isTracked } from "./git.js";
import { planName } from "./plan.js";
import { Store } from "./store.js";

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
