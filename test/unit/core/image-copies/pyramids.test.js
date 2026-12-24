import { describe } from "vitest";
import { check } from "../../../support/checks.js";
import * as G from "../../../support/core.js";

// the opened copies keep the clearest texel of each four (Invert: the most solid), colour and all.
describe("the opened copies", () => {
  const d = new Uint8ClampedArray([10, 0, 0, 255, 20, 0, 0, 40, 30, 0, 0, 255, 40, 0, 0, 200]);   // 2 × 2
  const py = G.openPyramid(d, 2, 2), pi = G.openPyramid(d, 2, 2, true);
  check("opened copies: level 1 is the clearest of four, its colour with it", py[1].w === 1 && py[1].data[3] === 40 && py[1].data[0] === 20, [...py[1].data].join());
  check("opened copies: with Invert, the most solid", pi[1].data[3] === 255 && pi[1].data[0] === 10, [...pi[1].data].join());
  check("opened copies: as many levels as the blurred ones", G.openPyramid(new Uint8ClampedArray(64 * 32 * 4), 64, 32).length === G.BLUR_LEVELS);
});
