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
      .map(({ step, answer }) => ({ step, note: answer?.note ?? "", shots: answer?.shots ?? [] }));
  const ok = list("ok");
  const last = sentRounds(rounds).at(-1);
  const okNotes = ok.filter(({ note, shots }) => note || shots.length).map(({ step, ...rest }) => ({ id: step.id, ...rest }));

  return {
    title: plan.title,
    round: last?.number ?? 0,
    done: counts.ok === plan.steps.length,
    counts,
    broken: list("broken").map(({ step, ...rest }) => ({ id: step.id, title: step.title, expect: step.expect, ...rest })),
    skipped: list("skipped").map(({ step, ...rest }) => ({ id: step.id, title: step.title, ...rest })),
    unchecked: list("unchecked").map(({ step, ...rest }) => ({ id: step.id, title: step.title, ...rest })),
    ok: ok.map(({ step }) => step.id),
    ...(okNotes.length ? { okNotes } : {}),
    ...(last?.comment?.trim() ? { comment: last.comment } : {}),
  };
}

/**
 * The same results with whole paths instead of the names of screenshots.
 * @param {Results} results
 * @param {(name: string) => string} place
 * @returns {Results}
 */
export function withShotPaths(results, place) {
  /** @template {{ shots: string[] }} T @param {T[]} list */
  const placed = (list) => list.map((one) => ({ ...one, shots: one.shots.map(place) }));
  const { broken, skipped, unchecked, okNotes } = results;
  return {
    ...results,
    broken: placed(broken),
    skipped: placed(skipped),
    unchecked: placed(unchecked),
    ...(okNotes ? { okNotes: placed(okNotes) } : {}),
  };
}
