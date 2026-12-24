// Draws what a mural hides from the viewing token as a shadow cast from its eyes, for this client only.
// While it runs it is a mural's only sight: mural-sight.js puts no flat pieces on the wall, since they would hide a second wedge.

import { MODULE_ID, DOOR_IMAGE, BARS_IMAGE } from "./core/ids.js";
import { pixelReader } from "./core/image-copies/panes.js";
import { relevant, footprint } from "./core/shadow/footprint.js";
import { maskLayout } from "./core/shadow/mask-layout.js";
import { castBottom, castTop, faceLight } from "./core/shadow/mural.js";
import { transmissionAt } from "./core/shadow/ray.js";
import { pointRig } from "./core/shadow/rig.js";
import { MAX_SAMPLES } from "./core/shadow/steps.js";
import { SIGHT } from "./core/sight/runs.js";
import { MuralPainter, multiplyBlend } from "./mural-render.js";
import { viewer, viewers, eyeLevelOf } from "./mural-sight.js";
import { floorUnder, wallBounds, tokenHeight, leanPoint, leanFade } from "./host/heights.js";
import { pixelsFor } from "./card-preview.js";

// Fixed whatever the Quality setting, so Quality leaves what a token sees unchanged.
export const EYE_IMAGE = 1024;
// minTexel is in world px. The fog's mask over the whole vision uses this; screenMask() lays out the on-screen one.
export const EYE_MASK = Object.freeze({ minTexel: 1, maxSide: 3072 });
// minTexel is in world px. screenMask() holds a texel at about one screen px.
export const EYE_SCREEN = Object.freeze({ minTexel: 0.25, maxSide: 4096, step: 2 ** 0.25 });
// The mask covers the view plus this share a side, snapped out to VIEW_SNAP world px so that small pans keep it.
const VIEW_MARGIN = 0.15, VIEW_SNAP = 256;

function screenMask() {
  const zoom = canvas?.stage?.scale?.x, gl = canvas?.app?.renderer?.gl;
  let maxSide = EYE_SCREEN.maxSide;
  try { const m = gl?.getParameter?.(gl.MAX_TEXTURE_SIZE); if (m > 0) maxSide = Math.min(maxSide, m); } catch { /* the default */ }
  if (!(zoom > 0)) return { ...EYE_MASK, maxSide: Math.min(EYE_MASK.maxSide, maxSide) };
  const q = Math.floor(4 * Math.log2(1 / zoom) + 1e-6) / 4;
  return { minTexel: Math.max(EYE_SCREEN.minTexel, 2 ** q), maxSide, step: EYE_SCREEN.step };
}

let deps = null;
const state = { rt: null, sprite: null, painter: null, key: null, layout: null, on: false, ticker: null, active: false, failed: false, prerender: null,
  ort: null, overlay: null,     // what each pane lets by, multiplied into the view
  prt: null, paint: null };       // the mural's own colour, added after the overlay
export const stats = { draws: 0, kept: 0, attached: 0, noMask: 0, tokensHidden: 0, doorsHidden: 0, fogCommits: 0, fogApplied: 0, fogDraws: 0, fogHeld: 0, doorSightChanged: 0, doorsAnnounced: 0, prerender: 0, edgeRedraws: 0, reattached: 0, error: null };
const timing = { on: false, force: false, every: 0, sync: false, last: 0, update: [], plan: [], paint: [], tv: null };

const isDoor = doc => Number(doc?.door) > 0;
const gridDist = () => Number(canvas?.scene?.grid?.distance ?? canvas?.dimensions?.distance) || 5;

/** At most four: PICK_FRAG and TAKE_FRAG hold four slots and store the eye in quarters. */
export const MAX_EYES = 4;
export function eyeRigs() {
  if (canvas?.visibility?.tokenVision === false) return [];
  return viewers().slice(0, MAX_EYES).map(t => eyeRig(t)).filter(Boolean);
}

/** A token's eye as a lamp, in world px; null with no viewer or with Token Vision off. */
export function eyeRig(t = viewer()) {
  if (!t || canvas?.visibility?.tokenVision === false) return null;
  const k = deps.pxPerUnit(), d = t.document ?? {};
  // The vision source follows the token as it animates.
  const vd = t.vision?.data;
  const c = Number.isFinite(vd?.x) && Number.isFinite(vd?.y) ? { x: vd.x, y: vd.y } : t.center ?? { x: (Number(d.x) || 0) + (Number(d.width) || 1) * (canvas.dimensions?.size ?? 100) / 2, y: (Number(d.y) || 0) + (Number(d.height) || 1) * (canvas.dimensions?.size ?? 100) / 2 };
  // The level's floor: with the floor at a raised token's own elevation, a low window would sink under it.
  const floor = Math.min(floorUnder(t.vision), Number(d.elevation) || 0) * k, z = Math.max(eyeLevelOf(t) * k, floor + 1);
  const dims = canvas.dimensions ?? {}, reach = Math.hypot(dims.width ?? 4000, dims.height ?? 4000);
  return { rig: pointRig({ x: c.x, y: c.y, z, floor, radius: reach }), eye: { x: c.x, y: c.y, z }, token: t };
}

/** Scene units. The token test and the old build look from a disc of this radius; the rebuild draws from a point. */
export const EYE_RADIUS = 1;
const eyeSizePx = () => 2 * EYE_RADIUS * (deps?.pxPerUnit?.() ?? 1);

/** The eye's diameter for one mural, in world px. It fades with Wall Profile's lean, to a point out of the lean's range. */
export const eyeSizeAt = (visionSource, doc) => (visionSource ? eyeSizePx() * leanFade(visionSource, doc.c) : 0);

/** Where the viewer looks over walls from; its own place for a token with no sight. */
function leanOf(er) {
  return (er.token.vision && leanPoint(er.token.vision)) || { x: er.eye.x, y: er.eye.y };
}

function forSight(m) {
  const look = m.look ?? {};
  const out = { ...m, soft: 0, softA: false, softB: false, softZ: false };
  // Frost blurs the view beyond the glass and leaves the image on it sharp. Swirl and Ripple bend sight as they bend light.
  out.look = { ...look, frost: 0 };
  out.frostSeen = Number(look.frost ?? 0);   // for fogLook
  return out;
}

function sightMurals() {
  const out = [];
  for (const e of deps.currentMurals()) {
    const f = deps.muralFlags(e.doc);
    if (f?.sight !== "image" || (isDoor(e.doc) ? !barsDoor(e.doc, f) : e.group)) continue;
    if (deps.solidSight?.(e.doc)) continue;   // it keeps the plain wall's sight
    const src = deps.imageSrc(e.doc, f);
    if (src) out.push({ e, f, src });
  }
  return out;
}

/** A door casts an eye shadow only from the pieces Slow Doors' doorPieces gives. */
function barsDoor(doc, f) {
  const sd = game.modules?.get?.("slow-doors");
  if (!sd || sd.active === false || typeof sd.api?.doorPieces !== "function") return false;
  return !!barsPicture(doc, f);
}

function barsPicture(doc, f) {
  const img = String(f?.image ?? "").trim();
  if (img === DOOR_IMAGE || img === BARS_IMAGE) return img;
  return img ? "image" : null;
}

/**
 * Slow Doors drops all of a door's pieces from the viewer's sweep while coversDoorSight is true, so every piece needs a
 * slice of the picture (`u`). An empty slice is a leaf slid into the wall; a missing one is a door type murals can't map.
 */
function piecesMapped(doc) {
  try {
    const got = game.modules?.get?.("slow-doors")?.api?.doorPieces?.(doc);
    if (!got || typeof got !== "object") return true;   // a core door: murals draw their own leaves
    return (got.pieces ?? []).every(p => !Array.isArray(p?.segment) || (Array.isArray(p.u) && p.u.length >= 2 && p.u.every(Number.isFinite)));
  } catch { return false; }
}

/** For diagnose: why the eye shadow does or doesn't cover each mural door. */
export function doorReport() {
  if (!deps) return [];
  const sd = game.modules?.get?.("slow-doors"), sdOn = !!sd && sd.active !== false && typeof sd.api?.doorPieces === "function";
  const walls = canvas?.walls?.placeables?.map(w => w.document) ?? [...(canvas?.scene?.walls ?? [])];
  const token = active() ? eyeRig()?.token ?? null : null;
  const out = [];
  for (const doc of walls) {
    const f = isDoor(doc) ? deps.muralFlags(doc) : null;
    if (!f) continue;
    const covered = !!token && coversDoorSight(doc.id, token);
    const why = covered ? "covered" : f.sight !== "image" ? "Sight isn't From the image" : !sdOn ? "no Slow Doors doorPieces" : !barsPicture(doc, f) ? "no Image on the door's mural"
      : state.failed ? `eye shadow failed: ${stats.error}` : !active() ? "eye shadow not running (setting, viewer or vision mask)"
      : !deps.imageSrc(doc, f) ? "no picture (@door or @bars has none for this door)" : !piecesMapped(doc) ? "a piece Slow Doors gives no picture slice (u) for" : "not cast now (its image loading, or no leaf in the doorway)";
    out.push({ wall: doc.id, image: f.image ?? null, picture: barsPicture(doc, f), covered, viewer: token?.document?.id ?? token?.id ?? null, why });
  }
  return out;
}

/** For the glass view, which frosts only what is seen, so that Frost leaves the shadow's edge sharp. `rect` is world px. */
export function seenMask() {
  if (!deps || state.failed || !state.rt || state.rt.destroyed || !state.layout || !active()) return null;
  return { texture: state.rt, rect: state.layout.rect, cut: SIGHT.limited };
}

/** For the glass view, which blurs the view without the overlay and lays the overlay back sharp. `rect` is world px. */
export function overlayMask() {
  if (!deps || state.failed || !state.ort || state.ort.destroyed || !state.layout || !active() || debugFlags.overlay === false) return null;
  return { texture: state.ort, rect: state.layout.rect, paint: state.paintOn && state.prt && !state.prt.destroyed ? state.prt : null };
}

const visionMask = () => { const v = canvas?.masks?.vision; return v && typeof v.addChild === "function" ? v : null; };

export function active() {
  return !!deps && deps.enabled?.() !== false && !!visionMask() && eyeRigs().length > 0;
}

/** mural-sight.js puts no flat pieces on a wall this covers. */
export function covers(doc) {
  return !isDoor(doc) && active();
}

