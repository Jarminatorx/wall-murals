/**
 * The card uses the shadows' own maths (core/), so it shows what casts. It reads a small copy of the image
 * to stay cheap enough to redraw on every slider step.
 */

import { paneMap } from "./core/image-copies/panes.js";
import { lookFrom, paneTint } from "./core/look/look.js";
import { animatedLook } from "./core/look/motion.js";
import { imageUv, imageRead, placeLook, tileMode } from "./core/look/placement.js";
import { gradeTexel, texelTransmission, fillTransmission, alphaGrade } from "./core/look/texel.js";
import { isPatternSrc } from "./core/pattern.js";
import { errorOnce } from "./core/report.js";
import { drawScaled, patternCanvas } from "./host/picture.js";

/** Px, the longest side. */
const READ_MAX = 192;
const pixelCache = new Map();   // src -> { data, w, h } | { error } | Promise

/** src → full-size { w, h }. Every loader here and in murals.js fills it, so sheet and canvas agree on the wall's height. */
export const naturalSizes = new Map();
/** Null while the image loads; `onLoad` runs once it has. */
export function naturalOf(src, onLoad) {
  if (!src) return null;
  const n = naturalSizes.get(src);
  if (n) return n;
  pixelsFor(src, onLoad);
  return naturalSizes.get(src) ?? null;
}

