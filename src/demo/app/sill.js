// The windowsill itself, without any page: which plants stand there and who is thirsty.

/** @typedef {"basil" | "fern" | "monstera" | "lily" | "cactus" | "sprout"} Kind */
/** @typedef {{ id: string, kind: Kind, name?: string, every: number, since: number }} Plant */

export const WEEK = 7;

/** @returns {Plant[]} */
export const freshSill = () => [
  { id: "basil", kind: "basil", every: 3, since: 4 },
  { id: "fern", kind: "fern", every: 4, since: 5 },
  { id: "monstera", kind: "monstera", every: 7, since: 3 },
  { id: "lily", kind: "lily", every: 5, since: 1 },
  { id: "cactus", kind: "cactus", every: 30, since: 2 },
];

/**
 * @param {Plant} plant
 * @param {number} [ahead] days from today
 */
export function isThirsty(plant, ahead = 0) {
  // The planted bug of the demo, explained in the README. Leave it broken: finding it is the point.
  const every = ahead > 0 ? Math.min(plant.every, WEEK) : plant.every;
  return plant.since + ahead >= every;
}

/**
 * @param {Plant[]} plants
 * @param {string} id
 * @param {number} since
 */
export const withSince = (plants, id, since) => plants.map((plant) => (plant.id === id ? { ...plant, since } : plant));
