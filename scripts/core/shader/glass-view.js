import { HOLE_ALPHA } from "../look/texel.js";

/** The most regions one filter takes: more fill another slot. */
export const MAX_REGIONS = 8;

/*
 * The region filter, in two passes. uMode 0 masks the copy to the regions (convex quads) and tints it. Frost blurs
 * that masked copy. uMode 1 divides by the blurred mask and cuts the edge again, so the blur averages only what is
 * seen through the glass and spills no halo past the pane.
 */
export const REGION_FRAG = `
// highp: PIXI's filter vertex shader declares inputSize too, and the two must match to link.
precision highp float;
varying vec2 vTextureCoord;
uniform sampler2D uSampler;
uniform vec4 inputSize;
uniform vec4 outputFrame;
uniform vec4 uView;                 // zoom x, zoom y, view x, view y (screen = world × zoom + view)
uniform vec2 uQ[${MAX_REGIONS * 4}];   // the regions' corners (world px), four each
uniform vec3 uTint[${MAX_REGIONS}];
uniform float uCount;
uniform float uSoft;                // world px
uniform float uMode;                // 0: mask and tint; 1: divide by the blurred mask
uniform sampler2D uSeen;            // the eye shadow's mask (r), over uSeenRect (world px), seen from uSeenCut
uniform vec4 uSeenRect;
uniform float uSeenCut;
uniform sampler2D uOv;              // the eye shadow's overlay: what each pane lets by, over uOvRect (world px)
uniform vec4 uOvRect;
uniform float uOvBlur;              // Frost's blur radius (world px)
uniform sampler2D uPa;              // the eye shadow's paint, over uOvRect
vec3 paAt(vec2 w) {
  if (uOvRect.z <= 0.0) return vec3(0.0);
  vec2 g = (w - uOvRect.xy) / uOvRect.zw;
  if (any(lessThan(g, vec2(0.0))) || any(greaterThan(g, vec2(1.0)))) return vec3(0.0);
  return clamp(texture2D(uPa, g).rgb, vec3(0.0), vec3(1.0));
}
vec3 ovAt(vec2 w) {
  if (uOvRect.z <= 0.0) return vec3(1.0);
  vec2 g = (w - uOvRect.xy) / uOvRect.zw;
  if (any(lessThan(g, vec2(0.0))) || any(greaterThan(g, vec2(1.0)))) return vec3(1.0);
  return clamp(texture2D(uOv, g).rgb, vec3(0.0), vec3(1.0));
}
float edgeIn(vec2 a, vec2 b, vec2 c, vec2 w) {
  vec2 n = normalize(vec2(b.y - a.y, a.x - b.x));
  if (dot(c - a, n) < 0.0) n = -n;
  return dot(w - a, n);
}
void main() {
  vec2 screen = vTextureCoord * inputSize.xy + outputFrame.xy;
  vec2 w = (screen - uView.zw) / uView.xy;
  float best = 0.0;
  vec3 tint = vec3(1.0);
  for (int i = 0; i < ${MAX_REGIONS}; i++) {
    if (float(i) >= uCount) break;
    vec2 p0 = uQ[i * 4], p1 = uQ[i * 4 + 1], p2 = uQ[i * 4 + 2], p3 = uQ[i * 4 + 3];
    vec2 c = 0.25 * (p0 + p1 + p2 + p3);
    float d = min(min(edgeIn(p0, p1, c, w), edgeIn(p1, p2, c, w)), min(edgeIn(p2, p3, c, w), edgeIn(p3, p0, c, w)));
    // The soft edge lies inside the region: outside, the frosted average draws a light line over the dark beyond.
    float al = clamp(d / uSoft, 0.0, 1.0);
    if (al > best) { best = al; tint = uTint[i]; }
  }
  // Frost covers only what the eye shadow lets be seen: what it hides keeps its crisp edge.
  if (uSeenRect.z > 0.0) {
    vec2 g = (w - uSeenRect.xy) / uSeenRect.zw;
    if (all(greaterThanEqual(g, vec2(0.0))) && all(lessThanEqual(g, vec2(1.0))))
      best *= smoothstep(uSeenCut - 0.03, uSeenCut + 0.03, texture2D(uSeen, g).r);
  }
  vec4 col = texture2D(uSampler, vTextureCoord);
  if (uMode > 0.5) {
    vec3 avg = col.a > 1e-3 ? col.rgb / col.a : vec3(0.0);
    // The copy holds the overlay, so the blur mixes the panes' colours. The sharp overlay over the overlay blurred alike
    // (16 taps on a disc) brings each pane's edge back. Dividing the copy before its blur leaves a white glow.
    if (uOvRect.z > 0.0 && uOvBlur > 0.0) {
      // Weighted by what is seen, as the copy's blur is: the hidden lead would leave bright rims in the panes.
      vec3 ov = ovAt(w), ob = vec3(0.0), pb = vec3(0.0);
      float sw = 0.0;
      for (int k = 0; k < 16; k++) {
        float fk = float(k), r = uOvBlur * sqrt((fk + 0.5) / 16.0), t = fk * 2.39996;
        vec2 q = w + r * vec2(cos(t), sin(t));
        float s = 1.0;
        if (uSeenRect.z > 0.0) {
          vec2 g = (q - uSeenRect.xy) / uSeenRect.zw;
          if (all(greaterThanEqual(g, vec2(0.0))) && all(lessThanEqual(g, vec2(1.0))))
            s = smoothstep(uSeenCut - 0.03, uSeenCut + 0.03, texture2D(uSeen, g).r);
        }
        ob += s * ovAt(q); pb += s * paAt(q); sw += s;
      }
      ob = sw > 1e-3 ? ob / sw : ov;
      pb = sw > 1e-3 ? pb / sw : paAt(w);
      // The view is what lies behind × the overlay + the paint: take the blurred paint out, add the sharp paint back.
      vec3 base = max(avg - pb, vec3(0.0));
      avg = min(base * ov / max(ob, vec3(0.02)), max(base, ov)) + paAt(w);
    }
    // A clear hole stays sharp, and a pane from HOLE_ALPHA dense is all blur: a mix of the two leaves the sharp view showing.
    vec3 lets = ovAt(w);
    float fw = uOvRect.z > 0.0 ? smoothstep(0.0, ${HOLE_ALPHA.toFixed(2)}, 1.0 - max(lets.r, max(lets.g, lets.b))) : 1.0;
    gl_FragColor = vec4(avg, 1.0) * (col.a > 1e-3 ? best * fw : 0.0);
    return;
  }
  gl_FragColor = vec4(col.rgb * tint, col.a) * best;
}`;
