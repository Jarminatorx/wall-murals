import { muralFrom } from "./core.js";

export const near = (a, b, tol = 1e-3) => Math.abs(a - b) <= tol;

export const solid = () => [0, 0, 0, 1];

/** Half see-through and uncoloured. */
export const grey = () => [0, 0, 0, 0.5];

/** Alpha and colour vary across it without an edge, so independent sums agree closely. */
export const smooth = (u, v) => [0.5 + 0.4 * Math.sin(5 * u), 0.5 + 0.4 * Math.cos(3 * v), 0.5, 0.25 + 0.7 * (0.5 + 0.5 * Math.sin(7 * u + 4 * v))];

/** A mural from one flat list of values; any beyond the wall's own are its look. */
export const mural = ({ ax, ay, bx, by, bottom, top, thickness, u0 = 0, u1 = 1, clipBottom, clipTop, solid, soft, softA, softB, softZ, ...look }) => muralFrom({
  line: [ax, ay, bx, by], bottom, top, clip: { bottom: clipBottom, top: clipTop }, slice: [u0, u1], thickness, solid,
  soft: { width: soft, start: softA, end: softB, topAndBottom: softZ }, look
});

/** A wall along x from (0, 0) to (400, 0), 100 px tall. */
export const wall = (extra = {}) => mural({ ax: 0, ay: 0, bx: 400, by: 0, bottom: 0, top: 100, ...extra });
