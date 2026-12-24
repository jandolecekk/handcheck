import { readFileSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { gitRoot } from "./git.js";
import { PlanError, planName, readPlan } from "./plan.js";
import { buildRecord } from "./record.js";
import { sentRounds } from "./rounds.js";
import { Store } from "./store.js";

const HELP = `handcheck: click through what your coding agent built and mark each step OK or Broken.

Usage
  handcheck open <plan.json>     Open the page and wait until the results are sent
  handcheck record <plan.json>   Print the record in Markdown

Options
  --help, --version

Exit codes
  0  results were sent, or there is nothing left to check
  1  something failed
  2  wrong usage or an invalid plan
  130  stopped by Ctrl+C; the answers are kept
`;

const OPTIONS = /** @type {const} */ ({
  help: { type: "boolean", short: "h" },
  version: { type: "boolean", short: "v" },
});

/** The command was not used right. */
class UsageError extends Error {}

const say = (/** @type {string} */ text) => void process.stderr.write(`${text}\n`);

/** @param {string[]} argv @returns {Promise<number>} the exit code */
export async function main(argv) {
  try {
    return await run(argv);
  } catch (error) {
    say(`handcheck: ${error instanceof Error ? error.message : error}`);
    if (error instanceof UsageError) say("Run handcheck --help to see how to use it.");
    return error instanceof UsageError || error instanceof PlanError ? 2 : 1;
  }
}

/** @param {string[]} argv */
async function run(argv) {
  const { values, positionals } = parse(argv);
  const [command, ...operands] = positionals;
  if (values.help) return print(HELP);
  if (values.version) return print(`${readVersion()}\n`);

  if (command === "record") return record(onePlan(command, operands));
  throw new UsageError(command ? `There is no command "${command}".` : "Say what to do, for example: handcheck open plan.json");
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

/** Where the state of a plan lives when nobody says otherwise. */
const defaultRoot = () => gitRoot(process.cwd()) ?? process.cwd();

/** @param {string} planPath */
function record(planPath) {
  const plan = readPlan(planPath);
  const { rounds } = new Store(defaultRoot(), planName(planPath)).load();
  if (!sentRounds(rounds).length) {
    throw new Error("There is no record yet, because no results were sent. Run handcheck open with this plan first.");
  }
  return print(buildRecord(plan, rounds));
}

/**
 * Writes to stdout and waits until it is out, because a pipe may take only a part at once.
 * @param {string} text
 * @returns {Promise<number>}
 */
function print(text) {
  return new Promise((resolve, reject) => {
    process.stdout.write(text, (error) => (error ? reject(error) : resolve(0)));
  });
}

function readVersion() {
  return JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")).version;
}
