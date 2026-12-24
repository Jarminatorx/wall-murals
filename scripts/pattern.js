/**
 * Procedural patterns: one seamless tile, black where solid, that stands in for the mural's image. Per-pixel sums use
 * only + − × ÷ and sqrt, and randomness is an integer hash, so every client draws the same pattern.
 */

export const PATTERNS = ["bars", "grid", "dots", "splatter"];
export const PATTERN_DEFAULTS = { pattern: "bars", patternSize: 1, patternGap: 1, patternGapY: 1, patternRandom: 0, patternSeed: 1 };
/** Periods a side in a tile with any Randomness. The randomness wraps at the tile's edge, so tiles still meet. */
export const RANDOM_CELLS = 4;
/** Noise cells a side in a splatter's tile. */
export const SPLATTER_CELLS = 8;
const PREFIX = "pattern:";

const num = (v, d) => (Number.isFinite(Number(v)) && v !== "" && v !== null ? Number(v) : d);

/** A mural's pattern settings from its flags or the sheet's values; null when its Source is the image. `patternOn` is an older flag. */
export function patternOf(f) {
  if (!f) return null;
  const on = f.source === "pattern" || (f.source === undefined && (f.patternOn === true || f.patternOn === "true"));
  if (!on) return null;
  const pattern = PATTERNS.includes(f.pattern) ? f.pattern : PATTERN_DEFAULTS.pattern;
  const gap = Math.max(0, num(f.patternGap, PATTERN_DEFAULTS.patternGap));
  return {
    pattern,
    size: Math.max(0.01, num(f.patternSize, PATTERN_DEFAULTS.patternSize)),
    gap,
    gapY: Math.max(0, num(f.patternGapY, gap)),
    random: Math.min(1, Math.max(0, num(f.patternRandom, PATTERN_DEFAULTS.patternRandom))),
    seed: Math.round(num(f.patternSeed, PATTERN_DEFAULTS.patternSeed))
  };
}

/** Fills in the fields a hand-written spec leaves out. */
const full = spec => ({ ...spec, size: Math.max(0.01, num(spec.size, 1)), gap: Math.max(0, num(spec.gap, 1)), gapY: Math.max(0, num(spec.gapY, num(spec.gap, 1))),
  random: Math.min(1, Math.max(0, num(spec.random, 0))), seed: Math.round(num(spec.seed, 1)) });
const cellsOf = spec => (spec.pattern === "splatter" ? SPLATTER_CELLS : spec.random > 0 ? RANDOM_CELLS : 1);
/** The period across and up, in scene units. Bars have no period up the wall, so their tile is square. */
const periodsOf = spec => { const px = spec.size + spec.gap; return [px, spec.pattern === "bars" ? px : spec.size + spec.gapY]; };

/** The tile's size in scene units. */
export function patternTileOf(spec) {
  if (!spec) return null;
  spec = full(spec);
  const [px, py] = periodsOf(spec), n = cellsOf(spec);
  return { tw: px * n, th: py * n };
}

/** The pattern as an image path. It holds every setting, so the image caches key on it. */
export function patternSrc(spec) {
  spec = full(spec);
  const r = v => Math.round(v * 1000) / 1000;
  const rnd = spec.pattern === "splatter" || spec.random > 0;
  return `${PREFIX}${spec.pattern};size=${r(spec.size)};gap=${r(spec.gap)}${spec.pattern !== "bars" && spec.gapY !== spec.gap ? `;gapy=${r(spec.gapY)}` : ""}${spec.random > 0 ? `;rand=${r(spec.random)}` : ""}${rnd ? `;seed=${spec.seed}` : ""}`;
}

export const isPatternSrc = src => typeof src === "string" && src.startsWith(PREFIX);

