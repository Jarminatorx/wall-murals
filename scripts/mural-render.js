/** The GPU side: PIXI only. The mask shader's maths mirrors the functions its comments name in mural-geometry.js. */

import { SIGHT, LIGHT_FRONT, MAX_SAMPLES, STEPS_PER_TEXEL, LOOK_DEFAULTS, MAX_LIGHT_SAMPLES, BLUR_LEVELS, HOLE_ALPHA, SOLID_EDGE, WHITE_AT, HUE_FLOOR, paneTint, bulbSamples, muralRig, tileMode } from "./mural-geometry.js";
import * as fx from "../kit/fx.js";

/** fx.js's warp uniforms when nothing warps (mode −1). */
const FX_STILL = Object.freeze({ A: [0, 0.8, 0, 1], B: [0, 1, 0, -1], C: [0.5, 0.5, 1, 1], D: [0, 0, 0, 0] });

/** Half the width of the sight ramp centred on SIGHT.limited, as a share of the light let through. */
export const EYE_CUT_W = 0.05;

const DRAW_VERT = `
precision highp float;
attribute vec2 aPos;
uniform mat3 projectionMatrix;
uniform vec4 uRect;     // world px: x, y, width, height
uniform vec2 uSize;     // texels
varying vec2 vWorld;
void main() {
  vWorld = aPos;
  vec2 p = (aPos - uRect.xy) / uRect.zw * uSize;
  gl_Position = vec4((projectionMatrix * vec3(p, 1.0)).xy, 0.0, 1.0);
}`;

