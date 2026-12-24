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