/** The glass view leaves its Tint out where the overlay already tints, or the view would tint twice. */
export function tintsView(doc) {
  if (!deps || state.failed || !doc || !active()) return false;
  if (isDoor(doc)) return coveredIds().has(doc.id);
  return deps.muralFlags(doc)?.sight === "image";
}

/** The view in world px, with its margin; null when the canvas can't tell. */
function viewBound() {
  const stage = canvas?.stage, screen = canvas?.app?.renderer?.screen, zoom = stage?.scale?.x;
  if (!(zoom > 0) || !screen?.width || !stage?.pivot) return null;
  const w = screen.width / zoom * (1 + 2 * VIEW_MARGIN), h = screen.height / zoom * (1 + 2 * VIEW_MARGIN);
  const x0 = Math.floor((stage.pivot.x - w / 2) / VIEW_SNAP) * VIEW_SNAP, y0 = Math.floor((stage.pivot.y - h / 2) / VIEW_SNAP) * VIEW_SNAP;
  const x1 = Math.ceil((stage.pivot.x + w / 2) / VIEW_SNAP) * VIEW_SNAP, y1 = Math.ceil((stage.pivot.y + h / 2) / VIEW_SNAP) * VIEW_SNAP;
  return [x0, y0, x1 - x0, y1 - y0];
}

/** `bound` (world px) replaces the view, for the fog's commit. `pending` counts murals whose image is still loading. */
export function plan({ bound: over = null } = {}) {
  if (!deps || deps.enabled?.() === false) return null;
  const ers = eyeRigs();
  if (!ers.length) return null;
  const murals = sightMurals(), eyes = [], all = [], sigs = [];
  let pending = 0;
  for (const er of ers) {
    const { rig } = er, items = [];
    for (const { e, src } of murals) {
      const img = deps.imageFor(src, EYE_IMAGE);
      if (!img?.texture) { if (!img?.error && er === ers[0]) pending++; continue; }
      // Every mural falls on the floor of the token's own level: on its wall's lowest floor, a wall from the ground up
      // would hide floor below a viewer upstairs.
      const V = leanOf(er);
      const r = V.x === rig.x && V.y === rig.y ? rig : pointRig({ x: V.x, y: V.y, z: rig.z, floor: rig.floor, radius: rig.radius });
      const m = forSight(e.face ? faceLight(e.mural, r) : e.mural);
      if (!m || !relevant(m, r)) continue;
      const eyeSize = eyeSizeAt(er.token.vision, e.doc);
      items.push({ mural: m, texture: img.texture, footprint: footprint(m, r), wall: e.wall ?? e.doc?.id, door: isDoor(e.doc), rig: r, eyeSize });
      sigs.push(`${e.sig}|${src}|v${r.x.toFixed(2)},${r.y.toFixed(2)}|e${eyeSize.toFixed(2)}`);
    }
    eyes.push({ er, items });
    all.push(...items);
    sigs.push(`eye ${[rig.x, rig.y, rig.z, rig.floor].map(v => v.toFixed(2)).join(",")}${ers.length > 1 ? `|los ${losSig(er)}` : ""}`);
  }
  if (!all.length) return pending ? { pending } : null;
  const s = canvas.dimensions?.sceneRect ?? { x: 0, y: 0, width: 4000, height: 4000 };
  let bound = [s.x, s.y, s.width, s.height];
  const v = over ?? viewBound();
  if (v) {
    const x0 = Math.max(bound[0], v[0]), y0 = Math.max(bound[1], v[1]);
    const x1 = Math.min(bound[0] + bound[2], v[0] + v[2]), y1 = Math.min(bound[1] + bound[3], v[1] + v[3]);
    if (!(x1 > x0 && y1 > y0)) return null;
    bound = [x0, y0, x1 - x0, y1 - y0];
  }
  // The outline's blur reaches past the footprints, and the mask's edge would cut it off.
  const fps = all.map(i => i.footprint);
  const padPx = over ? 0 : 3.5 * outlineBlurPx() / Math.max(1e-3, canvas.stage?.scale?.x ?? 1);
  if (padPx > 0 && !fps.includes(null)) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const f of fps) for (let i = 0; i < f.length; i += 2) { x0 = Math.min(x0, f[i]); x1 = Math.max(x1, f[i]); y0 = Math.min(y0, f[i + 1]); y1 = Math.max(y1, f[i + 1]); }
    if (x1 > x0 || y1 > y0) fps.push([x0 - padPx, y0 - padPx, x1 + padPx, y0 - padPx, x1 + padPx, y1 + padPx, x0 - padPx, y1 + padPx]);
  }
  const layout = maskLayout(fps, bound, over ? EYE_MASK : screenMask());
  if (!layout) return null;
  const key = `${layout.rect.join(",")}|t${layout.texel}|${sigs.join(";")}|b${Math.round(outlineBlur(layout) * 2) / 2}|n${newBuild() ? 1 : 0}`;
  // `rig` is the first eye's; `items` holds every eye's.
  return { rig: ers[0].rig, items: all, eyes, layout, key, pending };
}

function losSig(er) {
  const pts = er.token?.vision?.los?.points;
  if (!pts?.length) return "none";
  let a = 0;
  for (let i = 0; i < pts.length; i++) a = (a * 31 + Math.round(pts[i])) % 1000000007;
  return `${pts.length}:${a}`;
}

// Several eyes: each paints its own mask and its line of sight, then PICK_FRAG takes, at each texel, the eye that sees most
// among those whose line of sight reaches it, and TAKE_FRAG takes that eye's overlay and paint. Where none reaches, the
// result is 1 and Foundry's own vision hides the texel.
const COMBINE_VERT = `
attribute vec2 aVertexPosition; attribute vec2 aUvs;
uniform mat3 projectionMatrix; uniform mat3 translationMatrix;
varying vec2 vUv;
void main() { vUv = aUvs; gl_Position = vec4((projectionMatrix * translationMatrix * vec3(aVertexPosition, 1.0)).xy, 0.0, 1.0); }`;
// uOut 0 writes the best mask; uOut 1 writes which eye, (k + 1) / 4, or 0 for none.
const PICK_FRAG = `
precision mediump float;
varying vec2 vUv;
uniform float uN, uOut;
${[0, 1, 2, 3].map(k => `uniform sampler2D uM${k}; uniform sampler2D uL${k};`).join("\n")}
void main() {
  float best = -1.0, who = 0.0;
  vec4 val = vec4(1.0);
${[0, 1, 2, 3].map(k => `  if (uN > ${k}.5 && texture2D(uL${k}, vUv).r > 0.5) { vec4 m = texture2D(uM${k}, vUv); float sc = m.r + 0.5 * m.g; if (sc > best) { best = sc; val = m; who = ${k + 1}.0; } }`).join("\n")}
  if (uOut > 0.5) gl_FragColor = vec4(vec3(who / 4.0), 1.0);
  else gl_FragColor = best < 0.0 ? vec4(1.0) : vec4(vec3(val.r), 1.0);
}`;
// Green carries the overlay's brightest channel, so PICK_FRAG breaks a tie between two eyes for the one that sees clearest.
const CLARITY_FRAG = `
precision mediump float;
varying vec2 vUv;
uniform sampler2D uM; uniform sampler2D uO;
void main() { float v = texture2D(uM, vUv).r; vec3 o = texture2D(uO, vUv).rgb; gl_FragColor = vec4(v, max(o.r, max(o.g, o.b)), v, 1.0); }`;
const TAKE_FRAG = `
precision mediump float;
varying vec2 vUv;
uniform sampler2D uPick;
${[0, 1, 2, 3].map(k => `uniform sampler2D uV${k};`).join("\n")}
void main() {
  float who = floor(texture2D(uPick, vUv).r * 4.0 + 0.5);
  vec4 val = vec4(1.0);
${[0, 1, 2, 3].map(k => `  if (who == ${k + 1}.0) val = texture2D(uV${k}, vUv);`).join("\n")}
  gl_FragColor = vec4(val.rgb, 1.0);
}`;

const eyePool = [];   // render textures by name, one set per eye
const combine = { pick: null, take: null, los: null, pickRt: null, clarity: null };

function poolRt(i, k, layout) {
  const e = (eyePool[i] ??= {});
  let rt = e[k];
  if (!rt || rt.destroyed) rt = e[k] = PIXI.RenderTexture.create({ width: layout.tw, height: layout.th, resolution: 1 });
  else if (rt.width !== layout.tw || rt.height !== layout.th) rt.resize(layout.tw, layout.th);
  return rt;
}

/** White where the vision's los polygon reaches; all white with no polygon. */
function losInto(rt, er, layout, renderer) {
  const g = (combine.los ??= new PIXI.Graphics());
  const [x, y, w, h] = layout.rect, sx = layout.tw / w, sy = layout.th / h;
  const base = rt.baseTexture;
  if (base.clear?.setValue) base.clear.setValue([0, 0, 0, 1]); else base.clearColor = [0, 0, 0, 1];
  g.clear();
  const pts = er.token?.vision?.los?.points;
  g.beginFill(0xffffff, 1);
  if (pts?.length >= 6) g.drawPolygon(pts.map((v, k) => (k % 2 ? (v - y) * sy : (v - x) * sx)));
  else g.drawRect(0, 0, layout.tw, layout.th);
  g.endFill();
  renderer.render(g, { renderTexture: rt, clear: true });
}

function quad(frag, uniforms) {
  const geom = new PIXI.Geometry().addAttribute("aVertexPosition", [0, 0, 1, 0, 1, 1, 0, 1], 2).addAttribute("aUvs", [0, 0, 1, 0, 1, 1, 0, 1], 2).addIndex([0, 1, 2, 0, 2, 3]);
  const st = PIXI.State.for2d();
  st.blend = false;
  return new PIXI.Mesh(geom, PIXI.Shader.from(COMBINE_VERT, frag, uniforms), st);
}

function drawQuad(mesh, target, layout, renderer) {
  mesh.scale.set(layout.tw, layout.th);
  renderer.render(mesh, { renderTexture: target, clear: true });
}

