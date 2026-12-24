import path from "node:path";
import { codeOf, readPlain, UnusableFileError } from "./files.js";
/** @import { Plan, Step } from "./types.js" */

const MAX_FILE = 4 * 1024 * 1024;
const MAX_STEPS = 100;
const MAX_TEXT = 2000;
const MAX_ACTIONS = 50;
const MAX_REPORTED = 50;
const STEP_ID = /^(?!-)[a-z0-9-]{1,64}(?<!-)$/;

/** @typedef {(value: unknown) => string | null} Rule  Returns what is wrong, or null. */

/** @type {Rule} */
const text = (value) => {
  if (typeof value !== "string") return "must be text";
  if (!value.trim()) return "is empty";
  return value.length > MAX_TEXT ? `is longer than ${MAX_TEXT} characters` : null;
};

/** @type {Rule} */
const webAddress = (value) => {
  const problem = text(value);
  if (problem) return problem;
  const protocol = URL.canParse(String(value)) ? new URL(String(value)).protocol : "";
  return protocol === "http:" || protocol === "https:" ? null : "must be an http or https address";
};

/** @type {Rule} */
const stepId = (value) =>
  typeof value === "string" && STEP_ID.test(value)
    ? null
    : "must be 1 to 64 lowercase letters, digits or dashes, with no dash at either end";

/** @type {Rule} */
const language = (value) => (value === "en" || value === "cs" ? null : 'must be "en" or "cs"');

/** @type {Rule} */
const anything = () => null;

/** @type {Map<string, { rule: Rule, needed?: boolean }>} */
const PLAN_FIELDS = new Map([
  ["title", { rule: text, needed: true }],
  ["summary", { rule: text }],
  ["language", { rule: language }],
  ["steps", { rule: anything, needed: true }],
]);

/** @type {Map<string, { rule: Rule, needed?: boolean }>} */
const STEP_FIELDS = new Map([
  ["id", { rule: stepId, needed: true }],
  ["title", { rule: text, needed: true }],
  ["where", { rule: text }],
  ["url", { rule: webAddress }],
  ["beforeUrl", { rule: webAddress }],
  ["do", { rule: anything, needed: true }],
  ["before", { rule: text }],
  ["expect", { rule: text, needed: true }],
  ["cleanup", { rule: text }],
  ["fix", { rule: text }],
]);

/** @param {unknown} value @returns {value is Record<string, unknown>} */
const isObject = (value) => typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * Checks a plan and finds every problem at once, so the agent can fix them in one go.
 * @param {unknown} data  What JSON.parse returned.
 * @returns {{ plan: Plan, problems: null } | { plan: null, problems: string[] }}
 */
export function validatePlan(data) {
  if (!isObject(data)) return { plan: null, problems: ["plan: must be a JSON object"] };

  /** @type {string[]} */
  const problems = [];
  checkFields(data, PLAN_FIELDS, "", problems);

  const { steps } = data;
  if (Array.isArray(steps)) {
    if (steps.length < 1 || steps.length > MAX_STEPS) problems.push(`steps: must have 1 to ${MAX_STEPS} steps`);
    /** @type {Map<string, number>} */
    const seen = new Map();
    for (const [i, step] of steps.slice(0, MAX_STEPS).entries()) {
      const path = `steps[${i}]`;
      if (!isObject(step)) {
        problems.push(`${path}: must be an object`);
        continue;
      }
      checkFields(step, STEP_FIELDS, `${path}.`, problems);
      if (Object.hasOwn(step, "do")) checkActions(step.do, `${path}.do`, problems);
      if (typeof step.id !== "string") continue;
      const first = seen.get(step.id);
      if (first === undefined) seen.set(step.id, i);
      else problems.push(`${path}.id: already used by steps[${first}]`);
    }
  } else if (Object.hasOwn(data, "steps")) {
    problems.push("steps: must be a list");
  }

  if (problems.length) return { plan: null, problems };
  const plan = /** @type {Plan} */ (/** @type {unknown} */ (data));
  return { plan: { ...plan, steps: plan.steps.map(withActionList) }, problems: null };
}

/**
 * @param {Record<string, unknown>} object
 * @param {Map<string, { rule: Rule, needed?: boolean }>} fields
 * @param {string} prefix
 * @param {string[]} problems
 */
function checkFields(object, fields, prefix, problems) {
  for (const [name, { rule, needed }] of fields) {
    if (!Object.hasOwn(object, name)) {
      if (needed) problems.push(`${prefix}${name}: missing`);
      continue;
    }
    const problem = rule(object[name]);
    if (problem) problems.push(`${prefix}${name}: ${problem}`);
  }
  for (const name of Object.keys(object)) {
    if (!fields.has(name)) problems.push(`${prefix}${name.slice(0, 100)}: unknown field`);
  }
}

/** @param {unknown} value @param {string} path @param {string[]} problems */
function checkActions(value, path, problems) {
  if (!Array.isArray(value)) {
    const problem = typeof value === "string" ? text(value) : "must be text or a list of texts";
    if (problem) problems.push(`${path}: ${problem}`);
    return;
  }
  if (!value.length) problems.push(`${path}: is empty`);
  if (value.length > MAX_ACTIONS) problems.push(`${path}: has more than ${MAX_ACTIONS} items`);
  for (const [i, action] of value.slice(0, MAX_ACTIONS).entries()) {
    const problem = text(action);
    if (problem) problems.push(`${path}[${i}]: ${problem}`);
  }
}

/** One action may be written as plain text; everything after validation sees a list. @param {Step} step */
const withActionList = (step) => ({ ...step, do: typeof step.do === "string" ? [step.do] : step.do });

/** The plan cannot be used; the message lists everything that is wrong with it. */
export class PlanError extends Error {}

/** @param {string} file @returns {Plan} */
export function readPlan(file) {
  let source;
  try {
    source = readPlain(file, MAX_FILE).toString("utf8");
  } catch (error) {
    if (error instanceof UnusableFileError) throw new PlanError(error.message);
    const reason = codeOf(error) === "ENOENT" ? "There is no such file." : `It cannot be read (${codeOf(error)}).`;
    throw new PlanError(`${file}: ${reason}`);
  }
  let data;
  try {
    // Some Windows editors start a file with a byte order mark, which JSON does not allow.
    data = JSON.parse(source.replace(/^\uFEFF/, ""));
  } catch (error) {
    throw new PlanError(`${file} is not valid JSON: ${error instanceof Error ? error.message : error}`);
  }
  const { plan, problems } = validatePlan(data);
  if (plan) return plan;
  const lines = problems.slice(0, MAX_REPORTED).map((line) => `  ${line}`);
  if (problems.length > MAX_REPORTED) lines.push(`  and ${problems.length - MAX_REPORTED} more`);
  throw new PlanError([`${file} has ${problems.length} problem(s):`, ...lines].join("\n"));
}

/** Windows keeps these for devices, with any ending. */
const DEVICE = /^(?:con|prn|aux|nul|com[\d¹²³]|lpt[\d¹²³])(?:\.|$)/i;

/**
 * The name of the plan's folder in .handcheck, made from its file name.
 * A leading dot must go: a plan called ".gitignore.json" would otherwise take the place of our own file.
 * @param {string} file
 */
export function planName(file) {
  // macOS may hand over "č" as two characters, and the same plan must not get two folders.
  const base = path.basename(file).normalize("NFC").replace(/\.json$/i, "");
  const name = base.replace(/[^\p{L}\p{N}._-]+/gu, "-").replace(/^[.-]+|[.-]+$/g, "") || "plan";
  return DEVICE.test(name) ? `plan-${name}` : name;
}
