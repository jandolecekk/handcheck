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

/** Commits files, also ignored ones, and returns the short name of the commit. @param {string} root @param {string} [files] */
export function commit(root, files = ".") {
  git(root, "add", "-f", "-A", "--", files);
  git(root, "commit", "-q", "--no-verify", "--allow-empty", "-m", "Change");
  return git(root, "rev-parse", "--short", "HEAD");
}

/** A repository with one commit. @param {Record<string, string>} [files] */
export function newRepo(files = { "app.js": "1" }) {
  const root = tempDir();
  git(root, "init", "-q");
  write(root, files);
  commit(root);
  return root;
}
