import * as fx from "../../../kit/fx.js";
import { patternTileOf, patternOf } from "../pattern.js";

/** The Thickness (scene units) at the middle of its curved 0–100 slider. */
export const THICKNESS_MID = 5;

export const COLOUR_GAIN_MAX = 10, COLOUR_GAMMA = [0.1, 5], SATURATION_MAX = 4;

export const LOOK_DEFAULTS = Object.freeze({
  colourGain: 1, colourGamma: 1, colourLift: 0, colourInvert: false, saturation: 1, tint: "#ffffff", glow: 1,
  alphaLift: 0, alphaGain: 1, alphaGamma: 1, alphaInvert: false,
  fit: "stretch", tile: "off", scaleX: 1, scaleY: 1, offsetX: 0, offsetY: 0,
  rotation: 0, fillColor: "#000000", fillOpacity: 0, frost: 0,
  // The panel kit (fx.js) owns the motions; Tile is set above.
  ...Object.fromEntries(Object.entries(fx.FX_DEFAULTS).filter(([k]) => k !== "tile"))
});

export const ALPHA_GAMMA = Object.freeze([0.1, 3]);

/** Saved with each mural as `blend`. A look below 5 with a blank Ripple size takes OLD_RIPPLE_WAVES. */
export const LOOK_VERSION = 5;

/** `height` sets the wall's height from the image; the others place the image on the wall as it stands. */
export const FITS = Object.freeze(["stretch", "fit", "cover", "height"]);

export const paneTint = look => [look?.tintR ?? 1, look?.tintG ?? 1, look?.tintB ?? 1];

/** "#rrggbb" or "#rgb" to 0–1 channels; anything else reads as white. */
export function rgbOf(hex) {
  let h = String(hex ?? "").trim().replace(/^#/, "");
  if (/^[0-9a-f]{3}$/i.test(h)) h = h.replace(/./g, c => c + c);
  if (!/^[0-9a-f]{6}$/i.test(h)) return [1, 1, 1];
  return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16) / 255);
}

export function lookFrom(o = {}) {
  const n = (v, d, lo, hi) => { const x = v === null || v === undefined || v === "" ? NaN : Number(v); return Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : d; };
  const scale = v => { const x = n(v, 1, -100, 100); return Math.abs(x) < 1e-3 ? (x < 0 ? -1e-3 : 1e-3) : x; };
  // lookFrom also takes its own output, where Fill is already in channels.
  const fill = [o.fillR, o.fillG, o.fillB].every(Number.isFinite) ? [o.fillR, o.fillG, o.fillB].map(c => Math.min(1, Math.max(0, c)))
    : o.fillColor ? rgbOf(o.fillColor) : [0, 0, 0];
  const grade = v => n(v, 1, 0, 2);
  return {
    // Older murals saved Gain as `brightness`.
    colourGain: n(o.colourGain ?? o.brightness, 1, 0, COLOUR_GAIN_MAX), colourGamma: n(o.colourGamma, 1, COLOUR_GAMMA[0], COLOUR_GAMMA[1]),
    colourLift: n(o.colourLift, 0, -1, 1), colourInvert: o.colourInvert === true || o.colourInvert === "true", saturation: n(o.saturation, 1, 0, SATURATION_MAX),
    alphaLift: n(o.alphaLift, 0, 0, 1), alphaGain: n(o.alphaGain, 1, 0, 1), alphaGamma: n(o.alphaGamma, 1, ALPHA_GAMMA[0], ALPHA_GAMMA[1]), alphaInvert: o.alphaInvert === true || o.alphaInvert === "true",
    sightDensity: n(o.sightDensity, 1, 0, 2), sightTint: n(o.sightTint, 1, 0, 1),
    fit: FITS.includes(o.fit) ? o.fit : "stretch",
    scaleX: scale(o.scaleX), scaleY: scale(o.scaleY), offsetX: n(o.offsetX, 0, -100, 100), offsetY: n(o.offsetY, 0, -100, 100),
    rotation: n(o.rotation, 0, -360, 360), aspect: n(o.aspect, 1, 1e-3, 1e3),
    // `repeat` serves code that only asks whether the image tiles. `rippleOld` marks a Ripple saved without a size;
    // animatedLook gives it one once it knows the wall's height.
    ...(() => {
      const f = fx.fxLook(o);
      const old = f.ripple > 0 && (o.rippleSize === undefined || o.rippleSize === null || o.rippleSize === "") && (Number(o.blend) || 0) < 5 && !o.read;
      return { ...f, repeat: f.tile !== "off", rippleOld: old || o.rippleOld === true };
    })(),
    ...(o.fx ? { fx: o.fx } : {}),
    ...(() => { const t = [o.tintR, o.tintG, o.tintB].every(Number.isFinite) ? [o.tintR, o.tintG, o.tintB] : rgbOf(o.tint || LOOK_DEFAULTS.tint); return { tintR: t[0], tintG: t[1], tintB: t[2] }; })(),
    glow: n(o.glow, LOOK_DEFAULTS.glow, 0, 2),
    frost: n(o.frost, 0, 0, 1), ripplePhase: n(o.ripplePhase, 0, -1e9, 1e9),
    fillR: fill[0], fillG: fill[1], fillB: fill[2], fillOpacity: n(o.fillOpacity, 0, 0, 1),
    blend: LOOK_VERSION, read: true,
    // A pattern is one seamless tile, so it always repeats and ignores Fit.
    ...(() => {
      const t = Array.isArray(o.patternTile) ? o.patternTile : (() => { const z = patternTileOf(patternOf(o)); return z ? [z.tw, z.th] : null; })();
      return t ? { patternTile: t, fit: "stretch", tile: "repeat", repeat: true } : {};
    })()
  };
}
