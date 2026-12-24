// One step on the sheet: where to go, what to do, what to compare, and the answer to it.
import { button, folded, h, mark, set } from "./dom.js";
import { refusal, SHOT_LIMIT, SHOT_TYPES } from "./shots.js";

/** @typedef {import("./answers.js").Verdict} Verdict */
/** @typedef {import("./answers.js").Draft} Draft */
/** @typedef {import("./answers.js").Step} Step */
/** @typedef {import("./shots.js").Shot} Shot */
/** @typedef {import("./shots.js").Shots} Shots */
/** @typedef {import("./i18n.js").Texts} Texts */
/**
 * @typedef {object} StepActions
 * @property {(verdict: Verdict) => void} mark
 * @property {() => void} takeBack
 * @property {() => void} stay
 * @property {(text: string) => void} write
 * @property {() => void} previous
 * @property {() => void} next
 * @property {(files: Iterable<File>) => void} addShots
 * @property {(shot: Shot, index: number) => void} removeShot
 * @property {(shot: Shot) => void} retryShot
 * @property {(url: string, label: string) => void} enlarge
 */

/** @type {[Verdict, "ok" | "broken" | "skipped", string][]} */
const VERDICTS = [["ok", "ok", "1"], ["broken", "broken", "2"], ["skipped", "skipped", "3"]];

/** Only a web address may become a link, whatever the plan says. @param {string | undefined} address */
export function webAddress(address) {
  if (!address || !URL.canParse(address)) return null;
  const url = new URL(address);
  return url.protocol === "http:" || url.protocol === "https:" ? url : null;
}

/** @param {string | undefined} address @param {string} label @param {string} kind @param {Texts} t */
function visit(address, label, kind, t) {
  const url = webAddress(address);
  if (!url) return null;
  return h("a", { class: `visit ${kind}`, href: url.href, target: "_blank", rel: "noopener noreferrer", title: url.href },
    h("span", { class: "label" }, label), h("span", { class: "unseen" }, `, ${t.newTab}`),
    h("span", { class: "address" }, `${url.host}${url.pathname === "/" ? "" : url.pathname}${url.search}${url.hash}`));
}

export class StepView {
  #t;
  #shots;
  #id;
  #actions;
  #note;
  #noteLabel = h("span");
  #saved = h("span", { class: "saved", role: "status" });
  #strip = h("ul", { class: "strip" });
  #add;
  #hint;
  #takeBack;
  /** @type {Map<Verdict, HTMLButtonElement>} */
  #verdicts = new Map();
  heading;
  element;

  /**
   * @param {{ step: Step, index: number, all: number, draft: Draft, previous?: import("./answers.js").Previous }} what
   * @param {Shots} shots
   * @param {Texts} t
   * @param {StepActions} actions
   */
  constructor({ step, index, all, draft, previous }, shots, t, actions) {
    this.#t = t;
    this.#shots = shots;
    this.#id = step.id;
    this.#actions = actions;
    this.heading = h("h2", { tabindex: -1 }, step.title);
    this.#note = h("textarea", { rows: 2, id: "note", "aria-keyshortcuts": "n", spellcheck: "true" });
    this.#note.value = draft.note;
    this.#note.addEventListener("focus", actions.stay);
    this.#note.addEventListener("input", () => {
      this.#grow();
      actions.write(this.#note.value);
    });

