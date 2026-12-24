import { blurPyramid, dilate, paneRow, pyramidLayout } from "../../../support/core.js";
import { textureOf } from "../../../../scripts/host/gpu.js";

const clamp = (value, low, high) => Math.min(high, Math.max(low, value));

/** Straight RGBA, with `rgbaAt(x, y)` at each texel. */
export function pictureOf(w, h, rgbaAt) {
  const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data.set(rgbaAt(x, y), (y * w + x) * 4);
  return { data, w, h };
}

const CLEAR = [0, 0, 0, 0], BLACK = [0, 0, 0, 255];

/** Black where `isSolid(x, y)`, and clear elsewhere. */
export const stencil = (w, h, isSolid) => pictureOf(w, h, (x, y) => (isSolid(x, y) ? BLACK : CLEAR));

export function bufferTexture({ data, w, h }, scaleMode = PIXI.SCALE_MODES.LINEAR) {
  return PIXI.Texture.fromBuffer(data, w, h, { scaleMode, mipmap: PIXI.MIPMAP_MODES.OFF, alphaMode: PIXI.ALPHA_MODES.NPM });
}

/** A canvas with each picture put at its place in `places`, [x, y, …]. Its texture is premultiplied on upload. */
function canvasOf(width, height, pictures, places) {
  const canvas = Object.assign(document.createElement("canvas"), { width, height }), context = canvas.getContext("2d");
  pictures.forEach(({ data, w, h }, i) => context.putImageData(new ImageData(new Uint8ClampedArray(data), w, h), places[i][0], places[i][1]));
  return canvas;
}

function stackTexture(rows) {
  const [{ w, h }] = rows;
  return textureOf(canvasOf(w, h * rows.length, rows, rows.map((_, i) => [0, i * h])));
}

function blurOf(pyramid) {
  const layout = pyramidLayout(pyramid);
  return { texture: textureOf(canvasOf(layout.W, layout.H, pyramid, layout.rects)), ...layout };
}

/** The picture's own texels with its blurred copies, as the module prepares them. */
export function blurredTexture(picture) {
  const texture = bufferTexture(picture, PIXI.SCALE_MODES.NEAREST);
  texture.penumbraBlur = blurOf(blurPyramid(picture.data, picture.w, picture.h));
  return texture;
}

/** `copies` stacked with the pane map of `picture` below them, as the module prepares them. */
export function paneTexture(picture, copies, blur) {
  const { data, w, h } = picture, panes = { data: paneRow(data, w, h), w, h };
  const texture = stackTexture([...copies, panes]);
  return { panes, texture: Object.assign(texture, { penumbraLevels: copies.length, penumbraRows: copies.length + 1, penumbraBlur: blur }) };
}

/**
 * Reads a picture as the GPU does: bilinear, held at its edges. A premultiplied texture is filtered premultiplied and
 * then divided by its alpha.
 */
function samplerOf({ data, w, h }, premultiplied) {
  const texel = (x, y) => {
    const at = (clamp(y, 0, h - 1) * w + clamp(x, 0, w - 1)) * 4;
    return [0, 1, 2, 3].map(c => data[at + c] / 255);
  };
  return (u, v) => {
    const x = u * w - 0.5, y = v * h - 0.5, i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j;
    const sum = [0, 0, 0, 0];
    for (const [di, dj, share] of [[0, 0, (1 - fx) * (1 - fy)], [1, 0, fx * (1 - fy)], [0, 1, (1 - fx) * fy], [1, 1, fx * fy]]) {
      const [r, g, b, a] = texel(i + di, j + dj), k = premultiplied ? a : 1;
      [r * k, g * k, b * k, a].forEach((value, c) => { sum[c] += share * value; });
    }
    const [r, g, b, a] = sum;
    if (!premultiplied) return sum;
    return a > 1e-4 ? [r / a, g / a, b / a, a] : [0, 0, 0, a];
  };
}

const W = 64, H = 32;
const inBox = (x, y, [x0, y0, x1, y1]) => x >= x0 && x < x1 && y >= y0 && y < y1;

/** Holes in an opaque frame, a red pane, and a blue pane whose alpha runs from 50 to 230. */
const picture = pictureOf(W, H, (x, y) => {
  if (inBox(x, y, [4, 10, 20, 22])) return [40, 90, 230, 50 + 12 * (x - 4)];
  if (inBox(x, y, [40, 8, 56, 24])) return [220, 40, 40, 200];
  return ((x >> 3) + (y >> 3)) % 3 === 0 ? CLEAR : [80, 50, 20, 255];
});

/** The test picture as the GPU holds it, `texture`, and as the CPU reads it: `sample`, its copies' `levels`, and `blur`. */
export const straight = { picture, texture: bufferTexture(picture), sample: samplerOf(picture, false), levels: 1, blur: null };
export const premultiplied = { picture, texture: stackTexture([picture]), sample: samplerOf(picture, true), levels: 1, blur: null };

const copies = dilate(picture.data, W, H).map(({ data }) => ({ data, w: W, h: H })), copySamplers = copies.map(copy => samplerOf(copy, true));
const pyramid = blurPyramid(picture.data, W, H), blurSamplers = pyramid.map(level => samplerOf(level, true));

/** With its thickened and blurred copies. */
export const stacked = {
  picture, texture: Object.assign(stackTexture(copies), { penumbraLevels: copies.length, penumbraBlur: blurOf(pyramid) }),
  sample: (u, v, level = 0) => copySamplers[level](u, v), levels: copies.length, blur: (u, v, level) => blurSamplers[level](u, v)
};

const withPanes = paneTexture(picture, copies, stacked.texture.penumbraBlur), paneAt = samplerOf(withPanes.panes, false);

export const stackedWithPanes = { ...stacked, texture: withPanes.texture, sample: (u, v, level = 0) => [...stacked.sample(u, v, level), paneAt(u, v)[0]] };
