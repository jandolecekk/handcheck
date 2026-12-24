import { drawPlant } from "./plants.js";
import { freshSill, isThirsty, withSince } from "./sill.js";
import { stringsFor } from "./strings.js";

/** @typedef {import("./sill.js").Plant} Plant */

const STORAGE = "droop-sill";
const text = stringsFor(document.documentElement.lang);

/** @template {HTMLElement} T @param {string} id @param {new () => T} type */
function element(id, type) {
  const found = document.getElementById(id);
  if (!(found instanceof type)) throw new Error(`#${id} is missing`);
  return found;
}

const sill = element("sill", HTMLUListElement);
const slider = element("ahead", HTMLInputElement);
const undoBar = element("undo-bar", HTMLDivElement);
const dialog = element("new-plant", HTMLDialogElement);
const nameField = element("name", HTMLInputElement);
const everyField = element("every", HTMLSelectElement);

/** @type {Plant[]} */
let plants = JSON.parse(localStorage.getItem(STORAGE) ?? "null") ?? freshSill();
/** The last plant watered by hand and how long it had been dry. @type {{ id: string, since: number } | null} */
let lastWatered = null;

/** @param {Plant} plant */
const nameOf = (plant) => plant.name ?? text.kinds[plant.kind];

/** @param {string} label @param {() => void} onClick */
function button(label, onClick) {
  const made = Object.assign(document.createElement("button"), { type: "button", textContent: label });
  made.addEventListener("click", onClick);
  return made;
}

/** @param {Plant} plant */
function addToPage(plant) {
  const item = document.createElement("li");
  item.dataset.id = plant.id;
  const caption = Object.assign(document.createElement("div"), { className: "caption" });
  const buttons = Object.assign(document.createElement("div"), { className: "buttons" });

  const water = button(text.water, () => {
    const now = plants.find(({ id }) => id === plant.id);
    if (!now) return;
    lastWatered = { id: now.id, since: now.since };
    slider.value = "0";
    change(withSince(plants, now.id, 0));
  });
  water.setAttribute("aria-label", `${text.water}: ${nameOf(plant)}`);
  buttons.append(water);

  if (plant.kind === "sprout") {
    const remove = button(text.remove, () => {
      lastWatered = null;
      change(plants.filter(({ id }) => id !== plant.id));
    });
    remove.setAttribute("aria-label", `${text.remove}: ${nameOf(plant)}`);
    buttons.append(remove);
  }

  caption.append(
    Object.assign(document.createElement("h2"), { textContent: nameOf(plant) }),
    Object.assign(document.createElement("p"), { className: "since" }),
    Object.assign(document.createElement("p"), { textContent: text.every(plant.every) }),
    buttons,
  );
  item.append(drawPlant(plant.kind), caption);
  sill.append(item);
  return item;
}

/** Items stay in the page between changes, so a plant is seen standing up or falling over. */
function show() {
  const ahead = Number(slider.value);
  const items = new Map([...sill.querySelectorAll("li")].map((item) => [item.dataset.id, item]));
  for (const [id, item] of items) if (!plants.some((plant) => plant.id === id)) item.remove();

  for (const plant of plants) {
    const item = items.get(plant.id) ?? addToPage(plant);
    item.classList.toggle("thirsty", isThirsty(plant, ahead));
    const since = item.querySelector(".since");
    if (since) since.textContent = text.since(plant.since + ahead);
  }

  const thirsty = plants.filter((plant) => isThirsty(plant, ahead)).map(nameOf);
  element("headline", HTMLHeadingElement).textContent = text.headline(thirsty, ahead);
  element("ahead-text", HTMLOutputElement).textContent = text.ahead(ahead);
  slider.setAttribute("aria-valuetext", text.ahead(ahead));

  const watered = plants.find((plant) => plant.id === lastWatered?.id);
  undoBar.hidden = !watered;
  if (watered) element("undo-text", HTMLSpanElement).textContent = text.watered(nameOf(watered));
}

/** @param {Plant[]} next */
function change(next) {
  plants = next;
  localStorage.setItem(STORAGE, JSON.stringify(plants));
  show();
}

for (const labelled of document.querySelectorAll("[data-text]")) {
  const key = /** @type {"addPlant"} */ (labelled.getAttribute("data-text"));
  labelled.textContent = text[key];
}
for (const days of [3, 7, 14]) everyField.append(new Option(text.interval(days), String(days)));

slider.addEventListener("input", show);

element("undo", HTMLButtonElement).addEventListener("click", () => {
  if (!lastWatered) return;
  const { id, since } = lastWatered;
  lastWatered = null;
  change(withSince(plants, id, since));
});

element("start-over", HTMLButtonElement).addEventListener("click", () => {
  lastWatered = null;
  slider.value = "0";
  change(freshSill());
});

element("add", HTMLButtonElement).addEventListener("click", () => {
  nameField.value = "";
  dialog.showModal();
});
element("cancel", HTMLButtonElement).addEventListener("click", () => dialog.close());
dialog.querySelector("form")?.addEventListener("submit", () => {
  const name = nameField.value.trim();
  if (!name) return;
  lastWatered = null;
  slider.value = "0";
  change([...plants, { id: `mine-${Date.now()}`, kind: "sprout", name, every: Number(everyField.value), since: 0 }]);
});

show();
