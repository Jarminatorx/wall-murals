import * as fx from "../../../kit/fx.js";
import { HOLE_ALPHA, SOLID_EDGE } from "../look/texel.js";
import { EYE_CUT_W, SIGHT } from "../sight/runs.js";

export const WALL_TEXEL = `/** ramp: a box filter's share of an edge "inside" px inside it, "width" wide (0: hard). */
float ramp(float inside, float width) { return width > 0.0 ? clamp(0.5 + inside / width, 0.0, 1.0) : (inside >= 0.0 ? 1.0 : 0.0); }
${fx.FX_WARP_GLSL}
/** Mask texels per image texel here (throughRay sets it): above 1.5 the sharp read steepens alpha steps by it. */
float gSharp = 1.0;
/** wallRead: one read of the image at q, after the warp and before Tile. */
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
    // blurPaneW: a blurred read between a solid and a hole looks like a dark pane, so the sharp copy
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
    // texelSight.
    float gi = 1.0 - dens;
    return vec3(cov >= 1.0 ? gi : mix(fg, gi, cov));
  }
  // paneMap: 1 in a pane, 0 along the rim between a solid and a hole.
  float pane = (uPane > 0.5 ? texture2D(uImage, vec2(q.x, (uRows - 1.0 + clamp(q.y, 0.5 / uTexSize.y, 1.0 - 0.5 / uTexSize.y)) / uRows)).r : 1.0) * holeW;
  vec3 img = colourOf(rgb, a, pane, paneW, dens);
  return cov >= 1.0 ? img : fill + (img - fill) * cov;
}
/** wallTexel: the light through the wall at w (shares of the wall, from the top). */
vec3 wallT(vec2 w, float level, float lod, vec2 gapW, inout float fillW) {
  // fillTransmission.
  vec3 fill = uFxTile > 0.5 && uSolid < 0.5 ? vec3(1.0) : uPaint > 0.5 ? vec3(1.0) - uFill.a * uFill.rgb : mix(vec3(1.0), uFill.rgb, uFill.a);
  float fg = max(fill.r, max(fill.g, fill.b));
  if (uSolid > 0.5) { fillW = 1.0; return gMode > 0.5 && gMode < 1.5 ? vec3(fg) : fill; }
  // imageQ.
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
}`;