function pickInto(target, masks, los, layout, renderer) {
  if (!combine.pick || combine.pick.destroyed) combine.pick = quad(PICK_FRAG, { uN: 0, uOut: 0 });
  const u = combine.pick.shader.uniforms;
  u.uN = masks.length;
  for (let k = 0; k < 4; k++) { u[`uM${k}`] = masks[k] ?? masks[0]; u[`uL${k}`] = los[k] ?? los[0]; }
  u.uOut = 0;
  drawQuad(combine.pick, target, layout, renderer);
  if (!combine.pickRt || combine.pickRt.destroyed) combine.pickRt = PIXI.RenderTexture.create({ width: layout.tw, height: layout.th, resolution: 1, scaleMode: PIXI.SCALE_MODES.NEAREST });
  else if (combine.pickRt.width !== layout.tw || combine.pickRt.height !== layout.th) combine.pickRt.resize(layout.tw, layout.th);
  u.uOut = 1;
  drawQuad(combine.pick, combine.pickRt, layout, renderer);
}

function takeInto(target, values, layout, renderer) {
  if (!combine.take || combine.take.destroyed) combine.take = quad(TAKE_FRAG, {});
  const u = combine.take.shader.uniforms;
  u.uPick = combine.pickRt;
  for (let k = 0; k < 4; k++) u[`uV${k}`] = values[k] ?? values[0];
  drawQuad(combine.take, target, layout, renderer);
}

// The mural's outline is soft, to meet a plain wall's edge, and the holes inside it stay sharp. uA is the mask as the image
// has it, uS the mask as if the mural were solid, uB the blurred hidden share of uS. Hidden = uB less what the image opens (uS − uA).
const SOFT_FRAG = `
precision mediump float;
varying vec2 vUv;
uniform sampler2D uA; uniform sampler2D uS; uniform sampler2D uB;
void main() {
  vec4 a = texture2D(uA, vUv), s = texture2D(uS, vUv);
  float hA = a.a * (1.0 - a.r), hS = s.a * (1.0 - s.r), hB = texture2D(uB, vUv).r;
  float v = 1.0 - clamp(hB - (hS - hA), 0.0, 1.0);
  gl_FragColor = vec4(v, v, v, 1.0);
}`;
const solidItems = items => items.map(it => ({ ...it, mural: { ...it.mural, look: { ...(it.mural?.look ?? {}), alphaLift: 1, alphaGain: 1, alphaInvert: false, alphaGamma: 1, sightDensity: 1, fillOpacity: 1 } } }));
const soft = { gauss: null, mesh: null, decode: null, solid: null, paint: null };

// The light's mask as Penumbra's shade patch reads it: colour ÷ alpha.
const LIGHT_DECODE_FRAG = `
precision mediump float;
varying vec2 vUv;
uniform sampler2D uL;
void main() {
  vec4 m = texture2D(uL, vUv);
  vec3 t = m.a > 1e-4 ? clamp(m.rgb / m.a, 0.0, 1.0) : vec3(0.0);
  gl_FragColor = vec4(t, 1.0);
}`;
// In the paint pass, what the mural stops (1 − t) is its paint.
const PAINT_DECODE_FRAG = `
precision mediump float;
varying vec2 vUv;
uniform sampler2D uL;
void main() {
  vec4 m = texture2D(uL, vUv);
  vec3 t = m.a > 1e-4 ? clamp(m.rgb / m.a, 0.0, 1.0) : vec3(1.0);
  gl_FragColor = vec4(vec3(1.0) - t, 1.0);
}`;
/** Sight hides a texel that passes less than this share. */
export const SOLID_CUT = 0.05;
/** The share a token must pass to be seen: the cut of the build in use. */
const seenCut = () => newBuild() ? SOLID_CUT : SIGHT.limited;
const SOLID_FRAG = `
precision mediump float;
varying vec2 vUv;
uniform sampler2D uL;
void main() {
  vec4 m = texture2D(uL, vUv);
  vec3 t = m.a > 1e-4 ? clamp(m.rgb / m.a, 0.0, 1.0) : vec3(0.0);
  float v = smoothstep(${(SOLID_CUT - 0.02).toFixed(3)}, ${(SOLID_CUT + 0.02).toFixed(3)}, max(t.r, max(t.g, t.b)));
  gl_FragColor = vec4(v, v, v, 1.0);
}`;
/** The client setting "Sight shadow": the rebuild unless set to "current", the old build. */
export function newBuild() {
  try { return deps?.build?.() !== "current"; } catch { return true; }
}

const GAUSS_TAPS = 12;
const GAUSS_FRAG = `
precision mediump float;
varying vec2 vUv;
uniform sampler2D uT; uniform vec2 uStep; uniform float uSigma; uniform float uFirst;
float hid(vec2 p) { vec4 c = texture2D(uT, p); return uFirst > 0.5 ? c.a * (1.0 - c.r) : c.r; }
void main() {
  float s = hid(vUv), w = 1.0;
  for (int i = 1; i <= ${GAUSS_TAPS}; i++) {
    float x = float(i), k = exp(-0.5 * x * x / (uSigma * uSigma));
    s += k * (hid(vUv + uStep * x) + hid(vUv - uStep * x));
    w += 2.0 * k;
  }
  float h = s / w;
  gl_FragColor = vec4(h, h, h, 1.0);
}`;

/** `sigma` is in texels. */
function softOutline(target, a, b, layout, renderer, sigma) {
  const gx = poolRt(0, "gx", layout), bh = poolRt(0, "bh", layout);
  if (!soft.gauss || soft.gauss.destroyed) soft.gauss = quad(GAUSS_FRAG, { uT: b, uStep: new Float32Array([0, 0]), uSigma: 1, uFirst: 1 });
  // The taps reach 3 sigma: one a texel while they fit, wider apart past that, with sigma in tap units.
  const stepPx = Math.max(1, 3 * sigma / GAUSS_TAPS), sg = sigma / stepPx;
  const u = soft.gauss.shader.uniforms;
  u.uSigma = sg;
  u.uT = b; u.uFirst = 1; u.uStep = new Float32Array([stepPx / layout.tw, 0]);
  drawQuad(soft.gauss, gx, layout, renderer);
  u.uT = gx; u.uFirst = 0; u.uStep = new Float32Array([0, stepPx / layout.th]);
  drawQuad(soft.gauss, bh, layout, renderer);
  if (!soft.mesh || soft.mesh.destroyed) soft.mesh = quad(SOFT_FRAG, {});
  soft.mesh.shader.uniforms.uA = a;
  soft.mesh.shader.uniforms.uS = b;
  soft.mesh.shader.uniforms.uB = bh;
  drawQuad(soft.mesh, target, layout, renderer);
}

/** The outline blur's sigma in screen px; 0 while Foundry's blur is off. */
function outlineBlurPx() {
  const B = canvas?.blur;
  if (!B?.enabled || !(Number(B.strength) > 0)) return 0;
  // As wide as Foundry's AlphaBlurFilter on its vision mask, so the outline meets a plain wall's edge. That filter's blur is
  // in screen px, and its 7-tap kernel over p passes spreads by sigma blur × sqrt(1.076 / p).
  if (newBuild()) {
    const f = (canvas.masks?.vision?.filters ?? []).find(x => Number(x?.blur) > 0);
    const px = f ? Number(f.blur) : Number(B.strength) * (canvas.stage?.scale?.x ?? 1);
    return px * (Number(debugFlags.outline) || EYE_OUTLINE_MATCH) * Math.sqrt(1.076 / Math.max(1, Number(B.passes) || 2));
  }
  const passes = Math.max(1, Number(B.passes) || 2);
  return Number(B.strength) * EYE_BLUR_SHARE * Math.sqrt(1.056 / passes);
}
/** The same sigma in the mask's texels. */
const outlineBlur = layout => outlineBlurPx() / Math.max(1e-3, layout.texel * (canvas.stage?.scale?.x ?? 1));

/** One eye in the rebuild. `n` is the eye's slot in the texture pool. */
function newEyeInto(P, o, rig, items, rt, ort, layout, renderer, fogOnly, n = 0, prt = null) {
  const it = items.map(i => ({ ...i, eyeSize: 0 }));
  // Black and untinted, so what passes is 1 − density: a dense or dark pane is still seen, and only a solid part is cut.
  const pl = poolRt(n, "pl", layout);
  const plain = it.map(i => ({ ...i, mural: { ...i.mural, look: { ...(i.mural?.look ?? {}), colourGain: 0, colourGamma: 1, colourLift: 0, colourInvert: false, saturation: 1, tint: "#ffffff" } } }));
  P.paint(pl, layout, rig, plain, { ...o, grey: false, eyeSize: 0, lightSamples: 1, sharp: true });
  // The view behind shows through by 1 − density, uncoloured; the paint pass adds the mural's own colour by its density.
  if (ort) {
    if (!soft.decode || soft.decode.destroyed) soft.decode = quad(LIGHT_DECODE_FRAG, {});
    soft.decode.shader.uniforms.uL = pl;
    drawQuad(soft.decode, ort, layout, renderer);
  }
  if (prt) {
    const pt = poolRt(n, "pt", layout);
    P.paint(pt, layout, rig, it, { ...o, grey: false, eyeSize: 0, lightSamples: 1, sharp: true, paint: true });
    if (!soft.paint || soft.paint.destroyed) soft.paint = quad(PAINT_DECODE_FRAG, {});
    soft.paint.shader.uniforms.uL = pt;
    drawQuad(soft.paint, prt, layout, renderer);
  }
  if (!soft.solid || soft.solid.destroyed) soft.solid = quad(SOLID_FRAG, {});
  // The fog's mask stays sharp: Foundry softens what it records.
  const sig = debugFlags.soft !== false && !fogOnly ? outlineBlur(layout) : 0;
  if (sig > 0) {
    const A = poolRt(n, "sa", layout), Bs = poolRt(n, "sb", layout), pl2 = poolRt(n, "pl2", layout);
    soft.solid.shader.uniforms.uL = pl;
    drawQuad(soft.solid, A, layout, renderer);
    P.paint(pl2, layout, rig, solidItems(plain), { ...o, grey: false, eyeSize: 0, lightSamples: 1, sharp: true });
    soft.solid.shader.uniforms.uL = pl2;
    drawQuad(soft.solid, Bs, layout, renderer);
    softOutline(rt, A, Bs, layout, renderer, sig);
    stats.blur = sig;
  } else {
    soft.solid.shader.uniforms.uL = pl;
    drawQuad(soft.solid, rt, layout, renderer);
  }
}

