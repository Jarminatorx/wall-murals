/**
 * Penumbra – Wall Murals: the geometry (pure: no Foundry, no PIXI).
 *
 * A mural is an image standing on a wall segment: along the wall from its
 * end a to its end b, up from the wall's bottom to its top (Wall Profile), and
 * optionally `thickness` deep (centred on the wall's line). Every light that
 * reaches it sees it from where it is and throws its image onto the floor.
 *
 * Units: world px for x / y, and px for heights too (elevation × px per unit),
 * so one 3D space.
 *
 * How much light gets through to a floor point (transmissionAt, the same sums
 * as the GPU's fragment shader in mural-render.js): the ray from the floor
 * point to the light, clipped to the mural's box (along the wall, its height,
 * its thickness), sampled n times along the part inside:
 * - each sample gives T = (1 − d) × (rgb × Tint where the texel isn't a clear
 *   hole) (0.19.0, alphaGrade: d the alpha graded by Invert, Lift and Gain;
 *   alpha 1 black lead stops it, a part-alpha pane passes its colour, alpha 0
 *   is a clear hole);
 *   outside the image (Repeat off), Fill: Fill's colour × (1 − its Opacity);
 * - no thickness: one sample where the ray crosses the wall;
 * - with thickness (0.3.0): a solid, the image pushed straight through it.
 *   The ray is stepped from where it goes in to where it comes out, 1.5 steps
 *   per image texel it crosses (2 to MAX_SAMPLES), and lets through the least
 *   any step does, raised to max(1, its length in plan ÷ the thickness): face
 *   on, the image's own shadow; at a slant, one continuous shadow of every
 *   feature it crosses (no ghost copies); end on, darker the longer it is.
 * A footprint (convex, conservative) bounds where a mural's shadow can fall
 * from a light, so the GPU only shades there.
 */

import * as fx from "../kit/fx.js";
import { patternOf, patternTileOf } from "./pattern.js";

export const MODULE_ID = "penumbra-wall-murals";

/** The most samples along a ray through a thick mural (the shader's loop bound). */
export const MAX_SAMPLES = 24;

/** Steps per image texel crossed inside a thick mural (a little over 1, so thin features are never stepped over). */
export const STEPS_PER_TEXEL = 1.5;

/**
 * Thickened copies of the image (0.4.0), so a step through a thick mural never jumps over a solid feature
 * when Quality (or a long grazing path) allows fewer steps than texels crossed: level k widens every
 * texel's alpha to the most over a window 2^k texels across and up (its colour: the window's, weighted by
 * alpha). A step that covers s texels reads level ceil(log2 s). Built once per image (dilate), stacked in one
 * texture (level 0 on top).
 */
export const LEVELS = 5;

/** The thickened copies of straight RGBA pixels `data` (w × h): [{ data, w, h }] for levels 0 … levels − 1. */
export function dilate(data, w, h, levels = LEVELS) {
  const out = [{ data: Uint8ClampedArray.from(data), w, h }];
  for (let k = 1; k < levels; k++) {
    const s = 2 ** k, lo = Math.floor(s / 2), hi = s - lo - 1;
    // Rows, then columns: the window's most alpha, and its colour weighted by alpha.
    const pass = (src, horizontal) => {
      const dst = new Float32Array(w * h * 5);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        let a = 0, wsum = 0, r = 0, g = 0, b = 0;
        for (let d = -lo; d <= hi; d++) {
          const xx = horizontal ? Math.min(w - 1, Math.max(0, x + d)) : x, yy = horizontal ? y : Math.min(h - 1, Math.max(0, y + d));
          const o = (yy * w + xx) * 5;
          a = Math.max(a, src[o + 3]); wsum += src[o + 4]; r += src[o]; g += src[o + 1]; b += src[o + 2];
        }
        const o = (y * w + x) * 5;
        dst[o] = r; dst[o + 1] = g; dst[o + 2] = b; dst[o + 3] = a; dst[o + 4] = wsum;
      }
      return dst;
    };
    const start = new Float32Array(w * h * 5);
    for (let i = 0; i < w * h; i++) {
      const al = data[i * 4 + 3] / 255;
      start[i * 5] = data[i * 4] * al; start[i * 5 + 1] = data[i * 4 + 1] * al; start[i * 5 + 2] = data[i * 4 + 2] * al; start[i * 5 + 3] = al; start[i * 5 + 4] = al;
    }
    const both = pass(pass(start, true), false);
    const lvl = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h; i++) {
      const ws = both[i * 5 + 4];
      for (let c = 0; c < 3; c++) lvl[i * 4 + c] = ws > 1e-6 ? both[i * 5 + c] / ws : 0;
      lvl[i * 4 + 3] = Math.round(both[i * 5 + 3] * 255);
    }
    out.push({ data: lvl, w, h });
  }
  return out;
}

/** Which thickened copy a step that covers `spacing` texels reads (0 … levels − 1). */
export const levelFor = (spacing, levels) => (levels > 1 ? Math.min(levels - 1, Math.max(0, Math.ceil(Math.log2(Math.max(1, spacing)) - 1e-9))) : 0);

/*
 * Soft edges from the light's size (0.7.0), as Penumbra's Soft Shadows sees a light: a bulb, a flat disc of
 * radius `rig.bulb` px at the light's height (a directional light: a disc of directions, `rig.bulb` = tan of its
 * angular radius). A floor point gets the light let through averaged over `n` points spread evenly over that disc
 * (bulbOffset: a sunflower spiral). Between neighbouring points' rays, the image is read blurred by about the gap
 * they leave on the wall (blurPyramid), so the average is smooth, not n copies.
 */
export const MAX_LIGHT_SAMPLES = 16;
export const BLUR_LEVELS = 6;
const GOLDEN_ANGLE = 2.399963229728653;

/** The i-th of n points spread evenly over the unit disc (centre for n = 1). */
export function bulbOffset(i, n) {
  if (!(n > 1)) return [0, 0];
  const r = Math.sqrt((i + 0.5) / n), a = i * GOLDEN_ANGLE;
  return [r * Math.cos(a), r * Math.sin(a)];
}

/** The light as seen from one point of its bulb (`o` on the unit disc). */
export function rigSample(rig, o) {
  const b = rig.bulb ?? 0;
  if (!(b > 0)) return rig;
  if (rig.kind === "point") return { ...rig, x: rig.x + b * o[0], y: rig.y + b * o[1] };
  const d = [rig.dx, rig.dy, rig.dz];
  let e1 = Math.abs(d[2]) < 0.99 ? [-d[1], d[0], 0] : [1, 0, 0];
  const l1 = Math.hypot(...e1); e1 = e1.map(c => c / l1);
  const e2 = [d[1] * e1[2] - d[2] * e1[1], d[2] * e1[0] - d[0] * e1[2], d[0] * e1[1] - d[1] * e1[0]];
  const v = [0, 1, 2].map(c => d[c] + b * (o[0] * e1[c] + o[1] * e2[c]));
  const l = Math.hypot(...v);
  return { ...rig, dx: v[0] / l, dy: v[1] / l, dz: Math.max(1e-3, v[2] / l) };
}

/**
 * The light's bulb for this mural: a lamp's no wider than just under its distance from the mural (as Penumbra's
 * Soft Shadows caps it for a wall: the bulb never reaches through it).
 */
export function muralRig(m, rig) {
  if (!(rig?.bulb > 0) || rig.kind !== "point") return rig;
  const cap = 0.999 * Math.max(0, segDist(rig.x, rig.y, m.ax, m.ay, m.bx, m.by) - m.half);
  return rig.bulb <= cap ? rig : { ...rig, bulb: cap };
}

/** How many bulb points a light uses: 1 with no bulb, else the Quality's count (at most MAX_LIGHT_SAMPLES). */
export const bulbSamples = (rig, n) => (rig?.bulb > 0 ? Math.max(1, Math.min(MAX_LIGHT_SAMPLES, Math.round(n) || 1)) : 1);

/** A thick mural's steps per bulb point: fewer when there are many points (the blur hides the gaps). */
export const stepsPerSample = (maxSteps, n) => (n > 1 ? Math.min(maxSteps, Math.max(3, Math.floor(4 * maxSteps / n))) : maxSteps);

/**
 * The image's blurred copies: level k is the image averaged over 2^k × 2^k texels (its premultiplied colour), at
 * 1 / 2^k the size. [{ data (straight RGBA), w, h }], level 0 the image itself.
 */
export function blurPyramid(data, w, h, levels = BLUR_LEVELS) {
  let pm = new Float32Array(w * h * 4);
  for (let i = 0; i < w * h; i++) { const a = data[i * 4 + 3] / 255; pm[i * 4] = data[i * 4] / 255 * a; pm[i * 4 + 1] = data[i * 4 + 1] / 255 * a; pm[i * 4 + 2] = data[i * 4 + 2] / 255 * a; pm[i * 4 + 3] = a; }
  const straight = (src, sw, sh) => {
    const out = new Uint8ClampedArray(sw * sh * 4);
    for (let i = 0; i < sw * sh; i++) {
      const a = src[i * 4 + 3];
      for (let c = 0; c < 3; c++) out[i * 4 + c] = a > 1e-4 ? Math.round(src[i * 4 + c] / a * 255) : 0;
      out[i * 4 + 3] = Math.round(a * 255);
    }
    return out;
  };
  const out = [{ data: Uint8ClampedArray.from(data), w, h }];
  let cw = w, ch = h;
  for (let k = 1; k < levels; k++) {
    const nw = Math.max(1, Math.ceil(cw / 2)), nh = Math.max(1, Math.ceil(ch / 2));
    const next = new Float32Array(nw * nh * 4);
    for (let y = 0; y < nh; y++) for (let x = 0; x < nw; x++) {
      const acc = [0, 0, 0, 0];
      for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
        const o = (Math.min(ch - 1, 2 * y + dy) * cw + Math.min(cw - 1, 2 * x + dx)) * 4;
        for (let c = 0; c < 4; c++) acc[c] += pm[o + c] / 4;
      }
      next.set(acc, (y * nw + x) * 4);
    }
    pm = next; cw = nw; ch = nh;
    out.push({ data: straight(pm, cw, ch), w: cw, h: ch });
  }
  return out;
}

/**
 * The image's "opened" copies (0.27.0, the eye with a size): each level half the last, each texel the clearest of the
 * four it covers (least alpha; most with `invert`, Invert's clearest), colour and all. The eye shadow reads them across
 * the eye's span on the wall (mural-render.js wallRead): what the clearest part of the eye sees through, where a
 * blurred copy would average bars finer than a reading into grey (the user: a rail at eye height still hid the far
 * floor; averaging left bright rims). Straight RGBA, as blurPyramid; laid out by pyramidLayout.
 */
export function openPyramid(data, w, h, invert = false, levels = BLUR_LEVELS) {
  const out = [{ data: Uint8ClampedArray.from(data), w, h }];
  let cur = out[0].data, cw = w, ch = h;
  const clearer = invert ? (a, b) => a > b : (a, b) => a < b;
  for (let k = 1; k < levels; k++) {
    const nw = Math.max(1, Math.ceil(cw / 2)), nh = Math.max(1, Math.ceil(ch / 2));
    const next = new Uint8ClampedArray(nw * nh * 4);
    for (let y = 0; y < nh; y++) for (let x = 0; x < nw; x++) {
      let best = -1;
      for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
        const o = (Math.min(ch - 1, 2 * y + dy) * cw + Math.min(cw - 1, 2 * x + dx)) * 4;
        if (best < 0 || clearer(cur[o + 3], cur[best + 3])) best = o;
      }
      next.set(cur.subarray(best, best + 4), (y * nw + x) * 4);
    }
    out.push({ data: next, w: nw, h: nh });
    cur = next; cw = nw; ch = nh;
  }
  return out;
}

/** Where each blurred copy sits in one atlas: level 0 on the left, the rest stacked on its right. { W, H, rects: [[x, y, w, h]] }. */
export function pyramidLayout(levels) {
  const rects = [[0, 0, levels[0].w, levels[0].h]];
  let y = 0;
  for (let k = 1; k < levels.length; k++) { rects.push([levels[0].w, y, levels[k].w, levels[k].h]); y += levels[k].h; }
  const W = levels[0].w + (levels[1]?.w ?? 0), H = Math.max(levels[0].h, y);
  return { W, H, rects };
}


