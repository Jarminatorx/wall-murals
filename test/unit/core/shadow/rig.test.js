import { describe } from "vitest";
import { check } from "../../../support/checks.js";
import * as G from "../../../support/core.js";
import { mural } from "../../../support/shapes.js";

describe("soft edges from the light's bulb", async () => {
  const solidAll = () => [0, 0, 0, 1];
  const m = mural({ ax: 0, ay: 0, bx: 400, by: 0, bottom: 0, top: 100 });
  const hard = G.pointRig({ x: 200, y: -200, z: 300, floor: 0, radius: 2000 });
  const soft = { ...hard, bulb: 40 };
  const T = (rig, x, y, n = 16) => G.transmissionAt(m, rig, x, y, solidAll, { lightSamples: n })[0];
  check("bulb 0: the hard shadow as before", T(hard, 200, 100) < 1e-6 && T(hard, 200, 200) > 0.999);
  check("bulb: lit, shadow, and a penumbra between", T(soft, 200, 70) < 0.01 && T(soft, 200, 130) > 0.99 && T(soft, 200, 100) > 0.3 && T(soft, 200, 100) < 0.7, [T(soft, 200, 70), T(soft, 200, 100), T(soft, 200, 130)].join());
  // The shadow's far edge (y = 100 hard) softens over a width that grows with the distance from the wall.
  // The side edge (behind the wall's end, x = 200 + 200 (y + 200) / 200 hard): 10–90% across x, near and far from the wall.
  const edgeWidth = y => { const x0 = 200 + (y + 200); let lo = null, hi = null;
    for (let d = -80; d <= 80; d += 0.5) { const t = T(soft, x0 + d, y, 64); if (lo === null && t > 0.1) lo = d; if (hi === null && t > 0.9) hi = d; }
    return hi - lo; };
  const nearW = edgeWidth(10), farW = edgeWidth(90);
  check("contact hardening: the side edge near the wall is sharper than the far edge", nearW < farW, `${nearW} ${farW}`);
  // Penumbra's own Soft Shadows maths for the same wall (a 100 px top) and bulb: the same light, within a little.
  // Needs Penumbra's code at ../penumbra or PENUMBRA_PATH.
  const pRoot = process.env.PENUMBRA_PATH ? new URL(`file://${process.env.PENUMBRA_PATH.replace(/\/?$/, "/")}`) : new URL("../../../../../penumbra/", import.meta.url);
  const P = await import(new URL("scripts/core/soft-shadows/geometry.js", pRoot).href);
  const light = { x: 200, y: -200, r: 40, z: 300, floor: 0 };
  let worst = 0, sum = 0, n = 0;
  for (let y = 20; y <= 320; y += 10) for (const x of [-60, 0, 60, 200, 340, 400, 460]) {
    const theirs = 1 - Math.min(1, P.segmentOcclusion(x, y, light, { ax: 0, ay: 0, bx: 400, by: 0, topA: 100, topB: 100 }));
    const ours = T(soft, x, y, 16);
    worst = Math.max(worst, Math.abs(ours - theirs)); sum += Math.abs(ours - theirs); n++;
  }
  check("matches Penumbra's Soft Shadows (same wall, same bulb): mean within 0.03", sum / n < 0.03, `mean ${(sum / n).toFixed(4)} worst ${worst.toFixed(3)}`);
  check("matches Penumbra's Soft Shadows: never far off", worst < 0.2, worst.toFixed(3));
  // Against a fine average over the bulb (1600 points): 16 points are close.
  let fineErr = 0;
  for (const [x, y] of [[200, 140], [200, 160], [410, 100], [395, 130], [-5, 90]]) {
    let f = 0; const N = 1600;
    for (let i = 0; i < N; i++) f += G.transmissionAt(m, G.rigSample(soft, G.bulbOffset(i, N)), x, y, solidAll)[0] / N;
    fineErr = Math.max(fineErr, Math.abs(T(soft, x, y, 16) - f));
  }
  check("16 bulb points: within 0.08 of a fine average", fineErr < 0.08, fineErr.toFixed(3));
  // Directional: an angular bulb (tan of its radius) softens the same way, more the further from the wall.
  const sun = { ...G.directionalRig({ toLight: 270, altitude: 45, floor: 0 }), bulb: Math.tan(3 * Math.PI / 180) };
  const Td = y => G.transmissionAt(m, sun, 200, y, solidAll, { lightSamples: 16 })[0];
  check("directional bulb: soft round the hard edge (y 100)", Td(70) < 0.02 && Td(130) > 0.98 && Td(100) > 0.25 && Td(100) < 0.75, [Td(70), Td(100), Td(130)].join());
  // Footprints hold the softened shadow; a bulb's mural is relevant if any of it is.
  const fp = G.footprint(m, soft);
  let held = true;
  for (let y = -20; y <= 400; y += 7) for (let x = -200; x <= 600; x += 7) if (T(soft, x, y, 16) < 0.999 && !G.insideConvex(fp, x, y)) held = false;
  check("bulb footprint holds the whole soft shadow", held);
  // Blurred copies: level k averages 2^k texels; one opaque texel of four at level 1 is a quarter.
  const img = new Uint8ClampedArray(2 * 2 * 4); img.set([255, 0, 0, 255], 0);
  const py = G.blurPyramid(img, 2, 2, 3);
  check("blur pyramid: halves each level, averages premultiplied", py[1].w === 1 && py[1].h === 1 && py[1].data[3] === 64 && py[1].data[0] === 255 && py.length === 3, Array.from(py[1].data).join());
  const lay = G.pyramidLayout(G.blurPyramid(new Uint8ClampedArray(64 * 32 * 4), 64, 32));
  check("pyramid layout: level 0 left, the rest stacked right", lay.W === 96 && lay.H === 32 && lay.rects[1].join() === "64,0,32,16" && lay.rects[2].join() === "64,16,16,8", JSON.stringify(lay));
  check("bulb gap: none without a bulb or with one point", G.bulbGap(hard, 16, 0.5, 300) === 0 && G.bulbGap(soft, 1, 0.5, 300) === 0 && G.gapLod(m, m.look, 0, 256, 256) === 0);
  // As Penumbra caps it: a lamp's bulb no wider than just under its distance from the mural.
  check("bulb capped by the lamp's distance from the mural", Math.abs(G.muralRig(m, { ...hard, bulb: 500 }).bulb - 0.999 * 200) < 1e-6 && G.muralRig(m, soft).bulb === 40);
  {
    const big = { ...hard, bulb: 500 }, light = { x: 200, y: -200, r: 500, z: 300, floor: 0 };
    let s2 = 0, k = 0;
    for (let y = 20; y <= 320; y += 20) for (const x of [0, 200, 400]) { s2 += Math.abs(T(big, x, y, 16) - (1 - Math.min(1, P.segmentOcclusion(x, y, light, { ax: 0, ay: 0, bx: 400, by: 0, topA: 100, topB: 100 })))); k++; }
    check("a bulb bigger than the gap: still Penumbra's light (mean within 0.04)", s2 / k < 0.04, (s2 / k).toFixed(4));
  }
  check("steps per bulb point: fewer with many points", G.stepsPerSample(24, 16) === 6 && G.stepsPerSample(24, 1) === 24 && G.stepsPerSample(6, 16) === 3);
});
