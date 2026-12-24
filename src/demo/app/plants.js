// Draws the plants. Every part that can hang has an upright and a drooping angle;
// style.css turns it from one to the other when the plant gets thirsty.

/** @typedef {import("./sill.js").Kind} Kind */

const POT = { basil: "raspberry", fern: "teal", monstera: "plum", lily: "tangerine", cactus: "raspberry", sprout: "teal" };

/**
 * @param {string} tag
 * @param {Record<string, string | number>} [attributes]
 * @param {SVGElement[]} [children]
 */
function svg(tag, attributes = {}, children = []) {
  const element = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, String(value));
  element.append(...children);
  return element;
}

/**
 * A part that hangs from the point x, y.
 * @param {number} x
 * @param {number} y
 * @param {number} up angle in degrees, 0 points straight up
 * @param {number} down
 * @param {SVGElement[]} children drawn from 0, 0 upwards
 */
function limb(x, y, up, down, children) {
  const turning = svg("g", { class: "limb" }, children);
  turning.style.setProperty("--up", `${up}deg`);
  turning.style.setProperty("--down", `${down}deg`);
  return svg("g", { transform: `translate(${x} ${y})` }, [turning]);
}

/** @param {number} length @param {number} width */
const leaf = (length, width) =>
  svg("path", {
    class: "leaf",
    d: `M0 0C${-width} ${-length * 0.3} ${-width * 0.8} ${-length * 0.8} 0 ${-length}C${width * 0.8} ${-length * 0.8} ${width} ${-length * 0.3} 0 0Z`,
  });

/** @param {number} length */
const stem = (length) => svg("path", { class: "stem", d: `M0 0V${-length}` });

/** Pairs of small leaves along a frond. @param {number[]} heights @param {number} length */
const leaflets = (heights, length) =>
  heights.flatMap((y, i) =>
    [-62, 62].map((side) => svg("g", { transform: `translate(0 ${-y}) rotate(${side})` }, [leaf(length - i * 3, 5)])),
  );

/** @type {Record<Kind, () => SVGElement[]>} */
const DRAW = {
  basil: () => [
    svg("path", { class: "stem", d: "M80 142V62" }),
    ...[118, 94, 72].flatMap((y, i) => [
      limb(80, y, -58, -148, [leaf(44 - i * 6, 17 - i * 2)]),
      limb(80, y, 58, 148, [leaf(44 - i * 6, 17 - i * 2)]),
    ]),
    limb(80, 64, 0, 62, [leaf(30, 12)]),
  ],
  fern: () =>
    [-74, -50, -27, -6, 16, 38, 62].map((angle) => {
      const side = angle < 0 ? -1 : 1;
      return limb(80 + angle / 4, 142, angle * 0.9, side * 34 + angle * 0.35, [
        stem(40),
        ...leaflets([16, 30], 19),
        // The upper half bends once more, so a thirsty frond arches over the rim.
        limb(0, -40, angle * 0.15, side * 82, [stem(42), ...leaflets([4, 17, 30], 16), svg("g", { transform: "translate(0 -39)" }, [leaf(13, 4)])]),
      ]);
    }),
  monstera: () =>
    /** @type {const} */ ([
      [-34, -52, -84, 74, 1],
      [30, 46, 92, 66, 0.9],
      [-3, 14, 118, 88, 1.1],
    ]).map(([up, down, bend, length, size]) =>
      limb(80, 142, up, down, [
        stem(length * 0.6),
        limb(0, -length * 0.6, 0, bend, [
          stem(length * 0.4),
          svg("g", { transform: `translate(0 ${-length * 0.4 + 8}) scale(${size})` }, [
            svg("path", {
              class: "leaf",
              d: "M0 0C-10 10-31 4-31-14L-17-13-31-20C-31-29-27-37-21-42L-11-30-15-46C-10-50-5-53 0-55C5-53 10-50 15-46L11-30 21-42C27-37 31-29 31-20L17-13 31-14C31 4 10 10 0 0Z",
            }),
          ]),
        ]),
      ]),
    ),
  lily: () => [
    ...[-52, -26, 24, 50].map((angle) => limb(80 + angle / 8, 142, angle, angle < 0 ? -112 : 112, [leaf(76, 15)])),
    limb(80, 142, 4, -20, [
      stem(56),
      limb(0, -56, 0, -112, [
        stem(36),
        svg("path", { class: "petal", d: "M0-32C-20-42-15-64 4-74C16-58 14-42 0-32Z" }),
        svg("path", { class: "spike", d: "M0-36V-56" }),
      ]),
    ]),
  ],
  cactus: () => [
    limb(80, 144, 0, -54, [
      svg("path", { class: "cactus", d: "M0 0V-72" }),
      svg("path", { class: "cactus arm", d: "M0-28H-24V-50" }),
      svg("path", { class: "cactus arm", d: "M0-38H23V-62" }),
      svg("path", { class: "prickle", d: "M-6-20v5M6-34v5M-5-50v5M5-64v5M-6-76v5" }),
      svg("circle", { class: "bloom", cx: 0, cy: -88, r: 7 }),
    ]),
  ],
  sprout: () => [
    limb(80, 142, 0, 24, [
      stem(52),
      svg("g", { transform: "translate(0 -50)" }, [limb(0, 0, -50, -140, [leaf(38, 14)]), limb(0, 0, 50, 140, [leaf(38, 14)])]),
    ]),
  ],
};

/** @param {Kind} kind */
export function drawPlant(kind) {
  return svg("svg", { viewBox: "0 0 160 200", "aria-hidden": "true" }, [
    ...DRAW[kind](),
    svg("path", { class: `pot ${POT[kind]}`, d: "M44 142H116L108 200H52Z" }),
    svg("rect", { class: `pot rim ${POT[kind]}`, x: 40, y: 138, width: 80, height: 14, rx: 3 }),
  ]);
}
