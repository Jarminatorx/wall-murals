import { BLUR_LEVELS } from "../image-copies/pyramids.js";

export const COPIES = `/** Blurred copy k at image uv q, premultiplied. */
vec4 blurCopy(vec2 q, float k) {
  vec4 r = uBlurRect[0];
  for (int i = 1; i < ${BLUR_LEVELS}; i++) if (float(i) == k) r = uBlurRect[i];
  vec2 px = r.xy + clamp(q * r.zw, vec2(0.5), r.zw - 0.5);
  vec4 c = texture2D(uBlur, px / uBlurSize);
  return uBlurPremult > 0.5 ? c : vec4(c.rgb * c.a, c.a);
}`;
