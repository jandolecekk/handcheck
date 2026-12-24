// Keeps private things out of this public repo: home folders, e-mail addresses, keys,
// and any word listed in .guard-words (a local file that is never committed).
//   node scripts/guard.js files     every tracked file
//   node scripts/guard.js staged    what is about to be committed
//   node scripts/guard.js history   authors, messages and added lines of every commit
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

/** @type {[string, RegExp][]} */
const RULES = [
  ["home folder", /(?:\/Users\/|\/home\/|[A-Z]:\\Users\\)(?!you\b|runner\b|name\b)[\w.-]+/],
  ["e-mail address", /[\w.+-]+@(?!users\.noreply\.github\.com|example\.(?:com|org)|noreply\.|anthropic\.com)[\w-]+(?:\.[\w-]+)*\.[a-z]{2,}\b/i],
  ["private key", /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ["access key", /\b(?:gh[pousr]_\w{20,}|github_pat_\w{20,}|sk-[\w-]{20,}|xox[abprs]-[\w-]{10,}|AKIA[0-9A-Z]{16}|eyJ[\w-]{10,}\.eyJ[\w-]{10,})/],
];

const NOREPLY = /@users\.noreply\.github\.com$|^noreply@(?:github|anthropic)\.com$/;

/**
 * @param {string} text
 * @param {string[]} [words]
 * @returns {{ line: number, what: string }[]}
 */
export function findPrivate(text, words = []) {
  const found = [];
  for (const [i, line] of text.split("\n").entries()) {
    for (const [what, pattern] of RULES) if (pattern.test(line)) found.push({ line: i + 1, what });
    const lower = line.toLowerCase();
    // The word itself is not printed: CI logs are public.
    if (words.some((word) => lower.includes(word))) found.push({ line: i + 1, what: "word from .guard-words" });
  }
  return found;
}

/** @param {string[]} args */
const git = (...args) => execFileSync("git", args, { encoding: "utf8", maxBuffer: 1 << 28 });

/** @param {string} mode */
function main(mode) {
  const words = existsSync(".guard-words")
    ? readFileSync(".guard-words", "utf8").split("\n").map((w) => w.trim().toLowerCase()).filter(Boolean)
    : [];
  /** @type {string[]} */
  const problems = [];
  /** @param {string} place @param {string} text */
  const scan = (place, text) => {
    for (const hit of findPrivate(text, words)) problems.push(`${place}:${hit.line}  ${hit.what}`);
  };

  if (mode === "files" || mode === "staged") {
    const list = mode === "files" ? git("ls-files", "-z") : git("diff", "--cached", "--name-only", "--diff-filter=d", "-z");
    for (const file of list.split("\0").filter(Boolean)) {
      scan(`name of ${file}`, file);
      const text = git("show", `:${file}`);
      if (!text.includes("\0")) scan(file, text);
    }
    if (mode === "staged") {
      const email = git("var", "GIT_AUTHOR_IDENT").match(/<(.*)>/)?.[1] ?? "";
      if (!NOREPLY.test(email)) problems.push("commit author: use your GitHub noreply address (git config user.email)");
    }
  } else if (mode === "history") {
    for (const row of git("log", "--format=%h %ae %ce").trim().split("\n")) {
      const [hash, ...emails] = row.split(" ");
      if (!emails.every((email) => NOREPLY.test(email))) problems.push(`${hash}  author is not a noreply address`);
    }
    scan("history", git("log", "-p", "--format=%B", "--no-ext-diff"));
  } else {
    problems.push("usage: guard.js files | staged | history");
  }

  if (problems.length) {
    console.error(`guard: ${problems.length} problem(s)\n${problems.join("\n")}`);
    process.exit(1);
  }
  console.log(`guard: ${mode} clean`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main(process.argv[2] ?? "");
