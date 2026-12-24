import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { test } from "node:test";
import { serveApp } from "../../src/demo/server.js";

const folder = new URL("../../src/demo/app/", import.meta.url);

test("serves both versions and everything they load, under a strict policy", async (t) => {
  const app = await serveApp("cs");
  t.after(app.close);

  for (const page of ["/", "/before"]) {
    const response = await fetch(app.address + page);
    const html = await response.text();
    assert.equal(response.status, 200);
    assert.match(html, /<html lang="cs">/);
    assert.match(response.headers.get("content-security-policy") ?? "", /^default-src 'none'; script-src 'self'; style-src 'self';/);
    for (const [, address] of html.matchAll(/(?:href|src)="([^"]+)"/g)) {
      assert.equal((await fetch(app.address + address)).status, 200, address);
    }
  }
});

test("every script the scripts import is served", async (t) => {
  const app = await serveApp("en");
  t.after(app.close);
  for (const file of (await readdir(folder)).filter((name) => name.endsWith(".js"))) {
    const code = await readFile(new URL(file, folder), "utf8");
    for (const [, name] of code.matchAll(/^import .* from "\.(\/[^"]+)"/gm)) {
      assert.equal((await fetch(app.address + name)).status, 200, `${file} imports ${name}`);
    }
  }
});

test("answers nothing else", async (t) => {
  const app = await serveApp("en");
  t.after(app.close);
  assert.equal((await fetch(`${app.address}/server.js`)).status, 404);
  assert.equal((await fetch(`${app.address}/%2e%2e/server.js`)).status, 404);
  assert.equal((await fetch(`${app.address}/constructor`)).status, 404);
  assert.equal((await fetch(app.address, { method: "POST" })).status, 405);
});

test("close stops the server even with an open connection", async () => {
  const app = await serveApp("en");
  await (await fetch(app.address)).text();
  await app.close();
  await assert.rejects(fetch(app.address));
});

test("the app loads nothing from outside", async () => {
  for (const file of await readdir(folder)) {
    const code = (await readFile(new URL(file, folder), "utf8")).replaceAll("http://www.w3.org/2000/svg", "");
    assert.doesNotMatch(code, /https?:\/\/|\/\/[a-z]+\./, file);
  }
});