/**
 * A mural from its wall: ends a / b (px), bottom / top (px), thickness (px), and its look (lookFrom: Opacity and
 * Glass read as 0.6.0's independent pair unless `blend` says otherwise). Null if it has no length or no height.
 */
export function muralFrom({ ax, ay, bx, by, bottom, top, thickness = 0, u0 = 0, u1 = 1, clipBottom = -Infinity, clipTop = Infinity, solid = false, soft = 0, softA = false, softB = false, softZ = false, ...look }) {
  const dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy);
  // What casts: the image's own height, cut to [clipBottom, clipTop] (0.5.1: a door leaf rising into the lintel
  // or sinking into the floor; its image stays fixed to the leaf).
  const lo = Math.max(bottom, clipBottom), hi = Math.min(top, clipTop);
  if (!(len > 1e-6) || !(top > bottom) || !(hi > lo)) return null;
  const ex = dx / len, ey = dy / len;
  const L = lookFrom({ blend: LOOK_VERSION, ...look });
  return {
    ax, ay, bx, by, len, ex, ey, nx: -ey, ny: ex,
    half: Math.max(0, Number(thickness) || 0) / 2,
    bottom, top, castBottom: lo, castTop: hi,
    // A piece of a door (0.5.0): the slice of the image it carries, from its end a (u0) to its end b (u1).
    u0: Number.isFinite(u0) ? u0 : 0, u1: Number.isFinite(u1) ? u1 : 1,
    look: L,
    // A solid stretch of wall (0.9.0: a door wall outside its doorway): all Fill, no image.
    solid: !!solid,
    // Soft edges (0.13.3, EDGE_SOFT): the width on the floor (px), and which edges fade out past themselves.
    soft: Math.max(0, Number(soft) || 0), softA: !!softA, softB: !!softB, softZ: !!softZ
  };
}

/**
 * How the image is used, defaults = the image as it is, once across the whole wall.
 * 0.19.0 (the user: one pixel model, as a compositor reads it; no Glass box): the image's ALPHA is the density, how
 * much light (and sight) a texel stops: 1 solid (the lead), 0 a clear hole, light grey a pane that lets most by. Its
 * RGB is the colour of what gets through (alphaTransmission). Two grades, as two Nuke grade nodes:
 * - the colour grade (0.39.0, as Nuke's ColorCorrect): saturation, then gamma, gain, lift (out = in^(1/gamma) × gain +
 *   lift), Invert, then tint (a multiply);
 * - the alpha grade: alphaInvert (swap solid and clear: Slow Doors' old "bars are glass / gaps are glass"), then
 *   alphaGamma (0.20.0: a^(1 / gamma): under 1 the greys thin towards clear, over 1 they thicken; 0 and 1 stay),
 *   alphaLift (raise the clear end: holes less clear) and alphaGain (lower the solid end: solid parts let some by).
 * - fit (stretch / fit / cover; placeLook), tile (off / repeat / mirror, 0.22.0; was the Repeat box), scaleX / scaleY (the share of the wall one copy covers,
 *   about the wall's middle; negative mirrors), offsetX / offsetY (a share of the wall): where the image sits;
 * - fillColor, fillOpacity: the rest of the wall (no repeat), like Slow Doors' glass (fillTransmission).
 */
/**
 * Glass (0.24.0, the user: Slow Doors does no glass any more; "Bars are Glass or Gaps are Glass", for bars, a fence or
 * any picture): which part of the image is glass. "none": the image as it is (its alpha the density, its part-see-through
 * panes coloured: stained glass). "bars": what the image draws (its alpha) is glass: see-through, in Tint, frosted and
 * rippled; the gaps clear. "gaps": what it draws is solid; the gaps between are glass, in Tint, frosted and rippled.
 */
export const GLASS_PARTS = Object.freeze(["none", "bars", "gaps"]);
// 0.46.0 (the user): Glass dropped for now, to come back as a way to fill the gaps: always None (the flag kept).
export const glassPartsOf = () => "none";
/** Thickness (0.24.0): a curved slider 0–100 (scene units), this at its middle. */
export const THICKNESS_MID = 5;
/** 0.39.0: the colour grade's ranges (Gain 0–10, Gamma 0.1–5, both 1 at the slider's middle; Saturation 0–4). */
export const COLOUR_GAIN_MAX = 10, COLOUR_GAMMA = [0.1, 5], SATURATION_MAX = 4;
/** 0.47.0: a colour driven past full turns white by this many times full (light adding up; 8 bits can't hold more). */
export const WHITE_AT = 10;

export const LOOK_DEFAULTS = Object.freeze({
  colourGain: 1, colourGamma: 1, colourLift: 0, colourInvert: false, saturation: 1, tint: "#ffffff", glow: 1,   // the colour grade (0.39.0)
  alphaLift: 0, alphaGain: 1, alphaGamma: 1, alphaInvert: false,                   // the alpha grade (0.19.0; Gamma 0.20.0)
  fit: "stretch", tile: "off", scaleX: 1, scaleY: 1, offsetX: 0, offsetY: 0,
  rotation: 0, fillColor: "#000000", fillOpacity: 0, frost: 0,
  // 0.22.0: the motions are the panel kit's (fx.js): Spin, Drift, Direction, Pulse, Swirl, Ripple, and Tile above.
  ...Object.fromEntries(Object.entries(fx.FX_DEFAULTS).filter(([k]) => k !== "tile"))
});

/** A clear hole (0.19.0, the user: "yes to clear holes"): colour fades in from alpha 0 to HOLE_ALPHA, out over the last SOLID_EDGE to a solid. */
export const HOLE_ALPHA = 0.25, SOLID_EDGE = 0.02;

/** The alpha grade's Gamma (0.20.0): its range (the sheet's slider and lookFrom's clamp). */
export const ALPHA_GAMMA = Object.freeze([0.1, 3]);

/**
 * The alpha grade (0.19.0): { d: the density (how much this texel stops, 0–1), k: how much its colour counts } for an
 * image alpha `a`. Invert first, then Gamma (0.20.0, the user: "the alpha (1) should be able to reduce the grey levels more
 * towards transparent": a^(1 / gamma), so Gamma 0.3 takes a 0.63 pane to about 0.21 and leaves lead at 1 and a hole at
 * 0), then Lift and Gain: d = lift + (gain − lift) × a. Whether the colour counts is read before Gamma (a pane Gamma
 * thins stays coloured glass, not a hole). The colour is the glass's: it
 * counts on the panes, fading in from a clear hole over HOLE_ALPHA (so a blurred or soft edge between hole and pane
 * stays soft in colour too) and out to a solid over SOLID_EDGE (lead, a painting): Lift dims a hole and Gain thins a
 * solid without colouring either.
 */
export function alphaGrade(a, look = LOOK_DEFAULTS) {
  const a0 = look.alphaInvert ? 1 - a : a;
  const lift = look.alphaLift ?? 0, gain = look.alphaGain ?? 1, gamma = look.alphaGamma ?? 1;
  const k = Math.min(1, Math.max(0, a0 / HOLE_ALPHA), Math.max(0, (1 - a0) / SOLID_EDGE));
  const ag = gamma === 1 ? a0 : Math.pow(Math.min(1, Math.max(0, a0)), 1 / gamma);
  const d = Math.min(1, Math.max(0, lift + (gain - lift) * ag));
  // 0.46.0 (the user: at Alpha Gain 0 there should be no image, as in Nuke): the colour fades with the graded density
  // as it falls below HOLE_ALPHA (Gain or Gamma thinning a pane fades its colour too; at 0, none).
  return { d, k: k * Math.min(1, d / HOLE_ALPHA) };
}

/*
 * Glass glow (0.18.0, the user, from Penumbra 0.50.15: wall-mural/NEXT-GLASS-GLOW.md). Penumbra's Lighting Multiplier
 * shows a light at Brightness 0.5 at 0.3 of full, so a red 0.6 pane landed at about 0.18: far dimmer than the art.
 * The cheat, as film and game lighting does it: only the light through coloured glass is raised.
 * - Vivid (0–1, 1): each texel's colour at full strength, rgb ÷ its brightest channel, mixed back by Vivid (red 0.6
 *   passes red at 1). Light only: sight and the eye shadow read the image as it is.
 * - Glow (0–2, 1): in the light's shader, the coloured part of what passes × gain, gain = Glow ÷ max(how bright the
 *   light shows, 0.15), at most GLOW_CAP (Penumbra's api.lightAppears(source); 1 without it). The coloured part:
 *   by how coloured the light let through is (1 − its dimmest ÷ brightest channel), so clear floor and grey
 *   shadows stay at the light's own level.
 */
export const GLOW_CAP = 4, GLOW_FLOOR = 0.15;
/** The light shader's gain for glass (glassGain(appears, glow)): Glow ÷ max(appears, 0.15), at most GLOW_CAP. */
export const glassGain = (appears = 1, glow = 1) => Math.min(GLOW_CAP, Math.max(0, Number(glow) || 0) / Math.max(GLOW_FLOOR, Math.min(1, Number.isFinite(Number(appears)) ? Number(appears) : 1)));
/** What the light shader does with what passes, T (0–1 each): its coloured part × gain (mirrors injectMural). */
export function glowLight(T, gain) {
  const hi = Math.max(T[0], T[1], T[2]), lo = Math.min(T[0], T[1], T[2]);
  const s = hi > 1e-4 ? 1 - lo / hi : 0, k = 1 + (gain - 1) * s;
  return T.map(c => c * k);
}

/*
 * Effects (0.13.0 as Glass; 0.19.0 on every mural, no Glass box):
 * - Tint (the colour grade's multiply): the colour of the glass, on the image's coloured texels (not clear holes, not
 *   Fill). Inside the texel, so Thickness deepens it at a slant (T^(path ÷ thickness), Beer–Lambert).
 * - Frost (0–1): the light through it spreads (FROST_TAN, 0.12.0), and the view through it blurs, FROST_VIEW
 *   squares at 1 (mural-glass-view.js). From FROST_LIMITS up, sight through it is Limited.
 * - Ripple (0–1): old crown glass. The light pattern wobbles (0.22.0: the panel kit's fx.js, in grid squares) and the
 *   view through it bends (mural-glass-view.js, Murals' own).
 */
export const FROST_VIEW = 0.32;
export const FROST_LIMITS = 0.6;
/** 0.22.0: Ripple's old waves, for murals saved before it (migrateRipple): a wave a third of the wall's height. */
export const OLD_RIPPLE_WAVES = 3;

/** The glass's own colour, the colour grade's Tint (0.19.0; white: none). */
export const paneTint = look => [look?.tintR ?? 1, look?.tintG ?? 1, look?.tintB ?? 1];

/**
 * Frost (0.12.0): frosted glass diffuses the light through it. Light leaving a point of the pane spreads in a cone,
 * so what the mural casts (its colours, its lead lines, its edges) blurs by FROST_TAN × Frost × the distance from the
 * wall to where it lands: crisp at the wall's foot, softer further out. Set in world terms (shared rule 2), read from
 * the same blurred copies as a bulb's softening (no Quality in it).
 */
export const FROST_TAN = 0.5;

/**
 * Soft edges (0.13.3, the user: the mural's edge at the wall was "hard and crunchy", and a thin strip of light
 * showed between its sides and the soft shadows of the walls beside it). Squares on the floor:
 * - its free ends, top and bottom fade out past the hard edge over this width (outward, so the mural stays full
 *   to its edge and covers a neighbour's soft edge; ends shared with another mural wall stay hard, or the two
 *   would overlap into a dark seam; door pieces stay as they are);
 * - at the wall's line the shadow starts at half strength, full half this width behind it (0.14.1; from nothing,
 *   it left a lit strip along the wall), so the line along the wall isn't a hard step.
 * Visual only, the same at every Quality.
 */
export const EDGE_SOFT = 0.08;
/** The look's version this module writes (the sheet saves it as `blend`): 4 since 0.19.0 (alpha as density). */
export const LOOK_VERSION = 5;   // 0.22.0: the panel kit's motions (a blank Ripple size before it: OLD_RIPPLE_WAVES)
/** How the image meets its wall: stretched to it, fitted inside it keeping its shape, or covering it keeping its shape. */
export const FITS = Object.freeze(["stretch", "fit", "cover", "height"]);
/**
 * Wall height from the image (0.21.0, a Fit since the user asked; was the Height From Image box, 0.8.0): the wall as tall
 * as the image is for its length, the image on it as it is (stretched by nothing). The old box still counts. Not on doors.
 */
