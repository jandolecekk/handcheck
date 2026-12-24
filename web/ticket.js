// The ticket: one stub per step, drawn as paper with real holes, and the punch that makes them.
import { button, calm, h, set, svg } from "./dom.js";
import { hole, piece, rosette } from "./paper.js";

/** @typedef {import("./answers.js").Verdict} Verdict */
/** @typedef {import("./answers.js").Session} Session */
/** @typedef {import("./i18n.js").Texts} Texts */
/** @typedef {{ button: HTMLButtonElement, art: SVGSVGElement, paper: SVGPathElement, rim: SVGPathElement, spot: SVGCircleElement, status: HTMLElement, verdict: Verdict | null, first: boolean, last: boolean, waiting: boolean }} Stub */

const HOLE = 28;
const narrow = matchMedia("(max-width: 52rem)");

export class Ticket {
  /** @type {Stub[]} */
  #stubs = [];
  /** @type {() => void} */
  #drawHead = () => {};
  #texts;
  #count;
  #head;
  #progress = h("p", { class: "progress" });
  #scroller = h("div", { class: "stubs" });
  element;

  /**
   * @param {Session} session
   * @param {Texts} texts
   * @param {{ pick: (index: number) => void, finish: () => void }} actions
   */
  constructor(session, texts, { pick, finish }) {
    this.#texts = texts;
    this.#count = session.steps.length;
    const list = h("ol");
    session.steps.forEach((step, i) => {
      const status = h("span", { class: "unseen" });
      const stub = this.#stub([h("span", { class: "number" }, `${i + 1}`), h("span", { class: "name" }, step.title), status],
        () => pick(i), status);
      set(stub.button, { title: step.title });
      list.append(h("li", {}, stub.button));
    });
    const end = this.#stub([h("span", { class: "name" }, texts.finishStub), h("span", { class: "short", "aria-hidden": "true" }, texts.finishShort)],
      finish, h("span"));
    end.button.classList.add("end");
    list.append(h("li", {}, end.button));
    this.#stubs[0].first = true;
    end.last = true;

    this.#head = this.#heading(session);
    this.#scroller.append(this.#head, list);
    this.element = h("nav", { class: "ticket", "aria-label": texts.ticket }, this.#scroller, this.#passed(session));

    // Paper has to be cut again whenever a stub changes its size: fonts load, the window narrows.
    const observer = new ResizeObserver(() => this.#draw());
    observer.observe(this.#scroller);
    observer.observe(this.#head);
    for (const { button } of this.#stubs) observer.observe(button);
  }

  /** @param {(Node)[]} content @param {() => void} onClick @param {HTMLElement} status */
  #stub(content, onClick, status) {
    const paper = svg("path", { class: "paper", "fill-rule": "evenodd" });
    const rim = svg("path", { class: "rim" });
    const spot = svg("circle", { class: "spot", r: HOLE * 0.42 });
    const art = svg("svg", { class: "art", "aria-hidden": "true" }, paper, spot, rim);
    /** @type {Stub} */
    const stub = { button: button({ class: "stub" }, onClick, art, ...content), art, paper, rim, spot, status, verdict: null, first: false, last: false, waiting: false };
    this.#stubs.push(stub);
    return stub;
  }

  /** @param {Session} session */
  #heading(session) {
    const t = this.#texts;
    const paper = svg("path", { class: "paper" });
    const head = h("header", { class: "head" },
      svg("svg", { class: "art", "aria-hidden": "true" }, paper),
      h("p", { class: "round" },
        svg("svg", { viewBox: "0 0 120 120", "aria-hidden": "true" }, svg("path", { class: "print", d: rosette(60, 60, 59) })),
        h("span", {}, t.round(session.round))),
      h("h1", {}, session.title),
      this.#progress,
      session.commit && h("p", { class: "commit" }, t.commit(session.commit.slice(0, 7)), session.dirty && `, ${t.dirty}`));
    this.#drawHead = () => {
      const { offsetWidth: w, offsetHeight: height } = head;
      set(paper, { d: piece(w, height, { top: "torn", bottom: "perforated" }) });
    };
    return head;
  }

  /** @param {Session} session */
  #passed(session) {
    if (!session.passed.length) return null;
    return h("details", { class: "passed" },
      h("summary", {}, this.#texts.passed(session.passed.length)),
      h("ul", {}, ...session.passed.map((step) =>
        h("li", {}, h("span", {}, step.title), h("span", { class: "when" }, this.#texts.passedIn(step.round))))));
  }

  #draw() {
    this.#drawHead();
    for (const stub of this.#stubs) this.#cut(stub);
  }

  /** Where the hole goes. @param {Stub} stub @returns {[number, number]} */
  #place({ button }) {
    return narrow.matches ? [button.offsetWidth / 2, button.offsetHeight - 24] : [button.offsetWidth - 30, button.offsetHeight / 2];
  }

  /** @param {Stub} stub */
  #cut(stub) {
    if (stub.waiting) return;
    const { offsetWidth: w, offsetHeight: height } = stub.button;
    if (!w) return;
    const [x, y] = this.#place(stub);
    const edges = narrow.matches
      ? piece(w, height, { left: stub.first ? "torn" : "perforated", right: stub.last ? "torn" : "perforated" })
      : piece(w, height, { top: "perforated", bottom: stub.last ? "torn" : "perforated" });
    const cut = stub.verdict ? hole(stub.verdict, x, y, HOLE) : "";
    set(stub.paper, { d: edges + cut });
    set(stub.rim, { d: cut || null, class: `rim ${stub.verdict ?? ""}` });
    set(stub.spot, { cx: x, cy: y });
    stub.spot.style.display = stub.verdict || stub.last ? "none" : "";
  }

  /**
   * @param {(Verdict | null)[]} verdicts
   * @param {number} current the step on show; the number of steps means the end
   * @param {boolean} sent
   */
  update(verdicts, current, sent) {
    const t = this.#texts;
    const words = { ok: t.isOk, broken: t.isBroken, skipped: t.isSkipped };
    this.#progress.textContent = t.progress(verdicts.filter(Boolean).length, this.#count);
    this.#stubs.forEach((stub, i) => {
      const verdict = verdicts[i] ?? null;
      set(stub.button, { "aria-current": !sent && i === current && "step", disabled: sent, "data-verdict": verdict });
      if (i < this.#count) stub.status.textContent = `, ${verdict ? words[verdict] : t.isUnchecked}`;
      if (stub.verdict !== verdict) {
        stub.verdict = verdict;
        this.#cut(stub);
      }
    });
    if (sent) for (const words of this.#stubs[this.#count].button.querySelectorAll("span")) words.textContent = t.sentStub;
  }

  /** Brings the stub of a step into view inside the ticket, without moving the page. @param {number} index */
  reveal(index) {
    const { button } = this.#stubs[index];
    const box = this.#scroller.getBoundingClientRect();
    const at = button.getBoundingClientRect();
    const behavior = calm() ? "auto" : "smooth";
    if (narrow.matches) {
      this.#scroller.scrollBy({ left: at.left + at.width / 2 - box.left - box.width / 2, behavior });
    } else if (at.top < box.top + at.height || at.bottom > box.bottom - at.height) {
      this.#scroller.scrollBy({ top: at.top + at.height / 2 - box.top - box.height / 2, behavior });
    }
  }

  /** The die comes down, the hole opens and the punched-out paper falls. @param {number} index @param {Verdict} verdict */
  async punch(index, verdict) {
    const stub = this.#stubs[index];
    if (calm()) return;
    const [x, y] = this.#place(stub);
    stub.waiting = true;
    const die = svg("path", { class: "die", d: hole(verdict, x, y, HOLE * 1.08) });
    stub.art.append(die);
    try {
      await die.animate([{ transform: "scale(2.1)", opacity: 0 }, { transform: "scale(1)", opacity: 1 }],
        { duration: 95, easing: "cubic-bezier(.6,0,1,.6)" }).finished;
    } finally {
      stub.waiting = false;
      this.#cut(stub);
    }
    stub.button.animate([{ translate: "0 2.5px" }, { translate: "0 -1px" }, { translate: "0 0" }], { duration: 170, easing: "ease-out" });
    void die.animate([{ transform: "scale(1)", opacity: 1 }, { transform: "scale(1.35)", opacity: 0 }],
      { duration: 130, easing: "ease-out" }).finished.finally(() => die.remove());
    const box = stub.art.getBoundingClientRect();
    drop(verdict, box.left + x, box.top + y);
  }

  /** The middle of every hole on the screen. @returns {{ verdict: Verdict, x: number, y: number }[]} */
  holes() {
    return this.#stubs.flatMap((stub) => {
      if (!stub.verdict) return [];
      const box = stub.art.getBoundingClientRect();
      const [x, y] = this.#place(stub);
      return [{ verdict: stub.verdict, x: box.left + x, y: box.top + y }];
    });
  }
}

/** @param {Verdict} verdict @param {number} size */
const chad = (verdict, size) =>
  svg("svg", { class: "chad", width: size * 1.3, height: size * 1.3, viewBox: "-16 -16 32 32" }, svg("path", { d: hole(verdict, 0, 0, 25) }));

const desk = () => /** @type {HTMLElement} */ (document.getElementById("chads"));

/** One bit of paper falls off the ticket and is gone. @param {Verdict} verdict @param {number} x @param {number} y */
function drop(verdict, x, y) {
  const paper = chad(verdict, HOLE);
  desk().append(paper);
  const side = (Math.random() - 0.35) * 70;
  const turn = 200 + Math.random() * 260;
  const start = `translate(${x}px, ${y}px) translate(-50%, -50%)`;
  void paper.animate([
    { transform: `${start} rotate3d(1,.4,.3,0deg)`, opacity: 1 },
    { transform: `${start} translate(${side * 0.45}px, 26px) rotate3d(1,.4,.3,${turn * 0.4}deg)`, opacity: 1, offset: 0.35 },
    { transform: `${start} translate(${side}px, 190px) rotate3d(1,.4,.3,${turn}deg)`, opacity: 0 },
  ], { duration: 720, easing: "cubic-bezier(.35,0,.8,.7)" }).finished.finally(() => paper.remove());
}

/** All the paper from the holes comes down at once and stays lying at the bottom of the desk. @param {{ verdict: Verdict, x: number, y: number }[]} holes */
export function pour(holes) {
  if (calm() || !holes.length) return;
  const bits = Math.min(110, Math.max(64, holes.length * 5), innerWidth / 11);
  for (let i = 0; i < bits; i++) {
    const { verdict, x, y } = holes[i % holes.length];
    const paper = chad(verdict, HOLE * (0.75 + Math.random() * 0.3));
    desk().append(paper);
    const from = Math.max(-20, Math.min(innerHeight, y));
    // Two random numbers make a heap: more paper in the middle, less at the sides.
    const to = innerWidth * (0.04 + 0.92 * (Math.random() * 0.6 + Math.random() * 0.4));
    const down = innerHeight - 5 - Math.random() * 13;
    const flat = Math.random() * 360;
    const at = (/** @type {number} */ px, /** @type {number} */ py) => `translate(${px}px, ${py}px) translate(-50%, -50%)`;
    void paper.animate([
      { transform: `${at(x, from)} rotate(0deg) rotateX(0deg)`, easing: "cubic-bezier(.2,.6,.5,1)" },
      { transform: `${at(x + (to - x) * 0.45, from - 40 - Math.random() * 120)} rotate(${flat / 2}deg) rotateX(${200 + flat}deg)`, offset: 0.3, easing: "cubic-bezier(.5,0,.85,.75)" },
      { transform: `${at(to, down)} rotate(${flat}deg) rotateX(${720 + 30 + Math.random() * 30}deg)` },
    ], { duration: 1300 + Math.random() * 1100, delay: Math.random() * 260, fill: "both" });
  }
}
