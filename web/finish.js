// The end of the ticket: what will go to the agent, and what happened after it went.
import { count } from "./answers.js";
import { button, h, mark, set } from "./dom.js";
import { NoteField } from "./note.js";

/** @typedef {import("./answers.js").Verdict} Verdict */
/** @typedef {import("./answers.js").Step} Step */
/** @typedef {import("./answers.js").Draft} Draft */
/** @typedef {import("./i18n.js").Texts} Texts */

export class FinishView {
  #t;
  #left;
  #send;
  #main;
  #comment;
  #status = h("p", { class: "send-status", role: "alert" });
  heading;
  element;

  /**
   * @param {{ step: Step, draft: Draft, shots: number }[]} steps
   * @param {string} comment  What the person noticed outside the steps.
   * @param {Texts} t
   * @param {{ pick: (index: number) => void, send: () => void, write: (text: string) => void }} actions
   */
  constructor(steps, comment, t, { pick, send, write }) {
    this.#t = t;
    const counts = count(steps.map(({ draft }) => draft.verdict));
    const checked = steps.length - counts.unchecked;
    this.#left = counts.unchecked;
    this.heading = h("h2", { tabindex: -1 },
      !checked ? t.finishNothing : counts.unchecked ? t.finishLeft(counts.unchecked) : t.finishReady);
    this.#send = button({ class: "send" }, send, this.#label());
    this.#main = checked > 0 ? this.#send : button({ class: "send" }, () => pick(0), t.firstUnchecked);
    this.#comment = new NoteField({ id: "comment", label: t.comment, text: comment }, t, write);
    set(this.#comment.input, { "aria-describedby": "comment-hint" });

    /** @param {Verdict | null} verdict @param {string} title @param {string} [text] @param {boolean} [onlyNotes] */
    const group = (verdict, title, text, onlyNotes = false) => {
      const items = steps
        .map((entry, index) => ({ ...entry, index }))
        .filter(({ draft, shots }) => draft.verdict === verdict && (!onlyNotes || draft.note.trim() || shots));
      return h("section", { class: "group" },
        h("h3", {}, verdict ? mark(verdict) : h("span", { class: "mark open" }), title),
        text && h("p", { class: "why" }, text),
        items.length > 0 && h("ul", {}, ...items.map(({ step, draft, shots, index }) => h("li", {},
          button({ class: "quiet" }, () => pick(index), step.title),
          draft.note.trim() ? h("p", { class: "said" }, draft.note.trim()) : verdict === "broken" && h("p", { class: "said none" }, t.noNote),
          shots > 0 && h("p", { class: "with" }, t.shotCountText(shots))))));
    };

    this.element = h("article", { class: "sheet finish" },
      h("div", { class: "task" },
        this.heading,
        !checked && h("p", {}, t.finishNothingText),
        counts.broken > 0 && group("broken", t.goesBack(counts.broken)),
        checked > 0 && counts.unchecked > 0 && group(null, t.areUnchecked(counts.unchecked), t.uncheckedText),
        counts.skipped > 0 && group("skipped", t.areSkipped(counts.skipped), t.skippedText),
        counts.ok > 0 && group("ok", t.areOk(counts.ok), undefined, true)),
      h("div", { class: "answer" },
        this.#comment.head,
        h("p", { class: "hint", id: "comment-hint" }, t.commentHint),
        this.#comment.input),
      h("div", { class: "bar" }, this.#status, this.#main));
  }

  #label() {
    return this.#left ? this.#t.sendLeft(this.#left) : this.#t.send;
  }

  /** Only gets ready to send: a shortcut must not send anything by itself. */
  focusMain() {
    this.#main.focus();
  }

  /** @param {import("./answers.js").SaveState | "none"} state @param {string} [why] */
  drawSaved(state, why) {
    this.#comment.drawSaved(state, why);
  }

  /** @param {boolean} busy @param {string} [problem] */
  draw(busy, problem = "") {
    set(this.#send, { "aria-disabled": busy && "true" });
    this.#comment.input.readOnly = busy;
    this.#send.textContent = busy ? this.#t.sending : this.#label();
    this.#status.textContent = problem;
  }
}

/**
 * The sheet after sending. When everything works, the sheet itself gets punched.
 * @param {import("./answers.js").Results} results
 * @param {Texts} t
 */
export function sentView({ done, counts }, t) {
  const all = counts.ok + counts.broken + counts.skipped + counts.unchecked;
  const [title, text] = done
    ? [t.allOk, t.allOkText(all)]
    : counts.broken
      ? [t.sentBack(counts.broken), t.sentBackText]
      : [t.sentOpen, t.sentOpenText(all - counts.ok)];
  const heading = h("h2", { tabindex: -1 }, title);
  return {
    heading,
    element: h("div", { class: done ? "punched" : "" },
      h("article", { class: "sheet sent" }, h("div", {}, heading, h("p", {}, text), h("p", { class: "close" }, t.closeTab))),
      done && h("span", { class: "ring", "aria-hidden": "true" })),
  };
}
