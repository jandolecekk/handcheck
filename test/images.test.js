import assert from "node:assert/strict";
import { test } from "node:test";
import { imageKind } from "../src/images.js";
import { images } from "./helpers/images.js";

test("recognises pictures by their first bytes", () => {
  for (const [kind, bytes] of Object.entries(images)) assert.equal(imageKind(bytes), kind);
});

test("refuses everything else", () => {
  const others = ["", "GIF", "<svg xmlns='http://www.w3.org/2000/svg'/>", "<html>", "RIFF\x10\x00\x00\x00WAVEfmt ", "%PDF-1.7"];
  for (const source of others) assert.equal(imageKind(Buffer.from(source, "latin1")), null, source);
});
