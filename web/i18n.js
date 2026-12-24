// Every text of the page, in English and Czech. The Czech half is typed by the English one,
// so a missing key fails the type check; test/i18n.test.js compares the two at run time.

/** @param {number} n @param {string} one @param {string} many */
const en1 = (n, one, many) => `${n} ${n === 1 ? one : many}`;

/** Czech counts in three forms: 1 krok, 2 kroky, 5 kroků. @param {number} n @param {string} one @param {string} few @param {string} many */
const cs1 = (n, one, few, many) => `${n} ${n === 1 ? one : n >= 2 && n <= 4 ? few : many}`;

const en = {
  // Around the page
  language: "Language",
  keys: "Keys",
  close: "Close",
  showAll: "Show all of it",
  showLess: "Show less",

  // The ticket
  ticket: "Steps to check",
  round: (/** @type {number} */ n) => `Round ${n}`,
  commit: (/** @type {string} */ hash) => `Commit ${hash}`,
  dirty: "with changes that are not committed",
  progress: (/** @type {number} */ done, /** @type {number} */ all) => `${done} of ${all} checked`,
  finishStub: "Look over and send",
  finishShort: "Send",
  sentStub: "Sent",
  passed: (/** @type {number} */ n) => `${en1(n, "step", "steps")} passed earlier`,
  passedIn: (/** @type {number} */ n) => `round ${n}`,

  // Verdicts
  ok: "OK",
  broken: "Broken",
  skipped: "Skip",
  isOk: "OK",
  isBroken: "broken",
  isSkipped: "skipped",
  isUnchecked: "not checked",
  verdicts: "Does it work?",
  markedOk: (/** @type {string} */ title) => `${title}: marked OK`,
  markedBroken: (/** @type {string} */ title) => `${title}: marked broken`,
  markedSkipped: (/** @type {string} */ title) => `${title}: skipped`,
  takenBack: (/** @type {string} */ title) => `${title}: not checked again`,
  takeBack: "Take it back",
  previous: "Previous",
  next: "Next",

  // The step
  stepOf: (/** @type {number} */ n, /** @type {number} */ all) => `Step ${n} of ${all}`,
  openNew: "Open the new version",
  openOld: "Open the old version",
  newTab: "opens in a new tab",
  whatToDo: "What to do",
  before: "Before",
  now: "Now",
  nowAlone: "What you should see",
  cleanup: "Afterwards",
  fixed: "What the agent changed",
  youWrote: (/** @type {number} */ round) => `What you wrote in round ${round}`,
  youMarked: (/** @type {number} */ round) => `In round ${round} you marked it broken, without a note.`,

  // The note
  note: "Note",
  noteBroken: "What did you see instead?",
  saving: "Saving",
  saved: "Saved",
  notSaved: "Not saved, trying again",
  notSavedWhy: (/** @type {string} */ why) => `Not saved. ${why}`,
  noteTooLong: (/** @type {number} */ over) => `Shorten it by ${en1(over, "character", "characters")}, then it gets saved.`,
  offline: "handcheck is not answering. Keep this tab open: what you wrote stays here and gets saved as soon as it answers.",
  backOnline: "handcheck is back and everything is saved.",

  // Screenshots
  shots: "Screenshots",
  addShot: "Add a screenshot",
  pasteHint: "You can also paste it or drop it anywhere.",
  dropHere: "Drop the screenshot",
  shot: (/** @type {number} */ n) => `Screenshot ${n}`,
  enlarge: (/** @type {number} */ n) => `Enlarge screenshot ${n}`,
  removeShot: (/** @type {number} */ n) => `Remove screenshot ${n}`,
  retryShot: "Try again",
  uploading: "Saving",
  shotAdded: "Screenshot added",
  shotRemoved: "Screenshot removed",
  shotFailed: "Not saved",
  shotType: "That is not a PNG, JPEG, WebP or GIF image.",
  shotSize: "That image is over 10 MB.",
  shotCount: "A step can hold 10 screenshots.",
  shotNotRemoved: "The screenshot could not be removed. Try it again.",

  // Before sending
  finishReady: "Ready to send",
  finishLeft: (/** @type {number} */ n) => `${en1(n, "step is", "steps are")} not checked yet`,
  finishNothing: "Nothing is checked yet",
  finishNothingText: "Mark at least one step, then you can send the results.",
  goesBack: (/** @type {number} */ n) => `${en1(n, "step goes", "steps go")} back to the agent for fixing`,
  areSkipped: (/** @type {number} */ n) => `${en1(n, "step is", "steps are")} skipped`,
  skippedText: "Skipped is not OK. It comes back only when you ask for it.",
  areUnchecked: (/** @type {number} */ n) => `${en1(n, "step is", "steps are")} not checked`,
  uncheckedText: "Not checked is not OK. It comes back in the next round.",
  areOk: (/** @type {number} */ n) => `${en1(n, "step is", "steps are")} OK`,
  noNote: "No note",
  shotCountText: (/** @type {number} */ n) => en1(n, "screenshot", "screenshots"),
  send: "Send to the agent",
  sendLeft: (/** @type {number} */ n) => `Send with ${en1(n, "step", "steps")} not checked`,
  sending: "Sending",
  firstUnchecked: "Go to the first one not checked",
  sendUnsaved: "Not sent, because something is not saved yet. Try it again in a moment.",
  sendShots: "Not sent, because a screenshot is not saved. Save it again or remove it.",
  sendFailed: "Not sent, handcheck is not answering. Your answers are safe, try it again.",
  sendRefused: (/** @type {string} */ why) => `Not sent. ${why}`,

  // After sending
  allOk: "Everything works",
  allOkText: (/** @type {number} */ n) => (n === 1 ? "The step is OK and the agent knows." : `All ${n} steps are OK and the agent knows.`),
  sentBack: (/** @type {number} */ n) => `Sent, ${en1(n, "step goes", "steps go")} back for fixing`,
  sentBackText: "The agent has your notes. When it is done, it opens a new round with only what needs another look.",
  sentOpen: "Sent, nothing is broken",
  sentOpenText: (/** @type {number} */ n) => `${en1(n, "step is", "steps are")} still not marked OK, and the agent knows that.`,
  closeTab: "You can close this tab.",

  // When there is no ticket to show
  loading: "Opening the ticket",
  noKey: "This address is not complete",
  noKeyText: "Open the whole address that handcheck printed in the terminal, with the part after #.",
  gone: "handcheck is not running",
  goneText: "Run the same command again. Your saved answers are still there.",
  retry: "Try again",
  alreadySent: "These results are already sent",
  alreadySentText: "The next round opens in a new tab.",
  broke: "The ticket did not open",

  // Help
  help: {
    ok: "Mark it OK",
    broken: "Mark it broken and write what you saw",
    skipped: "Skip it",
    move: "Previous and next step",
    note: "Write a note",
    leave: "Leave the note, so the keys work again",
    paste: "Add a screenshot",
    help: "Show these keys",
  },
};

