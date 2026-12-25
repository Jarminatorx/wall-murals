import { describe } from "vitest";
import { check } from "../../../support/checks.js";
import * as G from "../../../support/core.js";

describe("the mask layout", () => {
  const a = G.maskLayout([[10, 10, 300, 10, 300, 200]], [0, 0, 1000, 1000]);
  check("layout on the texel grid", a.rect[0] % a.texel === 0 && a.rect[1] % a.texel === 0 && a.tw * a.texel === a.rect[2]);
  const big = G.maskLayout([null], [0, 0, 6000, 3000], { maxSide: 1024 });
  check("layout fits maxSide", big.tw <= 1024 && big.th <= 1024, `${big.tw}x${big.th}`);
  check("layout outside the bound: none", G.maskLayout([[2000, 2000, 2100, 2000, 2100, 2100]], [0, 0, 1000, 1000]) === null);
});

describe("a directional light's bound", () => {
  const scene = [0, 0, 4800, 4800], view = [252, 1098, 2496, 1404], b = G.viewBound(view, scene);
  check("view bound holds the view", b[0] <= view[0] && b[1] <= view[1] && b[0] + b[2] >= view[0] + view[2] && b[1] + b[3] >= view[1] + view[3], String(b));
  check("view bound: a small pan keeps it", String(G.viewBound([view[0] + 60, view[1] - 40, view[2], view[3]], scene)) === String(b));
  check("view bound: within the scene", String(G.viewBound([-500, -500, 2000, 1200], scene)) === "0,0,1536,768");
  check("view bound: no view, the scene; off the scene, none", G.viewBound(null, scene) === scene && G.viewBound([6000, 6000, 1000, 800], scene) === null);
  // The 48-square test scene at Quality 3: 8 px a texel for the scene, 2 for the view (the lattice was chunky).
  const old = G.maskLayout([null], scene, { minTexel: 2, maxSide: 1024 }), now = G.maskLayout([null], b, { minTexel: 2, maxSide: 2048 });
  check("view bound: Quality 3 at zoom 1, 2 px a texel (was 8)", old.texel === 8 && now.texel === 2, `${old.texel} → ${now.texel}`);
});
