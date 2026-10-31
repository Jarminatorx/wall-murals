/**
 * Penumbra – Wall Murals: the card preview (the mural as it stands on its wall, not projected).
 *
 * Drawn on a 2D canvas with the same sums the shadows use (mural-geometry.js placeLook, imageUv, gradeTexel,
 * texelTransmission, fillTransmission), so what's shown is what casts: the wall lit from behind, a light
 * checkerboard seen through it. Dark where it stops light, coloured where it tints it, the checkerboard where
 * it's clear. Fit, Repeat, Scale (about the middle; mirrored when negative), Offset, Opacity, Glass, the grading
 * and Fill all show. Its shape is the wall's: its length across, its height up.
 * Low resolution on purpose (cheap enough to redraw on every slider step).
 */

import { imageUv, gradeTexel, lookFrom, placeLook, texelTransmission, fillTransmission } from "./mural-geometry.js";

/** Longest side of the image copy the preview reads. */
const READ_MAX = 192;
const pixelCache = new Map();   // src -> { data, w, h } | { error } | Promise

/** The image's pixels (straight alpha, ≤ READ_MAX px), loaded once per path; null while loading or on error. */
export function pixelsFor(src, onLoad) {
  if (!src) return null;
  const e = pixelCache.get(src);
  if (e && !(e instanceof Promise)) return e.data ? e : null;
  if (!e) {
    const p = new Promise(resolve => {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => {
        try {
          const s = Math.min(1, READ_MAX / Math.max(img.width, img.height));
          const c = document.createElement("canvas");
          c.width = Math.max(1, Math.round(img.width * s)); c.height = Math.max(1, Math.round(img.height * s));
          const g = c.getContext("2d", { willReadFrequently: true });
          g.drawImage(img, 0, 0, c.width, c.height);
          pixelCache.set(src, { data: g.getImageData(0, 0, c.width, c.height).data, w: c.width, h: c.height });
        } catch (err) { pixelCache.set(src, { error: String(err) }); }
        resolve();
      };
      img.onerror = () => { pixelCache.set(src, { error: "failed to load" }); resolve(); };
      img.src = src;
    });
    pixelCache.set(src, p);
  }
  if (onLoad) Promise.resolve(pixelCache.get(src)).then(() => onLoad());
  return null;
}

/**
 * The canvas size for a wall `length` × `height` (any units): `width` across, at most `maxHeight` tall
 * (narrower then), at least 12 px tall.
 */
export function cardSize(length, height, width, maxHeight) {
  const aspect = length > 0 && height > 0 ? height / length : 0.4;
  let w = width, h = Math.round(width * aspect);
  if (h > maxHeight) { h = maxHeight; w = Math.max(12, Math.round(maxHeight / aspect)); }
  return { w: Math.max(12, w), h: Math.max(12, h) };
}

/**
 * Draw the card into `canvas`: { pixels ({ data, w, h }, straight RGBA), look (flags or a look), length,
 * height, width, maxHeight }. No pixels: the checkerboard only (loading, or no image).
 */
export function drawCard(canvas, { pixels, look, length, height, width = 240, maxHeight = 120 }) {
  const { w, h } = cardSize(length, height, width, maxHeight);
  // Fit / Cover against the card's own shape (the wall's, as drawn).
  const L = placeLook(lookFrom(look ?? {}), w / h, pixels ? pixels.w / pixels.h : 0);
  if (canvas.width !== w) canvas.width = w;
  if (canvas.height !== h) canvas.height = h;
  const g = canvas.getContext("2d");
  const out = g.createImageData(w, h), d = out.data;
  const outside = L.repeat ? [1, 1, 1] : fillTransmission(L);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const o = (j * w + i) * 4;
    const check = ((i >> 3) + (j >> 3)) % 2 ? 0.9 : 0.72;
    let T = [1, 1, 1];
    if (pixels) {
      const uv = imageUv(L, (i + 0.5) / w, (j + 0.5) / h);
      if (uv) {
        const x = Math.min(pixels.w - 1, Math.max(0, Math.floor(uv[0] * pixels.w))), y = Math.min(pixels.h - 1, Math.max(0, Math.floor(uv[1] * pixels.h)));
        const p = (y * pixels.w + x) * 4;
        T = texelTransmission(gradeTexel([pixels.data[p] / 255, pixels.data[p + 1] / 255, pixels.data[p + 2] / 255, pixels.data[p + 3] / 255], L), L);
      } else T = outside;
    }
    d[o] = check * T[0] * 255; d[o + 1] = check * T[1] * 255; d[o + 2] = check * T[2] * 255; d[o + 3] = 255;
  }
  g.putImageData(out, 0, 0);
  return { w, h };
}

/** For tests. */
export const _test = { pixelCache };
