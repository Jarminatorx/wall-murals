import { LOOK_DEFAULTS, paneTint } from "./look.js";

/** A texel's colour fades in from alpha 0 (a clear hole) to HOLE_ALPHA, and out over the last SOLID_EDGE below 1. */
export const HOLE_ALPHA = 0.25, SOLID_EDGE = 0.02;

/** A colour driven past full reaches white at this many times full. */
export const WHITE_AT = 10;

/** Below this brightest channel a colour's hue fades to white, so black tints nothing. */
export const HUE_FLOOR = 0.05;

/**
 * Image alpha is density: 1 stops light and sight, 0 is a clear hole, and a value between is a pane.
 * Returns the graded density `d` and how much the texel's colour counts, `k`. `k` reads the alpha before Gamma, so a
 * pane that Gamma thins stays coloured glass. Shader twins: densOf and colourOf.
 */
export function alphaGrade(a, look = LOOK_DEFAULTS) {
  const a0 = look.alphaInvert ? 1 - a : a;
  const lift = look.alphaLift ?? 0, gain = look.alphaGain ?? 1, gamma = look.alphaGamma ?? 1;
  const k = Math.min(1, Math.max(0, a0 / HOLE_ALPHA), Math.max(0, (1 - a0) / SOLID_EDGE));
  const ag = gamma === 1 ? a0 : Math.pow(Math.min(1, Math.max(0, a0)), 1 / gamma);
  const d = Math.min(1, Math.max(0, lift + (gain - lift) * ag));
  // The colour fades with the graded density, so Alpha Gain 0 leaves no image.
  return { d, k: k * Math.min(1, d / HOLE_ALPHA) };
}

/**
 * The colour grade, in order: Invert, Saturation, Gamma per channel, Gain, Lift. Alpha and any extra values pass
 * through. Shader twin: colourOf.
 */
export function gradeTexel([r, g, b, a, ...rest], look) {
  if (look.colourInvert) { r = 1 - r; g = 1 - g; b = 1 - b; }
  const l = 0.2126 * r + 0.7152 * g + 0.0722 * b, sat = look.saturation ?? 1;
  const gain = look.colourGain ?? 1, ig = 1 / (look.colourGamma ?? 1), lift = look.colourLift ?? 0;
  let c = [r, g, b].map(x => Math.max(0, l + (x - l) * sat));
  c = c.map(x => Math.pow(Math.min(1, x), ig));
  c = c.map(x => x * gain);
  // Past full, the hue holds and the colour moves towards white, quickly at first, as light adding up does.
  const hi = Math.max(...c);
  if (hi > 1) { const t = Math.min(1, (1 - 1 / hi) / (1 - 1 / WHITE_AT)); c = c.map(x => x / hi + (1 - x / hi) * t); }
  c = c.map(x => Math.min(1, Math.max(0, x + lift)));
  return [...c, a, ...rest];
}

/** How much of Fill's colour, and of the base's, there is. */
export const fillShare = look => 1 - (look?.fillTransparency ?? 1);
export const baseShare = look => 1 - (look?.baseTransparency ?? 1);

/** The light past Fill: mix(1, Fill's colour, fillShare). Transparency 1 passes everything, whatever the colour. Shader twin: wallT. */
export function fillTransmission(look) {
  const o = fillShare(look);
  return [look.fillR ?? 0, look.fillG ?? 0, look.fillB ?? 0].map(c => 1 - o + o * c);
}

/** A colour at full strength: divided by its brightest channel. Shader twin: colourOf. */
export function hueOf(c) {
  const m = Math.max(...c);
  if (m <= 1e-6) return [1, 1, 1];
  const w = Math.min(1, m / HUE_FLOOR);
  return c.map(x => 1 - w + w * x / m);
}

/** What the base does by itself: a pane of its colour and transparency, which no grade of the picture changes. Null for none. */
export function baseModel(look) {
  const share = baseShare(look);
  if (!(share > 0)) return null;
  return texelModel([look.baseR, look.baseG, look.baseB, share], { sightDensity: look.sightDensity, sightTint: look.sightTint });
}