export function parsePatternSrc(src) {
  if (!isPatternSrc(src)) return null;
  const [pattern, ...parts] = src.slice(PREFIX.length).split(";");
  const o = Object.fromEntries(parts.map(p => p.split("=")));
  const gap = Math.max(0, num(o.gap, 1));
  return { pattern: PATTERNS.includes(pattern) ? pattern : "bars", size: Math.max(0.01, num(o.size, 1)), gap, gapY: Math.max(0, num(o.gapy, gap)),
    random: Math.min(1, Math.max(0, num(o.rand, 0))), seed: Math.round(num(o.seed, 1)) };
}

/**
 * The tile's size in px, and px per scene unit. Each period is a whole number of px, so the tile repeats exactly.
 * A thin solid gets a finer tile, up to the cap, to stay about 4 px across.
 */
export function patternSize(spec) {
  spec = full(spec);
  const [px, py] = periodsOf(spec), n = cellsOf(spec), lo = n > 4 ? 24 : n > 1 ? 32 : 64, hi = n > 4 ? 64 : n > 1 ? 128 : 256;
  const ppu = spec.pattern === "splatter" ? 40 / Math.max(px, py) : Math.min(hi / Math.max(px, py), Math.max(lo / Math.min(px, py), 4 / spec.size));
  const cx = Math.max(2, Math.round(px * ppu)), cy = Math.max(2, Math.round(py * ppu));
  return { W: cx * n, H: cy * n, ppu: cx / px, ppuX: cx / px, ppuY: cy / py };
}

