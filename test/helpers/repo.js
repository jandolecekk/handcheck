import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { tempDir } from "./temp.js";

/** Runs git with an identity of its own. @param {string} cwd @param {string[]} args */
export const git = (cwd, ...args) =>
  execFileSync("git", ["-c", "user.name=Tester", "-c", "user.email=tester@example.com", "-c", "commit.gpgsign=false", ...args], {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  }).trim();

/** @param {string} root @param {Record<string, string>} files */
export function write(root, files) {
  for (const [name, content] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
    writeFileSync(path.join(root, name), content);
  }
}

/** Commits everything, also what is ignored, and returns the short name of the commit. @param {string} root */
export function commitAll(root) {
  git(root, "add", "-f", "-A");
  git(root, "commit", "-q", "--no-verify", "--allow-empty", "-m", "Change");
  return git(root, "rev-parse", "--short", "HEAD");
}

/** A repository with one commit. @param {Record<string, string>} [files] */
export function newRepo(files = { "app.js": "1" }) {
  const root = tempDir();
  git(root, "init", "-q");
  write(root, files);
  commitAll(root);
  return root;
}