/**
 * What a graded texel [r, g, b, a, pane] does: `T` is the light through it, `sight` the share of sight past it, `over`
 * the tint on the view past it, `seen` and `paint` its part in the eye shadow's sheet. `pane` is its paneMap weight.
 * The base lies behind the texel as far as the texel has no colour of its own. Shader twin: colourOf.
 */
export function texelModel([r, g, b, a, pane = 1], look = LOOK_DEFAULTS) {
  const { d } = alphaGrade(a, look), t = paneTint(look);
  const cl = x => Math.min(1, Math.max(0, x)), P = cl(pane);
  // Alpha Gain fades the whole texel towards clear: the texel at Gain 1, mixed by f, so its hue holds.
  const { d: dF, k: kF0 } = alphaGrade(a, { ...look, alphaGain: 1 });
  const f = dF > 1e-6 ? Math.min(1, Math.max(0, d / dF)) : 0, kc = kF0 * P;
  const fade = x => cl(1 - f * (1 - x));
  // Alpha sets how much the mural blocks; the colour gives only the hue of what gets through.
  const hue = hueOf([r, g, b]);
  const T = hue.map((c, i) => fade((1 - dF) * (1 - kc + kc * c * t[i])));
  // Sight has its own density and tint. Sight density below 1 fades the texel as Gain does; above 1 it thickens it.
  const dS = sightDens(d, look), dSF = sightDens(dF, { ...look, sightDensity: Math.max(1, look?.sightDensity ?? 1) });
  const fS = dSF > 1e-6 ? Math.min(1, Math.max(0, dS / dSF)) : 0, fadeS = x => cl(1 - fS * (1 - x));
  const kcS = kc * Math.min(1, dSF / HOLE_ALPHA) / Math.max(1e-6, Math.min(1, dF / HOLE_ALPHA)), kS = kcS * sightTintOf(look);
  const O = hue.map((c, i) => fadeS((1 - dSF) * (1 - kS + kS * c * t[i])));
  // The eye shadow paints sight as a sheet: what lies behind × `seen` + `paint`. `paint` takes the colour itself.
  const seen = fadeS(1 - dSF), paint = [r, g, b].map((c, i) => cl(fS * dSF * kS * c * t[i]));
  const over = O.map(c => 1 - P * (1 - c)), base = baseModel(look);
  if (!base) return { T, sight: 1 - dS, over, seen, paint };
  const w = 1 - f * kc, wS = 1 - fS * kcS, behind = (x, y, share) => x * (1 - share * (1 - y));
  return {
    T: T.map((c, i) => behind(c, base.T[i], w)),
    sight: behind(1 - dS, base.sight, wS),
    over: over.map((c, i) => behind(c, base.over[i], wS)),
    seen: behind(seen, base.seen, wS),
    paint: paint.map((c, i) => c + seen * wS * base.paint[i])
  };
}

/** The light through a graded texel [r, g, b, a, pane], straight alpha. */
export function texelTransmission(texel, look = LOOK_DEFAULTS) { return texelModel(texel, look).T; }

/** Sight past a texel depends on its density and the base's, whatever their colours. */
export const texelSight = (a, look = LOOK_DEFAULTS) => texelModel([0, 0, 0, a], look).sight;

export const sightDens = (d, look) => Math.min(1, Math.max(0, d * (look?.sightDensity ?? 1)));

const sightTintOf = look => Math.min(1, Math.max(0, look?.sightTint ?? 1));

/** How much colour may count at a sharp alpha: zero in a clear hole and in a solid. */
export const blurPaneW = (a, invert = false) => {
  const g = invert ? 1 - a : a;
  return Math.min(1, Math.max(0, Math.min(g / HOLE_ALPHA, (1 - g) / SOLID_EDGE)));
};
