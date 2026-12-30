import { JAMB_EASE } from "../shadow/jambs.js";
import { MAX_LIGHT_SAMPLES } from "../shadow/rig.js";
import { COPIES } from "./copies.js";
import { RAY } from "./ray.js";
import { TEXEL } from "./texel.js";
import { UNIFORMS } from "./uniforms.js";
import { WALL_TEXEL } from "./wall-texel.js";

export const DRAW_VERT = `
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

/** The mask's maths in GLSL. Each comment names its twin in core/: change both together. */
export const DRAW_FRAG = `
${UNIFORMS}
${COPIES}
${TEXEL}
${WALL_TEXEL}
${RAY}
vec4 shadeAt(vec2 P) {
  vec3 O = vec3(P, uFloor);
  float n = uBulb > 0.0 ? uLightN : 1.0;
  vec4 sum = vec4(0.0);
  for (int i = 0; i < ${MAX_LIGHT_SAMPLES}; i++) {
    if (float(i) >= n) break;
    // bulbOffset and rigSample.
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
    // GLSL inlines every call and Direct3D unrolls the loops, so throughRay keeps ONE call site: sixteen copies took
    // minutes to compile.
    float fl;
    vec4 r = throughRay(O, V, n, fl);
    r = vec4(vec3(1.0) - fl * (vec3(1.0) - r.rgb), r.a * fl);
    sum += r;
  }
  // Alpha is solidAlpha. Premultiplied, colour and alpha multiply alike over several murals.
  if (uAdd > 0.5) return vec4(vec3(1.0) - sum.rgb / n, sum.a / n);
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

/**
 * A line group into the mask: uSum holds the sum of what its pieces stop (rgb) and their Fill shares (alpha), and uJambs
 * the jambs' part of it. Penumbra draws the jambs' walls itself, so their share is divided out (withoutJambs).
 */
export const GROUP_FRAG = `
// highp: DRAW_VERT declares uRect too, and the two must match to link.
precision highp float;
varying vec2 vWorld;
uniform vec4 uRect;
uniform sampler2D uSum;
uniform sampler2D uJambs;
void main() {
  vec2 q = (vWorld - uRect.xy) / uRect.zw;
  vec4 j = clamp(texture2D(uJambs, q), 0.0, 1.0);
  vec4 c = max(clamp(texture2D(uSum, q), 0.0, 1.0) - j, 0.0) / (vec4(1.0) - (1.0 - ${JAMB_EASE}) * j);
  vec3 T = clamp(vec3(1.0) - c.rgb, 0.0, 1.0);
  float A = 1.0 - 0.5 * clamp(c.a, 0.0, 1.0);
  gl_FragColor = vec4(T * A, A);
}`;
