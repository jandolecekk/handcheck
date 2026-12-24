// What a plan, a file name or a stored state says is not ours, and a terminal obeys control characters.

/** Characters that act instead of showing: control codes, direction marks, invisible tags. Joiners stay, emoji need them. */
const ACTING = /(?![\u200C\u200D])[\p{Cc}\p{Cf}]/gu;

/** @param {string} text */
export const withoutActing = (text) => text.replace(ACTING, "");

/** Tells the person or the agent something on stderr; stdout is only for results. @param {string} text */
export function say(text) {
  process.stderr.write(`${text.split("\n").map(withoutActing).join("\n")}\n`);
}

/**
 * JSON for stdout. The text comes back whole when parsed, but nothing in it can act on a terminal or hide from a reader.
 * @param {unknown} value
 */
export const safeJson = (value) =>
  JSON.stringify(value, null, 2).replace(/(?!\n)[\p{Cc}\p{Cf}]/gu, (character) =>
    character.split("").map((unit) => `\\u${unit.charCodeAt(0).toString(16).padStart(4, "0")}`).join(""),
  );
