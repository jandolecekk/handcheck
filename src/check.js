import { randomBytes } from "node:crypto";
import { IMAGE_TYPES, imageKind } from "./images.js";
import { buildResults, standings } from "./results.js";
import { answerOf, sentRounds } from "./rounds.js";

/** @import { Answer, Language, Plan, Results, Session, State, Version } from "./types.js" */
/** @import { Store } from "./store.js" */

const MAX_NOTE = 5000;
const MAX_SHOTS = 10;

/** A request that cannot be done. The page shows the message to the person. */
export class Refusal extends Error {
  /** @param {number} status @param {string} message */
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

/** @param {unknown} note @returns {asserts note is string} */
function refuseBadNote(note) {
  if (typeof note !== "string") throw new Refusal(400, "The note must be text.");
  if (note.length > MAX_NOTE) throw new Refusal(400, `The note is longer than ${MAX_NOTE} characters.`);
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
  #version;
  #failed = false;

  /**
   * @param {{ plan: Plan, state: State, store: Store, language: Language, version: () => Version }} options
   *   The last round of the state is the open one.
   */
  constructor({ plan, state, store, language, version }) {
    const round = state.rounds.at(-1);
    if (!round || round.sentAt !== null) throw new Error("There is no open round.");
    this.#plan = plan;
    this.#state = state;
    this.#round = round;
    this.#store = store;
    this.#language = language;
    this.#version = version;
  }

  /** Everything the page needs to draw itself. @returns {Session} */
  session() {
    const { number, commit, dirty, steps, answers, comment } = this.#round;
    const here = new Set(steps.map((step) => step.id));
    /** @type {Session["previous"]} */
    const previous = Object.create(null);
    for (const round of sentRounds(this.#state.rounds)) {
      if (round === this.#round) continue;
      for (const id of here) {
        const answer = answerOf(round, id);
        if (!answer || (!answer.verdict && !answer.note && !answer.shots.length)) continue;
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
      ...(comment === undefined ? {} : { comment }),
    };
  }

  /** @param {string} id @param {unknown} input @returns {Answer} */
  setAnswer(id, input) {
    const current = this.#current(id);
    const { verdict, note } = /** @type {Record<string, unknown>} */ (input ?? {});
    if (verdict !== null && verdict !== "ok" && verdict !== "broken" && verdict !== "skipped") {
      throw new Refusal(400, 'The verdict must be "ok", "broken", "skipped" or null.');
    }
    refuseBadNote(note);
    // The person judged the version that was there at that moment. Finishing the note later does not move the verdict.
    const { commit, dirty } =
      verdict === current.verdict ? current : verdict ? this.#version() : { commit: null, dirty: false };
    return this.#save(id, { verdict, note, shots: current.shots, commit, dirty });
  }

  /** What the person noticed outside the steps. @param {unknown} input @returns {string} */
  setComment(input) {
    const round = this.#round;
    if (round.sentAt !== null) throw new Refusal(409, "The results were already sent.");
    const { note } = /** @type {Record<string, unknown>} */ (input ?? {});
    refuseBadNote(note);
    const before = round.comment;
    round.comment = note;
    try {
      this.#write();
    } catch (error) {
      if (before === undefined) delete round.comment;
      else round.comment = before;
      throw error;
    }
    return note;
  }

  /** @param {string} id @param {Uint8Array} bytes @returns {{ answer: Answer, name: string }} */
  addShot(id, bytes) {
    const current = this.#current(id);
    const kind = imageKind(bytes);
    if (!kind) throw new Refusal(415, "Only PNG, JPEG, WebP and GIF pictures can be added.");
    if (current.shots.length >= MAX_SHOTS) throw new Refusal(400, `A step can have at most ${MAX_SHOTS} screenshots.`);
    const name = `r${this.#round.number}-${id}-${randomBytes(4).toString("hex")}.${kind}`;
    this.#store.addShot(name, bytes);
    try {
      return { answer: this.#save(id, { ...current, shots: [...current.shots, name] }), name };
    } catch (error) {
      this.#store.removeShot(name);
      throw error;
    }
  }

  /** @param {string} id @param {string} name @returns {Answer} */
  removeShot(id, name) {
    const current = this.#current(id);
    if (!current.shots.includes(name)) throw new Refusal(404, "There is no such screenshot.");
    const answer = this.#save(id, { ...current, shots: current.shots.filter((one) => one !== name) });
    this.#store.removeShot(name);
    return answer;
  }

  /** Finds a screenshot by a name from a request. Only names in the state count. @param {string} name */
  findShot(name) {
    const known = this.#state.rounds.some((round) => Object.values(round.answers).some(({ shots }) => shots.includes(name)));
    if (!known) throw new Refusal(404, "There is no such screenshot.");
    const kind = /** @type {keyof typeof IMAGE_TYPES} */ (name.slice(name.lastIndexOf(".") + 1));
    return { file: this.#store.shotPath(name), type: IMAGE_TYPES[kind] };
  }

  /** Closes the round. Nothing can be changed after that. @returns {Results} */
  send() {
    const round = this.#round;
    if (round.sentAt !== null) throw new Refusal(409, "The results were already sent.");
    if (!Object.values(round.answers).some((answer) => answer.verdict)) {
      throw new Refusal(400, "Mark at least one step before you send the results.");
    }
    round.sentAt = new Date().toISOString();
    try {
      this.#write();
    } catch (error) {
      round.sentAt = null;
      throw error;
    }
    return buildResults(this.#plan, this.#state.rounds);
  }

  /** Is everything the person did on the disk? Somebody may have removed the folder or filled the disk meanwhile. */
  isSaved() {
    try {
      return !this.#failed && JSON.stringify(this.#store.load()) === JSON.stringify(this.#state);
    } catch {
      return false;
    }
  }

  #write() {
    this.#failed = true;
    this.#store.save(this.#state);
    this.#failed = false;
  }

  /** What is saved for a step now. @param {string} id @returns {Omit<Answer, "at">} */
  #current(id) {
    if (this.#round.sentAt !== null) throw new Refusal(409, "The results were already sent.");
    if (!this.#round.steps.some((step) => step.id === id)) throw new Refusal(404, "There is no such step in this round.");
    return answerOf(this.#round, id) ?? { verdict: null, note: "", shots: [], commit: null, dirty: false };
  }

  /** @param {string} id @param {Omit<Answer, "at">} content @returns {Answer} */
  #save(id, content) {
    const answer = { ...content, at: new Date().toISOString() };
    const before = answerOf(this.#round, id);
    this.#round.answers[id] = answer;
    try {
      this.#write();
    } catch (error) {
      if (before) this.#round.answers[id] = before;
      else delete this.#round.answers[id];
      throw error;
    }
    return answer;
  }
}