export const heightFromImageOn = f => !patternOf(f) && (f?.fit === "height" || f?.heightFromImage === true || f?.heightFromImage === "true");

/** "#rrggbb" (or "#rgb") → [r, g, b] 0–1; anything else → white. */
export function rgbOf(hex) {
  let h = String(hex ?? "").trim().replace(/^#/, "");
  if (/^[0-9a-f]{3}$/i.test(h)) h = h.replace(/./g, c => c + c);
  if (!/^[0-9a-f]{6}$/i.test(h)) return [1, 1, 1];
  return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16) / 255);
}

export function lookFrom(o = {}) {
  const n = (v, d, lo, hi) => { const x = v === null || v === undefined || v === "" ? NaN : Number(v); return Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : d; };
  const scale = v => { const x = n(v, 1, -100, 100); return Math.abs(x) < 1e-3 ? (x < 0 ? -1e-3 : 1e-3) : x; };
  // A look already read (fillR / fillG / fillB) reads back as it is. No colour: black (0.10.2; a solid wall at 1).
  const fill = [o.fillR, o.fillG, o.fillB].every(Number.isFinite) ? [o.fillR, o.fillG, o.fillB].map(c => Math.min(1, Math.max(0, c)))
    : o.fillColor ? rgbOf(o.fillColor) : [0, 0, 0];
  // 0.19.0: no reading of older looks (the user: no backward compatibility); 0–2, 1 as the image is.
  const grade = v => n(v, 1, 0, 2);
  return {
    // 0.39.0: Gain (an older mural's Brightness), Gamma, Lift, Saturation (0–4), Invert; Contrast and Vivid gone.
    colourGain: n(o.colourGain ?? o.brightness, 1, 0, COLOUR_GAIN_MAX), colourGamma: n(o.colourGamma, 1, COLOUR_GAMMA[0], COLOUR_GAMMA[1]),
    colourLift: n(o.colourLift, 0, -1, 1), colourInvert: o.colourInvert === true || o.colourInvert === "true", saturation: n(o.saturation, 1, 0, SATURATION_MAX),
    alphaLift: n(o.alphaLift, 0, 0, 1), alphaGain: n(o.alphaGain, 1, 0, 1), alphaGamma: n(o.alphaGamma, 1, ALPHA_GAMMA[0], ALPHA_GAMMA[1]), alphaInvert: o.alphaInvert === true || o.alphaInvert === "true",
    sightDensity: n(o.sightDensity, 1, 0, 2), sightTint: n(o.sightTint, 1, 0, 1),   // 0.48.0
    fit: FITS.includes(o.fit) ? o.fit : "stretch",
    scaleX: scale(o.scaleX), scaleY: scale(o.scaleY), offsetX: n(o.offsetX, 0, -100, 100), offsetY: n(o.offsetY, 0, -100, 100),
    rotation: n(o.rotation, 0, -360, 360), aspect: n(o.aspect, 1, 1e-3, 1e3),
    // 0.22.0: the motions, the panel kit's (fx.js: Spin, Drift, Direction, Pulse, Swirl, Ripple, Tile); `repeat`
    // stays as "it tiles" for the code that only asks that. Ripple saved before 0.22.0 with no size: its old waves,
    // a third of what it's on high (rippleOld; animatedLook turns it into squares).
    ...(() => {
      const f = fx.fxLook(o);
      const old = f.ripple > 0 && (o.rippleSize === undefined || o.rippleSize === null || o.rippleSize === "") && (Number(o.blend) || 0) < 5 && !o.read;
      return { ...f, repeat: f.tile !== "off", rippleOld: old || o.rippleOld === true };
    })(),
    ...(o.fx ? { fx: o.fx } : {}),
    // Tint (the colour grade's multiply), Frost (0.12.0: the light spreads, FROST_TAN × Frost squares a square),
    // Ripple: on every mural (0.19.0).
    ...(() => { const t = [o.tintR, o.tintG, o.tintB].every(Number.isFinite) ? [o.tintR, o.tintG, o.tintB] : rgbOf(o.tint || LOOK_DEFAULTS.tint); return { tintR: t[0], tintG: t[1], tintB: t[2] }; })(),
    glow: n(o.glow, LOOK_DEFAULTS.glow, 0, 2),
    frost: n(o.frost, 0, 0, 1), ripplePhase: n(o.ripplePhase, 0, -1e9, 1e9), glassParts: glassPartsOf(o),
    fillR: fill[0], fillG: fill[1], fillB: fill[2], fillOpacity: n(o.fillOpacity, 0, 0, 1),
    blend: LOOK_VERSION, read: true,
    // 0.37.0: a pattern is a tile repeated over the wall: its size in scene units (placeLook), Tile repeat, no Fit.
    ...(() => {
      const t = Array.isArray(o.patternTile) ? o.patternTile : (() => { const z = patternTileOf(patternOf(o)); return z ? [z.tw, z.th] : null; })();
      return t ? { patternTile: t, fit: "stretch", tile: "repeat", repeat: true } : {};
    })()
  };
}

/**
 * The look on a wall of this shape: Fit turned into Scale. `wallAspect` = length ÷ height, `imageAspect` = width ÷ height.
 * Fit: the whole image inside the wall, its shape kept (bars of fill on two sides). Cover: the wall filled, its shape
 * kept (two sides cut off). Stretch (and unknown shapes): as it is.
 */
export function placeLook(look, wallAspect, imageAspect, wall = null) {
  // The wall's shape, for Rotation (0.10.0): turning the image keeps its shape on a wall that isn't square.
  if (wallAspect > 0) look = { ...look, aspect: wallAspect };
  // 0.37.0: a pattern's tile in scene units on a wall `wall` ({ w, h } scene units): Scale shrinks or grows it further.
  if (look.patternTile && wall?.w > 0 && wall?.h > 0) return { ...look, scaleX: look.scaleX * look.patternTile[0] / wall.w, scaleY: look.scaleY * look.patternTile[1] / wall.h };
  if ((look.fit !== "fit" && look.fit !== "cover") || !(wallAspect > 0) || !(imageAspect > 0)) return look;   // stretch, height (0.21.0)
  const r = imageAspect / wallAspect;   // > 1: the image is wider than the wall, for its height
  const out = { ...look };
  if ((look.fit === "fit") === (r > 1)) out.scaleY = look.scaleY / r; else out.scaleX = look.scaleX * r;
  return out;
}

/**
 * Where on the image a point of the wall (u along a → b, v down from the top, 0–1) falls: [u, v], or null (none).
 * Scale shrinks the image about the wall's middle (0.5: a window in the middle); Offset moves it, as a share of the
 * wall. `sway`: mural-motion.js's lean, as a share of the wall.
 */
export function imageUv(look, u, v, sway = 0, warp = null) { return imageRead(look, u, v, sway, warp).uv; }

/**
 * imageUv with Ripple's shimmer: { uv ([u, v] or null), k (multiply the light by it, on the image and Fill alike) }.
 * 0.22.0: the warp (Swirl, Ripple: fx.js, `warp` its uniforms) on the image, then Tile (off / repeat / mirror).
 */
export function imageRead(look, u, v, sway = 0, warp = null) {
  let q = imageQ(look, u, v, sway), k = 1, q2 = null, mix = 0;
  if (warp) {
    const w = fx.fxWarpU({ x: q[0], y: q[1] }, warp);
    q = [w.x, w.y]; k = w.k;
    // 0.23.0 (kit 1.9.0): Swirl speed turns the vortex: a second reading, mixed in by `mix`.
    if (w.flow && w.mix > 0) { q2 = [w.x2, w.y2]; mix = w.mix; }
  }
  const mode = tileMode(look);
  const place = q => {
    if (mode !== "off") { const t = fx.fxTile({ x: q[0], y: q[1] }, mode); q = [t.x, t.y]; }
    else if (q[0] < 0 || q[0] > 1 || q[1] < 0 || q[1] > 1) return null;
    return [look.scaleX < 0 ? 1 - q[0] : q[0], look.scaleY < 0 ? 1 - q[1] : q[1]];
  };
  // All of the second reading (a turn's crossover point): it alone, as one reading.
  if (q2 && mix >= 1) return { uv: place(q2), k };
  return q2 ? { uv: place(q), k, uv2: place(q2), mix } : { uv: place(q), k };
}

/** Tile: off / repeat / mirror (0.22.0; a look with only the old `repeat` reads as repeat). */
export const tileMode = look => fx.tileOf(look?.tile, look?.repeat);

/**
 * Where on the image (unwrapped, unmirrored: 0–1 inside it) a point of the wall falls: Sway, then Offset and
 * Rotation (0.10.0: about the image's middle, in degrees, clockwise as the wall is seen; turned in the wall's own
 * units, so the image keeps its shape), then Scale about the middle.
 */
export function imageQ(look, u, v, sway = 0) {
  // Sway: the image leans along the wall, its foot still, its top by `sway` (a share of the wall), curving up.
  if (sway) u -= sway * (1 - v) * (1 - v);
  let dx = u - 0.5 - look.offsetX, dy = v - 0.5 - look.offsetY;
  const rot = look.rotation ?? 0;
  if (rot) {
    const A = look.aspect ?? 1, t = rot * Math.PI / 180, c = Math.cos(t), s = Math.sin(t);
    const x = dx * A, y = dy;
    dx = (c * x + s * y) / A; dy = -s * x + c * y;
  }
  return [dx / Math.abs(look.scaleX) + 0.5, dy / Math.abs(look.scaleY) + 0.5];
}

/**
 * An image texel [r, g, b, a] (not premultiplied) after the colour grade (the alpha as it is). 0.74.0 (the user: Lift 1
 * white, −1 black, Gain 0 black, 10 almost white, Gamma lighter and a little washed out, whatever Invert is): Invert
 * first, then Saturation (0–4), each channel ^(1/Gamma) (as Nuke), × Gain (the hue kept, past full towards white),
 * + Lift, clamped 0–1.
 */
export function gradeTexel([r, g, b, a, ...rest], look) {
  if (look.colourInvert) { r = 1 - r; g = 1 - g; b = 1 - b; }
  const l = 0.2126 * r + 0.7152 * g + 0.0722 * b, sat = look.saturation ?? 1;
  const gain = look.colourGain ?? 1, ig = 1 / (look.colourGamma ?? 1), lift = look.colourLift ?? 0;
  let c = [r, g, b].map(x => Math.max(0, l + (x - l) * sat));
  // Gamma per channel (0.74.0; 0.47.0 had it on the brightest channel, which kept the colour as strong: read as Saturation).
  c = c.map(x => Math.pow(Math.min(1, x), ig));
  c = c.map(x => x * gain);
  // Past full (the user: as light adds up): the hue held at full, then towards white by how far past full, all white at
  // WHITE_AT × full (0.74.0: (1 − 1/hi) so it whitens quickly at first: Gain 10 on a mid colour almost white).
  const hi = Math.max(...c);
  if (hi > 1) { const t = Math.min(1, (1 - 1 / hi) / (1 - 1 / WHITE_AT)); c = c.map(x => x / hi + (1 - x / hi) * t); }
  c = c.map(x => Math.min(1, Math.max(0, x + lift)));
  return [...c, a, ...rest];   // 0.24.0: the pane weight (texelModel) carried along
}

/**
 * The light past the wall outside the image (Repeat off): Fill, like Slow Doors' glass (edge.lightFilter): the light
 * × Fill's colour, dimmed by its Opacity (1: solid, 0: clear glass of that colour; white at 0: nothing there).
 */
export function fillTransmission(look) {
  // 0.10.2: the light takes Fill's colour by its Opacity: mix(1, colour, o). 0: nothing there (whatever the colour);
  // 1: exactly the colour (black: a solid wall; pure red: only red gets through); between, tinted towards it.
  const o = look.fillOpacity ?? 0;
  return [look.fillR ?? 0, look.fillG ?? 0, look.fillB ?? 0].map(c => 1 - o + o * c);
}

