import * as fx from "../../../node_modules/panel-kit/fx.js";
import { defaultsOf, isBlank, LOOK_FLAGS, LOOK_VERSION, readFlag } from "../flag-schema.js";
import { patternTileOf, patternOf } from "../pattern.js";

export const LOOK_DEFAULTS = defaultsOf(LOOK_FLAGS);

export const paneTint = look => [look?.tintR ?? 1, look?.tintG ?? 1, look?.tintB ?? 1];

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

/** True for a Ripple saved before it had a size. animatedLook gives it one, from the wall's height. */
export const rippleUnsized = o => fx.fxLook(o).ripple > 0 && isBlank(o.rippleSize) && (Number(o.blend) || 0) < LOOK_VERSION;

/** A pattern is one seamless tile, so it always repeats and ignores Fit. */
function patternPlacement(o) {
  const size = patternTileOf(patternOf(o)), patternTile = o.patternTile ?? (size && [size.tw, size.th]);
  return patternTile ? { patternTile, fit: "stretch", tile: "repeat", repeat: true } : {};
}

/** A mural's look from its flags, from the sheet's values, or from a look already read. */
export function lookFrom(o = {}) {
  const look = Object.fromEntries(READ_ALONE.map(([key, flag]) => [key, readFlag(flag, o[key])]));
  // Older murals saved Gain as `brightness`.
  look.colourGain = readFlag(LOOK_FLAGS.colourGain, o.colourGain ?? o.brightness);
  look.scaleX = awayFromZero(look.scaleX);
  look.scaleY = awayFromZero(look.scaleY);
  const motions = fx.fxLook(o);
  const [tintR, tintG, tintB] = channelsOf(o, "tint", [o.tintR, o.tintG, o.tintB]);
  const [fillR, fillG, fillB] = channelsOf(o, "fillColor", [o.fillR, o.fillG, o.fillB]);
  return {
    ...look, ...motions,
    // For code that only asks whether the image tiles.
    repeat: motions.tile !== "off",
    rippleOld: o.rippleOld === true || (!o.read && rippleUnsized(o)),
    ...(o.fx ? { fx: o.fx } : {}),
    tintR, tintG, tintB, fillR, fillG, fillB,
    aspect: o.aspect ?? 1, ripplePhase: o.ripplePhase ?? 0,
    blend: LOOK_VERSION, read: true,
    ...patternPlacement(o)
  };
}