function paintEyes(p, layout, ss, out, renderer) {
  const P = state.painter, o = { maxSteps: MAX_SAMPLES, lightSamples: 1, supersample: ss, eyeSize: eyeSizePx() };
  stats.eyes = p.eyes.length;
  out.softDone = false;
  out.paintDone = false;
  if ((out.soft || out.fog) && newBuild()) {
    if (p.eyes.length === 1) newEyeInto(P, o, p.rig, p.eyes[0].items, out.rt, out.ort ?? null, layout, renderer, !!out.fog, 0, out.prt ?? null);
    else {
      const M = [], L = [], O = [], A = [];
      p.eyes.forEach(({ er, items }, i) => {
        const m0 = poolRt(i, "m0", layout), t = poolRt(i, "o", layout), m = poolRt(i, "m", layout), pa = out.prt ? poolRt(i, "pa", layout) : null;
        newEyeInto(P, o, er.rig, items, m0, t, layout, renderer, !!out.fog, i, pa);
        if (pa) A.push(pa);
        if (!combine.clarity || combine.clarity.destroyed) combine.clarity = quad(CLARITY_FRAG, {});
        combine.clarity.shader.uniforms.uM = m0; combine.clarity.shader.uniforms.uO = t;
        drawQuad(combine.clarity, m, layout, renderer);
        M.push(m); O.push(t);
        const l = poolRt(i, "l", layout); losInto(l, er, layout, renderer); L.push(l);
      });
      pickInto(out.rt, M, L, layout, renderer);
      if (out.ort) takeInto(out.ort, O, layout, renderer);
      if (out.prt && A.length) takeInto(out.prt, A, layout, renderer);
    }
    out.paintDone = !!out.prt;
    out.softDone = true;   // the outline is soft already, so the sprite needs no filter
    return;
  }
  if (p.eyes.length === 1) {
    const it = p.eyes[0].items;
    const blur = out.soft && debugFlags.soft !== false ? outlineBlur(layout) : 0;
    if (blur > 0) {
      try {
        const A = poolRt(0, "sa", layout), Bs = poolRt(0, "sb", layout);
        P.paint(A, layout, p.rig, it, { ...o, grey: true });
        P.paint(Bs, layout, p.rig, solidItems(it), { ...o, grey: true });
        softOutline(out.rt, A, Bs, layout, renderer, blur);
        out.softDone = true;
        stats.blur = blur;
      } catch (err) { stats.error = String(err); out.softDone = false; P.paint(out.rt, layout, p.rig, it, { ...o, grey: true }); }
    } else P.paint(out.rt, layout, p.rig, it, { ...o, grey: true });
    if (out.ort) P.paint(out.ort, layout, p.rig, it, { ...o, grey: "overlay" });
    return;
  }
  const M = [], L = [], O = [];
  p.eyes.forEach(({ er, items }, i) => {
    const m = poolRt(i, "m", layout);
    P.paint(m, layout, er.rig, items, { ...o, grey: true });
    M.push(m);
    const l = poolRt(i, "l", layout);
    losInto(l, er, layout, renderer);
    L.push(l);
    if (out.ort) { const t = poolRt(i, "o", layout); P.paint(t, layout, er.rig, items, { ...o, grey: "overlay" }); O.push(t); }
  });
  pickInto(out.rt, M, L, layout, renderer);
  if (out.ort) takeInto(out.ort, O, layout, renderer);
}

/** Runs each frame; it redraws only when the plan's key changes. */
export function update() {
  try {
    // mural-sight.js puts its flat pieces back when the eye shadow stops.
    const tu = timing.on ? performance.now() : 0;
    const act = active();
    if (act !== state.active) { state.active = act; try { deps.onActiveChange?.(act); } catch (err) { console.error(`${MODULE_ID} | eye shadow`, err); } }
    let p = act ? plan() : null;
    if (p && !p.items) p = null;   // images still loading
    if (timing.on) timing.plan.push(performance.now() - tu);
    const mask = visionMask();
    if (!p || !mask) {
      if (!mask && deps?.enabled?.() !== false && eyeRig()) stats.noMask++;
      if (timing.on) timing.update.push(performance.now() - tu);
      setDoors(act ? coveredIds() : null, act ? eyeTokens() : null);
      return off();
    }
    let redraw = p.key !== state.key || !state.rt || state.rt.destroyed;
    // The timing probe redraws every frame, or every `every` ms.
    if (timing.on && timing.force) { const now = performance.now(); if (!timing.every || now - timing.last >= timing.every - 1) { redraw = true; timing.last = now; } }
    if (redraw) {
      const { layout } = p, renderer = canvas.app.renderer;
      const gl = timing.on && timing.sync ? renderer.gl : null;
      if (gl) gl.finish();
      const tp = timing.on ? performance.now() : 0;
      if (!state.rt || state.rt.destroyed) state.rt = PIXI.RenderTexture.create({ width: layout.tw, height: layout.th, resolution: 1 });
      else if (state.rt.width !== layout.tw || state.rt.height !== layout.th) state.rt.resize(layout.tw, layout.th);
      state.painter ??= new MuralPainter(renderer);
      const prev = renderer.renderTexture?.current ?? null;
      // Four samples a texel only where a texel is coarser than a screen px, at the GPU's size limit.
      const ss = layout.texel * (canvas.stage?.scale?.x ?? 1) > 1.01;
      if (!state.ort || state.ort.destroyed) state.ort = PIXI.RenderTexture.create({ width: layout.tw, height: layout.th, resolution: 1 });
      else if (state.ort.width !== layout.tw || state.ort.height !== layout.th) state.ort.resize(layout.tw, layout.th);
      if (!state.prt || state.prt.destroyed) state.prt = PIXI.RenderTexture.create({ width: layout.tw, height: layout.th, resolution: 1 });
      else if (state.prt.width !== layout.tw || state.prt.height !== layout.th) state.prt.resize(layout.tw, layout.th);
      try {
        const out = { rt: state.rt, ort: state.ort, prt: state.prt, soft: true };
        paintEyes(p, layout, ss, out, renderer);
        state.paintOn = out.paintDone;
        state.softDone = out.softDone;
      }
      finally { try { renderer.renderTexture.bind(prev && !prev.destroyed ? prev : null); } catch { renderer.renderTexture.bind(null); } }
      if (gl) gl.finish();
      if (timing.on) timing.paint.push(performance.now() - tp);
      state.key = p.key;
      state.layout = layout;
      stats.draws++;
      if ("renderDirty" in mask) mask.renderDirty = true;
    } else stats.kept++;
    attach(mask);
    state.failed = false;
    setDoors(coveredIds(), eyeTokens());
    if (timing.on) timing.update.push(performance.now() - tu);
  } catch (err) {
    stats.error = String(err);
    state.failed = true;
    console.error(`${MODULE_ID} | eye shadow`, err);
    setDoors(null, null);
    off();
  }
}

const doors = { ids: new Set(), viewer: null, announced: new Set() };

/** Fires doorSightChanged for each door whose cover changed; Slow Doors refreshes perception on it. */
function setDoors(ids, viewer) {
  const next = new Set(ids ?? []), was = doors.ids;
  const changed = new Set();
  const idsOf = v => (Array.isArray(v) ? v : v ? [v] : []).map(t => t?.document?.id ?? t?.id ?? "").join(",");
  const sameViewer = idsOf(doors.viewer) === idsOf(viewer);
  for (const id of next) if (!was.has(id) || !sameViewer) changed.add(id);
  for (const id of was) if (!next.has(id) || !sameViewer) changed.add(id);
  doors.ids = next;
  doors.viewer = next.size ? viewer : null;
  const fresh = [];
  for (const id of changed) {
    const doc = canvas?.scene?.walls?.get?.(id) ?? canvas?.walls?.placeables?.find?.(w => w.document?.id === id)?.document ?? { id };
    stats.doorSightChanged++;
    try { Hooks.callAll("penumbraWallMurals.doorSightChanged", doc); } catch (err) { console.error(`${MODULE_ID} | doorSightChanged hook`, err); }
    if (next.has(id) && !doors.announced.has(id)) { doors.announced.add(id); fresh.push(doc); }
  }
  // A door's first cover after the canvas is drawn also needs what a changed value sends: until Slow Doors reads the door
  // again, it blocks the whole view after a reload.
  if (fresh.length) {
    stats.doorsAnnounced += fresh.length;
    try { deps.doorsCovered?.(fresh); } catch (err) { console.error(`${MODULE_ID} | doorsCovered`, err); }
    try { canvas?.perception?.update?.({ initializeVision: true, refreshVision: true }); } catch { /* no canvas */ }
  }
}

function tokenDocOf(v) {
  if (!v) return null;
  if (v.documentName === "Token") return v;
  if (v.document?.documentName === "Token") return v.document;
  if (v.object) return tokenDocOf(v.object);
  return null;
}

/** For Slow Doors: true only for a token the eye shadow draws from. Callers must ask each time and never keep the answer. */
export function coversDoorSight(wall, viewer) {
  const id = typeof wall === "string" ? wall : wall?.document?.id ?? wall?.id;
  if (!id || !viewer || !deps || state.failed || !active()) return false;
  if (!eyeTokens().some(t => sameToken(viewer, t))) return false;
  return coveredNow(id);
}

/** Read from the murals as they stand: the last update's list is stale while a door opens, and the answer flickers. */
function coveredNow(id) {
  for (const { e, src } of sightMurals()) {
    // The wall round the doorway counts too: an open door has no leaf, but its lintel still casts, and Slow Doors must not
    // stack its own lintel edge on ours.
    if (!isDoor(e.doc) || (e.wall ?? e.doc?.id) !== id) continue;
    if (deps.imageFor(src, EYE_IMAGE)?.texture) return piecesMapped(e.doc);
  }
  return false;
}

function eyeTokens() {
  return eyeRigs().map(er => er.token).filter(Boolean);
}

function coveredIds() {
  const out = new Set();
  for (const { e, src } of sightMurals()) if (isDoor(e.doc) && deps.imageFor(src, EYE_IMAGE)?.texture && piecesMapped(e.doc)) out.add(e.wall ?? e.doc?.id);
  return out;
}

function sameToken(viewer, t) {
  const d = t.document ?? null;
  if (viewer === t || viewer.object === t || (d && (viewer === d || viewer.document === d || viewer.object?.document === d))) return true;
  const a = tokenDocOf(viewer);
  return !!a && d?.id != null && a.id === d.id;
}

