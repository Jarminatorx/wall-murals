import { BLUR_LEVELS } from "../image-copies/pyramids.js";

export const COPIES = `/** Blurred copy k at image uv q, premultiplied. */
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
}`;