/** An integer hash to 0–1. */
function hash(x, y, s) {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(s | 0, 2147483647)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** Wraps t into [−p/2, p/2). */
const wrap = (t, p) => t - p * Math.floor(t / p + 0.5);
const mod = (i, n) => ((i % n) + n) % n;

/** Worked out once, so the per-pixel sums stay free of trigonometry. */
const GRADS = Array.from({ length: 16 }, (_, i) => [Math.cos(i * Math.PI / 8), Math.sin(i * Math.PI / 8)]);
/** Gradient noise that wraps every n cells, at a point in lattice units: about −0.7 to 0.7. */
function lattice(x, y, n, seed) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy, ux = fade(fx), uy = fade(fy);
  const g = (i, j) => GRADS[Math.floor(hash(mod(i, n), mod(j, n), seed) * 16) & 15];
  const dot = (i, j, dx, dy) => { const q = g(i, j); return q[0] * dx + q[1] * dy; };
  const a = dot(ix, iy, fx, fy), b = dot(ix + 1, iy, fx - 1, fy), c = dot(ix, iy + 1, fx, fy - 1), d = dot(ix + 1, iy + 1, fx - 1, fy - 1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}
const fade = t => t * t * t * (t * (t * 6 - 15) + 10);

/**
 * Draws a pattern's tile as straight RGBA. ppuX and ppuY are px per scene unit.
 * Randomness moves each bar or line by up to half its gap and each dot by up to half its period, and shrinks dots by up
 * to half; past 0.5 it also removes dots, up to a quarter of them. In a splatter it adds finer noise.
 */
export function makePattern(spec, W, H, ppuX, ppuY = ppuX) {
  spec = full(spec);
  const data = new Uint8ClampedArray(W * H * 4);
  const size = Math.max(0.01, spec.size), half = size / 2, rnd = Math.min(1, Math.max(0, spec.random ?? 0));
  const [px, py] = periodsOf({ ...spec, size, gap: Math.max(0, spec.gap), gapY: Math.max(0, spec.gapY ?? spec.gap) });
  const seed = spec.seed | 0, N = cellsOf({ ...spec, random: rnd }), ppu = Math.min(ppuX, ppuY);
  const put = (x, y, d) => { data[(y * W + x) * 4 + 3] = Math.round(Math.min(1, Math.max(0, 0.5 - d * ppu)) * 255); };
  if (spec.pattern === "splatter") {
    // The threshold comes from the sorted noise, so the solid share is size ÷ (size + gap).
    const v = new Float32Array(W * H), oct = 1 + Math.round(rnd * 3);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const u = (x + 0.5) / W * N, w = (y + 0.5) / H * N;
      let n = 0, amp = 1, tot = 0;
      for (let o = 0, f = 1; o < oct; o++, f *= 2, amp *= 0.5) { n += amp * lattice(u * f, w * f, N * f, seed + o * 31); tot += amp; }
      v[y * W + x] = n / tot;
    }
    const sorted = Float32Array.from(v).sort(), share = size / (size + Math.max(0, spec.gap));
    const t = sorted[Math.min(sorted.length - 1, Math.max(0, Math.floor((1 - share) * sorted.length)))];
    // The noise's own slope sets the edge's width at about a pixel.
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x, gx = v[y * W + mod(x + 1, W)] - v[y * W + mod(x - 1, W)], gy = v[mod(y + 1, H) * W + x] - v[mod(y - 1, H) * W + x];
      const g = Math.max(1e-4, Math.sqrt(gx * gx + gy * gy) / 2);
      data[i * 4 + 3] = Math.round(Math.min(1, Math.max(0, 0.5 + (v[i] - t) / g)) * 255);
    }
    return data;
  }
  const jx = (i, j, k) => (hash(mod(i, N), mod(j, N), seed + k) - 0.5);
  const cell = (i, j) => mod(j, N) * N + mod(i, N);
  const dotX = new Float32Array(N * N), dotY = new Float32Array(N * N), dotR = new Float32Array(N * N), barX = new Float32Array(N), barY = new Float32Array(N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const c = j * N + i, gone = rnd > 0.5 && hash(i, j, seed + 7) < (rnd - 0.5) * 0.5;
    dotX[c] = 0.5 + rnd * jx(i, j, 0); dotY[c] = 0.5 + rnd * jx(i, j, 1);
    dotR[c] = gone ? -1 : half * (1 - 0.5 * rnd * hash(i, j, seed + 2));
  }
  for (let i = 0; i < N; i++) { barX[i] = rnd * (px - size) * jx(i, 0, 3); barY[i] = rnd * (py - size) * jx(0, i, 4); }
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const fx = (x + 0.5) / ppuX, fy = (y + 0.5) / ppuY;
      let d;
      if (rnd <= 0) {
        const tu = wrap(fx - px / 2, px), tv = wrap(fy - py / 2, py), du = Math.abs(tu) - half, dv = Math.abs(tv) - half;
        if (spec.pattern === "grid") d = Math.min(du, dv);
        else if (spec.pattern === "dots") d = Math.sqrt(tu * tu + tv * tv) - half;
        else d = du;
      } else if (spec.pattern === "dots") {
        const gx = Math.floor(fx / px), gy = Math.floor(fy / py);
        d = Infinity;
        for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
          const ix = gx + i, iy = gy + j, c = cell(ix, iy), r = dotR[c];
          if (r < 0) continue;
          const dx = fx - (ix + dotX[c]) * px, dy = fy - (iy + dotY[c]) * py, dd = dx * dx + dy * dy;
          if (dd < (d + r) * (d + r) || d === Infinity) d = Math.min(d, Math.sqrt(dd) - r);
        }
      } else {
        // A moved bar can reach into the next period, so the neighbours count too.
        const along = (f, p, shift) => {
          const g = Math.floor(f / p);
          let m = Infinity;
          for (let i = -1; i <= 1; i++) m = Math.min(m, Math.abs(f - (g + i + 0.5) * p - shift[mod(g + i, N)]) - half);
          return m;
        };
        const du = along(fx, px, barX);
        d = spec.pattern === "grid" ? Math.min(du, along(fy, py, barY)) : du;
      }
      put(x, y, d);
    }
  }
  return data;
}

/** A canvas with the tile for a pattern src, which the image loaders take in place of a loaded file; else null. */
export function patternCanvas(src) {
  const s = parsePatternSrc(src);
  if (!s || typeof document === "undefined") return null;
  const { W, H, ppuX, ppuY } = patternSize(s);
  const c = document.createElement("canvas");
  c.width = W; c.height = H;
  c.getContext("2d").putImageData(new ImageData(makePattern(s, W, H, ppuX, ppuY), W, H), 0, 0);
  return c;
}
