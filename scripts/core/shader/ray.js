import { NEAR_GONE } from "../shadow/edges.js";
import { MAX_SAMPLES, STEPS_PER_TEXEL } from "../shadow/steps.js";

export const RAY = `/** edgeSoft: an edge's width, and how far its middle sits outside it. */
vec2 edgeSoft(float free, float es, float gap) { return free > 0.5 && es > gap ? vec2(es, 0.5 * (es - gap)) : vec2(gap, 0.0); }
void clipLinear(float f0, float fv, float a, float b, inout float lo, inout float hi) {
  if (abs(fv) < 1e-9) { if (f0 < a || f0 > b) { lo = 1.0; hi = 0.0; } return; }
  float t1 = (a - f0) / fv, t2 = (b - f0) / fv;
  lo = max(lo, min(t1, t2));
  hi = min(hi, max(t1, t2));
}
/** nearHalf: the thickness on the light's side of the line. */
float nearHalf(float dv, vec3 V) { return uHalf * (1.0 - smoothstep(0.0, ${NEAR_GONE.toFixed(4)}, abs(dv) / max(1e-9, length(V.xy)))); }
void clipDepth(float d0, float dv, float near, inout float lo, inout float hi) {
  clipLinear(d0, dv, dv > 0.0 ? -uHalf : -near, dv > 0.0 ? near : uHalf, lo, hi);
}
float between(float v, float lo, float hi, float gap) { return min(ramp(v - lo, gap), ramp(hi - v, gap)); }
/** wayStops: the share of this ray that the walls round a doorway stop. */
float wayStops(vec3 O, vec3 V, float n) {
  if (uWayOn < 0.5) return 0.0;
  vec2 e = uWay.zw, rel = O.xy - uWay.xy;
  float dv = V.y * e.x - V.x * e.y;
  if (abs(dv) < 1e-9) return 0.0;
  float t = -(rel.y * e.x - rel.x * e.y) / dv;
  if (t < 0.0 || t > 1.0) return 0.0;
  float a = dot(rel, e) + t * dot(V.xy, e), z = O.z + t * V.z;
  float gap = n > 1.0 && uBulb > 0.0 ? 2.0 * t * (uKind < 0.5 ? uBulb : length(V) * uBulb) / sqrt(n) : 0.0;
  float s = 0.0;
  if (uWayStart.x > 0.0) s += between(-a, 0.0, uWayStart.x, gap) * between(z, uWayStart.y, uWayStart.z, gap);
  if (uWayEnd.x > 0.0) s += between(a - uWayLen, 0.0, uWayEnd.x, gap) * between(z, uWayEnd.y, uWayEnd.z, gap);
  float wall = 0.0;
  if (uWayLintel.y > uWayLintel.x) wall = between(z, uWayLintel.x, uWayLintel.y, gap);
  if (uWayLintel.w > uWayLintel.z) wall = max(wall, between(z, uWayLintel.z, uWayLintel.w, gap));
  return min(1.0, s + between(a, 0.0, uWayLen, gap) * wall);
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
/** throughRay: the light let through along one ray (one bulb point of n). Alpha: the share Fill stops. */
vec4 throughRay(vec3 O, vec3 V, float n, out float fl) {
  vec2 rel = O.xy - uA;
  float d0 = dot(rel, uN), dv = dot(V.xy, uN);
  // Within the soft width on the light's side, read the mirror point behind the wall.
  float near = nearHalf(dv, V);
  float dist = abs(d0) - near;
  bool crosses = abs(dv) > 1e-9 && -d0 / dv >= 0.0 && -d0 / dv <= 1.0;
  // Beside a thick mural in line with the light, a ray can enter its side without crossing the middle: that is real shadow, which the soft front doesn't fade.
  float boxLo = 0.0, boxHi = 1.0;
  if (uHalf > 0.0) {
    clipDepth(d0, dv, near, boxLo, boxHi);
    clipLinear(dot(rel, uE), dot(V.xy, uE), 0.0, uLen, boxLo, boxHi);
  }
  bool enters = uHalf > 0.0 && boxHi > boxLo;
  bool front = uSoft > 0.0 && !crosses && dist < uSoftFront;
  fl = front && !enters ? clamp(1.0 - dist / uSoftFront, 0.0, 1.0) : 1.0;
  if (front) {
    O.xy -= 2.0 * d0 * uN;
    if (uKind < 0.5) V.xy += 2.0 * d0 * uN;
    rel = O.xy - uA;
    d0 = dot(rel, uN); dv = dot(V.xy, uN);
  }
  // bulbGap.
  float gap = 0.0, tw = abs(dv) > 1e-9 ? clamp(-d0 / dv, 0.0, 1.0) : 0.5;
  if (n > 1.0 && uBulb > 0.0) gap = 2.0 * tw * (uKind < 0.5 ? uBulb : length(V) * uBulb) / sqrt(n);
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
  } else clipDepth(d0, dv, near, lo, hi);
  if (hi < lo) return vec4(1.0, 1.0, 1.0, 0.0);
  // stepsPerSample, steps and levelFor.
  float span = hi - lo;
  float du = abs(span * dot(V.xy, uE)) / uLen * abs(uURange.y - uURange.x) * uTexSize.x / max(abs(uScale.x), 1e-3);
  float dvt = abs(span * V.z) / (uTop - uBottom) * uTexSize.y / max(abs(uScale.y), 1e-3);
  float cap = n > 1.0 ? min(uMaxSteps, max(3.0, floor(4.0 * uMaxSteps / n))) : uMaxSteps;
  float ns = thin ? 1.0 : clamp(ceil(max(du, dvt) * ${STEPS_PER_TEXEL.toFixed(2)}) + 1.0, 2.0, min(${MAX_SAMPLES}.0, cap));
  float level = thin ? 0.0 : clamp(ceil(log2(max(1.0, max(du, dvt) / ns)) - 1e-6), 0.0, uLevels - 1.0);
  // gapLod.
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
    gSharp = uEye > 0.5 ? 1.0 / max(1e-3, max(m, gt)) : 1.0;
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
    solid = max(solid, cov * max(fillW * uFill.a, uEye < 0.5 ? 1.0 - smoothstep(0.0, 0.03, max(tw.r, max(tw.g, tw.b))) : 0.0));
  }
  // The caller applies the fade fl.
  return vec4(pow(max(least, vec3(0.0)), vec3(k)), solid);
}`;