/** mural-geometry.js transmissionAt, per floor point. */
const DRAW_FRAG = `
precision highp float;
varying vec2 vWorld;
uniform float uKind;      // 0 point, 1 directional
uniform vec3 uLight;      // point: the lamp (px); directional: unit vector towards the light
uniform float uEyeSize;   // the eye shadow's eye: a disc this wide (px), 0 a point
uniform float uFloor;
uniform vec2 uA;          // the wall's end a (px)
uniform vec2 uE;          // unit vector a → b
uniform vec2 uN;          // unit normal
uniform float uLen;
uniform float uHalf;      // half the thickness (px)
uniform float uBottom;
uniform float uTop;
uniform vec4 uAlpha;       // lift, gain, invert, gamma
uniform vec2 uFogCut;      // the fog's drawing: (Frost, threshold); Frost × density above the threshold is solid
uniform vec3 uTint;
uniform vec4 uFill;        // colour and opacity round the image
uniform float uSolid;      // 1: a solid stretch of wall (outside a doorway): all Fill
uniform float uPremult;   // 1: the image's texels are premultiplied
uniform sampler2D uImage;
uniform vec2 uTexSize;     // one copy of the image, in texels
uniform vec3 uRot;        // Rotation: cos, sin, the wall's length ÷ height
uniform vec3 uGrade;      // colour: gain, saturation, 1 / gamma
uniform vec2 uGrade2;     // colour: lift, invert
uniform vec2 uSight;      // Sight density, Sight tint
uniform vec2 uScale;      // share of the wall one copy covers (negative: mirrored)
uniform vec2 uOffset;
uniform float uSway;       // the lean at the top, a share of the wall
uniform float uMaxSteps;
uniform vec2 uCast;        // the heights that cast (px): a door leaf is cut by the lintel or the floor
uniform vec2 uURange;      // a door piece's slice of the image (0, 1 for a whole wall)
uniform float uLevels;     // thickened copies stacked in uImage (mural-geometry.js dilate); 1: the image alone
uniform float uBulb;       // the bulb: radius (px) for a lamp, tan of its angular radius for a directional light; 0 hard
uniform float uLightN;     // bulb points
uniform sampler2D uBlur;   // blurred copies (blurPyramid, laid out by pyramidLayout)
uniform vec4 uBlurRect[${BLUR_LEVELS}];
uniform vec2 uBlurSize;
uniform float uBlurLevels; // 0: none
uniform float uBlurPremult;
uniform float uAdd;        // 1: a piece of a line group: writes what it stops
// The panel kit's warp (fx.js), then Tile: 0 off, 1 repeat, 2 mirror.
${fx.fxUniformsGlsl("uFx")}uniform float uSS;         // 1: four samples a texel, averaged
uniform float uTexel;      // the mask's texel (world px)
uniform float uSharp;      // 1: magnified alpha edges read sharp (the eye shadow's rebuild)
uniform float uPaint;      // 1: the paint the view shows on the mural
uniform float uGrey;       // 0 light; 1 the eye shadow's mask for Foundry's vision; 2 its overlay: what each pane
                           // lets by, in its colour, and 1 where hidden
float gMode;               // what wallT reads now: 0 the light, 1 sight, 2 the overlay
uniform float uRows;       // rows stacked in uImage: the copies, then the pane map if uPane
uniform float uPane;       // 1: the last row is the pane map
uniform float uSoft;       // soft edges' width on the floor (px; 0 none)
uniform float uSoftFront;  // how far the fade at the wall's line reaches in front of it (px)
uniform vec3 uSoftFree;    // end a, end b, top and bottom: 1 fades out past the edge
/** mural-geometry.js edgeSoft: an edge's width, and how far its middle sits outside it. */
vec2 edgeSoft(float free, float es, float gap) { return free > 0.5 && es > gap ? vec2(es, 0.5 * (es - gap)) : vec2(gap, 0.0); }
/** Blurred copy k at image uv q, premultiplied. */
vec4 blurCopy(vec2 q, float k) {
  vec4 r = uBlurRect[0];
  for (int i = 1; i < ${BLUR_LEVELS}; i++) if (float(i) == k) r = uBlurRect[i];
  vec2 px = r.xy + clamp(q * r.zw, vec2(0.5), r.zw - 0.5);
  vec4 c = texture2D(uBlur, px / uBlurSize);
  return uBlurPremult > 0.5 ? c : vec4(c.rgb * c.a, c.a);
}
/** Blurred copy k through a cubic B-spline, for the eye mask: its cut at Limited steps along a bilinear read's texels. */
vec4 blurCopySmooth(vec2 q, float k) {
  vec4 r = uBlurRect[0];
  for (int i = 1; i < ${BLUR_LEVELS}; i++) if (float(i) == k) r = uBlurRect[i];
  vec2 p = clamp(q * r.zw, vec2(0.5), r.zw - 0.5) - 0.5, i0 = floor(p), f = p - i0;
  vec2 f2 = f * f, f3 = f2 * f;
  vec2 w0 = (1.0 - 3.0 * f + 3.0 * f2 - f3) / 6.0, w1 = (4.0 - 6.0 * f2 + 3.0 * f3) / 6.0;
  vec2 w2 = (1.0 + 3.0 * f + 3.0 * f2 - 3.0 * f3) / 6.0, w3 = f3 / 6.0;
  vec2 g0 = w0 + w1, g1 = w2 + w3;
  vec2 lo = clamp(i0 + 0.5 - 1.0 + w1 / g0, vec2(0.5), r.zw - 0.5) + r.xy;
  vec2 hi = clamp(i0 + 0.5 + 1.0 + w3 / g1, vec2(0.5), r.zw - 0.5) + r.xy;
  vec4 c = g0.y * (g0.x * texture2D(uBlur, lo / uBlurSize) + g1.x * texture2D(uBlur, vec2(hi.x, lo.y) / uBlurSize))
         + g1.y * (g0.x * texture2D(uBlur, vec2(lo.x, hi.y) / uBlurSize) + g1.x * texture2D(uBlur, hi / uBlurSize));
  return uBlurPremult > 0.5 ? c : vec4(c.rgb * c.a, c.a);
}
/** mural-geometry.js ramp: a box filter's share of an edge "inside" px inside it, "width" wide (0: hard). */
float ramp(float inside, float width) { return width > 0.0 ? clamp(0.5 + inside / width, 0.0, 1.0) : (inside >= 0.0 ? 1.0 : 0.0); }
${fx.FX_WARP_GLSL}
/** mural-geometry.js alphaGrade: the density of a texel of alpha a, by sightDens in sight's passes and the rebuild. */
float densOf(float a) {
  float a0 = uAlpha.z > 0.5 ? 1.0 - a : a;
  float ag = uAlpha.w == 1.0 ? a0 : pow(clamp(a0, 0.0, 1.0), 1.0 / max(uAlpha.w, 1e-3));
  float d = clamp((uAlpha.x + (uAlpha.y - uAlpha.x) * ag) * (uGrey > 0.5 || uSharp > 0.5 ? uSight.x : 1.0), 0.0, 1.0);
  return uFogCut.x > 0.0 && d * uFogCut.x > uFogCut.y ? 1.0 : d;
}
/** densOf at Alpha Gain 1 and Sight density at least 1: colourOf fades that texel towards clear for lower values. */
float densFullOf(float a) {
  float a0 = uAlpha.z > 0.5 ? 1.0 - a : a;
  float ag = uAlpha.w == 1.0 ? a0 : pow(clamp(a0, 0.0, 1.0), 1.0 / max(uAlpha.w, 1e-3));
  float d = clamp((uAlpha.x + (1.0 - uAlpha.x) * ag) * (uGrey > 0.5 || uSharp > 0.5 ? max(uSight.x, 1.0) : 1.0), 0.0, 1.0);
  return uFogCut.x > 0.0 && densOf(a) >= 1.0 ? 1.0 : d;   // solid for the fog
}
/**
 * mural-geometry.js texelModel after gradeTexel: what a texel (straight rgb, alpha a) lets by, for the light (gMode 0)
 * or the overlay (2). pane: the pane map's weight; paneW: how far colour counts; dens: the texel's density.
 */
vec3 colourOf(vec3 rgb, float a, float pane, float paneW, out float dens) {
  float a0 = uAlpha.z > 0.5 ? 1.0 - a : a;
  dens = densOf(a);
  // Past full, Gain holds the hue at full and mixes towards white, all white at WHITE_AT.
  if (uGrade2.y > 0.5) rgb = vec3(1.0) - rgb;
  float l = dot(rgb, vec3(0.2126, 0.7152, 0.0722));
  rgb = max(l + (rgb - l) * uGrade.y, vec3(0.0));
  rgb = pow(min(rgb, vec3(1.0)), vec3(uGrade.z)) * uGrade.x;
  float hiC = max(rgb.r, max(rgb.g, rgb.b));
  if (hiC > 1.0) { rgb /= hiC; rgb += (vec3(1.0) - rgb) * min(1.0, (1.0 - 1.0 / hiC) / ${(1 - 1 / WHITE_AT).toFixed(6)}); }
  rgb = clamp(rgb + uGrade2.x, 0.0, 1.0);
  // Alpha Gain fades the texel at Gain 1 towards clear by fG. Colour counts on the panes: kc falls to 0 towards clear
  // holes, solids and the rim between them.
  float densF = densFullOf(a), fG = densF > 1e-6 ? clamp(dens / densF, 0.0, 1.0) : 0.0;
  float kc = clamp(min(a0 / ${HOLE_ALPHA.toFixed(4)}, (1.0 - a0) / ${SOLID_EDGE.toFixed(4)}), 0.0, 1.0) * clamp(densF / ${HOLE_ALPHA.toFixed(4)}, 0.0, 1.0) * pane * paneW * (gMode > 1.5 || uSharp > 0.5 ? uSight.y : 1.0);
  // mural-geometry.js hueOf.
  float mC = max(rgb.r, max(rgb.g, rgb.b)), wC = clamp(mC / ${HUE_FLOOR.toFixed(4)}, 0.0, 1.0);
  vec3 hue = mC > 1e-6 ? vec3(1.0 - wC) + wC * rgb / mC : vec3(1.0);
  vec3 img = clamp(vec3(1.0) - fG * (vec3(1.0) - (1.0 - densF) * (vec3(1.0 - kc) + kc * hue * uTint)), 0.0, 1.0);
  // The paint as what it stops (1 − paint), so thick steps and several murals multiply as the light's do.
  if (uPaint > 0.5) img = clamp(vec3(1.0) - fG * densF * kc * rgb * uTint, 0.0, 1.0);
  if (gMode > 1.5) img = vec3(1.0) - pane * (vec3(1.0) - img);
  return img;
}

/** Mask texels per image texel here (throughRay sets it): above 1.5 the sharp read steepens alpha steps by it. */
float gSharp = 1.0;
/** mural-geometry.js wallRead: one read of the image at q, after the warp and before Tile. */
vec3 wallRead(vec2 q, float level, float lod, vec2 gapW, vec3 fill, float fg, out float fillW) {
  float cov = 1.0;
  if (uFxTile > 0.5) q = fxTile(q, uFxTile);
  else {
    // The edge blends into Fill outwards only: a blend inside the image draws a dark line at a door's ends.
    vec2 inside = min(q, 1.0 - q) * abs(uScale);
    cov = ramp(inside.x + 0.5 * gapW.x, gapW.x) * ramp(inside.y + 0.5 * gapW.y, gapW.y);
    q = clamp(q, 0.0, 1.0);
  }
  fillW = uFxTile > 0.5 ? 0.0 : 1.0 - cov;
  bool sight = gMode > 0.5 && gMode < 1.5;
  if (sight && !(cov > 0.0)) return vec3(fg);
  if (!(cov > 0.0)) return fill;
  if (uScale.x < 0.0) q.x = 1.0 - q.x;
  if (uScale.y < 0.0) q.y = 1.0 - q.y;
  // The overlay blends the results of the four nearest texels. A smoothed texel at a bar's edge reads as a dark pane.
  if (gMode > 1.5 && uGrey > 0.5) {
    vec3 imgO = vec3(0.0);
    {
      vec2 pT = clamp(q, 0.0, 1.0) * uTexSize - 0.5, i0 = floor(pT), fT = pT - i0;
      for (int t = 0; t < 4; t++) {
        vec2 o = vec2(mod(float(t), 2.0), floor(float(t) / 2.0));
        vec2 qn = (clamp(i0 + o, vec2(0.0), uTexSize - 1.0) + 0.5) / uTexSize;
        vec4 cs = texture2D(uImage, vec2(qn.x, qn.y / uRows));
        vec3 rs = uPremult > 0.5 ? (cs.a > 1e-4 ? cs.rgb / cs.a : vec3(0.0)) : cs.rgb;
        float ps = uPane > 0.5 ? texture2D(uImage, vec2(qn.x, (uRows - 1.0 + qn.y) / uRows)).r : 1.0;
        float ds;
        vec3 im = colourOf(rs, cs.a, ps, 1.0, ds);
        float ts = 1.0 - ds;
        // A texel the eye can't see through is seen round (1). The ramp matches the mask's cut, so nothing jumps at Limited.
        vec3 v = mix(vec3(1.0), im, smoothstep(${(SIGHT.limited - 2 * EYE_CUT_W).toFixed(4)}, ${SIGHT.limited.toFixed(4)}, ts));
        vec2 w2 = mix(vec2(1.0) - fT, fT, o);
        imgO += v * w2.x * w2.y;
      }
    }
    return cov >= 1.0 ? imgO : fill + (imgO - fill) * cov;
  }
  vec3 rgb; float a;
  float paneW = 1.0, holeW = 1.0;   // how far a blurred read counts as a pane, and as more than a hole
  if (uBlurLevels > 0.5 && lod > 0.0 && lod >= level) {
    // The eye sees with its clearest part: nine reads of the opened copies, 3 × 3 across its span, each block a sixth
    // of the span. Other passes take one read of the blurred copies.
    bool open = uGrey > 0.5 && uEyeSize > 0.0;
    float l = clamp(open ? lod - log2(6.0) : lod, 0.0, uBlurLevels - 1.0), k0 = floor(l), k1 = min(uBlurLevels - 1.0, k0 + 1.0);
    vec2 span = gapW / max(abs(uScale), vec2(1e-3)) / 3.0;
    // The clearest within each copy, then the blend: blending first loses a gap that only the finer copy holds.
    vec4 c0 = vec4(0.0), c1 = vec4(0.0);
    float d0 = 2.0, d1 = 2.0;
    vec2 oBest = vec2(0.0);
    for (int s = 0; s < 9; s++) {
      float fs = float(s), row = floor(fs / 3.0);
      if (!open && s > 0) break;
      vec2 o = open ? vec2(fs - 3.0 * row - 1.0, row - 1.0) * span : vec2(0.0);
      bool smoothR = uGrey > 0.5 && uGrey < 1.5;
      vec4 x0 = smoothR ? blurCopySmooth(q + o, k0) : blurCopy(q + o, k0), x1 = smoothR ? blurCopySmooth(q + o, k1) : blurCopy(q + o, k1);
      float e0 = uAlpha.z > 0.5 ? 1.0 - x0.a : x0.a, e1 = uAlpha.z > 0.5 ? 1.0 - x1.a : x1.a;
      if (e0 < d0) { d0 = e0; c0 = x0; oBest = o; }
      if (e1 < d1) { d1 = e1; c1 = x1; }
    }
    vec4 c = mix(c0, c1, l - k0);
    // Smoothing leaves a faint ghost of the solid at a hole's edge: read it as clear.
    if (open) {
      float ca = uAlpha.z > 0.5 ? 1.0 - c.a : c.a;
      float keep = smoothstep(0.1, 0.3, ca);
      c = uAlpha.z > 0.5 ? vec4(c.rgb, 1.0 - ca * keep) : c * keep;
    }
    a = c.a;
    rgb = a > 1e-4 ? c.rgb / a : vec3(0.0);
    // mural-geometry.js blurPaneW: a blurred read between a solid and a hole looks like a dark pane, so the sharp copy
    // decides whether colour counts. holeW keeps the overlay from dimming where the clearest read lies in a hole.
    float ao = blurCopy(q + oBest, 0.0).a;
    float aoG = uAlpha.z > 0.5 ? 1.0 - ao : ao;
    paneW = clamp(min(aoG / ${HOLE_ALPHA.toFixed(4)}, (1.0 - aoG) / ${SOLID_EDGE.toFixed(4)}), 0.0, 1.0);
    if (open) holeW = clamp(aoG / ${HOLE_ALPHA.toFixed(4)}, 0.0, 1.0);
  } else {
    // Half a texel of clamp keeps the read inside its own row of the stack.
    q.y = clamp(q.y, 0.5 / uTexSize.y, 1.0 - 0.5 / uTexSize.y);
    vec4 c = texture2D(uImage, vec2(q.x, (level + q.y) / uRows));
    rgb = uPremult > 0.5 ? (c.a > 1e-4 ? c.rgb / c.a : vec3(0.0)) : c.rgb;
    a = c.a;
    // Redraw the alpha step between the four texels about one mask texel wide, along the blend's own contour.
    if (gSharp > 1.5) {
      vec2 tq = q * uTexSize - 0.5, iq = floor(tq);
      float lo4 = 1.0, hi4 = 0.0;
      for (int t = 0; t < 4; t++) {
        vec2 o = vec2(mod(float(t), 2.0), floor(float(t) / 2.0));
        vec2 qn = (clamp(iq + o, vec2(0.0), uTexSize - 1.0) + 0.5) / uTexSize;
        float an = texture2D(uImage, vec2(qn.x, (level + qn.y) / uRows)).a;
        lo4 = min(lo4, an); hi4 = max(hi4, an);
      }
      if (hi4 - lo4 > 0.02) a = lo4 + (hi4 - lo4) * clamp(((a - lo4) / (hi4 - lo4) - 0.5) * gSharp + 0.5, 0.0, 1.0);
    }
  }
  float dens;
  if (sight) {
    dens = densOf(a);
    // mural-geometry.js texelSight.
    float gi = 1.0 - dens;
    return vec3(cov >= 1.0 ? gi : mix(fg, gi, cov));
  }
  // mural-geometry.js paneMap: 1 in a pane, 0 along the rim between a solid and a hole.
  float pane = (uPane > 0.5 ? texture2D(uImage, vec2(q.x, (uRows - 1.0 + clamp(q.y, 0.5 / uTexSize.y, 1.0 - 0.5 / uTexSize.y)) / uRows)).r : 1.0) * holeW;
  vec3 img = colourOf(rgb, a, pane, paneW, dens);
  return cov >= 1.0 ? img : fill + (img - fill) * cov;
}
/** mural-geometry.js wallTexel: the light through the wall at w (shares of the wall, from the top). */
vec3 wallT(vec2 w, float level, float lod, vec2 gapW, inout float fillW) {
  // mural-geometry.js fillTransmission.
  vec3 fill = uFxTile > 0.5 && uSolid < 0.5 ? vec3(1.0) : uPaint > 0.5 ? vec3(1.0) - uFill.a * uFill.rgb : mix(vec3(1.0), uFill.rgb, uFill.a);
  float fg = max(fill.r, max(fill.g, fill.b));
  if (uSolid > 0.5) { fillW = 1.0; return gMode > 0.5 && gMode < 1.5 ? vec3(fg) : fill; }
  // mural-geometry.js imageQ.
  w.x -= uSway * (1.0 - w.y) * (1.0 - w.y);
  vec2 d = w - 0.5 - uOffset;
  vec2 dw = vec2(d.x * uRot.z, d.y);
  d = vec2((uRot.x * dw.x + uRot.y * dw.y) / uRot.z, -uRot.y * dw.x + uRot.x * dw.y);
  vec2 q = d / max(abs(uScale), vec2(1e-3)) + 0.5;
  // Swirl speed crossfades two reads. They are turns of a loop: GLSL inlines every call, so wallRead keeps one call site.
  float shim = 1.0, flow = 0.0;
  vec2 qB = q;
  q = fxWarp2(q, uFxA, uFxB, uFxC, uFxD, qB, shim); if (uFxD.w > 0.5) flow = clamp(uFxD.z, 0.0, 1.0);
  vec3 sum = vec3(0.0);
  float fw = 0.0;
  for (int pass = 0; pass < 2; pass++) {
    float wt = pass == 0 ? 1.0 - flow : flow;
    if (!(wt > 0.0)) continue;
    float f1;
    vec3 t1 = wallRead(pass == 0 ? q : qB, level, lod, gapW, fill, fg, f1);
    sum += t1 * wt; fw += f1 * wt;
  }
  fillW = fw;
  return gMode > 0.5 || uPaint > 0.5 ? sum : sum * shim;
}
void clipLinear(float f0, float fv, float a, float b, inout float lo, inout float hi) {
  if (abs(fv) < 1e-9) { if (f0 < a || f0 > b) { lo = 1.0; hi = 0.0; } return; }
  float t1 = (a - f0) / fv, t2 = (b - f0) / fv;
  lo = max(lo, min(t1, t2));
  hi = min(hi, max(t1, t2));
}
/** Where the ray from floor point O crosses the wall's line, in image texels (along, up). */
vec2 crossTexels(vec3 O, vec3 V) {
  vec3 Vp = uKind < 0.5 ? uLight - O : V;
  float d0 = dot(O.xy - uA, uN), dv = dot(Vp.xy, uN);
  float t = abs(dv) > 1e-9 ? -d0 / dv : 0.0;
  vec3 X = O + t * Vp;
  return vec2(dot(X.xy - uA, uE) / uLen * abs(uURange.y - uURange.x) * uTexSize.x / max(abs(uScale.x), 1e-3),
              X.z / (uTop - uBottom) * uTexSize.y / max(abs(uScale.y), 1e-3));
}
/** mural-geometry.js throughRay: the light let through along one ray (one bulb point of n). Alpha: the share Fill stops. */
vec4 throughRay(vec3 O, vec3 V, float n, out float fl) {
  vec2 rel = O.xy - uA;
  float d0 = dot(rel, uN), dv = dot(V.xy, uN);
  // Within the soft width on the light's side, read the mirror point behind the wall.
  float dist = abs(d0) - uHalf;
  bool crosses = abs(dv) > 1e-9 && -d0 / dv >= 0.0 && -d0 / dv <= 1.0;
  bool front = uSoft > 0.0 && !crosses && dist < uSoftFront;
  fl = front ? clamp(1.0 - dist / uSoftFront, 0.0, 1.0) : 1.0;
  if (front) {
    O.xy -= 2.0 * d0 * uN;
    if (uKind < 0.5) V.xy += 2.0 * d0 * uN;
    rel = O.xy - uA;
    d0 = dot(rel, uN); dv = dot(V.xy, uN);
  }
  // mural-geometry.js bulbGap.
  float gap = 0.0, tw = abs(dv) > 1e-9 ? clamp(-d0 / dv, 0.0, 1.0) : 0.5;
  if (n > 1.0 && uBulb > 0.0) gap = 2.0 * tw * (uKind < 0.5 ? uBulb : length(V) * uBulb) / sqrt(n);
  // The eye is a disc: its rays to one floor point cross the wall over a stretch this wide.
  if (uGrey > 0.5 && uKind < 0.5) gap = max(gap, uEyeSize * tw);
  // The soft edges' width where the ray crosses the wall.
  float es = uSoft > 0.0 ? uSoft * (uKind < 0.5 ? max(0.0, 1.0 - tw) : 1.0) : 0.0;
  vec2 eA = edgeSoft(uSoftFree.x, es, gap), eB = edgeSoft(uSoftFree.y, es, gap), eZ = edgeSoft(uSoftFree.z, es, gap);
  float lo = 0.0, hi = 1.0;
  clipLinear(O.z, V.z, uCast.x - eZ.y - 0.5 * eZ.x, uCast.y + eZ.y + 0.5 * eZ.x, lo, hi);
  clipLinear(dot(rel, uE), dot(V.xy, uE), -eA.y - 0.5 * eA.x, uLen + eB.y + 0.5 * eB.x, lo, hi);
  bool thin = uHalf < 1e-3;
  if (thin) {
    if (abs(dv) < 1e-9) return vec4(1.0, 1.0, 1.0, 0.0);
    float tc = -d0 / dv;
    if (tc < lo || tc > hi) return vec4(1.0, 1.0, 1.0, 0.0);
    lo = tc; hi = tc;
  } else clipLinear(d0, dv, -uHalf, uHalf, lo, hi);
  if (hi < lo) return vec4(1.0, 1.0, 1.0, 0.0);
  // mural-geometry.js stepsPerSample, steps and levelFor.
  float span = hi - lo;
  float du = abs(span * dot(V.xy, uE)) / uLen * abs(uURange.y - uURange.x) * uTexSize.x / max(abs(uScale.x), 1e-3);
  float dvt = abs(span * V.z) / (uTop - uBottom) * uTexSize.y / max(abs(uScale.y), 1e-3);
  float cap = n > 1.0 ? min(uMaxSteps, max(3.0, floor(4.0 * uMaxSteps / n))) : uMaxSteps;
  float ns = thin ? 1.0 : clamp(ceil(max(du, dvt) * ${STEPS_PER_TEXEL.toFixed(2)}) + 1.0, 2.0, min(${MAX_SAMPLES}.0, cap));
  float level = thin ? 0.0 : clamp(ceil(log2(max(1.0, max(du, dvt) / ns)) - 1e-6), 0.0, uLevels - 1.0);
  // mural-geometry.js gapLod.
  float lod = 0.0;
  vec2 gapW = vec2(gap * abs(uURange.y - uURange.x) / uLen, gap / (uTop - uBottom));
  if (gap > 0.0) {
    float su = gapW.x * uTexSize.x / max(abs(uScale.x), 1e-3), sv = gapW.y * uTexSize.y / max(abs(uScale.y), 1e-3);
    lod = log2(max(1.0, max(su, sv)));
  }
  // m: the image texels that one mask texel's step on the floor spans on the wall. The bulb's blur gt limits gSharp.
  {
    vec2 c0 = crossTexels(O, V), cx = crossTexels(O + vec3(uTexel, 0.0, 0.0), V), cy = crossTexels(O + vec3(0.0, uTexel, 0.0), V);
    float m = max(length(cx - c0), length(cy - c0));
    float gt = max(gapW.x * uTexSize.x / max(abs(uScale.x), 1e-3), gapW.y * uTexSize.y / max(abs(uScale.y), 1e-3));
    gSharp = uSharp > 0.5 ? 1.0 / max(1e-3, max(m, gt)) : 1.0;
  }
  // The least any step lets through, darkened for a path longer than the thickness.
  float k = thin ? 1.0 : max(1.0, span * length(V.xy) / (2.0 * uHalf));
  vec3 least = vec3(1.0);
  float solid = 0.0, fillW = 0.0;
  for (int i = 0; i < ${MAX_SAMPLES}; i++) {
    if (float(i) >= ns) break;
    vec3 X = O + (lo + span * (float(i) + 0.5) / ns) * V;
    float al = dot(X.xy - uA, uE);
    float cov = min(ramp(al + eA.y, eA.x), ramp(uLen - al + eB.y, eB.x)) * ramp(min(X.z - uCast.x, uCast.y - X.z) + eZ.y, eZ.x);
    if (!(cov > 0.0)) continue;
    vec2 w = vec2(mix(uURange.x, uURange.y, clamp(al / uLen, 0.0, 1.0)), (uTop - clamp(X.z, uCast.x, uCast.y)) / (uTop - uBottom));
    vec3 tw = wallT(w, level, lod, gapW, fillW);
    least = min(least, vec3(1.0) - cov * (vec3(1.0) - tw));
    // Where the image lets nothing by it counts as wall, as Fill does: Penumbra's shadow darkness leaves it dark.
    solid = max(solid, cov * max(fillW * uFill.a, gMode < 0.5 && uSharp < 0.5 ? 1.0 - smoothstep(0.0, 0.03, max(tw.r, max(tw.g, tw.b))) : 0.0));
  }
  // The caller applies the fade fl: the eye shadow fades after its cut at Limited.
  return vec4(pow(max(least, vec3(0.0)), vec3(k)), solid);
}
vec4 shadeAt(vec2 P) {
  vec3 O = vec3(P, uFloor);
  float n = uBulb > 0.0 ? uLightN : 1.0;
  vec4 sum = vec4(0.0);
  vec3 sumC = vec3(0.0);
  float flSum = 0.0;
  for (int i = 0; i < ${MAX_LIGHT_SAMPLES}; i++) {
    if (float(i) >= n) break;
    // mural-geometry.js bulbOffset and rigSample.
    vec2 o = vec2(0.0);
    if (n > 1.0) { float r = sqrt((float(i) + 0.5) / n), a = float(i) * 2.399963229728653; o = r * vec2(cos(a), sin(a)); }
    vec3 V;
    if (uKind < 0.5) V = uLight + vec3(uBulb * o, 0.0) - O;
    else {
      vec3 d = uLight;
      if (n > 1.0) {
        vec3 e1 = abs(d.z) < 0.99 ? normalize(vec3(-d.y, d.x, 0.0)) : vec3(1.0, 0.0, 0.0);
        vec3 e2 = cross(d, e1);
        d = normalize(d + uBulb * (o.x * e1 + o.y * e2));
        d.z = max(d.z, 1e-3);
      }
      V = d * ((uTop - uFloor + 1.0) / max(d.z, 1e-3));
    }
    // j 0: the ray; j 1: the overlay's colour along it. GLSL inlines every call and Direct3D unrolls the loops, so
    // throughRay keeps ONE call site: sixteen copies took minutes to compile.
    float fl = 0.0;
    vec4 r = vec4(0.0);
    for (int j = 0; j < 2; j++) {
      bool colour = j == 1;
      if (colour && uGrey < 1.5) break;
      gMode = colour ? 2.0 : (uGrey > 0.5 ? 1.0 : 0.0);
      float flj;
      vec4 rj = throughRay(O, V, n, flj);
      if (colour) { sumC += rj.rgb; continue; }
      r = rj; fl = flj;
    }
    flSum += fl;
    if (uGrey < 0.5) r = vec4(vec3(1.0) - fl * (vec3(1.0) - r.rgb), r.a * fl);
    sum += r;
  }
  // Alpha is mural-geometry.js solidAlpha. Premultiplied, colour and alpha multiply alike over several murals.
  if (uAdd > 0.5) return vec4(vec3(1.0) - sum.rgb / n, sum.a / n);
  if (uGrey > 0.5) {
    float g = max(sum.r, max(sum.g, sum.b)) / n;
    // Foundry's lighting and fog both read its vision mask, so the mask says seen or hidden, cut at Limited as the token
    // test is. The overlay carries how much a pane lets by.
    float s = smoothstep(${(SIGHT.limited - EYE_CUT_W).toFixed(3)}, ${(SIGHT.limited + EYE_CUT_W).toFixed(3)}, g);
    if (uGrey > 1.5) {
      vec3 o = mix(vec3(1.0), clamp(sumC / n, 0.0, 1.0), s);
      return vec4(vec3(1.0) - flSum / n * (vec3(1.0) - o), 1.0);
    }
    g = 1.0 - flSum / n * (1.0 - s);
    return vec4(vec3(g), 1.0);
  }
  float A = 1.0 - 0.5 * sum.a / n;
  return vec4(sum.rgb / n * A, A);
}
void main() {
  // Four samples on a rotated grid smooth the eye shadow's staircase. The loop keeps shadeAt at one call site.
  float cnt = uSS < 0.5 ? 1.0 : 4.0;
  vec4 acc = vec4(0.0);
  for (int k = 0; k < 4; k++) {
    if (float(k) >= cnt) break;
    vec2 o = cnt < 1.5 ? vec2(0.0) : k == 0 ? vec2(0.125, 0.375) : k == 1 ? vec2(-0.375, 0.125) : k == 2 ? vec2(-0.125, -0.375) : vec2(0.375, -0.125);
    acc += shadeAt(vWorld + uTexel * o);
  }
  gl_FragColor = acc / cnt;
}`;

