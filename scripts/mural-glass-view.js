/**
 * Penumbra – Wall Murals: the view through glass (0.13.0). What a token sees past a pane with Glass on is tinted
 * (Tint × Strength), blurred (Frost: FROST_VIEW squares at 1, as Slow Doors' Frost) and bent (Ripple), so glass
 * looks like glass to players. Murals take this over from Slow Doors only where Glass is on (api.tintsLight).
 *
 * How (0.13.1: exactly Slow Doors' glass overlay, 1.41+; shared/edge-conventions.md §6.5): an overlay on the stage
 * after everything Foundry draws copies the finished picture into a texture (WebGL2 blitFramebuffer: no re-render,
 * no feedback), then shows it again, tinted (sprite tint), blurred (BlurFilter) and bent (Ripple's filter), masked
 * to the floor beyond each pane as the viewer sees it (mural-geometry.js throughRegion). It copies only what is
 * already on screen, so it can't reveal anything (shared rule 1); the blur is in world terms (rule 2). 0.13.0 drew
 * it inside the canvas groups with a render of its own mid-frame: in Foundry the picture came out scaled and moved.
 *
 * The viewer: the controlled token (else, for a player, their first token with vision); none (a GM with nothing
 * selected) shows plain glass. Panes: every mural with Glass on near the view, not the solid wall round a doorway;
 * a wall with Sight from the image only where it's see-through at eye level; a door's leaves where they stand.
 */

import { MODULE_ID, throughRegion, paneSpans, frostViewPx, paneTint, castBottom, castTop } from "./mural-geometry.js";

let deps = null;   // from murals.js: { currentMurals, pxPerUnit, sightOf, eyeLevel }
let node = null;
export const stats = { frames: 0, panes: 0, regions: 0, blurs: 0, lastError: null };

