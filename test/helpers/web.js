import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { PAGE_FILES } from "../../src/server.js";

/** A stand-in for the web folder. @param {string} root */
export function fakeWeb(root) {
  const dir = path.join(root, "web");
  mkdirSync(path.join(dir, "fonts"), { recursive: true });
  for (const name of [...PAGE_FILES, "secret.txt"]) {
    writeFileSync(path.join(dir, name), `this is ${name}`);
  }
  writeFileSync(path.join(dir, "fonts", "text.woff2"), "this is a font");
  writeFileSync(path.join(dir, "fonts", "license.txt"), "this is a license");
  return dir;
}