/** A line group into the mask: its scratch holds the sum of what its pieces stop (rgb) and their Fill shares (alpha). */
const GROUP_FRAG = `
// highp: DRAW_VERT declares uRect too, and the two must match to link.
precision highp float;
varying vec2 vWorld;
uniform vec4 uRect;
uniform sampler2D uSum;
void main() {
  vec4 c = texture2D(uSum, (vWorld - uRect.xy) / uRect.zw);
  vec3 T = clamp(vec3(1.0) - c.rgb, 0.0, 1.0);
  float A = 1.0 - 0.5 * clamp(c.a, 0.0, 1.0);
  gl_FragColor = vec4(T * A, A);
}`;

/** The bulb's uniforms. `open`: the eye shadow reads the opened copies (openPyramid), which have a set for Invert. */
function bulbUniforms(rig, texture, lightSamples, open = false, invert = false) {
  const blur = (open && (invert ? texture.penumbraOpenInv : texture.penumbraOpen)) || texture.penumbraBlur, rects = new Float32Array(BLUR_LEVELS * 4);
  if (blur) blur.rects.forEach((r, k) => { if (k < BLUR_LEVELS) rects.set(r, k * 4); });
  const base = blur?.texture?.baseTexture;
  return {
    uBulb: rig.bulb > 0 ? rig.bulb : 0, uLightN: bulbSamples(rig, lightSamples),
    uBlur: blur?.texture ?? texture, uBlurRect: rects, uBlurSize: new Float32Array([blur?.W ?? 1, blur?.H ?? 1]),
    uBlurLevels: blur ? Math.min(BLUR_LEVELS, blur.rects.length) : 0,
    uBlurPremult: base && base.alphaMode === (PIXI.ALPHA_MODES?.NPM ?? 0) ? 0 : 1
  };
}

