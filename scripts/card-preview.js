/**
 * Penumbra – Wall Murals: the card preview (the mural as it stands on its wall, not projected).
 *
 * Drawn on a 2D canvas with the same sums the shadows use (mural-geometry.js placeLook, imageUv, gradeTexel,
 * texelTransmission, fillTransmission), so what's shown is what casts: the wall lit from behind, a light
 * checkerboard seen through it. Dark where it stops light, coloured where it tints it, the checkerboard where
 * it's clear. Fit, Repeat, Scale (about the middle; mirrored when negative), Offset, Opacity, Glass, the grading
 * and Fill all show. Its shape is the wall's: its length across, its height up, inside a dotted outline (0.10.0); on a
 * door, its doorway outlined too, the wall round it as Fill.
 * Spin, Drift and Sway move it when the sheet asks (0.11.0: `t`, `sway`). With Sight from the image (0.12.0, `sight`),
 * the eye line across it, coloured by what sight does there.
 * Low resolution on purpose (cheap enough to redraw on every slider step).
 */

import { imageUv, gradeTexel, lookFrom, placeLook, animatedLook, texelTransmission, fillTransmission, paneTint, rippleAt } from "./mural-geometry.js";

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

/** Where an image stands: "loading", "ok", "error" or "none" (no path). */
export function imageState(src) {
  if (!src) return "none";
  const e = pixelCache.get(src);
  if (!e || e instanceof Promise) return "loading";
  return e.data ? "ok" : "error";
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
export function drawCard(canvas, { pixels, look, length, height, band = null, width = 240, maxHeight = 120, frame = 0, box = null, t = null, sway = 0, gridUnits = 5, sight = null }) {
  const F = Math.max(0, Math.round(frame));
  // The card's own size (0.10.2): a fixed box (`box`: a wall `length` × `height`, the sheet's 20 ft) so it doesn't
  // jump as the wall's top changes; the wall drawn inside it to scale, standing on its bottom edge.
  const B = box ? cardSize(box.length, box.height, width - 2 * F, maxHeight - 2 * F) : cardSize(length, height, width - 2 * F, maxHeight - 2 * F);
  let w = B.w, h = B.h;
  if (box && length > 0 && height > 0) {
    const k = Math.min(B.w / length, B.h / height);
    w = Math.max(4, Math.min(B.w, Math.round(length * k))); h = Math.max(4, Math.min(B.h, Math.round(height * k)));
  }
  const X = F + Math.round((B.w - w) / 2), Y = F + (B.h - h);
  // A door's doorway (0.9.0; shares of the wall from its top): the image on it, the wall round it as Fill.
  const b0 = band ? Math.max(0, Math.min(1, band.from)) : 0, b1 = band ? Math.max(b0, Math.min(1, band.to)) : 1;
  const bh = Math.max(1e-6, b1 - b0);
  // Fit / Cover (and Rotation's shape) against what the image is on: the wall, or its doorway.
  let L = placeLook(lookFrom(look ?? {}), w / (h * bh), pixels ? pixels.w / pixels.h : 0);
  // Moving (0.11.0): Spin and Drift at time `t` (s), as the shadows have them; `sway` leans the top (a share of the wall).
  if (t !== null && length > 0) L = animatedLook(L, t, { lenPx: w, heightPx: h * bh, grid: (w / length) * gridUnits });
  const W = B.w + 2 * F, H = B.h + 2 * F;
  if (canvas.width !== W) canvas.width = W;
  if (canvas.height !== H) canvas.height = H;
  const g = canvas.getContext("2d");
  g.fillStyle = "#000"; g.fillRect(0, 0, W, H);
  const out = g.createImageData(w, h), d = out.data;
  const outside = L.repeat ? [1, 1, 1] : fillTransmission(L), solid = fillTransmission({ ...L, repeat: false }), pane = paneTint(L);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const o = (j * w + i) * 4;
    const check = ((i >> 3) + (j >> 3)) % 2 ? 0.9 : 0.72;
    let T = [1, 1, 1];
    const vw = (j + 0.5) / h;
    // Glass (0.13.0): Ripple bends where it reads the image; the pane's tint (and Ripple's shimmer) over all of it.
    let uw = (i + 0.5) / w, vb = (vw - b0) / bh;
    const rip = rippleAt(L, uw, vb);
    if (rip) { uw += rip.du; vb += rip.dv; }
    if (band && (vw < b0 || vw > b1)) T = solid;
    else if (pixels) {
      const uv = imageUv(L, uw, vb, sway);
      if (uv) {
        const x = Math.min(pixels.w - 1, Math.max(0, Math.floor(uv[0] * pixels.w))), y = Math.min(pixels.h - 1, Math.max(0, Math.floor(uv[1] * pixels.h)));
        const p = (y * pixels.w + x) * 4;
        T = texelTransmission(gradeTexel([pixels.data[p] / 255, pixels.data[p + 1] / 255, pixels.data[p + 2] / 255, pixels.data[p + 3] / 255], L), L);
      } else T = outside;
    }
    if (!(band && (vw < b0 || vw > b1))) T = T.map((c, k) => c * pane[k] * (rip ? rip.k : 1));
    d[o] = check * T[0] * 255; d[o + 1] = check * T[1] * 255; d[o + 2] = check * T[2] * 255; d[o + 3] = 255;
  }
  g.putImageData(out, X, Y);
  // The wall's outline, dotted (and the doorway's, on a door).
  if (F > 0) {
    g.save();
    g.strokeStyle = "rgba(255,255,255,0.9)"; g.lineWidth = 1; g.setLineDash([4, 3]);
    g.strokeRect(X - 2.5, Y - 2.5, w + 5, h + 5);
    if (band) { g.strokeStyle = "rgba(255,216,74,0.9)"; g.strokeRect(X + 0.5, Y + Math.round(b0 * h) + 0.5, w - 1, Math.round(bh * h) - 1); }
    g.restore();
  }
  // Sight from the image (0.12.0): the eye line across the wall, coloured by what sight does there.
  if (sight?.runs?.length && sight.v >= 0 && sight.v <= 1) {
    const y = Y + Math.round(sight.v * (h - 1)) + 0.5;
    g.save();
    g.lineWidth = 2;
    for (const r of sight.runs) {
      g.strokeStyle = SIGHT_COLOURS[r.kind] ?? "#fff";
      g.beginPath(); g.moveTo(X + r.from * w, y); g.lineTo(X + r.to * w, y); g.stroke();
    }
    g.restore();
  }
  return { w: W, h: H, inner: { x: X, y: Y, w, h } };
}

/** The card's eye line (0.12.0): sight passes, Limited, blocked. */
export const SIGHT_COLOURS = Object.freeze({ open: "#3ddc84", limited: "#f5b400", block: "#ff4d4d" });

/** For tests. */
export const _test = { pixelCache };
