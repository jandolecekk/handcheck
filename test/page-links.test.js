import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { webAddress } from "../web/step.js";

const web = new URL("../web/", import.meta.url);
/** @type {[string, string][]} */
const modules = readdirSync(web).filter((name) => name.endsWith(".js")).map((name) => [name, readFileSync(new URL(name, web), "utf8")]);

test("only http and https addresses become links", () => {
  assert.equal(webAddress("https://example.com/a?b#c")?.href, "https://example.com/a?b#c");
  assert.equal(webAddress("http://localhost:3000")?.host, "localhost:3000");
  for (const address of ["javascript:alert(1)", " javascript:alert(1)", "data:text/html,x", "file:///etc/hosts", "blob:x", "//example.com", "settings", "", undefined]) {
    assert.equal(webAddress(address), null, address);
  }
});

test("links to other pages tell them nothing about this one", () => {
  for (const [name, code] of modules) {
    assert.equal(code.match(/target: "_blank"/g)?.length, code.match(/rel: "noopener noreferrer"/g)?.length, name);
  }
});

test("the key goes only into the request header", () => {
  const using = modules.filter(([, code]) => /location\.hash|x-handcheck-key/.test(code)).map(([name]) => name);
  assert.deepEqual(using, ["app.js", "client.js"]);
  for (const [name, code] of modules) {
    assert.doesNotMatch(code, /sessionStorage|document\.cookie|console\.(?:log|info|debug)/, name);
    for (const [, stored] of code.matchAll(/setItem\(([^)]*)\)/g)) assert.equal(stored, "LANGUAGE, code", name);
  }
});