/** A blend mode that multiplies the mask by the drawing (dst × src), registered once per renderer. */
export function multiplyBlend(renderer) {
  if (renderer._penumbraMuralBlend != null) return renderer._penumbraMuralBlend;
  const gl = renderer.gl, id = 7272;
  renderer.state.blendModes[id] = [gl.DST_COLOR, gl.ZERO, gl.DST_ALPHA, gl.ZERO];   // rgb × rgb, alpha × alpha
  const pm = PIXI.utils?.premultiplyBlendMode;
  if (pm) { pm[0][id] = id; pm[1][id] = id; }
  renderer._penumbraMuralBlend = id;
  return id;
}

/** A blend mode that adds the drawing, alpha too: a line group's sums. */
function addBlend(renderer) {
  if (renderer._penumbraMuralAdd != null) return renderer._penumbraMuralAdd;
  const gl = renderer.gl, id = 7273;
  renderer.state.blendModes[id] = [gl.ONE, gl.ONE, gl.ONE, gl.ONE];
  const pm = PIXI.utils?.premultiplyBlendMode;
  if (pm) { pm[0][id] = id; pm[1][id] = id; }
  renderer._penumbraMuralAdd = id;
  return id;
}

/**
 * Compiles both mural programs ahead of the first draw, which would otherwise freeze the page (Direct3D is slowest).
 * The browser caches programs by source, so PIXI's own compile then finds them done. PIXI links twice, without and
 * with the attribute bound, so both links are warmed. Without the parallel extension a compile here would freeze too.
 */
