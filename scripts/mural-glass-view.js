/**
 * The view through glass: copies the finished picture, then shows it again, tinted and frosted, over the floor beyond
 * each pane. The copy holds only what is already on screen, so it can reveal nothing hidden.
 */

import { MODULE_ID, throughRegion, paneSpans, frostViewPx, paneTint, castBottom, castTop } from "./mural-geometry.js";

let deps = null;
let node = null;
export const stats = { frames: 0, regions: 0, blurs: 0, lastError: null };

/** The viewer's eye (world px, z too) or null: the controlled token, else a player's first token with sight. */
export function viewer() {
  const tokens = canvas?.tokens;
  let t = tokens?.controlled?.[0] ?? null;
  if (!t && !game.user?.isGM) t = tokens?.placeables?.find(p => p.isOwner && p.document?.sight?.enabled) ?? null;
  if (!t) return null;
  const v = t.vision?.data, c = t.center ?? { x: t.x, y: t.y };
  const k = deps?.pxPerUnit?.() ?? 1;
  return { x: Number.isFinite(v?.x) ? v.x : c.x, y: Number.isFinite(v?.y) ? v.y : c.y, z: (deps?.eyeLevel?.() ?? 0) * k };
}

/** The panes now, heights in px: murals with a Tint or Frost, except the solid wall round a doorway. */
export function panes(eye = viewer()) {
  if (!deps || !eye) return [];
  const out = [], sightCache = new Map();
  // Slow Doors draws the view through its own doors' glass until its API leaves that to murals: both would tint twice.
  const sd = game.modules?.get?.("slow-doors");
  const sdDraws = !!sd?.active && sd.api?.leavesGlassViewToMurals !== true;
  for (const e of deps.currentMurals()) {
    const m = e.mural, L = m?.look;
    const tinted = L && (L.tintR < 0.999 || L.tintG < 0.999 || L.tintB < 0.999);
    if (!L || m.solid || !(tinted || L.frost > 0)) continue;
    if (sdDraws && Number(e.doc?.door) > 0) continue;
    // The eye shadow's overlay already tints this view: only Frost is left to draw.
    const eyeTints = !!deps.eyeTints?.(e.doc);
    if (eyeTints && !(L.frost > 0)) continue;
    const band = { bottom: castBottom(m), top: castTop(m) };
    const base = { tint: eyeTints ? [1, 1, 1] : paneTint(L), frost: L.frost ?? 0, bottom: band.bottom, top: band.top };
    // Sight from the image: only the see-through stretches at eye level. While the eye shadow covers the wall, the whole
    // pane: the eye sees floor through the glass above and below eye level too.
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

/** The floor seen through each pane, as convex quads (world px). `reach`: how far past a pane. */
export function regions(eye = viewer(), reach = 4000) {
  const out = [];
  for (const p of panes(eye)) {
    const points = throughRegion(eye, p.segment, p, reach);
    if (points) out.push({ ...p, points });
  }
  return out;
}

/** The view now: screen = world × (a, d) + (tx, ty). */
function viewTransform() {
  const st = canvas?.stage;
  if (!st?.scale?.x) return null;
  const a = st.scale.x, d = st.scale.y;
  return { a, d, tx: st.position.x - (st.pivot?.x ?? 0) * a, ty: st.position.y - (st.pivot?.y ?? 0) * d };
}

/** The most regions one filter takes: more fill another slot. */
export const MAX_REGIONS = 8;
/** The soft edge's width in screen px, close to Foundry's own vision blur. */
const softPx = () => Math.max(3, 2.5 * (Number(canvas?.blur?.strength) || 4));

/*
 * The region filter, in two passes. uMode 0 masks the copy to the regions (convex quads) and tints it. Frost blurs
 * that masked copy. uMode 1 divides by the blurred mask and cuts the edge again, so the blur averages only what is
 * seen through the glass and spills no halo past the pane.
 */
const REGION_FRAG = `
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
    // Frost follows the mural's density (1 − the overlay's brightest channel), so a clear hole stays sharp.
    float fw = uOvRect.z > 0.0 ? clamp(1.0 - max(ovAt(w).r, max(ovAt(w).g, ovAt(w).b)), 0.0, 1.0) : 1.0;
    gl_FragColor = vec4(avg, 1.0) * (col.a > 1e-3 ? best * fw : 0.0);
    return;
  }
  gl_FragColor = vec4(col.rgb * tint, col.a) * best;
}`;

/**
 * The grab copies what Foundry has drawn so far, then each slot (one Frost value) shows a screen-sized sprite of the
 * copy through its filters, all in the same pass. Slots are kept and reused: a new sprite and mask for each new value
 * draw a broken first frame.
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
        const target = rts.current;                                   // null: the screen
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
          // The screen's rows run bottom up and a render texture's top down, so a copy of the screen is flipped.
          if (target) gl.blitFramebuffer(0, 0, srcW, srcH, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.LINEAR);
          else gl.blitFramebuffer(0, 0, srcW, srcH, 0, h, w, 0, gl.COLOR_BUFFER_BIT, gl.LINEAR);
          gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
        }
        rts.bind(target ?? null);
        o.grabbed = true;
      } catch (err) { stats.lastError = `grab: ${err?.message ?? err}`; o.grabbed = false; }
    }
  }
  const regionFilter = mode => new PIXI.Filter(undefined, REGION_FRAG, { uView: new Float32Array(4), uQ: new Float32Array(MAX_REGIONS * 8), uTint: new Float32Array(MAX_REGIONS * 3), uCount: 0, uSoft: 1, uMode: mode,
    uSeen: PIXI.Texture.WHITE, uSeenRect: new Float32Array(4), uSeenCut: 0, uOv: PIXI.Texture.WHITE, uOvRect: new Float32Array(4), uOvBlur: 0, uPa: PIXI.Texture.EMPTY });
  class GlassView extends PIXI.Container {
    constructor() {
      super();
      this.eventMode = "none";
      this.grab = new Grab(this);
      this.addChild(this.grab);
      this.slots = [];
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
        // PIXI runs a filter stack at its lowest resolution, and Frost blurs at half. The holder cuts the edge at full
        // resolution, where the sprite's own stack would leave it jagged.
        const S = { sprite: new PIXI.Sprite(this.rt ?? PIXI.Texture.EMPTY), holder: new PIXI.Container(), blur: null,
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
    /** This frame's regions, grouped by Frost into slots of at most MAX_REGIONS each. */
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
        const key = Math.round(r.frost * 20);
        let g = groups.get(key);
        if (!g || g.at(-1).length >= MAX_REGIONS) { if (!g) groups.set(key, g = []); g.push([]); }
        g.at(-1).push(r);
      }
      let i = 0;
      for (const chunks of groups.values()) for (const rs of chunks) {
        const S = this.slot(i++), r0 = rs[0];
        S.sprite.visible = true;
        S.sprite.texture = this.rt;
        // PIXI has already worked out this frame's transforms: without its own update the sprite lags a frame behind.
        S.sprite.position.set(-t.tx / t.a, -t.ty / t.d);
        S.sprite.scale.set(1 / t.a, 1 / t.d);
        S.sprite.updateTransform();
        const u = S.region.uniforms;
        u.uView.set([t.a, t.d, t.tx, t.ty]);
        u.uQ.fill(0); u.uTint.fill(1);
        const sm = deps.eyeSeenMask?.() ?? null;
        u.uSeen = sm?.texture ?? PIXI.Texture.WHITE;
        u.uSeenRect.set(sm ? sm.rect : [0, 0, 0, 0]);
        u.uSeenCut = sm?.cut ?? 0;
        // Only Frost needs the overlay: an unblurred copy keeps the panes sharp.
        const om = r0.frost > 0 ? deps.eyeOverlayMask?.() ?? null : null;
        u.uOv = om?.texture ?? PIXI.Texture.WHITE;
        u.uPa = om?.paint ?? PIXI.Texture.EMPTY;
        u.uOvRect.set(om ? om.rect : [0, 0, 0, 0]);
        u.uOvBlur = om ? frostViewPx(r0.frost, grid) : 0;
        rs.forEach((r, k) => { for (let c = 0; c < 8; c++) u.uQ[k * 8 + c] = r.points[c]; u.uTint.set(r.tint.slice(0, 3), k * 3); });
        u.uCount = rs.length;
        u.uSoft = softPx() / Math.abs(t.a);
        const filters = [S.region];
        // Screen px at this zoom.
        const px = frostViewPx(r0.frost, grid) * Math.abs(t.a);
        if (px >= 0.5) {
          S.blur ??= new PIXI.BlurFilter(px, 2);
          S.blur.blur = px;
          S.blur.resolution = px > 8 ? 0.5 : 1;   // a big blur looks the same at half resolution and costs less
          filters.push(S.blur);
        }
        // The holder's pass takes the same regions. Without Frost it leaves the view as the first pass drew it.
        { const v = S.renorm.uniforms;
          v.uView.set(u.uView); v.uQ.set(u.uQ); v.uTint.set(u.uTint); v.uCount = u.uCount; v.uSoft = u.uSoft;
          v.uSeen = u.uSeen; v.uSeenRect.set(u.uSeenRect); v.uSeenCut = u.uSeenCut; v.uOv = u.uOv; v.uPa = u.uPa; v.uOvRect.set(u.uOvRect); v.uOvBlur = u.uOvBlur; }
        // A new array rebuilds PIXI's filter state, so keep the old one while its filters are the same.
        const cur = S.sprite.filters;
        if (!cur || cur.length !== filters.length || cur.some((f, k) => f !== filters[k])) S.sprite.filters = filters;
      }
      for (let k = i; k < this.slots.length; k++) this.slots[k].sprite.visible = false;
      stats.blurs = this.slots.filter(S => S.sprite.visible && S.sprite.filters?.includes(S.blur)).length;
    }
    destroy(o) {
      try { this.rt?.destroy(true); } catch { /* gone */ }
      for (const S of this.slots) { S.region?.destroy?.(); S.renorm?.destroy?.(); S.blur?.destroy?.(); }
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
  // Just under Foundry's interface, so targets, names and bars stay whole. v14 nests the interface group below the
  // stage's own children, so use its parent. A sorting parent keeps this order at equal zIndex.
  const iface = canvas.interface, holder = iface?.parent;
  if (holder && typeof holder.addChildAt === "function") {
    node.zIndex = iface.zIndex ?? 0;
    holder.addChildAt(node, Math.max(0, holder.children.indexOf(iface)));
    return;
  }
  // Under the scene transition overlay.
  const kids = canvas.stage.children, ia = kids.findIndex(c => c?.constructor?.name === "TransitionContainer");
  canvas.stage.addChildAt(node, ia >= 0 ? ia : kids.length);
}
function detach() { if (node) { node.parent?.removeChild(node); node.destroy(); node = null; } }

export function installGlassView(d) {
  deps = d;
  Hooks.on("canvasReady", attach);
  Hooks.on("canvasTearDown", detach);
}

export const _test = { get node() { return node; }, attach, detach };