/** One copy of the image in grid squares, on what it's on (lenPx × heightPx; `grid` px a square): fx.js's `size`. */
export function fxSizeOf(look, lenPx, heightPx, grid = 100) {
  const g = grid > 0 ? grid : 100;
  return { w: Math.max(1e-3, Math.abs(look.scaleX ?? 1) * lenPx / g), h: Math.max(1e-3, Math.abs(look.scaleY ?? 1) * heightPx / g) };
}

/** Whether a look has any of fx.js's motions (moving or not: a still Swirl or Ripple still bends the image). */
export const fxOn = look => !!(look?.spin || look?.pulse || (look?.drift && tileMode(look) !== "off") || look?.swirl || look?.swirlSpeed || look?.ripple > 0);
/** Whether it moves (fx.js's fxMoving): the canvas and the card keep drawing it. */
export const fxMovingLook = look => fx.fxMoving(look ?? {});

/**
 * The look at time t (seconds, fx.fxTime's), 0.22.0 on the panel kit's fx.js: Pulse, Spin and Drift (fxMove, once a
 * frame) folded into the placement (Scale, Rotation, Offset), so they cost nothing per pixel; Swirl and Ripple as the
 * warp's uniforms (`fx`, for fxWarp at the one image read), centred on the still image's middle. `still`: no moves
 * (the paused card), the warp at t = 0. `lenPx` / `heightPx`: what the image is on (the wall, or a door's doorway).
 * A Ripple saved before 0.22.0 (rippleOld) gets its old waves: a third of that height long.
 */
export function animatedLook(look, t, { lenPx, heightPx, grid = 100 } = {}, { still = false } = {}) {
  if (!fxOn(look) || !(lenPx > 0) || !(heightPx > 0)) return look;
  let L = look;
  if (L.rippleOld) L = { ...L, rippleSize: Math.min(10, Math.max(0.1, heightPx / (grid > 0 ? grid : 100) / OLD_RIPPLE_WAVES)), rippleOld: false };
  const size = fxSizeOf(L, lenPx, heightPx, grid), tt = still || !Number.isFinite(t) ? 0 : t;
  const out = { ...L };
  if (!still) {
    const map = fx.fxMove(L, tt, size);
    if (map.moving) {
      out.rotation = (((L.rotation ?? 0) + map.angle) % 360 + 540) % 360 - 180;
      out.scaleX = L.scaleX * map.scale; out.scaleY = L.scaleY * map.scale;
      if (map.shift.x || map.shift.y) {
        // Drift: along the image's own axes as Rotation sets them (not Spin), in px, back to shares of the wall.
        const a = map.shift.x * Math.abs(L.scaleX) * lenPx, b = map.shift.y * Math.abs(L.scaleY) * heightPx;
        const r = (L.rotation ?? 0) * Math.PI / 180, c = Math.cos(r), s = Math.sin(r);
        out.offsetX = L.offsetX + (a * c - b * s) / lenPx;
        out.offsetY = L.offsetY + (a * s + b * c) / heightPx;
      }
    }
  }
  if (L.swirl || L.swirlSpeed || L.ripple > 0) {
    // The twist stays on the still image's middle, whatever Spin, Pulse and Drift do.
    const cq = imageQ(out, 0.5 + (L.offsetX ?? 0), 0.5 + (L.offsetY ?? 0));
    out.fx = fx.fxUniforms(L, tt, size, { center: { x: cq[0], y: cq[1] } });
  } else delete out.fx;
  // The view through it (mural-glass-view.js) bends with Ripple's phase, in cycles.
  out.ripplePhase = (L.rippleSpeed * tt) % 1000;
  return out;
}
/**
 * Turn to face the light (0.8.0): the mural turned about its middle, square to the light in plan, so a lone card
 * (a tree) never shows its edge. Its image reads left to right as the light sees it. A light straight above (or on
 * the middle): as it stands. The light's own view only: each light gets its own turned copy.
 */
export function faceLight(m, rig) {
  const cx = (m.ax + m.bx) / 2, cy = (m.ay + m.by) / 2;
  let dx, dy;
  if (rig.kind === "point") { dx = rig.x - cx; dy = rig.y - cy; } else { dx = rig.dx; dy = rig.dy; }
  const d = Math.hypot(dx, dy);
  if (!(d > 1e-6)) return m;
  // Towards the light d; the viewer's right as it looks back at the mural (screen y runs south): (d.y, −d.x).
  const ex = dy / d, ey = -dx / d, h = m.len / 2;
  return { ...m, ax: cx - ex * h, ay: cy - ey * h, bx: cx + ex * h, by: cy + ey * h, ex, ey, nx: -ey, ny: ex };
}

/** Height from the image (0.8.0): how tall a mural `length` long stands with its image unstretched (w × h). */
export const heightFromImage = (length, w, h) => (length > 0 && w > 0 && h > 0 ? length * h / w : null);

/** A lamp at (x, y, z) over a floor at `floor`, reaching `radius` px. z must be above the floor. */
export function pointRig({ x, y, z, floor = 0, radius }) {
  return { kind: "point", x, y, z: Math.max(z, floor + 1), floor, radius };
}

/** Parallel light from `toLight` (screen degrees, 0 = east, 90 = south) at `altitude` degrees. */
export function directionalRig({ toLight, altitude, floor = 0 }) {
  const t = toLight * Math.PI / 180, a = Math.min(89.9, Math.max(0.5, altitude)) * Math.PI / 180;
  return { kind: "directional", dx: Math.cos(t) * Math.cos(a), dy: Math.sin(t) * Math.cos(a), dz: Math.sin(a), floor };
}

/** Does this light's light cross this mural at all? */
/** Does this light's light cross this mural at all (from any point of its bulb)? */
export function relevant(m, rig) {
  rig = muralRig(m, rig);
  if (!(rig?.bulb > 0)) return relevantOne(m, rig);
  return bulbRim(rig).some(r => relevantOne(m, r));
}

/**
 * The bulb's centre and 8 points round its edge (where its shadows reach furthest), half as far again: each bulb
 * point's softened edges reach half a gap further (throughRay), at most as far as a bulb 1.5 × as big (4 points).
 */
function bulbRim(rig) {
  const out = [rig];
  for (let i = 0; i < 8; i++) out.push(rigSample(rig, [1.5 * Math.cos(i * Math.PI / 4), 1.5 * Math.sin(i * Math.PI / 4)]));
  return out;
}

function relevantOne(m, rig) {
  if (!m || !(castTop(m) > rig.floor)) return false;
  if (rig.kind === "directional") return true;
  if (!(castBottom(m) < rig.z)) return false;   // all of it above the lamp: light reaches the floor under it
  return segDist(rig.x, rig.y, m.ax, m.ay, m.bx, m.by) <= rig.radius + m.half;
}

/** The ray from a floor point towards the light: origin O and step V (t from 0 to 1). */
export function rayFrom(m, rig, px, py) {
  const O = [px, py, rig.floor];
  if (rig.kind === "point") return { O, V: [rig.x - px, rig.y - py, rig.z - rig.floor] };
  // Directional: as far along the light as it takes to clear the mural's top.
  const k = (m.top - rig.floor + 1) / Math.max(rig.dz, 1e-3);
  return { O, V: [rig.dx * k, rig.dy * k, rig.dz * k] };
}

/** Clip [lo, hi] to where f0 + t·fv lies within [a, b]. */
function clipLinear(f0, fv, a, b, r) {
  if (Math.abs(fv) < 1e-9) { if (f0 < a || f0 > b) { r.lo = 1; r.hi = 0; } return; }
  const t1 = (a - f0) / fv, t2 = (b - f0) / fv;
  r.lo = Math.max(r.lo, Math.min(t1, t2));
  r.hi = Math.min(r.hi, Math.max(t1, t2));
}

/**
 * One sample's transmission from an image texel [r, g, b, a] (not premultiplied; its colour already graded):
 * 0.19.0: (1 − density) × the colour of the glass (rgb × Tint), the colour counting only outside clear holes.
 */
export function texelTransmission(texel, look = LOOK_DEFAULTS) { return texelModel(texel, look).T; }

/**
 * One texel, every way it's read (0.24.0): { T (the light through it, [r, g, b]), sight (how much sight gets by, 0–1),
 * over (the overlay: what the view past it is multiplied by where it's seen, [r, g, b]), glass (its glass share, 0–1:
 * where Frost and Ripple act on the view) }. `texel`: [r, g, b, a, pane] (colour graded; pane: paneMap's weight, 1 when
 * not given). The shader's wallRead does the same sums.
 * - Glass "none" (as 0.19.0): (1 − d) × the glass's colour (rgb × Tint) on the panes. 0.24.0: the colour counts only
 *   where `pane` says it's a pane, not along the soft rim between a solid and a hole (the user: at Gain 0 "a dark outline
 *   of the bars remains", and fog beyond had "a dark black outline": that rim read as dark glass), and the overlay
 *   dims only by the panes (the rim is the eye shadow's crisp edge, not glass).
 * - "bars": what the image draws (d) is glass in Tint, the rest clear: T = 1 − d (1 − Tint); sight all through.
 * - "gaps": what the image draws is solid, the rest glass in Tint: T = (1 − d) Tint; sight 1 − d.
 */
/** 0.76.0: below this brightest channel a colour's hue fades to white (black tints nothing). */
export const HUE_FLOOR = 0.05;
/** 0.76.0: a colour at full strength (÷ its brightest channel), fading to white towards black. */
export function hueOf(c) {
  const m = Math.max(...c);
  if (m <= 1e-6) return [1, 1, 1];
  const w = Math.min(1, m / HUE_FLOOR);
  return c.map(x => 1 - w + w * x / m);
}

export function texelModel([r, g, b, a, pane = 1], look = LOOK_DEFAULTS) {
  const { d, k } = alphaGrade(a, look), t = paneTint(look), mode = look.glassParts ?? "none";
  const cl = x => Math.min(1, Math.max(0, x)), P = cl(pane);
  if (mode === "bars") {
    const T = t.map(c => cl(1 - d * (1 - c)));
    return { T, sight: 1, over: T, glass: d };
  }
  if (mode === "gaps") return { T: t.map(c => cl((1 - d) * c)), sight: 1 - d, over: t.map(c => cl(c * (1 - P * d))), glass: 1 };
  // 0.63.0 (the user's Nuke mockup: Alpha Gain 0.1 keeps the same colours, only more see-through, and the bars still
  // read darker): Gain fades the whole texel towards clear, colour too. The texel at Gain 1 (dF, kF), then mixed
  // towards clear by f = d ÷ dF (Gain, where Lift is 0): T = 1 − f × (1 − T at Gain 1). A solid: 1 − d, as before.
  const { d: dF, k: kF0 } = alphaGrade(a, { ...look, alphaGain: 1 });
  const f = dF > 1e-6 ? Math.min(1, Math.max(0, d / dF)) : 0, kc = kF0 * P;
  const fade = x => cl(1 - f * (1 - x));
  // 0.76.0 (the user, option C: "white (solid alpha) should block light"): the alpha is how much the mural blocks,
  // the colour only the hue of what gets through: T = (1 − d) × hue × Tint, hue = the colour at full strength (÷ its
  // brightest channel), white where it's black (fading in up to HUE_FLOOR, so near-black doesn't turn noisy). Alpha
  // 1 blocks all; black or white colour leaves a plain grey by the alpha. kc as before (the panes only).
  const hue = hueOf([r, g, b]);
  const T = hue.map((c, i) => fade((1 - dF) * (1 - kc + kc * c * t[i])));
  // 0.48.0 (the user: the light from a window as it is, but more or less hiding for sight): sight's own density
  // (× Sight density) and how much its colour tints the view (Sight tint); the light above as it was.
  // 0.64.0 (the user: Sight density should fade as Gain does): below 1 the texel at Sight density 1 is mixed
  // towards clear (fS); above 1 it is thickened as before.
  const dS = sightDens(d, look), dSF = sightDens(dF, { ...look, sightDensity: Math.max(1, look?.sightDensity ?? 1) });
  const fS = dSF > 1e-6 ? Math.min(1, Math.max(0, dS / dSF)) : 0, fadeS = x => cl(1 - fS * (1 - x));
  const kS = kc * sightTintOf(look) * Math.min(1, dSF / HOLE_ALPHA) / Math.max(1e-6, Math.min(1, dF / HOLE_ALPHA));
  const O = hue.map((c, i) => fadeS((1 - dSF) * (1 - kS + kS * c * t[i])));   // 0.76.0: as the light (option C)
  // 0.77.0 (the user: sight as a painted sheet): the rebuild's view past the mural = what's behind × seen + paint:
  // seen = 1 − the density (uncoloured), paint = the colour itself (not its hue) × the density × Tint × Sight tint.
  const seen = fadeS(1 - dSF), paint = [r, g, b].map((c, i) => cl(fS * dSF * kS * c * t[i]));
  return { T, sight: 1 - dS, over: O.map(c => 1 - P * (1 - c)), glass: 1, seen, paint };
}

