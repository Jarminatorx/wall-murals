/**
 * Procedural patterns (0.36.0, the user: "let's build it", parked since 0.17.0 as Jarminator's ask via Slow Doors).
 *
 * A pattern stands in for the mural's Image: bars, a grid, dots or a splatter, black where solid and clear between,
 * sized in scene units (ft) so it looks the same on any wall. It's drawn once into a picture the wall's shape
 * (patternCanvas) and from then on is an image like any other: the alpha grade (Invert, Lift, Gain, Gamma), Colour,
 * Glass, Placement, Motion, sight and the eye shadow all read it as they read a file. Nothing per frame.
 *
 * Its "src" carries everything it's drawn from (patternSrc), so the image caches key on it as on a path: the same
 * settings on the same wall size share one picture; a change draws a new one.
 * Pure (no Foundry, no DOM but an optional canvas): per-pixel sums are + − × ÷ and sqrt, the angle's trig once, the
 * splatter's randomness an integer hash, so a pattern comes out the same everywhere.
 */

export const PATTERNS = ["bars", "grid", "dots", "splatter"];
export const PATTERN_DEFAULTS = { pattern: "bars", patternSize: 0.25, patternGap: 0.75, patternAngle: 0, patternSeed: 1 };
/** Px per scene unit at most, and the picture's longest side at most (the image loaders shrink it further, by Quality). */
export const PATTERN_PPU = 64, PATTERN_MAX = 1024;
const PREFIX = "pattern:";

const num = (v, d) => (Number.isFinite(Number(v)) && v !== "" && v !== null ? Number(v) : d);

/** A mural's pattern settings (its flags or the sheet's values), filled in from the defaults; null when off. */
export function patternOf(f) {
  if (!f || !(f.patternOn === true || f.patternOn === "true")) return null;
  const pattern = PATTERNS.includes(f.pattern) ? f.pattern : PATTERN_DEFAULTS.pattern;
  return {
    pattern,
    size: Math.max(0.01, num(f.patternSize, PATTERN_DEFAULTS.patternSize)),
    gap: Math.max(0, num(f.patternGap, PATTERN_DEFAULTS.patternGap)),
    angle: num(f.patternAngle, PATTERN_DEFAULTS.patternAngle),
    seed: Math.round(num(f.patternSeed, PATTERN_DEFAULTS.patternSeed))
  };
}

/** The pattern's "src" for a wall `w` × `h` scene units: every setting in it, rounded so small drifts share a picture. */
export function patternSrc(spec, w, h) {
  const r = (v, k = 1000) => Math.round(v * k) / k;
  const wh = `${r(Math.max(0.1, w), 10)}x${r(Math.max(0.1, h), 10)}`;
  const extra = spec.pattern === "splatter" ? `seed=${spec.seed}` : `angle=${r(spec.angle, 10)}`;
  return `${PREFIX}${spec.pattern};size=${r(spec.size)};gap=${r(spec.gap)};${extra};wall=${wh}`;
}

export const isPatternSrc = src => typeof src === "string" && src.startsWith(PREFIX);

/** Back from a src: { pattern, size, gap, angle, seed, w, h }, or null. */
export function parsePatternSrc(src) {
  if (!isPatternSrc(src)) return null;
  const [pattern, ...parts] = src.slice(PREFIX.length).split(";");
  const o = Object.fromEntries(parts.map(p => p.split("=")));
  const [w, h] = String(o.wall ?? "1x1").split("x").map(Number);
  return { pattern: PATTERNS.includes(pattern) ? pattern : "bars", size: num(o.size, 0.25), gap: num(o.gap, 0.75), angle: num(o.angle, 0), seed: Math.round(num(o.seed, 1)), w: w || 1, h: h || 1 };
}

/** The picture's size for a wall w × h scene units: { W, H, ppu } (px, px, px per unit). */
export function patternSize(w, h) {
  const ppu = Math.min(PATTERN_PPU, PATTERN_MAX / Math.max(w, h, 1e-6));
  return { W: Math.max(1, Math.round(w * ppu)), H: Math.max(1, Math.round(h * ppu)), ppu };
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
 * Draw a pattern: straight RGBA (black, alpha = how solid), W × H px for a wall `w` × `h` scene units, top row the
 * wall's top. Edges anti-aliased over a pixel (signed distance × px per unit).
 * - bars: upright bars `size` wide, `gap` apart, turned by `angle` (degrees) about the wall's middle;
 * - grid: bars both ways;
 * - dots: round dots `size` across on a square lattice, `gap` between them;
 * - splatter: dots of 50–100 % `size`, one in each lattice cell at a random place (`seed`), some cells empty.
 */
export function makePattern(spec, W, H, ppu) {
  const data = new Uint8ClampedArray(W * H * 4);
  const size = Math.max(0.01, spec.size), gap = Math.max(0, spec.gap), p = size + gap, half = size / 2;
  const a = (spec.angle || 0) * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a);
  const cx = W / ppu / 2, cy = H / ppu / 2, seed = spec.seed | 0;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const fx = (x + 0.5) / ppu - cx, fy = (y + 0.5) / ppu - cy;
      let d;
      if (spec.pattern === "splatter") {
        const gx = Math.floor(fx / p), gy = Math.floor(fy / p);
        d = Infinity;
        for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
          const ix = gx + i, iy = gy + j;
          if (hash(ix, iy, seed + 7) < 0.25) continue;   // some cells empty
          const ox = (ix + 0.15 + 0.7 * hash(ix, iy, seed)) * p, oy = (iy + 0.15 + 0.7 * hash(ix, iy, seed + 1)) * p;
          const r = half * (0.5 + 0.5 * hash(ix, iy, seed + 2));
          const dx = fx - ox, dy = fy - oy;
          d = Math.min(d, Math.sqrt(dx * dx + dy * dy) - r);
        }
      } else {
        const u = fx * ca + fy * sa, v = -fx * sa + fy * ca;
        const du = Math.abs(wrap(u, p)) - half, dv = Math.abs(wrap(v, p)) - half;
        if (spec.pattern === "grid") d = Math.min(du, dv);
        else if (spec.pattern === "dots") { const tu = wrap(u, p), tv = wrap(v, p); d = Math.sqrt(tu * tu + tv * tv) - half; }
        else d = du;
      }
      const cov = Math.min(1, Math.max(0, 0.5 - d * ppu));
      data[(y * W + x) * 4 + 3] = Math.round(cov * 255);
    }
  }
  return data;
}

/** A canvas holding a pattern src's picture (what the image loaders take in place of a loaded file), or null. */
export function patternCanvas(src) {
  const s = parsePatternSrc(src);
  if (!s || typeof document === "undefined") return null;
  const { W, H, ppu } = patternSize(s.w, s.h);
  const c = document.createElement("canvas");
  c.width = W; c.height = H;
  c.getContext("2d").putImageData(new ImageData(makePattern(s, W, H, ppu), W, H), 0, 0);
  return c;
}
