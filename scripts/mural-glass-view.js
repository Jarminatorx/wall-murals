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
precision highp float;   // 0.15.0: as the filter's vertex shader has inputSize (a mismatch fails to link)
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

/**
 * The panes now: [{ segment, bottom, top (px), tint, frost, ripple, phase }]. 0.19.0 (no Glass box): murals with a Tint,
 * Frost or Ripple (the view through them is tinted, blurred or bent), not the solid wall round a doorway.
 */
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
    const tinted = L && (L.tintR < 0.999 || L.tintG < 0.999 || L.tintB < 0.999);
    // 0.38.0 (the user: Ripple bent the grid, tokens and all seen through, not just the shadow): Ripple is a motion of
    // the image now (light and sight shadows); the view through is tinted and frosted, never bent.
    if (!L || m.solid || !(tinted || L.frost > 0)) continue;
    if (sdDraws && Number(e.doc?.door) > 0) continue;
    // 0.20.0: the eye shadow's overlay tints this view already (pane by pane): only Frost and Ripple here.
    const eyeTints = !!deps.eyeTints?.(e.doc);
    if (eyeTints && !(L.frost > 0)) continue;
    const band = { bottom: castBottom(m), top: castTop(m) };
    // 0.24.0: Bars are glass, seen by the eye shadow: only what's seen through the bars is frosted and bent (its
    // glass share, eyeGlassMask); the gaps stay clear.
    const barsOnly = eyeTints && L.glassParts === "bars";
    const base = { tint: eyeTints ? [1, 1, 1] : paneTint(L), frost: L.frost ?? 0, ripple: 0, phase: 0, bottom: band.bottom, top: band.top, barsOnly };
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

/** Regions one region filter takes (more: another slot). */
export const MAX_REGIONS = 8;
/** Soft edges of the view through glass (0.15.0), screen px: about Foundry's own vision blur at this zoom. */
const softPx = () => Math.max(3, 2.5 * (Number(canvas?.blur?.strength) || 4));

/*
 * The region filter (0.15.0): which of the copy is seen through a pane, and its tint, in one pass. For each screen
 * pixel, its world point; inside a region (a convex quad), how far inside, softened over `uSoft` world px (as
 * Foundry's vision edges, not a hard stencil line: the user); the copy × that region's tint × that share. Frost is a
 * masked blur: the blur runs over that masked copy, then a second pass (uMode 1) divides by the blurred mask and puts
 * the soft edge back. So near an edge it averages only what's seen through the glass (it pulled in the bright floor
 * on this side: the user's "untinted zone"), and never spills a tinted halo past the pane. Ripple comes last.
 */
