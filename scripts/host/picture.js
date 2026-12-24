import { parsePatternSrc, patternSize, makePattern } from "../core/pattern.js";

/** Shrinks in halving steps: a browser's one-step downscale aliases slanted edges, and the eye shadow magnifies the steps. */
export function drawScaled(img, w, h) {
  let src = img, sw = img.width, sh = img.height;
  while (sw / 2 >= w * 1.0001 && sh / 2 >= h * 1.0001) {
    const c = document.createElement("canvas"); c.width = Math.max(1, Math.round(sw / 2)); c.height = Math.max(1, Math.round(sh / 2));
    const g = c.getContext("2d"); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = "high";
    g.drawImage(src, 0, 0, c.width, c.height);
    src = c; sw = c.width; sh = c.height;
  }
  const out = document.createElement("canvas"); out.width = w; out.height = h;
  const g = out.getContext("2d", { willReadFrequently: true }); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = "high";
  g.drawImage(src, 0, 0, w, h);
  return out;
}

/** A canvas with the tile for a pattern src, which the image loaders take in place of a loaded file; else null. */
export function patternCanvas(src) {
  const s = parsePatternSrc(src);
  if (!s) return null;
  const { W, H, ppuX, ppuY } = patternSize(s);
  const c = document.createElement("canvas");
  c.width = W; c.height = H;
  c.getContext("2d").putImageData(new ImageData(makePattern(s, W, H, ppuX, ppuY), W, H), 0, 0);
  return c;
}
