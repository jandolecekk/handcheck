import assert from "node:assert/strict";
import { readFile, rm } from "node:fs/promises";
import path from "node:path";
import { test } from "node:test";
import { BROKEN_STEP } from "../../src/demo/plan.js";
import { startDemo } from "../../src/demo/index.js";
import { stringsFor } from "../../src/demo/app/strings.js";
import { assertPlan } from "../helpers/plan-shape.js";

for (const lang of /** @type {const} */ (["en", "cs"])) {
  test(`the ${lang} demo has a valid plan whose addresses answer`, async (t) => {
    const demo = await startDemo({ lang });
    t.after(async () => {
      await demo.close();
      await rm(demo.root, { recursive: true, force: true });
    });
    assert.equal(path.dirname(demo.planPath), demo.root);

    const text = await readFile(demo.planPath, "utf8");
    const plan = JSON.parse(text);
    assertPlan(plan);
    assert.equal(plan.language, lang);
    for (const step of plan.steps) {
      assert.equal((await fetch(step.url)).status, 200);
      assert.equal((await fetch(step.beforeUrl)).status, 200);
    }

    // A step that quotes a button by an old name would send the person looking for nothing.
    const { water, undo, addPlant, putOnSill, lookAhead, startOver, ahead, interval, since } = stringsFor(lang);
    const quoted = [...JSON.stringify(plan).matchAll(lang === "cs" ? /„([^“]+)“/g : /\\"([^"\\]+)\\"/g)].map((m) => m[1]);
    for (const label of [water, undo, addPlant, putOnSill, lookAhead, startOver, ahead(0), ahead(7), interval(3), since(0), since(5)]) {
      assert.ok(quoted.includes(label), `the plan should quote “${label}”`);
    }
  });
}

test("both languages have the same steps", async (t) => {
  const demos = await Promise.all([startDemo({ lang: "en" }), startDemo({ lang: "cs" })]);
  t.after(() => Promise.all(demos.map(async (demo) => (await demo.close(), rm(demo.root, { recursive: true, force: true })))));
  const [en, cs] = await Promise.all(
    demos.map(async (demo) => JSON.parse(await readFile(demo.planPath, "utf8")).steps.map((/** @type {any} */ s) => [s.id, Object.keys(s)])),
  );
  assert.deepEqual(en, cs);
});

test("the made-up agent repairs the planted bug and asks again", async (t) => {
  const demo = await startDemo({ lang: "en", work: 1 });
  t.after(async () => {
    await demo.close();
    await rm(demo.root, { recursive: true, force: true });
  });
  const read = async () => JSON.parse(await readFile(demo.planPath, "utf8")).steps;
  const results = (/** @type {string[]} */ ...broken) => ({
    title: "", round: 1, done: false, counts: { ok: 0, broken: broken.length, skipped: 0, unchecked: 0 },
    broken: broken.map((id) => ({ id, title: "", expect: "", note: "", shots: [] })), skipped: [], unchecked: [], ok: [],
  });
  const steps = await read();
  const sill = async () => (await fetch(new URL("/sill.js", steps[0].url))).text();
  const withBug = await sill();

  assert.equal(await demo.answer(results("water-a-plant")), true);
  assert.equal(await sill(), withBug, "another step does not repair it");
  assert.equal(await demo.answer(results(BROKEN_STEP)), true);
  const fixed = await import(`data:text/javascript,${encodeURIComponent(await sill())}`);
  const cactus = fixed.freshSill().find((/** @type {{ id: string }} */ { id }) => id === "cactus");
  assert.equal(fixed.isThirsty(cactus, 7), false);

  const second = await read();
  assertPlan({ title: "Demo", steps: second });
  assert.deepEqual(second.filter((/** @type {any} */ s) => s.fix).map((/** @type {any} */ s) => s.id), [BROKEN_STEP]);
  assert.deepEqual(second.map((/** @type {any} */ { fix, ...rest }) => rest), steps);
  assert.equal(await demo.answer(results()), false);
});
