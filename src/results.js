import { asksForMore, lastSeen, sentRounds } from "./rounds.js";

/** @import { Answer, Plan, Results, Round, Step, Verdict } from "./types.js" */

/** @typedef {{ step: Step, verdict: Verdict | "unchecked", round: Round | null, answer: Answer | null }} Standing */

/**
 * The latest verdict of every step of the plan. An OK given to a step that has since changed is no OK.
 * @param {Plan} plan
 * @param {Round[]} rounds
 * @returns {Standing[]}
 */
export function standings(plan, rounds) {
  const seen = lastSeen(rounds);
  return plan.steps.map((step) => {
    const last = seen.get(step.id);
    const verdict = last?.answer?.verdict;
    if (!last || !verdict || (verdict === "ok" && asksForMore(last.step, step))) {
      return { step, verdict: "unchecked", round: null, answer: last?.answer ?? null };
    }
    return { step, verdict, round: last.round, answer: last.answer };
  });
}

/** @param {Standing[]} all @returns {Results["counts"]} */
export function countVerdicts(all) {
  const counts = { ok: 0, broken: 0, skipped: 0, unchecked: 0 };
  for (const { verdict } of all) counts[verdict]++;
  return counts;
}

/** What the agent gets back. @param {Plan} plan @param {Round[]} rounds @returns {Results} */
export function buildResults(plan, rounds) {
  const all = standings(plan, rounds);
  const counts = countVerdicts(all);
  /** @param {Standing["verdict"]} verdict */
  const list = (verdict) =>
    all
      .filter((one) => one.verdict === verdict)
      .map(({ step, answer }) => ({ id: step.id, title: step.title, note: answer?.note ?? "", step, answer }));
  const short = (/** @type {ReturnType<typeof list>[number]} */ { id, title, note }) => ({ id, title, note });
  const okNotes = list("ok").flatMap(({ id, note }) => (note ? [{ id, note }] : []));

  return {
    title: plan.title,
    round: sentRounds(rounds).at(-1)?.number ?? 0,
    done: counts.ok === plan.steps.length,
    counts,
    broken: list("broken").map(({ step, answer, ...one }) => ({
      id: one.id,
      title: one.title,
      expect: step.expect,
      note: one.note,
      shots: answer?.shots ?? [],
    })),
    skipped: list("skipped").map(short),
    unchecked: list("unchecked").map(short),
    ok: list("ok").map(({ id }) => id),
    ...(okNotes.length ? { okNotes } : {}),
  };
}
