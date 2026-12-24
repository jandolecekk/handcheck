import { standings } from "./results.js";
import { answerOf, sentRounds } from "./rounds.js";

/** @import { Answer, Language, Plan, Session, State } from "./types.js" */
/** @import { Store } from "./store.js" */

const MAX_NOTE = 5000;

/** A request that cannot be done. The page shows the message to the person. */
export class Refusal extends Error {
  /** @param {number} status @param {string} message */
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

/**
 * The open round while the page is up. Every change is on the disk before it is confirmed.
 * All of it is synchronous on purpose: two requests for one step cannot mix, so neither loses its part.
 */
export class Check {
  #plan;
  #state;
  #round;
  #store;
  #language;

  /**
   * @param {{ plan: Plan, state: State, store: Store, language: Language }} options
   *   The last round of the state is the open one.
   */
  constructor({ plan, state, store, language }) {
    const round = state.rounds.at(-1);
    if (!round || round.sentAt !== null) throw new Error("There is no open round.");
    this.#plan = plan;
    this.#state = state;
    this.#round = round;
    this.#store = store;
    this.#language = language;
  }

  /** Everything the page needs to draw itself. @returns {Session} */
  session() {
    const { number, commit, dirty, steps, answers } = this.#round;
    const here = new Set(steps.map((step) => step.id));
    /** @type {Session["previous"]} */
    const previous = Object.create(null);
    for (const round of sentRounds(this.#state.rounds)) {
      if (round === this.#round) continue;
      for (const id of here) {
        const answer = answerOf(round, id);
        if (!answer?.verdict) continue;
        previous[id] = { round: round.number, verdict: answer.verdict, note: answer.note, shots: answer.shots };
      }
    }
    const { title, summary } = this.#plan;
    return {
      title,
      ...(summary === undefined ? {} : { summary }),
      language: this.#language,
      round: number,
      commit,
      dirty,
      steps,
      answers,
      previous,
      passed: standings(this.#plan, this.#state.rounds).flatMap(({ step, verdict, round }) =>
        verdict === "ok" && round && !here.has(step.id) ? [{ id: step.id, title: step.title, round: round.number }] : [],
      ),
    };
  }

  /** @param {string} id @param {unknown} input @returns {Answer} */
  setAnswer(id, input) {
    const { shots } = this.#current(id);
    const { verdict, note } = /** @type {Record<string, unknown>} */ (input ?? {});
    if (verdict !== null && verdict !== "ok" && verdict !== "broken" && verdict !== "skipped") {
      throw new Refusal(400, 'The verdict must be "ok", "broken", "skipped" or null.');
    }
    if (typeof note !== "string") throw new Refusal(400, "The note must be text.");
    if (note.length > MAX_NOTE) throw new Refusal(400, `The note is longer than ${MAX_NOTE} characters.`);
    return this.#save(id, { verdict, note, shots });
  }

  /** What is saved for a step now. @param {string} id @returns {Omit<Answer, "at">} */
  #current(id) {
    if (this.#round.sentAt !== null) throw new Refusal(409, "The results were already sent.");
    if (!this.#round.steps.some((step) => step.id === id)) throw new Refusal(404, "There is no such step in this round.");
    return answerOf(this.#round, id) ?? { verdict: null, note: "", shots: [] };
  }

  /** @param {string} id @param {Omit<Answer, "at">} content @returns {Answer} */
  #save(id, { verdict, note, shots }) {
    const answer = { verdict, note, shots, at: new Date().toISOString() };
    const before = answerOf(this.#round, id);
    this.#round.answers[id] = answer;
    try {
      this.#store.save(this.#state);
    } catch (error) {
      if (before) this.#round.answers[id] = before;
      else delete this.#round.answers[id];
      throw error;
    }
    return answer;
  }
}
