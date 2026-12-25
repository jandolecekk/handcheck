import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { openBrowser } from "./browser.js";
import { codeOf } from "./files.js";
import { checkAddresses } from "./addresses.js";
import { listenForStop, openCheck, withPlaces } from "./open.js";
import { findStore, refuseOtherPlan, rootOf } from "./place.js";
import { PlanError, readPlan } from "./plan.js";
import { buildRecord } from "./record.js";
import { buildResults } from "./results.js";
import { sentRounds } from "./rounds.js";
import { safeJson, say } from "./terminal.js";

/** @import { Outcome } from "./open.js" */
/** @import { Language, Results } from "./types.js" */

const WEB_DIR = fileURLToPath(new URL("../web", import.meta.url));

const HELP = `handcheck: click through what your coding agent built and mark each step OK or Broken.

Usage
  handcheck check <plan.json>    Check the plan and its local addresses, open nothing
  handcheck open <plan.json>     Open the page and wait until the results are sent
  handcheck record <plan.json>   Print the record in Markdown, or the last results with --json
  handcheck demo                 Try it on a small made-up app
  handcheck install-skill        Copy the Claude Code skill to ~/.claude/skills/handcheck

Options of open (demo takes the last three)
  --also <id,id>   Add these steps to the round
  --all            Put every step in the round
  --lang en|cs     The language the page starts in
  --port <n>       Use this port instead of any free one
  --no-browser     Only print the address

Options of record
  --json           Print the results of the last sent round, the way open does

Options of install-skill
  --force          Overwrite a copy you have changed

Other options
  --help, --version

Exit codes
  0  results were sent, or there is nothing left to check
  1  something failed, also when the results could not be printed or an address does not answer
  2  wrong usage or an invalid plan
  130  stopped by Ctrl+C; the answers are kept
`;

const OPTIONS = /** @type {const} */ ({
  also: { type: "string", multiple: true },
  all: { type: "boolean" },
  lang: { type: "string" },
  port: { type: "string" },
  "no-browser": { type: "boolean" },
  force: { type: "boolean" },
  json: { type: "boolean" },
  help: { type: "boolean", short: "h" },
  version: { type: "boolean", short: "v" },
});

/** The options each command takes, next to --help and --version. @type {Map<string, string[]>} */
const COMMANDS = new Map([
  ["check", []],
  ["open", ["also", "all", "lang", "port", "no-browser"]],
  ["record", ["json"]],
  ["demo", ["lang", "port", "no-browser"]],
  ["install-skill", ["force"]],
]);

/** @typedef {ReturnType<typeof parse>["values"]} Values */

/** @typedef {(file: string) => Promise<any>} Load  Imports a module of handcheck only when its command runs. */

/** The command was not used right. */
class UsageError extends Error {}

const STOPPED = 130;

/**
 * @param {string[]} argv
 * @param {{ webDir?: string, load?: Load, browse?: typeof openBrowser }} [parts]  Other parts of handcheck, so tests can put in their own.
 * @returns {Promise<number>} the exit code
 */
export async function main(
  argv,
  { webDir = WEB_DIR, load = (file) => import(new URL(file, import.meta.url).href), browse = openBrowser } = {},
) {
  // Windows looks for a program in the current folder first, so a repository could bring its own git.exe.
  process.env.NoDefaultCurrentDirectoryInExePath = "1";
  // Whoever started us may be gone. Without a listener the first write to a closed pipe would end in a stack trace;
  // print() reports the failure itself and nobody is left to read what goes to stderr.
  for (const stream of [process.stdout, process.stderr]) stream.on("error", () => {});
  try {
    return await run(argv, { webDir, load, browse });
  } catch (error) {
    say(`handcheck: ${error instanceof Error ? error.message : error}`);
    if (error instanceof UsageError) say("Run handcheck --help to see how to use it.");
    return error instanceof UsageError || error instanceof PlanError ? 2 : 1;
  }
}

/** @typedef {{ webDir: string, load: Load, browse: typeof openBrowser }} Parts */

/** @param {string[]} argv @param {Parts} parts */
async function run(argv, parts) {
  const { values, positionals } = parse(argv);
  const [command, ...operands] = positionals;
  if (values.help) return print(HELP);
  if (values.version) return print(`${readVersion()}\n`);

  if (!command) throw new UsageError("Say what to do, for example: handcheck open plan.json");
  const allowed = COMMANDS.get(command);
  if (!allowed) throw new UsageError(`There is no command "${command}".`);
  const foreign = Object.keys(values).find((name) => !allowed.includes(name));
  if (foreign) throw new UsageError(`handcheck ${command} has no option --${foreign}.`);

  if (command === "record") return record(onePlan(command, operands), values.json ?? false);
  if (command === "check") return check(onePlan(command, operands));
  if (command === "open") {
    const planPath = onePlan(command, operands);
    const outcome = await open(planPath, rootOf(planPath), values, parts);
    return outcome ? printResults(outcome) : STOPPED;
  }
  if (operands.length) throw new UsageError(`handcheck ${command} takes no file.`);
  if (command === "demo") return demo(values, parts);
  return installSkill(values.force ?? false, parts.load);
}

