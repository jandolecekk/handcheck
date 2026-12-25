// What the person answered, and getting it safely to the server. No DOM here, so tests can run it.

/** @typedef {"ok" | "broken" | "skipped"} Verdict */
/** @typedef {{ verdict: Verdict | null, note: string }} Draft */
/** @typedef {Draft & { shots: string[], at?: string }} Answer */
/** @typedef {{ id: string, title: string, where?: string, url?: string, beforeUrl?: string, do: string[], before?: string, expect: string, cleanup?: string, fix?: string }} Step */
/** @typedef {{ round: number, verdict: Verdict | null, note: string, shots: string[] }} Previous */
/** @typedef {{ title: string, summary?: string, language: string, round: number, commit?: string | null, dirty?: boolean, steps: Step[], answers: Record<string, Answer>, previous: Record<string, Previous>, passed: { id: string, title: string, round: number }[], comment?: string }} Session */
/** @typedef {{ done: boolean, counts: { ok: number, broken: number, skipped: number, unchecked: number } }} Results */

export const NOTE_LIMIT = 5000;
/** Stands for the note outside the steps among the drafts. No step can have it, because an id has no star. */
export const COMMENT = "*";

/**
 * Looks a step up by its id. An id may be any word, `constructor` too, so plain `record[id]` could find something that is not there.
 * @template T
 * @param {Record<string, T>} record
 * @param {string} id
 * @returns {T | undefined}
 */
export const lookUp = (record, id) => (Object.hasOwn(record, id) ? record[id] : undefined);

/**
 * The next step without a verdict after the given one, going round to the start. -1 when all have one.
 * @param {(Verdict | null)[]} verdicts
 * @param {number} from
 */
export function nextUnchecked(verdicts, from) {
  for (let i = 1; i <= verdicts.length; i++) {
    const at = (from + i) % verdicts.length;
    if (!verdicts[at]) return at;
  }
  return -1;
}

/** @param {(Verdict | null)[]} verdicts */
export function count(verdicts) {
  const counts = { ok: 0, broken: 0, skipped: 0, unchecked: 0 };
  for (const verdict of verdicts) counts[verdict ?? "unchecked"]++;
  return counts;
}

/**
 * The verdict a key stands for. The digit row is read by position too, because a Czech or French
 * keyboard types other characters there.
 * @param {{ key: string, code: string, shiftKey: boolean }} event
 * @returns {Verdict | null}
 */
export function verdictOf({ key, code, shiftKey }) {
  if (key === "1" || (code === "Digit1" && !shiftKey)) return "ok";
  if (key === "2" || (code === "Digit2" && !shiftKey)) return "broken";
  if (key === "3" || (code === "Digit3" && !shiftKey)) return "skipped";
  return null;
}

/** An answer the server gave, as opposed to no answer at all: asking again would not help. */
export class Refused extends Error {
  /** @param {number} status @param {string} message */
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

/**
 * Waits for every save and upload, also those that start meanwhile. Says what is in the way of sending, or null.
 * @param {Pick<Saver, "flush" | "unsaved">} saver
 * @param {{ settled: () => Promise<boolean>, unsaved: number }} shots
 * @returns {Promise<"sendUnsaved" | "sendShots" | null>}
 */
export async function settle(saver, shots) {
  do {
    const [saved, uploaded] = await Promise.all([saver.flush(), shots.settled()]);
    if (!saved) return "sendUnsaved";
    if (!uploaded) return "sendShots";
  } while (saver.unsaved().length || shots.unsaved);
  return null;
}

/** @typedef {"saved" | "saving" | "failed"} SaveState */
/** @typedef {{ draft: Draft, version: number, saved: number, tries: number, timer: ReturnType<typeof setTimeout> | undefined, running: Promise<void> | null }} Entry */

/**
 * Saves drafts one request at a time per step, so an older text can never land after a newer one.
 * A draft is let go only once the server confirmed that very version; until then it is tried again.
 */
export class Saver {
  /** @type {Map<string, Entry>} */
  #entries = new Map();
  #save;
  #onChange;
  #delay;
  #waits;

  /**
   * @param {(id: string, draft: Draft) => Promise<unknown>} save
   * @param {(id: string) => void} onChange
   * @param {{ delay?: number, waits?: number[] }} [options]
   */
  constructor(save, onChange, { delay = 500, waits = [1000, 2000, 3000] } = {}) {
    this.#save = save;
    this.#onChange = onChange;
    this.#delay = delay;
    this.#waits = waits;
  }

  /** @param {string} id @param {Draft} draft @param {{ now?: boolean }} [options] */
  set(id, draft, { now = false } = {}) {
    const entry = this.#entries.get(id) ?? { draft, version: 0, saved: 0, tries: 0, timer: undefined, running: null };
    this.#entries.set(id, entry);
    entry.draft = { ...draft };
    entry.version++;
    if (now) void this.#run(id, entry);
    // With a retry already planned, typing does not push it further away.
    else if (!entry.tries || !entry.timer) this.#plan(id, entry, this.#delay);
    this.#onChange(id);
  }

  /** @param {string} id @returns {SaveState} */
  state(id) {
    const entry = this.#entries.get(id);
    if (!entry || entry.saved === entry.version) return "saved";
    return entry.tries ? "failed" : "saving";
  }

  /** @returns {[string, Draft][]} */
  unsaved() {
    return [...this.#entries].filter(([, e]) => e.saved !== e.version).map(([id, e]) => [id, e.draft]);
  }

  /** True when a save has failed and has not gone through since. */
  get failing() {
    return [...this.#entries.values()].some((e) => e.saved !== e.version && e.tries > 0);
  }

  /** Tries everything right now. True when nothing is left unsaved. */
  async flush() {
    await Promise.all([...this.#entries].map(async ([id, entry]) => {
      await entry.running;
      if (entry.saved !== entry.version) await this.#run(id, entry);
    }));
    return this.unsaved().length === 0;
  }

  /** @param {string} id @param {Entry} entry @param {number} wait */
  #plan(id, entry, wait) {
    clearTimeout(entry.timer);
    entry.timer = setTimeout(() => void this.#run(id, entry), wait);
  }

  /** @param {string} id @param {Entry} entry @returns {Promise<void>} */
  #run(id, entry) {
    clearTimeout(entry.timer);
    entry.timer = undefined;
    entry.running ??= this.#attempt(id, entry).finally(() => {
      entry.running = null;
      this.#onChange(id);
    });
    return entry.running;
  }

  /** @param {string} id @param {Entry} entry */
  async #attempt(id, entry) {
    while (entry.saved !== entry.version) {
      const version = entry.version;
      try {
        await this.#save(id, entry.draft);
        entry.saved = version;
        entry.tries = 0;
      } catch (error) {
        entry.tries++;
        if (!(error instanceof Refused)) {
          this.#plan(id, entry, this.#waits[Math.min(entry.tries, this.#waits.length) - 1]);
        }
        return;
      }
    }
  }
}