export const warm = { started: false, how: null, ms: null, error: null };
export function warmUp(renderer) {
  const gl = renderer?.gl;
  if (warm.started || !gl || typeof gl.createProgram !== "function") return warm;
  warm.started = true;
  try {
    const ext = gl.getExtension("KHR_parallel_shader_compile");
    if (!ext) { warm.how = "no parallel compile"; return warm; }
    warm.how = "parallel";
    const t0 = performance.now(), jobs = [];
    for (const p of [PIXI.Program.from(DRAW_VERT, DRAW_FRAG), PIXI.Program.from(DRAW_VERT, GROUP_FRAG)]) {
      const vs = gl.createShader(gl.VERTEX_SHADER), fs = gl.createShader(gl.FRAGMENT_SHADER);
      gl.shaderSource(vs, p.vertexSrc); gl.compileShader(vs);
      gl.shaderSource(fs, p.fragmentSrc); gl.compileShader(fs);
      for (const bind of [false, true]) {
        const pr = gl.createProgram();
        gl.attachShader(pr, vs); gl.attachShader(pr, fs);
        if (bind) gl.bindAttribLocation(pr, 0, "aPos");
        gl.linkProgram(pr);
        jobs.push(pr);
      }
      jobs.shaders = [...(jobs.shaders ?? []), vs, fs];
    }
    const poll = () => {
      try {
        if (gl.isContextLost?.()) return;
        if (!jobs.every(pr => gl.getProgramParameter(pr, ext.COMPLETION_STATUS_KHR))) { requestAnimationFrame(poll); return; }
        for (const pr of jobs) gl.deleteProgram(pr);
        for (const sh of jobs.shaders ?? []) gl.deleteShader(sh);
        warm.ms = Math.round(performance.now() - t0);
      } catch (err) { warm.error = String(err); }
    };
    requestAnimationFrame(poll);
  } catch (err) { warm.error = String(err); }
  return warm;
}

