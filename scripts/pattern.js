/**
 * Procedural patterns (0.36.0, the user: "let's build it", parked since 0.17.0 as Jarminator's ask via Slow Doors).
 *
 * A pattern stands in for the mural's Image: bars, a grid, dots or a splatter, black where solid and clear between,
 * sized in scene units (ft) so it looks the same on any wall. 0.37.0: it's one small seamless tile (patternCanvas),
 * repeated over the wall (lookFrom forces Tile repeat; placeLook sizes it in scene units), and from then on is an
 * image like any other: the alpha grade (Invert, Lift, Gain, Gamma), Colour, Glass, Placement, Motion, sight and the
 * eye shadow all read it as they read a file. Nothing per frame.
 *
 * Its "src" carries everything it's drawn from (patternSrc), so the image caches key on it as on a path.
 * Pure (no Foundry, no DOM but an optional canvas): per-pixel sums are + − × ÷ and sqrt, randomness an integer hash,
 * so a pattern comes out the same everywhere.
 *
 * 0.39.0 (the user): Size 1 by default; Gap and a vertical Gap Y; Randomness (0–1) jitters where each bar, line or dot
 * sits (and a dot's size; past halfway some dots go), for any kind; Splatter is blobs of seamless noise now (Size the
 * blobs' scale, Gap how much is clear between them, Randomness how ragged their edges). A tile with any randomness
 * holds 4 × 4 periods, its randomness repeating every 4, so its edges still meet.
 */

export const PATTERNS = ["bars", "grid", "dots", "splatter"];
export const PATTERN_DEFAULTS = { pattern: "bars", patternSize: 1, patternGap: 1, patternGapY: 1, patternRandom: 0, patternSeed: 1 };
/** A random tile (any Randomness, or a splatter): this many periods a side (its randomness repeats every so many). */
export const RANDOM_CELLS = 4;
/** A splatter's tile: 8 × 8 blobs (its noise repeating every 8). */
export const SPLATTER_CELLS = 8;
const PREFIX = "pattern:";

const num = (v, d) => (Number.isFinite(Number(v)) && v !== "" && v !== null ? Number(v) : d);

/**
 * A mural's pattern settings (its flags or the sheet's values), filled in from the defaults; null when its Source is
 * the image. (0.36.0's box `patternOn` reads as the pattern too.) Gap Y: as Gap when never set.
 */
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

/** A spec with every field (one written by hand may leave Gap Y, Randomness or Seed out). */
const full = spec => ({ ...spec, size: Math.max(0.01, num(spec.size, 1)), gap: Math.max(0, num(spec.gap, 1)), gapY: Math.max(0, num(spec.gapY, num(spec.gap, 1))),
  random: Math.min(1, Math.max(0, num(spec.random, 0))), seed: Math.round(num(spec.seed, 1)) });
const cellsOf = spec => (spec.pattern === "splatter" ? SPLATTER_CELLS : spec.random > 0 ? RANDOM_CELLS : 1);
/** The period across and up (scene units). Bars run up the wall: up, its period is across's (a square tile). */
const periodsOf = spec => { const px = spec.size + spec.gap; return [px, spec.pattern === "bars" ? px : spec.size + spec.gapY]; };

/**
 * 0.37.0: a pattern is one tile, repeated over the wall (Tile repeat, forced), so Scale, Offset, Rotation and the
 * motions move an endless pattern. Its size in scene units: { tw, th }.
 */
export function patternTileOf(spec) {
  if (!spec) return null;
  spec = full(spec);
  const [px, py] = periodsOf(spec), n = cellsOf(spec);
  return { tw: px * n, th: py * n };
}

/** The pattern's "src": every setting in it (rounded), so the image caches key on it as on a path. Not the wall's size. */
export function patternSrc(spec) {
  spec = full(spec);
  const r = v => Math.round(v * 1000) / 1000;
  const rnd = spec.pattern === "splatter" || spec.random > 0;
  return `${PREFIX}${spec.pattern};size=${r(spec.size)};gap=${r(spec.gap)}${spec.pattern !== "bars" && spec.gapY !== spec.gap ? `;gapy=${r(spec.gapY)}` : ""}${spec.random > 0 ? `;rand=${r(spec.random)}` : ""}${rnd ? `;seed=${spec.seed}` : ""}`;
}

export const isPatternSrc = src => typeof src === "string" && src.startsWith(PREFIX);

/** Back from a src: { pattern, size, gap, gapY, random, seed }, or null. */
export function parsePatternSrc(src) {
  if (!isPatternSrc(src)) return null;
  const [pattern, ...parts] = src.slice(PREFIX.length).split(";");
  const o = Object.fromEntries(parts.map(p => p.split("=")));
  const gap = Math.max(0, num(o.gap, 1));
  return { pattern: PATTERNS.includes(pattern) ? pattern : "bars", size: Math.max(0.01, num(o.size, 1)), gap, gapY: Math.max(0, num(o.gapy, gap)),
    random: Math.min(1, Math.max(0, num(o.rand, 0))), seed: Math.round(num(o.seed, 1)) };
}

/**
 * The tile's picture size: { W, H, ppu, ppuX, ppuY } (px, px, px per scene unit). A period 64–256 px across (32–128
 * in a random tile), more when the solid is a thin share of it (at least 4 px across); each way a whole number of px
 * a period, so the tile repeats exactly.
 */
