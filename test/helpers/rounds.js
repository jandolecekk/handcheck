/** @import { Answer, Round, Step, Verdict } from "../../src/types.js" */
import { step } from "./plans.js";

/** @param {Verdict | null} verdict @param {Partial<Answer>} [more] @returns {Answer} */
export const answer = (verdict, more = {}) => ({ verdict, note: "", shots: [], at: "2026-01-02T10:05:00.000Z", ...more });

/**
 * A sent round, unless `more` says otherwise. An answer may be written as the verdict alone.
 * @param {number} number
 * @param {(string | Step)[]} steps
 * @param {Record<string, Verdict | Answer>} answers
 * @param {Partial<Round>} [more]
 * @returns {Round}
 */
export function round(number, steps, answers, more = {}) {
  const own = Object.create(null);
  for (const [id, value] of Object.entries(answers)) own[id] = typeof value === "string" ? answer(value) : value;
  return {
    number,
    startedAt: `2026-01-0${number}T10:00:00.000Z`,
    sentAt: `2026-01-0${number}T10:30:00.000Z`,
    commit: `abc000${number}`,
    dirty: false,
    steps: steps.map((item) => (typeof item === "string" ? step(item) : item)),
    answers: own,
    ...more,
  };
}