/** The first paint's time in ms, PIXI's shader compile included. */
export const firstPaint = { ms: null };

export class MuralPainter {
  constructor(renderer) {
    this.renderer = renderer;
    this.program = PIXI.Program.from(DRAW_VERT, DRAW_FRAG);
    this.groupProgram = PIXI.Program.from(DRAW_VERT, GROUP_FRAG);
    this.empty = new PIXI.Container();
    this.scratch = null;
  }

  /** The scratch texture where a line group adds up, cleared to nothing stopped. */
  scratchFor(tw, th) {
    if (!this.scratch || this.scratch.destroyed) this.scratch = PIXI.RenderTexture.create({ width: tw, height: th, resolution: 1 });
    else if (this.scratch.width !== tw || this.scratch.height !== th) this.scratch.resize(tw, th);
    const base = this.scratch.baseTexture;
    if (base.clear?.setValue) base.clear.setValue([0, 0, 0, 0]); else base.clearColor = [0, 0, 0, 0];
    this.renderer.render(this.empty, { renderTexture: this.scratch, clear: true });
    return this.scratch;
  }

  /**
   * Draws the mask `rt` over layout.rect (world px) for `rig`. items: [{ mural, texture, footprint, group?, rig?,
   * eyeSize? }]; footprint is a flat convex polygon, or null for the whole rect.
   */
  paint(rt, layout, rig, items, opts = {}) {
    if (firstPaint.ms !== null || !items?.length) return this.paintNow(rt, layout, rig, items, opts);
    const t0 = performance.now();
    const out = this.paintNow(rt, layout, rig, items, opts);
    firstPaint.ms = Math.round(performance.now() - t0);
    return out;
  }

