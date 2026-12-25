// A field for a note with its label and the word on whether it is saved.
import { h, set } from "./dom.js";

/** @typedef {import("./i18n.js").Texts} Texts */

export class NoteField {
  #t;
  #label;
  #saved = h("span", { class: "saved", role: "status" });
  input;
  head;

  /**
   * @param {{ id: string, label: string, text: string, keys?: string }} what
   * @param {Texts} t
   * @param {(text: string) => void} write
   */
  constructor({ id, label, text, keys }, t, write) {
    this.#t = t;
    this.#label = h("label", { for: id }, label);
    this.head = h("div", { class: "note-head" }, this.#label, this.#saved);
    this.input = h("textarea", { rows: 2, id, "aria-keyshortcuts": keys, spellcheck: "true" });
    this.input.value = text;
    this.input.addEventListener("input", () => {
      this.#grow();
      write(this.input.value);
    });
    // Its height is known only once it is on the page.
    requestAnimationFrame(() => this.#grow());
  }

  /** The field is as tall as its text, up to a limit in the style sheet. */
  #grow() {
    this.input.style.height = "auto";
    this.input.style.height = `${this.input.scrollHeight + 2}px`;
  }

  /** @param {string} text */
  rename(text) {
    this.#label.textContent = text;
  }

  focus() {
    this.input.focus({ preventScroll: true });
    this.input.setSelectionRange(this.input.value.length, this.input.value.length);
    this.input.scrollIntoView({ block: "nearest" });
  }

  /** @param {import("./answers.js").SaveState | "none"} state @param {string} [why] */
  drawSaved(state, why) {
    const t = this.#t;
    const text = { none: "", saved: t.saved, saving: t.saving, failed: why ? t.notSavedWhy(why) : t.notSaved }[state];
    if (this.#saved.textContent !== text) this.#saved.textContent = text;
    set(this.#saved, { "data-state": state });
  }
}
