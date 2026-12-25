import * as fx from "../../../node_modules/panel-kit/lib/motion.js";
import { HOLE_ALPHA, SOLID_EDGE } from "../look/texel.js";

export const WALL_TEXEL = `/** ramp: a box filter's share of an edge "inside" px inside it, "width" wide (0: hard). */
float ramp(float inside, float width) { return width > 0.0 ? clamp(0.5 + inside / width, 0.0, 1.0) : (inside >= 0.0 ? 1.0 : 0.0); }
${fx.FX_WARP_GLSL}
/** Mask texels per image texel here (throughRay sets it): above 1.5 the sharp read steepens alpha steps by it. */
float gSharp = 1.0;
/** wallRead: one read of the image at q, after the warp and before Tile. */
vec3 wallRead(vec2 q, float level, float lod, vec2 gapW, vec3 fill, out float fillW) {
  float cov = 1.0;
  if (uFxTile > 0.5) q = fxTile(q, uFxTile);
  else {
    // The edge blends into Fill outwards only: a blend inside the image draws a dark line at a door's ends.
    vec2 inside = min(q, 1.0 - q) * abs(uScale);
    cov = ramp(inside.x + 0.5 * gapW.x, gapW.x) * ramp(inside.y + 0.5 * gapW.y, gapW.y);
    q = clamp(q, 0.0, 1.0);
  }
  fillW = uFxTile > 0.5 ? 0.0 : 1.0 - cov;
  if (!(cov > 0.0)) return fill;
  if (uScale.x < 0.0) q.x = 1.0 - q.x;
  if (uScale.y < 0.0) q.y = 1.0 - q.y;
  vec3 rgb; float a;
  float paneW = 1.0;   // how far a blurred read counts as a pane
  if (uBlurLevels > 0.5 && lod > 0.0 && lod >= level) {
    float l = clamp(lod, 0.0, uBlurLevels - 1.0), k0 = floor(l);
    vec4 c = mix(blurCopy(q, k0), blurCopy(q, min(uBlurLevels - 1.0, k0 + 1.0)), l - k0);
    a = c.a;
    rgb = a > 1e-4 ? c.rgb / a : vec3(0.0);
    // blurPaneW: a blurred read between a solid and a hole looks like a dark pane, so the sharp copy decides whether
    // colour counts.
    float ao = blurCopy(q, 0.0).a;
    float aoG = uAlpha.z > 0.5 ? 1.0 - ao : ao;
    paneW = clamp(min(aoG / ${HOLE_ALPHA.toFixed(4)}, (1.0 - aoG) / ${SOLID_EDGE.toFixed(4)}), 0.0, 1.0);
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
  // paneMap: 1 in a pane, 0 along the rim between a solid and a hole.
  float pane = (uPane > 0.5 ? texture2D(uImage, vec2(q.x, (uRows - 1.0 + clamp(q.y, 0.5 / uTexSize.y, 1.0 - 0.5 / uTexSize.y)) / uRows)).r : 1.0);
  vec3 img = colourOf(rgb, a, pane, paneW, dens);
  return cov >= 1.0 ? img : fill + (img - fill) * cov;
}
/** wallTexel: the light through the wall at w (shares of the wall, from the top). */
vec3 wallT(vec2 w, float level, float lod, vec2 gapW, inout float fillW) {
  // fillTransmission.
  vec3 fill = uFxTile > 0.5 && uSolid < 0.5 ? vec3(1.0) : uPaint > 0.5 ? vec3(1.0) - uFill.a * uFill.rgb : mix(vec3(1.0), uFill.rgb, uFill.a);
  if (uSolid > 0.5) { fillW = 1.0; return fill; }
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
    vec3 t1 = wallRead(pass == 0 ? q : qB, level, lod, gapW, fill, f1);
    sum += t1 * wt; fw += f1 * wt;
  }
  fillW = fw;
  return uPaint > 0.5 ? sum : sum * shim;
}`;
