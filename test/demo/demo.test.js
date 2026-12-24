import assert from "node:assert/strict";
import { readFile, rm } from "node:fs/promises";
import path from "node:path";
import { test } from "node:test";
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
