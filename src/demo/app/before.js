// The old Droop: a table that thanks you for watering and then forgets about it.
import { freshSill } from "./sill.js";
import { stringsFor } from "./strings.js";

const text = stringsFor(document.documentElement.lang);

/** @param {string} tag @param {string[]} cells */
function row(tag, cells) {
  const tr = document.createElement("tr");
  tr.append(...cells.map((cell) => Object.assign(document.createElement(tag), { textContent: cell })));
  return tr;
}

/** @param {string} id */
const byId = (id) => /** @type {HTMLElement} */ (document.getElementById(id));

byId("title").textContent = text.old.title;
byId("head").append(row("th", [text.old.plant, text.old.last, text.old.every, ""]));

for (const plant of freshSill()) {
  const tr = row("td", [text.kinds[plant.kind], text.old.ago(plant.since), text.old.days(plant.every), ""]);
  const button = Object.assign(document.createElement("button"), { type: "button", textContent: text.water });
  button.addEventListener("click", () => {
    button.textContent = text.old.thanks;
    button.disabled = true;
  });
  tr.lastElementChild?.append(button);
  byId("rows").append(tr);
}
