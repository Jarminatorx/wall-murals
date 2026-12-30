import { SIGHT, SOLID_CUT } from "../sight/runs.js";

/** The most eyes PICK_FRAG and TAKE_FRAG hold: they have four slots and store the eye in quarters. */
export const MAX_EYES = 4;
const SLOTS = Array.from({ length: MAX_EYES }, (_, k) => k);

export const QUAD_VERT = `
attribute vec2 aVertexPosition; attribute vec2 aUvs;
uniform mat3 projectionMatrix; uniform mat3 translationMatrix;
varying vec2 vUv;
void main() { vUv = aUvs; gl_Position = vec4((projectionMatrix * translationMatrix * vec3(aVertexPosition, 1.0)).xy, 0.0, 1.0); }`;

// Several eyes: each paints its own mask and its line of sight, then PICK_FRAG takes, at each texel, the eye that sees most
// among those whose line of sight reaches it, and TAKE_FRAG takes that eye's overlay and paint. Where none reaches, the
// result is 1 and Foundry's own vision hides the texel.
// uOut 0 writes the best mask; uOut 1 writes which eye, (k + 1) / 4, or 0 for none.
export const PICK_FRAG = `
precision mediump float;
varying vec2 vUv;
uniform float uN, uOut;
${SLOTS.map(k => `uniform sampler2D uM${k}; uniform sampler2D uL${k};`).join("\n")}
void main() {
  float best = -1.0, who = 0.0;
  vec4 val = vec4(1.0);
${SLOTS.map(k => `  if (uN > ${k}.5 && texture2D(uL${k}, vUv).r > 0.5) { vec4 m = texture2D(uM${k}, vUv); float sc = m.r + 0.5 * m.g; if (sc > best) { best = sc; val = m; who = ${k + 1}.0; } }`).join("\n")}
  if (uOut > 0.5) gl_FragColor = vec4(vec3(who / 4.0), 1.0);
  else gl_FragColor = best < 0.0 ? vec4(1.0) : vec4(vec3(val.r), 1.0);
}`;
// Green carries the overlay's brightest channel, so PICK_FRAG breaks a tie between two eyes for the one that sees clearest.
export const CLARITY_FRAG = `
precision mediump float;
varying vec2 vUv;
uniform sampler2D uM; uniform sampler2D uO;
void main() { float v = texture2D(uM, vUv).r; vec3 o = texture2D(uO, vUv).rgb; gl_FragColor = vec4(v, max(o.r, max(o.g, o.b)), v, 1.0); }`;
export const TAKE_FRAG = `
precision mediump float;
varying vec2 vUv;
uniform sampler2D uPick;
${SLOTS.map(k => `uniform sampler2D uV${k};`).join("\n")}
void main() {
  float who = floor(texture2D(uPick, vUv).r * 4.0 + 0.5);
  vec4 val = vec4(1.0);
${SLOTS.map(k => `  if (who == ${k + 1}.0) val = texture2D(uV${k}, vUv);`).join("\n")}
  gl_FragColor = vec4(val.rgb, 1.0);
}`;

// The mural's outline is soft, to meet a plain wall's edge, and the holes inside it stay sharp. uA is the mask as the image
// has it, uS the mask as if the mural were solid, uB the blurred hidden shares of uS (r) and uA (g). Inside the outline,
// hidden = uB.r less what the image opens (uS − uA). Outside it, uB.g: past a clear part of the image nothing is hidden.
export const SOFT_FRAG = `
precision mediump float;
varying vec2 vUv;
uniform sampler2D uA; uniform sampler2D uS; uniform sampler2D uB;
void main() {
  vec4 a = texture2D(uA, vUv), s = texture2D(uS, vUv);
  float hA = a.a * (1.0 - a.r), hS = s.a * (1.0 - s.r);
  vec2 hB = texture2D(uB, vUv).rg;
  float v = 1.0 - clamp(mix(hB.g, hB.r - (hS - hA), hS), 0.0, 1.0);
  gl_FragColor = vec4(v, v, v, 1.0);
}`;

// The light's mask as Penumbra's shade patch reads it: colour ÷ alpha.
export const LIGHT_DECODE_FRAG = `
precision mediump float;
varying vec2 vUv;
uniform sampler2D uL;
void main() {
  vec4 m = texture2D(uL, vUv);
  vec3 t = m.a > 1e-4 ? clamp(m.rgb / m.a, 0.0, 1.0) : vec3(0.0);
  gl_FragColor = vec4(t, 1.0);
}`;
// In the paint pass, what the mural stops (1 − t) is its paint.
export const PAINT_DECODE_FRAG = `
precision mediump float;
varying vec2 vUv;
uniform sampler2D uL;
void main() {
  vec4 m = texture2D(uL, vUv);
  vec3 t = m.a > 1e-4 ? clamp(m.rgb / m.a, 0.0, 1.0) : vec3(1.0);
  gl_FragColor = vec4(vec3(1.0) - t, 1.0);
}`;

/** 0 where the mask passes less than SOLID_CUT, else 1. */
export const SOLID_FRAG = `
precision mediump float;
varying vec2 vUv;
uniform sampler2D uL;
void main() {
  vec4 m = texture2D(uL, vUv);
  vec3 t = m.a > 1e-4 ? clamp(m.rgb / m.a, 0.0, 1.0) : vec3(0.0);
  float v = smoothstep(${(SOLID_CUT - 0.02).toFixed(3)}, ${(SOLID_CUT + 0.02).toFixed(3)}, max(t.r, max(t.g, t.b)));
  gl_FragColor = vec4(v, v, v, 1.0);
}`;

export const GAUSS_TAPS = 12;
/** Blurs the hidden shares of two masks at once, uT's in red and uU's in green. The second pass reads the first's result from uT. */
export const GAUSS_FRAG = `
precision mediump float;
varying vec2 vUv;
uniform sampler2D uT; uniform sampler2D uU; uniform vec2 uStep; uniform float uSigma; uniform float uFirst;
vec2 hid(vec2 p) {
  vec4 c = texture2D(uT, p), d = texture2D(uU, p);
  return uFirst > 0.5 ? vec2(c.a * (1.0 - c.r), d.a * (1.0 - d.r)) : c.rg;
}
void main() {
  vec2 s = hid(vUv);
  float w = 1.0;
  for (int i = 1; i <= ${GAUSS_TAPS}; i++) {
    float x = float(i), k = exp(-0.5 * x * x / (uSigma * uSigma));
    s += k * (hid(vUv + uStep * x) + hid(vUv - uStep * x));
    w += 2.0 * k;
  }
  gl_FragColor = vec4(s / w, 0.0, 1.0);
}`;

// Fog records seen or hidden: a partial share would add up over the commits until the floor counts as explored.
export const FOG_FRAG = `
precision mediump float;
varying vec2 vUv; uniform sampler2D uMask;
void main() { float g = texture2D(uMask, vUv).r; gl_FragColor = vec4(smoothstep(${(SIGHT.limited - 0.03).toFixed(3)}, ${(SIGHT.limited + 0.03).toFixed(3)}, g)); }`;

/** What the mask hides, in pink. */
export const PINK_FRAG = `
varying vec2 vTextureCoord;
uniform sampler2D uSampler;
void main() { vec4 c = texture2D(uSampler, vTextureCoord); float h = c.a * (1.0 - c.r); gl_FragColor = vec4(1.0, 0.16, 0.78, 1.0) * h * 0.75; }`;
