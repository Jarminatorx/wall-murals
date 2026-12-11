// Procedural patterns (scripts/pattern.js, 0.36.0; 0.37.0: one seamless tile, no Angle). Run: node test/pattern.test.mjs
import * as P from "../scripts/pattern.js";
import { lookFrom, placeLook, heightFromImageOn } from "../scripts/mural-geometry.js";
let pass = 0, fail = 0;
const check = (name, ok, detail = "") => { if (ok) pass++; else { fail++; console.log("FAIL", name, detail); } };
const cover = d => { let s = 0; for (let i = 3; i < d.length; i += 4) s += d[i]; return s / 255 / (d.length / 4); };
const draw = spec => { const z = P.patternSize(spec); return { ...z, d: P.makePattern(spec, z.W, z.H, z.ppu) }; };
const a = (r, x, y) => r.d[(y * r.W + x) * 4 + 3];
const seamless = r => { let worst = 0; for (let y = 0; y < r.H; y++) worst = Math.max(worst, Math.abs(a(r, 0, y) - a(r, r.W - 1, y)) - 0, 0); for (let x = 0; x < r.W; x++) worst = Math.max(worst, Math.abs(a(r, x, 0) - a(r, x, r.H - 1))); return worst; };
const sameEdges = r => { // the column past the right edge is column 0: compare column 0 with what column W would be (tile period W)
  for (let y = 0; y < r.H; y++) for (let x = 0; x < r.W; x++) if (a(r, x, y) !== a(r, (x + r.W) % r.W, y)) return false; return true; };

check("image source: no pattern", P.patternOf({ source: "image", pattern: "bars" }) === null && P.patternOf(null) === null && P.patternOf({}) === null);
const sp = P.patternOf({ source: "pattern" });
check("pattern source: the defaults (0.39.0: Size 1, Gap 1, Gap Y as Gap, no randomness)", sp.pattern === "bars" && sp.size === 1 && sp.gap === 1 && sp.gapY === 1 && sp.random === 0 && sp.seed === 1 && !("angle" in sp), JSON.stringify(sp));
check("Gap Y as Gap until set", P.patternOf({ source: "pattern", patternGap: 2 }).gapY === 2 && P.patternOf({ source: "pattern", patternGap: 2, patternGapY: 0.5 }).gapY === 0.5);
check("0.36's box still reads as a pattern", !!P.patternOf({ patternOn: true }) && P.patternOf({ patternOn: true, source: "image" }) === null);
check("an unknown pattern: bars", P.patternOf({ source: "pattern", pattern: "zebra" }).pattern === "bars");
const src = P.patternSrc({ pattern: "grid", size: 0.5, gap: 1, seed: 1 });
const back = P.parsePatternSrc(src);
check("src round trip, no wall size in it", P.isPatternSrc(src) && back.pattern === "grid" && back.size === 0.5 && back.gap === 1 && !/wall|angle/.test(src), src);
check("a file path is no pattern", !P.isPatternSrc("modules/x.webp") && P.parsePatternSrc("modules/x.webp") === null);
check("splatter's src carries its seed", /seed=4/.test(P.patternSrc({ pattern: "splatter", size: 1, gap: 1, seed: 4 })));
check("tile: one period (Gap Y up); random, four; a splatter's eight", JSON.stringify(P.patternTileOf({ pattern: "bars", size: 0.25, gap: 0.75 })) === '{"tw":1,"th":1}'
  && JSON.stringify(P.patternTileOf({ pattern: "dots", size: 1, gap: 1, gapY: 0.5 })) === '{"tw":2,"th":1.5}' && P.patternTileOf({ pattern: "dots", size: 1, gap: 1, random: 0.2 }).tw === 8 && P.patternTileOf({ pattern: "splatter", size: 0.5, gap: 0.5 }).tw === 8);
{
  const g = draw({ pattern: "grid", size: 0.5, gap: 1.5, gapY: 0.5 });
  check("grid: Gap Y spaces the level lines (1 − 0.75 × 0.5 solid)", Math.abs(cover(g.d) - (1 - 0.75 * 0.5)) < 0.03, cover(g.d));
  const d0 = draw({ pattern: "dots", size: 0.5, gap: 0.5 }), d1 = draw({ pattern: "dots", size: 0.5, gap: 0.5, random: 0.6, seed: 2 });
  check("Randomness: dots move (and shrink, some go): less solid than even ones", cover(d1.d) < cover(d0.d) && cover(d1.d) > 0.05, `${cover(d0.d)} ${cover(d1.d)}`);
  const b1 = draw({ pattern: "bars", size: 0.25, gap: 0.75, random: 0.5, seed: 1 }), b2 = draw({ pattern: "bars", size: 0.25, gap: 0.75, random: 0.5, seed: 9 });
  check("Randomness: bars keep their share; the seed moves them", Math.abs(cover(b1.d) - 0.25) < 0.04 && b1.d.some((v, i) => v !== b2.d[i]), cover(b1.d));
}
const z = P.patternSize({ pattern: "bars", size: 0.25, gap: 0.75 });
check("a small tile (64–256 px)", z.W >= 64 && z.W <= 256 && z.W === z.H, JSON.stringify(z));
check("a thin bar gets more px (at least 4 across)", P.patternSize({ pattern: "bars", size: 0.02, gap: 0.98 }).W === 200);