const REGION_FRAG = `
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
uniform float uMode;                // 0: mask and tint; 1: after the blur, divide by its blurred mask (see below)
uniform sampler2D uGlass;           // 0.24.0: the eye shadow's glass share seen (1 − it, in r), over uGlassRect (world px)
uniform vec4 uGlassRect;
uniform float uBarsOnly[${MAX_REGIONS}];   // 1: this region's view is frosted and bent only through the glass (Bars are glass)
uniform sampler2D uSeen;            // 0.25.0: the eye shadow's mask (r), over uSeenRect (world px), seen from uSeenCut
uniform vec4 uSeenRect;
uniform float uSeenCut;
uniform sampler2D uOv;              // 0.68.0: the eye shadow's overlay (rgb: what each pane lets by), over uOvRect (world px)
uniform vec4 uOvRect;
uniform float uOvBlur;              // 0.69.0: Frost's blur radius (world px), to blur the overlay as the copy was
uniform sampler2D uPa;              // 0.77.0: the eye shadow's paint (added after the overlay), over uOvRect too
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
    // 0.70.0 (the user: a light line along the view's side, where the next wall's shadow starts): the soft edge all
    // inside the region (it ran half outside, laying the frosted average over the dark beyond it).
    float al = clamp(d / uSoft, 0.0, 1.0);
    if (uBarsOnly[i] > 0.5 && uGlassRect.z > 0.0) {
      vec2 g = (w - uGlassRect.xy) / uGlassRect.zw;
      al *= all(greaterThanEqual(g, vec2(0.0))) && all(lessThanEqual(g, vec2(1.0))) ? 1.0 - texture2D(uGlass, g).r : 0.0;
    }
    if (al > best) { best = al; tint = uTint[i]; }
  }
  // 0.25.0 (the user: Frost should not blur the eye shadow): only what the eye shadow lets be seen is frosted. What it
  // hides keeps its own crisp edge (the copy isn't drawn there), and the masked blur averages only what's seen.
  if (uSeenRect.z > 0.0) {
    vec2 g = (w - uSeenRect.xy) / uSeenRect.zw;
    if (all(greaterThanEqual(g, vec2(0.0))) && all(lessThanEqual(g, vec2(1.0))))
      best *= smoothstep(uSeenCut - 0.03, uSeenCut + 0.03, texture2D(uSeen, g).r);
  }
  vec4 col = texture2D(uSampler, vTextureCoord);
  // 0.68.0 (the user: Frost mushed the lead and the panes' colours together): the copy holds the overlay (each pane's
  // colour, multiplied in); after the blur each pane's own colour is put back sharp (0.69.0, below).
  if (uMode > 0.5) {
    // Frost's blur ran over the masked copy: what it kept is the average of what's seen through the glass only.
    vec3 avg = col.a > 1e-3 ? col.rgb / col.a : vec3(0.0);
    // 0.69.0 (the user: a white glow round the edges with 0.68.0): dividing the copy by the overlay before the blur
    // brightened what Foundry draws after the overlay (fog, the vision's edge). Instead the blurred copy is put right
    // by the sharp overlay over the overlay blurred alike (16 taps on a disc): a pane's own colour edge comes back
    // sharp, and where the overlay is even (or absent) nothing changes.
    if (uOvRect.z > 0.0 && uOvBlur > 0.0) {
      // Weighted by what's seen, as the copy's blur was (else the hidden lead darkens it: bright rims in the panes).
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
      // 0.77.0: the view = what's behind × the overlay + the paint: the blurred paint taken out, what's behind put
      // right as before, and the paint added back sharp.
      vec3 base = max(avg - pb, vec3(0.0));
      avg = min(base * ov / max(ob, vec3(0.02)), max(base, ov)) + paAt(w);
    }
    // 0.72.0 (the user: the clear hole was frosted like the rest; "multiply the blur by the alpha"): the frosted view
    // laid over the sharp one by how dense the mural is there, from the overlay (1 − its brightest channel: a hole
    // lets all by, 0; a grey pane at d, d; a coloured one a little more); no overlay: all frosted.
    float fw = uOvRect.z > 0.0 ? clamp(1.0 - max(ovAt(w).r, max(ovAt(w).g, ovAt(w).b)), 0.0, 1.0) : 1.0;
    gl_FragColor = vec4(avg, 1.0) * (col.a > 1e-3 ? best * fw : 0.0);
    return;
  }
  gl_FragColor = vec4(col.rgb * tint, col.a) * best;
}`;

