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
 * 0.17.0: the preview window's view (image colours), the image past the wall, snap guides.
 */

import { imageUv, imageRead, gradeTexel, lookFrom, placeLook, animatedLook, texelTransmission, fillTransmission, paneTint, alphaGrade, tileMode, paneMap, drawScaled } from "./mural-geometry.js";
import { isPatternSrc, patternCanvas } from "./pattern.js";

/** Longest side of the image copy the preview reads. */
const READ_MAX = 192;
const pixelCache = new Map();   // src -> { data, w, h } | { error } | Promise

/** The image's pixels (straight alpha, ≤ READ_MAX px), loaded once per path; null while loading or on error. */
/**
 * Images' own sizes (0.26.0: Fit "Wall height from image" sets Wall Top from them): src → { w, h }, recorded by every
 * loader here and in murals.js, so the sheet and the canvas work the height out from the same numbers.
 */
export const naturalSizes = new Map();
/** An image's own size, or null while it loads (`onLoad` runs once it has). */
export function naturalOf(src, onLoad) {
  if (!src) return null;
  const n = naturalSizes.get(src);
  if (n) return n;
  pixelsFor(src, onLoad);
  return naturalSizes.get(src) ?? null;
}

export function pixelsFor(src, onLoad) {
  if (!src) return null;
  const e = pixelCache.get(src);
  if (e && !(e instanceof Promise)) return e.data ? e : null;
  if (!e) {
    // 0.36.0: a pattern's pictures: only the last few kept (each setting draws one).
    if (isPatternSrc(src)) { const ids = [...pixelCache.keys()].filter(isPatternSrc); for (const id of ids.slice(0, Math.max(0, ids.length - 12))) pixelCache.delete(id); }
    const p = new Promise(resolve => {
      // 0.36.0: a pattern (pattern.js) is drawn here, in place of a file loaded; then the same as an image.
      const pat = isPatternSrc(src) ? patternCanvas(src) : null;
      const img = pat ?? new Image();
      if (!pat) img.crossOrigin = "anonymous";
      img.onload = () => {
        naturalSizes.set(src, { w: img.width, h: img.height });
        try {
          const s = Math.min(1, READ_MAX / Math.max(img.width, img.height));
          // 0.24.0: shrunk in well-filtered steps (mural-geometry.js drawScaled).
          const c = drawScaled(img, Math.max(1, Math.round(img.width * s)), Math.max(1, Math.round(img.height * s)));
          const g = c.getContext("2d", { willReadFrequently: true });
          pixelCache.set(src, { data: g.getImageData(0, 0, c.width, c.height).data, w: c.width, h: c.height });
        } catch (err) { pixelCache.set(src, { error: String(err) }); }
        resolve();
      };
      img.onerror = () => { pixelCache.set(src, { error: "failed to load" }); resolve(); };
      if (pat) queueMicrotask(() => img.onload()); else img.src = src;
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
 * The preview window's extras (0.17.0), all off by default:
 * - `mode: "image"`: the picture in its own colours (graded, × Tint, at its density: the alpha grade) over the checkerboard, Fill as its
 *   colour at its Opacity, instead of the wall lit from behind;
 * - `outside`: the image shown faintly in the frame round the wall, where it runs past the wall (not while it tiles);
 * - `guides`: dashed lines across the frame, `{ axis: "x" | "y", at }` (`at`: a share of the wall's length, or of its
 *   height from the top), with `snapText` in a chip beside them;
 * - `px` (0.23.0): display pixels per canvas pixel (the kit's ctx.px), so the checkerboard and the lines keep their
 *   size on screen at any resolution (a draft looks like the full card). 1 (the sheet's card): as before.
 * Returns the canvas size, the wall's rect inside it (`inner`) and the placed look (`look`: Fit and the wall's shape
 * applied, before Spin and Drift) and the doorway's shares (`b0`, `b1`).
 */
export function drawCard(canvas, { pixels, look, length, height, band = null, width = 240, maxHeight = 120, frame = 0, box = null, t = null, sway = 0, gridUnits = 5, sight = null, mode = "lit", outside = false, guides = null, snapText = "", px = 1 }) {
  const F = Math.max(0, Math.round(frame));
  // Canvas pixels per display pixel: sizes below are in display pixels.
  const q = Number(px) > 0 ? 1 / Number(px) : 1, cell = Math.max(2, 8 * q);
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
  const placed = placeLook(lookFrom(look ?? {}), w / (h * bh), pixels ? pixels.w / pixels.h : 0, { w: length, h: height * bh });
  let L = placed;
  // Moving (0.11.0; 0.22.0 the panel kit's fx.js): Pulse, Spin, Drift, Swirl and Ripple at time `t` (s), as the
  // shadows have them (null: still, Swirl and Ripple as they bend at rest); `sway` leans the top (a share of the wall).
  if (length > 0) L = animatedLook(L, t, { lenPx: w, heightPx: h * bh, grid: (w / length) * gridUnits }, { still: t === null });
  const W = B.w + 2 * F, H = B.h + 2 * F;
  if (canvas.width !== W) canvas.width = W;
  if (canvas.height !== H) canvas.height = H;
  const g = canvas.getContext("2d");
  g.fillStyle = "#000"; g.fillRect(0, 0, W, H);
  const image = mode === "image";
  const texel = (u, v) => {
    const uv = pixels ? imageUv(L, u, v, sway) : null;
    return uv ? texelAt(uv) : null;
  };
  // The graded texel at image uv (0–1).
  const texelAt = uv => {
    const x = Math.min(pixels.w - 1, Math.max(0, Math.floor(uv[0] * pixels.w))), y = Math.min(pixels.h - 1, Math.max(0, Math.floor(uv[1] * pixels.h)));
    const p = (y * pixels.w + x) * 4;
    // 0.24.0: with the pane map (texelModel: no coloured rim between a solid and a hole).
    pixels.pane ??= paneMap(pixels.data, pixels.w, pixels.h);
    return gradeTexel([pixels.data[p] / 255, pixels.data[p + 1] / 255, pixels.data[p + 2] / 255, pixels.data[p + 3] / 255, pixels.pane[y * pixels.w + x]], L);
  };
  const tiles = tileMode(L) !== "off";
  const outsideT = tiles ? [1, 1, 1] : fillTransmission(L), solid = fillTransmission({ ...L, repeat: false }), pane = paneTint(L);
  // 0.19.0: what's there of a texel is its density (the alpha grade), shown in its colour × Tint (the picture as it is).
  const dens = tx => alphaGrade(tx[3], L);
  const tinted = tx => tx.slice(0, 3).map((c, i) => c * pane[i]);
  const fillRGB = [L.fillR ?? 0, L.fillG ?? 0, L.fillB ?? 0], fo = L.fillOpacity ?? 0;
  const over = (check, rgb, a) => rgb.map(c => check * (1 - a) + c * a);
  // Outside (0.17.0): the whole canvas is drawn, the frame faintly where the image runs past the wall.
  const faint = outside && !tiles && !!pixels;
  const ox = faint ? 0 : X, oy = faint ? 0 : Y, ow = faint ? W : w, oh = faint ? H : h;
  const out = g.createImageData(ow, oh), d = out.data;
  for (let jj = 0; jj < oh; jj++) for (let ii = 0; ii < ow; ii++) {
    const o = (jj * ow + ii) * 4, i = ii + ox - X, j = jj + oy - Y;
    let rgb;
    const vw = (j + 0.5) / h;
    let uw = (i + 0.5) / w, vb = (vw - b0) / bh;
    if (i < 0 || j < 0 || i >= w || j >= h) {
      // The frame: black, or the image faintly (its own colours, by its density).
      const tx = texel(uw, vb);
      const a = tx ? dens(tx).d * 0.32 : 0;
      rgb = tx ? tinted(tx).map(c => c * a) : [0, 0, 0];
    } else {
      const check = (Math.floor(i / cell) + Math.floor(j / cell)) % 2 ? 0.9 : 0.72;
      const inBand = !(band && (vw < b0 || vw > b1));
      if (image) {
        // The picture as it is: graded (Tint too), its density over the checkerboard; Fill as its colour at its Opacity.
        if (!inBand) rgb = over(check, fillRGB, fo);
        else {
          const tx = texel(uw, vb);
          rgb = tx ? over(check, tinted(tx), dens(tx).d) : tiles ? [check, check, check] : over(check, fillRGB, fo);
        }
      } else {
        let T = [1, 1, 1];
        // Swirl and Ripple (fx.js's warp) bend where it reads the image, Ripple shimmers; Tint is in the texel (0.19.0).
        let k = 1;
        if (!inBand) T = solid;
        else if (pixels) {
          const read = imageRead(L, uw, vb, sway, L.fx ?? null);
          k = read.k;
          const at = uv => { const tx = uv ? texelAt(uv) : null; return tx ? texelTransmission(tx, L) : outsideT; };
          // 0.23.0 (kit 1.9.0): Swirl speed's second reading, mixed in.
          T = at(read.uv);
          if (read.mix > 0) { const T2 = at(read.uv2); T = T.map((c, i) => c + (T2[i] - c) * read.mix); }
        }
        if (k !== 1) T = T.map(c => c * k);
        rgb = T.map(c => check * c);
      }
    }
    d[o] = rgb[0] * 255; d[o + 1] = rgb[1] * 255; d[o + 2] = rgb[2] * 255; d[o + 3] = 255;
  }
  g.putImageData(out, ox, oy);
  // The wall's outline, dotted (and the doorway's, on a door).
  if (F > 0) {
    g.save();
    g.strokeStyle = "rgba(255,255,255,0.9)"; g.lineWidth = q; g.setLineDash([4 * q, 3 * q]);
    const o = 2.5 * q;
    g.strokeRect(X - o, Y - o, w + 2 * o, h + 2 * o);
    if (band) { g.strokeStyle = "rgba(255,216,74,0.9)"; g.strokeRect(X + 0.5 * q, Y + Math.round(b0 * h) + 0.5 * q, w - q, Math.round(bh * h) - q); }
    g.restore();
  }
  // Sight from the image (0.12.0): the eye line across the wall, coloured by what sight does there.
  let eyeY = null;
  if (sight?.runs?.length && sight.v >= 0 && sight.v <= 1) {
    const y = Y + Math.round(sight.v * (h - 1)) + 0.5;
    eyeY = y;
    g.save();
    g.lineWidth = 2 * q;
    for (const r of sight.runs) {
      g.strokeStyle = SIGHT_COLOURS[r.kind] ?? "#fff";
      g.beginPath(); g.moveTo(X + r.from * w, y); g.lineTo(X + r.to * w, y); g.stroke();
    }
    g.restore();
  } else if (sight && Number.isFinite(sight.v)) {   // (an eyeOnly line too)
    // 0.21.0 (the user: below a 4 ft top the line vanished): eyes over the top (or under the bottom) see past the
    // wall: the line still shows where the eyes are, dashed, in the frame (at its edge when beyond it).
    const y = Math.min(H - 1.5, Math.max(1.5, Math.round(Y + sight.v * (h - 1)) + 0.5));
    eyeY = y;
    g.save();
    // 0.25.0: the eye's height alone (a door, Sight as the wall): white, not sight's green.
    g.lineWidth = 2 * q; g.setLineDash([6 * q, 4 * q]); g.strokeStyle = sight.eyeOnly ? "rgba(255,255,255,0.9)" : SIGHT_COLOURS.open;
    g.beginPath(); g.moveTo(X, y); g.lineTo(X + w, y); g.stroke();
    g.restore();
  }
  // Snap guides (0.17.0): dashed lines across the whole card where a drag snapped, and what it snapped to.
  if (guides?.length) {
    g.save();
    g.lineWidth = q; g.setLineDash([5 * q, 3 * q]);
    for (const gd of guides) {
      g.strokeStyle = gd.axis === "x" ? GUIDE_COLOURS.x : GUIDE_COLOURS.y;
      g.beginPath();
      if (gd.axis === "x") { const x = Math.round(X + gd.at * w) + 0.5; g.moveTo(x, 0); g.lineTo(x, H); }
      else { const y = Math.round(Y + gd.at * h) + 0.5; g.moveTo(0, y); g.lineTo(W, y); }
      g.stroke();
    }
    if (snapText) {
      g.setLineDash([]);
      g.font = "11px Signika, sans-serif";
      const tw = Math.ceil(g.measureText(snapText).width) + 10;
      g.fillStyle = "rgba(0,0,0,0.78)"; g.fillRect(4, 4, tw, 16);
      g.fillStyle = "#fff"; g.fillText(snapText, 9, 16);
    }
    g.restore();
  }
  return { w: W, h: H, inner: { x: X, y: Y, w, h }, look: placed, b0, b1, eyeY };
}

/** Snap guides (0.17.0): along the wall (x) and up it (y). */
export const GUIDE_COLOURS = Object.freeze({ x: "#34d3ff", y: "#ff7ad9" });

/** The card's eye line (0.12.0): sight passes, Limited, blocked. */
export const SIGHT_COLOURS = Object.freeze({ open: "#3ddc84", limited: "#f5b400", block: "#ff4d4d" });

/** For tests. */
export const _test = { pixelCache };