/** How much sight gets by a texel (0.19.0): 1 − its density, whatever its colour (the eye shadow, sight runs). 0.24.0: all of it through glass bars. */
export const texelSight = (a, look = LOOK_DEFAULTS) => 1 - sightDens(alphaGrade(a, look).d, look);
/** 0.48.0: sight's density: the graded density × Sight density (0–2), clamped. */
export const sightDens = (d, look) => Math.min(1, Math.max(0, d * (look?.sightDensity ?? 1)));
/** 0.48.0: how much a pane's colour tints the view (0–1). */
export const sightTintOf = look => Math.min(1, Math.max(0, look?.sightTint ?? 1));

/**
 * The pane map (0.24.0): per texel of straight RGBA `data` (w × h), 1 inside a pane (part see-through with its
 * neighbours alike: stained glass), 0 along the soft rim where the image steps from a hole to a solid (its alpha
 * spans most of 0–1 within a texel round it: an anti-aliased edge, not glass), between in between.
 */
export const PANE_RANGE = Object.freeze([0.3, 0.6]);   // before 0.52.0 (any alpha step a rim); kept for reference
/** 0.52.0: a texel round counts as solid for the rim from RIM_SOLID[0] to fully at RIM_SOLID[1] (alpha). */
export const RIM_SOLID = Object.freeze([0.9, 0.98]);
/** 0.61.0: how many texels wide an antialiased edge between a pane and a solid can be taken as edge (bleedColour). */
export const EDGE_PASSES = 3;

/**
 * 0.52.0 (the user: faint light lines along the panes' edges where they meet the lead): read between texels, a
 * pane's edge against the lead blended the pane's colour with the lead's (black, or whatever was drawn there), and
 * the colour's weight fell off towards the solid: a thin line of untinted light. The solid texels next to panes take
 * their neighbouring panes' colour (straight RGBA `data`, w × h, changed in place; alpha kept), spreading up to
 * `reach` texels into the solid: the pane's colour runs up to the lead, darkening only by its alpha. A solid with no
 * pane near (a painting, lead between holes) keeps its own colour.
 */
export function bleedColour(data, w, h, reach = 4) {
  const solid = Math.round(RIM_SOLID[1] * 255), hole = Math.round(HOLE_ALPHA * 255);
  const done = new Uint8Array(w * h), want = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) { const a = data[i * 4 + 3]; if (a >= solid) want[i] = 1; else if (a >= hole) done[i] = 1; }
  // 0.60.0 (the user: black lines along the solid areas' edges with Alpha Gain or Sight density lowered): the
  // antialiased texels between a pane and the lead (alpha between the two, the lead's dark colour mixed in) were
  // read as panes of their own, dark ones: at reduced alpha a dark line. They take the panes' colour too: a texel
  // next to a solid one whose alpha is above a non-solid neighbour's (by more than 0.02) is the edge, not a pane.
  // 0.61.0 (the user: still black lines at low Gain, round the stained glass's circle): the edge can be two or three
  // texels wide (alpha 239, then 153 over a pane at 133): each pass takes the texels next to a solid or an edge one
  // whose alpha is above a lower neighbour's, outwards, up to EDGE_PASSES texels.
  for (let pass = 0; pass < EDGE_PASSES; pass++) {
    let added = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x, a = data[i * 4 + 3];
      if (!done[i] || want[i]) continue;
      let nearSolid = false, lower = false;
      for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) {
        const xx = x + k, yy = y + j;
        if ((!j && !k) || xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
        const ni = yy * w + xx, an = data[ni * 4 + 3];
        if (an >= solid || want[ni] === 2) nearSolid = true; else if (an >= hole && an < a - 5 && !want[ni]) lower = true;
      }
      if (nearSolid && lower) { want[i] = 3; added++; }
    }
    for (let i = 0; i < w * h; i++) if (want[i] === 3) want[i] = 2;
    if (!added) break;
  }
  for (let i = 0; i < w * h; i++) if (want[i] === 2) done[i] = 0;
  for (let step = 0; step < reach; step++) {
    const next = [];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (done[i] || !want[i]) continue;
      let r = 0, g = 0, b = 0, n = 0;
      for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) {
        const xx = x + k, yy = y + j;
        if ((j || k) && xx >= 0 && yy >= 0 && xx < w && yy < h && done[yy * w + xx]) { const o = (yy * w + xx) * 4; r += data[o]; g += data[o + 1]; b += data[o + 2]; n++; }
      }
      if (n) next.push([i, r / n, g / n, b / n]);
    }
    if (!next.length) break;
    for (const [i, r, g, b] of next) { data[i * 4] = Math.round(r); data[i * 4 + 1] = Math.round(g); data[i * 4 + 2] = Math.round(b); done[i] = 1; }
  }
  return data;
}
/**
 * Draw an image (or canvas) into a new canvas of w × h, well filtered (0.24.0, the user: the bars' eye shadow had a
 * "ropy edge"): a browser's one-step downscale of a big picture aliases (a slanted bar's edge comes out stepped, and
 * the eye shadow, magnified, shows it as a rope). Halve in steps, high-quality smoothing, then the last step.
 */
export function drawScaled(img, w, h, doc = globalThis.document) {
  let src = img, sw = img.width, sh = img.height;
  while (sw / 2 >= w * 1.0001 && sh / 2 >= h * 1.0001) {
    const c = doc.createElement("canvas"); c.width = Math.max(1, Math.round(sw / 2)); c.height = Math.max(1, Math.round(sh / 2));
    const g = c.getContext("2d"); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = "high";
    g.drawImage(src, 0, 0, c.width, c.height);
    src = c; sw = c.width; sh = c.height;
  }
  const out = doc.createElement("canvas"); out.width = w; out.height = h;
  const g = out.getContext("2d", { willReadFrequently: true }); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = "high";
  g.drawImage(src, 0, 0, w, h);
  return out;
}

/** The pane map as one more row of the image's texture (its weight in r, g, b; alpha 1): see murals.js imageFor. */
export function paneRow(data, w, h) {
  const P = paneMap(data, w, h), out = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) { const v = Math.round(P[i] * 255); out[i * 4] = out[i * 4 + 1] = out[i * 4 + 2] = v; out[i * 4 + 3] = 255; }
  return out;
}
export function paneMap(data, w, h) {
  const P = new Float32Array(w * h);
  const A = (x, y) => data[(Math.min(h - 1, Math.max(0, y)) * w + Math.min(w - 1, Math.max(0, x))) * 4 + 3];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let lo = 255, hi = 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const v = A(x + i, y + j); if (v < lo) lo = v; if (v > hi) hi = v; }
    // 0.52.0 (the user: faint light lines along the panes' edges, where they meet the lead): a rim only where a hole
    // and a solid meet (both within a texel round it), not any step in alpha: a pane's edge against the lead is still
    // the pane (its colour bled under the lead, bleedColour, so the edge darkens in the pane's colour).
    const holeish = Math.min(1, Math.max(0, (HOLE_ALPHA - lo / 255) / HOLE_ALPHA));
    const solidish = Math.min(1, Math.max(0, (hi / 255 - RIM_SOLID[0]) / (RIM_SOLID[1] - RIM_SOLID[0])));
    P[y * w + x] = 1 - holeish * solidish;
  }
  return P;
}

/**
 * How much light reaches floor point (px, py) past this mural: [r, g, b], 0–1.
 * `sample(u, v)` reads the image (u across it, v down it, 0–1), [r, g, b, a] not premultiplied; the mural's
 * look places and grades it (imageUv, gradeTexel).
 * The shader in mural-render.js does the same sums.
 */
export function transmissionAt(m, rig, px, py, sample, opts = {}) {
  rig = muralRig(m, rig);
  const n = bulbSamples(rig, opts.lightSamples ?? 1);
  if (n === 1) return throughRay(m, rig, px, py, sample, opts, 1);
  const sum = [0, 0, 0];
  let solid = 0;
  for (let i = 0; i < n; i++) {
    const T = throughRay(m, rigSample(rig, bulbOffset(i, n)), px, py, sample, opts, n);
    for (let c = 0; c < 3; c++) sum[c] += T[c] / n;
    solid += T.solid / n;
  }
  return withSolid(sum, solid);
}

/**
 * The light let through, [r, g, b], carrying `.solid` (0.9.0): the share of the light stopped by Fill (a wall's
 * solid part). The mask keeps it in its alpha as 1 − solid / 2, and the light shader shows that share as dark as
 * a wall that stops light, not at Penumbra's shadow darkness.
 */
export function withSolid(T, solid) {
  T.solid = Math.min(1, Math.max(0, solid || 0));
  return T;
}
export const solidAlpha = solid => 1 - 0.5 * solid;

/**
 * Straight RGBA from blurred copy `lod` (fractional: between two copies, mixed premultiplied), and (0.32.0) how much
 * it may count as a pane: the image's own sharp alpha there (blurPaneW). A blurred reading where a solid meets a hole
 * is part-alpha in the solid's colour, and read as a dark pane it darkened every soft edge (the user's dark lines).
 */
function blurred(blur, u, v, lod, levels, invert = false) {
  const l = Math.min(levels - 1, Math.max(0, lod)), k0 = Math.floor(l), k1 = Math.min(levels - 1, k0 + 1), f = l - k0;
  const a = blur(u, v, k0), b = f > 0 ? blur(u, v, k1) : a;
  const A = a[3] * (1 - f) + b[3] * f;
  const rgb = [0, 1, 2].map(c => (A > 1e-4 ? (a[c] * a[3] * (1 - f) + b[c] * b[3] * f) / A : 0));
  return [...rgb, A, blurPaneW(blur(u, v, 0)[3], invert)];
}

/** Whether colour may count at a sharp alpha (texelModel's rule: not a clear hole, not a solid). */
export const blurPaneW = (a, invert = false) => {
  const g = invert ? 1 - a : a;
  return Math.min(1, Math.max(0, Math.min(g / HOLE_ALPHA, (1 - g) / SOLID_EDGE)));
};

/** A box filter's share of an edge `inside` px inside it, `width` wide (0 wide: a hard edge). */
const ramp = (inside, width) => (width > 0 ? Math.min(1, Math.max(0, 0.5 + inside / width)) : inside >= 0 ? 1 : 0);

/*
 * Seams (0.12.0). A door's pieces (its leaves, the wall above and below its doorway) are drawn one by one, and
 * the mask multiplies what each lets through. Each averages its light over the bulb on its own, so at a seam,
 * with half the bulb's rays stopped by the doorway and the other half by the wall above, ½ × ½ = ¼ of the light
 * came through: a thin strip, wider with a bigger bulb. Pieces on one wall line can't both stop the same ray
 * (it crosses that line once), so what they stop adds up, as Penumbra's Soft Shadows adds walls: a line group's
 * light is 1 − Σ (1 − T), its Fill share Σ solid, and the group then multiplies into the mask as one.
 */

/** Pieces on one line (the same wall line and thickness, within `tol` px): [[index…]…], groups of two or more. */
export function lineGroups(ms, tol = 0.5) {
  const seen = new Set(), out = [];
  ms.forEach((A, i) => {
    if (!A || seen.has(i)) return;
    const g = [i];
    ms.forEach((B, k) => {
      if (k <= i || !B || seen.has(k) || Math.abs((A.half ?? 0) - (B.half ?? 0)) > tol) return;
      const off = (x, y) => (x - A.ax) * A.nx + (y - A.ay) * A.ny;
      if (Math.abs(off(B.ax, B.ay)) <= tol && Math.abs(off(B.bx, B.by)) <= tol) g.push(k);
    });
    if (g.length > 1) { g.forEach(k => seen.add(k)); out.push(g); }
  });
  return out;
}

