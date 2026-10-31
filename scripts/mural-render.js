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

import { MAX_SAMPLES, STEPS_PER_TEXEL, LOOK_DEFAULTS } from "./mural-geometry.js";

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
uniform float uFloor;
uniform vec2 uA;          // the wall's end a
uniform vec2 uE;          // unit vector a → b
uniform vec2 uN;          // unit normal
uniform float uLen;
uniform float uHalf;      // half the thickness (px)
uniform float uBottom;
uniform float uTop;
uniform float uGlass;      // how much the colour tints (0.6.0: on its own)
uniform vec4 uFill;        // the rest of the wall (no repeat): colour, opacity
uniform float uPremult;   // 1: the image's texels are premultiplied
uniform sampler2D uImage;
uniform vec2 uTexSize;     // the image's size in texels (how many steps a thick mural needs)
uniform float uOpacity;    // what the alpha stops
uniform vec3 uGrade;      // brightness, saturation, contrast
uniform float uRepeat;
uniform vec2 uScale;      // share of the wall one copy covers (negative: mirrored)
uniform vec2 uOffset;
uniform float uSway;       // the lean (mural-motion.js sway), a share of the wall at the top
uniform float uMaxSteps;   // Quality's most steps through a thick mural
uniform vec2 uCast;        // the heights that cast (the image's, cut: a door leaf in the lintel or the floor)
uniform vec2 uURange;      // a door piece's slice of the image (0, 1 for a whole wall)
uniform float uLevels;     // thickened copies stacked in uImage (mural-geometry.js dilate; 1 = just the image)
/** mural-geometry.js imageUv, gradeTexel, texelTransmission and fillTransmission. */
vec3 texelT(float u, float z, float level) {
  vec2 w = vec2(mix(uURange.x, uURange.y, u), (uTop - z) / (uTop - uBottom));
  w.x -= uSway * (1.0 - w.y) * (1.0 - w.y);
  vec2 q = (w - 0.5 - uOffset) / max(abs(uScale), vec2(1e-3)) + 0.5;
  if (uRepeat > 0.5) q = fract(q);
  else if (q.x < 0.0 || q.y < 0.0 || q.x > 1.0 || q.y > 1.0) return uFill.rgb * (1.0 - uFill.a);
  if (uScale.x < 0.0) q.x = 1.0 - q.x;
  if (uScale.y < 0.0) q.y = 1.0 - q.y;
  // Level "level" of the stacked copies (never bleeding into the next: clamped half a texel inside).
  q.y = clamp(q.y, 0.5 / uTexSize.y, 1.0 - 0.5 / uTexSize.y);
  vec4 c = texture2D(uImage, vec2(q.x, (level + q.y) / uLevels));
  vec3 rgb = uPremult > 0.5 ? (c.a > 1e-4 ? c.rgb / c.a : vec3(0.0)) : c.rgb;
  rgb *= uGrade.x;
  float l = dot(rgb, vec3(0.2126, 0.7152, 0.0722));
  rgb = l + (rgb - l) * (1.0 + uGrade.y);
  rgb = clamp((rgb - 0.5) * (1.0 + uGrade.z) + 0.5, 0.0, 1.0);
  float pass = 1.0 - min(1.0, c.a * uOpacity), tint = min(1.0, uGlass * c.a);
  return clamp(pass * (vec3(1.0 - tint) + tint * rgb), 0.0, 1.0);
}
void clipLinear(float f0, float fv, float a, float b, inout float lo, inout float hi) {
  if (abs(fv) < 1e-9) { if (f0 < a || f0 > b) { lo = 1.0; hi = 0.0; } return; }
  float t1 = (a - f0) / fv, t2 = (b - f0) / fv;
  lo = max(lo, min(t1, t2));
  hi = min(hi, max(t1, t2));
}
void main() {
  vec3 O = vec3(vWorld, uFloor);
  vec3 V = uKind < 0.5 ? uLight - O : uLight * ((uTop - uFloor + 1.0) / max(uLight.z, 1e-3));
  float lo = 0.0, hi = 1.0;
  clipLinear(O.z, V.z, uCast.x, uCast.y, lo, hi);
  vec2 rel = O.xy - uA;
  clipLinear(dot(rel, uE), dot(V.xy, uE), 0.0, uLen, lo, hi);
  float d0 = dot(rel, uN), dv = dot(V.xy, uN);
  bool thin = uHalf < 1e-3;
  if (thin) {
    if (abs(dv) < 1e-9) discard;
    float tc = -d0 / dv;
    if (tc < lo || tc > hi) discard;
    lo = tc; hi = tc;
  } else clipLinear(d0, dv, -uHalf, uHalf, lo, hi);
  if (hi < lo) discard;
  // mural-geometry.js steps and transmissionAt: a solid, stepped by image texels crossed.
  float span = hi - lo;
  float du = abs(span * dot(V.xy, uE)) / uLen * abs(uURange.y - uURange.x) * uTexSize.x / max(abs(uScale.x), 1e-3);
  float dvt = abs(span * V.z) / (uTop - uBottom) * uTexSize.y / max(abs(uScale.y), 1e-3);
  float n = thin ? 1.0 : clamp(ceil(max(du, dvt) * ${STEPS_PER_TEXEL.toFixed(2)}) + 1.0, 2.0, min(${MAX_SAMPLES}.0, uMaxSteps));
  // The thickened copy each step reads, so it can't jump over a feature (mural-geometry.js levelFor).
  float level = thin ? 0.0 : clamp(ceil(log2(max(1.0, max(du, dvt) / n)) - 1e-6), 0.0, uLevels - 1.0);
  // The least any step lets through, darkened for a path longer than the thickness.
  float k = thin ? 1.0 : max(1.0, span * length(V.xy) / (2.0 * uHalf));
  vec3 least = vec3(1.0);
  for (int i = 0; i < ${MAX_SAMPLES}; i++) {
    if (float(i) >= n) break;
    vec3 X = O + (lo + span * (float(i) + 0.5) / n) * V;
    least = min(least, texelT(dot(X.xy - uA, uE) / uLen, X.z, level));
  }
  gl_FragColor = vec4(pow(max(least, vec3(0.0)), vec3(k)), 1.0);
}`;

/** A blend mode that multiplies the mask by what's drawn (dst × src), registered once per renderer. */
function multiplyBlend(renderer) {
  if (renderer._penumbraMuralBlend != null) return renderer._penumbraMuralBlend;
  const gl = renderer.gl, id = 7272;
  renderer.state.blendModes[id] = [gl.DST_COLOR, gl.ZERO, gl.ZERO, gl.ONE];
  const pm = PIXI.utils?.premultiplyBlendMode;
  if (pm) { pm[0][id] = id; pm[1][id] = id; }
  renderer._penumbraMuralBlend = id;
  return id;
}

export class MuralPainter {
  constructor(renderer) {
    this.renderer = renderer;
    this.program = PIXI.Program.from(DRAW_VERT, DRAW_FRAG);
    this.empty = new PIXI.Container();
  }

  /**
   * Draw a mask: `rt` (layout.tw × layout.th) over layout.rect, for `rig`
   * (mural-geometry pointRig / directionalRig), from `items`: [{ mural,
   * texture (PIXI.Texture), footprint (flat polygon, or null = the whole rect) }].
   */
  paint(rt, layout, rig, items, { maxSteps = MAX_SAMPLES } = {}) {
    const r = this.renderer;
    const base = rt.baseTexture;
    if (base.clear?.setValue) base.clear.setValue([1, 1, 1, 1]); else base.clearColor = [1, 1, 1, 1];
    r.render(this.empty, { renderTexture: rt, clear: true });
    const blend = multiplyBlend(r);
    const [x, y, w, h] = layout.rect;
    for (const { mural: m, texture, footprint } of items) {
      if (!texture?.baseTexture || texture.baseTexture.destroyed) continue;
      const poly = footprint ?? [x, y, x + w, y, x + w, y + h, x, y + h];
      const n = poly.length / 2;
      if (n < 3) continue;
      const idx = [];
      for (let i = 1; i < n - 1; i++) idx.push(0, i, i + 1);
      const geom = new PIXI.Geometry().addAttribute("aPos", new Float32Array(poly), 2).addIndex(new Uint16Array(idx));
      const point = rig.kind === "point", look = m.look ?? LOOK_DEFAULTS;
      const shader = new PIXI.Shader(this.program, {
        uRect: new Float32Array(layout.rect), uSize: new Float32Array([layout.tw, layout.th]),
        uKind: point ? 0 : 1, uLight: new Float32Array(point ? [rig.x, rig.y, rig.z] : [rig.dx, rig.dy, rig.dz]), uFloor: rig.floor,
        uA: new Float32Array([m.ax, m.ay]), uE: new Float32Array([m.ex, m.ey]), uN: new Float32Array([m.nx, m.ny]), uLen: m.len,
        uHalf: m.half, uBottom: m.bottom, uTop: m.top, uCast: new Float32Array([m.castBottom ?? m.bottom, m.castTop ?? m.top]), uGlass: look.glass ?? m.glass ?? 0,
        uFill: new Float32Array([look.fillR ?? 1, look.fillG ?? 1, look.fillB ?? 1, look.fillOpacity ?? 0]),
        uPremult: texture.baseTexture.alphaMode === (PIXI.ALPHA_MODES?.NPM ?? 0) ? 0 : 1, uImage: texture,
        uTexSize: new Float32Array([texture.width || 256, (texture.height || 256) / (texture.penumbraLevels ?? 1)]), uLevels: texture.penumbraLevels ?? 1, uURange: new Float32Array([m.u0 ?? 0, m.u1 ?? 1]), uSway: m.sway ?? 0, uMaxSteps: maxSteps,
        uOpacity: look.opacity, uGrade: new Float32Array([look.brightness, look.saturation, look.contrast]), uRepeat: look.repeat ? 1 : 0,
        uScale: new Float32Array([look.scaleX, look.scaleY]), uOffset: new Float32Array([look.offsetX, look.offsetY])
      });
      const state = PIXI.State.for2d();
      state.blendMode = blend;
      const mesh = new PIXI.Mesh(geom, shader, state, PIXI.DRAW_MODES.TRIANGLES);
      r.render(mesh, { renderTexture: rt, clear: false });
      mesh.destroy();
      geom.destroy();
    }
  }

  destroy() { this.program?.destroy?.(); }
}

/** The light-shader uniforms the patch adds (off until a mask is set). */
export const MURAL_UNIFORMS = () => ({
  penumbraMuralMask: globalThis.PIXI?.Texture?.WHITE ?? null, penumbraMuralRect: new Float32Array([0, 0, 1, 1]), penumbraMuralOn: 0, penumbraMuralDarkness: 1,
  penumbraMuralFloorOn: 0, penumbraMuralFloor: new Float32Array([0, 0, 0])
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
uniform float penumbraMuralDarkness;   // how much of the shadow shows (Penumbra's shadow darkness; 1 without it)
uniform float penumbraMuralFloorOn;    // 1: the illumination layer (blended MAX over the scene's darkness)
uniform vec3 penumbraMuralFloor;       // the scene's darkness colour there
vec3 penumbraMural(vec2 uv) {
  if (penumbraMuralOn < 0.5) return vec3(1.0);
  vec2 q = (uv - penumbraMuralRect.xy) / penumbraMuralRect.zw;
  if (q.x < 0.0 || q.y < 0.0 || q.x > 1.0 || q.y > 1.0) return vec3(1.0);
  return mix(vec3(1.0), ${tex}(penumbraMuralMask, q).rgb, penumbraMuralDarkness);
}
`;
  // Illumination: each light draws a brightness level and the brightest wins over the scene's darkness, so the
  // shadow scales the light towards that darkness (towards black, a partly see-through mural crossed it partway
  // out from the lamp: creases at the hotspot's edge and where the dim light runs out). Other layers add, or
  // cover by their alpha: towards nothing.
  return `${src.slice(0, mainIdx)}${glsl}\n${src.slice(mainIdx, close)}\n  { vec3 pnMural = penumbraMural(vUvs);
    if (penumbraMuralFloorOn > 0.5) ${out}.rgb = mix(penumbraMuralFloor * ${out}.a, ${out}.rgb, pnMural);
    else { ${out}.rgb *= pnMural; ${out}.a *= max(pnMural.r, max(pnMural.g, pnMural.b)); } }\n${src.slice(close)}`;
}
