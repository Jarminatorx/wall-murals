import { describe } from "vitest";
import { check } from "../../../support/checks.js";
import * as G from "../../../support/core.js";
import { near } from "../../../support/shapes.js";

describe("sight from the image", () => {
  // A 20 × 10 ft wall (4 × 2 squares) of solid stone with a diamond window: centre (0.5, 0.5), half-width 0.15 of
  // the wall at its middle, half-height 0.3 of it.
  const diamond = (u, v) => (Math.abs(u - 0.5) / 0.15 + Math.abs(v - 0.5) / 0.3 <= 1 ? [0, 0, 0, 0] : [0.4, 0.4, 0.4, 1]);
  const look = G.lookFrom({});
  const runsAt = (v, read = diamond, L = look, len = 4, vBand = 0) => G.sightRuns(G.sightProfile(L, read, { columns: 128, v, vBand }), len);
  const mid = runsAt(0.5);
  const win = mid.find(r => r.kind === "open");
  check("sight: the diamond's middle row: block, open, block", mid.map(r => r.kind).join() === "block,open,block", JSON.stringify(mid));
  check("sight: the opening is the diamond's width there (0.35–0.65)", win && near(win.from, 0.35, 0.02) && near(win.to, 0.65, 0.02), JSON.stringify(win));
  const high = runsAt(0.22);   // eyes near the diamond's tip: 0.02 of a 4-square wall wide (0.08 squares)
  check("sight: near its tip the opening is narrower than a quarter square: closed", high.length === 1 && high[0].kind === "block", JSON.stringify(high));
  const lower = runsAt(0.6);
  const w2 = lower.find(r => r.kind === "open");
  check("sight: lower down, the diamond's narrower width (0.38–0.62)", w2 && near(w2.from, 0.38, 0.02) && near(w2.to, 0.62, 0.02), JSON.stringify(w2));
  check("sight: eyes over the wall's top: all open", JSON.stringify(G.sightRuns(G.sightProfile(look, diamond, { columns: 64, v: -0.2 }), 4)) === JSON.stringify([{ from: 0, to: 1, kind: "open" }]));
  check("sight: eye row from heights (5 ft eyes on a 0–10 ft wall: its middle; 12 ft: over it)", near(G.eyeRow(5, 0, 10), 0.5) && G.eyeRow(12, 0, 10) < 0);
  // A fine mesh (half its texels solid, 2-texel cells) reads as one see-through screen, not a hundred slits.
  const mesh = (u, v) => ((Math.floor(u * 256 / 2) + Math.floor(v * 128 / 2)) % 2 ? [0.3, 0.3, 0.3, 1] : [0, 0, 0, 0]);
  const m1 = runsAt(0.5, mesh, look, 4, 0.05);
  check("sight: a fine mesh is one run", m1.length === 1, JSON.stringify(m1));
  // A denser mesh (three quarters solid): Limited (sight passes one such wall, not two).
  const dense = (u, v) => ((Math.floor(u * 256 / 2) % 2) && (Math.floor(v * 128 / 2) % 2) ? [0, 0, 0, 0] : [0.3, 0.3, 0.3, 1]);
  const m2 = runsAt(0.5, dense, look, 4, 0.05);
  check("sight: a denser mesh is Limited", m2.length === 1 && m2[0].kind === "limited", JSON.stringify(m2));
  // sight is by the density. Deep red glass at alpha 0.3 sees through; the same red at alpha 1 (a painting) blocks.
  const red = () => [0.85, 0.1, 0.1, 0.3];
  check("sight: red stained glass (alpha 0.3) is see-through", runsAt(0.5, red, look)[0].kind === "open");
  check("sight: a painting (alpha 1) blocks, whatever its colours", runsAt(0.5, () => [0.85, 0.1, 0.1, 1], look)[0].kind === "block" && runsAt(0.5, () => [1, 1, 1, 1], look)[0].kind === "block");
  check("sight: Invert turns the painting see-through", runsAt(0.5, () => [1, 1, 1, 1], G.lookFrom({ alphaInvert: true }))[0].kind === "open");
  // Thin mullions (0.1 square) in a long window don't cut it up; a post 0.5 square wide does.
  const mullions = (u, v) => ((u * 40) % 10 < 0.1 * 10 / 4 ? [0.2, 0.2, 0.2, 1] : [0, 0, 0, 0]);
  check("sight: thin mullions vanish", runsAt(0.5, mullions, look, 10).length === 1);
  const post = (u, v) => (u > 0.5 && u < 0.55 ? [0.2, 0.2, 0.2, 1] : [0, 0, 0, 0]);
  check("sight: a half-square post blocks", runsAt(0.5, post, look, 10).map(r => r.kind).join() === "open,block,open");
  // Fill round a window counts: a window (Scale 0.3) in a solid Fill is a window; in a clear Fill the wall is open.
  const pane = () => [0, 0, 0, 0];
  const inSolid = runsAt(0.5, pane, G.lookFrom({ scaleX: 0.3, scaleY: 0.3, fillTransparency: 0 }));
  check("sight: a window in solid Fill", inSolid.map(r => r.kind).join() === "block,open,block" && near(inSolid[1].from, 0.35, 0.02), JSON.stringify(inSolid));
  check("sight: a clear Fill round it: all open", runsAt(0.5, pane, G.lookFrom({ scaleX: 0.3, scaleY: 0.3 })).length === 1);
});
