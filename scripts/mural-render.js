/**
 * Penumbra – Wall Murals: the GPU side (PIXI 7, no Foundry).
 *
 * - MuralPainter draws a light's mask: a small RGB texture over the part of
 *   the world where its murals' shadows fall, white (all light through) where
 *   there's none. Each mural is one mesh over its footprint whose fragment
 *   shader does mural-geometry.js's transmissionAt for that floor point,
 *   multiplied into the mask (several murals: their transmissions multiply).
 * - injectMural patches a light shader's fragment source so its output is
 *   multiplied by the mask (colour too: stained glass tints the light).
 *   The call is penumbraMural(vUvs): Penumbra's animation rewrite (projection.js)
 *   keeps calls named penumbra…(vUvs) on the light's real position.
 */

import { SIGHT, EYE_EDGE, LIGHT_FRONT, MAX_SAMPLES, STEPS_PER_TEXEL, LOOK_DEFAULTS, MAX_LIGHT_SAMPLES, BLUR_LEVELS, FROST_TAN, FROST_LIGHT, HOLE_ALPHA, SOLID_EDGE, WHITE_AT, HUE_FLOOR, paneTint, bulbSamples, muralRig, tileMode } from "./mural-geometry.js";
import * as fx from "../kit/fx.js";

/** The warp's uniforms with nothing to warp (fx.js: mode −1). */
const FX_STILL = Object.freeze({ A: [0, 0.8, 0, 1], B: [0, 1, 0, -1], C: [0.5, 0.5, 1, 1], D: [0, 0, 0, 0] });
/** 0.24.0: Glass (mural-geometry.js GLASS_PARTS) as the shader's uGlass. */
const GLASS_INDEX = Object.freeze({ none: 0, bars: 1, gaps: 2 });

/** 0.15.16: half the width of the eye shadow's ramp at SIGHT.limited (below it, no sight). */
export const EYE_CUT_W = 0.05;

