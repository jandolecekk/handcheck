import assert from "node:assert/strict";
import { test } from "node:test";
import { freshSill, isThirsty, withSince } from "../../src/demo/app/sill.js";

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
