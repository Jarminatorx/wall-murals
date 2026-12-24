import { parsePatternSrc, patternSize, makePattern } from "../core/pattern.js";
import { CLEAR_SRC } from "../core/picture.js";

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

/** A canvas with the tile for a pattern src; else null. */
function patternCanvas(src) {
  const s = parsePatternSrc(src);
  if (!s) return null;
  const { W, H, ppuX, ppuY } = patternSize(s);
  const c = document.createElement("canvas");
  c.width = W; c.height = H;
  c.getContext("2d").putImageData(new ImageData(makePattern(s, W, H, ppuX, ppuY), W, H), 0, 0);
  return c;
}

const CLEAR_SIDE = 8;

function clearCanvas() {
  const c = document.createElement("canvas");
  c.width = c.height = CLEAR_SIDE;
  return c;
}

/** The loaded image at `src`, or a canvas with a pattern's tile or the clear picture of a Base alone. */
export async function openPicture(src) {
  if (src === CLEAR_SRC) return clearCanvas();
  const tile = patternCanvas(src);
  if (tile) return tile;
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("failed to load"));
    img.src = src;
  });
}

/** The picture's { data, w, h }, in straight alpha, its longest side at most `max` px. */
export function pixelsWithin(img, max) {
  const s = Math.min(1, max / Math.max(img.width, img.height));
  const w = Math.max(1, Math.round(img.width * s)), h = Math.max(1, Math.round(img.height * s));
  return { data: drawScaled(img, w, h).getContext("2d", { willReadFrequently: true }).getImageData(0, 0, w, h).data, w, h };
}

/** A canvas with each of `parts`, { data, w, h, x, y }, put in its place. */
export function canvasOf(width, height, parts) {
  const c = document.createElement("canvas");
  c.width = width; c.height = height;
  const g = c.getContext("2d");
  for (const { data, w, h, x, y } of parts) g.putImageData(new ImageData(data, w, h), x, y);
  return c;
}