const DRAW_VERT = `
precision highp float;
attribute vec2 aPos;
uniform mat3 projectionMatrix;
uniform vec4 uRect;     // the mask's world rect
uniform vec2 uSize;     // the mask's size in texels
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
uniform float uEyeSize;   // 0.25.0: the eye shadow's eye is a disc this wide (px). 0.27.0: what its clearest part sees
uniform float uFloor;
uniform vec2 uA;          // the wall's end a
uniform vec2 uE;          // unit vector a → b
uniform vec2 uN;          // unit normal
uniform float uLen;
uniform float uHalf;      // half the thickness (px)
uniform float uBottom;
uniform float uTop;
uniform vec4 uAlpha;       // 0.19.0: the alpha grade: lift, gain, invert, gamma (0.20.0) (mural-geometry.js alphaGrade)
uniform vec2 uFogCut;      // 0.73.0: the fog only: (Frost, threshold); a texel with Frost × density above it is solid
uniform vec3 uTint;        // 0.19.0: the colour grade's Tint (the glass's colour)
uniform vec4 uFill;        // the rest of the wall (no repeat): colour, opacity
uniform float uSolid;      // 1: a solid stretch of wall (a door wall outside its doorway): all Fill (0.9.0)
uniform float uPremult;   // 1: the image's texels are premultiplied
uniform sampler2D uImage;
uniform vec2 uTexSize;     // the image's size in texels (how many steps a thick mural needs)
uniform vec3 uRot;        // Rotation (0.10.0): cos, sin, the wall's length ÷ height
uniform vec3 uGrade;      // 0.39.0: gain, saturation, 1 / gamma
uniform vec2 uGrade2;     // lift, invert
uniform vec2 uSight;      // 0.48.0: Sight density, Sight tint
uniform vec2 uScale;      // share of the wall one copy covers (negative: mirrored)
uniform vec2 uOffset;
uniform float uSway;       // the lean (mural-motion.js sway), a share of the wall at the top
uniform float uMaxSteps;   // Quality's most steps through a thick mural
uniform vec2 uCast;        // the heights that cast (the image's, cut: a door leaf in the lintel or the floor)
uniform vec2 uURange;      // a door piece's slice of the image (0, 1 for a whole wall)
uniform float uLevels;     // thickened copies stacked in uImage (mural-geometry.js dilate; 1 = just the image)
uniform float uBulb;       // the bulb (0.7.0): radius px (lamp) or tan of its angular radius (directional); 0 hard
uniform float uLightN;     // bulb points (mural-geometry.js bulbSamples)
uniform sampler2D uBlur;   // blurred copies (blurPyramid, laid out by pyramidLayout)
uniform vec4 uBlurRect[${BLUR_LEVELS}];
uniform vec2 uBlurSize;
uniform float uBlurLevels; // 0: none
uniform float uBlurPremult;
uniform float uAdd;        // 0.12.0: 1 = one piece of a line group: write what it stops (added up), not what it lets by
uniform float uFrost;      // 0.12.0: Frost's spread, FROST_TAN × Frost (wall px per px from the wall); 0 with Glass off
// 0.22.0: the panel kit's warp (Swirl, Ripple) and Tile (0 off, 1 repeat, 2 mirror): fx.js.
${fx.fxUniformsGlsl("uFx")}uniform float uSS;         // 0.15.15: 1 = four samples a texel (a rotated grid), averaged: the eye shadow's edges
uniform float uTexel;      // the mask's texel (world px), for uSS
uniform float uSharp;      // 0.53.0: 1: the sharp read when magnified (the eye shadow's rebuild), 0: plain
uniform float uPaint;      // 0.77.0: 1: the paint the view shows on the mural (1 − density × colour × Tint × Sight tint)
uniform float uGrey;       // 0.14.0: the eye shadow: 0 light; 1 its mask for Foundry's vision (0.20.0: seen or not, by
                           // SIGHT.limited); 2 its overlay (0.20.0): what each pane lets by, in its colour, 1 where hidden;
                           // 3 (0.24.0) the glass share seen (Frost and Ripple on the view): 1 − it, 1 where hidden
float gMode;               // what wallT reads now: 0 the light, 1 sight, 2 (0.24.0) the overlay, 3 the glass share
uniform float uGlass;      // 0.24.0: Glass: 0 none, 1 bars are glass, 2 gaps are glass (mural-geometry.js texelModel)
uniform float uRows;       // 0.24.0: rows stacked in uImage: the copies (uLevels), then the pane map (paneMap) if uPane
uniform float uPane;       // 0.24.0: 1 = the last row is the pane map
uniform float uSoft;       // 0.13.3: soft edges' width on the floor (px; 0 none)
uniform float uSoftFront;  // 0.15.0: how far the fade at the wall's line reaches in front of it (px)
uniform vec3 uSoftFree;    // 0.13.3: end a, end b, top and bottom: fade out past the edge (1) or not (0)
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
/**
 * 0.40.0 (the user: ropy, steppy edges on the eye shadow far from the wall, crunchy where the eye's size thins the
 * lead): the eye mask cuts each reading at Limited, and a cut through a bilinear reading of a magnified copy steps
 * along its texels. The eye mask reads its copies through a cubic B-spline instead (four bilinear reads), so the cut
 * runs smooth; other passes as before.
 */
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
/**
 * One reading of the image at q (after the warp, before Tile): mural-geometry.js wallTexel's read. 0.23.0: called once,
 * inside wallT's two-pass loop (Swirl speed's second reading), so it's inlined once (0.21.2's lesson).
 */
/** mural-geometry.js alphaGrade: the density of a texel of alpha a (Invert, Gamma, Lift, Gain). */
float densOf(float a) {
  float a0 = uAlpha.z > 0.5 ? 1.0 - a : a;
  float ag = uAlpha.w == 1.0 ? a0 : pow(clamp(a0, 0.0, 1.0), 1.0 / max(uAlpha.w, 1e-3));
  // 0.48.0: sight's own density (× Sight density) in the eye's passes; the light as graded.
  float d = clamp((uAlpha.x + (uAlpha.y - uAlpha.x) * ag) * (uGrey > 0.5 || uSharp > 0.5 ? uSight.x : 1.0), 0.0, 1.0);   // 0.59.0: the rebuild's drawings (uSharp) are sight's too
  return uFogCut.x > 0.0 && d * uFogCut.x > uFogCut.y ? 1.0 : d;
}
// 0.63.0: the density at Alpha Gain 1 (the rest of the grade kept): colourOf fades the texel at Gain 1 towards clear.
float densFullOf(float a) {
  float a0 = uAlpha.z > 0.5 ? 1.0 - a : a;
  float ag = uAlpha.w == 1.0 ? a0 : pow(clamp(a0, 0.0, 1.0), 1.0 / max(uAlpha.w, 1e-3));
  // 0.64.0: Sight density below 1 fades as Gain does (the texel at Sight density 1, mixed towards clear); above 1 it
  // thickens the texel as before.
  float d = clamp((uAlpha.x + (1.0 - uAlpha.x) * ag) * (uGrey > 0.5 || uSharp > 0.5 ? max(uSight.x, 1.0) : 1.0), 0.0, 1.0);
  return uFogCut.x > 0.0 && densOf(a) >= 1.0 ? 1.0 : d;   // 0.73.0: made solid for the fog: all of it
}
/**
 * mural-geometry.js texelModel: what a texel (straight rgb, alpha a) does to the light (gMode 0), the overlay (2) or
 * the glass share (3); pane: the pane map's weight; paneW: whether colour may count (0.32.0); dens: its density.
 */
vec3 colourOf(vec3 rgb, float a, float pane, float paneW, out float dens) {
  float a0 = uAlpha.z > 0.5 ? 1.0 - a : a;
  dens = densOf(a);
  vec3 img;
  if (gMode > 2.5) img = vec3(1.0 - (uGlass > 0.5 && uGlass < 1.5 ? dens : 1.0));   // 1 − the glass share
  else if (uGlass > 0.5 && uGlass < 1.5) img = clamp(vec3(1.0) - dens * (vec3(1.0) - uTint), 0.0, 1.0);
  else if (uGlass > 1.5) img = clamp(gMode > 1.5 ? uTint * (1.0 - pane * dens) : (1.0 - dens) * uTint, 0.0, 1.0);
  else {
    // 0.74.0 (mural-geometry.js gradeTexel): Invert first, Saturation, Gamma per channel, × Gain (past full, the hue
    // at full, then towards white by 1 − 1/hi, all white at WHITE_AT × full), + Lift.
    if (uGrade2.y > 0.5) rgb = vec3(1.0) - rgb;
    float l = dot(rgb, vec3(0.2126, 0.7152, 0.0722));
    rgb = max(l + (rgb - l) * uGrade.y, vec3(0.0));
    rgb = pow(min(rgb, vec3(1.0)), vec3(uGrade.z)) * uGrade.x;
    float hiC = max(rgb.r, max(rgb.g, rgb.b));
    if (hiC > 1.0) { rgb /= hiC; rgb += (vec3(1.0) - rgb) * min(1.0, (1.0 - 1.0 / hiC) / ${(1 - 1 / WHITE_AT).toFixed(6)}); }
    rgb = clamp(rgb + uGrade2.x, 0.0, 1.0);
    // (1 − density) × the glass's colour (rgb × Tint) on the panes (not holes, not solids, not the rim between them:
    // 0.24.0); the overlay dims by the panes only.
    // 0.46.0 (alphaGrade): the colour fades with the graded density below HOLE_ALPHA (Gain 0: no image).
    // 0.63.0 (the user's Nuke mockup): Alpha Gain fades the whole texel towards clear, colour too: the texel at Gain 1
    // (densF), mixed towards clear by dens ÷ densF (mural-geometry.js texelModel).
    float densF = densFullOf(a), fG = densF > 1e-6 ? clamp(dens / densF, 0.0, 1.0) : 0.0;
    float kc = clamp(min(a0 / ${HOLE_ALPHA.toFixed(4)}, (1.0 - a0) / ${SOLID_EDGE.toFixed(4)}), 0.0, 1.0) * clamp(densF / ${HOLE_ALPHA.toFixed(4)}, 0.0, 1.0) * pane * paneW * ((gMode > 1.5 && gMode < 2.5) || uSharp > 0.5 ? uSight.y : 1.0);   // 0.48.0: Sight tint (0.59.0: the rebuild's too)
    // 0.76.0 (option C; mural-geometry.js texelModel / hueOf): (1 − density) × the colour's hue × Tint on the panes.
    float mC = max(rgb.r, max(rgb.g, rgb.b)), wC = clamp(mC / ${HUE_FLOOR.toFixed(4)}, 0.0, 1.0);
    vec3 hue = mC > 1e-6 ? vec3(1.0 - wC) + wC * rgb / mC : vec3(1.0);
    img = clamp(vec3(1.0) - fG * (vec3(1.0) - (1.0 - densF) * (vec3(1.0 - kc) + kc * hue * uTint)), 0.0, 1.0);
    // 0.77.0 (the user: sight as a painted sheet): the paint, as what it "stops" (1 − paint), so thick steps and
    // several murals multiply as the light's do: the colour itself (not its hue) × the density seen × Tint × Sight tint.
    if (uPaint > 0.5) img = clamp(vec3(1.0) - fG * densF * kc * rgb * uTint, 0.0, 1.0);
    if (gMode > 1.5) img = vec3(1.0) - pane * (vec3(1.0) - img);
  }
  return img;
}

// 0.53.0 (the user: dark glows round the panes and the hole where the image is magnified): how many mask texels one
// image texel spans here (throughRay sets it, at least 1). The sharp read keeps the step between two texels about
// one mask texel wide however far the image is magnified, instead of a blend across the whole texel.
float gSharp = 1.0;
vec3 wallRead(vec2 q, float level, float lod, vec2 gapW, vec3 fill, float fg, out float fillW) {
  float cov = 1.0;
  if (uFxTile > 0.5) q = fxTile(q, uFxTile);
  else {
    // 0.34.0 (the user: black lines where a door meets the walls beside it): the image's edge blends into Fill over
    // the gap (a bulb's spread) from its edge outwards only, not half inside: where the image runs to the wall's end
    // (Stretch), a door's solid Fill used to darken the image's last stretch inside, a dark line along the shadow.
    vec2 inside = min(q, 1.0 - q) * abs(uScale);
    cov = ramp(inside.x + 0.5 * gapW.x, gapW.x) * ramp(inside.y + 0.5 * gapW.y, gapW.y);
    q = clamp(q, 0.0, 1.0);
  }
  fillW = uFxTile > 0.5 ? 0.0 : 1.0 - cov;
  bool sight = gMode > 0.5 && gMode < 1.5;
  if (sight && !(cov > 0.0)) return vec3(fg);
  if (gMode > 2.5 && !(cov > 0.0)) return vec3(1.0);   // Fill is no glass
  if (!(cov > 0.0)) return fill;
  if (uScale.x < 0.0) q.x = 1.0 - q.x;
  if (uScale.y < 0.0) q.y = 1.0 - q.y;
  // 0.33.0 (the user: still black outlines along the bars, over darkness too, at Gain 0 as well): the eye shadow's
  // overlay is what the eye sees through, read sharp: the image's own texels (nearest, no smoothing between a bar
  // and a hole), across the eye's span the clearest (as its sight). A texel it can't see through itself (below
  // Limited: an opaque bar) is seen round, so it leaves the picture as it is; a pane colours it, a thinned solid dims
  // it. Smoothed readings (bilinear, blurred) made a bar's edge a dark part-pane, and every edge a black line.
  if (gMode > 1.5 && gMode < 2.5 && uGrey > 0.5) {
    // 0.41.0 (the user: still ropy steps far off, and inside the eye's 15 ft ghost copies of the lead lines and
    // crunchy edges): the texels' own overlays still (no smoothed reading turns a bar's edge into a dark pane), but
    // blended between the four texels round the point (the overlay smoothed, not the image), so edges run smooth
    // when the image is magnified. The eye's size no longer picks the clearest of nine single texels here (it came
    // out as stripes, copies of a hole's edge a third of the span apart): what's seen is the mask's (the opened
    // copies, smooth); the overlay is the colour of what's there.
    // The eye's size decides what's seen (the mask, the opened copies); the overlay is the colour of what's there.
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
        float ts = uGlass > 0.5 && uGlass < 1.5 ? 1.0 : 1.0 - ds;
        // 0.44.0 (the user: the look jumped as Alpha Gain went past 0.8; dense panes black till 0.95): a texel the eye
        // can't see through is seen round (1), one it sees through is its colour, and between the two the mask's own
        // soft cut (below Limited, where the mask closes): there both ramp together, so nothing jumps as a pane crosses Limited.
        vec3 v = mix(vec3(1.0), im, smoothstep(${(SIGHT.limited - 2 * EYE_CUT_W).toFixed(4)}, ${SIGHT.limited.toFixed(4)}, ts));
        vec2 w2 = mix(vec2(1.0) - fT, fT, o);
        imgO += v * w2.x * w2.y;
      }
    }
    return cov >= 1.0 ? imgO : fill + (imgO - fill) * cov;
  }
  vec3 rgb; float a;
  float paneW = 1.0, holeW = 1.0;   // 0.32.0: how much a blurred reading may count as a pane, and as not a hole (below)
  if (uBlurLevels > 0.5 && lod > 0.0 && lod >= level) {
    // 0.27.0 (the user: a rail at eye height still hid the far floor; averaging left bright rims): the eye shadow's
    // passes read the opened copies (bulbUniforms: each texel the clearest of the block it covers) at nine points
    // across the eye's span on the image (3 × 3, a third of it apart, each block a sixth of it: a reading reaches its
    // neighbours, so together they take in the span), the clearest: what the clearest part of the eye sees, Invert
    // counted. Other passes: one reading of the blurred copies, the average.
    bool open = uGrey > 0.5 && uEyeSize > 0.0;
    float l = clamp(open ? lod - log2(6.0) : lod, 0.0, uBlurLevels - 1.0), k0 = floor(l), k1 = min(uBlurLevels - 1.0, k0 + 1.0);
    vec2 span = gapW / max(abs(uScale), vec2(1e-3)) / 3.0;
    // The clearest in each of the two copies read, then between them (the clearest of a blend would blend away
    // a gap the finer copy holds).
    vec4 c0 = vec4(0.0), c1 = vec4(0.0);
    float d0 = 2.0, d1 = 2.0;
    vec2 oBest = vec2(0.0);
    for (int s = 0; s < 9; s++) {
      float fs = float(s), row = floor(fs / 3.0);
      if (!open && s > 0) break;
      vec2 o = open ? vec2(fs - 3.0 * row - 1.0, row - 1.0) * span : vec2(0.0);
      bool smoothR = uGrey > 0.5 && uGrey < 1.5;   // 0.40.0: the eye mask (above)
      vec4 x0 = smoothR ? blurCopySmooth(q + o, k0) : blurCopy(q + o, k0), x1 = smoothR ? blurCopySmooth(q + o, k1) : blurCopy(q + o, k1);
      float e0 = uAlpha.z > 0.5 ? 1.0 - x0.a : x0.a, e1 = uAlpha.z > 0.5 ? 1.0 - x1.a : x1.a;
      if (e0 < d0) { d0 = e0; c0 = x0; oBest = o; }
      if (e1 < d1) { d1 = e1; c1 = x1; }
    }
    vec4 c = mix(c0, c1, l - k0);
    // A reading between a hole and a solid comes back a faint ghost of the solid (the copies are smoothed): in the
    // clearest reading that's the edge of a hole, not a pane. Faint is clear there (Invert: faint holes solid).
    if (open) {
      float ca = uAlpha.z > 0.5 ? 1.0 - c.a : c.a;
      float keep = smoothstep(0.1, 0.3, ca);
      c = uAlpha.z > 0.5 ? vec4(c.rgb, 1.0 - ca * keep) : c * keep;
    }
    a = c.a;
    rgb = a > 1e-4 ? c.rgb / a : vec3(0.0);
    // 0.32.0 (the user: dark lines along the edges of shadows, and at Gain 0): a blurred reading where a solid meets a
    // hole is part-alpha with the solid's colour, so it read as a dark pane: the light and the overlay were darkened
    // along every soft edge. Whether colour counts is the image's own there (its sharp copy where the reading was
    // taken: a pane, not a hole or a solid), as texelModel has it. And the overlay doesn't dim where the eye's
    // clearest reading was taken in a hole (its part-alpha is the smoothing, not something seen through).
    float ao = blurCopy(q + oBest, 0.0).a;
    float aoG = uAlpha.z > 0.5 ? 1.0 - ao : ao;
    paneW = clamp(min(aoG / ${HOLE_ALPHA.toFixed(4)}, (1.0 - aoG) / ${SOLID_EDGE.toFixed(4)}), 0.0, 1.0);
    if (open) holeW = clamp(aoG / ${HOLE_ALPHA.toFixed(4)}, 0.0, 1.0);
  } else {
    // Level "level" of the stacked copies (never bleeding into the next: clamped half a texel inside).
    q.y = clamp(q.y, 0.5 / uTexSize.y, 1.0 - 0.5 / uTexSize.y);
    vec4 c = texture2D(uImage, vec2(q.x, (level + q.y) / uRows));
    rgb = uPremult > 0.5 ? (c.a > 1e-4 ? c.rgb / c.a : vec3(0.0)) : c.rgb;
    a = c.a;
    // 0.53.0: magnified, the alpha's step between its four texels is redrawn sharp: the blend's own contour (half
    // way between the lowest and highest of the four), its ramp gSharp times steeper, about a mask texel wide. Smooth
    // along a slanted edge (the blend's contour), sharp across it. The colour stays the blend's (bleedColour).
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
  // mural-geometry.js alphaGrade (0.19.0): the density, and whether the colour counts (not in a clear hole).
  float dens;
  if (sight) {
    dens = densOf(a);
    // mural-geometry.js texelSight: 1 − the density, whatever the colour; all of it through glass bars (0.24.0).
    float gi = uGlass > 0.5 && uGlass < 1.5 ? 1.0 : 1.0 - dens;
    return vec3(cov >= 1.0 ? gi : mix(fg, gi, cov));
  }
  // 0.24.0: the pane map (texelModel): 1 in a pane, 0 along the soft rim between a solid and a hole.
  float pane = (uPane > 0.5 ? texture2D(uImage, vec2(q.x, (uRows - 1.0 + clamp(q.y, 0.5 / uTexSize.y, 1.0 - 0.5 / uTexSize.y)) / uRows)).r : 1.0) * holeW;
  vec3 img = colourOf(rgb, a, pane, paneW, dens);
  if (gMode > 2.5) return cov >= 1.0 ? img : mix(vec3(1.0), img, cov);
  return cov >= 1.0 ? img : fill + (img - fill) * cov;
}
/** mural-geometry.js wallTexel (with gradeTexel, texelTransmission, fillTransmission): the light through the wall at w. */
vec3 wallT(vec2 w, float level, float lod, vec2 gapW, inout float fillW) {
  // mural-geometry.js fillTransmission: mix(1, colour, o).
  vec3 fill = uFxTile > 0.5 && uSolid < 0.5 ? vec3(1.0) : uPaint > 0.5 ? vec3(1.0) - uFill.a * uFill.rgb : mix(vec3(1.0), uFill.rgb, uFill.a);   // 0.77.0: Fill's paint
  float fg = max(fill.r, max(fill.g, fill.b));
  if (uSolid > 0.5) { fillW = 1.0; return gMode > 2.5 ? vec3(1.0) : gMode > 0.5 && gMode < 1.5 ? vec3(fg) : fill; }
  // mural-geometry.js imageQ: Sway, Offset, Rotation (in the wall's own units), Scale about the middle.
  w.x -= uSway * (1.0 - w.y) * (1.0 - w.y);
  vec2 d = w - 0.5 - uOffset;
  vec2 dw = vec2(d.x * uRot.z, d.y);
  d = vec2((uRot.x * dw.x + uRot.y * dw.y) / uRot.z, -uRot.y * dw.x + uRot.x * dw.y);
  vec2 q = d / max(abs(uScale), vec2(1e-3)) + 0.5;
  // 0.22.0: Swirl and Ripple (fx.js, its one call site: 0.21.2's lesson); then Tile (in wallRead).
  // 0.23.0 (kit 1.9.0): Swirl speed turns the vortex: two readings crossfaded (fxWarp2), the second only while it's on.
  float shim = 1.0, flow = 0.0;
  vec2 qB = q;
  // 0.38.0 (the user): the eye shadow bends with them too (its shimmer is the light's only, below).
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
  return gMode > 0.5 || uPaint > 0.5 ? sum : sum * shim;   // the shimmer is the light's only
}
void clipLinear(float f0, float fv, float a, float b, inout float lo, inout float hi) {
  if (abs(fv) < 1e-9) { if (f0 < a || f0 > b) { lo = 1.0; hi = 0.0; } return; }
  float t1 = (a - f0) / fv, t2 = (b - f0) / fv;
  lo = max(lo, min(t1, t2));
  hi = min(hi, max(t1, t2));
}
/** mural-geometry.js throughRay: the light let through along one ray (one bulb point of n); a: the share Fill stopped. */
/** 0.53.0: where the ray from floor point O (towards a point light: to its point; directional: along V) crosses the
 *  wall's line, in image texels (along, up). */
vec2 crossTexels(vec3 O, vec3 V) {
  vec3 Vp = uKind < 0.5 ? uLight - O : V;
  float d0 = dot(O.xy - uA, uN), dv = dot(Vp.xy, uN);
  float t = abs(dv) > 1e-9 ? -d0 / dv : 0.0;
  vec3 X = O + t * Vp;
  return vec2(dot(X.xy - uA, uE) / uLen * abs(uURange.y - uURange.x) * uTexSize.x / max(abs(uScale.x), 1e-3),
              X.z / (uTop - uBottom) * uTexSize.y / max(abs(uScale.y), 1e-3));
}
vec4 throughRay(vec3 O, vec3 V, float n, out float fl) {
  vec2 rel = O.xy - uA;
  float d0 = dot(rel, uN), dv = dot(V.xy, uN);
  // mural-geometry.js (0.14.2): the light's side within the soft width reads the mirror point behind the wall.
  float dist = abs(d0) - uHalf;
  bool crosses = abs(dv) > 1e-9 && -d0 / dv >= 0.0 && -d0 / dv <= 1.0;
  bool front = uSoft > 0.0 && !crosses && dist < uSoftFront;
  fl = front ? clamp(1.0 - dist / uSoftFront, 0.0, 1.0) : 1.0;   // 0.14.3: full on the line, fading on the light's side
  if (front) {
    O.xy -= 2.0 * d0 * uN;
    if (uKind < 0.5) V.xy += 2.0 * d0 * uN;
    rel = O.xy - uA;
    d0 = dot(rel, uN); dv = dot(V.xy, uN);
  }
  // mural-geometry.js bulbGap: the space between neighbouring bulb points' crossings (0: hard).
  float gap = 0.0, tw = abs(dv) > 1e-9 ? clamp(-d0 / dv, 0.0, 1.0) : 0.5;
  if (n > 1.0 && uBulb > 0.0) gap = 2.0 * tw * (uKind < 0.5 ? uBulb : length(V) * uBulb) / sqrt(n);
  // mural-geometry.js frostWidth (0.12.0): Frost's spread over the way from the wall to this point, if wider.
  gap = max(gap, uFrost * tw * length(V));
  // 0.25.0 (the user: the eye as five points made odd shapes and popped; a token at a fence still blocked): the eye
  // has a size (EYE_RADIUS). From a floor point, the rays to every part of the eye cross the wall over a stretch that
  // wide × tw (the share of the way to the eye where they cross). 0.27.0 (the user: a rail at eye height still hid the
  // far floor, and averaging dimmed what's seen, leaving bright rims): what's seen is the clearest part of that stretch
  // (wallRead: nine blurred readings across it, the clearest), not its average. Pressed to a fence: see-through; further back the stripes come
  // back crisp; it changes smoothly as the eye moves.
  if (uGrey > 0.5 && uKind < 0.5) gap = max(gap, uEyeSize * tw);
  // mural-geometry.js soft edges (0.13.3).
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
  // mural-geometry.js steps (per bulb point: stepsPerSample) and levelFor.
  float span = hi - lo;
  float du = abs(span * dot(V.xy, uE)) / uLen * abs(uURange.y - uURange.x) * uTexSize.x / max(abs(uScale.x), 1e-3);
  float dvt = abs(span * V.z) / (uTop - uBottom) * uTexSize.y / max(abs(uScale.y), 1e-3);
  float cap = n > 1.0 ? min(uMaxSteps, max(3.0, floor(4.0 * uMaxSteps / n))) : uMaxSteps;
  float ns = thin ? 1.0 : clamp(ceil(max(du, dvt) * ${STEPS_PER_TEXEL.toFixed(2)}) + 1.0, 2.0, min(${MAX_SAMPLES}.0, cap));
  float level = thin ? 0.0 : clamp(ceil(log2(max(1.0, max(du, dvt) / ns)) - 1e-6), 0.0, uLevels - 1.0);
  // mural-geometry.js gapLod: the blurred copy that fills the gap.
  float lod = 0.0;
  vec2 gapW = vec2(gap * abs(uURange.y - uURange.x) / uLen, gap / (uTop - uBottom));
  if (gap > 0.0) {
    float su = gapW.x * uTexSize.x / max(abs(uScale.x), 1e-3), sv = gapW.y * uTexSize.y / max(abs(uScale.y), 1e-3);
    lod = log2(max(1.0, max(su, sv)));
  }
  // 0.53.0: the sharp read's factor (gSharp, above): how many image texels one mask texel's step on the floor moves
  // the ray's crossing on the wall (both ways across the floor, the larger), never sharper than the bulb's own blur.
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
    // 0.64.0 (the user: Alpha Lift 1 should let no light by, as a wall): where the image itself lets nothing by, it
    // counts as wall too (Penumbra's shadow darkness doesn't lighten it), as Fill does.
    solid = max(solid, cov * max(fillW * uFill.a, gMode < 0.5 && uSharp < 0.5 ? 1.0 - smoothstep(0.0, 0.03, max(tw.r, max(tw.g, tw.b))) : 0.0));
  }
  // The fade across the wall's line (fl, above) is the caller's: the eye shadow fades after its threshold (0.14.2).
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
    // mural-geometry.js bulbOffset and rigSample: the i-th point of the bulb.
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
    // 0.21.2 (the user: a scene took minutes to open, the browser crashed; then it ran normally): ONE call of
    // throughRay in the whole shader. GLSL inlines each call site (and Windows' Direct3D compiler unrolls the loops),
    // and 0.21.1 had sixteen copies of the ray march (three for the eye band, one for the overlay's colour, times
    // four supersamples in main): minutes to compile. The band's heights and the colour ray are now turns of one loop.
    // j 0: the ray (0.25.0: the eye's size is in throughRay's blur, not more rays); j 1: the overlay's colour (or the
    // glass share) along the same ray (0.20.0). One loop, one call site.
    float fl = 0.0;
    vec4 r = vec4(0.0);
    for (int j = 0; j < 2; j++) {
      bool colour = j == 1;
      if (colour && uGrey < 1.5) break;
      gMode = colour ? (uGrey > 2.5 ? 3.0 : 2.0) : (uGrey > 0.5 ? 1.0 : 0.0);
      float flj;
      vec4 rj = throughRay(O, V, n, flj);
      if (colour) { sumC += rj.rgb; continue; }
      r = rj; fl = flj;
    }
    flSum += fl;
    if (uGrey < 0.5) r = vec4(vec3(1.0) - fl * (vec3(1.0) - r.rgb), r.a * fl);
    sum += r;
  }
  // Alpha: 1 − (the share Fill stopped) / 2 (mural-geometry.js solidAlpha), multiplied over murals. Stored
  // premultiplied (0.10.2: colour × alpha), so a Fill letting more through than the alpha holds stays in range;
  // multiplying murals together keeps it so (colours and alphas multiply alike).
  if (uAdd > 0.5) return vec4(vec3(1.0) - sum.rgb / n, sum.a / n);
  if (uGrey > 0.5) {
    float g = max(sum.r, max(sum.g, sum.b)) / n;
    // 0.15.16: sight below Limited is none, as the token test and fog have it (SIGHT.limited). 0.20.0 (the user: a
    // pane letting a third by came out near black, and darker the darker the scene): Foundry's vision mask is read by
    // its lighting and its fog both, so a grey there isn't a share of the view. The mask now says only seen or not
    // (cut at Limited); how much a pane lets by, and its colour, is the overlay's (uGrey 2), on the finished picture.
    float s = smoothstep(${(SIGHT.limited - EYE_CUT_W).toFixed(3)}, ${(SIGHT.limited + EYE_CUT_W).toFixed(3)}, g);
    if (uGrey > 1.5) {
      // 2: the overlay; 3 (0.24.0): 1 − the glass share seen (sumC: 1 − the glass share along the clearest eye ray).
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
  // 0.15.15 (the user: the eye shadow's edges "ropy" once zoomed out past a step in its texel): one sample a texel
  // is seen or not, a staircase that the texture's smoothing turns to rope. Four, on a rotated grid, give its edge
  // in-between greys. Colour and alpha average alike (premultiplied stays so).
  // 0.21.2: one call of shadeAt (each call site is a whole inlined copy): the four samples are turns of a loop.
  float cnt = uSS < 0.5 ? 1.0 : 4.0;
  vec4 acc = vec4(0.0);
  for (int k = 0; k < 4; k++) {
    if (float(k) >= cnt) break;
    vec2 o = cnt < 1.5 ? vec2(0.0) : k == 0 ? vec2(0.125, 0.375) : k == 1 ? vec2(-0.375, 0.125) : k == 2 ? vec2(-0.125, -0.375) : vec2(0.375, -0.125);
    acc += shadeAt(vWorld + uTexel * o);
  }
  gl_FragColor = acc / cnt;
}`;

