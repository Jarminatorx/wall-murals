/**
 * The mural maths, free of Foundry and PIXI. x, y and heights are all world px, so one 3D space holds them.
 * mural-render.js repeats transmissionAt and everything it calls in GLSL: change both together.
 */

import * as fx from "../kit/fx.js";
import { patternOf, patternTileOf } from "./pattern.js";

export const MODULE_ID = "penumbra-wall-murals";
/** Image values that stand for the door's own pictures: its Door Animation texture, and Slow Doors' Bars Image. */
export const DOOR_IMAGE = "@door", BARS_IMAGE = "@bars";

/** The shader's loop bound for a ray through a thick mural. */
export const MAX_SAMPLES = 24;

/** Above 1, so a ray steps on every thin feature. */
export const STEPS_PER_TEXEL = 1.5;

/**
 * Copies of the image with every texel's alpha widened to the most over 2^k texels, k = 0 … LEVELS − 1. A step that
 * covers s texels reads level ceil(log2 s), so it meets every solid feature it passes.
 */
export const LEVELS = 5;

/** The widened copies of straight RGBA `data`. A copy's colour is its window's mean, weighted by alpha. */
export function dilate(data, w, h, levels = LEVELS) {
  const out = [{ data: Uint8ClampedArray.from(data), w, h }];
  for (let k = 1; k < levels; k++) {
    const s = 2 ** k, lo = Math.floor(s / 2), hi = s - lo - 1;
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

/** The widened copy for a step that covers `spacing` texels. Shader twin: `level` in throughRay. */
export const levelFor = (spacing, levels) => (levels > 1 ? Math.min(levels - 1, Math.max(0, Math.ceil(Math.log2(Math.max(1, spacing)) - 1e-9))) : 0);

/*
 * A light's bulb: `rig.bulb` is the radius (px) of a flat disc at the lamp's height, or the tangent of a directional
 * light's angular radius. A floor point averages the light from n points of the disc, and each reads the image blurred
 * by the gap to its neighbours on the wall, so the copies merge into one penumbra.
 */
export const MAX_LIGHT_SAMPLES = 16;
export const BLUR_LEVELS = 6;
const GOLDEN_ANGLE = 2.399963229728653;

/** Point i of n on the unit disc, along a sunflower spiral. Shader twin: shadeAt. */
export function bulbOffset(i, n) {
  if (!(n > 1)) return [0, 0];
  const r = Math.sqrt((i + 0.5) / n), a = i * GOLDEN_ANGLE;
  return [r * Math.cos(a), r * Math.sin(a)];
}

/** The light from point `o` (unit disc) of its bulb. Shader twin: shadeAt. */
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

/** Caps a lamp's bulb just short of the mural, as Penumbra's Soft Shadows does for a wall, so the bulb stays on one side. */
export function muralRig(m, rig) {
  if (!(rig?.bulb > 0) || rig.kind !== "point") return rig;
  const cap = 0.999 * Math.max(0, segDist(rig.x, rig.y, m.ax, m.ay, m.bx, m.by) - m.half);
  return rig.bulb <= cap ? rig : { ...rig, bulb: cap };
}

export const bulbSamples = (rig, n) => (rig?.bulb > 0 ? Math.max(1, Math.min(MAX_LIGHT_SAMPLES, Math.round(n) || 1)) : 1);

/** Many bulb points need fewer steps each: the blur hides the gaps. Shader twin: `cap` in throughRay. */
export const stepsPerSample = (maxSteps, n) => (n > 1 ? Math.min(maxSteps, Math.max(3, Math.floor(4 * maxSteps / n))) : maxSteps);

/** Blurred copies as straight RGBA: level k averages 2^k × 2^k texels (premultiplied) at 1 / 2^k the size. */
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
 * Like blurPyramid, but each texel keeps the clearest of the four it covers (with `invert`, the most opaque). The eye
 * shadow reads these across the eye's span on the wall to find what the clearest part of the eye sees.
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

/** The atlas for a pyramid: level 0 on the left, the rest stacked on its right. Each rect is [x, y, w, h]. */
export function pyramidLayout(levels) {
  const rects = [[0, 0, levels[0].w, levels[0].h]];
  let y = 0;
  for (let k = 1; k < levels.length; k++) { rects.push([levels[0].w, y, levels[k].w, levels[k].h]); y += levels[k].h; }
  const W = levels[0].w + (levels[1]?.w ?? 0), H = Math.max(levels[0].h, y);
  return { W, H, rects };
}

/** A mural from its wall (world px), or null when it has no length or no height to cast. */
export function muralFrom({ ax, ay, bx, by, bottom, top, thickness = 0, u0 = 0, u1 = 1, clipBottom = -Infinity, clipTop = Infinity, solid = false, soft = 0, softA = false, softB = false, softZ = false, ...look }) {
  const dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy);
  // A door leaf rising into the lintel or sinking into the floor casts only within the clip; its image stays fixed to it.
  const lo = Math.max(bottom, clipBottom), hi = Math.min(top, clipTop);
  if (!(len > 1e-6) || !(top > bottom) || !(hi > lo)) return null;
  const ex = dx / len, ey = dy / len;
  const L = lookFrom({ blend: LOOK_VERSION, ...look });
  return {
    ax, ay, bx, by, len, ex, ey, nx: -ey, ny: ex,
    half: Math.max(0, Number(thickness) || 0) / 2,
    bottom, top, castBottom: lo, castTop: hi,
    // The slice of the image a door piece carries, from its end a to its end b.
    u0: Number.isFinite(u0) ? u0 : 0, u1: Number.isFinite(u1) ? u1 : 1,
    look: L,
    // The wall round a doorway: all Fill.
    solid: !!solid,
    // `soft` is a width on the floor in px; the flags mark the edges that fade outward (EDGE_SOFT).
    soft: Math.max(0, Number(soft) || 0), softA: !!softA, softB: !!softB, softZ: !!softZ
  };
}

/** The Thickness (scene units) at the middle of its curved 0–100 slider. */
export const THICKNESS_MID = 5;
export const COLOUR_GAIN_MAX = 10, COLOUR_GAMMA = [0.1, 5], SATURATION_MAX = 4;
/** A colour driven past full reaches white at this many times full. */
export const WHITE_AT = 10;

export const LOOK_DEFAULTS = Object.freeze({
  colourGain: 1, colourGamma: 1, colourLift: 0, colourInvert: false, saturation: 1, tint: "#ffffff", glow: 1,
  alphaLift: 0, alphaGain: 1, alphaGamma: 1, alphaInvert: false,
  fit: "stretch", tile: "off", scaleX: 1, scaleY: 1, offsetX: 0, offsetY: 0,
  rotation: 0, fillColor: "#000000", fillOpacity: 0, frost: 0,
  // The panel kit (fx.js) owns the motions; Tile is set above.
  ...Object.fromEntries(Object.entries(fx.FX_DEFAULTS).filter(([k]) => k !== "tile"))
});

/** A texel's colour fades in from alpha 0 (a clear hole) to HOLE_ALPHA, and out over the last SOLID_EDGE below 1. */
export const HOLE_ALPHA = 0.25, SOLID_EDGE = 0.02;

export const ALPHA_GAMMA = Object.freeze([0.1, 3]);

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

/*
 * Glass glow: Penumbra's Lighting Multiplier shows a dim light far below its Brightness, which leaves coloured glass
 * duller than the art. The light shader raises only the coloured part of what passes, by glassGain.
 */
export const GLOW_CAP = 4, GLOW_FLOOR = 0.15;
/** `appears`: how bright the light shows, 0–1 (Penumbra's api.lightAppears; 1 without it). */
export const glassGain = (appears = 1, glow = 1) => Math.min(GLOW_CAP, Math.max(0, Number(glow) || 0) / Math.max(GLOW_FLOOR, Math.min(1, Number.isFinite(Number(appears)) ? Number(appears) : 1)));
/** Shader twin: penumbraMural in injectMural. Grey light keeps its level. */
export function glowLight(T, gain) {
  const hi = Math.max(T[0], T[1], T[2]), lo = Math.min(T[0], T[1], T[2]);
  const s = hi > 1e-4 ? 1 - lo / hi : 0, k = 1 + (gain - 1) * s;
  return T.map(c => c * k);
}

/** Frost's blur of the view through the glass, in grid squares at Frost 1 (Slow Doors' Frost uses the same). */
export const FROST_VIEW = 0.32;
/** From this Frost up, sight through the image is Limited (mural-sight.js). */
export const FROST_LIMITS = 0.6;
/** Murals saved before Ripple had a size keep their old waves: this many to the wall's height. */
export const OLD_RIPPLE_WAVES = 3;

export const paneTint = look => [look?.tintR ?? 1, look?.tintG ?? 1, look?.tintB ?? 1];

/**
 * Soft edges, in grid squares on the floor. Free ends, top and bottom fade outward from the hard edge, so the mural
 * stays full to its edge and covers a neighbour's soft edge. An end shared with another mural wall stays hard.
 */
export const EDGE_SOFT = 0.08;
/** Saved with each mural as `blend`. A look below 5 with a blank Ripple size takes OLD_RIPPLE_WAVES. */
export const LOOK_VERSION = 5;
/** `height` sets the wall's height from the image; the others place the image on the wall as it stands. */
export const FITS = Object.freeze(["stretch", "fit", "cover", "height"]);
/** True for the `height` Fit and for the older heightFromImage flag. Callers exclude doors. */
export const heightFromImageOn = f => !patternOf(f) && (f?.fit === "height" || f?.heightFromImage === true || f?.heightFromImage === "true");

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

/** Folds Fit into Scale for a wall of this shape. `wallAspect` is length ÷ height, `imageAspect` width ÷ height. */
export function placeLook(look, wallAspect, imageAspect, wall = null) {
  // Rotation turns the image in the wall's own units, so it needs the wall's shape.
  if (wallAspect > 0) look = { ...look, aspect: wallAspect };
  // `wall` is in scene units, as the pattern's tile is.
  if (look.patternTile && wall?.w > 0 && wall?.h > 0) return { ...look, scaleX: look.scaleX * look.patternTile[0] / wall.w, scaleY: look.scaleY * look.patternTile[1] / wall.h };
  if ((look.fit !== "fit" && look.fit !== "cover") || !(wallAspect > 0) || !(imageAspect > 0)) return look;
  const r = imageAspect / wallAspect;   // > 1: the image is wider than the wall, for its height
  const out = { ...look };
  if ((look.fit === "fit") === (r > 1)) out.scaleY = look.scaleY / r; else out.scaleX = look.scaleX * r;
  return out;
}

/** Where on the image a wall point falls (u from a to b, v down from the top, 0–1), or null. `sway` is a share of the wall. */
export function imageUv(look, u, v, sway = 0, warp = null) { return imageRead(look, u, v, sway, warp).uv; }

/**
 * imageUv plus `k`, Ripple's shimmer, which multiplies the light on image and Fill alike. `warp` holds fx.js's uniforms.
 * A turning Swirl adds a second reading `uv2`, mixed in by `mix`.
 */
export function imageRead(look, u, v, sway = 0, warp = null) {
  let q = imageQ(look, u, v, sway), k = 1, q2 = null, mix = 0;
  if (warp) {
    const w = fx.fxWarpU({ x: q[0], y: q[1] }, warp);
    q = [w.x, w.y]; k = w.k;
    if (w.flow && w.mix > 0) { q2 = [w.x2, w.y2]; mix = w.mix; }
  }
  const mode = tileMode(look);
  const place = q => {
    if (mode !== "off") { const t = fx.fxTile({ x: q[0], y: q[1] }, mode); q = [t.x, t.y]; }
    else if (q[0] < 0 || q[0] > 1 || q[1] < 0 || q[1] > 1) return null;
    return [look.scaleX < 0 ? 1 - q[0] : q[0], look.scaleY < 0 ? 1 - q[1] : q[1]];
  };
  // At the crossover the second reading stands alone.
  if (q2 && mix >= 1) return { uv: place(q2), k };
  return q2 ? { uv: place(q), k, uv2: place(q2), mix } : { uv: place(q), k };
}

/** A look with only `repeat` set reads as "repeat". */
export const tileMode = look => fx.tileOf(look?.tile, look?.repeat);

/**
 * The image position before the warp, Tile and mirroring: Sway, Offset, Rotation (degrees, clockwise as the wall is
 * seen, in the wall's own units so the image keeps its shape), then Scale about the middle. Shader twin: wallT.
 */
export function imageQ(look, u, v, sway = 0) {
  // The foot stays still and the top leans by `sway`, curving up.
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

/** The light past Fill: mix(1, Fill's colour, Opacity). Opacity 0 passes everything, whatever the colour. Shader twin: wallT. */
export function fillTransmission(look) {
  const o = look.fillOpacity ?? 0;
  return [look.fillR ?? 0, look.fillG ?? 0, look.fillB ?? 0].map(c => 1 - o + o * c);
}

/** One copy of the image in grid squares: the `size` fx.js takes. `grid` is px per square. */
export function fxSizeOf(look, lenPx, heightPx, grid = 100) {
  const g = grid > 0 ? grid : 100;
  return { w: Math.max(1e-3, Math.abs(look.scaleX ?? 1) * lenPx / g), h: Math.max(1e-3, Math.abs(look.scaleY ?? 1) * heightPx / g) };
}

/** True for any fx.js motion. A still Swirl or Ripple counts: it bends the image. */
export const fxOn = look => !!(look?.spin || look?.pulse || (look?.drift && tileMode(look) !== "off") || look?.swirl || look?.swirlSpeed || look?.ripple > 0);
export const fxMovingLook = look => fx.fxMoving(look ?? {});

/**
 * The look at time t (seconds). Spin, Pulse and Drift fold into Scale, Rotation and Offset once a frame, so they cost
 * nothing per pixel; Swirl and Ripple become the warp's uniforms, `fx`. `still` drops the moves and holds the warp at
 * t = 0. `lenPx` and `heightPx` measure the wall or doorway the image is on.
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
        // Drift runs along the axes Rotation sets and ignores Spin; it converts from px to shares of the wall.
        const a = map.shift.x * Math.abs(L.scaleX) * lenPx, b = map.shift.y * Math.abs(L.scaleY) * heightPx;
        const r = (L.rotation ?? 0) * Math.PI / 180, c = Math.cos(r), s = Math.sin(r);
        out.offsetX = L.offsetX + (a * c - b * s) / lenPx;
        out.offsetY = L.offsetY + (a * s + b * c) / heightPx;
      }
    }
  }
  if (L.swirl || L.swirlSpeed || L.ripple > 0) {
    // The twist stays on the still image's middle through Spin, Pulse and Drift.
    const cq = imageQ(out, 0.5 + (L.offsetX ?? 0), 0.5 + (L.offsetY ?? 0));
    out.fx = fx.fxUniforms(L, tt, size, { center: { x: cq[0], y: cq[1] } });
  } else delete out.fx;
  // In cycles, for the view through the glass (mural-glass-view.js).
  out.ripplePhase = (L.rippleSpeed * tt) % 1000;
  return out;
}
/** Turns the mural about its middle to face the light in plan, so a lone card (a tree) never shows its edge. */
export function faceLight(m, rig) {
  const cx = (m.ax + m.bx) / 2, cy = (m.ay + m.by) / 2;
  let dx, dy;
  if (rig.kind === "point") { dx = rig.x - cx; dy = rig.y - cy; } else { dx = rig.dx; dy = rig.dy; }
  const d = Math.hypot(dx, dy);
  if (!(d > 1e-6)) return m;
  // The image reads left to right as the light sees it; screen y runs south.
  const ex = dy / d, ey = -dx / d, h = m.len / 2;
  return { ...m, ax: cx - ex * h, ay: cy - ey * h, bx: cx + ex * h, by: cy + ey * h, ex, ey, nx: -ey, ny: ex };
}

/** The wall height that leaves a w × h image unstretched on a wall `length` long. */
export const heightFromImage = (length, w, h) => (length > 0 && w > 0 && h > 0 ? length * h / w : null);

/** Raises a lamp at or below the floor to 1 px above it: the maths divides by its height. */
export function pointRig({ x, y, z, floor = 0, radius }) {
  return { kind: "point", x, y, z: Math.max(z, floor + 1), floor, radius };
}

/** Parallel light from `toLight` (screen degrees: 0 east, 90 south) at `altitude` degrees. */
export function directionalRig({ toLight, altitude, floor = 0 }) {
  const t = toLight * Math.PI / 180, a = Math.min(89.9, Math.max(0.5, altitude)) * Math.PI / 180;
  return { kind: "directional", dx: Math.cos(t) * Math.cos(a), dy: Math.sin(t) * Math.cos(a), dz: Math.sin(a), floor };
}

export function relevant(m, rig) {
  rig = muralRig(m, rig);
  if (!(rig?.bulb > 0)) return relevantOne(m, rig);
  return bulbRim(rig).some(r => relevantOne(m, r));
}

/**
 * The bulb's centre and 8 rim points, at 1.5 times its radius: each point's softened edge reaches half a gap further,
 * and with 4 points that gap equals the bulb's radius.
 */
function bulbRim(rig) {
  const out = [rig];
  for (let i = 0; i < 8; i++) out.push(rigSample(rig, [1.5 * Math.cos(i * Math.PI / 4), 1.5 * Math.sin(i * Math.PI / 4)]));
  return out;
}

function relevantOne(m, rig) {
  if (!m || !(castTop(m) > rig.floor)) return false;
  if (rig.kind === "directional") return true;
  if (!(castBottom(m) < rig.z)) return false;   // a lamp below all of it lights the floor beneath
  return segDist(rig.x, rig.y, m.ax, m.ay, m.bx, m.by) <= rig.radius + m.half;
}

/** Origin O and step V from a floor point towards the light, for t from 0 to 1. */
export function rayFrom(m, rig, px, py) {
  const O = [px, py, rig.floor];
  if (rig.kind === "point") return { O, V: [rig.x - px, rig.y - py, rig.z - rig.floor] };
  // Far enough along the light to clear the mural's top.
  const k = (m.top - rig.floor + 1) / Math.max(rig.dz, 1e-3);
  return { O, V: [rig.dx * k, rig.dy * k, rig.dz * k] };
}

/** Narrows r to the t where f0 + t·fv lies within [a, b]. Shader twin: clipLinear. */
function clipLinear(f0, fv, a, b, r) {
  if (Math.abs(fv) < 1e-9) { if (f0 < a || f0 > b) { r.lo = 1; r.hi = 0; } return; }
  const t1 = (a - f0) / fv, t2 = (b - f0) / fv;
  r.lo = Math.max(r.lo, Math.min(t1, t2));
  r.hi = Math.min(r.hi, Math.max(t1, t2));
}

/** The light through a graded texel [r, g, b, a, pane], straight alpha. */
export function texelTransmission(texel, look = LOOK_DEFAULTS) { return texelModel(texel, look).T; }

/** Below this brightest channel a colour's hue fades to white, so black tints nothing. */
export const HUE_FLOOR = 0.05;
/** A colour at full strength: divided by its brightest channel. Shader twin: colourOf. */
export function hueOf(c) {
  const m = Math.max(...c);
  if (m <= 1e-6) return [1, 1, 1];
  const w = Math.min(1, m / HUE_FLOOR);
  return c.map(x => 1 - w + w * x / m);
}

/**
 * What a graded texel [r, g, b, a, pane] does: `T` is the light through it, `sight` the share of sight past it, `over`
 * the tint on the view past it, `seen` and `paint` its part in the eye shadow's sheet. `pane` is its paneMap weight.
 * Shader twin: colourOf.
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
  const kS = kc * sightTintOf(look) * Math.min(1, dSF / HOLE_ALPHA) / Math.max(1e-6, Math.min(1, dF / HOLE_ALPHA));
  const O = hue.map((c, i) => fadeS((1 - dSF) * (1 - kS + kS * c * t[i])));
  // The eye shadow paints sight as a sheet: what lies behind × `seen` + `paint`. `paint` takes the colour itself.
  const seen = fadeS(1 - dSF), paint = [r, g, b].map((c, i) => cl(fS * dSF * kS * c * t[i]));
  return { T, sight: 1 - dS, over: O.map(c => 1 - P * (1 - c)), seen, paint };
}

/** Sight past a texel depends on its density alone. */
export const texelSight = (a, look = LOOK_DEFAULTS) => 1 - sightDens(alphaGrade(a, look).d, look);
export const sightDens = (d, look) => Math.min(1, Math.max(0, d * (look?.sightDensity ?? 1)));
export const sightTintOf = look => Math.min(1, Math.max(0, look?.sightTint ?? 1));

/** paneMap ramps a neighbour from pane to solid between these alphas; bleedColour takes the second as solid. */
export const RIM_SOLID = Object.freeze([0.9, 0.98]);
/** The widest antialiased edge between a pane and a solid, in texels. */
export const EDGE_PASSES = 3;

/**
 * Gives solid texels next to panes the panes' colour, up to `reach` texels in, so a pane keeps its colour up to the
 * lead and darkens only by its alpha. A solid with no pane near keeps its own colour. Edits straight RGBA `data` in
 * place and leaves alpha alone.
 */
export function bleedColour(data, w, h, reach = 4) {
  const solid = Math.round(RIM_SOLID[1] * 255), hole = Math.round(HOLE_ALPHA * 255);
  const done = new Uint8Array(w * h), want = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) { const a = data[i * 4 + 3]; if (a >= solid) want[i] = 1; else if (a >= hole) done[i] = 1; }
  // Antialiased texels between a pane and the lead carry the lead's dark colour, so they take the panes' colour too.
  // Each pass marks texels that touch a solid or an edge and have a neighbour with lower alpha.
  // `want`: 1 solid, 2 edge, 3 edge found in this pass.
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
/** Shrinks in halving steps: a browser's one-step downscale aliases slanted edges, and the eye shadow magnifies the steps. */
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

/** The pane map as an opaque grey row for the image's texture, below the widened copies. */
export function paneRow(data, w, h) {
  const P = paneMap(data, w, h), out = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) { const v = Math.round(P[i] * 255); out[i * 4] = out[i * 4 + 1] = out[i * 4 + 2] = v; out[i * 4 + 3] = 255; }
  return out;
}
/**
 * Per texel, 1 inside a pane and 0 along the antialiased rim between a hole and a solid. The rim's part alpha and dark
 * colour would read as dark glass and outline every bar.
 */
export function paneMap(data, w, h) {
  const P = new Float32Array(w * h);
  const A = (x, y) => data[(Math.min(h - 1, Math.max(0, y)) * w + Math.min(w - 1, Math.max(0, x))) * 4 + 3];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let lo = 255, hi = 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const v = A(x + i, y + j); if (v < lo) lo = v; if (v > hi) hi = v; }
    // A rim is where a hole and a solid meet within a texel. A pane's edge against the lead still counts as pane.
    const holeish = Math.min(1, Math.max(0, (HOLE_ALPHA - lo / 255) / HOLE_ALPHA));
    const solidish = Math.min(1, Math.max(0, (hi / 255 - RIM_SOLID[0]) / (RIM_SOLID[1] - RIM_SOLID[0])));
    P[y * w + x] = 1 - holeish * solidish;
  }
  return P;
}

