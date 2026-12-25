// Shapes shared by the modules. There is nothing to run here; docs/design.md explains them.

/** @typedef {"ok" | "broken" | "skipped"} Verdict */
/** @typedef {"en" | "cs"} Language */

/**
 * @typedef {object} Step
 * @property {string} id
 * @property {string} title
 * @property {string} [where]
 * @property {string} [url]
 * @property {string} [beforeUrl]
 * @property {string[]} do
 * @property {string} [before]
 * @property {string} expect
 * @property {string} [cleanup]
 * @property {string} [fix]
 */

/** @typedef {{ title: string, summary?: string, language?: Language, steps: Step[] }} Plan */
/** What was checked. `dirty` is also true when git cannot tell. @typedef {{ commit: string | null, dirty: boolean }} Version */

/**
 * @typedef {object} AnswerContent
 * @property {Verdict | null} verdict
 * @property {string} note
 * @property {string[]} shots
 * @property {string} at
 */

/** The version belongs to the verdict; it is `null` and `false` while there is none. @typedef {AnswerContent & Version} Answer */

/**
 * @typedef {object} Round
 * @property {number} number
 * @property {string} startedAt
 * @property {string | null} sentAt
 * @property {string | null} commit  Where the round was last opened. Each answer has its own.
 * @property {boolean} dirty
 * @property {Step[]} steps
 * @property {Record<string, Answer>} answers  Has no prototype, so a step may be called "constructor".
 * @property {string} [comment]  What the person noticed outside the steps.
 */

/**
 * @typedef {object} State
 * @property {1} version
 * @property {string} [plan]  The plan file it belongs to, relative to the root and with forward slashes.
 * @property {Round[]} rounds
 */

/**
 * @typedef {object} Results
 * @property {string} title
 * @property {number} round
 * @property {boolean} done
 * @property {{ ok: number, broken: number, skipped: number, unchecked: number }} counts
 * @property {{ id: string, title: string, expect: string, note: string, shots: string[] }[]} broken
 * @property {{ id: string, title: string, note: string, shots: string[] }[]} skipped
 * @property {{ id: string, title: string, note: string, shots: string[] }[]} unchecked
 * @property {string[]} ok
 * @property {{ id: string, note: string, shots: string[] }[]} [okNotes]  Only the steps with a note or a screenshot.
 * @property {string} [comment]  What the person noticed outside the steps, in the last sent round.
 */

/**
 * @typedef {object} Session
 * @property {string} title
 * @property {string} [summary]
 * @property {Language} language
 * @property {number} round
 * @property {string | null} commit
 * @property {boolean} dirty
 * @property {Step[]} steps
 * @property {Record<string, Answer>} answers
 * @property {Record<string, { round: number, verdict: Verdict | null, note: string, shots: string[] }>} previous
 * @property {{ id: string, title: string, round: number }[]} passed
 * @property {string} [comment]
 */

export {};
