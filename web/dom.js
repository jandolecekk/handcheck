// Small helpers for building the page. Text always goes in as text, never as HTML.
import { hole } from "./paper.js";

/** @typedef {string | number | boolean | null | undefined} Value */
/** @typedef {Node | string | null | undefined | false} Child */

/** @param {Element} element @param {Record<string, Value>} attributes */
export function set(element, attributes) {
  for (const [name, value] of Object.entries(attributes)) {
    if (value === null || value === undefined || value === false) element.removeAttribute(name);
    else element.setAttribute(name, value === true ? "" : String(value));
  }
}

/**
 * @template {keyof HTMLElementTagNameMap} K
 * @param {K} tag
 * @param {Record<string, Value>} [attributes]
 * @param {...Child} children
 * @returns {HTMLElementTagNameMap[K]}
 */
export function h(tag, attributes = {}, ...children) {
  const element = document.createElement(tag);
  set(element, attributes);
  element.append(...children.filter((child) => child !== null && child !== undefined && child !== false));
  return element;
}

/**
 * @template {keyof SVGElementTagNameMap} K
 * @param {K} tag
 * @param {Record<string, Value>} [attributes]
 * @param {...Node} children
 * @returns {SVGElementTagNameMap[K]}
 */
export function svg(tag, attributes = {}, ...children) {
  const element = document.createElementNS("http://www.w3.org/2000/svg", tag);
  set(element, attributes);
  element.append(...children);
  return element;
}

/** @param {Record<string, Value>} attributes @param {() => void} onClick @param {...Child} children */
export function button(attributes, onClick, ...children) {
  const element = h("button", { type: "button", ...attributes }, ...children);
  element.addEventListener("click", () => {
    // Safari does not focus a clicked button, and then a closed dialog would not know where to return.
    element.focus({ preventScroll: true });
    onClick();
  });
  return element;
}

/**
 * A paragraph that starts folded when it is long, so it does not push away what matters more.
 * @param {string} text
 * @param {number} limit how many characters count as long
 * @param {import("./i18n.js").Texts} t
 * @returns {Node[]}
 */
export function folded(text, limit, t) {
  const words = h("p", {}, text);
  if (text.length <= limit) return [words];
  words.classList.add("folded");
  const more = button({ class: "quiet", "aria-expanded": "false" }, () => {
    const open = !words.classList.toggle("folded");
    set(more, { "aria-expanded": `${open}` });
    more.textContent = open ? t.showLess : t.showAll;
  }, t.showAll);
  return [words, more];
}

/** The hole of a verdict as a small picture. @param {import("./answers.js").Verdict} verdict */
export const mark = (verdict) =>
  svg("svg", { class: `mark ${verdict}`, viewBox: "0 0 24 24", "aria-hidden": "true" }, svg("path", { d: hole(verdict, 12, 12, 20) }));

/** A key pressed together with the main modifier of this computer. @param {string} key */
export const chord = (key) => `${/Mac|iPhone|iPad/.test(navigator.userAgent) ? "⌘" : "Ctrl"} ${key}`;

export const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
