/** @import { Plan, Step } from "../../src/types.js" */

/** @param {string} id @param {Partial<Step>} [more] @returns {Step} */
export const step = (id, more = {}) => ({
  id,
  title: `Title of ${id}`,
  do: [`Do ${id}`],
  expect: `Expect ${id}`,
  ...more,
});

/** @param {(string | Step)[]} steps @param {Partial<Plan>} [more] @returns {Plan} */
export const plan = (steps, more = {}) => ({
  title: "Tea timer",
  steps: steps.map((item) => (typeof item === "string" ? step(item) : item)),
  ...more,
});