export function patternSize(spec) {
  spec = full(spec);
  const [px, py] = periodsOf(spec), n = cellsOf(spec), lo = n > 4 ? 24 : n > 1 ? 32 : 64, hi = n > 4 ? 64 : n > 1 ? 128 : 256;
  // A splatter's blobs are about a period across: 40 px a period is plenty (8 × 8 periods a tile).
  const ppu = spec.pattern === "splatter" ? 40 / Math.max(px, py) : Math.min(hi / Math.max(px, py), Math.max(lo / Math.min(px, py), 4 / spec.size));
  const cx = Math.max(2, Math.round(px * ppu)), cy = Math.max(2, Math.round(py * ppu));
  return { W: cx * n, H: cy * n, ppu: cx / px, ppuX: cx / px, ppuY: cy / py };
}

/** An integer hash to 0–1 (randomness that's the same everywhere). */
function hash(x, y, s) {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(s | 0, 2147483647)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** Wrap t into [−p/2, p/2). */
const wrap = (t, p) => t - p * Math.floor(t / p + 0.5);
const mod = (i, n) => ((i % n) + n) % n;

/** Gradient directions (16, worked out once: the per-pixel sums stay + − ×). */
const GRADS = Array.from({ length: 16 }, (_, i) => [Math.cos(i * Math.PI / 8), Math.sin(i * Math.PI / 8)]);
/** Seamless gradient noise over an n × n lattice (wraps every n), at a point in lattice units: about −0.7…0.7. */
function lattice(x, y, n, seed) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy, ux = fade(fx), uy = fade(fy);
  const g = (i, j) => GRADS[Math.floor(hash(mod(i, n), mod(j, n), seed) * 16) & 15];
  const dot = (i, j, dx, dy) => { const q = g(i, j); return q[0] * dx + q[1] * dy; };
  const a = dot(ix, iy, fx, fy), b = dot(ix + 1, iy, fx - 1, fy), c = dot(ix, iy + 1, fx, fy - 1), d = dot(ix + 1, iy + 1, fx - 1, fy - 1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}
const fade = t => t * t * t * (t * (t * 6 - 15) + 10);

/**
 * Draw a pattern's tile: straight RGBA (black, alpha = how solid), W × H px, `ppuX` / `ppuY` px per scene unit (one
 * value: both), seamless (its edges meet the next tile's). Edges anti-aliased over a pixel.
 * - bars: upright bars `size` wide, `gap` apart;
 * - grid: bars both ways, the level ones `gapY` apart;
 * - dots: round dots `size` across, `gap` apart along a row and `gapY` between rows;
 * - Randomness (`random` 0–1) moves each bar, line or dot by up to half its gap (a dot up to half its period too),
 *   and shrinks dots up to half; past 0.5 up to a quarter of the dots go;
 * - splatter: blobs of seamless gradient noise about `size + gap` apart, `size ÷ (size + gap)` of it solid;
 *   Randomness adds finer noise (ragged, cloudier edges).
 */
export function makePattern(spec, W, H, ppuX, ppuY = ppuX) {
  spec = full(spec);
  const data = new Uint8ClampedArray(W * H * 4);
  const size = Math.max(0.01, spec.size), half = size / 2, rnd = Math.min(1, Math.max(0, spec.random ?? 0));
  const [px, py] = periodsOf({ ...spec, size, gap: Math.max(0, spec.gap), gapY: Math.max(0, spec.gapY ?? spec.gap) });
  const seed = spec.seed | 0, N = cellsOf({ ...spec, random: rnd }), ppu = Math.min(ppuX, ppuY);
  const put = (x, y, d) => { data[(y * W + x) * 4 + 3] = Math.round(Math.min(1, Math.max(0, 0.5 - d * ppu)) * 255); };
  if (spec.pattern === "splatter") {
    // Noise over the tile (N cells a side), then a threshold that leaves the solid share Size asks for.
    const v = new Float32Array(W * H), oct = 1 + Math.round(rnd * 3);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const u = (x + 0.5) / W * N, w = (y + 0.5) / H * N;
      let n = 0, amp = 1, tot = 0;
      for (let o = 0, f = 1; o < oct; o++, f *= 2, amp *= 0.5) { n += amp * lattice(u * f, w * f, N * f, seed + o * 31); tot += amp; }
      v[y * W + x] = n / tot;
    }
    const sorted = Float32Array.from(v).sort(), share = size / (size + Math.max(0, spec.gap));
    const t = sorted[Math.min(sorted.length - 1, Math.max(0, Math.floor((1 - share) * sorted.length)))];
    // Soft over about a pixel: the noise's slope, measured.
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x, gx = v[y * W + mod(x + 1, W)] - v[y * W + mod(x - 1, W)], gy = v[mod(y + 1, H) * W + x] - v[mod(y - 1, H) * W + x];
      const g = Math.max(1e-4, Math.sqrt(gx * gx + gy * gy) / 2);
      data[i * 4 + 3] = Math.round(Math.min(1, Math.max(0, 0.5 + (v[i] - t) / g)) * 255);
    }
    return data;
  }
  const jx = (i, j, k) => (hash(mod(i, N), mod(j, N), seed + k) - 0.5);
  // Each cell's randomness worked out once (N × N cells): where its dot sits, how big, whether it's there; each bar's
  // and line's shift.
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
        // The plain lattice: a bar or dot in each period's middle.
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
        // Bars (and the grid's both ways): each one moved by up to half its gap.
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

/** A canvas holding a pattern src's tile (what the image loaders take in place of a loaded file), or null. */
export function patternCanvas(src) {
  const s = parsePatternSrc(src);
  if (!s || typeof document === "undefined") return null;
  const { W, H, ppuX, ppuY } = patternSize(s);
  const c = document.createElement("canvas");
  c.width = W; c.height = H;
  c.getContext("2d").putImageData(new ImageData(makePattern(s, W, H, ppuX, ppuY), W, H), 0, 0);
  return c;
}