  paintNow(rt, layout, rig, items, { maxSteps = MAX_SAMPLES, lightSamples = 1, grey = false, supersample = false, eyeSize = 0, sharp = false, paint = false } = {}) {
    const r = this.renderer;
    const base = rt.baseTexture;
    if (base.clear?.setValue) base.clear.setValue([1, 1, 1, 1]); else base.clearColor = [1, 1, 1, 1];
    r.render(this.empty, { renderTexture: rt, clear: true });
    const blend = multiplyBlend(r);
    const [x, y, w, h] = layout.rect;
    const whole = [x, y, x + w, y, x + w, y + h, x, y + h];
    // Two or more pieces on one wall line add up in the scratch, then multiply in as one mural.
    const groups = new Map();
    for (const it of items) if (it.group != null) groups.set(it.group, [...(groups.get(it.group) ?? []), it]);
    for (const [k, g] of groups) if (g.length < 2) groups.delete(k);
    // The eye shadow gives each item its own rig, for the floor at its wall.
    const draw = (it, target, blendMode, add) => this.drawMural(it, target, blendMode, add, layout, it.rig ?? rig, whole, { maxSteps, lightSamples, grey, supersample, sharp, paint, eyeSize: it.eyeSize ?? eyeSize });
    for (const it of items) if (!groups.has(it.group)) draw(it, rt, blend, false);
    for (const g of groups.values()) {
      const sum = this.scratchFor(layout.tw, layout.th);
      for (const it of g) draw(it, sum, addBlend(r), true);
      const geom = new PIXI.Geometry().addAttribute("aPos", new Float32Array(whole), 2).addIndex(new Uint16Array([0, 1, 2, 0, 2, 3]));
      const shader = new PIXI.Shader(this.groupProgram, { uRect: new Float32Array(layout.rect), uSize: new Float32Array([layout.tw, layout.th]), uSum: sum });
      const state = PIXI.State.for2d();
      state.blendMode = blend;
      const mesh = new PIXI.Mesh(geom, shader, state, PIXI.DRAW_MODES.TRIANGLES);
      r.render(mesh, { renderTexture: rt, clear: false });
      mesh.destroy();
      geom.destroy();
    }
  }

  /** `add`: the mural's stopped light adds into a line group's scratch. */
  drawMural({ mural: m, texture, footprint }, target, blendMode, add, layout, rig, whole, { maxSteps, lightSamples, grey = false, supersample = false, eyeSize = 0, sharp = false, paint = false }) {
    const r = this.renderer;
    {
      if (!texture?.baseTexture || texture.baseTexture.destroyed) return;
      const poly = footprint ?? whole;
      const n = poly.length / 2;
      if (n < 3) return;
      const idx = [];
      for (let i = 1; i < n - 1; i++) idx.push(0, i, i + 1);
      const geom = new PIXI.Geometry().addAttribute("aPos", new Float32Array(poly), 2).addIndex(new Uint16Array(idx));
      const point = rig.kind === "point", look = m.look ?? LOOK_DEFAULTS;
      const shader = new PIXI.Shader(this.program, {
        uRect: new Float32Array(layout.rect), uSize: new Float32Array([layout.tw, layout.th]),
        uKind: point ? 0 : 1, uLight: new Float32Array(point ? [rig.x, rig.y, rig.z] : [rig.dx, rig.dy, rig.dz]), uFloor: rig.floor, uEyeSize: grey && eyeSize > 0 ? eyeSize : 0,
        uA: new Float32Array([m.ax, m.ay]), uE: new Float32Array([m.ex, m.ey]), uN: new Float32Array([m.nx, m.ny]), uLen: m.len,
        uHalf: m.half, uBottom: m.bottom, uTop: m.top, uCast: new Float32Array([m.castBottom ?? m.bottom, m.castTop ?? m.top]), uAlpha: new Float32Array([look.alphaLift ?? 0, look.alphaGain ?? 1, look.alphaInvert ? 1 : 0, look.alphaGamma ?? 1]), uFogCut: new Float32Array([look.fogFrost ?? 0, look.fogThr ?? 1]), uTint: new Float32Array(paneTint(look)), uSolid: m.solid ? 1 : 0,
        uFill: new Float32Array([look.fillR ?? 0, look.fillG ?? 0, look.fillB ?? 0, look.fillOpacity ?? 0]),
        uPremult: texture.baseTexture.alphaMode === (PIXI.ALPHA_MODES?.NPM ?? 0) ? 0 : 1, uImage: texture,
        uTexSize: new Float32Array([texture.width || 256, (texture.height || 256) / (texture.penumbraRows ?? texture.penumbraLevels ?? 1)]), uLevels: texture.penumbraLevels ?? 1,
        uRows: texture.penumbraRows ?? texture.penumbraLevels ?? 1, uPane: (texture.penumbraRows ?? 0) > (texture.penumbraLevels ?? 1) ? 1 : 0,
        uURange: new Float32Array([m.u0 ?? 0, m.u1 ?? 1]), uSway: m.sway ?? 0, uMaxSteps: maxSteps,
        uRot: new Float32Array([Math.cos((look.rotation ?? 0) * Math.PI / 180), Math.sin((look.rotation ?? 0) * Math.PI / 180), look.aspect ?? 1]), uGrade: new Float32Array([look.colourGain ?? 1, look.saturation ?? 1, 1 / (look.colourGamma ?? 1)]), uGrade2: new Float32Array([look.colourLift ?? 0, look.colourInvert ? 1 : 0]), uSight: new Float32Array([look.sightDensity ?? 1, look.sightTint ?? 1]),
        uScale: new Float32Array([look.scaleX, look.scaleY]), uOffset: new Float32Array([look.offsetX, look.offsetY]),
        uAdd: add ? 1 : 0, uGrey: grey === "overlay" ? 2 : grey ? 1 : 0, uSS: supersample ? 1 : 0, uSharp: sharp ? 1 : 0, uPaint: paint ? 1 : 0, uTexel: layout.texel ?? (layout.rect[2] / layout.tw),
        uFxA: new Float32Array((look.fx ?? FX_STILL).A), uFxB: new Float32Array((look.fx ?? FX_STILL).B), uFxC: new Float32Array((look.fx ?? FX_STILL).C), uFxD: new Float32Array((look.fx ?? FX_STILL).D ?? FX_STILL.D),
        uFxTile: fx.tileIndex(tileMode(look)),
        uSoft: m.soft ?? 0, uSoftFront: (m.soft ?? 0) * LIGHT_FRONT, uSoftFree: new Float32Array([m.softA ? 1 : 0, m.softB ? 1 : 0, m.softZ ? 1 : 0]),
        ...bulbUniforms(muralRig(m, rig), texture, lightSamples, !!grey && eyeSize > 0, !!m.look?.alphaInvert)
      });
      const state = PIXI.State.for2d();
      state.blendMode = blendMode;
      const mesh = new PIXI.Mesh(geom, shader, state, PIXI.DRAW_MODES.TRIANGLES);
      r.render(mesh, { renderTexture: target, clear: false });
      mesh.destroy();
      geom.destroy();
    }
  }