/**
 * The overlay, as Slow Doors' glass (1.41+): on the stage after everything Foundry draws (scene, lighting, fog), so
 * the copy is the finished picture and nothing can be revealed. First child: the grab (a WebGL2 blit of what's drawn
 * so far into a screen-sized texture); then, per slot (one Frost and Ripple; 0.15.0), a screen-sized sprite of that
 * copy with its filters: the regions (soft edged, each tinted), Frost's blur, Ripple's bend. All in the same pass: no
 * nested render. Rebuilt every frame (the viewer, doors and the view move). Slots, sprites and filters are kept and
 * reused, never made anew for a new value (0.15.0: a new Strength made a new sprite and mask, and the glass came out
 * shredded for that first frame: the user).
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
  const regionFilter = mode => new PIXI.Filter(undefined, REGION_FRAG, { uView: new Float32Array(4), uQ: new Float32Array(MAX_REGIONS * 8), uTint: new Float32Array(MAX_REGIONS * 3), uCount: 0, uSoft: 1, uMode: mode,
    uGlass: PIXI.Texture.WHITE, uGlassRect: new Float32Array(4), uBarsOnly: new Float32Array(MAX_REGIONS),
    uSeen: PIXI.Texture.WHITE, uSeenRect: new Float32Array(4), uSeenCut: 0, uOv: PIXI.Texture.WHITE, uOvRect: new Float32Array(4), uOvBlur: 0, uPa: PIXI.Texture.EMPTY });
  class GlassView extends PIXI.Container {
    constructor() {
      super();
      this.eventMode = "none";
      this.grab = new Grab(this);
      this.addChild(this.grab);
      this.slots = [];          // [{ sprite, region, blur, ripple }]
      this.rt = null;
      this.active = false;
    }
    grabTexture(renderer) {
      const w = renderer.screen.width, h = renderer.screen.height, res = renderer.resolution;
      if (!this.rt || this.rt.destroyed || this.rt.width !== w || this.rt.height !== h || this.rt.resolution !== res) {
        try { this.rt?.destroy(true); } catch { /* gone */ }
        this.rt = PIXI.RenderTexture.create({ width: w, height: h, resolution: res });
        for (const S of this.slots) S.sprite.texture = this.rt;
      }
      return this.rt;
    }
    slot(i) {
      while (this.slots.length <= i) {
        // 0.15.19 (Slow Doors 1.47.24): the regions' edge is cut on a holder round the sprite, at full resolution,
        // after the sprite's own filters (the regions' mask and tint, Frost's blur, Ripple). PIXI runs a stack of
        // filters at its lowest resolution, so with a big Frost (its blur at half) the edge came out jaggy, and Ripple
        // bent it. Now: blurred inside, the edge crisp (softened only as Foundry's vision edges are), as Slow Doors'.
        const S = { sprite: new PIXI.Sprite(this.rt ?? PIXI.Texture.EMPTY), holder: new PIXI.Container(), blur: null, ripple: null,
          region: regionFilter(0), renorm: regionFilter(1) };
        S.sprite.visible = false;
        S.holder.addChild(S.sprite);
        S.holder.filters = [S.renorm];
        this.addChild(S.holder);
        this.slots.push(S);
      }
      return this.slots[i];
    }
    render(renderer) {
      try { this.update(renderer); } catch (err) { stats.lastError = String(err?.message ?? err); this.active = false; }
      if (!this.active || !(renderer.context?.webGLVersion >= 2)) return;
      super.render(renderer);
      stats.frames++;
    }
    /** This frame's regions, grouped by Frost and Ripple into slots (at most MAX_REGIONS each). */
    update(renderer) {
      const eye = viewer(), t = viewTransform();
      const list = eye && t ? regions(eye, Math.max(canvas.dimensions?.width ?? 4000, canvas.dimensions?.height ?? 4000)) : [];
      stats.regions = list.length;
      this.active = list.length > 0;
      if (!this.active) { for (const S of this.slots) S.sprite.visible = false; return; }
      this.grabTexture(renderer);
      const grid = canvas.dimensions?.size ?? 100;
      const groups = new Map();
      for (const r of list) {
        const key = `${Math.round(r.frost * 20)}:${Math.round(r.ripple * 20)}`;
        let g = groups.get(key);
        if (!g || g.at(-1).length >= MAX_REGIONS) { if (!g) groups.set(key, g = []); g.push([]); }
        g.at(-1).push(r);
      }
      let i = 0;
      for (const chunks of groups.values()) for (const rs of chunks) {
        const S = this.slot(i++), r0 = rs[0];
        S.sprite.visible = true;
        S.sprite.texture = this.rt;
        // The copy under the view: screen-sized, at the screen's world position. Placed during render, after PIXI
        // worked out this frame's transforms: update its own now, or it lags a frame behind every pan and zoom.
        S.sprite.position.set(-t.tx / t.a, -t.ty / t.d);
        S.sprite.scale.set(1 / t.a, 1 / t.d);
        S.sprite.updateTransform();
        const u = S.region.uniforms;
        u.uView.set([t.a, t.d, t.tx, t.ty]);
        u.uQ.fill(0); u.uTint.fill(1); u.uBarsOnly.fill(0);
        // 0.24.0: the eye shadow's glass share, for Bars-are-glass regions (none: the whole region, as before).
        const gm = rs.some(r => r.barsOnly) ? deps.eyeGlassMask?.() ?? null : null;
        u.uGlass = gm?.texture ?? PIXI.Texture.WHITE;
        u.uGlassRect.set(gm ? gm.rect : [0, 0, 0, 0]);
        const sm = deps.eyeSeenMask?.() ?? null;
        u.uSeen = sm?.texture ?? PIXI.Texture.WHITE;
        u.uSeenRect.set(sm ? sm.rect : [0, 0, 0, 0]);
        u.uSeenCut = sm?.cut ?? 0;
        // 0.68.0: with Frost, the overlay out before the blur and back after (none without Frost: nothing to keep sharp).
        const om = r0.frost > 0 ? deps.eyeOverlayMask?.() ?? null : null;
        u.uOv = om?.texture ?? PIXI.Texture.WHITE;
        u.uPa = om?.paint ?? PIXI.Texture.EMPTY;   // 0.77.0
        u.uOvRect.set(om ? om.rect : [0, 0, 0, 0]);
        u.uOvBlur = om ? frostViewPx(r0.frost, grid) : 0;
        rs.forEach((r, k) => { for (let c = 0; c < 8; c++) u.uQ[k * 8 + c] = r.points[c]; u.uTint.set(r.tint.slice(0, 3), k * 3); u.uBarsOnly[k] = r.barsOnly ? 1 : 0; });
        u.uCount = rs.length;
        u.uSoft = softPx() / Math.abs(t.a);
        const filters = [S.region];
        // Frost: a blur in world terms (FROST_VIEW squares at 1), so in screen px at this zoom; after the regions.
        const px = frostViewPx(r0.frost, grid) * Math.abs(t.a);
        if (px >= 0.5) {
          S.blur ??= new PIXI.BlurFilter(px, 2);
          S.blur.blur = px;
          S.blur.resolution = px > 8 ? 0.5 : 1;   // a big blur at half resolution: looks the same, costs less
          filters.push(S.blur);
        }
        // The masked blur's second half, on the holder (full resolution, after Ripple too): the same regions, dividing
        // by the blurred mask, and the edge cut again. Without Frost it leaves the view as the regions drew it.
        { const v = S.renorm.uniforms;
          v.uView.set(u.uView); v.uQ.set(u.uQ); v.uTint.set(u.uTint); v.uCount = u.uCount; v.uSoft = u.uSoft;
          v.uGlass = u.uGlass; v.uGlassRect.set(u.uGlassRect); v.uBarsOnly.set(u.uBarsOnly);
          v.uSeen = u.uSeen; v.uSeenRect.set(u.uSeenRect); v.uSeenCut = u.uSeenCut; v.uOv = u.uOv; v.uPa = u.uPa; v.uOvRect.set(u.uOvRect); v.uOvBlur = u.uOvBlur; }
        if (r0.ripple > 0) {
          S.ripple ??= new PIXI.Filter(undefined, RIPPLE_FRAG, { uView: new Float32Array(3), uRip: new Float32Array(3) });
          S.ripple.uniforms.uView.set([t.a, t.tx, t.ty]);
          S.ripple.uniforms.uRip.set([r0.ripple * 4 * Math.abs(t.a), r0.phase, grid]);
          filters.push(S.ripple);
        }
        // The same list each frame unless what's in it changes (a new array would rebuild PIXI's filter state).
        const cur = S.sprite.filters;
        if (!cur || cur.length !== filters.length || cur.some((f, k) => f !== filters[k])) S.sprite.filters = filters;
      }
      for (let k = i; k < this.slots.length; k++) this.slots[k].sprite.visible = false;
      stats.blurs = this.slots.filter(S => S.sprite.visible && S.sprite.filters?.includes(S.blur)).length;
    }
    destroy(o) {
      try { this.rt?.destroy(true); } catch { /* gone */ }
      for (const S of this.slots) { S.region?.destroy?.(); S.renorm?.destroy?.(); S.blur?.destroy?.(); S.ripple?.destroy?.(); }
      this.slots = [];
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
  // 0.70.0 (the user: with Frost, targets, names and bars over a token seen through came out in pieces): just under
  // Foundry's interface (the scene, lighting and fog are in the copy; the tokens' borders, targets, names and bars
  // drawn after, crisp); without one, after everything, before the scene transition overlay (as Slow Doors' glass).
  // The copy's sprites are placed in world terms: the interface's holder is in world terms too (it holds the tokens).
  // 0.71.0 (the user: the target still in pieces): in v14 the interface group isn't the stage's own child (0.70.0
  // looked only there, so the view still came after everything). Now beside it in whatever holds it, at its zIndex
  // (a sorting parent keeps the order they're in for equal zIndex).
  const iface = canvas.interface, holder = iface?.parent;
  if (holder && typeof holder.addChildAt === "function") {
    node.zIndex = iface.zIndex ?? 0;
    holder.addChildAt(node, Math.max(0, holder.children.indexOf(iface)));
    return;
  }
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
