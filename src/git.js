import { execFileSync } from "node:child_process";
import { realpathSync } from "node:fs";
import path from "node:path";

/** @import { Version } from "./types.js" */

/** Set inside git hooks, for example. They would point git at another repository than the one the plan is in. */
const REPOSITORY_VARIABLES = ["GIT_DIR", "GIT_WORK_TREE", "GIT_COMMON_DIR", "GIT_INDEX_FILE", "GIT_OBJECT_DIRECTORY", "GIT_PREFIX"];

/** The output of a git command, or null when it fails or git is not there. @param {string} cwd @param {string[]} args */
function git(cwd, ...args) {
  const env = { ...process.env };
  for (const name of REPOSITORY_VARIABLES) delete env[name];
  try {
    // fsmonitor may name any program and git status would run it.
    return execFileSync("git", ["--no-optional-locks", "-c", "core.fsmonitor=false", ...args], {
      cwd,
      env,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
      timeout: 15_000,
      maxBuffer: 1 << 28,
      windowsHide: true,
    }).replace(/\r?\n$/, "");
  } catch {
    return null;
  }
}

/** The root of the repository that holds a folder, or null outside git. @param {string} dir */
export function gitRoot(dir) {
  const root = git(dir, "rev-parse", "--show-toplevel");
  return root ? path.resolve(root) : null;
}

/**
 * Prepares the question what is being checked right now: the short name of the commit (null before the first one)
 * and whether there is anything on top of it. The plan itself does not count, it is not part of the app.
 * When git cannot tell, the answer is dirty: nobody may read "clean" where we do not know.
 * @param {string} root
 * @param {string} planPath
 * @returns {() => Version}
 */
export function versionReader(root, planPath) {
  // The native variant spells out short Windows names, so both paths are written the same way.
  const plan = path.relative(realpathSync.native(root), realpathSync.native(planPath)).split(path.sep).join("/");
  const inside = plan && !plan.startsWith("../") && !path.isAbsolute(plan);
  const paths = ["--", ":(top)", ...(inside ? [`:(top,exclude,literal)${plan}`] : [])];
  return () => {
    const changes = git(root, "status", "--porcelain", "--untracked-files=all", ...paths);
    return {
      commit: git(root, "rev-parse", "--verify", "--short", "HEAD") || null,
      dirty: changes === null ? gitRoot(root) !== null : changes !== "",
    };
  };
}

/**
 * Does git track a folder, anything in it, or something in its place?
 * @param {string} root  The root of the repository.
 * @param {string} dir  Relative to the root, with forward slashes.
 */
export function isTracked(root, dir) {
  // Many disks do not tell apart letter case or two ways to write an accent, so the comparison must not either.
  const fold = (/** @type {string} */ name) => name.normalize("NFC").toLowerCase();
  const wanted = fold(dir);
  const files = git(root, "ls-files", "-z")?.split("\0").filter(Boolean) ?? [];
  return files.map(fold).some((file) => file === wanted || file.startsWith(`${wanted}/`) || wanted.startsWith(`${file}/`));
}
