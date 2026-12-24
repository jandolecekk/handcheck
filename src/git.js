import { execFileSync } from "node:child_process";
import { realpathSync } from "node:fs";
import path from "node:path";

/** The output of a git command, or null when it fails or git is not there. @param {string} cwd @param {string[]} args */
function git(cwd, ...args) {
  try {
    return execFileSync("git", ["--no-optional-locks", ...args], {
      cwd,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
      timeout: 15_000,
      maxBuffer: 1 << 26,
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
 * What is being checked: the short name of the commit (null before the first one)
 * and whether there is anything on top of it. The plan itself does not count, it is not part of the app.
 * @param {string} root
 * @param {string} planPath
 * @returns {{ commit: string | null, dirty: boolean }}
 */
export function gitState(root, planPath) {
  // The native variant spells out short Windows names, so both paths are written the same way.
  const plan = path.relative(realpathSync.native(root), realpathSync.native(planPath)).split(path.sep).join("/");
  const inside = plan && !plan.startsWith("../") && !path.isAbsolute(plan);
  const changes = git(
    root,
    "status",
    "--porcelain",
    "--untracked-files=all",
    "--",
    ":(top)",
    ...(inside ? [`:(top,exclude,literal)${plan}`] : []),
  );
  return { commit: git(root, "rev-parse", "--verify", "--short", "HEAD") || null, dirty: Boolean(changes) };
}
