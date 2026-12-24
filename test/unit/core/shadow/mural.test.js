import { describe } from "vitest";
import { check } from "../../../support/checks.js";
import * as G from "../../../support/core.js";
import { near, smooth, wall } from "../../../support/shapes.js";

describe("door pieces, each with its slice of the image", () => {
  // A closed double door: two leaves side by side carrying [0, 0.5] and [0.5, 1] cast exactly what one whole wall does.
  const whole = wall({ thickness: 0 });
  const left = G.muralFrom({ ax: 0, ay: 0, bx: 200, by: 0, bottom: 0, top: 100, u0: 0, u1: 0.5 });
  const right = G.muralFrom({ ax: 200, ay: 0, bx: 400, by: 0, bottom: 0, top: 100, u0: 0.5, u1: 1 });
  const rig = G.directionalRig({ toLight: 250, altitude: 40, floor: 0 });
  let worst = 0;
  for (let k = 0; k < 80; k++) {
    const px = -50 + k * 6, py = 20 + (k % 6) * 12;
    const a = G.transmissionAt(whole, rig, px, py, smooth);
    const l = G.transmissionAt(left, rig, px, py, smooth), r = G.transmissionAt(right, rig, px, py, smooth);
    worst = Math.max(worst, ...a.map((v, c) => Math.abs(v - l[c] * r[c])));
  }
  check("pieces: two leaves = the whole door (one continuous image)", worst < 1e-9, worst);
  // A leaf swung open 90° about end a still carries its slice (the image turns with it).
  const swung = G.muralFrom({ ax: 0, ay: 0, bx: 0, by: 200, bottom: 0, top: 100, u0: 0, u1: 0.5 });
  check("pieces: a swung leaf casts its own slice", G.transmissionAt(swung, G.directionalRig({ toLight: 180, altitude: 45, floor: 0 }), 50, 100, (u, v) => [0, 0, 0, u < 0.5 ? 1 : 0])[0] < 1e-3);
  check("pieces: a slice half as wide crosses half the texels", near(G.texelsCrossed(left, G.lookFrom({}), 0.5, 100, 0, 64, 64) * 2, G.texelsCrossed(G.muralFrom({ ax: 0, ay: 0, bx: 200, by: 0, bottom: 0, top: 100 }), G.lookFrom({}), 0.5, 100, 0, 64, 64), 1e-9));
});

describe("a leaf that rises into the lintel or sinks into the floor", () => {
  // Wall 0–100, the leaf risen to 40–140; its image's top half (v < 0.5, the leaf's 90–140) is opaque.
  const leaf = G.muralFrom({ ax: 0, ay: 0, bx: 400, by: 0, bottom: 40, top: 140, clipBottom: 0, clipTop: 100 });
  const topHalf = (u, v) => [0, 0, 0, v < 0.5 ? 1 : 0];
  const rig = G.directionalRig({ toLight: 270, altitude: 45, floor: 0 });   // floor y = height crossed
  const T = y => G.transmissionAt(leaf, rig, 200, y, topHalf)[0];
  check("risen leaf: its opaque top casts below the lintel (z 90–100)", T(95) < 1e-3, T(95));
  check("risen leaf: its clear lower part lets light through", T(70) > 0.999);
  check("risen leaf: nothing above the wall's top casts", T(120) > 0.999 && T(135) > 0.999);
  check("risen leaf: footprint stops at the wall's top", G.footprint(leaf, rig).filter((v, i) => i % 2).every(y => y <= 103));
  const sunk = G.muralFrom({ ax: 0, ay: 0, bx: 400, by: 0, bottom: -60, top: 40, clipBottom: 0, clipTop: 100 });
  check("sunk leaf: the part above the floor casts with its image", near(G.transmissionAt(sunk, rig, 200, 20, (u, v) => [0, 0, 0, v < 0.3 ? 1 : 0])[0], 0, 1e-3) && G.transmissionAt(sunk, rig, 200, 35, (u, v) => [0, 0, 0, v > 0.5 ? 1 : 0])[0] > 0.999);
  check("a leaf wholly in the lintel: nothing", G.muralFrom({ ax: 0, ay: 0, bx: 400, by: 0, bottom: 110, top: 200, clipBottom: 0, clipTop: 100 }) === null);
});

