// Puts the page together: opens the session, moves between steps, and sends the results.
import { COMMENT, lookUp, NOTE_LIMIT, nextUnchecked, Refused, Saver, settle, verdictOf } from "./answers.js";
import { createClient } from "./client.js";
import { button, calm, chord, folded, h, set, svg } from "./dom.js";
import { FinishView, sentView } from "./finish.js";
import { isLanguage, languages, texts } from "./i18n.js";
import { piece } from "./paper.js";
import { problem, Shots } from "./shots.js";
import { StepView } from "./step.js";
import { pour, Ticket } from "./ticket.js";

/** @typedef {import("./answers.js").Draft} Draft */
/** @typedef {import("./answers.js").Session} Session */
/** @typedef {import("./answers.js").Verdict} Verdict */
/** @typedef {import("./i18n.js").Language} Language */

const LANGUAGE = "handcheck.language";
/** How long the punched hole is on show before the next step comes. */
const BEAT = 560;

const root = /** @type {HTMLElement} */ (document.getElementById("app"));
const live = /** @type {HTMLElement} */ (document.getElementById("live"));

/** @returns {Language | null} */
function chosenLanguage() {
  try {
    const value = localStorage.getItem(LANGUAGE);
    return isLanguage(value) ? value : null;
  } catch {
    return null;
  }
}

/** @type {Language} */
let language = chosenLanguage() ?? (navigator.language.startsWith("cs") ? "cs" : "en");
let t = texts[language];
/** Draws the page again in the current language. */
let redraw = () => {};

/** @param {Language} next */
function speak(next) {
  language = next;
  t = texts[next];
  document.documentElement.lang = next;
}

/** @param {string} text */
function say(text) {
  // The same sentence twice in a row would not be read out again.
  live.textContent = live.textContent === text ? `${text}\u00a0` : text;
}

function top() {
  return h("header", { class: "top" },
    h("p", { class: "brand" }, "handcheck"),
    h("div", { class: "languages", role: "group", "aria-label": t.language }, ...languages.map(([code, name]) =>
      button({ class: "quiet", lang: code, "aria-pressed": `${code === language}`, "data-language": code }, () => {
        speak(code);
        try {
          localStorage.setItem(LANGUAGE, code);
        } catch {
          // Private windows may refuse it; the choice then lasts as long as the tab.
        }
        redraw();
        /** @type {HTMLElement | null} */ (document.querySelector(`[data-language="${code}"]`))?.focus();
      }, name))),
    button({ class: "quiet", "aria-keyshortcuts": "?" }, showHelp, t.keys));
}

/** @param {string} kind @param {string} label @param {...Node} content */
function dialog(kind, label, ...content) {
  const back = document.activeElement;
  const box = h("dialog", { class: kind, "aria-label": label }, ...content, button({ class: "quiet shut" }, () => box.close(), t.close));
  box.addEventListener("click", (event) => event.target === box && box.close());
  box.addEventListener("close", () => {
    box.remove();
    if (back instanceof HTMLElement) back.focus({ preventScroll: true });
  });
  document.body.append(box);
  box.showModal();
}

function showHelp() {
  const keys = t.help;
  /** @type {[string[], string][]} */
  const rows = [[["1"], keys.ok], [["2"], keys.broken], [["3"], keys.skipped], [["←", "→", "J", "K"], keys.move],
    [["O"], keys.open], [["N"], keys.note], [[chord("Enter")], keys.onward], [["Esc"], keys.leave], [[chord("V")], keys.paste], [["?"], keys.help]];
  dialog("help", t.keys, h("h2", {}, t.keys), h("dl", {}, ...rows.flatMap(([names, text]) =>
    [h("dt", {}, ...names.map((name) => h("kbd", {}, name))), h("dd", {}, text)])));
}

/** A lone stub with a message, for when there is no ticket. @param {() => { title: string, text?: string, again?: boolean }} words @param {string} [kind] */
function notice(words, kind = "") {
  redraw = () => {
    const { title, text, again } = words();
    const paper = svg("path", { class: "paper" });
    const stub = h("main", { class: `notice ${kind}` }, svg("svg", { class: "art", "aria-hidden": "true" }, paper),
      h("h1", {}, title), text && h("p", {}, text), again && button({ class: "send" }, () => location.reload(), t.retry));
    root.replaceChildren(top(), stub);
    const cut = () => set(paper, { d: piece(stub.offsetWidth, stub.offsetHeight, { top: "torn", bottom: "torn" }) });
    new ResizeObserver(cut).observe(stub);
    document.title = `${title} | handcheck`;
  };
  redraw();
}