/**
 * The light [r, g, b] that reaches a floor point past this mural. `sample(u, v, level)` returns the image's straight
 * [r, g, b, a, pane], 0–1. Shader twin: shadeAt.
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
 * Tags T with `solid`, the share of the light a solid part stopped. The light shader shows that share as dark as a wall,
 * whatever Penumbra's shadow darkness.
 */
export function withSolid(T, solid) {
  T.solid = Math.min(1, Math.max(0, solid || 0));
  return T;
}
export const solidAlpha = solid => 1 - 0.5 * solid;

/**
 * Straight RGBA from blurred copy `lod` (fractions mix two copies, premultiplied), plus the pane weight. That weight
 * comes from the sharp alpha: a blur across a solid's edge has a pane's alpha and the solid's dark colour.
 */
function blurred(blur, u, v, lod, levels, invert = false) {
  const l = Math.min(levels - 1, Math.max(0, lod)), k0 = Math.floor(l), k1 = Math.min(levels - 1, k0 + 1), f = l - k0;
  const a = blur(u, v, k0), b = f > 0 ? blur(u, v, k1) : a;
  const A = a[3] * (1 - f) + b[3] * f;
  const rgb = [0, 1, 2].map(c => (A > 1e-4 ? (a[c] * a[3] * (1 - f) + b[c] * b[3] * f) / A : 0));
  return [...rgb, A, blurPaneW(blur(u, v, 0)[3], invert)];
}