describe("pieces on one wall line", () => {
  // Wall Top 20 ft (400 px), Door Top 10 ft (200 px); a lamp north, 30 ft up.
  const solidAll = () => [0, 0, 0, 1];
  const lamp = G.pointRig({ x: 200, y: -200, z: 600, floor: 0, radius: 3000 });
  const pieces = [
    G.muralFrom({ ax: 0, ay: 0, bx: 400, by: 0, bottom: 0, top: 200, fillOpacity: 1 }),
    G.muralFrom({ ax: 0, ay: 0, bx: 400, by: 0, bottom: 200, top: 400, fillOpacity: 1, solid: true })
  ];
  const product = (ms, rig, x, y, s = solidAll) => ms.reduce((t, m) => t * G.transmissionAt(m, rig, x, y, s, { lightSamples: 16 })[0], 1);
  const summed = (ms, rig, x, y, s = solidAll) => G.groupTransmission(ms, rig, x, y, s, { lightSamples: 16 })[0];
  // The seam (200 px up) lands 100 px south of the wall; the most light anywhere across it.
  const peak = (f, bulb) => { let worst = 0; for (let y = 60; y <= 140; y++) worst = Math.max(worst, f(pieces, { ...lamp, bulb }, 200, y)); return worst; };
  check("seam: the doorway and the wall above are one line group", JSON.stringify(G.lineGroups(pieces)) === "[[0,1]]");
  check("seam: multiplied, a strip of light", peak(product, 40) > 0.15, peak(product, 40).toFixed(3));
  for (const bulb of [8, 40, 120]) check(`seam: added up, no strip (bulb ${bulb} px)`, peak(summed, bulb) < 0.01, peak(summed, bulb).toFixed(4));
  // Its free edge keeps its soft fade: the wall's top (400 px up) lands 400 px south.
  const far = y => summed(pieces, { ...lamp, bulb: 40 }, 200, y);
  check("seam: the top edge still soft", far(400) > 0.2 && far(400) < 0.8 && far(300) < 0.02 && far(500) > 0.98, [far(300), far(400), far(500)].map(v => v.toFixed(2)).join());
  // Fill's share adds too: the solid wall above, as dark as one wall, right up to the doorway's shadow.
  const sol = y => G.groupTransmission(pieces, { ...lamp, bulb: 40 }, 200, y, solidAll, { lightSamples: 16 }).solid;
  check("seam: Fill's share adds (1 well inside the wall's shadow, never past 1)", sol(250) > 0.99 && sol(100) <= 1, [sol(100), sol(250)].map(v => v.toFixed(2)).join());
  // A double door's closed leaves of glass: the same light as one pane of it.
  const glass = () => [1, 0.6, 0.2, 0.4];
  const whole = G.muralFrom({ ax: 0, ay: 0, bx: 400, by: 0, bottom: 0, top: 200 });
  const leaves = [
    G.muralFrom({ ax: 0, ay: 0, bx: 200, by: 0, bottom: 0, top: 200, u0: 0, u1: 0.5 }),
    G.muralFrom({ ax: 200, ay: 0, bx: 400, by: 0, bottom: 0, top: 200, u0: 0.5, u1: 1 })
  ];
  const rig = { ...lamp, bulb: 40 };
  let diff = 0, diffMul = 0;
  for (let x = 150; x <= 250; x += 2) for (const y of [20, 60]) {
    const one = G.transmissionAt(whole, rig, x, y, glass, { lightSamples: 16 }), two = G.groupTransmission(leaves, rig, x, y, glass, { lightSamples: 16 });
    const mul = leaves.map(m => G.transmissionAt(m, rig, x, y, glass, { lightSamples: 16 }));
    for (let c = 0; c < 3; c++) { diff = Math.max(diff, Math.abs(one[c] - two[c])); diffMul = Math.max(diffMul, Math.abs(one[c] - mul[0][c] * mul[1][c])); }
  }
  check("seam: glass leaves cast as one pane across the middle", diff < 0.01, `${diff.toFixed(4)} (multiplied: ${diffMul.toFixed(3)})`);
  // A swung leaf stands off the wall line: not in the group (it multiplies, as any other mural).
  check("seam: a swung leaf is no part of the line", G.lineGroups([G.muralFrom({ ax: 0, ay: 0, bx: 0, by: 200, bottom: 0, top: 200 }), pieces[1]]).length === 0);
  // A reversed piece on the same line (b → a) still counts; a parallel one beside it doesn't.
  check("seam: the same line either way round", G.lineGroups([pieces[0], G.muralFrom({ ax: 400, ay: 0, bx: 0, by: 0, bottom: 200, top: 400 })]).length === 1);
  check("seam: a parallel wall a little off isn't", G.lineGroups([pieces[0], G.muralFrom({ ax: 0, ay: 3, bx: 400, by: 3, bottom: 200, top: 400 })]).length === 0);
  // Hard light: solid across the seam either way.
  check("seam: hard light, dark across the seam", peak(summed, 0) < 1e-6 && peak(product, 0) < 1e-6);
});

describe("facing the light", () => {
  // An east–west card 200 px long; a lamp due east, level with it: edge on, it casts nothing; turned, a full shadow.
  const card = G.muralFrom({ ax: 100, ay: 0, bx: 300, by: 0, bottom: 0, top: 150 });
  const east = G.pointRig({ x: 700, y: 0, z: 200, floor: 0, radius: 2000 });
  const faced = G.faceLight(card, east);
  check("face: turned square to the light, about its middle, the same length", near(faced.ex, 0) && near(Math.abs(faced.ey), 1) && near((faced.ax + faced.bx) / 2, 200) && near(Math.hypot(faced.bx - faced.ax, faced.by - faced.ay), 200));
  const solidAll = () => [0, 0, 0, 1];
  check("face: edge on it casts nothing; turned, a full shadow", G.transmissionAt(card, east, 100, 60, solidAll)[0] > 0.999 && G.transmissionAt(faced, east, 100, 60, solidAll)[0] < 1e-6);
  // Read left to right as the light sees it: a lamp due north looks south; its left is east, so u = 0 is east.
  const north = G.pointRig({ x: 200, y: -500, z: 200, floor: 0, radius: 2000 });
  const fn = G.faceLight(card, north);
  check("face: the image reads left to right from the light (lamp north: u 0 at the east end)", fn.ax > fn.bx && near(fn.ay, 0), [fn.ax, fn.bx]);
  check("face: a directional light turns it too", near(Math.abs(G.faceLight(card, G.directionalRig({ toLight: 0, altitude: 40 })).ey), 1));
  check("face: a light right above its middle leaves it", G.faceLight(card, G.pointRig({ x: 200, y: 0, z: 400, floor: 0, radius: 900 })) === card);
});
