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
 * Pure (no Foundry, no DOM but an optional canvas): per-pixel sums are + − × ÷ and sqrt, the angle's trig once, the
 * splatter's randomness an integer hash, so a pattern comes out the same everywhere.
 */

export const PATTERNS = ["bars", "grid", "dots", "splatter"];
export const PATTERN_DEFAULTS = { pattern: "bars", patternSize: 0.25, patternGap: 0.75, patternSeed: 1 };
/** A splatter's tile: this many cells a side (seamless: its randomness repeats every so many cells). */
export const SPLATTER_CELLS = 4;
const PREFIX = "pattern:";

const num = (v, d) => (Number.isFinite(Number(v)) && v !== "" && v !== null ? Number(v) : d);

/**
 * A mural's pattern settings (its flags or the sheet's values), filled in from the defaults; null when its Source is
 * the image. (0.36.0's box `patternOn` reads as the pattern too.)
 */
export function patternOf(f) {
  if (!f) return null;
  const on = f.source === "pattern" || (f.source === undefined && (f.patternOn === true || f.patternOn === "true"));
  if (!on) return null;
  const pattern = PATTERNS.includes(f.pattern) ? f.pattern : PATTERN_DEFAULTS.pattern;
  return {
    pattern,
    size: Math.max(0.01, num(f.patternSize, PATTERN_DEFAULTS.patternSize)),
    gap: Math.max(0, num(f.patternGap, PATTERN_DEFAULTS.patternGap)),
    seed: Math.round(num(f.patternSeed, PATTERN_DEFAULTS.patternSeed))
  };
}

/**
 * 0.37.0 (the user: Angle out, Placement's Rotation instead, and the pattern endless, not a picture cropped then
 * tiled): a pattern is one tile, repeated over the wall (Tile repeat, forced), so Scale, Offset, Rotation and the
 * motions move an endless pattern. The tile's size in scene units: one period (Size + Gap) square; a splatter's,
 * SPLATTER_CELLS periods. { tw, th }.
 */
export function patternTileOf(spec) {
  if (!spec) return null;
  const p = spec.size + spec.gap, n = spec.pattern === "splatter" ? SPLATTER_CELLS : 1;
  return { tw: p * n, th: p * n };
}

/** The pattern's "src": every setting in it (rounded), so the image caches key on it as on a path. Not the wall's size. */
export function patternSrc(spec) {
  const r = v => Math.round(v * 1000) / 1000;
  return `${PREFIX}${spec.pattern};size=${r(spec.size)};gap=${r(spec.gap)}${spec.pattern === "splatter" ? `;seed=${spec.seed}` : ""}`;
}

export const isPatternSrc = src => typeof src === "string" && src.startsWith(PREFIX);

/** Back from a src: { pattern, size, gap, seed }, or null. */
export function parsePatternSrc(src) {
  if (!isPatternSrc(src)) return null;
  const [pattern, ...parts] = src.slice(PREFIX.length).split(";");
  const o = Object.fromEntries(parts.map(p => p.split("=")));
  return { pattern: PATTERNS.includes(pattern) ? pattern : "bars", size: Math.max(0.01, num(o.size, 0.25)), gap: Math.max(0, num(o.gap, 0.75)), seed: Math.round(num(o.seed, 1)) };
}

/**
 * The tile's picture size: { W, H, ppu } (px, px, px per scene unit). A period 64–256 px, more when the solid is a thin
 * share of it (at least 4 px across); a splatter's cells 32–128 px each.
 */
export function patternSize(spec) {
  const p = spec.size + spec.gap;
  const per = spec.pattern === "splatter" ? Math.min(128, Math.max(32, Math.ceil(4 * p / spec.size)))
    : Math.min(256, Math.max(64, Math.ceil(4 * p / spec.size)));
  const n = spec.pattern === "splatter" ? SPLATTER_CELLS : 1;
  return { W: per * n, H: per * n, ppu: per / p };
}

/** An integer hash to 0–1 (the splatter's randomness: the same everywhere). */
function hash(x, y, s) {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(s | 0, 2147483647)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** Wrap t into [−p/2, p/2). */
const wrap = (t, p) => t - p * Math.floor(t / p + 0.5);

/**
 * Draw a pattern's tile: straight RGBA (black, alpha = how solid), W × H px, `ppu` px per scene unit, seamless (its
 * edges meet the next tile's). Edges anti-aliased over a pixel (signed distance × px per unit).
 * - bars: upright bars `size` wide, `gap` apart (one in the tile's middle);
 * - grid: bars both ways;
 * - dots: round dots `size` across, `gap` between them;
 * - splatter: dots of 50–100 % `size`, one in three cells of four, each at a random place (`seed`).
 */
export function makePattern(spec, W, H, ppu) {
  const data = new Uint8ClampedArray(W * H * 4);
  const size = Math.max(0.01, spec.size), gap = Math.max(0, spec.gap), p = size + gap, half = size / 2;
  const cx = W / ppu / 2, cy = H / ppu / 2, seed = spec.seed | 0, N = SPLATTER_CELLS;
  const m = i => ((i % N) + N) % N;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let d;
      if (spec.pattern === "splatter") {
        const fx = (x + 0.5) / ppu, fy = (y + 0.5) / ppu, gx = Math.floor(fx / p), gy = Math.floor(fy / p);
        d = Infinity;
        for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
          const ix = gx + i, iy = gy + j, hx = m(ix), hy = m(iy);
          if (hash(hx, hy, seed + 7) < 0.25) continue;   // some cells empty
          const ox = (ix + 0.15 + 0.7 * hash(hx, hy, seed)) * p, oy = (iy + 0.15 + 0.7 * hash(hx, hy, seed + 1)) * p;
          const r = half * (0.5 + 0.5 * hash(hx, hy, seed + 2));
          const dx = fx - ox, dy = fy - oy;
          d = Math.min(d, Math.sqrt(dx * dx + dy * dy) - r);
        }
      } else {
        const u = (x + 0.5) / ppu - cx, v = (y + 0.5) / ppu - cy;
        const tu = wrap(u, p), tv = wrap(v, p), du = Math.abs(tu) - half, dv = Math.abs(tv) - half;
        if (spec.pattern === "grid") d = Math.min(du, dv);
        else if (spec.pattern === "dots") d = Math.sqrt(tu * tu + tv * tv) - half;
        else d = du;
      }
      const cov = Math.min(1, Math.max(0, 0.5 - d * ppu));
      data[(y * W + x) * 4 + 3] = Math.round(cov * 255);
    }
  }
  return data;
}

/** A canvas holding a pattern src's tile (what the image loaders take in place of a loaded file), or null. */
export function patternCanvas(src) {
  const s = parsePatternSrc(src);
  if (!s || typeof document === "undefined") return null;
  const { W, H, ppu } = patternSize(s);
  const c = document.createElement("canvas");
  c.width = W; c.height = H;
  c.getContext("2d").putImageData(new ImageData(makePattern(s, W, H, ppu), W, H), 0, 0);
  return c;
}
