// The plan of the demo. It quotes the buttons from app/strings.js, so change both together.

/** @param {string} address */
const english = (address) => ({
  title: "Droop, the windowsill that tells you who is thirsty",
  summary:
    "The plant list became a windowsill. Thirsty plants hang their leaves, watering can be undone and you can look a week ahead. All of it is made up, so press what you like.",
  language: "en",
  steps: [
    {
      id: "thirsty-plants-droop",
      title: "See who is thirsty",
      where: "The windowsill",
      url: `${address}/`,
      beforeUrl: `${address}/before`,
      do: ["Open Droop", "Look at the plants on the sill"],
      before: "A table with numbers. You had to work out for yourself who needs water",
      expect: "Basil and Fern hang their leaves, the other three stand upright. The heading says \"Basil and Fern are thirsty.\"",
    },
    {
      id: "water-a-plant",
      title: "Water the basil",
      where: "The windowsill, under Basil",
      url: `${address}/`,
      beforeUrl: `${address}/before`,
      do: ["Press \"Water\" under Basil"],
      before: "The button said \"Thanks\", but the table still showed 4 days ago",
      expect: "Basil stands up and the line under it says \"Watered today\"",
    },
    {
      id: "undo-watering",
      title: "Take back a mistake",
      where: "The windowsill, under Fern",
      url: `${address}/`,
      beforeUrl: `${address}/before`,
      do: ["Press \"Water\" under Fern", "Press \"Undo\" in the bar at the bottom"],
      before: "There was no way back from a wrong click",
      expect: "Fern hangs its leaves again and says \"5 days without water\"",
    },
    {
      id: "look-a-week-ahead",
      title: "Look a week ahead",
      where: "The slider under the windowsill",
      url: `${address}/`,
      beforeUrl: `${address}/before`,
      do: ["Drag the \"Look ahead\" slider all the way to the right, until it says \"In 7 days\""],
      before: "The table only knew about today",
      expect: "Every plant droops except Cactus, which needs water only every 30 days and still stands upright",
      cleanup: "Drag the slider back to \"Today\"",
    },
    {
      id: "add-a-plant",
      title: "Add a plant of your own",
      where: "The button at the top right",
      url: `${address}/`,
      beforeUrl: `${address}/before`,
      do: ["Press \"Add a plant\"", "Type the name Gerald and leave \"Every 3 days\"", "Press \"Put it on the sill\""],
      before: "The list was fixed, you could not add anything",
      expect: "Gerald stands at the end of the sill and says \"Watered today\"",
    },
    {
      id: "survives-a-reload",
      title: "Reload the page",
      where: "The windowsill",
      url: `${address}/`,
      beforeUrl: `${address}/before`,
      do: ["Press \"Water\" under Monstera", "Reload the page"],
      before: "A reload forgot everything you had watered",
      expect: "Monstera still says \"Watered today\"",
      cleanup: "Press \"Start over\" to get the original windowsill back",
    },
  ],
});

/** @param {string} address */
const czech = (address) => ({
  title: "Droop, parapet, který řekne, kdo má žízeň",
  summary:
    "Ze seznamu kytek je parapet. Žíznivé kytky svěsí listy, zalití jde vrátit a můžeš se podívat o týden dopředu. Všechno je vymyšlené, klikej, na co chceš.",
  language: "cs",
  steps: [
    {
      id: "thirsty-plants-droop",
      title: "Kdo má žízeň",
      where: "Parapet",
      url: `${address}/`,
      beforeUrl: `${address}/before`,
      do: ["Otevři Droop", "Podívej se na kytky na parapetu"],
      before: "Tabulka s čísly. Kdo potřebuje vodu, se z ní muselo vypočítat",
      expect: "Bazalka a Kapradina mají svěšené listy, ostatní tři stojí. Nadpis říká „Žízeň mají Bazalka a Kapradina.“",
    },
    {
      id: "water-a-plant",
      title: "Zalij bazalku",
      where: "Parapet, pod Bazalkou",
      url: `${address}/`,
      beforeUrl: `${address}/before`,
      do: ["Pod Bazalkou zmáčkni „Zalít“"],
      before: "Tlačítko řeklo „Díky“, ale v tabulce bylo dál před 4 dny",
      expect: "Bazalka se postaví a pod ní je „Dnes zalito“",
    },
    {
      id: "undo-watering",
      title: "Vrať omyl",
      where: "Parapet, pod Kapradinou",
      url: `${address}/`,
      beforeUrl: `${address}/before`,
      do: ["Pod Kapradinou zmáčkni „Zalít“", "V liště dole zmáčkni „Vrátit“"],
      before: "Špatné kliknutí nešlo vzít zpátky",
      expect: "Kapradina zase svěsí listy a je pod ní „5 dní bez vody“",
    },
    {
      id: "look-a-week-ahead",
      title: "Podívej se o týden dopředu",
      where: "Posuvník pod parapetem",
      url: `${address}/`,
      beforeUrl: `${address}/before`,
      do: ["Posuvník „Podívat se dopředu“ přetáhni úplně doprava, až ukáže „Za 7 dní“"],
      before: "Tabulka znala jen dnešek",
      expect: "Svěšené jsou všechny kytky kromě Kaktusu. Ten chce vodu jen jednou za 30 dní a pořád stojí",
      cleanup: "Vrať posuvník na „Dnes“",
    },
    {
      id: "add-a-plant",
      title: "Přidej vlastní kytku",
      where: "Tlačítko vpravo nahoře",
      url: `${address}/`,
      beforeUrl: `${address}/before`,
      do: ["Zmáčkni „Přidat kytku“", "Napiš jméno Jarmila a nech „Po 3 dnech“", "Zmáčkni „Postavit na parapet“"],
      before: "Seznam byl daný, přidat nešlo nic",
      expect: "Jarmila stojí na konci parapetu a je pod ní „Dnes zalito“",
    },
    {
      id: "survives-a-reload",
      title: "Načti stránku znovu",
      where: "Parapet",
      url: `${address}/`,
      beforeUrl: `${address}/before`,
      do: ["Pod Monsterou zmáčkni „Zalít“", "Načti stránku znovu"],
      before: "Po novém načtení se zapomnělo, co je zalité",
      expect: "Pod Monsterou je pořád „Dnes zalito“",
      cleanup: "Zmáčkni „Začít znovu“ a parapet bude jako na začátku",
    },
  ],
});

/** The step with the planted bug. */
export const BROKEN_STEP = "look-a-week-ahead";

/** What the made-up agent says about the steps that came back: the planted bug, and anything else. */
export const FIXES = {
  en: {
    repaired: "Looking ahead treated every interval longer than a week as a week. Now it uses the real one. Reload Droop to get the fix.",
    nothing: "Nothing. The demo has a single planted bug and it is in another step, so have one more look.",
  },
  cs: {
    repaired: "Pohled dopředu bral každý interval delší než týden jako týden. Teď počítá s tím skutečným. Načti Droop znovu, ať máš opravenou verzi.",
    nothing: "Nic. V demu je jediná schválně udělaná chyba a ta je v jiném kroku, tak se podívej ještě jednou.",
  },
};

/** @param {"en" | "cs"} lang @param {string} address where the app runs, without a slash at the end */
export const demoPlan = (lang, address) => (lang === "cs" ? czech(address) : english(address));
