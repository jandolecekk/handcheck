import assert from "node:assert/strict";
import { test } from "node:test";
import { WEEK, freshSill, isThirsty, withSince } from "../../src/demo/app/sill.js";

/** @param {number} [ahead] */
const thirsty = (ahead) => freshSill().filter((plant) => isThirsty(plant, ahead)).map(({ id }) => id);

test("basil and fern are thirsty at the start", () => {
  assert.deepEqual(thirsty(), ["basil", "fern"]);
});

test("watering changes one plant and leaves the rest", () => {
  const plants = withSince(freshSill(), "basil", 0);
  assert.equal(plants[0].since, 0);
  assert.equal(isThirsty(plants[0]), false);
  assert.deepEqual(plants.slice(1), freshSill().slice(1));
});

test("the planted bug is there: the cactus droops within a week", () => {
  assert.deepEqual(thirsty(WEEK), ["basil", "fern", "monstera", "lily", "cactus"]);
});

test("the cactus is the only plant the bug touches", () => {
  for (const plant of freshSill()) {
    for (let ahead = 0; ahead <= WEEK; ahead++) {
      const right = plant.since + ahead >= plant.every;
      if (plant.id !== "cactus") assert.equal(isThirsty(plant, ahead), right, `${plant.id} in ${ahead} days`);
    }
  }
});
