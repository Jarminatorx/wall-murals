/**
 * Copies of the image with every texel's alpha widened to the most over 2^k texels, k = 0 … LEVELS − 1. A step that
 * covers s texels reads level ceil(log2 s), so it meets every solid feature it passes.
 */
export const LEVELS = 5;

/** The widened copies of straight RGBA `data`. A copy's colour is its window's mean, weighted by alpha. */
export function dilate(data, w, h, levels = LEVELS) {
  const out = [{ data: Uint8ClampedArray.from(data), w, h }];
  for (let k = 1; k < levels; k++) {
    const s = 2 ** k, lo = Math.floor(s / 2), hi = s - lo - 1;
    const pass = (src, horizontal) => {
      const dst = new Float32Array(w * h * 5);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        let a = 0, wsum = 0, r = 0, g = 0, b = 0;
        for (let d = -lo; d <= hi; d++) {
          const xx = horizontal ? Math.min(w - 1, Math.max(0, x + d)) : x, yy = horizontal ? y : Math.min(h - 1, Math.max(0, y + d));
          const o = (yy * w + xx) * 5;
          a = Math.max(a, src[o + 3]); wsum += src[o + 4]; r += src[o]; g += src[o + 1]; b += src[o + 2];
        }
        const o = (y * w + x) * 5;
        dst[o] = r; dst[o + 1] = g; dst[o + 2] = b; dst[o + 3] = a; dst[o + 4] = wsum;
      }
      return dst;
    };
    const start = new Float32Array(w * h * 5);
    for (let i = 0; i < w * h; i++) {
      const al = data[i * 4 + 3] / 255;
      start[i * 5] = data[i * 4] * al; start[i * 5 + 1] = data[i * 4 + 1] * al; start[i * 5 + 2] = data[i * 4 + 2] * al; start[i * 5 + 3] = al; start[i * 5 + 4] = al;
    }
    const both = pass(pass(start, true), false);
    const lvl = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h; i++) {
      const ws = both[i * 5 + 4];
      for (let c = 0; c < 3; c++) lvl[i * 4 + c] = ws > 1e-6 ? both[i * 5 + c] / ws : 0;
      lvl[i * 4 + 3] = Math.round(both[i * 5 + 3] * 255);
    }
    out.push({ data: lvl, w, h });
  }
  return out;
}
