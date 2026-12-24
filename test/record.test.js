import assert from "node:assert/strict";
import { test } from "node:test";
import { buildRecord, inline } from "../src/record.js";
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
    `# Hand check: Tea timer

It rings.

**2 of 3 OK** after round 2 (1 not checked)

| Step | Result | Round | Commit |
|---|---|---|---|
| Title of a | OK | 1 | \`abc0001\` |
| Title of b | OK | 2 | \`abc0002\` with uncommitted changes |
| Title of c | Not checked |  |  |

## Round 1

2026-01-01 10:30 UTC

- **OK** on \`abc0001\`: Title of a
  - Where: Home
  - Expected: Expect a
- **Broken** on \`c2c2c2\` with uncommitted changes: Title of b
  - Expected: Expect b
  - Note: No sound<br>at all
  - Screenshots: \`r1-b-1.png\`
- **Not checked**: Title of c
  - Expected: Expect c

## Round 2

2026-01-02 10:30 UTC

- **OK** on \`abc0002\` with uncommitted changes: Title of b
  - Expected: Expect b
  - Fixed before this round: Saved first
- **Not checked**: Title of c
  - Expected: Expect c
`,
  );
});

test("says so when there is no commit", () => {
  const record = (/** @type {boolean} */ dirty) =>
    buildRecord(plan(["a"]), [round(1, ["a"], { a: "ok" }, { commit: null, dirty })]);
  assert.match(record(false), /\| no commit \|/);
  assert.match(record(true), /\| no commit, with uncommitted changes \|/);
});

test("text cannot break the table or bring in markup", () => {
  assert.equal(inline("a | b\\| c"), "a \\| b\\\\\\| c");
  assert.equal(inline("<img src=x onerror=alert(1)> &amp;"), "&lt;img src=x onerror=alert(1)&gt; &amp;amp;");
  assert.equal(inline("![x](http://x.test) `code` *b* _i_ ~~s~~"), "!\\[x\\](http://x.test) \\`code\\` \\*b\\* \\_i\\_ \\~\\~s\\~\\~");
  assert.equal(inline("one\r\n\n  two\rthree"), "one<br>two<br>three");
  assert.equal(inline("a\u0000\u001b[31m\u202Eb"), "a \\[31m b");
});

test("text does not start a heading or a list", () => {
  assert.equal(inline("# big"), "\\# big");
  assert.equal(inline("- item"), "\\- item");
  assert.equal(inline("12. item"), "12\\. item");
  assert.equal(inline("3 cups"), "3 cups");
});

test("a note does not notify anybody", () => {
  assert.equal(inline("ask @somebody"), "ask @<!-- -->somebody");
  assert.equal(inline("5 @ 3"), "5 @ 3");
});

test("a title cannot add a row to the table", () => {
  const record = buildRecord(plan([step("a", { title: "x |\n| fake | OK | 1 | y" })]), [round(1, ["a"], {})]);
  const rows = record.split("\n").filter((line) => line.startsWith("|"));
  assert.equal(rows.length, 3);
  assert.equal(rows[2].match(/(?<!\\)\|/g)?.length, 5);
});