/** A line group's light at a floor point: 1 − Σ (1 − T) per channel, its Fill share Σ solid (each 0–1). */
export function groupTransmission(ms, rig, px, py, sample, opts = {}) {
  const occ = [0, 0, 0];
  let solid = 0;
  for (const m of ms) {
    const T = transmissionAt(m, rig, px, py, typeof sample === "function" ? sample : sample.get(m), opts);
    for (let c = 0; c < 3; c++) occ[c] += 1 - T[c];
    solid += T.solid;
  }
  return withSolid(occ.map(o => Math.max(0, 1 - o)), solid);
}

/**
 * The light let through along one ray (one bulb point, of `n`). With a bulb, every edge this ray sees (the wall's
 * ends, top and bottom, and the image's edge against Fill) is softened over `gap`, the space between neighbouring
 * bulb points' crossings, and the image is read blurred by as much: n rays then blend into one smooth penumbra.
 */
function throughRay(m, rig, px, py, sample, { texW = 256, texH = 256, maxSteps = MAX_SAMPLES, levels = 1, blur = null, blurLevels = BLUR_LEVELS, eye = false } = {}, n = 1) {
  let { O, V } = rayFrom(m, rig, px, py);
  let rx = O[0] - m.ax, ry = O[1] - m.ay;
  let d0 = rx * m.nx + ry * m.ny, dv = V[0] * m.nx + V[1] * m.ny;
  // Soft edges at the wall's line (0.14.2): within the soft width on the light's side (its ray doesn't cross the
  // wall), read as the mirror point behind it, faded from full at the line to nothing (0.14.3): the step across the line
  // becomes a ramp, wider than the mask's texels (it showed as a jagged line where the shadow starts).
  const dist = Math.abs(d0) - m.half;
  const crosses = Math.abs(dv) > 1e-9 && -d0 / dv >= 0 && -d0 / dv <= 1;
  const front = m.soft > 0 && !crosses && dist < softFront(m);
  if (front) {
    O = [O[0] - 2 * d0 * m.nx, O[1] - 2 * d0 * m.ny, O[2]];
    if (rig.kind === "point") V = [V[0] + 2 * d0 * m.nx, V[1] + 2 * d0 * m.ny, V[2]];
    rx = O[0] - m.ax; ry = O[1] - m.ay;
    d0 = rx * m.nx + ry * m.ny; dv = V[0] * m.nx + V[1] * m.ny;
  }
  const tw = Math.abs(dv) > 1e-9 ? Math.min(1, Math.max(0, -d0 / dv)) : 0.5, vLen = Math.hypot(...V);
  // The softening on the wall: a bulb's gap between its points' rays, or Frost's spread over the way from the wall
  // to this floor point (0.12.0), whichever is wider.
  const gap = Math.max(bulbGap(rig, n, tw, vLen), frostWidth(m.look, tw * vLen));
  // Soft edges (0.13.3): EDGE_SOFT on the floor is this much on the wall (a lamp: less nearer the floor point).
  const es = m.soft > 0 ? m.soft * (rig.kind === "point" ? Math.max(0, 1 - tw) : 1) : 0;
  const [wA, sA] = edgeSoft(m.softA, es, gap), [wB, sB] = edgeSoft(m.softB, es, gap), [wZ, sZ] = edgeSoft(m.softZ, es, gap);
  const cb = castBottom(m), ct = castTop(m);
  const r = { lo: 0, hi: 1 };
  clipLinear(O[2], V[2], cb - sZ - wZ / 2, ct + sZ + wZ / 2, r);
  const ve = V[0] * m.ex + V[1] * m.ey;
  clipLinear(rx * m.ex + ry * m.ey, ve, -sA - wA / 2, m.len + sB + wB / 2, r);
  const thin = m.half < 1e-3;
  if (thin) {
    if (Math.abs(dv) < 1e-9) return withSolid([1, 1, 1], 0);
    const tc = -d0 / dv;
    if (tc < r.lo || tc > r.hi) return withSolid([1, 1, 1], 0);
    r.lo = r.hi = tc;
  } else clipLinear(d0, dv, -m.half, m.half, r);
  if (r.hi < r.lo) return withSolid([1, 1, 1], 0);
  const look = m.look ?? LOOK_DEFAULTS;
  const span = r.hi - r.lo, ns = thin ? 1 : steps(m, look, span, ve, V[2], texW, texH, stepsPerSample(maxSteps, n));
  // The thickened copy that keeps each step from jumping over a feature (`sample(u, v, level)`).
  const level = thin ? 0 : levelFor(texelsCrossed(m, look, span, ve, V[2], texW, texH) / ns, levels);
  const lod = gapLod(m, look, gap, texW, texH);
  const read = (u, v) => (blur && lod > 0 && lod >= level ? blurred(blur, u, v, lod, blurLevels, !!look.alphaInvert) : sample(u, v, level));
  const gapU = gap * Math.abs((m.u1 ?? 1) - (m.u0 ?? 0)) / m.len, gapV = gap / (m.top - m.bottom);
  // A solid: the image pushed straight through the thickness. The light through it is the least that gets
  // past any step (a solid feature anywhere on the way stops it: crisp, one continuous shadow), darkened
  // further only for a path longer than the thickness (end on): (min T)^(max(1, path in plan ÷ thickness)).
  const k = thin ? 1 : Math.max(1, span * Math.hypot(V[0], V[1]) / (2 * m.half));
  const least = [1, 1, 1], out = { fill: 0 };
  let solid = 0;
  for (let i = 0; i < ns; i++) {
    const t = r.lo + span * (i + 0.5) / ns;
    const x = O[0] + t * V[0], y = O[1] + t * V[1], z = O[2] + t * V[2];
    const al = (x - m.ax) * m.ex + (y - m.ay) * m.ey;
    // How much of the wall's box this ray's share of the bulb sees here (1 well inside; a hard edge with no bulb).
    const cov = Math.min(ramp(al + sA, wA), ramp(m.len - al + sB, wB)) * ramp(Math.min(z - cb, ct - z) + sZ, wZ);
    if (!(cov > 0)) continue;
    const u = pieceU(m, Math.min(1, Math.max(0, al / m.len))), v = (m.top - Math.min(ct, Math.max(cb, z))) / (m.top - m.bottom);
    const T0 = wallTexel(look, u, v, m.sway ?? 0, gapU, gapV, read, { solid: m.solid, out, eye });
    for (let c = 0; c < 3; c++) least[c] = Math.min(least[c], 1 - cov * (1 - T0[c]));
    // The share stopped by Fill (0.9.0): stops light as a wall does, whatever Penumbra's shadow darkness.
    // 0.64.0 (the user: Alpha Lift 1 lets no light by, as a wall): where the image itself lets nothing by, wall too.
    const mx = Math.max(T0[0], T0[1], T0[2]), sm = Math.min(1, Math.max(0, mx / 0.03)), lets = sm * sm * (3 - 2 * sm);
    solid = Math.max(solid, cov * Math.max(out.fill * (look.fillOpacity ?? 0), eye ? 0 : 1 - lets));
  }
  // Soft edges (0.13.3): right behind the wall the light fades in over the soft width.
  // 0.14.3: full on the line and behind it, down to nothing the soft width on the light's side (front).
  const fl = edgeFade(m, dist, front);
  return withSolid(least.map(v => 1 - fl * (1 - Math.max(0, v) ** k)), solid * fl);
}

/**
 * The fade at the wall's line (0.14.3): full on it and behind it, down to nothing the soft width in front (the light's
 * side). Centred on the line (0.14.2), two shadows meeting there (the light's and the eye's) were both half there on
 * it: a lit, half-seen strip. Each now fades only where the other is full.
 */
export const edgeFade = (m, dist, front) => (m.soft > 0 ? (front ? Math.min(1, Math.max(0, 1 - dist / softFront(m))) : 1) : 1);

/**
 * How far that fade reaches in front of the line (0.15.0): a light's only a quarter of the soft width (all of it
 * left a thin "cap" past the wall's line with no eye shadow over it: the user), enough against the mask's
 * staircase; the eye shadow's all of it (`m.softFront`), onto the viewer's side, to hide the seam.
 */
export const LIGHT_FRONT = 0.25;
export const softFront = m => (m.softFront > 0 ? m.softFront : m.soft * LIGHT_FRONT);

/** An edge's softening: [width, how far its middle sits outside the edge]. Free and wider than the gap: outward. */
export const edgeSoft = (free, es, gap) => (free && es > gap ? [es, (es - gap) / 2] : [gap, 0]);

/**
 * The light through the wall at (u, v) (a share of it): the image (placed, graded) and, Repeat off, Fill round
 * it. With a bulb the image's edge against Fill is softened over gapU / gapV (shares of the wall).
 */
export function wallTexel(look, u, v, sway, gapU, gapV, read, { solid = false, out = null, eye = false } = {}) {
  const mode = tileMode(look), tiles = mode !== "off";
  const fill = tiles && !solid ? [1, 1, 1] : fillTransmission(look);
  if (solid) { if (out) out.fill = 1; return eye ? Array(3).fill(Math.max(...fill)) : fill; }
  // 0.22.0: Swirl and Ripple (fx.js's warp) bend where it reads the image, and Ripple shimmers the light. 0.38.0 (the
  // user: Swirl bent the light's shadow but not sight's): sight reads the bent image too; the shimmer stays the light's. Tint is in the texel (0.19.0). 0.23.0 (kit 1.9.0): Swirl speed turns the vortex, a
  // second reading mixed in (the shader's wallRead, twice in a loop).
  let q = imageQ(look, u, v, sway), k = 1, q2 = null, mix = 0;
  if (look.fx) {
    const w = fx.fxWarpU({ x: q[0], y: q[1] }, look.fx);
    q = [w.x, w.y]; k = w.k;
    if (w.flow) { q2 = [w.x2, w.y2]; mix = Math.min(1, Math.max(0, w.mix)); }
  }
  const one = (q, o) => wallRead(look, q, mode, fill, gapU, gapV, read, eye, o);
  let T;
  if (!q2 || mix <= 0) T = one(q, out);
  else if (mix >= 1) T = one(q2, out);
  else {
    const oa = {}, ob = {}, a = one(q, oa), b = one(q2, ob);
    T = a.map((c, i) => c + (b[i] - c) * mix);
    if (out) out.fill = oa.fill + (ob.fill - oa.fill) * mix;
  }
  return !eye && k !== 1 ? T.map(c => c * k) : T;
}

/** One reading of the image at q (after the warp, before Tile): the shader's wallRead. */
function wallRead(look, q, mode, fill, gapU, gapV, read, eye, out) {
  q = [q[0], q[1]];
  let cov = 1;
  if (mode !== "off") { const t = fx.fxTile({ x: q[0], y: q[1] }, mode); q = [t.x, t.y]; }
  else {
    // The image's share here: how far inside its rect, in shares of the wall, over the gap.
    for (let i = 0; i < 2; i++) {
      const s = Math.abs(i ? look.scaleY : look.scaleX), inside = Math.min(q[i], 1 - q[i]) * s;
      // 0.34.0: blending into Fill from the image's edge outwards only (the shader's note).
      const g = i ? gapV : gapU;
      cov *= ramp(inside + g / 2, g);
      q[i] = Math.min(1, Math.max(0, q[i]));
    }
  }
  if (out) out.fill = mode !== "off" ? 0 : 1 - cov;
  if (look.scaleX < 0) q[0] = 1 - q[0];
  if (look.scaleY < 0) q[1] = 1 - q[1];
  if (eye) {
    // Sight (0.19.0): 1 − the density, whatever the colour (the glass's colour tints what's seen, it doesn't hide it).
    // Fill: its brightest channel.
    const fg = Math.max(...fill);
    if (!(cov > 0)) return [fg, fg, fg];
    const gi = texelSight(read(q[0], q[1])[3], look), gv = cov >= 1 ? gi : fg + (gi - fg) * cov;
    return [gv, gv, gv];
  }
  if (!(cov > 0)) return fill;
  const img = texelTransmission(gradeTexel(read(q[0], q[1]), look), look);
  return cov >= 1 ? img : img.map((c, i) => fill[i] + (c - fill[i]) * cov);
}

