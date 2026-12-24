import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";

const web = new URL("../web/", import.meta.url);
const read = (/** @type {string} */ name) => readFileSync(new URL(name, web), "utf8");
const css = read("style.css");

/** The colours in one block of custom properties. @param {string} block */
const palette = (block) => Object.fromEntries([...block.matchAll(/--([\w-]+): (#[0-9A-F]{6});/gi)].map((m) => [m[1], m[2]]));

/** @param {string} hex */
const luminance = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/** @param {string} a @param {string} b */
const contrast = (a, b) => {
  const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (high + 0.05) / (low + 0.05);
};

const [day, night] = [...css.matchAll(/:root \{([^}]*)\}/g)].map((m) => palette(m[1]));

/** Text needs 4.5, shapes and borders need 3. @type {[string, string, number][]} */
const PAIRS = [
  ["ink", "desk", 4.5], ["soft", "desk", 4.5],
  ["ink", "sheet", 4.5], ["soft", "sheet", 4.5], ["ok", "sheet", 4.5], ["broken", "sheet", 4.5], ["field", "sheet", 3],
  ["ink", "wash", 4.5], ["soft", "wash", 4.5],
  ["on-verdict", "ok", 4.5], ["on-verdict", "broken", 4.5], ["on-verdict", "skipped", 4.5],
  ["ticket-ink", "ticket", 4.5], ["ticket-soft", "ticket", 4.5],
  ["ticket-ok", "ticket", 3], ["ticket-broken", "ticket", 3], ["ticket-skipped", "ticket", 3],
];

for (const [name, colors] of /** @type {const} */ ([["light", day], ["dark", { ...day, ...night }]])) {
  test(`colours are readable in ${name}`, () => {
    for (const [front, back, least] of PAIRS) {
      const got = contrast(colors[front], colors[back]);
      assert.ok(got >= least, `${front} on ${back} is ${got.toFixed(2)}, needs ${least}`);
    }
  });
}

test("the page keeps to its content security policy", () => {
  const html = read("index.html");
  assert.doesNotMatch(html, /\sstyle=|<style|\son\w+=|<script(?![^>]*\ssrc=)/);
  for (const file of readdirSync(web).filter((name) => name.endsWith(".js"))) {
    assert.doesNotMatch(read(file), /innerHTML|outerHTML|insertAdjacentHTML|document\.write|\beval\(/, file);
  }
  assert.doesNotMatch(css, /url\("?(?:https?:|data:|\/\/)|@import/);
});

test("every file the page asks for is there", () => {
  const fonts = new Set(readdirSync(new URL("fonts/", web)));
  const asked = [...css.matchAll(/url\("\/fonts\/([^"]+)"\)/g)].map((m) => m[1]);
  assert.ok(asked.length > 0);
  for (const font of asked) assert.ok(fonts.has(font), font);
  const listed = readFileSync(new URL("../docs/design.md", import.meta.url), "utf8");
  for (const file of readdirSync(web).filter((name) => name.includes("."))) assert.ok(listed.includes(`\`${file}\``), `${file} is not in docs/design.md`);
});
