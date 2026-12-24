import assert from "node:assert/strict";
import { test } from "node:test";
import { stringsFor } from "../../src/demo/app/strings.js";

test("the heading reads well for nobody, one and more plants", () => {
  const en = stringsFor("en");
  assert.equal(en.headline([], 0), "Nobody is thirsty.");
  assert.equal(en.headline(["Fern"], 0), "Fern is thirsty.");
  assert.equal(en.headline(["Basil", "Fern"], 0), "Basil and Fern are thirsty.");
  assert.equal(en.headline([], 1), "In 1 day, nobody will be thirsty.");

  const cs = stringsFor("cs");
  assert.equal(cs.headline([], 0), "Nikdo nemá žízeň.");
  // Some versions of Node put a non-breaking space after the Czech "a".
  assert.equal(cs.headline(["Bazalka", "Kapradina"], 0).replaceAll("\u00a0", " "), "Žízeň mají Bazalka a Kapradina.");
  assert.equal(cs.headline(["Kaktus"], 3), "Za 3 dny bude mít žízeň Kaktus.");
});

test("Czech days have three forms", () => {
  assert.deepEqual([1, 3, 5].map(stringsFor("cs").since), ["1 den bez vody", "3 dny bez vody", "5 dní bez vody"]);
});
