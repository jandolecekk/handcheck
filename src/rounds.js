/** @import { Answer, Plan, Round, Step, Verdict } from "./types.js" */

/** The parts of a step that decide what the person does and what they judge. */
const JUDGED = /** @type {const} */ (["where", "url", "do", "expect"]);

/** @param {Round} round @param {string} id @returns {Answer | null} */
export const answerOf = (round, id) => (Object.hasOwn(round.answers, id) ? round.answers[id] : null);

/** @param {Round[]} rounds */
export const sentRounds = (rounds) => rounds.filter((round) => round.sentAt !== null);

/**
 * Where each step stands: the last sent round that held it, even if it was left unchecked there.
 * An older OK does not count then, because the step was put back for a reason.
 * @param {Round[]} rounds
 * @returns {Map<string, { round: Round, step: Step, answer: Answer | null }>}
 */
export function lastSeen(rounds) {
  const seen = new Map();
  for (const round of sentRounds(rounds)) {
    for (const step of round.steps) seen.set(step.id, { round, step, answer: answerOf(round, step.id) });
  }
  return seen;
}

/** Would the person now do or judge something else than when they marked the step? @param {Step} a @param {Step} b */
export const asksForMore = (a, b) => JUDGED.some((field) => JSON.stringify(a[field]) !== JSON.stringify(b[field]));

/**
 * The steps that belong to a new round, in the order of the plan.
 * @param {Plan} plan
 * @param {Round[]} rounds
 * @param {{ also?: string[], all?: boolean }} [options]
 * @returns {Step[]}
 */
export function dueSteps(plan, rounds, { also = [], all = false } = {}) {
  const seen = lastSeen(rounds);
  return plan.steps.filter((step) => {
    if (all || also.includes(step.id)) return true;
    const last = seen.get(step.id);
    /** @type {Verdict | null} */
    const verdict = last?.answer?.verdict ?? null;
    if (!last || verdict === null || verdict === "broken") return true;
    if (verdict === "skipped") return false;
    return asksForMore(last.step, step);
  });
}

/**
 * @typedef {object} Opened
 * @property {Round[]} rounds  All rounds, the open one last.
 * @property {Round | null} round  The open round, or null when there is nothing to check.
 * @property {boolean} continued
 * @property {{ id: string, answer: Answer }[]} dropped  Unsent answers to steps that changed or left the plan.
 * @property {string | null} lostComment  The unsent comment of a round that has no steps left.
 * @property {string[]} reopened  Steps that lost their unsent verdict, because they were asked for again.
 */

/**
 * Continues the unsent round or starts a new one. Changes nothing in what it is given.
 * @param {Plan} plan
 * @param {Round[]} rounds
 * @param {{ now: Date, commit: string | null, dirty: boolean, also?: string[], all?: boolean }} options
 * @returns {Opened}
 */
export function openRound(plan, rounds, { now, commit, dirty, also, all }) {
  const last = rounds.at(-1);
  const unsent = last && last.sentAt === null ? last : null;
  const earlier = unsent ? rounds.slice(0, -1) : rounds;

  const ids = new Set(dueSteps(plan, rounds, { also, all }).map((step) => step.id));
  for (const step of unsent?.steps ?? []) ids.add(step.id);
  const steps = plan.steps.filter((step) => ids.has(step.id));

  /** @type {Round["answers"]} */
  const answers = Object.create(null);
  /** @type {Opened["dropped"]} */
  const dropped = [];
  /** @type {string[]} */
  const reopened = [];
  for (const [id, answer] of Object.entries(unsent?.answers ?? {})) {
    const before = unsent?.steps.find((step) => step.id === id);
    const after = steps.find((step) => step.id === id);
    if (!before || !after || !sameText(before, after)) {
      dropped.push({ id, answer });
    } else if (answer.verdict && (all || also?.includes(id))) {
      // Whoever asks for a step again wants a new verdict, not the one from before the fix.
      answers[id] = { ...answer, verdict: null, commit: null, dirty: false };
      reopened.push(id);
    } else {
      answers[id] = answer;
    }
  }

  const continued = unsent !== null;
  const comment = unsent?.comment;
  if (!steps.length) return { rounds: earlier, round: null, continued, dropped, reopened, lostComment: comment ?? null };

  const round = {
    number: unsent?.number ?? (last?.number ?? 0) + 1,
    startedAt: unsent?.startedAt ?? now.toISOString(),
    sentAt: null,
    commit,
    dirty,
    steps,
    answers,
    ...(comment === undefined ? {} : { comment }),
  };
  return { rounds: [...earlier, round], round, continued, dropped, reopened, lostComment: null };
}

/** @param {Step} a @param {Step} b */
function sameText(a, b) {
  const text = (/** @type {Step} */ step) => JSON.stringify(Object.entries(step).sort(([x], [y]) => (x < y ? -1 : 1)));
  return text(a) === text(b);
}