    const picker = h("input", { type: "file", accept: SHOT_TYPES.join(","), multiple: true, hidden: true });
    picker.addEventListener("change", () => {
      actions.addShots([...picker.files ?? []]);
      picker.value = "";
    });
    this.#add = button({ class: "quiet" }, () => {
      actions.stay();
      picker.click();
    }, t.addShot);
    this.#hint = h("span", { class: "hint" }, t.pasteHint);
    this.#takeBack = button({ class: "quiet" }, actions.takeBack, t.takeBack);

    this.element = h("article", { class: "sheet" },
      h("div", { class: "task" },
        h("p", { class: "count" }, h("span", {}, t.stepOf(index + 1, all)), step.where && h("span", { class: "where" }, step.where)),
        this.heading,
        (step.url || step.beforeUrl) && h("p", { class: "visits" },
          visit(step.url, t.openNew, "new", t), visit(step.beforeUrl, t.openOld, "old", t)),
        this.#history(step, previous),
        h("h3", {}, t.whatToDo),
        h("ol", { class: "actions" }, ...step.do.map((action) => h("li", {}, action))),
        h("div", { class: step.before ? "compare two" : "compare" },
          step.before && h("section", { class: "before" }, h("h3", {}, t.before), h("p", {}, step.before)),
          h("section", { class: "now" }, h("h3", {}, step.before ? t.now : t.nowAlone), h("p", {}, step.expect))),
        step.cleanup && h("div", { class: "cleanup" }, h("h3", {}, t.cleanup), h("p", {}, step.cleanup))),
      h("div", { class: "answer" },
        h("div", { class: "note-head" }, h("label", { for: "note" }, this.#noteLabel), this.#saved),
        this.#note,
        h("div", { class: "shots", role: "group", "aria-label": t.shots }, this.#strip, h("p", {}, this.#add, this.#hint), picker)),
      h("div", { class: "bar" },
        h("div", { class: "verdicts", role: "group", "aria-label": t.verdicts }, ...VERDICTS.map(([verdict, label, key]) => {
          const choice = button({ class: `verdict ${verdict}`, "aria-pressed": "false", "aria-keyshortcuts": key },
            () => actions.mark(verdict), mark(verdict), h("span", {}, t[label]), h("kbd", { "aria-hidden": "true" }, key));
          this.#verdicts.set(verdict, choice);
          return choice;
        })),
        h("div", { class: "moves" },
          button({ class: "quiet", disabled: index === 0 }, actions.previous, t.previous),
          this.#takeBack,
          button({ class: "quiet" }, actions.next, t.next))));
    this.drawAnswer(draft.verdict);
    this.drawShots();
    // Its height is known only once it is on the page.
    requestAnimationFrame(() => this.#grow());
  }

  /** What happened to this step before. @param {Step} step @param {import("./answers.js").Previous} [previous] */
  #history(step, previous) {
    const t = this.#t;
    const mine = previous && (previous.note || previous.verdict === "broken" || previous.shots.length > 0) ? previous : null;
    if (!step.fix && !mine) return null;
    const pictures = h("ul", { class: "strip small" });
    mine?.shots.forEach((name, i) => {
      const item = h("li");
      pictures.append(item);
      this.#shots.picture(name).then((url) => {
        item.append(button({ class: "thumb", "aria-label": t.enlarge(i + 1) }, () => this.#actions.enlarge(url, t.shot(i + 1)), h("img", { src: url, alt: "" })));
      }, () => item.remove());
    });
    return h("div", { class: "history" },
      mine && h("section", {}, h("h3", {}, t.fromYou(mine.round)),
        // An unchecked step can come back with only a note or a picture; then no verdict is claimed.
        ...(mine.note || mine.verdict === "broken" ? folded(mine.note || t.brokenNoNote, 160, t) : []), mine.shots.length > 0 && pictures),
      step.fix && h("section", {}, h("h3", {}, t.fixed), ...folded(step.fix, 160, t)));
  }

  /** The field is as tall as its text, up to a limit in the style sheet. */
  #grow() {
    this.#note.style.height = "auto";
    this.#note.style.height = `${this.#note.scrollHeight + 2}px`;
  }

  focusNote() {
    this.#note.focus({ preventScroll: true });
    this.#note.setSelectionRange(this.#note.value.length, this.#note.value.length);
    this.#note.scrollIntoView({ block: "nearest" });
  }

  /** @param {Verdict | null} verdict */
  drawAnswer(verdict) {
    for (const [name, choice] of this.#verdicts) set(choice, { "aria-pressed": `${name === verdict}` });
    this.#noteLabel.textContent = verdict === "broken" ? this.#t.noteBroken : this.#t.note;
    this.#takeBack.style.visibility = verdict ? "" : "hidden";
  }

  /** @param {import("./answers.js").SaveState | "none"} state @param {string} [why] */
  drawSaved(state, why) {
    const t = this.#t;
    const text = { none: "", saved: t.saved, saving: t.saving, failed: why ? t.notSavedWhy(why) : t.notSaved }[state];
    if (this.#saved.textContent !== text) this.#saved.textContent = text;
    set(this.#saved, { "data-state": state });
  }

  drawShots() {
    const t = this.#t;
    const shots = this.#shots.of(this.#id);
    this.#strip.replaceChildren(...shots.map((shot, i) => {
      const { url } = shot;
      return h("li", { "data-state": shot.state },
        url
          ? button({ class: "thumb", "aria-label": t.enlarge(i + 1) }, () => this.#actions.enlarge(url, t.shot(i + 1)), h("img", { src: url, alt: "" }))
          : h("span", { class: "thumb" }),
        shot.state === "saving" && h("span", { class: "shot-state" }, t.uploading),
        shot.state === "failed" && h("span", { class: "shot-state" }, shot.refused ? t[refusal(shot.refused, shots.length)] : t.shotFailed),
        shot.state === "failed" && button({ class: "quiet" }, () => this.#actions.retryShot(shot), t.retryShot),
        button({ class: "remove", "aria-label": t.removeShot(i + 1), title: t.removeShot(i + 1) }, () => this.#actions.removeShot(shot, i), mark("broken")));
    }));
    this.#strip.hidden = shots.length === 0;
    this.#add.disabled = shots.length >= SHOT_LIMIT;
    this.#hint.textContent = shots.length >= SHOT_LIMIT ? t.shotCount : t.pasteHint;
  }

  showShots() {
    this.#strip.scrollIntoView({ block: "nearest" });
  }

  focusAdd() {
    this.#add.focus();
  }
}
