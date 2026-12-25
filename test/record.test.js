import assert from "node:assert/strict";
import { test } from "node:test";
import { buildRecord, cell, code } from "../src/record.js";
import { plan, step } from "./helpers/plans.js";
import { answer, round } from "./helpers/rounds.js";

test("shows what passed, in which round and on which commit", () => {
  const steps = [step("a", { where: "Home" }), "b", "c"];
  const record = buildRecord(plan([step("a", { where: "Home" }), step("b", { fix: "Saved first" }), "c"], { summary: "It rings." }), [
    round(1, steps, { a: "ok", b: answer("broken", { note: "No sound\nat all", shots: ["r1-b-1.png"], commit: "c2c2c2", dirty: true }) }),
    round(2, [step("b", { fix: "Saved first" }), "c"], { b: "ok" }, { dirty: true }),
    round(3, ["c"], { c: "ok" }, { sentAt: null }),
  ]);
  assert.equal(
    record,
    `# Hand check: \`Tea timer\`

\`It rings.\`

**2 of 3 OK** after round 2 (1 not checked)

| Step | Result | Round | Commit |
|---|---|---|---|
| \`Title of a\` | OK | 1 | \`abc0001\` |
| \`Title of b\` | OK | 2 | \`abc0002\` with uncommitted changes |
| \`Title of c\` | Not checked |  |  |

## Round 1

2026-01-01 10:30 UTC

- **OK** on \`abc0001\`: \`Title of a\`
  - Where: \`Home\`
  - Expected: \`Expect a\`
- **Broken** on \`c2c2c2\` with uncommitted changes: \`Title of b\`
  - Expected: \`Expect b\`
  - Note: \`No sound at all\`
  - Screenshots: \`r1-b-1.png\`
- **Not checked**: \`Title of c\`
  - Expected: \`Expect c\`

## Round 2

2026-01-02 10:30 UTC

- **OK** on \`abc0002\` with uncommitted changes: \`Title of b\`
  - Expected: \`Expect b\`
  - Fixed before this round: \`Saved first\`
- **Not checked**: \`Title of c\`
  - Expected: \`Expect c\`
`,
  );
});

test("says so when there is no commit", () => {
  const record = (/** @type {boolean} */ dirty) =>
    buildRecord(plan(["a"]), [round(1, ["a"], { a: "ok" }, { commit: null, dirty })]);
  assert.match(record(false), /\| no commit \|/);
  assert.match(record(true), /\| no commit, with uncommitted changes \|/);
});

test("everything that would work on GitHub is code", () => {
  assert.equal(code("fixes #1, GH-1, ask @somebody"), "`fixes #1, GH-1, ask @somebody`");
  assert.equal(code("<img src=x> [a](http://x.test) $x^2$ me@example.com"), "`<img src=x> [a](http://x.test) $x^2$ me@example.com`");
  assert.equal(code("one\r\n\n  # two\u2028three "), "`one # two three`");
  assert.equal(code("a\u0000\u001b[31m\u202Eb"), "`a[31mb`");
  assert.equal(code("\u0000"), "(empty)");
});

test("text cannot close the code it is in", () => {
  assert.equal(code("a `b` c"), "``a `b` c``");
  assert.equal(code("```"), "```` ``` ````");
  assert.equal(code("x ``` @somebody ` y"), "````x ``` @somebody ` y````");
  assert.equal(code("`x"), "`` `x ``");
});

test("a bar stays in its cell", () => {
  assert.equal(cell("a | b\\| c"), "`a \\| b\\\\| c`");
  assert.equal(code("a | b"), "`a | b`");
  const record = buildRecord(plan([step("a", { title: "x |\n| fake | OK | 1 | y" })]), [round(1, ["a"], {})]);
  const rows = record.split("\n").filter((line) => line.startsWith("|"));
  assert.equal(rows.length, 3);
  assert.equal(rows[2].match(/(?<!\\)\|/g)?.length, 5);
});

test("no text of the plan or the person is outside of code", () => {
  const steps = [step("a", { title: "TEXT", where: "TEXT", expect: "TEXT", fix: "TEXT", do: ["TEXT"] })];
  const record = buildRecord(plan(steps, { title: "TEXT", summary: "TEXT" }), [
    round(1, steps, { a: answer("broken", { note: "TEXT" }) }, { comment: "TEXT" }),
  ]);
  assert.equal(record.match(/TEXT/g)?.length, 9);
  assert.doesNotMatch(record.replace(/`[^`]*`/g, ""), /TEXT/);
});