/** Foundry can rebuild the mask's children at any render, so the hook puts our sprite back as the last child. */
function hookMask() {
  const mask = visionMask();
  if (!mask || mask._pwmHooked || typeof mask.render !== "function") return;
  const render = mask.render;
  mask._pwmHooked = render;
  mask.render = function (renderer, ...rest) {
    let after = null;
    try {
      probe.maskRenders++;
      const sp = state.sprite;
      if (state.on && sp && !sp.destroyed) {
        if (sp.parent !== this || this.children[this.children.length - 1] !== sp) { this.addChild(sp); stats.reattached++; }
        sp.visible = debugFlags.mask !== false;
        probe.maskWithSprite++;
        // Foundry's AlphaBlurFilter covers the whole vision mask and would blur our sharp edges. The sprite sits out the filtered
        // pass (renderable off keeps its transform current), then draws into the mask's texture unfiltered.
        if (newBuild() && sp.visible && this.renderable && (this.autoRender || this.renderDirty) && this.renderTexture) { sp.renderable = false; after = sp; }
      }
    } catch (err) { stats.error = String(err); }
    let out;
    try { out = render.call(this, renderer, ...rest); }
    finally { if (after) after.renderable = true; }
    if (after) {
      try {
        const rts = renderer.renderTexture, prev = rts.current, sf = rts.sourceFrame.clone(), df = rts.destinationFrame.clone();
        renderer.batch.flush();
        rts.bind(this.renderTexture);
        after.render(renderer);
        renderer.batch.flush();
        rts.bind(prev, sf, df);
        stats.drawnAfter = (stats.drawnAfter ?? 0) + 1;
      } catch (err) { stats.error = String(err); }
    }
    return out;
  };
}

const probe = { on: false, id: null, rows: [], last: "", t0: 0, maskRenders: 0, maskWithSprite: 0, draws: 0 };

function probeRow() {
  const id = probe.id, doc = canvas?.scene?.walls?.get?.(id);
  let got = null;
  try { got = game.modules?.get?.("slow-doors")?.api?.doorPieces?.(doc) ?? null; } catch { got = null; }
  const p = plan(), leaves = (p?.items ?? []).filter(i => i.door && i.wall === id).map(i => i.mural);
  const r = v => Math.round(v);
  const row = {
    sd: got ? { state: got.state, open: Math.round((Number(got.open) || 0) * 100) / 100, live: !!got.live, doorway: got.doorway ?? null, pieces: (got.pieces ?? []).map(q => [...(q.segment ?? []).map(r), ...(q.u ?? []), q.bottom ?? null, q.top ?? null]) } : null,
    // a, b, u0, u1, bottom and top (scene units), and "solid" for the wall round the doorway.
    drawn: leaves.map(m => [r(m.ax), r(m.ay), r(m.bx), r(m.by), Math.round(m.u0 * 100) / 100, Math.round(m.u1 * 100) / 100, Math.round(m.bottom / deps.pxPerUnit() * 10) / 10, Math.round(m.top / deps.pxPerUnit() * 10) / 10, ...(m.solid ? ["solid"] : [])]),
    eye: (() => { const e = eyeRig(); return e ? [r(e.eye.x), r(e.eye.y), Math.round(e.eye.z / deps.pxPerUnit() * 10) / 10, Math.round(e.rig.floor / deps.pxPerUnit() * 10) / 10] : null; })(),
    current: !!p?.key && p.key === state.key,
    covers: coversDoorSight(id, eyeRig()?.token ?? null),
    eyes: eyeRigs().length,
    sprite: !!state.sprite && state.sprite.parent === visionMask() && state.sprite.visible,
    maskRenders: probe.maskRenders, maskWithSprite: probe.maskWithSprite, draws: stats.draws - probe.draws
  };
  probe.maskRenders = probe.maskWithSprite = 0; probe.draws = stats.draws;
  const k = JSON.stringify({ ...row, maskRenders: row.maskRenders > 0, maskWithSprite: row.maskWithSprite === row.maskRenders, draws: row.draws > 0 });
  if (k === probe.last) return;
  probe.last = k;
  probe.rows.push({ ms: Math.round(performance.now() - probe.t0), ...row });
}

/** Logs a door while it moves, one row per change: Slow Doors' pieces, the leaves drawn, the cover and the mask's renders. */
export async function probeDoor(wallId, { seconds = 6 } = {}) {
  Object.assign(probe, { on: true, id: wallId, rows: [], last: "", t0: performance.now(), maskRenders: 0, maskWithSprite: 0, draws: stats.draws });
  hookMask();
  await new Promise(res => setTimeout(res, seconds * 1000));
  probe.on = false;
  const out = { wall: wallId, rows: probe.rows, stats: { prerender: stats.prerender, edgeRedraws: stats.edgeRedraws, reattached: stats.reattached, error: stats.error } };
  console.log(`${MODULE_ID} | door probe ${JSON.stringify(out)}`);
  return out;
}

function attach(mask) {
  const renderer = canvas.app.renderer;
  if (!state.sprite || state.sprite.destroyed) {
    state.sprite = new PIXI.Sprite(state.rt);
    state.sprite.name = `${MODULE_ID}.eyeShadow`;
  }
  hookMask();
  const sp = state.sprite, [x, y, w, h] = state.layout.rect;
  if (sp.texture !== state.rt) sp.texture = state.rt;
  sp.position.set(x, y);
  sp.width = w; sp.height = h;
  const f = state.softDone || debugFlags.soft === false ? null : eyeFilters(renderer);
  sp.filters = f;
  sp.blendMode = f ? PIXI.BLEND_MODES.NORMAL : multiplyBlend(renderer);
  sp.visible = debugFlags.mask !== false;
  if (sp.parent !== mask || mask.children[mask.children.length - 1] !== sp) { mask.addChild(sp); stats.attached++; if ("renderDirty" in mask) mask.renderDirty = true; }
  attachOverlay(renderer);
  state.on = true;
}

// The overlay multiplies the finished picture. Foundry's lighting and fog also read its vision mask, so a grey there would
// darken more than its share; the mask gets only seen or hidden.
function overlayPlace() {
  // Last in the environment group: under Foundry's fog and interface, so walls, doors and drawings stay untinted and Foundry's
  // sight hides whatever the overlay holds behind plain walls.
  const env = canvas?.environment;
  if (Array.isArray(env?.children) && typeof env.addChildAt === "function") return { parent: env, at: env.children.length, z: env.sortableChildren ? 1e9 : null, last: true };
  const iface = canvas?.interface, parent = iface?.parent ?? canvas?.stage;
  if (!Array.isArray(parent?.children) || typeof parent.addChildAt !== "function") return null;
  const at = iface?.parent === parent ? parent.getChildIndex(iface) : (() => {
    const ia = parent.children.findIndex(c => c?.constructor?.name === "TransitionContainer");
    return ia >= 0 ? ia : parent.children.length;
  })();
  return { parent, at, z: Number.isFinite(iface?.zIndex) ? iface.zIndex - 1e-3 : null, last: false };
}

// api.eyeDebug({ pink: true }) lays what our mask hides in pink over everything; dark without pink is Foundry's.
const PINK_FRAG = `
varying vec2 vTextureCoord;
uniform sampler2D uSampler;
void main() { vec4 c = texture2D(uSampler, vTextureCoord); float h = c.a * (1.0 - c.r); gl_FragColor = vec4(1.0, 0.16, 0.78, 1.0) * h * 0.75; }`;
function attachPink() {
  const on = debugFlags.pink === true && state.on && state.rt && !state.rt.destroyed && state.layout;
  if (!on) { if (state.pink && !state.pink.destroyed) state.pink.visible = false; return; }
  if (!state.pink || state.pink.destroyed) {
    state.pink = new PIXI.Sprite(state.rt);
    state.pink.name = `${MODULE_ID}.eyePink`;
    state.pink.eventMode = "none";
    state.pink.filters = [new PIXI.Filter(undefined, PINK_FRAG)];
  }
  const sp = state.pink, [x, y, w, h] = state.layout.rect;
  if (sp.texture !== state.rt) sp.texture = state.rt;
  sp.position.set(x, y); sp.width = w; sp.height = h; sp.visible = true;
  const parent = canvas.interface ?? canvas.stage;
  if (sp.parent !== parent) parent.addChildAt(sp, 0);
}

/** Added right after the overlay: view × overlay + paint. */
function attachPaintSprite() {
  const on = !!state.paintOn && state.prt && !state.prt.destroyed && debugFlags.overlay !== false && debugFlags.paint !== false;
  if (!on) { if (state.paint && !state.paint.destroyed) state.paint.visible = false; return; }
  if (!state.paint || state.paint.destroyed) {
    state.paint = new PIXI.Sprite(state.prt);
    state.paint.name = `${MODULE_ID}.eyePaint`;
    state.paint.eventMode = "none";
  }
  const a = state.paint, [x, y, w, h] = state.layout.rect;
  if (a.texture !== state.prt) a.texture = state.prt;
  a.position.set(x, y);
  a.width = w; a.height = h;
  a.blendMode = PIXI.BLEND_MODES.ADD;
  a.visible = true;
  a.zIndex = state.overlay?.zIndex ?? 0;
  const o = state.overlay;
  if (!o?.parent || !o.visible) { a.visible = false; return; }
  const want = o.parent.getChildIndex(o) + 1;
  if (a.parent !== o.parent || o.parent.children[want] !== a) {
    a.parent?.removeChild(a);
    o.parent.addChildAt(a, Math.min(o.parent.getChildIndex(o) + 1, o.parent.children.length));
    stats.paintAttached = (stats.paintAttached ?? 0) + 1;
  }
}

function attachOverlay(renderer) {
  attachOverlayOnly(renderer);
  attachPaintSprite();
}

