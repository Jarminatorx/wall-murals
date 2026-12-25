import { describe } from "vitest";
import { check } from "../../../support/checks.js";
import * as G from "../../../support/core.js";
import { mural } from "../../../support/shapes.js";

describe("the widened copies", () => {
  // One opaque red texel in a clear 16 × 4 image: level 2 widens it to 4 texels, keeping its colour.
  const w = 16, h = 4, d = new Uint8ClampedArray(w * h * 4);
  d.set([255, 0, 0, 255], (1 * w + 7) * 4);
  const L = G.dilate(d, w, h, 3);
  const alphaRow = (lvl, y) => [...Array(w)].map((_, x) => L[lvl].data[(y * w + x) * 4 + 3]);
  check("dilate: level 0 is the image", alphaRow(0, 1).filter(a => a).length === 1);
  check("dilate: level 2 spans 4 texels across", alphaRow(2, 1).filter(a => a === 255).length === 4, alphaRow(2, 1).join(","));
  check("dilate: and up", [0, 1, 2, 3].filter(y => L[2].data[(y * w + 7) * 4 + 3] === 255).length >= 3);
  check("dilate: the colour kept (alpha-weighted)", L[2].data[(1 * w + 6) * 4] === 255 && L[2].data[(1 * w + 6) * 4 + 1] === 0);
  check("levelFor", G.levelFor(1, 5) === 0 && G.levelFor(2, 5) === 1 && G.levelFor(3, 5) === 2 && G.levelFor(100, 5) === 4 && G.levelFor(100, 1) === 0);
  // A long thick wall of thin posts (1 texel in every 4), seen nearly end on, at 6 steps: without the copies
  // rays slip between the posts (streaks); with them, none do.
  const W2 = 256, H2 = 16, posts = new Uint8ClampedArray(W2 * H2 * 4);
  for (let y = 0; y < H2; y++) for (let x = 0; x < W2; x += 4) posts.set([0, 0, 0, 255], (y * W2 + x) * 4);
  const PL = G.dilate(posts, W2, H2);
  const nearest = lvl => (u, v) => { const x = Math.min(W2 - 1, Math.floor(u * W2)), y = Math.min(H2 - 1, Math.floor(v * H2)), o = (y * W2 + x) * 4; return [0, 0, 0, PL[lvl].data[o + 3] / 255]; };
  const fence = mural({ ax: 0, ay: 0, bx: 1200, by: 0, bottom: 0, top: 100, thickness: 30 });
  const rig = G.pointRig({ x: -300, y: -20, z: 160, floor: 0, radius: 4000 });
  let plainLit = 0, thickLit = 0, n = 0;
  for (let x = 1210; x < 1500; x += 3) for (const y of [2, 6, 10]) {
    n++;
    if (G.transmissionAt(fence, rig, x, y, nearest(0), { texW: W2, texH: H2, maxSteps: 6, levels: 1 })[0] > 0.5) plainLit++;
    if (G.transmissionAt(fence, rig, x, y, (u, v, l) => nearest(l)(u, v), { texW: W2, texH: H2, maxSteps: 6, levels: G.LEVELS })[0] > 0.5) thickLit++;
  }
  check("grazing posts at 6 steps: streaks without the copies", plainLit > n * 0.2, `${plainLit}/${n}`);
  check("grazing posts at 6 steps: none with them", thickLit === 0, `${thickLit}/${n}`);
});
