import { lstat, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SOURCE = fileURLToPath(new URL("../skills/handcheck/", import.meta.url));

/** @param {string} file */
const lstatOrNull = (file) =>
  lstat(file).catch((error) => {
    if (error.code === "ENOENT") return null;
    throw error;
  });

/**
 * Copies the Claude Code skill into the home folder. Files it does not know are left alone.
 *
 * "refused" means nothing was written: a different copy is there and `force` is not set, or
 * the place is a link or a file. A link is refused even with `force`, because writing through
 * it would change a folder that belongs to something else.
 *
 * @param {{ force?: boolean, home?: string }} [options]
 * @returns {Promise<{ path: string, status: "installed" | "updated" | "unchanged" | "refused" }>}
 */
export async function installSkill({ force = false, home = os.homedir() } = {}) {
  const target = path.join(home, ".claude", "skills", "handcheck");
  const there = await lstatOrNull(target);
  if (there && !there.isDirectory()) return { path: target, status: "refused" };

  /** @type {{ to: string, content: Buffer }[]} */
  const changed = [];
  let existing = 0;
  for (const name of await readdir(SOURCE)) {
    const content = await readFile(path.join(SOURCE, name));
    const to = path.join(target, name);
    const stat = await lstatOrNull(to);
    if (stat) existing++;
    if (!stat?.isFile() || !content.equals(await readFile(to))) changed.push({ to, content });
  }

  if (changed.length === 0) return { path: target, status: "unchanged" };
  if (existing > 0 && !force) return { path: target, status: "refused" };

  await mkdir(target, { recursive: true });
  for (const { to, content } of changed) {
    // Removed first, so a linked file is replaced and not written through.
    await rm(to, { force: true });
    await writeFile(to, content, { flag: "wx" });
  }
  return { path: target, status: existing > 0 ? "updated" : "installed" };
}