/** How much colour may count at a sharp alpha: zero in a clear hole and in a solid. */
export const blurPaneW = (a, invert = false) => {
  const g = invert ? 1 - a : a;
  return Math.min(1, Math.max(0, Math.min(g / HOLE_ALPHA, (1 - g) / SOLID_EDGE)));
};

/** A box filter's share of an edge, `inside` px inside it. Width 0 gives a hard edge. Shader twin: ramp. */
const ramp = (inside, width) => (width > 0 ? Math.min(1, Math.max(0, 0.5 + inside / width)) : inside >= 0 ? 1 : 0);

/**
 * Groups of two or more pieces on one wall line and thickness, within `tol` px, as indices into `ms`. A ray crosses the
 * line once, so two pieces never stop the same ray and what they stop adds up. Multiplying their averages instead lets
 * light through at the seam: half stopped by each piece leaves ½ × ½ = ¼.
 */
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

/** A line group's light: 1 − Σ (1 − T) per channel. Shader twin: GROUP_FRAG. */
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
 * One ray, from one of n bulb points. Every edge it meets, and the image itself, is softened by the gap between
 * neighbouring points' crossings, so n rays blend into one penumbra. Shader twin: throughRay.
 */
function throughRay(m, rig, px, py, sample, { texW = 256, texH = 256, maxSteps = MAX_SAMPLES, levels = 1, blur = null, blurLevels = BLUR_LEVELS, eye = false } = {}, n = 1) {
  let { O, V } = rayFrom(m, rig, px, py);
  let rx = O[0] - m.ax, ry = O[1] - m.ay;
  let d0 = rx * m.nx + ry * m.ny, dv = V[0] * m.nx + V[1] * m.ny;
  // Just in front of the wall's line the ray misses the wall. It reads the mirror point behind instead and fades out,
  // which turns the step along the line into a ramp wider than the mask's texels.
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
  const gap = bulbGap(rig, n, tw, vLen);
  // `soft` is a width on the floor; near a lamp's floor point it covers less of the wall.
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
  const level = thin ? 0 : levelFor(texelsCrossed(m, look, span, ve, V[2], texW, texH) / ns, levels);
  const lod = gapLod(m, look, gap, texW, texH);
  const read = (u, v) => (blur && lod > 0 && lod >= level ? blurred(blur, u, v, lod, blurLevels, !!look.alphaInvert) : sample(u, v, level));
  const gapU = gap * Math.abs((m.u1 ?? 1) - (m.u0 ?? 0)) / m.len, gapV = gap / (m.top - m.bottom);
  // The image is pushed straight through the thickness. The least light any step passes gives one crisp shadow, and a
  // path longer than the thickness darkens it further: least^(path in plan ÷ thickness).
  const k = thin ? 1 : Math.max(1, span * Math.hypot(V[0], V[1]) / (2 * m.half));
  const least = [1, 1, 1], out = { fill: 0 };
  let solid = 0;
  for (let i = 0; i < ns; i++) {
    const t = r.lo + span * (i + 0.5) / ns;
    const x = O[0] + t * V[0], y = O[1] + t * V[1], z = O[2] + t * V[2];
    const al = (x - m.ax) * m.ex + (y - m.ay) * m.ey;
    // The share of the bulb that sees the wall's box here.
    const cov = Math.min(ramp(al + sA, wA), ramp(m.len - al + sB, wB)) * ramp(Math.min(z - cb, ct - z) + sZ, wZ);
    if (!(cov > 0)) continue;
    const u = pieceU(m, Math.min(1, Math.max(0, al / m.len))), v = (m.top - Math.min(ct, Math.max(cb, z))) / (m.top - m.bottom);
    const T0 = wallTexel(look, u, v, m.sway ?? 0, gapU, gapV, read, { solid: m.solid, out, eye });
    for (let c = 0; c < 3; c++) least[c] = Math.min(least[c], 1 - cov * (1 - T0[c]));
    // Fill, and image that lets almost nothing by, count as wall.
    const mx = Math.max(T0[0], T0[1], T0[2]), sm = Math.min(1, Math.max(0, mx / 0.03)), lets = sm * sm * (3 - 2 * sm);
    solid = Math.max(solid, cov * Math.max(out.fill * (look.fillOpacity ?? 0), eye ? 0 : 1 - lets));
  }
  const fl = edgeFade(m, dist, front);
  return withSolid(least.map(v => 1 - fl * (1 - Math.max(0, v) ** k)), solid * fl);
}