function attachOverlayOnly(renderer) {
  attachPink();
  if (!state.ort || state.ort.destroyed) return;
  if (!state.overlay || state.overlay.destroyed) {
    state.overlay = new PIXI.Sprite(state.ort);
    state.overlay.name = `${MODULE_ID}.eyeOverlay`;
    state.overlay.eventMode = "none";
  }
  const o = state.overlay, [x, y, w, h] = state.layout.rect;
  if (o.texture !== state.ort) o.texture = state.ort;
  o.position.set(x, y);
  o.width = w; o.height = h;
  o.blendMode = multiplyBlend(renderer);
  o.visible = debugFlags.overlay !== false;
  const place = overlayPlace();
  if (!place) return;
  const { parent, z } = place;
  if (z !== null) o.zIndex = z;
  if (place.last) {
    // The paint sprite may follow the overlay.
    const kids = parent.children, n = kids.length;
    if (o.parent !== parent || !(kids[n - 1] === o || (kids[n - 1] === state.paint && kids[n - 2] === o))) {
      if (o.parent) o.parent.removeChild(o);
      parent.addChild(o);
      stats.overlayAttached = (stats.overlayAttached ?? 0) + 1;
    }
    return;
  }
  const before = parent.children[place.at] ?? null;
  const i = o.parent === parent ? parent.getChildIndex(o) : -1;
  const next = parent.children[i + 1];
  if (i < 0 || (before !== null && next !== before && before !== o && !(next === state.paint && parent.children[i + 2] === before))) {
    if (i >= 0) parent.removeChild(o);
    const at = before ? parent.getChildIndex(before) : parent.children.length;
    parent.addChildAt(o, at);
    stats.overlayAttached = (stats.overlayAttached ?? 0) + 1;
  }
}

// Foundry's vision blur for the old build with several eyes. The sprite is blurred as what it hides (1 − seen), so the
// filter's transparent padding hides nothing, and the last pass takes that out of the mask.
const INVERT_FRAG = `
varying vec2 vTextureCoord;
uniform sampler2D uSampler;
void main() { vec4 c = texture2D(uSampler, vTextureCoord); float h = c.a * (1.0 - c.r); gl_FragColor = vec4(h, h, h, h); }`;
const blurState = { invert: null, blur: null, out: null };
/** The share of Foundry's vision blur the old build takes. */
export const EYE_BLUR_SHARE = 0.5;
/** The rebuild's outline blur as a multiple of Foundry's own. */
export const EYE_OUTLINE_MATCH = 1;

function eyeFilters(renderer) {
  const B = canvas?.blur;
  if (!B?.enabled || typeof canvas.createBlurFilter !== "function" || !(Number(B.strength) > 0)) return null;
  try {
    blurState.invert ??= new PIXI.Filter(undefined, INVERT_FRAG);
    if (!blurState.blur || blurState.blur.destroyed) blurState.blur = canvas.createBlurFilter(B.strength * EYE_BLUR_SHARE);
    if (!blurState.out) { blurState.out = new PIXI.Filter(); blurState.out.blendMode = hiddenBlend(renderer); }
    // Foundry resets its blur filters to its own strength as the zoom changes.
    const want = Number(B.strength) * EYE_BLUR_SHARE;
    if ("blur" in blurState.blur && blurState.blur.blur !== want) blurState.blur.blur = want;
    stats.blur = want;
    return [blurState.invert, blurState.blur, blurState.out];
  } catch (err) { stats.error = String(err); return null; }
}

/** dst × (1 − src), for colour and alpha. */
function hiddenBlend(renderer) {
  if (renderer._penumbraMuralHidden != null) return renderer._penumbraMuralHidden;
  const gl = renderer.gl, id = 7275;
  renderer.state.blendModes[id] = [gl.ZERO, gl.ONE_MINUS_SRC_COLOR, gl.ZERO, gl.ONE_MINUS_SRC_ALPHA];
  const pm = PIXI.utils?.premultiplyBlendMode;
  if (pm) { pm[0][id] = id; pm[1][id] = id; }
  renderer._penumbraMuralHidden = id;
  return id;
}

function off() {
  if (state.overlay && !state.overlay.destroyed) state.overlay.visible = false;
  if (state.paint && !state.paint.destroyed) state.paint.visible = false;
  if (state.sprite && !state.sprite.destroyed && state.sprite.visible) {
    state.sprite.visible = false;
    const m = state.sprite.parent;
    if (m && "renderDirty" in m) m.renderDirty = true;
  }
  state.on = false;
  state.key = null;
}

// Foundry commits fog from its own vision container, where a mural wall has no flat pieces. For each commit the eye mask joins
// that container as its last child, and a filter isolates the container so the mask scales only the vision being committed.
const FOG_VERT = `
attribute vec2 aVertexPosition; attribute vec2 aUvs;
uniform mat3 projectionMatrix; uniform mat3 translationMatrix;
varying vec2 vUv;
void main() { vUv = aUvs; gl_Position = vec4((projectionMatrix * translationMatrix * vec3(aVertexPosition, 1.0)).xy, 0.0, 1.0); }`;
// Fog records seen or hidden: a partial share would add up over the commits until the floor counts as explored.
const FOG_FRAG = `
precision mediump float;
varying vec2 vUv; uniform sampler2D uMask; uniform float uCut;
void main() { float g = texture2D(uMask, vUv).r; gl_FragColor = vec4(smoothstep(uCut - 0.03, uCut + 0.03, g)); }`;

/** dst × src alpha, for colour and alpha. */
function scaleBlend(renderer) {
  if (renderer._penumbraMuralScale != null) return renderer._penumbraMuralScale;
  const gl = renderer.gl, id = 7274;
  renderer.state.blendModes[id] = [gl.ZERO, gl.SRC_ALPHA, gl.ZERO, gl.SRC_ALPHA];
  const pm = PIXI.utils?.premultiplyBlendMode;
  if (pm) { pm[0][id] = id; pm[1][id] = id; }
  renderer._penumbraMuralScale = id;
  return id;
}

const fog = { node: null, filter: null, drawn: false, rt: null, layout: null, key: null };

/** For the fog only: where Frost × density is above the threshold, the shader counts the texel as solid (uFogCut). */
export function fogLook(m, thr) {
  const L = m?.look, f = Number(m?.frostSeen ?? L?.frost ?? 0);
  if (!L || !(thr < 1) || !(f > thr)) return m;
  return { ...m, look: { ...L, fogFrost: f, fogThr: thr } };
}

function frostedForFog(p, thr) {
  if (!(thr < 1) || !p.items.some(it => (it.mural?.frostSeen ?? it.mural?.look?.frost ?? 0) > thr)) return p;
  const swap = it => ({ ...it, mural: fogLook(it.mural, thr) });
  return { ...p, items: p.items.map(swap), eyes: p.eyes.map(e => ({ ...e, items: e.items.map(swap) })), key: `${p.key}|fz${thr}` };
}

function fogMask() {
  const vision = canvas?.visibility?.vision;
  let bound = null;
  try {
    const b = vision?.getLocalBounds?.();
    if (b && b.width > 0 && b.height > 0) bound = [b.x, b.y, b.width, b.height];
  } catch { /* the scene then */ }
  const s = canvas.dimensions?.sceneRect ?? { x: 0, y: 0, width: 4000, height: 4000 };
  bound ??= [s.x, s.y, s.width, s.height];
  const p0 = plan({ bound });
  if (!p0?.items) return p0;   // null, or { pending }
  const p = frostedForFog(p0, Number(deps.frostHides?.() ?? 0.3));
  if (p.key !== fog.key || !fog.rt || fog.rt.destroyed) {
    const { layout } = p, renderer = canvas.app.renderer;
    if (!fog.rt || fog.rt.destroyed) fog.rt = PIXI.RenderTexture.create({ width: layout.tw, height: layout.th, resolution: 1 });
    else if (fog.rt.width !== layout.tw || fog.rt.height !== layout.th) fog.rt.resize(layout.tw, layout.th);
    state.painter ??= new MuralPainter(renderer);
    const prev = renderer.renderTexture?.current ?? null;
    try { paintEyes(p, layout, true, { rt: fog.rt, fog: true }, renderer); }
    finally { try { renderer.renderTexture.bind(prev && !prev.destroyed ? prev : null); } catch { renderer.renderTexture.bind(null); } }
    fog.key = p.key;
    fog.layout = layout;
    stats.fogDraws++;
  }
  return p;
}

function fogNode() {
  const renderer = canvas.app.renderer, [x, y, w, h] = fog.layout.rect;
  if (!fog.node || fog.node.destroyed) {
    const geom = new PIXI.Geometry().addAttribute("aVertexPosition", [0, 0, 1, 0, 1, 1, 0, 1], 2).addAttribute("aUvs", [0, 0, 1, 0, 1, 1, 0, 1], 2).addIndex([0, 1, 2, 0, 2, 3]);
    const shader = PIXI.Shader.from(FOG_VERT, FOG_FRAG, { uMask: fog.rt, uCut: SIGHT.limited });
    fog.node = new PIXI.Mesh(geom, shader);
    fog.node.name = `${MODULE_ID}.eyeShadowFog`;
    fog.node.blendMode = scaleBlend(renderer);
    const render = fog.node._render.bind(fog.node);
    fog.node._render = r => { fog.drawn = true; render(r); };
  }
  fog.node.shader.uniforms.uMask = fog.rt;
  fog.node.position.set(x, y);
  fog.node.scale.set(w, h);
  return fog.node;
}

/** Calls Foundry's commit exactly once on every path: libWrapper unregisters a wrapper that skips it. */
function commitWithEye(wrapped, ...args) {
  const vision = canvas?.visibility?.vision;
  let node = null, before, set = false;
  try {
    const p = debugFlags.fog !== false && active() && typeof vision?.addChild === "function" ? fogMask() : null;
    const F = PIXI.AlphaFilter ?? PIXI.filters?.AlphaFilter;
    // While a mural's image loads, the vision fades out so this commit records nothing; Foundry commits again as vision changes.
    if (p?.pending && !p.items && F) {
      fog.hold ??= new F(0);
      before = vision.filters;
      vision.filters = [...(before ?? []), fog.hold];
      set = true;
      stats.fogHeld++;
    } else if (p?.items && F) {
      node = fogNode();
      fog.filter ??= new F(1);
      before = vision.filters;
      vision.filters = [...(before ?? []), fog.filter];
      set = true;
      vision.addChild(node);
      fog.drawn = false;
      stats.fogCommits++;
    }
  } catch (err) {
    stats.error = String(err);
    try { node?.parent?.removeChild(node); if (set) vision.filters = before ?? null; } catch { /* as it is */ }
    node = null; set = false;
  }
  try { return wrapped(...args); }
  finally {
    try {
      node?.parent?.removeChild(node);
      if (set) vision.filters = before ?? null;
      if (node && fog.drawn) stats.fogApplied++;
    } catch (err) { stats.error = String(err); }
  }
}