/** Straight alpha, at most READ_MAX px a side; null while loading or on error. `onLoad` runs once loading ends. */
export function pixelsFor(src, onLoad) {
  if (!src) return null;
  const e = pixelCache.get(src);
  if (e && !(e instanceof Promise)) return e.data ? e : null;
  if (!e) {
    // Every pattern setting makes its own picture, so only the last few stay.
    if (isPatternSrc(src)) { const ids = [...pixelCache.keys()].filter(isPatternSrc); for (const id of ids.slice(0, Math.max(0, ids.length - 12))) pixelCache.delete(id); }
    const p = new Promise(resolve => {
      const pat = isPatternSrc(src) ? patternCanvas(src) : null;
      const img = pat ?? new Image();
      if (!pat) img.crossOrigin = "anonymous";
      img.onload = () => {
        naturalSizes.set(src, { w: img.width, h: img.height });
        try {
          const s = Math.min(1, READ_MAX / Math.max(img.width, img.height));
          const c = drawScaled(img, Math.max(1, Math.round(img.width * s)), Math.max(1, Math.round(img.height * s)));
          const g = c.getContext("2d", { willReadFrequently: true });
          pixelCache.set(src, { data: g.getImageData(0, 0, c.width, c.height).data, w: c.width, h: c.height });
        } catch (err) { pixelCache.set(src, { error: String(err) }); errorOnce(`pixels.${src}`, `the image ${src} cannot be read, so its card and its sight are missing`, err); }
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

export function imageState(src) {
  if (!src) return "none";
  const e = pixelCache.get(src);
  if (!e || e instanceof Promise) return "loading";
  return e.data ? "ok" : "error";
}

/** Canvas px for a wall of `length` × `height` in any one unit. */
export function cardSize(length, height, width, maxHeight) {
  const aspect = length > 0 && height > 0 ? height / length : 0.4;
  let w = width, h = Math.round(width * aspect);
  if (h > maxHeight) { h = maxHeight; w = Math.max(12, Math.round(maxHeight / aspect)); }
  return { w: Math.max(12, w), h: Math.max(12, h) };
}

/**
 * `t` is in seconds (null: still); `sway` and `guides[].at` are shares of the wall, `at` from its start or its top; `px`
 * is display px per canvas px. Returns the wall's rect (`inner`), the look before motion (`look`) and the doorway's
 * shares from the wall's top (`b0`, `b1`).
 */
export function drawCard(canvas, { pixels, look, length, height, band = null, width = 240, maxHeight = 120, frame = 0, box = null, t = null, sway = 0, gridUnits = 5, sight = null, mode = "lit", outside = false, guides = null, snapText = "", px = 1 }) {
  const F = Math.max(0, Math.round(frame));
  // Canvas px per display px.
  const q = Number(px) > 0 ? 1 / Number(px) : 1, cell = Math.max(2, 8 * q);
  // `box` fixes the card's size, so it holds still as the wall's top changes. The wall stands on its bottom edge.
  const B = box ? cardSize(box.length, box.height, width - 2 * F, maxHeight - 2 * F) : cardSize(length, height, width - 2 * F, maxHeight - 2 * F);
  let w = B.w, h = B.h;
  if (box && length > 0 && height > 0) {
    const k = Math.min(B.w / length, B.h / height);
    w = Math.max(4, Math.min(B.w, Math.round(length * k))); h = Math.max(4, Math.min(B.h, Math.round(height * k)));
  }
  const X = F + Math.round((B.w - w) / 2), Y = F + (B.h - h);
  // The doorway carries the image, and the wall round it takes Fill.
  const b0 = band ? Math.max(0, Math.min(1, band.from)) : 0, b1 = band ? Math.max(b0, Math.min(1, band.to)) : 1;
  const bh = Math.max(1e-6, b1 - b0);
  const placed = placeLook(lookFrom(look ?? {}), w / (h * bh), pixels ? pixels.w / pixels.h : 0, { w: length, h: height * bh });
  let L = placed;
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
  const texelAt = uv => {
    const x = Math.min(pixels.w - 1, Math.max(0, Math.floor(uv[0] * pixels.w))), y = Math.min(pixels.h - 1, Math.max(0, Math.floor(uv[1] * pixels.h)));
    const p = (y * pixels.w + x) * 4;
    // The pane map keeps a coloured rim from showing between a solid and a hole.
    pixels.pane ??= paneMap(pixels.data, pixels.w, pixels.h);
    return gradeTexel([pixels.data[p] / 255, pixels.data[p + 1] / 255, pixels.data[p + 2] / 255, pixels.data[p + 3] / 255, pixels.pane[y * pixels.w + x]], L);
  };
  const tiles = tileMode(L) !== "off";
  const outsideT = tiles ? [1, 1, 1] : fillTransmission(L), solid = fillTransmission({ ...L, repeat: false }), pane = paneTint(L);
  const dens = tx => alphaGrade(tx[3], L);
  const tinted = tx => tx.slice(0, 3).map((c, i) => c * pane[i]);
  const fillRGB = [L.fillR ?? 0, L.fillG ?? 0, L.fillB ?? 0], fo = L.fillOpacity ?? 0;
  const over = (check, rgb, a) => rgb.map(c => check * (1 - a) + c * a);
  const faint = outside && !tiles && !!pixels;
  const ox = faint ? 0 : X, oy = faint ? 0 : Y, ow = faint ? W : w, oh = faint ? H : h;
  const out = g.createImageData(ow, oh), d = out.data;
  for (let jj = 0; jj < oh; jj++) for (let ii = 0; ii < ow; ii++) {
    const o = (jj * ow + ii) * 4, i = ii + ox - X, j = jj + oy - Y;
    let rgb;
    const vw = (j + 0.5) / h;
    let uw = (i + 0.5) / w, vb = (vw - b0) / bh;
    if (i < 0 || j < 0 || i >= w || j >= h) {
      const tx = texel(uw, vb);
      const a = tx ? dens(tx).d * 0.32 : 0;
      rgb = tx ? tinted(tx).map(c => c * a) : [0, 0, 0];
    } else {
      const check = (Math.floor(i / cell) + Math.floor(j / cell)) % 2 ? 0.9 : 0.72;
      const inBand = !(band && (vw < b0 || vw > b1));
      if (image) {
        if (!inBand) rgb = over(check, fillRGB, fo);
        else {
          const tx = texel(uw, vb);
          rgb = tx ? over(check, tinted(tx), dens(tx).d) : tiles ? [check, check, check] : over(check, fillRGB, fo);
        }
      } else {
        let T = [1, 1, 1];
        // Ripple's shimmer.
        let k = 1;
        if (!inBand) T = solid;
        else if (pixels) {
          const read = imageRead(L, uw, vb, sway, L.fx ?? null);
          k = read.k;
          const at = uv => { const tx = uv ? texelAt(uv) : null; return tx ? texelTransmission(tx, L) : outsideT; };
          // Swirl Speed blends two readings of the image.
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
  if (F > 0) {
    g.save();
    g.strokeStyle = "rgba(255,255,255,0.9)"; g.lineWidth = q; g.setLineDash([4 * q, 3 * q]);
    const o = 2.5 * q;
    g.strokeRect(X - o, Y - o, w + 2 * o, h + 2 * o);
    if (band) { g.strokeStyle = "rgba(255,216,74,0.9)"; g.strokeRect(X + 0.5 * q, Y + Math.round(b0 * h) + 0.5 * q, w - q, Math.round(bh * h) - q); }
    g.restore();
  }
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
  } else if (sight && Number.isFinite(sight.v)) {
    // Eyes above or below the wall see past it. A dashed line marks their height, held inside the frame.
    const y = Math.min(H - 1.5, Math.max(1.5, Math.round(Y + sight.v * (h - 1)) + 0.5));
    eyeY = y;
    g.save();
    // White marks the eye's height alone; the other colours say what sight does there.
    g.lineWidth = 2 * q; g.setLineDash([6 * q, 4 * q]); g.strokeStyle = sight.eyeOnly ? "rgba(255,255,255,0.9)" : SIGHT_COLOURS.open;
    g.beginPath(); g.moveTo(X, y); g.lineTo(X + w, y); g.stroke();
    g.restore();
  }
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

/** x runs along the wall, y up it. */
export const GUIDE_COLOURS = Object.freeze({ x: "#34d3ff", y: "#ff7ad9" });

export const SIGHT_COLOURS = Object.freeze({ open: "#3ddc84", limited: "#f5b400", block: "#ff4d4d" });

export const _test = { pixelCache };
