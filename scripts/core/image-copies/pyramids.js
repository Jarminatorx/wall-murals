export const BLUR_LEVELS = 6;

/** Blurred copies as straight RGBA: level k averages 2^k × 2^k texels (premultiplied) at 1 / 2^k the size. */
export function blurPyramid(data, w, h, levels = BLUR_LEVELS) {
  let pm = new Float32Array(w * h * 4);
  for (let i = 0; i < w * h; i++) { const a = data[i * 4 + 3] / 255; pm[i * 4] = data[i * 4] / 255 * a; pm[i * 4 + 1] = data[i * 4 + 1] / 255 * a; pm[i * 4 + 2] = data[i * 4 + 2] / 255 * a; pm[i * 4 + 3] = a; }
  const straight = (src, sw, sh) => {
    const out = new Uint8ClampedArray(sw * sh * 4);
    for (let i = 0; i < sw * sh; i++) {
      const a = src[i * 4 + 3];
      for (let c = 0; c < 3; c++) out[i * 4 + c] = a > 1e-4 ? Math.round(src[i * 4 + c] / a * 255) : 0;
      out[i * 4 + 3] = Math.round(a * 255);
    }
    return out;
  };
  const out = [{ data: Uint8ClampedArray.from(data), w, h }];
  let cw = w, ch = h;
  for (let k = 1; k < levels; k++) {
    const nw = Math.max(1, Math.ceil(cw / 2)), nh = Math.max(1, Math.ceil(ch / 2));
    const next = new Float32Array(nw * nh * 4);
    for (let y = 0; y < nh; y++) for (let x = 0; x < nw; x++) {
      const acc = [0, 0, 0, 0];
      for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
        const o = (Math.min(ch - 1, 2 * y + dy) * cw + Math.min(cw - 1, 2 * x + dx)) * 4;
        for (let c = 0; c < 4; c++) acc[c] += pm[o + c] / 4;
      }
      next.set(acc, (y * nw + x) * 4);
    }
    pm = next; cw = nw; ch = nh;
    out.push({ data: straight(pm, cw, ch), w: cw, h: ch });
  }
  return out;
}

/**
 * Like blurPyramid, but each texel keeps the clearest of the four it covers (with `invert`, the most opaque). The eye
 * shadow reads these across the eye's span on the wall to find what the clearest part of the eye sees.
 */
export function openPyramid(data, w, h, invert = false, levels = BLUR_LEVELS) {
  const out = [{ data: Uint8ClampedArray.from(data), w, h }];
  let cur = out[0].data, cw = w, ch = h;
  const clearer = invert ? (a, b) => a > b : (a, b) => a < b;
  for (let k = 1; k < levels; k++) {
    const nw = Math.max(1, Math.ceil(cw / 2)), nh = Math.max(1, Math.ceil(ch / 2));
    const next = new Uint8ClampedArray(nw * nh * 4);
    for (let y = 0; y < nh; y++) for (let x = 0; x < nw; x++) {
      let best = -1;
      for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
        const o = (Math.min(ch - 1, 2 * y + dy) * cw + Math.min(cw - 1, 2 * x + dx)) * 4;
        if (best < 0 || clearer(cur[o + 3], cur[best + 3])) best = o;
      }
      next.set(cur.subarray(best, best + 4), (y * nw + x) * 4);
    }
    out.push({ data: next, w: nw, h: nh });
    cur = next; cw = nw; ch = nh;
  }
  return out;
}

/** The atlas for a pyramid: level 0 on the left, the rest stacked on its right. Each rect is [x, y, w, h]. */
export function pyramidLayout(levels) {
  const rects = [[0, 0, levels[0].w, levels[0].h]];
  let y = 0;
  for (let k = 1; k < levels.length; k++) { rects.push([levels[0].w, y, levels[k].w, levels[k].h]); y += levels[k].h; }
  const W = levels[0].w + (levels[1]?.w ?? 0), H = Math.max(levels[0].h, y);
  return { W, H, rects };
}