/** The eye shadow's edge (0.15.0): the image's alpha from here (seen) to here (its paint), smoothed. */
export const EYE_EDGE = Object.freeze([0.35, 0.65]);

/**
 * The gap between neighbouring bulb points' rays where they cross the wall (world px; 0 with no bulb or one
 * point): a bulb point moved by d moves the crossing by t·d (a lamp; t the share of the way to it) or t·|V|·tan
 * (a directional light); n points spread over the disc leave about 2 × that ÷ √n between them.
 */
export function bulbGap(rig, n, t, vLen) {
  if (!(n > 1) || !(rig.bulb > 0)) return 0;
  return 2 * t * (rig.kind === "point" ? rig.bulb : vLen * rig.bulb) / Math.sqrt(n);
}

/** Frost's softening on the wall (px) for light landing `dist` px from where it crossed it (0.12.0). */
/** 0.68.0 (the user: Frost should blur what's seen through the wall, never the light): Frost no longer spreads the light. */
export const FROST_LIGHT = false;
export const frostWidth = (look, dist) => (FROST_LIGHT && look?.frost > 0 ? FROST_TAN * look.frost * dist : 0);

/** Which blurred copy fills that gap (0 = the image): the gap in image texels, as a power of 2. */
export function gapLod(m, look, gap, texW, texH) {
  if (!(gap > 0)) return 0;
  const su = gap / m.len * Math.abs((m.u1 ?? 1) - (m.u0 ?? 0)) * texW / Math.abs(look.scaleX);
  const sv = gap / (m.top - m.bottom) * texH / Math.abs(look.scaleY);
  return Math.log2(Math.max(1, su, sv));
}

/**
 * How many steps a ray takes through a thick mural: one and a half per image texel its path crosses inside
 * (along the wall and up it, through Scale), at least 2, at most maxSteps (Quality; never past MAX_SAMPLES). A steep or long path, or an
 * image stretched small, gets more.
 */
export function steps(m, look, span, ve, vz, texW, texH, maxSteps = MAX_SAMPLES) {
  return Math.min(Math.min(MAX_SAMPLES, maxSteps), Math.max(2, Math.ceil(texelsCrossed(m, look, span, ve, vz, texW, texH) * STEPS_PER_TEXEL) + 1));
}

/** The heights that cast (the image's, cut to its clip); murals made before 0.5.1 cast their whole height. */
export const castBottom = m => m.castBottom ?? m.bottom;
export const castTop = m => m.castTop ?? m.top;

/** Where along the whole image (0–1) a point along this piece (0–1) falls: its slice [u0, u1]. */
export const pieceU = (m, t) => (m.u0 ?? 0) + ((m.u1 ?? 1) - (m.u0 ?? 0)) * t;

/** How many image texels a path through the mural crosses (the most of along the wall and up it). */
export function texelsCrossed(m, look, span, ve, vz, texW, texH) {
  const du = Math.abs(span * ve) / m.len * Math.abs((m.u1 ?? 1) - (m.u0 ?? 0)) * texW / Math.abs(look.scaleX);
  const dv = Math.abs(span * vz) / (m.top - m.bottom) * texH / Math.abs(look.scaleY);
  return Math.max(du, dv);
}

/**
 * Where this mural's shadow can fall from this light: a convex polygon (flat
 * [x, y, …], world px), a little larger than needed, or null for "anywhere
 * in reach" (a lamp inside the mural, or with it all round).
 */
export function footprint(m, rig) {
  rig = muralRig(m, rig);
  // Frost (0.12.0): its soft edges reach past the hard shadow by half its widest spread: as a mural that much
  // longer and taller (a lamp: spread over its reach; directional: over the shadow's length).
  {
    let pad = 0;
    if (m?.look?.frost > 0) {
      const reach = rig.kind === "point" ? rig.radius : (castTop(m) - rig.floor) / Math.max(rig.dz ?? 1, 0.05);
      pad = frostWidth(m.look, reach) / 2;
    }
    // Soft edges (0.13.3): a free edge fades out past itself by up to EDGE_SOFT's width.
    if (m?.soft > 0 && (m.softA || m.softB || m.softZ)) pad += m.soft;
    if (pad > 0) m = { ...m, ax: m.ax - m.ex * pad, ay: m.ay - m.ey * pad, bx: m.bx + m.ex * pad, by: m.by + m.ey * pad, len: m.len + 2 * pad, castBottom: castBottom(m) - pad, bottom: m.bottom - pad, castTop: castTop(m) + pad, top: m.top + pad };
  }
  if (!(rig?.bulb > 0)) return footprintOne(m, rig);
  // A bulb: every point of it casts; the hull of the centre's and the edge's footprints holds them all.
  const pts = [];
  for (const r of bulbRim(rig)) {
    const f = footprintOne(m, r);
    if (!f) return null;
    for (let i = 0; i < f.length; i += 2) pts.push([f[i], f[i + 1]]);
  }
  return grow(hull(pts), 2);
}

function footprintOne(m, rig) {
  const zs = [Math.max(castBottom(m), rig.floor), castTop(m)];
  const offs = m.half > 0 ? [-m.half, m.half] : [0];
  const corners = [];
  for (const o of offs) for (const [x, y] of [[m.ax, m.ay], [m.bx, m.by]]) for (const z of zs) corners.push([x + o * m.nx, y + o * m.ny, z]);
  const pts = corners.map(([x, y]) => [x, y]);
  // 0.14.2: the fade at the wall's line reaches the soft width onto the light's side (either side, as it may be).
  if (m.soft > 0) for (const o of [-(m.half + m.soft), m.half + m.soft]) for (const [x, y] of [[m.ax, m.ay], [m.bx, m.by]]) pts.push([x + o * m.nx, y + o * m.ny]);
  if (rig.kind === "directional") {
    const hx = rig.dx / rig.dz, hy = rig.dy / rig.dz;
    for (const [x, y, z] of corners) pts.push([x - (z - rig.floor) * hx, y - (z - rig.floor) * hy]);
    return grow(hull(pts), 2);
  }
  // A lamp inside the mural's box (in plan): its shadow goes every way.
  const lx = rig.x - m.ax, ly = rig.y - m.ay, along = lx * m.ex + ly * m.ey, across = lx * m.nx + ly * m.ny;
  if (along >= -1 && along <= m.len + 1 && Math.abs(across) <= m.half + 1) return null;
  const far = rig.radius * 1.05, h = rig.z - rig.floor;
  let clamped = false;
  for (const [x, y, z] of corners) {
    const dx = x - rig.x, dy = y - rig.y, d = Math.hypot(dx, dy);
    if (!(d > 1e-6)) return null;
    let s = z < rig.z - 1e-6 ? h / (rig.z - z) : Infinity;
    if (s * d > far) { s = far / d; clamped = true; }
    pts.push([rig.x + s * dx, rig.y + s * dy]);
  }
  if (clamped) {
    // The far side follows the light's edge: arc points (every 10°) between the corners' outermost directions.
    const mid = Math.atan2((m.ay + m.by) / 2 - rig.y, (m.ax + m.bx) / 2 - rig.x);
    let lo = Infinity, hi = -Infinity;
    for (const [x, y] of corners) {
      let a = Math.atan2(y - rig.y, x - rig.x) - mid;
      a = Math.atan2(Math.sin(a), Math.cos(a));
      lo = Math.min(lo, a); hi = Math.max(hi, a);
    }
    if (hi - lo >= Math.PI - 0.01) return null;
    const steps = Math.max(1, Math.ceil((hi - lo) / (Math.PI / 18)));
    for (let i = 0; i <= steps; i++) {
      const a = mid + lo + (hi - lo) * i / steps;
      pts.push([rig.x + far * Math.cos(a), rig.y + far * Math.sin(a)]);
    }
  }
  return grow(hull(pts), 2);
}

/** Convex hull (monotone chain), flat [x, y, …], counter-clockwise in screen terms. */
export function hull(points) {
  const p = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p.flat();
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower = [], upper = [];
  for (const q of p) { while (lower.length >= 2 && cross(lower.at(-2), lower.at(-1), q) <= 0) lower.pop(); lower.push(q); }
  for (const q of p.reverse()) { while (upper.length >= 2 && cross(upper.at(-2), upper.at(-1), q) <= 0) upper.pop(); upper.push(q); }
  return lower.slice(0, -1).concat(upper.slice(0, -1)).flat();
}

/** A convex polygon pushed out by `by` px from its centre (cheap padding). */
function grow(flat, by) {
  const n = flat.length / 2;
  if (n < 3) return flat;
  let cx = 0, cy = 0;
  for (let i = 0; i < flat.length; i += 2) { cx += flat[i]; cy += flat[i + 1]; }
  cx /= n; cy /= n;
  const out = [];
  for (let i = 0; i < flat.length; i += 2) {
    const dx = flat[i] - cx, dy = flat[i + 1] - cy, d = Math.hypot(dx, dy) || 1;
    out.push(flat[i] + by * dx / d, flat[i + 1] + by * dy / d);
  }
  return out;
}

/** Is (x, y) inside a convex polygon (flat, either winding)? */
export function insideConvex(flat, x, y) {
  let sign = 0;
  for (let i = 0, j = flat.length - 2; i < flat.length; j = i, i += 2) {
    const c = (flat[i] - flat[j]) * (y - flat[j + 1]) - (flat[i + 1] - flat[j + 1]) * (x - flat[j]);
    if (Math.abs(c) < 1e-9) continue;
    const s = Math.sign(c);
    if (sign && s !== sign) return false;
    sign = s;
  }
  return true;
}

/**
 * The mask's world rect and size for a set of footprints (null = the whole
 * bound), within `bound` [x, y, w, h]: on a grid of `texel` px (at least
 * minTexel, doubled until the longest side fits maxSide), so a light that
 * moves a little keeps its texels where they were. Null if nothing's inside.
 */
export function maskLayout(footprints, bound, { minTexel = 2, maxSide = 1024, step = 2 } = {}) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const f of footprints) {
    if (f === null) { x0 = bound[0]; y0 = bound[1]; x1 = bound[0] + bound[2]; y1 = bound[1] + bound[3]; break; }
    for (let i = 0; i < f.length; i += 2) { x0 = Math.min(x0, f[i]); x1 = Math.max(x1, f[i]); y0 = Math.min(y0, f[i + 1]); y1 = Math.max(y1, f[i + 1]); }
  }
  x0 = Math.max(x0, bound[0]); y0 = Math.max(y0, bound[1]);
  x1 = Math.min(x1, bound[0] + bound[2]); y1 = Math.min(y1, bound[1] + bound[3]);
  if (!(x1 > x0 && y1 > y0)) return null;
  let texel = minTexel;
  while (Math.max(x1 - x0, y1 - y0) / texel > maxSide) texel *= step;
  const gx0 = Math.floor(x0 / texel) * texel, gy0 = Math.floor(y0 / texel) * texel;
  const tw = Math.max(1, Math.ceil((x1 - gx0) / texel)), th = Math.max(1, Math.ceil((y1 - gy0) / texel));
  return { rect: [gx0, gy0, tw * texel, th * texel], tw, th, texel };
}

/**
 * A directional light's mask bound (0.17.1): the view (world px, [x, y, w, h]), snapped outward to steps of an
 * eighth of its long side (a power of two), so a small pan keeps the same rect (and the mask isn't drawn
 * again), within the scene. No view: the scene. Nothing of the scene in view: null.
 */
export function viewBound(view, scene) {
  if (!view || !(view[2] > 0) || !(view[3] > 0)) return scene;
  const cell = 2 ** Math.ceil(Math.log2(Math.max(view[2], view[3]) / 8));
  const x0 = Math.max(scene[0], Math.floor(view[0] / cell) * cell), y0 = Math.max(scene[1], Math.floor(view[1] / cell) * cell);
  const x1 = Math.min(scene[0] + scene[2], Math.ceil((view[0] + view[2]) / cell) * cell);
  const y1 = Math.min(scene[1] + scene[3], Math.ceil((view[1] + view[3]) / cell) * cell);
  return x1 > x0 && y1 > y0 ? [x0, y0, x1 - x0, y1 - y0] : null;
}

/** Distance from (px, py) to the segment a–b. */
export function segDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy;
  const t = L2 > 0 ? Math.min(1, Math.max(0, ((px - ax) * dx + (py - ay) * dy) / L2)) : 0;
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
}