/** @param {string[]} args */
function parse(args) {
  try {
    return parseArgs({ args, options: OPTIONS, allowPositionals: true });
  } catch (error) {
    // Node adds advice about "--" after the first sentence, which would only confuse here.
    throw new UsageError(error instanceof Error ? `${error.message.split(". ")[0].replace(/\.$/, "")}.` : String(error));
  }
}

/** @param {string} command @param {string[]} operands */
function onePlan(command, operands) {
  if (operands.length !== 1) throw new UsageError(`Give one plan file: handcheck ${command} plan.json`);
  return path.resolve(operands[0]);
}

/** Everything the agent can find out before the person sees the page. @param {string} planPath */
async function check(planPath) {
  const { steps } = readPlan(planPath);
  const { failed, answered, elsewhere } = await checkAddresses(steps);
  if (failed.length) {
    throw new Error(["The plan is valid, but these addresses do not work:", ...failed.map((line) => `  ${line}`)].join("\n"));
  }
  const lines = [`The plan is valid: ${steps.length} ${steps.length === 1 ? "step" : "steps"}.`];
  if (answered) lines.push(`Local addresses that answer: ${answered}.`);
  if (elsewhere.length) lines.push("Not on this computer, so not tried:", ...elsewhere.map((url) => `  ${url}`));
  return print(`${lines.join("\n")}\n`);
}

/** @param {string} planPath @param {string} root @param {Values} values @param {Parts} parts @returns {Promise<Outcome | null>} */
async function open(planPath, root, values, { webDir, browse }) {
  const lang = language(values.lang);
  const port = portNumber(values.port);
  const plan = readPlan(planPath);
  const also = (values.also ?? []).flatMap((list) => list.split(",")).map((id) => id.trim()).filter(Boolean);
  const unknown = also.filter((id) => !plan.steps.some((step) => step.id === id));
  if (unknown.length) throw new UsageError(`--also: the plan has no step called ${unknown.join(", ")}.`);

  return openCheck({
    plan,
    planPath,
    root,
    webDir,
    language: lang ?? plan.language ?? "en",
    also,
    all: values.all ?? false,
    port,
    browse: values["no-browser"] ? null : browse,
  });
}

/** @param {Outcome} outcome */
const printResults = (outcome) => print(`${safeJson(outcome)}\n`);

/**
 * Plays the agent too: as long as something is broken, a new round comes, the way the page promises.
 * @param {Values} values @param {Parts} parts
 */
async function demo(values, parts) {
  const lang = language(values.lang);
  portNumber(values.port);
  const { startDemo } = await parts.load("./demo/index.js");
  /** @type {{ planPath: string, root: string, answer(results: Results): Promise<boolean>, close(): Promise<void> | void }} */
  const app = await startDemo({ lang });
  try {
    // Between two rounds nothing else listens for Ctrl+C.
    const stopped = listenForStop().then(() => null);
    for (;;) {
      const outcome = await open(app.planPath, app.root, values, parts);
      if (!outcome) return STOPPED;
      say("This is what the agent gets:");
      await printResults(outcome);
      const again = await Promise.race([app.answer(outcome), stopped]);
      if (again === null) return STOPPED;
      if (!again) return 0;
    }
  } finally {
    await app.close();
  }
}

/** @param {boolean} force @param {Load} load */
async function installSkill(force, load) {
  const part = await load("./install-skill.js");
  /** @type {{ path: string, status: "installed" | "updated" | "unchanged" | "refused" }} */
  const { path: place, status } = await part.installSkill({ force });
  if (status === "refused") {
    throw new Error(`The skill in ${place} has changes that are not ours, so it stays as it is. Use --force to overwrite it.`);
  }
  return print(status === "unchanged" ? `The skill in ${place} is up to date.\n` : `The skill is ${status} in ${place}.\n`);
}

/** @param {string | undefined} value @returns {Language | undefined} */
function language(value) {
  if (value === undefined || value === "en" || value === "cs") return value;
  throw new UsageError("--lang must be en or cs.");
}

/** @param {string | undefined} value */
function portNumber(value) {
  if (value === undefined) return undefined;
  const port = /^\d+$/.test(value) ? Number(value) : 0;
  if (port < 1 || port > 65535) throw new UsageError("--port must be a number from 1 to 65535.");
  return port;
}

/** Only reads. @param {string} planPath @param {boolean} json */
function record(planPath, json) {
  const plan = readPlan(planPath);
  const root = rootOf(planPath);
  const store = findStore(planPath, root);
  const state = store.load();
  refuseOtherPlan(state, planPath, root);
  const { rounds } = state;
  if (!sentRounds(rounds).length) {
    throw new Error("There is no record yet, because no results were sent. Run handcheck open with this plan first.");
  }
  return json ? printResults(withPlaces(store, buildResults(plan, rounds))) : print(buildRecord(plan, rounds));
}

/**
 * Writes to stdout and waits until it is out, because a pipe may take only a part at once.
 * @param {string} text
 * @returns {Promise<number>}
 */
function print(text) {
  return new Promise((resolve, reject) => {
    process.stdout.write(text, (error) => {
      if (error) reject(new Error(`The output could not be written (${codeOf(error)}). handcheck record <plan.json> --json prints the results again.`));
      else resolve(0);
    });
  });
}

function readVersion() {
  return JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")).version;
}
