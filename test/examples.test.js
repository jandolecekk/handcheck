import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { test } from "node:test";
import { assertPlan } from "./helpers/plan-shape.js";

const folder = new URL("../examples/", import.meta.url);

test("every example is a valid plan", async () => {
  const files = (await readdir(folder)).filter((name) => name.endsWith(".json"));
  assert.ok(files.length > 0);
  for (const file of files) assertPlan(JSON.parse(await readFile(new URL(file, folder), "utf8")));
});
