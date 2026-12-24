// Every text of the demo app. The plan in ../plan.js quotes the buttons, so change both together.

/** @param {number} n */
const dnyCs = (n) => (n === 1 ? "den" : n >= 2 && n <= 4 ? "dny" : "dní");

const en = {
  startOver: "Start over",
  addPlant: "Add a plant",
  water: "Water",
  remove: "Remove",
  undo: "Undo",
  watered: /** @param {string} name */ (name) => `${name} has been watered.`,
  since: /** @param {number} days */ (days) =>
    days === 0 ? "Watered today" : `${days} ${days === 1 ? "day" : "days"} without water`,
  every: /** @param {number} days */ (days) => `Needs water every ${days} days`,
  lookAhead: "Look ahead",
  ahead: /** @param {number} days */ (days) => (days === 0 ? "Today" : `In ${days} ${days === 1 ? "day" : "days"}`),
  headline: /** @param {string[]} names @param {number} ahead */ (names, ahead) => {
    const list = new Intl.ListFormat("en").format(names);
    if (ahead === 0) return names.length === 0 ? "Nobody is thirsty." : `${list} ${names.length === 1 ? "is" : "are"} thirsty.`;
    return `In ${ahead} ${ahead === 1 ? "day" : "days"}, ${names.length === 0 ? "nobody" : list} will be thirsty.`;
  },
  name: "Name",
  needsWater: "Needs water",
  interval: /** @param {number} days */ (days) => `Every ${days} days`,
  putOnSill: "Put it on the sill",
  cancel: "Cancel",
  kinds: { basil: "Basil", fern: "Fern", monstera: "Monstera", lily: "Peace lily", cactus: "Cactus", sprout: "" },
  old: {
    title: "Plant list",
    plant: "Plant",
    last: "Last watered",
    every: "Water every",
    ago: /** @param {number} days */ (days) => `${days} ${days === 1 ? "day" : "days"} ago`,
    days: /** @param {number} days */ (days) => `${days} days`,
    thanks: "Thanks",
  },
};

/** @type {typeof en} */
const cs = {
  startOver: "Začít znovu",
  addPlant: "Přidat kytku",
  water: "Zalít",
  remove: "Odebrat",
  undo: "Vrátit",
  watered: (name) => `${name}: zalito.`,
  since: (days) => (days === 0 ? "Dnes zalito" : `${days} ${dnyCs(days)} bez vody`),
  every: (days) => `Zalévat po ${days} dnech`,
  lookAhead: "Podívat se dopředu",
  ahead: (days) => (days === 0 ? "Dnes" : `Za ${days} ${dnyCs(days)}`),
  headline: (names, ahead) => {
    const list = new Intl.ListFormat("cs").format(names);
    if (ahead === 0) return names.length === 0 ? "Nikdo nemá žízeň." : `Žízeň ${names.length === 1 ? "má" : "mají"} ${list}.`;
    const when = `Za ${ahead} ${dnyCs(ahead)}`;
    if (names.length === 0) return `${when} nebude mít žízeň nikdo.`;
    return `${when} ${names.length === 1 ? "bude" : "budou"} mít žízeň ${list}.`;
  },
  name: "Jméno",
  needsWater: "Jak často zalévat",
  interval: (days) => `Po ${days} dnech`,
  putOnSill: "Postavit na parapet",
  cancel: "Zrušit",
  kinds: { basil: "Bazalka", fern: "Kapradina", monstera: "Monstera", lily: "Lopatkovec", cactus: "Kaktus", sprout: "" },
  old: {
    title: "Seznam kytek",
    plant: "Kytka",
    last: "Naposledy zalito",
    every: "Zalévat po",
    ago: (days) => `před ${days} ${days === 1 ? "dnem" : "dny"}`,
    days: (days) => `${days} dnech`,
    thanks: "Díky",
  },
};

/** @param {string} lang */
export const stringsFor = (lang) => (lang === "cs" ? cs : en);