const alreadySent = () => notice(() => ({ title: t.alreadySent, text: `${t.alreadySentText} ${t.closeTab}` }));

/** @param {Session} session @param {import("./client.js").Client} api */
function open(session, api) {
  const { steps } = session;
  /** @type {Map<string, Draft>} */
  const drafts = new Map(steps.map(({ id }) => {
    const answer = lookUp(session.answers, id);
    return [id, { verdict: answer?.verdict ?? null, note: answer?.note ?? "" }];
  }));
  drafts.set(COMMENT, { verdict: null, note: session.comment ?? "" });
  const draftOf = (/** @type {string} */ id) => /** @type {Draft} */ (drafts.get(id));
  const verdicts = () => steps.map(({ id }) => draftOf(id).verdict);

  /** Steps the person touched here, so that "Saved" never shows before there was anything to save. @type {Set<string>} */
  const touched = new Set();
  /** Steps whose save the server refused, as opposed to not answering. @type {Set<string>} */
  const refusals = new Set();
  let current = Math.max(0, nextUnchecked(verdicts(), steps.length - 1));
  if (steps.length && verdicts().every(Boolean)) current = steps.length;
  let over = false;
  let sending = false;
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let moving;
  /** @type {StepView | null} */
  let view = null;
  /** @type {FinishView | null} */
  let finish = null;
  /** @type {Ticket} */
  let ticket;
  const main = h("main");
  const banner = h("p", { class: "banner", role: "status", hidden: true });

  /** @param {string} id @param {Draft} draft @param {boolean} [leaving] */
  const store = (id, draft, leaving) => (id === COMMENT ? api.saveComment(draft.note, leaving) : api.save(id, draft, leaving));
  const saver = new Saver(async (id, draft) => {
    try {
      if (draft.note.length > NOTE_LIMIT) throw new Refused(413, "too long");
      await store(id, draft);
      refusals.delete(id);
    } catch (error) {
      if (error instanceof Refused) {
        refusals.add(id);
        if (error.status === 409) end(alreadySent);
      }
      throw error;
    }
  }, (id) => {
    if (id === (steps[current]?.id ?? COMMENT)) drawSaved();
    drawBanner();
  });
  const shots = new Shots(api, (id) => {
    if (!over && shots.of(id).some((shot) => shot.refused === 409)) end(alreadySent);
    if (id === steps[current]?.id) view?.drawShots();
  });
  for (const { id } of steps) shots.known(id, lookUp(session.answers, id)?.shots ?? []);

  function drawSaved() {
    const id = steps[current]?.id ?? COMMENT;
    const over = draftOf(id).note.length - NOTE_LIMIT;
    (view ?? finish)?.drawSaved(touched.has(id) ? saver.state(id) : "none", over > 0 ? t.noteTooLong(over) : refusals.has(id) ? t.refused : "");
  }

  let lost = false;
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let fading;
  function drawBanner() {
    const now = saver.failing && refusals.size === 0;
    if (now === lost) return;
    lost = now;
    clearTimeout(fading);
    banner.textContent = lost ? t.offline : t.backOnline;
    set(banner, { hidden: false, "data-state": lost ? "lost" : "back" });
    if (!lost) fading = setTimeout(() => set(banner, { hidden: true }), 5000);
  }

  /** Nothing can be changed any more. @param {() => void} show */
  function end(show) {
    over = true;
    clearTimeout(moving);
    show();
  }

  function draw() {
    view = null;
    finish = null;
    if (current < steps.length) {
      const step = steps[current];
      view = new StepView({ step, index: current, all: steps.length, draft: draftOf(step.id), previous: lookUp(session.previous, step.id) }, shots, t, {
        mark: decide,
        takeBack,
        write: (note) => change(step.id, { note }),
        previous: () => go(current - 1),
        next: () => go(current + 1),
        stay,
        addShots: (files) => addShots(step.id, files),
        removeShot: (shot) => removeShot(step.id, shot),
        retryShot: async (shot) => { if (await shots.retry(step.id, shot)) say(t.shotAdded); },
        enlarge: (url, label) => dialog("picture", label, h("img", { src: url, alt: label })),
      });
      main.replaceChildren(view.element);
      shots.load(step.id);
      drawSaved();
    } else {
      finish = new FinishView(steps.map((step) => ({ step, draft: draftOf(step.id), shots: shots.of(step.id).length })), draftOf(COMMENT).note, t, {
        pick: go,
        send,
        write: (note) => change(COMMENT, { note }),
      });
      finish.draw(sending);
      main.replaceChildren(finish.element);
      drawSaved();
    }
    ticket.update(verdicts(), current, false);
  }

  /** Calls off the move to the next step: the person has turned to something on this one. */
  function stay() {
    clearTimeout(moving);
    moving = undefined;
  }

  /** @param {number} index */
  function go(index) {
    // Nothing may change between the last save and the results.
    if (over || sending || index < 0 || index > steps.length) return;
    stay();
    void saver.flush();
    current = index;
    draw();
    ticket.reveal(index);
    scrollTo({ top: 0 });
    (view ?? finish)?.heading.focus({ preventScroll: true });
  }

  /** @param {string} id @param {Partial<Draft>} part @param {boolean} [now] */
  function change(id, part, now = false) {
    const draft = { ...draftOf(id), ...part };
    drafts.set(id, draft);
    touched.add(id);
    saver.set(id, draft, { now });
  }

  /** Where to go from a step that has its verdict. */
  function afterVerdict() {
    const next = nextUnchecked(verdicts(), current);
    return next < 0 ? steps.length : next;
  }

  /** The note is finished. Without a verdict it is only a note, and the step stays open. */
  function onward() {
    if (view) go(draftOf(steps[current].id).verdict ? afterVerdict() : current + 1);
    else finish?.focusMain();
  }

  /** @param {Verdict} verdict */
  function decide(verdict) {
    if (over || !view) return;
    const { id, title } = steps[current];
    const again = draftOf(id).verdict === verdict;
    // A key held or hit twice must not run into the next step.
    if (again && moving) return;
    stay();
    if (!again) {
      change(id, { verdict }, true);
      void ticket.punch(current, verdict);
      ticket.update(verdicts(), current, false);
      view.drawAnswer(verdict);
      say({ ok: t.markedOk, broken: t.markedBroken, skipped: t.markedSkipped }[verdict](title));
    }
    if (verdict === "broken") {
      view.focusNote();
      return;
    }
    const next = afterVerdict();
    moving = setTimeout(() => go(next), calm() ? BEAT / 2 : BEAT);
  }

  function takeBack() {
    if (over || !view) return;
    stay();
    const { id, title } = steps[current];
    change(id, { verdict: null }, true);
    ticket.update(verdicts(), current, false);
    view.drawAnswer(null);
    view.heading.focus({ preventScroll: true });
    say(t.takenBack(title));
  }

  /** @param {string} id @param {Iterable<Blob>} files */
  function addShots(id, files) {
    if (over || !view) return;
    stay();
    for (const file of files) {
      const why = problem(file, shots.of(id).length);
      if (why) warn(t[why]);
      else void shots.add(id, file).then((saved) => { if (saved) say(t.shotAdded); });
    }
    view.showShots();
  }

  /** @param {string} id @param {import("./shots.js").Shot} shot */
  async function removeShot(id, shot) {
    if (await shots.remove(id, shot)) {
      say(t.shotRemoved);
      if (steps[current]?.id === id) view?.focusAdd();
    } else warn(t.shotNotRemoved);
  }

  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let warning;
  const toast = h("p", { class: "toast", role: "alert" });
  /** @param {string} text */
  function warn(text) {
    toast.textContent = text;
    clearTimeout(warning);
    warning = setTimeout(() => { toast.textContent = ""; }, 6000);
  }

  async function send() {
    if (sending || over) return;
    sending = true;
    finish?.draw(true);
    let trouble = "";
    try {
      const obstacle = await settle(saver, shots);
      if (obstacle) trouble = t[obstacle];
      else {
        const results = await api.send();
        end(() => showSent(results));
        return;
      }
    } catch (error) {
      if (error instanceof Refused && error.status === 409) {
        end(alreadySent);
        return;
      }
      trouble = error instanceof Refused ? t.sendRefused(error.status === 400 ? t.finishNothingText : t.refused) : t.sendFailed;
    } finally {
      sending = false;
    }
    finish?.draw(false, trouble);
  }

  /** @param {import("./answers.js").Results} results */
  function showSent(results) {
    view = null;
    finish = null;
    const drawSent = () => {
      const sent = sentView(results, t);
      main.replaceChildren(sent.element);
      ticket.update(verdicts(), -1, true);
      return sent;
    };
    redraw = () => {
      frame();
      drawSent();
    };
    scrollTo({ top: 0 });
    drawSent().heading.focus({ preventScroll: true });
    if (results.done) pour(ticket.holes());
  }

  /** Everything around the current view; the language may have changed. */
  function frame() {
    document.title = `${session.title} | handcheck`;
    ticket = new Ticket(session, t, { pick: go, finish: () => go(steps.length) });
    root.replaceChildren(top(), banner, session.summary ? h("div", { class: "summary" }, ...folded(session.summary, 260, t)) : "", ticket.element, main, toast);
  }

  redraw = () => {
    frame();
    draw();
    ticket.reveal(current);
  };
  redraw();

  addEventListener("keydown", (event) => {
    const { target } = event;
    if (!over && target instanceof HTMLTextAreaElement && event.key === "Enter" && (event.metaKey || event.ctrlKey) && !event.isComposing) {
      event.preventDefault();
      // Held down it would run through the steps.
      if (!event.repeat) onward();
      return;
    }
    if (over || event.ctrlKey || event.metaKey || event.altKey || document.querySelector("dialog")) return;
    if (target instanceof HTMLTextAreaElement || target instanceof HTMLInputElement) {
      if (event.key === "Escape") (view ?? finish)?.heading.focus({ preventScroll: true });
      return;
    }
    const verdict = verdictOf(event);
    const key = event.key.toLowerCase();
    if (verdict && view) {
      if (!event.repeat) decide(verdict);
    } else if (key === "j" || key === "arrowright") go(current + 1);
    else if (key === "k" || key === "arrowleft") go(current - 1);
    else if (key === "n" && view) view.focusNote();
    else if (key === "o" && view) {
      if (!event.repeat) view.visit();
    }
    else if (key === "?") showHelp();
    else return;
    event.preventDefault();
  });

  /** @param {DataTransfer | null} data */
  const images = (data) => [...data?.files ?? []];
  addEventListener("paste", (event) => {
    const files = images(event.clipboardData);
    if (!files.length || !view || over) return;
    event.preventDefault();
    addShots(steps[current].id, files);
  });
  const dragging = (/** @type {DragEvent} */ event) => event.dataTransfer?.types.includes("Files");
  addEventListener("dragover", (event) => {
    if (!dragging(event)) return;
    event.preventDefault();
    if (view && !over) set(main, { "data-drop": t.dropHere });
  });
  addEventListener("dragleave", (event) => { if (!event.relatedTarget) set(main, { "data-drop": null }); });
  addEventListener("drop", (event) => {
    if (!dragging(event)) return;
    event.preventDefault();
    set(main, { "data-drop": null });
    if (view) addShots(steps[current].id, images(event.dataTransfer));
  });

  document.addEventListener("visibilitychange", () => { if (document.hidden && !over) void saver.flush(); });
  addEventListener("pagehide", () => {
    if (!over) for (const [id, draft] of saver.unsaved()) void store(id, draft, true).catch(() => {});
  });
  addEventListener("beforeunload", (event) => {
    // A text that is only waiting for its turn goes out with pagehide; ask only when it could be lost.
    if (!over && (saver.failing || shots.unsaved)) event.preventDefault();
  });
}

async function start() {
  speak(language);
  const key = location.hash.slice(1);
  if (!key) return notice(() => ({ title: t.noKey, text: t.noKeyText }));
  notice(() => ({ title: t.loading }), "loading");
  const api = createClient(key);
  try {
    const session = await api.session();
    speak(chosenLanguage() ?? (isLanguage(session.language) ? session.language : "en"));
    open(session, api);
  } catch (error) {
    if (!(error instanceof Refused) && !(error instanceof TypeError) && !(error instanceof DOMException)) console.error(error);
    if (error instanceof Refused && error.status === 403) notice(() => ({ title: t.noKey, text: t.noKeyText }));
    else if (error instanceof Refused && error.status === 409) alreadySent();
    else if (error instanceof Refused) notice(() => ({ title: t.broke, text: t.refused, again: true }));
    else notice(() => ({ title: t.gone, text: t.goneText, again: true }));
  }
}

addEventListener("hashchange", () => location.reload());
void start();