/**
 * A line group into the mask (0.12.0): its pieces added up what they stop (rgb) and their Fill share (alpha) in
 * a scratch texture; here that becomes the light let through, 1 − Σ, multiplied in as one mural would be.
 */
const GROUP_FRAG = `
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

/**
 * The bulb's uniforms (0.7.0): its size, how many points, and the image's blurred copies (texture.penumbraBlur).
 * 0.27.0: the eye shadow's passes (`open`) read the opened copies instead (openPyramid; Invert's own).
 */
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

/** A blend mode that multiplies the mask by what's drawn (dst × src), registered once per renderer. */
export function multiplyBlend(renderer) {
  if (renderer._penumbraMuralBlend != null) return renderer._penumbraMuralBlend;
  const gl = renderer.gl, id = 7272;
  renderer.state.blendModes[id] = [gl.DST_COLOR, gl.ZERO, gl.DST_ALPHA, gl.ZERO];   // rgb × rgb, alpha × alpha
  const pm = PIXI.utils?.premultiplyBlendMode;
  if (pm) { pm[0][id] = id; pm[1][id] = id; }
  renderer._penumbraMuralBlend = id;
  return id;
}

/** A blend mode that adds what's drawn (src + dst, alpha too): a line group's sums (0.12.0). */
function addBlend(renderer) {
  if (renderer._penumbraMuralAdd != null) return renderer._penumbraMuralAdd;
  const gl = renderer.gl, id = 7273;
  renderer.state.blendModes[id] = [gl.ONE, gl.ONE, gl.ONE, gl.ONE];
  const pm = PIXI.utils?.premultiplyBlendMode;
  if (pm) { pm[0][id] = id; pm[1][id] = id; }
  renderer._penumbraMuralAdd = id;
  return id;
}

/*
 * 0.75.0 (the user: about 3 seconds before the scene updates the first time a wall becomes a mural): the mural
 * shader is big, and the browser compiles it the first time it's drawn (Windows' Direct3D compiler slowest). warmUp
 * hands the same two programs to the browser ahead of time, with KHR_parallel_shader_compile so nothing waits: the
 * browser keeps what it compiled (its program cache, keyed by the source), so PIXI's own compile at the first draw
 * finds it done. PIXI links twice (without, then with the attribute bound), so both are warmed. Without the
 * extension nothing is done (a compile there would freeze the page now instead of later). `warm` reports it.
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

/** 0.75.0: how long the first paint took (it includes PIXI compiling the shader, if the browser hadn't). */
export const firstPaint = { ms: null };

export class MuralPainter {
  constructor(renderer) {
    this.renderer = renderer;
    this.program = PIXI.Program.from(DRAW_VERT, DRAW_FRAG);
    this.groupProgram = PIXI.Program.from(DRAW_VERT, GROUP_FRAG);
    this.empty = new PIXI.Container();
    this.scratch = null;
  }

  /** The scratch texture a line group adds up in (0.12.0), the mask's size, cleared to nothing stopped. */
  scratchFor(tw, th) {
    if (!this.scratch || this.scratch.destroyed) this.scratch = PIXI.RenderTexture.create({ width: tw, height: th, resolution: 1 });
    else if (this.scratch.width !== tw || this.scratch.height !== th) this.scratch.resize(tw, th);
    const base = this.scratch.baseTexture;
    if (base.clear?.setValue) base.clear.setValue([0, 0, 0, 0]); else base.clearColor = [0, 0, 0, 0];
    this.renderer.render(this.empty, { renderTexture: this.scratch, clear: true });
    return this.scratch;
  }

  /**
   * Draw a mask: `rt` (layout.tw × layout.th) over layout.rect, for `rig`
   * (mural-geometry pointRig / directionalRig), from `items`: [{ mural,
   * texture (PIXI.Texture), footprint (flat polygon, or null = the whole rect) }].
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
    // Line groups (0.12.0): two or more pieces on one wall line add up in the scratch, then go in as one.
    const groups = new Map();
    for (const it of items) if (it.group != null) groups.set(it.group, [...(groups.get(it.group) ?? []), it]);
    for (const [k, g] of groups) if (g.length < 2) groups.delete(k);
    // An item may bring its own rig (0.15.12: the eye shadow, each mural over its own wall's floor).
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

  /** One mural into `target`: multiplied into a mask, or (add) what it stops added into a line group's scratch. */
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
        uRows: texture.penumbraRows ?? texture.penumbraLevels ?? 1, uPane: (texture.penumbraRows ?? 0) > (texture.penumbraLevels ?? 1) ? 1 : 0, uGlass: 0,   // 0.46.0: Glass dropped (the user: to come back as a way to fill the gaps)
        uURange: new Float32Array([m.u0 ?? 0, m.u1 ?? 1]), uSway: m.sway ?? 0, uMaxSteps: maxSteps,
        uRot: new Float32Array([Math.cos((look.rotation ?? 0) * Math.PI / 180), Math.sin((look.rotation ?? 0) * Math.PI / 180), look.aspect ?? 1]), uGrade: new Float32Array([look.colourGain ?? 1, look.saturation ?? 1, 1 / (look.colourGamma ?? 1)]), uGrade2: new Float32Array([look.colourLift ?? 0, look.colourInvert ? 1 : 0]), uSight: new Float32Array([look.sightDensity ?? 1, look.sightTint ?? 1]),
        uScale: new Float32Array([look.scaleX, look.scaleY]), uOffset: new Float32Array([look.offsetX, look.offsetY]),
        uAdd: add ? 1 : 0, uGrey: grey === "glass" ? 3 : grey === "overlay" ? 2 : grey ? 1 : 0, uSS: supersample ? 1 : 0, uSharp: sharp ? 1 : 0, uPaint: paint ? 1 : 0, uTexel: layout.texel ?? (layout.rect[2] / layout.tw), uFrost: FROST_LIGHT ? (look.frost ?? 0) * FROST_TAN : 0,   // 0.68.0: Frost no longer spreads the light

        uFxA: new Float32Array((look.fx ?? FX_STILL).A), uFxB: new Float32Array((look.fx ?? FX_STILL).B), uFxC: new Float32Array((look.fx ?? FX_STILL).C), uFxD: new Float32Array((look.fx ?? FX_STILL).D ?? FX_STILL.D),
        uFxTile: fx.tileIndex(tileMode(look)),
        uSoft: m.soft ?? 0, uSoftFront: m.softFront > 0 ? m.softFront : (m.soft ?? 0) * LIGHT_FRONT, uSoftFree: new Float32Array([m.softA ? 1 : 0, m.softB ? 1 : 0, m.softZ ? 1 : 0]),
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

/** The light-shader uniforms the patch adds (off until a mask is set). */
export const MURAL_UNIFORMS = () => ({
  penumbraMuralMask: globalThis.PIXI?.Texture?.WHITE ?? null, penumbraMuralRect: new Float32Array([0, 0, 1, 1]), penumbraMuralOn: 0, penumbraMuralDarkness: 1,
  penumbraMuralFloorOn: 0, penumbraMuralFloor: new Float32Array([0, 0, 0]),
  // 0.18.0: glass glow (illumination, coloration; 1: none) and the background's level by Brightness (1: whole).
  penumbraMuralGain: 1, penumbraMuralLevel: 1
});

/**
 * A light shader's fragment source with the mural mask multiplied into its
 * output (null if the source isn't one we understand). GLSL 1 and 3.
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
uniform float penumbraMuralDarkness;   // how much of the shadow shows (Penumbra's shadow darkness; 1 without it); Fill's share: all of it
uniform float penumbraMuralFloorOn;    // 1: the illumination layer (blended MAX over the scene's darkness)
uniform vec3 penumbraMuralFloor;       // the scene's darkness colour there
uniform float penumbraMuralGain;       // 0.18.0: glass glow, the coloured part of what passes × this (mural-geometry.js glowLight)
uniform float penumbraMuralLevel;      // 0.18.0: the background layer's share of the mask, by Brightness (Penumbra's filterLevel)
vec3 penumbraMural(vec2 uv) {
  if (penumbraMuralOn < 0.5) return vec3(1.0);
  vec2 q = (uv - penumbraMuralRect.xy) / penumbraMuralRect.zw;
  if (q.x < 0.0 || q.y < 0.0 || q.x > 1.0 || q.y > 1.0) return vec3(1.0);
  vec4 m = ${tex}(penumbraMuralMask, q);
  // Premultiplied (colour × alpha). The share stopped by Fill (alpha 1 − solid / 2) shows fully dark, as a wall.
  vec3 t = m.a > 1e-4 ? clamp(m.rgb / m.a, 0.0, 1.0) : vec3(0.0);
  float solid = clamp(2.0 * (1.0 - m.a), 0.0, 1.0);
  float hi = max(t.r, max(t.g, t.b)), lo = min(t.r, min(t.g, t.b));
  t *= 1.0 + (penumbraMuralGain - 1.0) * (hi > 1e-4 ? 1.0 - lo / hi : 0.0);
  return mix(vec3(1.0), t, mix(penumbraMuralDarkness, 1.0, solid) * penumbraMuralLevel);
}
`;
  // Illumination: each light draws a brightness level and the brightest wins over the scene's darkness, so the
  // shadow scales the light towards that darkness (towards black, a partly see-through mural crossed it partway
  // out from the lamp: creases at the hotspot's edge and where the dim light runs out). Other layers add, or
  // cover by their alpha: towards nothing.
  return `${src.slice(0, mainIdx)}${glsl}\n${src.slice(mainIdx, close)}\n  { vec3 pnMural = penumbraMural(vUvs);
    if (penumbraMuralFloorOn > 0.5) ${out}.rgb = min(mix(penumbraMuralFloor * ${out}.a, ${out}.rgb, pnMural), vec3(${out}.a));
    else { ${out}.rgb = min(${out}.rgb * pnMural, vec3(1.0)); ${out}.a *= min(1.0, max(pnMural.r, max(pnMural.g, pnMural.b))); } }\n${src.slice(close)}`;
}
