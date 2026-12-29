import * as fx from "../../../node_modules/panel-kit/lib/motion.js";
import { defaultsOf, LOOK_FLAGS, readFlag } from "../flag-schema.js";
import { patternTileOf, patternOf } from "../pattern.js";

export const LOOK_DEFAULTS = defaultsOf(LOOK_FLAGS);

/**
 * What Tint lets by, per channel. Its brightest channel is its strength and the rest its hue, so a dark tint is a light touch
 * of its colour, and black is none. Tint only colours: the alpha alone sets how much a mural blocks.
 */
export function paneTint(look) {
  const tint = [look?.tintR ?? 0, look?.tintG ?? 0, look?.tintB ?? 0], strength = Math.max(...tint);
  return strength > 1e-6 ? tint.map(c => 1 - strength + c) : [1, 1, 1];
}

/** "#rrggbb" or "#rgb" to 0–1 channels; anything else reads as white. */
function rgbOf(hex) {
  let h = String(hex ?? "").trim().replace(/^#/, "");
  if (/^[0-9a-f]{3}$/i.test(h)) h = h.replace(/./g, c => c + c);
  if (!/^[0-9a-f]{6}$/i.test(h)) return [1, 1, 1];
  return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16) / 255);
}

const READ_ALONE = Object.entries(LOOK_FLAGS).filter(([key, { kind }]) => kind !== "colour" && !(key in fx.FX_DEFAULTS));

/** The colour `key` as channels. lookFrom also takes its own output, where they are already split. */
function channelsOf(o, key, split) {
  return split.every(Number.isFinite) ? split : rgbOf(readFlag(LOOK_FLAGS[key], o[key]));
}

/** The image position divides by Scale. */
const awayFromZero = scale => (Math.abs(scale) < 1e-3 ? (scale < 0 ? -1e-3 : 1e-3) : scale);

/** A pattern is one seamless tile, so it always repeats and ignores Fit. */
function patternPlacement(o) {
  const size = patternTileOf(patternOf(o)), patternTile = o.patternTile ?? (size && [size.tw, size.th]);
  return patternTile ? { patternTile, fit: "stretch", tile: "repeat" } : {};
}

/** A mural's look from its flags, from the sheet's values, or from a look already read. */
export function lookFrom(o = {}) {
  const look = Object.fromEntries(READ_ALONE.map(([key, flag]) => [key, readFlag(flag, o[key])]));
  look.scaleX = awayFromZero(look.scaleX);
  look.scaleY = awayFromZero(look.scaleY);
  const [tintR, tintG, tintB] = channelsOf(o, "tint", [o.tintR, o.tintG, o.tintB]);
  const [baseR, baseG, baseB] = channelsOf(o, "baseColor", [o.baseR, o.baseG, o.baseB]);
  const [fillR, fillG, fillB] = channelsOf(o, "fillColor", [o.fillR, o.fillG, o.fillB]);
  return {
    ...look, ...fx.fxLook(o),
    ...(o.fx ? { fx: o.fx } : {}),
    tintR, tintG, tintB, baseR, baseG, baseB, fillR, fillG, fillB,
    aspect: o.aspect ?? 1, ripplePhase: o.ripplePhase ?? 0,
    ...patternPlacement(o)
  };
}
