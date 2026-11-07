/**
 * Penumbra – Wall Murals: the view through glass (0.13.0). What a token sees past a pane with Glass on is tinted
 * (Tint × Strength), blurred (Frost: FROST_VIEW squares at 1, as Slow Doors' Frost) and bent (Ripple), so glass
 * looks like glass to players. Murals take this over from Slow Doors only where Glass is on (api.tintsLight).
 *
 * How (Slow Doors' FrostGrab pattern, shared/edge-conventions.md §6.5): a node drawn right after the scene's
 * environment (so the scene is lit and the fog of war still goes over it) copies what's drawn so far into a texture
 * (WebGL2 blitFramebuffer: no re-render, no feedback), blurs a small copy per Frost, and draws it back, tinted, over
 * the floor beyond each pane as the viewer sees it (mural-geometry.js throughRegion). It copies only what is already
 * on screen, so it can't reveal anything (shared rule 1); Quality isn't in it (the blur is in world terms, rule 2).
 *
 * The viewer: the controlled token (else, for a player, their first token with vision); none (a GM with nothing
 * selected) shows plain glass. Panes: every mural with Glass on near the view, not the solid wall round a doorway;
 * a wall with Sight from the image only where it's see-through at eye level; a door's leaves where they stand.
 */

import { MODULE_ID, throughRegion, paneSpans, frostViewPx, paneTint, castBottom, castTop } from "./mural-geometry.js";

let deps = null;   // from murals.js: { currentMurals, pxPerUnit, sightOf, eyeLevel }
let node = null;
export const stats = { frames: 0, panes: 0, regions: 0, blurs: 0, lastError: null };

const VERT = `
precision highp float;
attribute vec2 aVertexPosition;
uniform mat3 projectionMatrix;
uniform mat3 translationMatrix;
varying vec2 vWorld;
void main() {
  vWorld = aVertexPosition;
  gl_Position = vec4((projectionMatrix * translationMatrix * vec3(aVertexPosition, 1.0)).xy, 0.0, 1.0);
}`;

// The copy at this pixel (gl_FragCoord: the copy came from the same target), tinted; Ripple bends where it reads.
const FRAG = `
precision highp float;
varying vec2 vWorld;
uniform sampler2D uView;
uniform vec2 uSize;        // the target's size in pixels
uniform vec3 uTint;
uniform vec3 uRipple;      // amount (px on screen), phase (cycles), wavelength (world px)
void main() {
  vec2 p = gl_FragCoord.xy;
  if (uRipple.x > 0.0) {
    float ph = uRipple.y * 6.2831853, k = 6.2831853 / uRipple.z;
    p += uRipple.x * vec2(sin(k * vWorld.y + ph), sin(k * vWorld.x - 0.7 * ph));
  }
  vec4 c = texture2D(uView, clamp(p / uSize, vec2(0.0), vec2(1.0)));
  gl_FragColor = vec4(c.rgb * uTint, 1.0);
}`;

/** The viewer's eye: { x, y (px), z (px) } or null. */
export function viewer() {
  const tokens = canvas?.tokens;
  let t = tokens?.controlled?.[0] ?? null;
  if (!t && !game.user?.isGM) t = tokens?.placeables?.find(p => p.isOwner && p.document?.sight?.enabled) ?? null;
  if (!t) return null;
  const v = t.vision?.data, c = t.center ?? { x: t.x, y: t.y };
  const k = deps?.pxPerUnit?.() ?? 1;
  return { x: Number.isFinite(v?.x) ? v.x : c.x, y: Number.isFinite(v?.y) ? v.y : c.y, z: (deps?.eyeLevel?.() ?? 0) * k };
}

/** The panes now: [{ segment, bottom, top (px), tint, frost, ripple, phase }] (Glass on, not solid). */
export function panes(eye = viewer()) {
  if (!deps || !eye) return [];
  const out = [], sightCache = new Map();
  for (const e of deps.currentMurals()) {
    const m = e.mural, L = m?.look;
    if (!L?.glassOn || m.solid) continue;
    const band = { bottom: castBottom(m), top: castTop(m) };
    const base = { tint: paneTint(L), frost: L.frost ?? 0, ripple: L.ripple ?? 0, phase: L.ripplePhase ?? 0, bottom: band.bottom, top: band.top };
    // A wall with Sight from the image: only its see-through stretches at eye level.
    let spans = [[0, 1]];
    if (!e.id.includes("#") && e.doc?.flags?.[MODULE_ID]?.mural?.sight === "image") {
      if (!sightCache.has(e.wall)) sightCache.set(e.wall, deps.sightOf?.(e.doc) ?? null);
      const s = sightCache.get(e.wall);
      if (s) spans = paneSpans(s.runs);
    }
    for (const [a, b] of spans) {
      const seg = [m.ax + (m.bx - m.ax) * a, m.ay + (m.by - m.ay) * a, m.ax + (m.bx - m.ax) * b, m.ay + (m.by - m.ay) * b];
      out.push({ ...base, segment: seg, id: e.id });
    }
  }
  return out;
}

/** The regions to draw: [{ points, tint, frost, ripple, phase }]. `reach`: how far past a pane (px). */
export function regions(eye = viewer(), reach = 4000) {
  const out = [];
  for (const p of panes(eye)) {
    const points = throughRegion(eye, p.segment, p, reach);
    if (points) out.push({ ...p, points });
  }
  return out;
}

