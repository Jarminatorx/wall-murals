// Procedural patterns (scripts/pattern.js, 0.36.0). Run: node test/pattern.test.mjs
import * as P from "../scripts/pattern.js";
let pass = 0, fail = 0;
const check = (name, ok, detail = "") => { if (ok) pass++; else { fail++; console.log("FAIL", name, detail); } };
const cover = d => { let s = 0; for (let i = 3; i < d.length; i += 4) s += d[i]; return s / 255 / (d.length / 4); };
const draw = (spec, w = 20, h = 10) => { const z = P.patternSize(w, h); return { ...z, d: P.makePattern(spec, z.W, z.H, z.ppu) }; };
const at = (r, xFt, yFt) => r.d[(Math.floor(yFt * r.ppu) * r.W + Math.floor(xFt * r.ppu)) * 4 + 3];

check("off: no pattern", P.patternOf({ patternOn: false, pattern: "bars" }) === null && P.patternOf(null) === null);
const sp = P.patternOf({ patternOn: true });
check("on: the defaults", sp.pattern === "bars" && sp.size === 0.25 && sp.gap === 0.75 && sp.angle === 0 && sp.seed === 1, JSON.stringify(sp));
check("an unknown pattern: bars", P.patternOf({ patternOn: true, pattern: "zebra" }).pattern === "bars");
const src = P.patternSrc({ pattern: "grid", size: 0.5, gap: 1, angle: 30, seed: 1 }, 20, 7.5);
const back = P.parsePatternSrc(src);
check("src round trip", P.isPatternSrc(src) && back.pattern === "grid" && back.size === 0.5 && back.gap === 1 && back.angle === 30 && back.w === 20 && back.h === 7.5, src);
check("a file path is no pattern", !P.isPatternSrc("modules/x.webp") && P.parsePatternSrc("modules/x.webp") === null);
check("splatter's src carries its seed, not an angle", /seed=4/.test(P.patternSrc({ pattern: "splatter", size: 1, gap: 1, angle: 30, seed: 4 }, 10, 10)) && !/angle/.test(P.patternSrc({ pattern: "splatter", size: 1, gap: 1, angle: 30, seed: 4 }, 10, 10)));
const z = P.patternSize(20, 10);
check("picture size: wall shape, at most 1024 px", z.W === 1024 && z.H === 512 && Math.abs(z.ppu - 51.2) < 1e-9, JSON.stringify(z));
check("small wall: 64 px a unit", P.patternSize(4, 2).ppu === 64);

const bars = draw({ pattern: "bars", size: 0.25, gap: 0.75, angle: 0 });
check("bars: a quarter solid", Math.abs(cover(bars.d) - 0.25) < 0.01, cover(bars.d));
check("bars: upright (the same down a column)", at(bars, 10, 1) === at(bars, 10, 9) && at(bars, 10.5, 1) === at(bars, 10.5, 9));
check("bars: one bar at the middle, a gap half a period off", at(bars, 10, 5) === 255 && at(bars, 10.5, 5) === 0, `${at(bars, 10, 5)} ${at(bars, 10.5, 5)}`);
const flat = draw({ pattern: "bars", size: 0.25, gap: 0.75, angle: 90 });
check("bars at 90°: lying (the same along a row)", at(flat, 2, 5) === at(flat, 17, 5) && at(flat, 2, 5.5) === at(flat, 17, 5.5) && at(flat, 10, 5) !== at(flat, 10, 5.5));
const grid = draw({ pattern: "grid", size: 0.25, gap: 0.75 });
check("grid: 1 − 0.75² solid", Math.abs(cover(grid.d) - 0.4375) < 0.01, cover(grid.d));
const dots = draw({ pattern: "dots", size: 0.5, gap: 0.5 });
check("dots: π r² a cell", Math.abs(cover(dots.d) - Math.PI * 0.0625) < 0.01, cover(dots.d));
const s1 = draw({ pattern: "splatter", size: 0.5, gap: 0.5, seed: 1 }), s2 = draw({ pattern: "splatter", size: 0.5, gap: 0.5, seed: 2 }), s1b = draw({ pattern: "splatter", size: 0.5, gap: 0.5, seed: 1 });
check("splatter: the same seed, the same picture", s1.d.every((v, i) => v === s1b.d[i]));
check("splatter: another seed, another scatter", s1.d.some((v, i) => v !== s2.d[i]));
check("splatter: some solid, mostly clear", cover(s1.d) > 0.02 && cover(s1.d) < 0.3, cover(s1.d));
check("edges anti-aliased (part-alpha texels)", bars.d.some((v, i) => i % 4 === 3 && v > 0 && v < 255));
check("black: colour is 0 everywhere", bars.d.every((v, i) => i % 4 === 3 || v === 0));
const sizes = [0.1, 0.5].map(size => cover(draw({ pattern: "bars", size, gap: 1 - size }).d));
check("Size in scene units: the solid share follows size ÷ period", Math.abs(sizes[0] - 0.1) < 0.01 && Math.abs(sizes[1] - 0.5) < 0.01, sizes.join(" "));
const t0 = performance.now(); draw({ pattern: "splatter", size: 0.25, gap: 0.75, seed: 3 }); const ms = performance.now() - t0;
check("fast: a 1024 × 512 splatter (the slowest) in under 250 ms", ms < 250, `${ms.toFixed(1)} ms`);

console.log(fail ? `pattern: ${pass} passed, ${fail} FAILED` : `pattern: ${pass} passed`);
process.exit(fail ? 1 : 0);