/** Full on the wall's line and behind it, fading to nothing over softFront on the light's side. Shader twin: `fl` in throughRay. */
export const edgeFade = (m, dist, front) => (m.soft > 0 ? (front ? Math.min(1, Math.max(0, 1 - dist / softFront(m))) : 1) : 1);

/** The share of the soft width that a light's fade reaches in front of the wall's line. */
export const LIGHT_FRONT = 0.25;
export const softFront = m => m.soft * LIGHT_FRONT;

/** An edge's softening: [width, how far its middle sits outside the edge]. Shader twin: edgeSoft. */
export const edgeSoft = (free, es, gap) => (free && es > gap ? [es, (es - gap) / 2] : [gap, 0]);

/**
 * The light (or with `eye`, the sight) through the wall at (u, v), shares of the wall. gapU and gapV soften the image's
 * edge against Fill. Shader twin: wallT.
 */
export function wallTexel(look, u, v, sway, gapU, gapV, read, { solid = false, out = null, eye = false } = {}) {
  const mode = tileMode(look), tiles = mode !== "off";
  const fill = tiles && !solid ? [1, 1, 1] : fillTransmission(look);
  if (solid) { if (out) out.fill = 1; return eye ? Array(3).fill(Math.max(...fill)) : fill; }
  // The warp bends light and sight alike; Ripple's shimmer belongs to the light.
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

/** One reading of the image at q, after the warp and before Tile. Shader twin: wallRead. */
function wallRead(look, q, mode, fill, gapU, gapV, read, eye, out) {
  q = [q[0], q[1]];
  let cov = 1;
  if (mode !== "off") { const t = fx.fxTile({ x: q[0], y: q[1] }, mode); q = [t.x, t.y]; }
  else {
    for (let i = 0; i < 2; i++) {
      const s = Math.abs(i ? look.scaleY : look.scaleX), inside = Math.min(q[i], 1 - q[i]) * s;
      // The image blends into Fill from its edge outward, so it stays full where it runs to the wall's end.
      const g = i ? gapV : gapU;
      cov *= ramp(inside + g / 2, g);
      q[i] = Math.min(1, Math.max(0, q[i]));
    }
  }
  if (out) out.fill = mode !== "off" ? 0 : 1 - cov;
  if (look.scaleX < 0) q[0] = 1 - q[0];
  if (look.scaleY < 0) q[1] = 1 - q[1];
  if (eye) {
    // Sight reads density alone, and Fill's brightest channel.
    const fg = Math.max(...fill);
    if (!(cov > 0)) return [fg, fg, fg];
    const gi = texelSight(read(q[0], q[1])[3], look), gv = cov >= 1 ? gi : fg + (gi - fg) * cov;
    return [gv, gv, gv];
  }
  if (!(cov > 0)) return fill;
  const img = texelTransmission(gradeTexel(read(q[0], q[1]), look), look);
  return cov >= 1 ? img : img.map((c, i) => fill[i] + (c - fill[i]) * cov);
}

/**
 * The gap (world px) between neighbouring bulb points' rays where they cross the wall, a share t of the way to the
 * light. n points spread over a disc of radius r sit about 2r ÷ √n apart. Shader twin: throughRay.
 */
export function bulbGap(rig, n, t, vLen) {
  if (!(n > 1) || !(rig.bulb > 0)) return 0;
  return 2 * t * (rig.kind === "point" ? rig.bulb : vLen * rig.bulb) / Math.sqrt(n);
}

/** The blurred copy that fills `gap`: log2 of the gap in image texels. Shader twin: throughRay. */
export function gapLod(m, look, gap, texW, texH) {
  if (!(gap > 0)) return 0;
  const su = gap / m.len * Math.abs((m.u1 ?? 1) - (m.u0 ?? 0)) * texW / Math.abs(look.scaleX);
  const sv = gap / (m.top - m.bottom) * texH / Math.abs(look.scaleY);
  return Math.log2(Math.max(1, su, sv));
}

/** Steps for a ray through a thick mural, by the texels it crosses. Quality sets maxSteps. Shader twin: `ns` in throughRay. */
export function steps(m, look, span, ve, vz, texW, texH, maxSteps = MAX_SAMPLES) {
  return Math.min(Math.min(MAX_SAMPLES, maxSteps), Math.max(2, Math.ceil(texelsCrossed(m, look, span, ve, vz, texW, texH) * STEPS_PER_TEXEL) + 1));
}

/** The heights that cast, after the clip. */
export const castBottom = m => m.castBottom ?? m.bottom;
export const castTop = m => m.castTop ?? m.top;

/** A share along this piece as a share along the whole image. */
export const pieceU = (m, t) => (m.u0 ?? 0) + ((m.u1 ?? 1) - (m.u0 ?? 0)) * t;

/** The image texels a path crosses: the greater of along the wall and up it. */
export function texelsCrossed(m, look, span, ve, vz, texW, texH) {
  const du = Math.abs(span * ve) / m.len * Math.abs((m.u1 ?? 1) - (m.u0 ?? 0)) * texW / Math.abs(look.scaleX);
  const dv = Math.abs(span * vz) / (m.top - m.bottom) * texH / Math.abs(look.scaleY);
  return Math.max(du, dv);
}

/**
 * A convex polygon (flat [x, y, …], world px) that holds this mural's shadow, a little larger than needed. Null means
 * anywhere in the light's reach: a lamp inside the mural or with it all round.
 */
export function footprint(m, rig) {
  rig = muralRig(m, rig);
  {
    let pad = 0;
    // Free edges fade outward by the soft width.
    if (m?.soft > 0 && (m.softA || m.softB || m.softZ)) pad += m.soft;
    if (pad > 0) m = { ...m, ax: m.ax - m.ex * pad, ay: m.ay - m.ey * pad, bx: m.bx + m.ex * pad, by: m.by + m.ey * pad, len: m.len + 2 * pad, castBottom: castBottom(m) - pad, bottom: m.bottom - pad, castTop: castTop(m) + pad, top: m.top + pad };
  }
  if (!(rig?.bulb > 0)) return footprintOne(m, rig);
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
  // The fade at the wall's line falls on the light's side, which can be either one.
  if (m.soft > 0) for (const o of [-(m.half + m.soft), m.half + m.soft]) for (const [x, y] of [[m.ax, m.ay], [m.bx, m.by]]) pts.push([x + o * m.nx, y + o * m.ny]);
  if (rig.kind === "directional") {
    const hx = rig.dx / rig.dz, hy = rig.dy / rig.dz;
    for (const [x, y, z] of corners) pts.push([x - (z - rig.floor) * hx, y - (z - rig.floor) * hy]);
    return grow(hull(pts), 2);
  }
  // A lamp inside the mural's box casts every way.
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
    // The far side follows the light's edge: a point every 10° between the corners' outermost directions.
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

/** Convex hull (monotone chain), flat [x, y, …], counter-clockwise on screen. */
export function hull(points) {
  const p = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p.flat();
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower = [], upper = [];
  for (const q of p) { while (lower.length >= 2 && cross(lower.at(-2), lower.at(-1), q) <= 0) lower.pop(); lower.push(q); }
  for (const q of p.reverse()) { while (upper.length >= 2 && cross(upper.at(-2), upper.at(-1), q) <= 0) upper.pop(); upper.push(q); }
  return lower.slice(0, -1).concat(upper.slice(0, -1)).flat();
}

/** Pushes each corner `by` px away from the centre. */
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

/** Takes either winding. */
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
 * The mask's world rect and texel size for these footprints (a null one means all of `bound`, [x, y, w, h]). The rect
 * snaps to a grid of `texel` px, so a light that moves a little keeps its texels in place. Null when nothing is inside.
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
 * The view within the scene (world px, [x, y, w, h]), snapped outward to steps of about an eighth of its long side, so
 * a small pan keeps the same rect and the mask stands. Null when the scene is out of view.
 */
export function viewBound(view, scene) {
  if (!view || !(view[2] > 0) || !(view[3] > 0)) return scene;
  const cell = 2 ** Math.ceil(Math.log2(Math.max(view[2], view[3]) / 8));
  const x0 = Math.max(scene[0], Math.floor(view[0] / cell) * cell), y0 = Math.max(scene[1], Math.floor(view[1] / cell) * cell);
  const x1 = Math.min(scene[0] + scene[2], Math.ceil((view[0] + view[2]) / cell) * cell);
  const y1 = Math.min(scene[1] + scene[3], Math.ceil((view[1] + view[3]) / cell) * cell);
  return x1 > x0 && y1 > y0 ? [x0, y0, x1 - x0, y1 - y0] : null;
}

export function segDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy;
  const t = L2 > 0 ? Math.min(1, Math.max(0, ((px - ax) * dx + (py - ay) * dy) / L2)) : 0;
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
}

/**
 * A core door's leaves at rest, in Slow Doors' own layout, for doors without that module. Each has its segment and `u`,
 * the slice of the image it carries (empty once slid into the wall). An Ascend or Descend leaf stays along the wall and
 * moves by coreDoorHeights. `wall`: { c, ds, animation }; `OPEN`: CONST.WALL_DOOR_STATES.OPEN.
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

/** The raised or sunk heights of an open Ascend or Descend leaf; null for any other door. */
export function coreDoorHeights(wall, bottom, top, OPEN = 1) {
  const type = wall.animation?.type;
  if (Number(wall.ds) !== OPEN || (type !== "ascend" && type !== "descend")) return null;
  const h = (top - bottom) * (wall.animation?.strength ?? 1);
  return type === "ascend" ? { bottom: bottom + h, top: top + h } : { bottom: bottom - h, top: top - h };
}

/** False for a leaf slid into the wall. */
export const carriesImage = p => Array.isArray(p?.u) && p.u.length >= 2 && p.u.every(Number.isFinite) && Math.abs(p.u[1] - p.u[0]) > 1e-4;

/* -------------------------------------------- */
/*  Sight from the image                        */
/* -------------------------------------------- */

/*
 * Foundry's sight is flat, so the mural is read along one row, at the viewer's eye level. `open` and `limited` are the
 * least shares of sight that pass as open and as Limited. The rest are in grid squares: the row averages over ± eyeBand
 * up and down and `smooth` along, and a run narrower than minRun joins its neighbours. Quality has no say in it.
 */
export const SIGHT = Object.freeze({ open: 0.4, limited: 0.15, eyeBand: 0.15, smooth: 0.2, minRun: 0.25 });

/** The sight let through per column along row `v` (0 top, 1 bottom). A row off the wall sees over or under it: all open. */
export function sightProfile(look, read, { columns = 64, v = 0.5, vBand = 0, solid = false } = {}) {
  const out = new Float32Array(columns);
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

/** The profile as runs that cover the wall, `from` and `to` in shares of it. `lenUnits` is its length in grid squares. */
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
  // The narrowest run goes first and joins its wider neighbour.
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

/** Eye level as a row of the wall: 0 at its top, 1 at its bottom, outside that over or under it. */
export const eyeRow = (eye, bottom, top) => (top > bottom ? (top - eye) / (top - bottom) : -1);

/** A nearest-texel reader for wallTexel, over straight RGBA { data, w, h }. It caches the pane map on `px`. */
export function pixelReader(px) {
  px.pane ??= paneMap(px.data, px.w, px.h);
  return (u, v) => {
    const x = Math.min(px.w - 1, Math.max(0, Math.floor(u * px.w))), y = Math.min(px.h - 1, Math.max(0, Math.floor(v * px.h)));
    const o = (y * px.w + x) * 4;
    return [px.data[o] / 255, px.data[o + 1] / 255, px.data[o + 2] / 255, px.data[o + 3] / 255, px.pane[y * px.w + x]];
  };
}

/* -------------------------------------------- */
/*  The view through glass                      */
/* -------------------------------------------- */

/**
 * The floor a viewer sees through a pane: a quad (flat, world px) between the rays from the eye past its two ends, out
 * to `reach` px. Null when the eye is on the pane's line or below its bottom.
 */
export function throughRegion(eye, [ax, ay, bx, by], { bottom = -Infinity, top = Infinity } = {}, reach = 1e4) {
  // An eye above the top sees the floor through the pane only out to where its line past the top lands, k times the
  // pane's distance.
  let k = Infinity;
  if (Number.isFinite(eye.z) && eye.z > top) { if (!Number.isFinite(bottom) || top <= bottom) return null; k = (eye.z - bottom) / (eye.z - top); }
  else if (Number.isFinite(eye.z) && eye.z < bottom) return null;   // its lines through the pane go up
  const side = (bx - ax) * (eye.y - ay) - (by - ay) * (eye.x - ax);
  if (Math.abs(side) < 1e-6 * Math.max(1, Math.hypot(bx - ax, by - ay))) return null;
  const out = (px, py) => {
    const dx = px - eye.x, dy = py - eye.y, d = Math.hypot(dx, dy) || 1;
    const r = Math.min(reach, Number.isFinite(k) ? d * (k - 1) : reach);
    return [px + dx / d * r, py + dy / d * r];
  };
  return [ax, ay, bx, by, ...out(bx, by), ...out(ax, ay)];
}

/** The stretches of a wall that pass any sight, open and Limited merged, as shares along it. */
export function paneSpans(runs) {
  const spans = [];
  for (const r of runs ?? []) {
    if (r.kind === "block") continue;
    if (spans.length && Math.abs(spans.at(-1)[1] - r.from) < 1e-9) spans.at(-1)[1] = r.to;
    else spans.push([r.from, r.to]);
  }
  return spans;
}

export const frostViewPx = (frost, grid) => Math.max(0, frost) * FROST_VIEW * grid;