/** The node that draws them (after the environment). */
function makeNode() {
  const PIXI = globalThis.PIXI;
  class GlassView extends PIXI.Container {
    constructor() {
      super();
      this.program = PIXI.Program.from(VERT, FRAG);
      this.grab = null;
      this.blurs = new Map();   // frost step → { rt, sprite, filter }
      this.sortableChildren = false;
    }
    render(renderer) {
      if (!this.visible || !this.renderable) return;
      try { this.draw(renderer); } catch (err) { stats.lastError = String(err?.message ?? err); }
    }
    draw(renderer) {
      const eye = viewer();
      const list = eye ? regions(eye, Math.max(canvas.dimensions?.width ?? 4000, canvas.dimensions?.height ?? 4000)) : [];
      stats.regions = list.length;
      if (!list.length) return;
      const gl = renderer.gl;
      if (!(renderer.context?.webGLVersion >= 2)) return;
      renderer.batch.flush();
      // What's drawn so far, copied (WebGL2 blit from the bound target).
      const rtSys = renderer.renderTexture, prev = rtSys.current;
      const sf = rtSys.sourceFrame.clone(), df = rtSys.destinationFrame.clone();
      const W = prev ? prev.baseTexture.realWidth : gl.drawingBufferWidth, H = prev ? prev.baseTexture.realHeight : gl.drawingBufferHeight;
      if (!this.grab || this.grab.width !== W || this.grab.height !== H) {
        this.grab?.destroy(true);
        this.grab = PIXI.RenderTexture.create({ width: W, height: H, resolution: 1 });
      }
      rtSys.bind(this.grab);
      const readFb = prev ? prev.framebuffer.glFramebuffers[renderer.CONTEXT_UID]?.framebuffer ?? null : null;
      const grabFb = this.grab.framebuffer.glFramebuffers[renderer.CONTEXT_UID]?.framebuffer;
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, readFb);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, grabFb);
      gl.blitFramebuffer(0, 0, W, H, 0, 0, W, H, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      gl.bindFramebuffer(gl.FRAMEBUFFER, grabFb);
      // Blurred copies, one per Frost (in steps of 0.05): world px → screen px at the view's scale.
      const scale = Math.abs(canvas.stage?.scale?.x ?? 1), grid = canvas.dimensions?.size ?? 100;
      const views = new Map();
      for (const r of list) {
        const step = Math.round(r.frost * 20);
        if (views.has(step)) continue;
        const px = frostViewPx(step / 20, grid) * scale;
        views.set(step, px < 0.5 ? this.grab : this.blurred(renderer, step, px, W, H));
      }
      stats.blurs = views.size;
      // Back to the target, then each region.
      rtSys.bind(prev, sf, df);
      for (const r of list) {
        const n = r.points.length / 2, idx = [];
        for (let i = 1; i < n - 1; i++) idx.push(0, i, i + 1);
        const geom = new PIXI.Geometry().addAttribute("aVertexPosition", new Float32Array(r.points), 2).addIndex(new Uint16Array(idx));
        const shader = new PIXI.Shader(this.program, {
          uView: views.get(Math.round(r.frost * 20)), uSize: new Float32Array([W, H]), uTint: new Float32Array(r.tint),
          uRipple: new Float32Array([r.ripple * 4 * scale * (W / Math.max(1, renderer.screen.width)), r.phase, grid])
        });
        const mesh = new PIXI.Mesh(geom, shader, PIXI.State.for2d(), PIXI.DRAW_MODES.TRIANGLES);
        mesh.transform = this.transform;   // world coordinates, through the view
        mesh.render(renderer);
        renderer.batch.flush();
        mesh.destroy();
        geom.destroy();
      }
      stats.frames++;
      stats.panes = list.length;
    }
    /** A blurred, smaller copy of the grab: Frost's blur (screen px). */
    blurred(renderer, step, px, W, H) {
      const PIXI = globalThis.PIXI;
      const down = Math.min(8, Math.max(1, Math.floor(px / 4)));   // a big blur on a small copy
      const w = Math.max(1, Math.ceil(W / down)), h = Math.max(1, Math.ceil(H / down));
      let b = this.blurs.get(step);
      if (!b) {
        b = { rt: PIXI.RenderTexture.create({ width: w, height: h, resolution: 1 }), sprite: new PIXI.Sprite(), filter: new PIXI.BlurFilter(1, 3) };
        b.sprite.filters = [b.filter];
        this.blurs.set(step, b);
      }
      if (b.rt.width !== w || b.rt.height !== h) b.rt.resize(w, h);
      b.filter.blur = px / down;
      b.sprite.texture = this.grab;
      b.sprite.scale.set(1 / down);
      // Rows as they were read (a render texture keeps the copy's row order), so gl_FragCoord reads it back in place.
      // A render inside the frame: put back what it resets.
      const toScreen = renderer.objectRenderer?.renderingToScreen;
      renderer.render(b.sprite, { renderTexture: b.rt, clear: true });
      if (renderer.objectRenderer && toScreen !== undefined) renderer.objectRenderer.renderingToScreen = toScreen;
      return b.rt;
    }
    destroy(o) {
      this.grab?.destroy(true);
      for (const b of this.blurs.values()) { b.rt.destroy(true); b.filter.destroy?.(); b.sprite.destroy(); }
      this.blurs.clear();
      super.destroy(o);
    }
  }
  return new GlassView();
}

function attach() {
  detach();
  if (!globalThis.PIXI || !canvas?.stage) return;
  node = makeNode();
  node.name = `${MODULE_ID}.glassView`;
  const env = canvas.environment, parent = env?.parent;
  if (parent) parent.addChildAt(node, parent.getChildIndex(env) + 1);
  else canvas.stage.addChild(node);
}
function detach() { if (node) { node.parent?.removeChild(node); node.destroy({ children: true }); node = null; } }

/** Install (murals.js, at init). */
export function installGlassView(d) {
  deps = d;
  Hooks.on("canvasReady", attach);
  Hooks.on("canvasTearDown", detach);
}

/** For tests and diagnose. */
export const _test = { get node() { return node; }, attach, detach };
