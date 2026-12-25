import { maskLayout, pointRig } from "../../../support/core.js";
import { mural } from "../../../support/shapes.js";
import { MuralPainter } from "../../../../scripts/murals/painter/index.js";

export const checks = [];
export const check = (name, ok, detail = "") => checks.push({ name, ok: !!ok, detail: String(detail) });

export const renderer = new PIXI.Renderer({ width: 64, height: 64, backgroundAlpha: 0 });
const painter = new MuralPainter(renderer);

/** A mural along [ax, ay, bx, by]; `more` holds its look and the rest of what `mural` takes. */
export const muralAlong = ([ax, ay, bx, by], more = {}) => mural({ ax, ay, bx, by, bottom: 0, top: 150, ...more });

/** A lamp or an eye that reaches the whole mask. */
export const farPoint = (x, y, z) => pointRig({ x, y, z, floor: 0, radius: 20000 });

/** A mask over all of `rect`. */
export const wholeLayout = (rect, texel = 4) => maskLayout([null], rect, { minTexel: texel, maxSide: 4096 });

/** Paints a mask and returns its pixels. */
export function paintMask(layout, rig, items, options) {
  const rt = PIXI.RenderTexture.create({ width: layout.tw, height: layout.th, resolution: 1 });
  painter.paint(rt, { layout, rig, items, ...options });
  const pixels = renderer.extract.pixels(rt);
  rt.destroy(true);
  return pixels;
}

/** Paints one mural over the whole mask and returns a reader of the pixels, 0 to 255, by world place and channel. */
export function paintOne(layout, rig, item, options) {
  const pixels = paintMask(layout, rig, [{ footprint: null, ...item }], { maxSteps: 8, ...options });
  const { rect: [left, top], tw, texel } = layout;
  return (x, y, channel = 0) => pixels[(Math.floor((y - top) / texel) * tw + Math.floor((x - left) / texel)) * 4 + channel];
}

/** What `at` reads along y, every 4 px from x0 to x1. */
export const rowOf = (at, y, [x0, x1], channel = 0) => Array.from({ length: Math.ceil((x1 - x0) / 4) }, (_, i) => at(x0 + i * 4, y, channel));
