import { answerOf, sentRounds } from "./rounds.js";
import { countVerdicts, standings } from "./results.js";

/** @import { Plan, Round, Step, Version } from "./types.js" */

const LABELS = { ok: "OK", broken: "Broken", skipped: "Skipped", unchecked: "Not checked" };

/**
 * The record of all sent rounds in Markdown, ready for a pull request.
 * It names no folders and no addresses, because it is meant to be shared.
 * @param {Plan} plan
 * @param {Round[]} rounds
 */
export function buildRecord(plan, rounds) {
  const sent = sentRounds(rounds);
  const all = standings(plan, sent);
  const counts = countVerdicts(all);
  const rest = /** @type {const} */ (["broken", "skipped", "unchecked"])
    .filter((verdict) => counts[verdict])
    .map((verdict) => `${counts[verdict]} ${LABELS[verdict].toLowerCase()}`);

  const lines = [`# Hand check: ${inline(plan.title)}`, ""];
  if (plan.summary) lines.push(inline(plan.summary), "");
  lines.push(
    `**${counts.ok} of ${all.length} OK** after round ${sent.at(-1)?.number ?? 0}${rest.length ? ` (${rest.join(", ")})` : ""}`,
    "",
    "| Step | Result | Round | Commit |",
    "|---|---|---|---|",
    ...all.map(
      ({ step, verdict, round, answer }) =>
        `| ${inline(step.title)} | ${LABELS[verdict]} | ${round?.number ?? ""} | ${round && answer ? versionText(answer) : ""} |`,
    ),
  );
  for (const round of sent) {
    lines.push("", `## Round ${round.number}`, "", minute(round.sentAt ?? round.startedAt), "");
    for (const step of round.steps) lines.push(...describe(round, step));
  }
  return `${lines.join("\n")}\n`;
}

/** @param {Round} round @param {Step} step */
function describe(round, step) {
  const answer = answerOf(round, step.id);
  const verdict = answer?.verdict ? `**${LABELS[answer.verdict]}** on ${versionText(answer)}` : `**${LABELS.unchecked}**`;
  const lines = [`- ${verdict}: ${inline(step.title)}`];
  if (step.where) lines.push(`  - Where: ${inline(step.where)}`);
  lines.push(`  - Expected: ${inline(step.expect)}`);
  if (step.fix) lines.push(`  - Fixed before this round: ${inline(step.fix)}`);
  if (answer?.note.trim()) lines.push(`  - Note: ${inline(answer.note)}`);
  if (answer?.shots.length) lines.push(`  - Screenshots: ${answer.shots.map((name) => `\`${name}\``).join(", ")}`);
  return lines;
}

/** @param {Version} version */
function versionText({ commit, dirty }) {
  if (!commit) return dirty ? "no commit, with uncommitted changes" : "no commit";
  return `\`${commit}\`${dirty ? " with uncommitted changes" : ""}`;
}

/** @param {string} time */
export const minute = (time) => `${new Date(time).toISOString().slice(0, 16).replace("T", " ")} UTC`;

/**
 * Someone's text as one line of Markdown that stays plain text: no table cells, HTML, links, pictures,
 * lists or mentions. A mention in a pull request would write to a stranger.
 * @param {string} text
 */
export function inline(text) {
  return text
    .trim()
    .replace(/[\\`*_[\]|~$]/g, "\\$&")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/(?<!\w)@(?=\w)/g, "@<!-- -->")
    .replace(/^(?:[#+=-]|\d+(?=[.)]))/, (start) => (/\d/.test(start) ? `${start}\\` : `\\${start}`))
    .replace(/\s*[\r\n\u2028\u2029]+\s*/g, "<br>")
    .replace(/[\p{Cc}\u202A-\u202E\u2066-\u2069]+/gu, " ");
}
