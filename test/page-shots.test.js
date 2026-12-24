import assert from "node:assert/strict";
import { test } from "node:test";
import { Refused } from "../web/answers.js";
import { problem, Shots } from "../web/shots.js";

const image = () => new Blob(["x"], { type: "image/png" });

/** @param {Partial<ConstructorParameters<typeof Shots>[0]>} [api] */
const make = (api = {}) => {
  let n = 0;
  /** @type {string[]} */
  const removed = [];
  const shots = new Shots({
    addShot: async () => ({ answer: { verdict: null, note: "", shots: [] }, name: `shot-${++n}.png` }),
    removeShot: async (_, name) => void removed.push(name),
    shot: async () => image(),
    ...api,
  }, () => {});
  return { shots, removed };
};

test("an image is checked before it is sent", () => {
  assert.equal(problem({ type: "image/png", size: 10 }, 0), null);
  assert.equal(problem({ type: "image/svg+xml", size: 10 }, 0), "shotType");
  assert.equal(problem({ type: "image/png", size: 11 * 1024 * 1024 }, 0), "shotSize");
  assert.equal(problem({ type: "image/png", size: 10 }, 10), "shotCount");
});

test("a failed upload stays on the page and can be tried again", async () => {
  let up = false;
  const { shots } = make({
    addShot: async () => {
      if (!up) throw new TypeError("no connection");
      return { answer: { verdict: null, note: "", shots: [] }, name: "late.png" };
    },
  });
  assert.equal(await shots.add("a", image()), false);
  assert.equal(shots.of("a")[0].state, "failed");
  assert.equal(shots.unsaved, 1);
  up = true;
  assert.equal(await shots.retry("a", shots.of("a")[0]), true);
  assert.equal(shots.of("a")[0].name, "late.png");
  assert.equal(await shots.settled(), true);
});

test("an image removed during its upload is taken off the server too", async () => {
  const { shots, removed } = make();
  const adding = shots.add("a", image());
  await Promise.resolve();
  await shots.remove("a", shots.of("a")[0]);
  assert.equal(await adding, false);
  assert.deepEqual(shots.of("a"), []);
  assert.deepEqual(removed, ["shot-1.png"]);
});

test("an image the server no longer has counts as removed, a lost connection does not", async () => {
  const gone = make({ removeShot: async () => { throw new Refused(404, "no such image"); } }).shots;
  gone.known("a", ["one.png"]);
  assert.equal(await gone.remove("a", gone.of("a")[0]), true);
  const lost = make({ removeShot: async () => { throw new TypeError("no connection"); } }).shots;
  lost.known("a", ["one.png"]);
  assert.equal(await lost.remove("a", lost.of("a")[0]), false);
  assert.equal(lost.of("a").length, 1);
});