  destroy() { this.program?.destroy?.(); this.groupProgram?.destroy?.(); this.scratch?.destroy?.(true); }
}

/** The uniforms injectMural adds to a light's shader. */
export const MURAL_UNIFORMS = () => ({
  penumbraMuralMask: globalThis.PIXI?.Texture?.WHITE ?? null, penumbraMuralRect: new Float32Array([0, 0, 1, 1]), penumbraMuralOn: 0, penumbraMuralDarkness: 1,
  penumbraMuralFloorOn: 0, penumbraMuralFloor: new Float32Array([0, 0, 0]),
  penumbraMuralGain: 1, penumbraMuralLevel: 1
});

/**
 * A light shader's fragment source (GLSL 1 or 3) with its output multiplied by the mural mask, or null when the source
 * is unfamiliar. Penumbra's projection rewrite keeps calls named penumbra…(vUvs) on the light's real position, so the
 * call must keep that form.
 */
export function injectMural(src) {
  if (typeof src !== "string" || !src.includes("vUvs") || src.includes("penumbraMural(")) return null;
  const mainIdx = src.search(/void\s+main\s*\(\s*(?:void)?\s*\)\s*\{/);
  if (mainIdx < 0) return null;
  const open = src.indexOf("{", mainIdx);
  let depth = 0, close = -1;
  for (let i = open; i < src.length; i++) {
    if (src[i] === "{") depth++;
    else if (src[i] === "}" && --depth === 0) { close = i; break; }
  }
  if (close < 0) return null;
  const es3 = /#version\s+300\s+es/.test(src);
  let out = "gl_FragColor";
  if (es3 || !src.includes("gl_FragColor")) {
    const m = src.match(/out\s+(?:(?:highp|mediump|lowp)\s+)?vec4\s+(\w+)\s*;/);
    if (!m) return null;
    out = m[1];
  }
  const tex = es3 ? "texture" : "texture2D";
  const glsl = `
uniform sampler2D penumbraMuralMask;
uniform vec4 penumbraMuralRect;     // the mask's rect in this light's vUvs
uniform float penumbraMuralOn;
uniform float penumbraMuralDarkness;   // how much of the shadow shows: Penumbra's shadow darkness, 1 without it
uniform float penumbraMuralFloorOn;    // 1: the illumination layer, except under Penumbra's soft shadows
uniform vec3 penumbraMuralFloor;       // the scene's darkness colour
uniform float penumbraMuralGain;       // mural-geometry.js glowLight: multiplies the coloured part of what passes
uniform float penumbraMuralLevel;      // how much of the mask the background layer shows, by Brightness
vec3 penumbraMural(vec2 uv) {
  if (penumbraMuralOn < 0.5) return vec3(1.0);
  vec2 q = (uv - penumbraMuralRect.xy) / penumbraMuralRect.zw;
  if (q.x < 0.0 || q.y < 0.0 || q.x > 1.0 || q.y > 1.0) return vec3(1.0);
  vec4 m = ${tex}(penumbraMuralMask, q);
  // mural-geometry.js solidAlpha, premultiplied. Fill's share shows fully dark, as a wall.
  vec3 t = m.a > 1e-4 ? clamp(m.rgb / m.a, 0.0, 1.0) : vec3(0.0);
  float solid = clamp(2.0 * (1.0 - m.a), 0.0, 1.0);
  float hi = max(t.r, max(t.g, t.b)), lo = min(t.r, min(t.g, t.b));
  t *= 1.0 + (penumbraMuralGain - 1.0) * (hi > 1e-4 ? 1.0 - lo / hi : 0.0);
  return mix(vec3(1.0), t, mix(penumbraMuralDarkness, 1.0, solid) * penumbraMuralLevel);
}
`;
  // The illumination layer draws brightness levels and the brightest wins over the scene's darkness, so its shadow
  // scales towards that darkness: scaling towards black creases the light. The other layers scale towards nothing.
  return `${src.slice(0, mainIdx)}${glsl}\n${src.slice(mainIdx, close)}\n  { vec3 pnMural = penumbraMural(vUvs);
    if (penumbraMuralFloorOn > 0.5) ${out}.rgb = min(mix(penumbraMuralFloor * ${out}.a, ${out}.rgb, pnMural), vec3(${out}.a));
    else { ${out}.rgb = min(${out}.rgb * pnMural, vec3(1.0)); ${out}.a *= min(1.0, max(pnMural.r, max(pnMural.g, pnMural.b))); } }\n${src.slice(close)}`;
}