const bars = draw({ pattern: "bars", size: 0.25, gap: 0.75 });
check("bars: a quarter solid", Math.abs(cover(bars.d) - 0.25) < 0.02, cover(bars.d));
check("bars: upright (the same down a column)", [...Array(bars.W).keys()].every(x => a(bars, x, 0) === a(bars, x, bars.H - 1)));
check("bars: solid in the middle, clear at the edges (tiles meet in a gap)", a(bars, bars.W / 2, 3) === 255 && a(bars, 0, 3) === 0 && a(bars, bars.W - 1, 3) === 0);
const grid = draw({ pattern: "grid", size: 0.25, gap: 0.75 });
check("grid: 1 − 0.75² solid", Math.abs(cover(grid.d) - 0.4375) < 0.02, cover(grid.d));
const dots = draw({ pattern: "dots", size: 0.5, gap: 0.5 });
check("dots: π r² a tile", Math.abs(cover(dots.d) - Math.PI * 0.0625) < 0.02, cover(dots.d));
// Seamless (0.39.0: any random tile, the splatter's noise): across the tile's edge it changes no more than inside it.
const seam = r => {
  let edge = 0, inner = 0, n = 0;
  for (let y = 0; y < r.H; y++) { edge += Math.abs(a(r, r.W - 1, y) - a(r, 0, y)); for (let x = 0; x < r.W - 1; x++) { inner += Math.abs(a(r, x, y) - a(r, x + 1, y)); n++; } }
  for (let x = 0; x < r.W; x++) edge += Math.abs(a(r, x, r.H - 1) - a(r, x, 0));
  return [edge / (r.W + r.H), inner / n];
};
for (const spec of [{ pattern: "splatter", size: 0.5, gap: 0.5, seed: 3 }, { pattern: "splatter", size: 1, gap: 2, random: 0.8, seed: 5 }, { pattern: "dots", size: 0.5, gap: 1, gapY: 0.7, random: 0.7, seed: 2 }, { pattern: "grid", size: 0.3, gap: 1, gapY: 2, random: 0.5, seed: 4 }]) {
  const [e, i] = seam(draw(spec));
  check(`seamless: ${spec.pattern} r${spec.random ?? 0}`, e <= 3 * i + 2, `${e.toFixed(1)} vs ${i.toFixed(1)}`);
}
const s1 = draw({ pattern: "splatter", size: 0.5, gap: 0.5, seed: 1 }), s2 = draw({ pattern: "splatter", size: 0.5, gap: 0.5, seed: 2 }), s1b = draw({ pattern: "splatter", size: 0.5, gap: 0.5, seed: 1 });
check("splatter: the same seed, the same picture", s1.d.every((v, i) => v === s1b.d[i]));
check("splatter: another seed, another scatter", s1.d.some((v, i) => v !== s2.d[i]));
check("splatter: Size ÷ (Size + Gap) of it solid (noise blobs)", Math.abs(cover(s1.d) - 0.5) < 0.03 && Math.abs(cover(draw({ pattern: "splatter", size: 1, gap: 3, seed: 1 }).d) - 0.25) < 0.03, cover(s1.d));
check("edges anti-aliased (part-alpha texels)", draw({ pattern: "dots", size: 0.3, gap: 0.7 }).d.some((v, i) => i % 4 === 3 && v > 0 && v < 255));
check("black: colour is 0 everywhere", bars.d.every((v, i) => i % 4 === 3 || v === 0));
const sizes = [0.1, 0.5].map(size => cover(draw({ pattern: "bars", size, gap: 1 - size }).d));
check("Size in scene units: the solid share follows size ÷ period", Math.abs(sizes[0] - 0.1) < 0.02 && Math.abs(sizes[1] - 0.5) < 0.02, sizes.join(" "));
let worst = 0;
for (const pattern of P.PATTERNS) for (const [size, gap] of [[0.25, 0.75], [0.05, 3], [2, 0.1]]) for (const random of [0, 0.7]) { const t0 = performance.now(); draw({ pattern, size, gap, random, seed: 2 }); worst = Math.max(worst, performance.now() - t0); }
check("fast: any tile in under 80 ms (0.36's wall-sized picture: ~half a second)", worst < 80, `${worst.toFixed(1)} ms`);

// Placement: a pattern repeats (Tile forced), Fit plain, its tile sized in scene units on the wall.
const L = lookFrom({ source: "pattern", pattern: "bars", patternSize: 0.25, patternGap: 0.75, fit: "cover", tile: "off", rotation: 30 });
check("look: a pattern tiles, no Fit, Rotation kept", L.tile === "repeat" && L.repeat === true && L.fit === "stretch" && L.rotation === 30 && L.patternTile?.[0] === 1, JSON.stringify({ t: L.tile, f: L.fit }));
const placed = placeLook(L, 20 / 8, 1, { w: 20, h: 8 });
check("place: one tile is 1 ft on a 20 × 8 ft wall (20 × 8 repeats)", Math.abs(placed.scaleX - 1 / 20) < 1e-9 && Math.abs(placed.scaleY - 1 / 8) < 1e-9, `${placed.scaleX} ${placed.scaleY}`);
const placed2 = placeLook(lookFrom({ source: "pattern", patternSize: 0.25, patternGap: 0.75, scaleX: 2, scaleY: 2 }), 1, 1, { w: 10, h: 10 });
check("place: Scale grows the tile", Math.abs(placed2.scaleX - 0.2) < 1e-9);
check("an image look isn't touched", !lookFrom({ fit: "cover" }).patternTile && lookFrom({ fit: "cover" }).fit === "cover");
check("Wall Top from image: never for a pattern", heightFromImageOn({ fit: "height" }) && !heightFromImageOn({ fit: "height", source: "pattern" }));

console.log(fail ? `pattern: ${pass} passed, ${fail} FAILED` : `pattern: ${pass} passed`);
process.exit(fail ? 1 : 0);