/** @typedef {typeof en} Texts */

/** @type {Texts} */
const cs = {
  language: "Jazyk",
  keys: "Klávesy",
  close: "Zavřít",
  showAll: "Zobrazit celé",
  showLess: "Zobrazit méně",

  ticket: "Kroky ke kontrole",
  round: (n) => `${n}. kolo`,
  commit: (hash) => `Commit ${hash}`,
  dirty: "a k tomu necommitnuté změny",
  progress: (done, all) => `Zkontrolováno ${done} z ${all}`,
  finishStub: "Projít a odeslat",
  finishShort: "Odeslat",
  sentStub: "Odesláno",
  passed: (n) => `${cs1(n, "krok prošel", "kroky prošly", "kroků prošlo")} už dřív`,
  passedIn: (n) => `${n}. kolo`,

  ok: "OK",
  broken: "Nefunguje",
  skipped: "Přeskočit",
  isOk: "OK",
  isBroken: "nefunguje",
  isSkipped: "přeskočeno",
  isUnchecked: "nezkontrolováno",
  verdicts: "Funguje to?",
  markedOk: (title) => `${title}: označeno jako OK`,
  markedBroken: (title) => `${title}: označeno, že nefunguje`,
  markedSkipped: (title) => `${title}: přeskočeno`,
  takenBack: (title) => `${title}: znovu nezkontrolováno`,
  takeBack: "Vzít zpět",
  previous: "Předchozí",
  next: "Další",

  stepOf: (n, all) => `Krok ${n} z ${all}`,
  openNew: "Otevřít novou verzi",
  openOld: "Otevřít starou verzi",
  newTab: "otevře se v nové kartě",
  whatToDo: "Co udělat",
  before: "Předtím",
  now: "Teď",
  nowAlone: "Co máš vidět",
  cleanup: "Po kontrole",
  fixed: "Co agent změnil",
  youWrote: (round) => `Tvoje poznámka z ${round}. kola`,
  youMarked: (round) => `V ${round}. kole to nefungovalo, poznámka chybí.`,

  note: "Poznámka",
  noteBroken: "Co se stalo místo toho?",
  saving: "Ukládám",
  saved: "Uloženo",
  notSaved: "Neuloženo, zkouším to znovu",
  notSavedWhy: (why) => `Neuloženo. ${why}`,
  noteTooLong: (over) => `Zkrať to o ${cs1(over, "znak", "znaky", "znaků")}, pak se to uloží.`,
  offline: "handcheck neodpovídá. Nech tuhle kartu otevřenou: tvůj text tu zůstane a uloží se, jakmile se ozve.",
  backOnline: "handcheck zase odpovídá a všechno je uložené.",

  shots: "Snímky obrazovky",
  addShot: "Přidat snímek",
  pasteHint: "Můžeš ho i vložit ze schránky nebo přetáhnout kamkoli.",
  dropHere: "Pusť snímek sem",
  shot: (n) => `Snímek ${n}`,
  enlarge: (n) => `Zvětšit snímek ${n}`,
  removeShot: (n) => `Odebrat snímek ${n}`,
  retryShot: "Zkusit znovu",
  uploading: "Ukládám",
  shotAdded: "Snímek přidán",
  shotRemoved: "Snímek odebrán",
  shotFailed: "Neuloženo",
  shotType: "Tohle není obrázek PNG, JPEG, WebP ani GIF.",
  shotSize: "Obrázek má víc než 10 MB.",
  shotCount: "Ke kroku se vejde 10 snímků.",
  shotNotRemoved: "Snímek se nepodařilo odebrat. Zkus to znovu.",

  finishReady: "Můžeš odeslat",
  finishLeft: (n) => `Ještě ${cs1(n, "krok není zkontrolovaný", "kroky nejsou zkontrolované", "kroků není zkontrolovaných")}`,
  finishNothing: "Zatím není nic zkontrolováno",
  finishNothingText: "Označ aspoň jeden krok, pak půjde výsledky odeslat.",
  goesBack: (n) => `${cs1(n, "krok jde", "kroky jdou", "kroků jde")} zpátky agentovi k opravě`,
  areSkipped: (n) => cs1(n, "krok je přeskočený", "kroky jsou přeskočené", "kroků je přeskočených"),
  skippedText: "Přeskočené není OK. Vrátí se, jen když si o to řekneš.",
  areUnchecked: (n) => cs1(n, "krok není zkontrolovaný", "kroky nejsou zkontrolované", "kroků není zkontrolovaných"),
  uncheckedText: "Nezkontrolované není OK. Vrátí se v dalším kole.",
  areOk: (n) => cs1(n, "krok je OK", "kroky jsou OK", "kroků je OK"),
  noNote: "Bez poznámky",
  shotCountText: (n) => cs1(n, "snímek", "snímky", "snímků"),
  send: "Odeslat agentovi",
  sendLeft: (n) => `Odeslat, i když ${cs1(n, "krok není zkontrolovaný", "kroky nejsou zkontrolované", "kroků není zkontrolovaných")}`,
  sending: "Odesílám",
  firstUnchecked: "Přejít na první nezkontrolovaný",
  sendUnsaved: "Neodesláno, protože ještě není všechno uložené. Zkus to za chvilku znovu.",
  sendShots: "Neodesláno, protože jeden snímek není uložený. Ulož ho znovu, nebo ho odeber.",
  sendFailed: "Neodesláno, handcheck neodpovídá. Odpovědi máš uložené, zkus to znovu.",
  sendRefused: (why) => `Neodesláno. ${why}`,

  allOk: "Všechno funguje",
  allOkText: (n) => (n === 1 ? "Krok je OK a agent to ví." : `${cs1(n, "krok je", "kroky jsou", "kroků je")} OK a agent to ví.`),
  sentBack: (n) => `Odesláno, ${cs1(n, "krok jde", "kroky jdou", "kroků jde")} zpátky k opravě`,
  sentBackText: "Agent má tvoje poznámky. Až bude mít hotovo, otevře nové kolo jen s tím, co je potřeba projít znovu.",
  sentOpen: "Odesláno, nic není rozbité",
  sentOpenText: (n) => `${cs1(n, "krok ještě není označený", "kroky ještě nejsou označené", "kroků ještě není označených")} jako OK a agent to ví.`,
  closeTab: "Tuhle kartu můžeš zavřít.",

  loading: "Otevírám lístek",
  noKey: "Adresa není celá",
  noKeyText: "Otevři celou adresu, kterou handcheck vypsal v terminálu, i s částí za #.",
  gone: "handcheck neběží",
  goneText: "Spusť znovu stejný příkaz. Uložené odpovědi tam pořád jsou.",
  retry: "Zkusit znovu",
  alreadySent: "Tyhle výsledky už jsou odeslané",
  alreadySentText: "Další kolo se otevře v nové kartě.",
  broke: "Lístek se nepodařilo otevřít",

  help: {
    ok: "Označit jako OK",
    broken: "Označit, že nefunguje, a napsat proč",
    skipped: "Přeskočit",
    move: "Předchozí a další krok",
    note: "Napsat poznámku",
    leave: "Odejít z poznámky, ať zase fungují klávesy",
    paste: "Přidat snímek",
    help: "Ukázat tyhle klávesy",
  },
};

/** @typedef {"en" | "cs"} Language */

/** @type {Record<Language, Texts>} */
export const texts = { en, cs };

/** @type {[Language, string][]} */
export const languages = [["en", "English"], ["cs", "Čeština"]];

/** @param {unknown} value @returns {value is Language} */
export const isLanguage = (value) => value === "en" || value === "cs";
