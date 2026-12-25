import { answerOf, sentRounds } from "./rounds.js";
import { countVerdicts, standings } from "./results.js";
import { withoutActing } from "./terminal.js";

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

  const lines = [`# Hand check: ${code(plan.title)}`, ""];
  if (plan.summary) lines.push(code(plan.summary), "");
  lines.push(
    `**${counts.ok} of ${all.length} OK** after round ${sent.at(-1)?.number ?? 0}${rest.length ? ` (${rest.join(", ")})` : ""}`,
    "",
    "| Step | Result | Round | Commit |",
    "|---|---|---|---|",
    ...all.map(
      ({ step, verdict, round, answer }) =>
        `| ${cell(step.title)} | ${LABELS[verdict]} | ${round?.number ?? ""} | ${round && answer ? versionText(answer) : ""} |`,
    ),
  );
  for (const round of sent) {
    lines.push("", `## Round ${round.number}`, "", minute(round.sentAt ?? round.startedAt), "");
    for (const step of round.steps) lines.push(...describe(round, step));
    if (round.comment?.trim()) lines.push("", `Outside the steps: ${code(round.comment)}`);
  }
  return `${lines.join("\n")}\n`;
}

/** @param {Round} round @param {Step} step */
function describe(round, step) {
  const answer = answerOf(round, step.id);
  const verdict = answer?.verdict ? `**${LABELS[answer.verdict]}** on ${versionText(answer)}` : `**${LABELS.unchecked}**`;
  const lines = [`- ${verdict}: ${code(step.title)}`];
  if (step.where) lines.push(`  - Where: ${code(step.where)}`);
  lines.push(`  - Expected: ${code(step.expect)}`);
  if (step.fix) lines.push(`  - Fixed before this round: ${code(step.fix)}`);
  if (answer?.note.trim()) lines.push(`  - Note: ${code(answer.note)}`);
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
 * Someone's text as a code span on one line. Escaping is not enough on GitHub: there a mention, an issue number,
 * an address or a formula in a note would write to people, link issues or change how the record reads.
 * Nothing works inside code.
 * @param {string} text
 */
export function code(text) {
  const line = withoutActing(text.replace(/\s+/g, " ")).trim();
  if (!line) return "(empty)";
  const longest = Math.max(0, ...(line.match(/`+/g) ?? []).map((run) => run.length));
  const fence = "`".repeat(longest + 1);
  const space = line.startsWith("`") || line.endsWith("`") ? " " : "";
  return `${fence}${space}${line}${space}${fence}`;
}

/** The same in a table, where a bar would start a new cell even inside code. @param {string} text */
export const cell = (text) => code(text).replaceAll("|", "\\|");