// Ripple's bend of the view (a filter on the copy, after the blur): screen px → world px, sin offsets.
const RIPPLE_FRAG = `
varying vec2 vTextureCoord;
uniform sampler2D uSampler;
uniform vec4 inputSize;
uniform vec4 outputFrame;
uniform vec4 inputClamp;
uniform vec3 uView;        // zoom, view x, view y (screen = world × zoom + view)
uniform vec3 uRip;         // amount (screen px), phase (cycles), wavelength (world px)
void main() {
  vec2 screen = vTextureCoord * inputSize.xy + outputFrame.xy;
  vec2 world = (screen - uView.yz) / uView.x;
  float k = 6.2831853 / uRip.z, ph = uRip.y * 6.2831853;
  vec2 off = uRip.x * vec2(sin(k * world.y + ph), sin(k * world.x - 0.7 * ph)) * inputSize.zw;
  gl_FragColor = texture2D(uSampler, clamp(vTextureCoord + off, inputClamp.xy, inputClamp.zw));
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
  // A Slow Doors door: until Slow Doors says it leaves the view through a mural's glass to murals (its handshake,
  // docs/SLOW-DOORS-GLASS.md), it still draws that view itself (1.47.3: tinted from glassOf, its own Frost); both
  // drawing it would tint twice. Regular walls and core doors are always ours.
  const sd = game.modules?.get?.("slow-doors");
  const sdDraws = !!sd?.active && sd.api?.leavesGlassViewToMurals !== true;
  for (const e of deps.currentMurals()) {
    const m = e.mural, L = m?.look;
    if (!L?.glassOn || m.solid) continue;
    if (sdDraws && Number(e.doc?.door) > 0) continue;
    const band = { bottom: castBottom(m), top: castTop(m) };
    const base = { tint: paneTint(L), frost: L.frost ?? 0, ripple: L.ripple ?? 0, phase: L.ripplePhase ?? 0, bottom: band.bottom, top: band.top };
    // A wall with Sight from the image: only its see-through stretches at eye level, but not while the eye shadow
    // runs (0.14.4): then what the image hides is Foundry's fog, in 3D, and the floor seen through any of the glass
    // is tinted (eye-level spans left floor seen past them untinted: a "hole" in the glass).
    let spans = [[0, 1]];
    if (!e.id.includes("#") && e.doc?.flags?.[MODULE_ID]?.mural?.sight === "image" && !deps.eyeCovers?.(e.doc)) {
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

/** The view now: { a, d, tx, ty } (screen = world × (a, d) + (tx, ty)), from the stage itself (edge-conventions §6.2). */
function viewTransform() {
  const st = canvas?.stage;
  if (!st?.scale?.x) return null;
  const a = st.scale.x, d = st.scale.y;
  return { a, d, tx: st.position.x - (st.pivot?.x ?? 0) * a, ty: st.position.y - (st.pivot?.y ?? 0) * d };
}

const hexOf = rgb => rgb.reduce((h, c) => h * 256 + Math.round(Math.min(1, Math.max(0, c)) * 255), 0);

/**
 * The overlay, as Slow Doors' glass (1.41+): on the stage after everything Foundry draws (scene, lighting, fog), so
 * the copy is the finished picture and nothing can be revealed. First child: the grab (a WebGL2 blit of what's drawn
 * so far into a screen-sized texture); then, per look (Frost, Tint, Ripple), a screen-sized sprite of that copy,
 * tinted, blurred and bent by its filters and masked to the floor beyond the panes. All in the same pass: no
 * nested render. Rebuilt every frame (the viewer, doors and the view move); sprites and filters are reused.
 */
function makeNode() {
  const PIXI = globalThis.PIXI;
  class Grab extends PIXI.Container {
    constructor(owner) { super(); this.owner = owner; }
    render(renderer) {
      const o = this.owner;
      if (!o.active) return;
      try {
        renderer.batch.flush();
        const gl = renderer.gl, rts = renderer.renderTexture, fbs = renderer.framebuffer;
        const target = rts.current;                                   // null = the screen
        const srcFb = target ? target.framebuffer : null;
        const srcGL = srcFb ? srcFb.glFramebuffers[fbs.CONTEXT_UID]?.framebuffer ?? null : null;
        const srcW = srcFb ? srcFb.width : gl.drawingBufferWidth, srcH = srcFb ? srcFb.height : gl.drawingBufferHeight;
        const rt = o.grabTexture(renderer);
        rts.bind(rt);                                                // gives it a GL framebuffer
        const dst = rt.framebuffer.glFramebuffers[fbs.CONTEXT_UID]?.framebuffer;
        if (dst) {
          const w = rt.framebuffer.width, h = rt.framebuffer.height;
          gl.bindFramebuffer(gl.READ_FRAMEBUFFER, srcGL);
          gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, dst);
          // The screen's rows run bottom up, a render texture's top down: flip a copy of the screen.
          if (target) gl.blitFramebuffer(0, 0, srcW, srcH, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.LINEAR);
          else gl.blitFramebuffer(0, 0, srcW, srcH, 0, h, w, 0, gl.COLOR_BUFFER_BIT, gl.LINEAR);
          gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
        }
        rts.bind(target ?? null);                                     // back to where Foundry was drawing
        o.grabbed = true;
      } catch (err) { stats.lastError = `grab: ${err?.message ?? err}`; o.grabbed = false; }
    }
  }
  class GlassView extends PIXI.Container {
    constructor() {
      super();
      this.eventMode = "none";
      this.grab = new Grab(this);
      this.addChild(this.grab);
      this.looks = new Map();   // key → { sprite, mask, blur, ripple }
      this.rt = null;
      this.active = false;
    }
    grabTexture(renderer) {
      const w = renderer.screen.width, h = renderer.screen.height, res = renderer.resolution;
      if (!this.rt || this.rt.destroyed || this.rt.width !== w || this.rt.height !== h || this.rt.resolution !== res) {
        try { this.rt?.destroy(true); } catch { /* gone */ }
        this.rt = PIXI.RenderTexture.create({ width: w, height: h, resolution: res });
        for (const L of this.looks.values()) L.sprite.texture = this.rt;
      }
      return this.rt;
    }
    render(renderer) {
      try { this.update(renderer); } catch (err) { stats.lastError = String(err?.message ?? err); this.active = false; }
      if (!this.active || !(renderer.context?.webGLVersion >= 2)) return;
      super.render(renderer);
      stats.frames++;
    }
    /** This frame's regions into masks, one sprite per look. */
    update(renderer) {
      const eye = viewer(), t = viewTransform();
      const list = eye && t ? regions(eye, Math.max(canvas.dimensions?.width ?? 4000, canvas.dimensions?.height ?? 4000)) : [];
      stats.regions = list.length;
      this.active = list.length > 0;
      const used = new Set();
      if (!this.active) { for (const L of this.looks.values()) L.sprite.visible = false; return; }
      this.grabTexture(renderer);
      const grid = canvas.dimensions?.size ?? 100;
      for (const r of list) {
        const key = `${Math.round(r.frost * 20)}:${hexOf(r.tint)}:${Math.round(r.ripple * 20)}`;
        let L = this.looks.get(key);
        if (!L) {
          L = { sprite: new PIXI.Sprite(this.rt), mask: new PIXI.Graphics(), blur: null, ripple: null, drawn: false };
          L.sprite.mask = L.mask;
          this.addChild(L.mask, L.sprite);
          this.looks.set(key, L);
        }
        if (!used.has(key)) { L.mask.clear(); used.add(key); }
        L.mask.beginFill(0xffffff).drawPolygon(r.points).endFill();
        L.sprite.visible = true;
        L.sprite.tint = hexOf(r.tint);
        // The copy under the view: screen-sized, at the screen's world position.
        // Placed during render, after PIXI worked out this frame's transforms: update its own now, or it lags a
        // frame behind every pan and zoom.
        L.sprite.position.set(-t.tx / t.a, -t.ty / t.d);
        L.sprite.scale.set(1 / t.a, 1 / t.d);
        L.sprite.updateTransform();
        // Frost: a blur in world terms (FROST_VIEW squares at 1), so in screen px at this zoom.
        const px = frostViewPx(r.frost, grid) * Math.abs(t.a);
        const filters = [];
        if (px >= 0.5) {
          L.blur ??= new PIXI.BlurFilter(px, 2);
          L.blur.blur = px;
          L.blur.resolution = px > 8 ? 0.5 : 1;   // a big blur at half resolution: looks the same, costs less
          filters.push(L.blur);
        }
        if (r.ripple > 0) {
          L.ripple ??= new PIXI.Filter(undefined, RIPPLE_FRAG, { uView: new Float32Array(3), uRip: new Float32Array(3) });
          L.ripple.uniforms.uView.set([t.a, t.tx, t.ty]);
          L.ripple.uniforms.uRip.set([r.ripple * 4 * Math.abs(t.a), r.phase, grid]);
          filters.push(L.ripple);
        }
        L.sprite.filters = filters.length ? filters : null;
      }
      for (const [k, L] of this.looks) if (!used.has(k)) { L.sprite.visible = false; L.mask.clear(); }
      stats.blurs = [...this.looks.values()].filter(L => L.sprite.visible && L.sprite.filters?.includes(L.blur)).length;
    }
    destroy(o) {
      try { this.rt?.destroy(true); } catch { /* gone */ }
      for (const L of this.looks.values()) { L.blur?.destroy?.(); L.ripple?.destroy?.(); }
      this.looks.clear();
      super.destroy({ children: true, ...(o ?? {}) });
    }
  }
  return new GlassView();
}

function attach() {
  detach();
  if (!globalThis.PIXI || !canvas?.stage) return;
  node = makeNode();
  node.name = `${MODULE_ID}.glassView`;
  // After everything Foundry draws, before its scene transition overlay (as Slow Doors' glass).
  const kids = canvas.stage.children, ia = kids.findIndex(c => c?.constructor?.name === "TransitionContainer");
  canvas.stage.addChildAt(node, ia >= 0 ? ia : kids.length);
}
function detach() { if (node) { node.parent?.removeChild(node); node.destroy(); node = null; } }

/** Install (murals.js, at init). */
export function installGlassView(d) {
  deps = d;
  Hooks.on("canvasReady", attach);
  Hooks.on("canvasTearDown", detach);
}

/** For tests and diagnose. */
export const _test = { get node() { return node; }, attach, detach };
