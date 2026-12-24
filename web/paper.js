// The shapes of the ticket as SVG paths: perforated edges, the three holes and the printed rosette.
// Only geometry, no DOM. Holes are cut with the even-odd rule, so the desk really shows through.

/** @typedef {import("./answers.js").Verdict} Verdict */
/** @typedef {"cut" | "perforated" | "torn"} Edge */

const PITCH = 10;
const NOTCH = 2.6;

/** @param {number} n */
const round = (n) => Math.round(n * 100) / 100;

/** Always the same "random" number for the same place, so paper does not wobble when it is redrawn. @param {number} n */
const noise = (n) => {
  const x = Math.sin(n * 127.1 + 11.7) * 43758.5453;
  return x - Math.floor(x);
};

/**
 * One edge from corner to corner, walking clockwise around the paper. `along` is the direction of the
 * walk and `out` points away from the paper. The half holes line up with those of the next stub.
 * @param {[number, number]} from
 * @param {[number, number]} along
 * @param {[number, number]} out
 * @param {number} length
 * @param {Edge} edge
 */
function walk(from, along, out, length, edge) {
  /** @param {number} a @param {number} [o] */
  const at = (a, o = 0) => `${round(from[0] + along[0] * a + out[0] * o)} ${round(from[1] + along[1] * a + out[1] * o)}`;
  if (edge === "cut") return `L${at(length)}`;
  const holes = Math.max(1, Math.round(length / PITCH));
  const pitch = length / holes;
  let path = "";
  for (let i = 0; i < holes; i++) {
    const middle = (i + 0.5) * pitch;
    if (edge === "torn") {
      // The paper between two holes tears in a slightly different place each time.
      const seed = i + length + from[1];
      path += `L${at(i * pitch - 1, 0.4 + noise(seed) * 1.3)}L${at(i * pitch + 1.2, noise(seed + 0.5) * 1.6)}`;
    }
    path += `L${at(middle - NOTCH)}A${NOTCH} ${NOTCH} 0 0 0 ${at(middle + NOTCH)}`;
  }
  return `${path}L${at(length)}`;
}

/**
 * A piece of the ticket.
 * @param {number} width
 * @param {number} height
 * @param {{ top?: Edge, right?: Edge, bottom?: Edge, left?: Edge }} [edges]
 */
export function piece(width, height, { top = "cut", right = "cut", bottom = "cut", left = "cut" } = {}) {
  return `M0 0${walk([0, 0], [1, 0], [0, -1], width, top)}${walk([width, 0], [0, 1], [1, 0], height, right)}${
    walk([width, height], [-1, 0], [0, 1], width, bottom)}${walk([0, height], [0, -1], [-1, 0], height, left)}Z`;
}

/** @param {[number, number][]} points @param {number} x @param {number} y */
const polygon = (points, x, y) => `M${points.map(([px, py]) => `${round(x + px)} ${round(y + py)}`).join("L")}Z`;

/**
 * The hole a verdict leaves, centred on x and y: a circle, a cross or a slot. `size` is about its width.
 * @param {Verdict} verdict
 * @param {number} x
 * @param {number} y
 * @param {number} size
 */
export function hole(verdict, x, y, size) {
  if (verdict === "ok") {
    const r = size * 0.46;
    return `M${round(x - r)} ${round(y)}a${round(r)} ${round(r)} 0 1 0 ${round(2 * r)} 0a${round(r)} ${round(r)} 0 1 0 ${round(-2 * r)} 0Z`;
  }
  if (verdict === "broken") {
    const long = size * 0.6;
    const half = size * 0.155;
    /** @type {[number, number][]} */
    const plus = [[-half, -long], [half, -long], [half, -half], [long, -half], [long, half], [half, half],
      [half, long], [-half, long], [-half, half], [-long, half], [-long, -half], [-half, -half]];
    const turn = Math.SQRT1_2;
    return polygon(plus.map(([px, py]) => [(px - py) * turn, (px + py) * turn]), x, y);
  }
  const half = size * 0.56;
  const r = size * 0.19;
  return `M${round(x - half + r)} ${round(y - r)}h${round(2 * (half - r))}a${round(r)} ${round(r)} 0 0 1 0 ${round(2 * r)}h${
    round(-2 * (half - r))}a${round(r)} ${round(r)} 0 0 1 0 ${round(-2 * r)}Z`;
}

/**
 * The fine line pattern printed on tickets so that they are hard to copy: one line that winds
 * around a ring and closes on itself.
 * @param {number} x
 * @param {number} y
 * @param {number} radius
 * @param {{ turns?: number, waves?: number, depth?: number }} [options] `waves` and `turns` share no divisor
 */
export function rosette(x, y, radius, { turns = 7, waves = 36, depth = 0.3 } = {}) {
  const points = waves * 14;
  let path = "";
  for (let i = 0; i < points; i++) {
    const angle = (i / points) * turns * 2 * Math.PI;
    const r = radius * (1 - depth / 2 + (depth / 2) * Math.cos((i / points) * waves * 2 * Math.PI));
    path += `${i ? "L" : "M"}${round(x + r * Math.cos(angle))} ${round(y + r * Math.sin(angle))}`;
  }
  return `${path}Z`;
}