/** The share of sight from an eye at height `ez` to `p`, in world px. `side` and `up` place the eye on its disc, as shares of `r`. */
function sightBetween(ez, p, list, side = 0, up = 0) {
  let t = 1;
  for (const { m, read, eye, r = 0 } of list) {
    const sd = side * r, ezm = ez + up * r;
    // pointRig needs its lamp above its floor, and the ray reads the same either way round.
    const dx = p.x - eye.x, dy = p.y - eye.y, dl = Math.hypot(dx, dy) || 1;
    const a = { x: eye.x - dy / dl * sd, y: eye.y + dx / dl * sd, z: ezm };
    const [lo, hi] = a.z <= p.z ? [a, p] : [p, a];
    if (!crossesInPlan(m, lo, hi)) continue;
    const rig = pointRig({ x: hi.x, y: hi.y, z: Math.max(hi.z, lo.z + 1), floor: lo.z, radius: Infinity });
    const T = transmissionAt(m, rig, lo.x, lo.y, read, { texW: 192, texH: 192, eye: true });
    t *= Math.max(T[0], T[1], T[2]);
    if (t < seenCut()) return t;
  }
  return t;
}

// Shares of the eye's radius: the middle, six half way out, six at the rim. The eye sees with its clearest point.
const EYE_POINTS = [[0, 0], ...[0, 1, 2, 3, 4, 5].map(k => [Math.sin(k * Math.PI / 3) * 0.5, Math.cos(k * Math.PI / 3) * 0.5]),
  ...[0, 1, 2, 3, 4, 5].map(k => [Math.sin((k + 0.5) * Math.PI / 3), Math.cos((k + 0.5) * Math.PI / 3)])];
const eyeSees = (ez, p, list) => {
  let best = 0;
  for (const [j, i] of EYE_POINTS) { best = Math.max(best, sightBetween(ez, p, list, i, j)); if (best >= 1) break; }
  return best;
};
const seenFrom = (ez, p, list) => eyeSees(ez, p, list) >= seenCut();

/** A cheap test before transmissionAt. */
function crossesInPlan(m, a, b) {
  const da = (a.x - m.ax) * m.nx + (a.y - m.ay) * m.ny, db = (b.x - m.ax) * m.nx + (b.y - m.ay) * m.ny;
  if (Math.min(da, db) > m.half || Math.max(da, db) < -m.half) return false;
  const ua = (a.x - m.ax) * m.ex + (a.y - m.ay) * m.ey, ub = (b.x - m.ax) * m.ex + (b.y - m.ay) * m.ey;
  return Math.max(ua, ub) >= -1 && Math.min(ua, ub) <= m.len + 1;
}

/** True when murals block every line from the eyes to the token's feet, middle and eye, at its centre and either side. */
export function hidesToken(token) {
  if (!deps || !active() || !token) return false;
  const ers = eyeRigs();
  if (!ers.length || ers.some(er => er.token === token)) return false;
  const k = deps.pxPerUnit(), d = token.document ?? {};
  const size = canvas.dimensions?.size ?? 100;
  const c = token.center ?? { x: (Number(d.x) || 0) + (Number(d.width) || 1) * size / 2, y: (Number(d.y) || 0) + (Number(d.height) || 1) * size / 2 };
  const h = tokenHeight(d) * k;
  const z0 = (Number(d.elevation) || 0) * k;
  const murals = [];
  for (const { e, src } of sightMurals()) {
    const px = pixelsFor(src);
    if (!px) return false;   // image still loading: Foundry's answer stands
    murals.push({ e, read: pixelReader(px) });
  }
  if (!murals.length) return false;
  // Only eyes whose line of sight reaches the token count; with none, Foundry decides. A line through a mural frosted past
  // the world's threshold doesn't see the token.
  const thr = Number(deps.frostHides?.() ?? 0.3);
  const frosted = thr < 1 ? murals.map(({ e }) => e.mural).filter(m => (m?.look?.frost ?? 0) > thr) : [];
  const throughFrost = (E, p) => frosted.some(m => {
    const rx = p.x - E.x, ry = p.y - E.y, sx = m.bx - m.ax, sy = m.by - m.ay, den = rx * sy - ry * sx;
    if (Math.abs(den) < 1e-9) return false;
    const t = ((m.ax - E.x) * sy - (m.ay - E.y) * sx) / den, u = ((m.ax - E.x) * ry - (m.ay - E.y) * rx) / den;
    if (t <= 0 || t >= 1 || u < 0 || u > 1) return false;
    const z = E.z + t * (p.z - E.z);
    return z >= castBottom(m) && z <= castTop(m);
  });
  let reached = 0;
  for (const er of ers) {
    if (!losReaches(er, c)) continue;
    reached++;
    const list = murals.map(({ e, read }) => ({ m: forSight(e.face ? faceLight(e.mural, er.rig) : e.mural), read, eye: leanOf(er), r: eyeSizeAt(er.token.vision, e.doc) / 2 }));
    const E = er.eye, dx = c.x - E.x, dy = c.y - E.y, dl = Math.hypot(dx, dy) || 1;
    const sx = -dy / dl, sy = dx / dl, half = (Number(d.width) || 1) * size / 3;
    for (const o of [0, -half, half]) for (const f of [0.05, 0.5, 1]) {
      const p = { x: c.x + sx * o, y: c.y + sy * o, z: z0 + f * h };
      if (!throughFrost(E, p) && seenFrom(E.z, p, list)) return false;
    }
  }
  return reached > 0;
}

function losReaches(er, pt) {
  const los = er.token?.vision?.los;
  if (!los || typeof los.contains !== "function") return true;
  try { return los.contains(pt.x, pt.y); } catch { return true; }
}

/**
 * Foundry shows a door's icon when its flat sight reaches the door, and that sight passes murals. Murals on the door's own
 * wall don't count, since the icon sits on them.
 */
export function hidesDoor(control, point) {
  const wall = control?.wall?.document ?? control?.wall ?? null;
  if (!deps || !active() || !wall || !point) return false;
  const ers = eyeRigs();
  if (!ers.length) return false;
  const k = deps.pxPerUnit(), own = wallBounds(wall), bottom = own.bottom * k;
  const top = Number.isFinite(own.top) ? own.top * k : bottom + 2 * gridDist() * k;
  const murals = [];
  for (const { e, src } of sightMurals()) {
    if ((e.wall ?? e.doc?.id) === wall.id) continue;
    const px = pixelsFor(src);
    if (!px) return false;
    murals.push({ e, read: pixelReader(px) });
  }
  if (!murals.length) return false;
  let reached = 0;
  for (const er of ers) {
    if (!losReaches(er, point)) continue;
    reached++;
    const list = murals.map(({ e, read }) => ({ m: forSight(e.face ? faceLight(e.mural, er.rig) : e.mural), read, eye: leanOf(er), r: eyeSizeAt(er.token.vision, e.doc) / 2 }));
    for (const f of [0.05, 0.5, 0.95]) {
      if (seenFrom(er.eye.z, { x: point.x, y: point.y, z: bottom + f * (top - bottom) }, list)) return false;
    }
  }
  return reached > 0;
}

function tearDown() {
  off();
  state.sprite?.parent?.removeChild(state.sprite);
  state.sprite?.destroy();
  blurState.invert?.destroy?.(); blurState.out?.destroy?.(); blurState.invert = blurState.out = blurState.blur = null;
  state.rt?.destroy(true);
  state.overlay?.parent?.removeChild(state.overlay);
  state.overlay?.destroy();
  state.ort?.destroy(true);
  state.overlay = state.ort = null;
  state.paint?.parent?.removeChild(state.paint); state.paint?.destroy(); state.prt?.destroy(true); state.paint = state.prt = null; state.paintOn = false;
  state.painter?.destroy();
  fog.node?.destroy(); fog.node = null;
  fog.rt?.destroy(true); fog.rt = null; fog.key = fog.layout = null;
  for (const e of eyePool) for (const rt of Object.values(e)) rt?.destroy?.(true);
  eyePool.length = 0;
  combine.pick?.destroy(); combine.take?.destroy(); combine.los?.destroy(); combine.pickRt?.destroy(true);
  combine.clarity?.destroy();
  combine.pick = combine.take = combine.los = combine.pickRt = combine.clarity = null;
  for (const k of Object.keys(soft)) { soft[k]?.destroy(); soft[k] = null; }
  state.pink?.destroy(); state.pink = null;
  fog.hold = fog.filter = null;
  doors.ids = new Set(); doors.viewer = null; doors.announced = new Set();
  state.sprite = state.rt = state.painter = null;
  if (state.ticker) canvas?.app?.ticker?.remove?.(state.ticker);
  state.ticker = null;
  if (state.prerender) canvas?.app?.renderer?.off?.("prerender", state.prerender);
  const vm = canvas?.masks?.vision;
  if (vm?._pwmHooked) { vm.render = vm._pwmHooked; delete vm._pwmHooked; }
  state.prerender = null; state.failed = false;
  state.active = false;
}