/**
 * A core door's leaves at rest, closed or open: [{ segment: [ax, ay, bx, by], u: [u0, u1] }] (0.6.0). Slow Doors'
 * own leaf layout (its edges follow it, and it matches core's door pictures), given by Slow Doors 1.44.1 for doors
 * without it; equal to Slow Doors' own in 180 combinations of type, double, direction, strength and state.
 * u: the slice of the door image the leaf carries; empty when slid into the wall (skip it). Ascend / Descend:
 * one leaf along the wall; open, its bottom / top shift by the door's height (coreDoorHeights).
 * `wall`: { c, ds, animation }; `OPEN`: CONST.WALL_DOOR_STATES.OPEN.
 */
export function coreDoorLeaves(wall, OPEN = 1) {
  const [x1, y1, x2, y2] = wall.c;
  const a = wall.animation ?? {};
  const type = a.type === "ascend" || a.type === "descend" ? "slide" : (a.type || "swing");
  const s = a.strength ?? 1, dir = Number(a.direction ?? 1), rev = dir === 2 || dir === -1;
  const t = Number(wall.ds) === OPEN ? 1 : 0;
  const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
  const turn = (px, py, cx, cy, ang) => [cx + (px - cx) * Math.cos(ang) - (py - cy) * Math.sin(ang), cy + (px - cx) * Math.sin(ang) + (py - cy) * Math.cos(ang)];
  const ang = (Math.PI / 2) * s * t;
  // Ascend / Descend: the leaf stays along the wall; it moves up or down (coreDoorHeights).
  if (a.type === "ascend" || a.type === "descend") return [{ segment: [x1, y1, x2, y2], u: [0, 1] }];
  if (!a.double) {
    if (type === "swing") return [{ segment: [x1, y1, ...turn(x2, y2, x1, y1, rev ? -ang : ang)], u: [0, 1] }];
    if (type === "swivel") return [{ segment: [...turn(x1, y1, mx, my, ang * dir), ...turn(x2, y2, mx, my, ang * dir)], u: [0, 1] }];
    if (type === "slide") {
      const f = t * s, shown = Math.min(Math.max(f, 0), 1);
      return rev ? [{ segment: [x1 + f * (x2 - x1), y1 + f * (y2 - y1), x2, y2], u: [0, 1 - shown] }]
                 : [{ segment: [x1, y1, x2 + f * (x1 - x2), y2 + f * (y1 - y2)], u: [shown, 1] }];
    }
    return [{ segment: [x1, y1, x2, y2], u: [0, 1] }];
  }
  if (type === "swing") {
    const A = rev ? -ang : ang, B = rev ? ang : -ang;
    return [{ segment: [x1, y1, ...turn(mx, my, x1, y1, A)], u: [0, 0.5] }, { segment: [...turn(mx, my, x2, y2, B), x2, y2], u: [0.5, 1] }];
  }
  if (type === "swivel") {
    const g = ang * dir, ax = (x1 + mx) / 2, ay = (y1 + my) / 2, bx = (mx + x2) / 2, by = (my + y2) / 2;
    return [{ segment: [...turn(x1, y1, ax, ay, g), ...turn(mx, my, ax, ay, g)], u: [0, 0.5] },
            { segment: [...turn(mx, my, bx, by, -g), ...turn(x2, y2, bx, by, -g)], u: [0.5, 1] }];
  }
  if (type === "slide") {
    const f = t * s, shown = Math.min(Math.max(f, 0), 1) * 0.5;
    return [{ segment: [x1, y1, mx + f * (x1 - mx), my + f * (y1 - my)], u: [shown, 0.5] },
            { segment: [mx + f * (x2 - mx), my + f * (y2 - my), x2, y2], u: [0.5, 1 - shown] }];
  }
  return [{ segment: [x1, y1, x2, y2], u: [0, 1] }];
}

/** An open core Ascend / Descend door's leaf heights: raised or sunk by the door's height ({ bottom, top }, or null). */
export function coreDoorHeights(wall, bottom, top, OPEN = 1) {
  const type = wall.animation?.type;
  if (Number(wall.ds) !== OPEN || (type !== "ascend" && type !== "descend")) return null;
  const h = (top - bottom) * (wall.animation?.strength ?? 1);
  return type === "ascend" ? { bottom: bottom + h, top: top + h } : { bottom: bottom - h, top: top - h };
}

/** Does this piece carry any of the image (a leaf slid into the wall carries none)? */
export const carriesImage = p => Array.isArray(p?.u) && p.u.length >= 2 && p.u.every(Number.isFinite) && Math.abs(p.u[1] - p.u[0]) > 1e-4;

/* -------------------------------------------- */
/*  Sight from the image (0.12.0)               */
/* -------------------------------------------- */

/*
 * A window in a mural is a window for vision. Foundry's sight is flat (an edge blocks or it doesn't), so the
 * mural is read along one row: the viewer's eye level on the wall. Where the wall lets enough through there, sight
 * passes; where it lets some through, it's Limited (sight passes one, not two); elsewhere it blocks. Only the image
 * decides, never Quality (shared rule 1). Small details are evened out first, so a fine mesh reads as one
 * see-through-ish screen and a lead line or a thin mullion doesn't cut a window in two:
 * - the row is averaged over ±eyeBand grid squares up and down (eyes aren't a point), and along over `smooth`;
 * - what's seen through a texel is 1 − its density (0.19.0: the alpha grade; its colours tint the view, they don't
 *   hide it), and through Fill its brightest channel;
 * - open from SIGHT.open, Limited from SIGHT.limited;
 * - a run (opening or solid stretch) narrower than minRun grid squares joins its neighbours.
 * Eye level above the wall's top or below its bottom: the whole wall is open (seen over or under).
 */
export const SIGHT = Object.freeze({ open: 0.4, limited: 0.15, eyeBand: 0.15, smooth: 0.2, minRun: 0.25 });

/** How much the wall lets sight through along row `v` (0 top – 1 bottom of the image's band): one value per column. */
export function sightProfile(look, read, { columns = 64, v = 0.5, vBand = 0, solid = false } = {}) {
  const out = new Float32Array(columns);
  // 0.19.0: sight is 1 − the density (the eye texel), whatever the colour.
  if (!(v >= 0 && v <= 1)) return out.fill(1);
  const rows = vBand > 0 ? [-1, -0.5, 0, 0.5, 1].map(k => Math.min(1, Math.max(0, v + k * vBand))) : [v];
  for (let i = 0; i < columns; i++) {
    const u = (i + 0.5) / columns;
    let s = 0;
    for (const vv of rows) s += wallTexel(look, u, vv, 0, 0, 0, read, { solid, eye: true })[0];
    out[i] = s / rows.length;
  }
  return out;
}

/**
 * The profile as runs along the wall: [{ from, to (shares 0–1), kind: "open" | "limited" | "block" }], in order,
 * covering the wall. `lenUnits`: the wall's length in grid squares (for `smooth` and `minRun`).
 */
export function sightRuns(profile, lenUnits, { open = SIGHT.open, limited = SIGHT.limited, smooth = SIGHT.smooth, minRun = SIGHT.minRun } = {}) {
  const n = profile.length;
  if (!n) return [];
  const per = lenUnits > 0 ? n / lenUnits : n;   // columns per grid square
  const r = Math.max(0, Math.round(smooth * per / 2));
  const kinds = [];
  for (let i = 0; i < n; i++) {
    let s = 0, c = 0;
    for (let k = Math.max(0, i - r); k <= Math.min(n - 1, i + r); k++) { s += profile[k]; c++; }
    const m = s / c;
    kinds.push(m >= open ? "open" : m >= limited ? "limited" : "block");
  }
  let runs = [];
  for (let i = 0; i < n; i++) {
    if (runs.length && runs.at(-1).kind === kinds[i]) runs.at(-1).to = i + 1;
    else runs.push({ from: i, to: i + 1, kind: kinds[i] });
  }
  // Narrow runs join a neighbour (the wider one; for a gap between two of the same kind, that kind), narrowest first.
  const least = Math.max(1, minRun * per);
  for (;;) {
    let k = -1;
    runs.forEach((x, i) => { if (runs.length > 1 && x.to - x.from < least && (k < 0 || x.to - x.from < runs[k].to - runs[k].from)) k = i; });
    if (k < 0) break;
    const L = runs[k - 1], R = runs[k + 1];
    const into = !L ? R : !R ? L : L.kind === R.kind ? L : (L.to - L.from >= R.to - R.from ? L : R);
    runs[k].kind = into.kind;
    const merged = [];
    for (const x of runs) { if (merged.length && merged.at(-1).kind === x.kind) merged.at(-1).to = x.to; else merged.push({ ...x }); }
    runs = merged;
  }
  return runs.map(x => ({ from: x.from / n, to: x.to / n, kind: x.kind }));
}

/** Eye level (scene units, absolute) as a row of the wall: 0 at its top, 1 at its bottom (outside: over / under it). */
export const eyeRow = (eye, bottom, top) => (top > bottom ? (top - eye) / (top - bottom) : -1);

/** A straight-RGBA pixel buffer { data, w, h } as wallTexel's reader (nearest texel; values 0–1). */
export function pixelReader(px) {
  // 0.24.0: and the pane map (texelModel), worked out once per pixels.
  px.pane ??= paneMap(px.data, px.w, px.h);
  return (u, v) => {
    const x = Math.min(px.w - 1, Math.max(0, Math.floor(u * px.w))), y = Math.min(px.h - 1, Math.max(0, Math.floor(v * px.h)));
    const o = (y * px.w + x) * 4;
    return [px.data[o] / 255, px.data[o + 1] / 255, px.data[o + 2] / 255, px.data[o + 3] / 255, px.pane[y * px.w + x]];
  };
}

/* -------------------------------------------- */
/*  The view through glass (0.13.0)             */
/* -------------------------------------------- */

/**
 * What a viewer sees through a pane: the floor beyond it, between the rays from the eye past its two ends, out to
 * `reach` px. Flat [x, y, …] (a quad), or null: the eye on the pane's line, or over its top / under its bottom (the
 * eye at z px; the pane from `bottom` to `top` px), where the view goes over or under the glass.
 */
export function throughRegion(eye, [ax, ay, bx, by], { bottom = -Infinity, top = Infinity } = {}, reach = 1e4) {
  // 0.72.0 (the user: at 10 ft the Captain's eyes are over the window's top and Frost switched off): an eye over the
  // top sees through the pane down onto the floor (the wall's bottom) only out to where its line past the top lands
  // (d × (z − bottom) ÷ (z − top) from the eye); under the bottom, alike. With no bottom (or top), as before: null.
  let k = Infinity;
  if (Number.isFinite(eye.z) && eye.z > top) { if (!Number.isFinite(bottom) || top <= bottom) return null; k = (eye.z - bottom) / (eye.z - top); }
  else if (Number.isFinite(eye.z) && eye.z < bottom) return null;   // under it: its lines go up, over the floor
  const side = (bx - ax) * (eye.y - ay) - (by - ay) * (eye.x - ax);
  if (Math.abs(side) < 1e-6 * Math.max(1, Math.hypot(bx - ax, by - ay))) return null;
  const out = (px, py) => {
    const dx = px - eye.x, dy = py - eye.y, d = Math.hypot(dx, dy) || 1;
    const r = Math.min(reach, Number.isFinite(k) ? d * (k - 1) : reach);
    return [px + dx / d * r, py + dy / d * r];
  };
  return [ax, ay, bx, by, ...out(bx, by), ...out(ax, ay)];
}

/** The see-through parts of a wall (shares 0–1 along it) from its sight runs: open and Limited stretches, merged. */
export function paneSpans(runs) {
  const spans = [];
  for (const r of runs ?? []) {
    if (r.kind === "block") continue;
    if (spans.length && Math.abs(spans.at(-1)[1] - r.from) < 1e-9) spans.at(-1)[1] = r.to;
    else spans.push([r.from, r.to]);
  }
  return spans;
}

/** The view's blur (world px) for Frost f on a grid of `grid` px: FROST_VIEW squares at 1 (Slow Doors' Frost). */
export const frostViewPx = (frost, grid) => Math.max(0, frost) * FROST_VIEW * grid;
