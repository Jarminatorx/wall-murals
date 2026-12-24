/** The GPU side: PIXI only. The mask shader is core/shader/mask.js. */

import * as fx from "../kit/fx.js";
import { BLUR_LEVELS } from "./core/image-copies/pyramids.js";
import { LOOK_DEFAULTS, paneTint } from "./core/look/look.js";
import { tileMode } from "./core/look/placement.js";
import { DRAW_VERT, DRAW_FRAG, GROUP_FRAG } from "./core/shader/mask.js";
import { LIGHT_FRONT } from "./core/shadow/edges.js";
import { bulbSamples, muralRig } from "./core/shadow/rig.js";
import { MAX_SAMPLES } from "./core/shadow/steps.js";

/** fx.js's warp uniforms when nothing warps (mode −1). */
const FX_STILL = Object.freeze({ A: [0, 0.8, 0, 1], B: [0, 1, 0, -1], C: [0.5, 0.5, 1, 1], D: [0, 0, 0, 0] });

/** The bulb's uniforms. `open`: the eye shadow reads the opened copies (openPyramid), which have a set for Invert. */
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

/** A blend mode that multiplies the mask by the drawing (dst × src), registered once per renderer. */
export function multiplyBlend(renderer) {
  if (renderer._penumbraMuralBlend != null) return renderer._penumbraMuralBlend;
  const gl = renderer.gl, id = 7272;
  renderer.state.blendModes[id] = [gl.DST_COLOR, gl.ZERO, gl.DST_ALPHA, gl.ZERO];   // rgb × rgb, alpha × alpha
  const pm = PIXI.utils?.premultiplyBlendMode;
  if (pm) { pm[0][id] = id; pm[1][id] = id; }
  renderer._penumbraMuralBlend = id;
  return id;
}

/** A blend mode that adds the drawing, alpha too: a line group's sums. */
function addBlend(renderer) {
  if (renderer._penumbraMuralAdd != null) return renderer._penumbraMuralAdd;
  const gl = renderer.gl, id = 7273;
  renderer.state.blendModes[id] = [gl.ONE, gl.ONE, gl.ONE, gl.ONE];
  const pm = PIXI.utils?.premultiplyBlendMode;
  if (pm) { pm[0][id] = id; pm[1][id] = id; }
  renderer._penumbraMuralAdd = id;
  return id;
}

/**
 * Compiles both mural programs ahead of the first draw, which would otherwise freeze the page (Direct3D is slowest).
 * The browser caches programs by source, so PIXI's own compile then finds them done. PIXI links twice, without and
 * with the attribute bound, so both links are warmed. Without the parallel extension a compile here would freeze too.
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

/** The first paint's time in ms, PIXI's shader compile included. */
export const firstPaint = { ms: null };

export class MuralPainter {
  constructor(renderer) {
    this.renderer = renderer;
    this.program = PIXI.Program.from(DRAW_VERT, DRAW_FRAG);
    this.groupProgram = PIXI.Program.from(DRAW_VERT, GROUP_FRAG);
    this.empty = new PIXI.Container();
    this.scratch = null;
  }

  /** The scratch texture where a line group adds up, cleared to nothing stopped. */
  scratchFor(tw, th) {
    if (!this.scratch || this.scratch.destroyed) this.scratch = PIXI.RenderTexture.create({ width: tw, height: th, resolution: 1 });
    else if (this.scratch.width !== tw || this.scratch.height !== th) this.scratch.resize(tw, th);
    const base = this.scratch.baseTexture;
    if (base.clear?.setValue) base.clear.setValue([0, 0, 0, 0]); else base.clearColor = [0, 0, 0, 0];
    this.renderer.render(this.empty, { renderTexture: this.scratch, clear: true });
    return this.scratch;
  }

  /**
   * Draws the mask `rt` over layout.rect (world px) for `rig`. items: [{ mural, texture, footprint, group?, rig?,
   * eyeSize? }]; footprint is a flat convex polygon, or null for the whole rect.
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
    // Two or more pieces on one wall line add up in the scratch, then multiply in as one mural.
    const groups = new Map();
    for (const it of items) if (it.group != null) groups.set(it.group, [...(groups.get(it.group) ?? []), it]);
    for (const [k, g] of groups) if (g.length < 2) groups.delete(k);
    // The eye shadow gives each item its own rig, for the floor at its wall.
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

  /** `add`: the mural's stopped light adds into a line group's scratch. */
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
        uRows: texture.penumbraRows ?? texture.penumbraLevels ?? 1, uPane: (texture.penumbraRows ?? 0) > (texture.penumbraLevels ?? 1) ? 1 : 0,
        uURange: new Float32Array([m.u0 ?? 0, m.u1 ?? 1]), uSway: m.sway ?? 0, uMaxSteps: maxSteps,
        uRot: new Float32Array([Math.cos((look.rotation ?? 0) * Math.PI / 180), Math.sin((look.rotation ?? 0) * Math.PI / 180), look.aspect ?? 1]), uGrade: new Float32Array([look.colourGain ?? 1, look.saturation ?? 1, 1 / (look.colourGamma ?? 1)]), uGrade2: new Float32Array([look.colourLift ?? 0, look.colourInvert ? 1 : 0]), uSight: new Float32Array([look.sightDensity ?? 1, look.sightTint ?? 1]),
        uScale: new Float32Array([look.scaleX, look.scaleY]), uOffset: new Float32Array([look.offsetX, look.offsetY]),
        uAdd: add ? 1 : 0, uGrey: grey === "overlay" ? 2 : grey ? 1 : 0, uSS: supersample ? 1 : 0, uSharp: sharp ? 1 : 0, uPaint: paint ? 1 : 0, uTexel: layout.texel ?? (layout.rect[2] / layout.tw),
        uFxA: new Float32Array((look.fx ?? FX_STILL).A), uFxB: new Float32Array((look.fx ?? FX_STILL).B), uFxC: new Float32Array((look.fx ?? FX_STILL).C), uFxD: new Float32Array((look.fx ?? FX_STILL).D ?? FX_STILL.D),
        uFxTile: fx.tileIndex(tileMode(look)),
        uSoft: m.soft ?? 0, uSoftFront: (m.soft ?? 0) * LIGHT_FRONT, uSoftFree: new Float32Array([m.softA ? 1 : 0, m.softB ? 1 : 0, m.softZ ? 1 : 0]),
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