// `outline` multiplies the rebuild's outline blur for tuning; 0 means EYE_OUTLINE_MATCH.
const debugFlags = { mask: true, overlay: true, soft: true, fog: true, outline: 0, pink: false };
export function eyeDebug(opts = {}) {
  for (const k of Object.keys(debugFlags)) if (k in opts) debugFlags[k] = k === "outline" ? Math.max(0, Number(opts[k]) || 0) : k === "pink" ? opts[k] === true : opts[k] !== false;
  state.key = null;   // forces a redraw
  try { canvas.perception?.update?.({ refreshVision: true, initializeVision: true }); } catch { /* next frame */ }
  const size = t => t ? { w: t.width, h: t.height, res: t.resolution ?? t.baseTexture?.resolution } : null;
  const v = canvas?.masks?.vision, B = canvas?.blur, r = canvas?.app?.renderer;
  let fogTex = null;
  try { fogTex = size(canvas.fog?.sprite?.texture) ?? size(canvas.fog?._fogTexture) ?? canvas.fog?.textureConfiguration ?? null; } catch { /* unknown */ }
  return {
    flags: { ...debugFlags },
    blur: B ? { enabled: !!B.enabled, strength: B.strength, passes: B.passes, kernels: B.kernels } : null,
    visionMask: v ? { rt: size(v.renderTexture), resolution: v.resolution, filters: (v.filters ?? []).map(f => f?.constructor?.name) } : null,
    screen: r ? { w: r.screen?.width, h: r.screen?.height, res: r.resolution } : null,
    zoom: canvas?.stage?.scale?.x,
    ours: state.layout ? { rect: state.layout.rect.map(Math.round), tw: state.layout.tw, th: state.layout.th, texel: state.layout.texel, softDone: !!state.softDone, sigma: Math.round(outlineBlur(state.layout) * 100) / 100 } : null,
    fog: fogTex, stats: { ...stats }
  };
}
export async function saveEyeMask() {
  const r = canvas?.app?.renderer;
  if (!r || !state.rt || state.rt.destroyed) return "No eye shadow drawn now (select a token that sees a mural).";
  const a = r.extract.canvas(state.rt), b = state.ort && !state.ort.destroyed ? r.extract.canvas(state.ort) : null;
  const c = document.createElement("canvas");
  c.width = a.width; c.height = a.height + (b ? b.height : 0);
  const g = c.getContext("2d");
  g.fillStyle = "#f0f"; g.fillRect(0, 0, c.width, c.height);
  g.drawImage(a, 0, 0); if (b) g.drawImage(b, 0, a.height, a.width, a.width * b.height / b.width);
  const blob = await new Promise(res => c.toBlob(res, "image/png"));
  const url = URL.createObjectURL(blob), link = document.createElement("a");
  link.href = url; link.download = "eye-mask.png"; document.body.appendChild(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  return `Saved eye-mask.png (${a.width} x ${a.height}).`;
}

export function installEyeShadow(d) {
  deps = d;
  Hooks.on("canvasReady", () => {
    const ticker = canvas?.app?.ticker;
    if (!ticker || state.ticker) return;
    state.ticker = update;
    ticker.add(update, null, (PIXI.UPDATE_PRIORITY?.LOW ?? -25) + 1);
    // Once more just before the canvas renders to the screen, after the frame's edge changes and Foundry's vision rebuild.
    const renderer = canvas?.app?.renderer;
    if (renderer?.on && !state.prerender) {
      let busy = false;
      state.prerender = () => {
        if (busy || renderer.objectRenderer?.renderingToScreen === false) return;
        busy = true;
        try { stats.prerender++; update(); if (probe.on) probeRow(); } finally { busy = false; }
      };
      renderer.on("prerender", state.prerender);
    }
    hookMask();
  });
  // Redraw before the sight sweep and vision redraw that follow, or a moving door shows its old pieces. The hook in murals.js
  // runs first and marks the murals dirty, so installEyeShadow must register after it.
  Hooks.on("slowDoors.edgesChanged", door => {
    const doc = door?.document ?? door;
    if (!isDoor(doc) || !deps.muralFlags(doc)) return;
    stats.edgeRedraws++;
    update();
  });
  Hooks.on("canvasTearDown", tearDown);
  const path = ["foundry.canvas.groups.CanvasVisibility.prototype.testVisibility", "CanvasVisibility.prototype.testVisibility"]
    .find(p => typeof p.split(".").reduce((o, k) => o?.[k], globalThis) === "function");
  if (path && d.wrap) d.wrap(path, function (wrapped, point, options = {}, ...rest) {
    const T = timing.on ? timing.tv : null, t0 = T ? performance.now() : 0;
    const seen = wrapped(point, options, ...rest);
    const t1 = T ? performance.now() : 0;
    if (T) { T.calls++; T.foundry += t1 - t0; }
    if (!seen) return seen;
    const obj = options?.object;
    let hidden = false;
    try {
      if (obj?.document?.documentName === "Token" && hidesToken(obj)) { stats.tokensHidden++; hidden = true; }
      // A DoorControl has a wall and no document of its own.
      else if (obj?.wall?.document && obj.document?.documentName !== "Token" && hidesDoor(obj, point)) { stats.doorsHidden++; hidden = true; }
    } catch (err) { stats.error = String(err); }
    if (T && obj?.document?.documentName === "Token") { T.tokenCalls++; T.ours += performance.now() - t1; }
    return hidden ? false : seen;
  });
  else console.warn(`${MODULE_ID} | eye shadow: CanvasVisibility#testVisibility not found; tokens in a mural's shadow stay visible`);
  const fogPath = ["CONFIG.Canvas.fogManager.prototype.commit", "foundry.canvas.perception.FogManager.prototype.commit", "FogManager.prototype.commit"]
    .find(p => typeof p.split(".").reduce((o, k) => o?.[k], globalThis) === "function");
  if (fogPath && d.wrap) d.wrap(fogPath, commitWithEye);
  else console.warn(`${MODULE_ID} | eye shadow: FogManager#commit not found; fog of war may record floor a mural hides`);
}

/** In ms. */
function summary(list) {
  if (!list.length) return null;
  const s = [...list].sort((a, b) => a - b), r = v => Math.round(v * 1000) / 1000;
  return { n: s.length, mean: r(s.reduce((a, b) => a + b, 0) / s.length), p95: r(s[Math.min(s.length - 1, Math.floor(s.length * 0.95))]), max: r(s[s.length - 1]) };
}

function onScreenTokens() {
  const all = canvas?.tokens?.placeables ?? [];
  const screen = canvas?.app?.renderer?.screen, stage = canvas?.stage, zoom = stage?.scale?.x;
  if (!screen || !(zoom > 0)) return all;
  const w = screen.width / zoom, h = screen.height / zoom, x0 = stage.pivot.x - w / 2, y0 = stage.pivot.y - h / 2;
  return all.filter(t => { const c = t.center; return c && c.x >= x0 && c.x <= x0 + w && c.y >= y0 && c.y <= y0 + h; });
}

/**
 * Times the eye shadow in ms over four phases of `seconds` each: asNow redraws on change, everyFrame each frame, paced each
 * `every` ms, and gpu each frame with gl.finish() round the paint, which counts GPU time and lowers that phase's fps.
 * Then a bench runs Foundry's testVisibility and hidesToken `bench` times on each token on screen.
 */
export async function timeEyeShadow({ seconds = 5, every = 1000 / 30, bench = 50, onPhase } = {}) {
  if (!deps || !canvas?.ready) return null;
  const app = canvas.app, ticker = app.ticker, renderer = app.renderer;
  const phase = async (name, force, ev, sync) => {
    onPhase?.(name);
    Object.assign(timing, { on: true, force, every: ev, sync, last: 0, update: [], plan: [], paint: [], tv: { calls: 0, tokenCalls: 0, foundry: 0, ours: 0 } });
    const frames = [];
    let prev = performance.now();
    const tick = () => { const n = performance.now(); frames.push(n - prev); prev = n; };
    ticker.add(tick);
    const t0 = performance.now();
    await new Promise(res => setTimeout(res, seconds * 1000));
    ticker.remove(tick);
    timing.on = false;
    const dt = performance.now() - t0, n = Math.max(1, frames.length), T = timing.tv, r = v => Math.round(v * 1000) / 1000;
    return { name, fps: Math.round(frames.length / dt * 10000) / 10, frameMs: summary(frames), updateMs: summary(timing.update), planMs: summary(timing.plan),
      redraws: timing.paint.length, paintMs: summary(timing.paint),
      testVisibility: { perFrame: r(T.calls / n), tokenCallsPerFrame: r(T.tokenCalls / n), foundryMsPerFrame: r(T.foundry / n), oursMsPerFrame: r(T.ours / n) } };
  };
  const out = { version: game.modules?.get?.(MODULE_ID)?.version ?? null, at: new Date().toISOString() };
  try {
    const gl = renderer.gl, dbg = gl?.getExtension?.("WEBGL_debug_renderer_info");
    out.gpu = dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl?.getParameter?.(gl.RENDERER) ?? null;
  } catch { out.gpu = null; }
  const setting = (m, k) => { try { return game.settings.get(m, k); } catch { return undefined; } };
  out.screen = { width: renderer.screen?.width, height: renderer.screen?.height, resolution: renderer.resolution, canvasPx: [renderer.view?.width, renderer.view?.height], zoom: canvas.stage?.scale?.x };
  out.settings = { maxFPS: setting("core", "maxFPS"), performanceMode: setting("core", "performanceMode"), eyeShadow: deps.enabled?.() !== false };
  out.active = active();
  const p0 = plan(), p = p0?.items ? p0 : null;
  out.mask = p ? { murals: p.items.length, texels: [p.layout.tw, p.layout.th], rect: p.layout.rect.map(Math.round) } : null;
  out.tokensOnScreen = onScreenTokens().length;
  if (!out.active || !p) console.warn(`${MODULE_ID} | eye shadow timing: not drawing (${!out.active ? "no viewer, vision mask or setting" : "no mural with Sight from the image in view"}); the numbers are of nothing`);
  out.phases = [];
  out.phases.push(await phase("asNow", false, 0, false));
  out.phases.push(await phase("everyFrame", true, 0, false));
  out.phases.push(await phase("paced", true, every, false));
  out.phases.push(await phase("gpu", true, 0, true));
  onPhase?.("bench");
  const vis = canvas.visibility, toks = onScreenTokens(), fo = [], ours = [];
  for (const t of toks) {
    const c = t.center;
    let a = performance.now();
    for (let i = 0; i < bench; i++) vis?.testVisibility?.(c, { tolerance: 0, object: t });
    fo.push((performance.now() - a) / bench);
    a = performance.now();
    for (let i = 0; i < bench; i++) hidesToken(t);
    ours.push((performance.now() - a) / bench);
  }
  out.bench = { tokens: toks.length, testVisibilityMsPerToken: summary(fo), hidesTokenMsPerToken: summary(ours),
    note: "testVisibility includes hidesToken (wrapped) for tokens Foundry sees" };
  state.key = null;   // forces a redraw
  console.log(`${MODULE_ID} | eye shadow timing ${JSON.stringify(out)}`);
  return out;
}

export const _test = { fogLook, eyeDebug, stats, eyePool, eyeSizeAt, eyeRigs, losReaches, state, plan, eyeRig, update, hidesToken, active, covers, timing, fog, doors, sightBetween, seenFrom, eyeSees, overlayMask };
