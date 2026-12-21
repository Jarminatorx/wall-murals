/**
 * Penumbra – Wall Murals: the eye shadow (0.14.0). What a mural hides from the viewer, in 3D.
 *
 * Foundry's sight is flat: an edge blocks a whole line of sight or it doesn't. Sight from the image (mural-sight.js)
 * reads the mural along one row at eye level, which is all Foundry can use. But a disc on a window hides an ellipse of
 * floor behind it, not a wedge: it's the disc's shadow cast from the viewer's eyes. The maths is a light's: a lamp at
 * the eyes (mural-geometry.js pointRig, transmissionAt; MuralPainter draws it).
 *
 * - Whose eyes: the controlled token (else, for a player, their first token with vision), at its vision source and eye
 *   level (mural-sight.js viewer / eyeLevel). The floor: the token's elevation.
 * - Which murals: regular walls with Sight from the image (not doors yet). What sight gets past a texel is its
 *   brightest channel, the image's colours counting only with Glass on (as sightProfile reads it). 0.15.0: its edge
 *   is the image's outline (its alpha, crisp; Foundry's vision blur softens it as every sight edge), and its colours
 *   and Opacity darken the inside in proportion (half Opacity: half hidden). 0.14.1 thresholded the light let
 *   through instead: dark glass near the cut-off went ragged, and Opacity hid all or nothing (none from 0.6).
 *   No soft edges of its own (0.14.1: the light's fade at the wall's line left a seen strip there), but a narrow fade
 *   across the wall's line (0.14.2, EYE_SOFT), reaching a little onto the viewer's side to hide the seam with the light.
 * - Where: a grey mask (white = seen) multiplied into Foundry's vision mask (canvas.masks.vision), the last thing drawn
 *   in it, so the floor hidden behind the mural shows as Foundry's fog does. It only ever darkens.
 * - Over what's on screen (0.14.1), a little round it, snapped to a coarse grid so small pans keep it: a fine grid
 *   (1 px texels at most 2048 a side) instead of the whole scene's coarse one (the edge came out ropy).
 * - While it runs (active()), it's the only sight a mural has (0.14.1): mural-sight.js puts no flat pieces on its
 *   wall (they blocked a second, flat wedge on top: a rectangle where the eyes see under the image). With it off or
 *   unable to run (no vision mask, no viewer), the flat pieces are back: never more seen than Foundry's flat sight.
 * - Tokens (0.14.1): one is hidden when every line from the eyes to it (its feet, middle and head, at its middle and
 *   either side) is blocked by the murals (Foundry's testVisibility, wrapped: it can only hide).
 * - What a player can make out, so never Quality's (shared rule 1): a fixed image copy (EYE_IMAGE) and steps; tokens
 *   read the card's fixed copy, as sight runs do.
 * This client only; nothing saved. Setting: Eye shadows (client, on).
 */

import { MODULE_ID, SIGHT, castBottom, castTop, pointRig, relevant, footprint, maskLayout, faceLight, transmissionAt, pixelReader, MAX_SAMPLES, segDist } from "./mural-geometry.js";
import { MuralPainter, multiplyBlend } from "./mural-render.js";
import { viewer, viewers, eyeLevelOf, EYE } from "./mural-sight.js";
import { pixelsFor } from "./card-preview.js";

/** Fixed, whatever the Quality (shared rule 1): the image copy, the mask's finest texel and longest side. */
// 0.46.0 (the user: thin lead lines lighter than the thick lead in sight, from 25 ft, where the eye has no size): at 512
// a line two or three texels wide in a 1024 image came down to one part-alpha texel, so sight saw part way through
// it. 1024, as Quality 4–5 give the light: the same lines for light and sight.
export const EYE_IMAGE = 1024;
// 0.15.15: 3072 (was 2048): a wide screen zoomed out past ~0.9 had 4 px texels; now 2 (with 4 samples each, above).
// The fog's copy (over the whole vision) keeps this; on screen, see screenMask.
export const EYE_MASK = Object.freeze({ minTexel: 1, maxSide: 3072 });
/**
 * On screen (0.15.16, the user: the eye shadow's edge "a tiny bit blurry and eroded" beside a wall's): a texel of
 * about one screen px (CSS), whatever the zoom, in quarter-octave steps (so a zoom changes it a little at a time), at
 * most 4096 a side (or the GPU's limit). It was world px in powers of two: 2 world px at zoom 1.1 (2.2 screen px).
 */
export const EYE_SCREEN = Object.freeze({ minTexel: 0.25, maxSide: 4096, step: 2 ** 0.25 });
/** The drawn area: the view and this share of it round it, snapped out to this many world px (small pans keep it). */
const VIEW_MARGIN = 0.15, VIEW_SNAP = 256;

/** The on-screen mask's layout options: its finest texel one screen px, its longest side what the GPU takes. */
function screenMask() {
  const zoom = canvas?.stage?.scale?.x, gl = canvas?.app?.renderer?.gl;
  let maxSide = EYE_SCREEN.maxSide;
  try { const m = gl?.getParameter?.(gl.MAX_TEXTURE_SIZE); if (m > 0) maxSide = Math.min(maxSide, m); } catch { /* the default */ }
  if (!(zoom > 0)) return { ...EYE_MASK, maxSide: Math.min(EYE_MASK.maxSide, maxSide) };
  const q = Math.floor(4 * Math.log2(1 / zoom) + 1e-6) / 4;
  return { minTexel: Math.max(EYE_SCREEN.minTexel, 2 ** q), maxSide, step: EYE_SCREEN.step };
}

let deps = null;   // from murals.js: { currentMurals, muralFlags, imageSrc, imageFor, pxPerUnit, enabled, wrap, onActiveChange }
const state = { rt: null, sprite: null, painter: null, key: null, layout: null, on: false, ticker: null, active: false, failed: false, prerender: null,
  ort: null, overlay: null,     // 0.20.0: the overlay (what each pane lets by, in its colour) and its sprite
  prt: null, paint: null,       // 0.77.0: the paint the view shows on the mural (added after the overlay) and its sprite
  grt: null, glassOn: false };  // 0.24.0: the glass share seen (Bars are glass with Frost or Ripple: the glass view's mask)
export const stats = { draws: 0, kept: 0, attached: 0, noMask: 0, tokensHidden: 0, doorsHidden: 0, fogCommits: 0, fogApplied: 0, fogDraws: 0, fogHeld: 0, doorSightChanged: 0, doorsAnnounced: 0, prerender: 0, edgeRedraws: 0, reattached: 0, error: null };
/** The timing probe (0.15.1, timeEyeShadow): off unless a probe runs. */
const timing = { on: false, force: false, every: 0, sync: false, last: 0, update: [], plan: [], paint: [], tv: null };

const isDoor = doc => Number(doc?.door) > 0;
const gridDist = () => Number(canvas?.scene?.grid?.distance ?? canvas?.dimensions?.distance) || 5;

/**
 * Several eyes (0.29.0, the user: next after the eye's size): every token whose vision this client draws (mural-sight
 * viewers(): the controlled ones with vision, else a player's own), at most MAX_EYES. Each gets its own eye shadow;
 * a point is seen where any of them sees it, counting only the eyes whose line of sight (their vision's los) reaches
 * it, as Foundry's own vision is the union of its sources'.
 */
export const MAX_EYES = 4;
export function eyeRigs() {
  if (canvas?.visibility?.tokenVision === false) return [];
  return viewers().slice(0, MAX_EYES).map(t => eyeRig(t)).filter(Boolean);
}

/** An eye as a lamp: { rig, eye: { x, y, z } (px), token } or null (no viewer, or Token Vision off). The first viewer's by default. */
export function eyeRig(t = viewer()) {
  if (!t || canvas?.visibility?.tokenVision === false) return null;
  const k = deps.pxPerUnit(), d = t.document ?? {};
  // Where its vision is drawn from (the vision source follows the token as it animates), else its centre.
  const vd = t.vision?.data;
  const c = Number.isFinite(vd?.x) && Number.isFinite(vd?.y) ? { x: vd.x, y: vd.y } : t.center ?? { x: (Number(d.x) || 0) + (Number(d.width) || 1) * (canvas.dimensions?.size ?? 100) / 2, y: (Number(d.y) || 0) + (Number(d.height) || 1) * (canvas.dimensions?.size ?? 100) / 2 };
  // The floor the eyes look down on (0.15.6): the level's floor, not the token's own elevation. A token raised 5 ft
  // sees the same ground through a low window, from higher up (the user: with the floor at its elevation, a window
  // low on the wall sank under it and only its top corner let sight by). Never above the token's feet.
  const floor = Math.min(groundOf(t), Number(d.elevation) || 0) * k, z = Math.max(eyeLevelOf(t) * k, floor + 1);
  const dims = canvas.dimensions ?? {}, reach = Math.hypot(dims.width ?? 4000, dims.height ?? 4000);
  return { rig: pointRig({ x: c.x, y: c.y, z, floor, radius: reach }), eye: { x: c.x, y: c.y, z }, token: t };
}

/**
 * The ground under the viewer's line of sight (0.15.13, EWH 0.5.2): Enhanced Wall Height's floorAt for its vision
 * source when EWH runs (Heightmaps' terrain will answer through it); else EWH's rule copied: the base elevation of the
 * level its sweep is on (elevation.base, else .bottom), else the viewed level's, else 0.
 */
function groundOf(t) {
  const src = t?.vision ?? null;
  try {
    const ewh = game.modules?.get?.("enhanced-wall-height");
    const f = ewh?.active ? ewh.api?.floorAt?.({ source: src }) : undefined;
    if (Number.isFinite(Number(f)) && f !== null) return Number(f);
  } catch { /* our own rule */ }
  const lvl = src?.los?.level ?? canvas?.level;
  const base = Number(lvl?.elevation?.base ?? lvl?.elevation?.bottom ?? lvl?.bottom);
  return Number.isFinite(base) ? base : 0;
}

/**
 * The eye shadow's own fade at the wall's line (0.14.2, the user: "enough [overlap] to hide the threshold seam"),
 * squares: all hidden on the line and behind it, none this far onto the viewer's side (0.14.3: over the light's full
 * shadow there, so no half-seen strip). Its free ends fade out past themselves as far (0.14.3).
 */
// 0.15.19 (the user: a mural wall "bulging out" past the walls it joins, both sides, and the strip under a hole
// "fatter than it should be"): none. This fade (0.14.2) hid the seam between our crisp edge and Foundry's blurred
// ones; since 0.15.18 ours gets Foundry's own blur, so the fade only made the wall fatter by its width (onto the
// viewer's side, and past its free ends).
export const EYE_SOFT = 0;

/**
 * The eye has a size (0.25.0; replaces 0.21.1's three heights and 0.24.0's five points, the clearest winning: the user,
 * "odd shapes", popping as a token moved along a wall, a token beyond a fence still blocked). 0.27.0 (the user): a
 * radius of EYE_RADIUS scene units (ft), room for a head to bob; and what it sees of a floor point is what its clearest
 * part sees (the shader: the image's opened copies read over the eye's span on the wall, EYE_RADIUS × 2 × the share
 * of the way to the eye where the rays cross it; the token test: thirteen points over the disc, the clearest). A rail
 * thinner than the eye no longer hides the far floor; pressed to a fence it's see-through; a few feet back the stripes
 * are crisp; it changes smoothly as the eye moves. Still cut seen-or-not at Limited.
 */
export const EYE_RADIUS = 1;
const eyeSizePx = () => 2 * EYE_RADIUS * (deps?.pxPerUnit?.() ?? 1);

/**
 * How big the eye is for one mural (0.28.0, the user: the clearest part ate bars into spikes, and from further off
 * they came out eroded; "like EWH's lean": none from EYE_FADE scene units (ft) off, ramping up as the token nears).
 * The token's middle's distance to the wall in plan: full EYE_RADIUS against it, none at EYE_FADE and beyond,
 * straight between. Diameter in px (0 = a point eye).
 */
export const EYE_FADE = 15;
export function eyeSizeAt(eye, doc, src = null) {
  if (!Array.isArray(doc?.c) || doc.c.length < 4) return eyeSizePx();
  // 0.40.0 (EWH 0.6.4, the checklist's Changes line 12-11): EWH's own lean fade at this wall (0–1, its Lean Range),
  // so the eye grows as EWH's lean does; with Lean off EWH gives 0 (a point eye, as no lean). Without it: our ramp.
  const fade = ewhLeanFade(src, doc);
  if (fade !== null) return eyeSizePx() * fade;
  const k = deps?.pxPerUnit?.() ?? 1, d = segDist(eye.x, eye.y, doc.c[0], doc.c[1], doc.c[2], doc.c[3]) / k;
  const w = Math.min(1, Math.max(0, 1 - d / EYE_FADE));
  return eyeSizePx() * w;
}
/** EWH's api.leanFade(source, a, b) (0.6.4): 0–1, or null without it. */
function ewhLeanFade(src, doc) {
  const mod = game.modules?.get?.("enhanced-wall-height"), fn = mod?.active ? mod.api?.leanFade : null;
  if (!src || typeof fn !== "function") return null;
  try {
    const v = fn.call(mod.api, src, { x: doc.c[0], y: doc.c[1] }, { x: doc.c[2], y: doc.c[3] });
    return Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : null;
  } catch { return null; }
}

/**
 * Where the viewer looks over a wall from (0.21.1, EWH 0.6.2 "Lean"): Enhanced Wall Height's
 * api.leanPoint(visionSource, a, b), its settings applied (the token's square nearest the wall, inset, fading out
 * with distance; the source's centre with Lean off or the wall out of range). Without EWH: the eye's own x, y.
 * Cached per wall until the source moves (one closest point and one distance a call: cheap anyway).
 */
const leanCache = { key: null, frame: null, map: new Map() };
function leanOf(er, doc) {
  const src = er?.token?.vision ?? null, eye = er.eye;
  const api = game.modules?.get?.("enhanced-wall-height");
  const fn = api?.active ? api.api?.leanPoint : null;
  if (!src || typeof fn !== "function" || !Array.isArray(doc?.c)) return { x: eye.x, y: eye.y };
  // 0.29.0: several eyes share the cache (each its own key on the wall's); emptied when it grows.
  // 0.62.0 (the user: now and then the mural's place on the floor jumped as a token stepped sideways, until a
  // reload): the cache was keyed on the eye's x, y only, so a lean worked out once there (at another elevation, or
  // before EWH had caught up with a move) came back whenever the token stood there again. Keyed on the eye's height
  // too, and kept for one frame only: EWH is asked afresh each frame.
  const k = `${eye.x.toFixed(2)},${eye.y.toFixed(2)},${(eye.z ?? 0).toFixed(2)}|${er.token?.document?.id ?? ""}`;
  const frame = canvas?.app?.ticker?.lastTime ?? 0;
  if (leanCache.frame !== frame || leanCache.map.size > 400) { leanCache.map.clear(); leanCache.frame = frame; }
  leanCache.key = k;
  const wk = `${k}|${doc.id}:${doc.c.join(",")}`;
  let v = leanCache.map.get(wk);
  if (!v) {
    try {
      // 0.58.0 (EWH 0.6.5, after wall-mural/NEXT-EWH-ONE-LEAN.md): leanPoint(source) with no wall is the eye's one
      // lean point, the one EWH casts its own walls' shadows from; every mural uses it, so shared corners line up.
      // Older EWH (no such point): the wall's own, as before.
      let got = null;
      try { got = fn.call(api.api, src); } catch { got = null; }
      if (!(Number.isFinite(got?.x) && Number.isFinite(got?.y))) got = fn.call(api.api, src, { x: doc.c[0], y: doc.c[1] }, { x: doc.c[2], y: doc.c[3] });
      v = Number.isFinite(got?.x) && Number.isFinite(got?.y) ? { x: got.x, y: got.y } : { x: eye.x, y: eye.y };
    } catch { v = { x: eye.x, y: eye.y }; }
    leanCache.map.set(wk, v);
  }
  return v;
}

/** A mural as sight sees it: its colours only with Glass on (sightProfile's rule); soft only across its line. */
function forSight(m, soft = 0) {
  const look = m.look ?? {};
  // 0.14.3: its free ends fade out past themselves too (as the light's do), into the next wall's blurred sight edge.
  const out = { ...m, soft, softFront: soft, softA: soft > 0 && !!m.softA, softB: soft > 0 && !!m.softB, softZ: false };
  // 0.14.4 / 0.15.0: Frost and Ripple change what's seen beyond the glass, not the image on it: neither here (Frost
  // spread the image's sight shadow like light and wore it away: the user, at 5 %). The user: it "should sit on top
  // of the glass and not be affected by frost or ripples".
  // 0.19.0: sight reads the density only (wallTexel's eye texel); Frost and Ripple not on it.
  // 0.38.0 (the user: Swirl bent the light's shadow, not sight's; Ripple bent the whole view, grid and tokens, not the
  // shadow): the motions bend sight's shadow as the light's (Swirl and Ripple, the warp `fx`); Frost still not.
  out.look = { ...look, frost: 0 };
  out.frostSeen = Number(look.frost ?? 0);   // 0.73.0: kept for the fog (fogLook), not drawn
  return out;
}

/** Murals the eye shadow speaks for: [{ e, f, src }] (Sight from the image, regular walls). */
function sightMurals() {
  const out = [];
  for (const e of deps.currentMurals()) {
    const f = deps.muralFlags(e.doc);
    if (f?.sight !== "image" || (isDoor(e.doc) ? !barsDoor(e.doc, f) : e.group)) continue;
    if (deps.solidSight?.(e.doc)) continue;   // 0.67.0: a solid mural: the plain wall's sight (mural-sight.js)
    const src = deps.imageSrc(e.doc, f);
    if (src) out.push({ e, f, src });
  }
  return out;
}

/**
 * 3D bars on Slow Doors' doors (0.15.5; 0.16.1 for Slow Doors 1.47.28): a door whose mural has Sight from the image,
 * with Slow Doors running (doorPieces). Its pieces (each with its own bottom / top) cast the eye shadow; while they do,
 * coversDoorSight(wallId, viewer) tells Slow Doors to take the door's pieces out of that viewer's sight sweep. Its
 * edges stay Slow Doors': no flat pieces of ours on doors. Since Slow Doors 1.47.28 the bars picture is the mural's own
 * Image (any picture, @door too); Slow Doors' Bars Image (`@bars`) is read only while an older Slow Doors still has it.
 */
function barsDoor(doc, f) {
  const sd = game.modules?.get?.("slow-doors");
  if (!sd || sd.active === false || typeof sd.api?.doorPieces !== "function") return false;
  return !!barsPicture(doc, f);
}

/** The door mural's picture: "@door", "@bars", "image" (a path of its own), or null (none). */
function barsPicture(doc, f) {
  const img = String(f?.image ?? "").trim();
  if (img === "@door" || img === "@bars") return img;
  return img ? "image" : null;
}

/**
 * Does the eye shadow draw every piece Slow Doors has for this door now (0.16.1, Slow Doors 1.47.27: while
 * coversDoorSight is true it drops all of the door's pieces from the viewer's sweep, a swung leaf too)? Each piece
 * must carry a slice of the picture (`u`, as Swing, Swivel, Slide, Ascend and Descend do); an empty slice is a leaf
 * slid into the wall. A piece with no `u` (a door type murals can't map) means no: Slow Doors keeps its pieces.
 */
function piecesMapped(doc) {
  try {
    const got = game.modules?.get?.("slow-doors")?.api?.doorPieces?.(doc);
    if (!got || typeof got !== "object") return true;   // core's door: murals' own leaves (coreDoorLeaves)
    return (got.pieces ?? []).every(p => !Array.isArray(p?.segment) || (Array.isArray(p.u) && p.u.length >= 2 && p.u.every(Number.isFinite)));
  } catch { return false; }
}

/**
 * For diagnose (0.15.7): each door with a mural and Sight from the image, and why the eye shadow does or doesn't
 * cover it (so coversDoorSight's answer can be told apart from Slow Doors' side).
 */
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

/**
 * The glass share seen (0.24.0), for the glass view: { texture (1 − the share, in r), rect (world px) } over the eye
 * shadow's area, or null (no Bars-are-glass mural with Frost or Ripple, or the eye shadow isn't running).
 */
export function glassMask() {
  if (!deps || state.failed || !state.glassOn || !state.grt || state.grt.destroyed || !state.layout || !active()) return null;
  return { texture: state.grt, rect: state.layout.rect };
}

/**
 * What the eye shadow sees now (0.25.0), for the view through glass: { texture (grey, r), rect (world px), cut }. The
 * glass view frosts only what's seen, so Frost never blurs the eye shadow's edge (the user). Null when not running.
 */
export function seenMask() {
  if (!deps || state.failed || !state.rt || state.rt.destroyed || !state.layout || !active()) return null;
  return { texture: state.rt, rect: state.layout.rect, cut: SIGHT.limited };
}

/**
 * 0.68.0 (the user: Frost mushed the lead and the panes' colours together): the overlay (what each pane lets by, in
 * its colour) for the glass view, { texture (rgb), rect (world px) }, so it can blur the view without the overlay in it
 * and put the overlay back sharp. Null when not running.
 */
export function overlayMask() {
  if (!deps || state.failed || !state.ort || state.ort.destroyed || !state.layout || !active() || debugFlags.overlay === false) return null;
  return { texture: state.ort, rect: state.layout.rect, paint: state.paintOn && state.prt && !state.prt.destroyed ? state.prt : null };   // 0.77.0: paint
}

/** Foundry's vision mask, if this Foundry has one we can draw into. */
const visionMask = () => { const v = canvas?.masks?.vision; return v && typeof v.addChild === "function" ? v : null; };

/** Is the eye shadow running now (on, a viewer, a vision mask to draw into)? Then it's a mural's only sight. */
export function active() {
  return !!deps && deps.enabled?.() !== false && !!visionMask() && eyeRigs().length > 0;
}

/** Does the eye shadow speak for this wall's sight now (mural-sight.js then puts no flat pieces on it)? */
export function covers(doc) {
  return !isDoor(doc) && active();
}

/**
 * Does the eye shadow's overlay tint the view through this wall's mural now (0.20.0)? Then the glass view leaves its
 * Tint out there (keeping Frost and Ripple), or it would tint twice. Walls: Sight from the image while the eye shadow
 * runs; doors: the doors it draws this frame.
 */
export function tintsView(doc) {
  if (!deps || state.failed || !doc || !active()) return false;
  if (isDoor(doc)) return coveredIds().has(doc.id);
  return deps.muralFlags(doc)?.sight === "image";
}

/** What's on screen in world px, with a margin, snapped out to VIEW_SNAP; null when it can't be told. */
function viewBound() {
  const stage = canvas?.stage, screen = canvas?.app?.renderer?.screen, zoom = stage?.scale?.x;
  if (!(zoom > 0) || !screen?.width || !stage?.pivot) return null;
  const w = screen.width / zoom * (1 + 2 * VIEW_MARGIN), h = screen.height / zoom * (1 + 2 * VIEW_MARGIN);
  const x0 = Math.floor((stage.pivot.x - w / 2) / VIEW_SNAP) * VIEW_SNAP, y0 = Math.floor((stage.pivot.y - h / 2) / VIEW_SNAP) * VIEW_SNAP;
  const x1 = Math.ceil((stage.pivot.x + w / 2) / VIEW_SNAP) * VIEW_SNAP, y1 = Math.ceil((stage.pivot.y + h / 2) / VIEW_SNAP) * VIEW_SNAP;
  return [x0, y0, x1 - x0, y1 - y0];
}

/**
 * What the eye shadow draws now: { rig, items, layout, key, pending } or null (nothing to draw). `bound` (world px):
 * the area to cover instead of the view (the fog's commit, 0.15.4). `pending`: murals it should draw whose image
 * isn't loaded yet.
 */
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
      // The floor (0.21.1, the user's decision 11-28, as EWH and Slow Doors have it): the token's own level (groundOf:
      // EWH's floorAt for its vision source, else its sweep's level's base), for every mural. 0.15.12 used each wall's
      // own lowest floor (a wall from the ground up, seen from Level 2, hid floor below the viewer's own).
      // The lean (0.21.1, EWH 0.6.2): each wall cast from where the viewer looks over it from (leanOf), at the eyes' height.
      const V = leanOf(er, e.doc);
      const r = V.x === rig.x && V.y === rig.y ? rig : pointRig({ x: V.x, y: V.y, z: rig.z, floor: rig.floor, radius: rig.radius });
      const m = forSight(e.face ? faceLight(e.mural, r) : e.mural, EYE_SOFT * (canvas.dimensions?.size ?? 100));
      if (!m || !relevant(m, r)) continue;
      // 0.24.0: Bars are glass with Frost or Ripple: the view through only the bars is frosted and bent (glassMask).
      const L0 = e.mural?.look ?? {};
      const glassView = L0.glassParts === "bars" && (L0.frost ?? 0) > 0   // 0.38.0: Ripple no longer bends the view;
      const eyeSize = eyeSizeAt(er.eye, e.doc, er.token?.vision);
      items.push({ mural: m, texture: img.texture, footprint: footprint(m, r), wall: e.wall ?? e.doc?.id, door: isDoor(e.doc), rig: r, glassView, eyeSize });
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
  // 0.49.1 (the user: a gap between the outline and its soft edge): the outline's soft edge reaches past the shadow's
  // own bounds by its blur; the mask grows by 3.5 sigma round them (on screen only), so it isn't cut at the rect's side.
  const fps = all.map(i => i.footprint);
  const padPx = over ? 0 : 3.5 * outlineBlurPx() / Math.max(1e-3, canvas.stage?.scale?.x ?? 1);
  if (padPx > 0 && !fps.includes(null)) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const f of fps) for (let i = 0; i < f.length; i += 2) { x0 = Math.min(x0, f[i]); x1 = Math.max(x1, f[i]); y0 = Math.min(y0, f[i + 1]); y1 = Math.max(y1, f[i + 1]); }
    if (x1 > x0 || y1 > y0) fps.push([x0 - padPx, y0 - padPx, x1 + padPx, y0 - padPx, x1 + padPx, y1 + padPx, x0 - padPx, y1 + padPx]);
  }
  const layout = maskLayout(fps, bound, over ? EYE_MASK : screenMask());
  if (!layout) return null;
  const glassView = all.some(i => i.glassView);
  const key = `${layout.rect.join(",")}|t${layout.texel}|${sigs.join(";")}|g${glassView ? 1 : 0}|b${Math.round(outlineBlur(layout) * 2) / 2}|n${newBuild() ? 1 : 0}`;   // 0.49.0: the outline's blur is drawn in
  // rig, items: the first eye's and every eye's murals (for the probe, timing and callers that ask "anything?").
  return { rig: ers[0].rig, items: all, eyes, layout, key, pending, glassView };
}

/** A cheap signature of an eye's line of sight (its vision's los polygon), so the mask redraws when it changes. */
function losSig(er) {
  const pts = er.token?.vision?.los?.points;
  if (!pts?.length) return "none";
  let a = 0;
  for (let i = 0; i < pts.length; i++) a = (a * 31 + Math.round(pts[i])) % 1000000007;
  return `${pts.length}:${a}`;
}

/*
 * Several eyes (0.29.0): each eye's masks are painted on their own and its line of sight (its vision's los polygon)
 * drawn into a texture of its own (white where it reaches); then one pass takes, at each texel, the eye that sees
 * most among those whose los reaches it (its mask), and writes which eye that was; a second pass takes that eye's
 * overlay and glass share. Where no eye's los reaches, 1 (Foundry's own vision decides: it hides that anyway). One
 * eye: painted straight in, as before.
 * 0.35.0 (the user: with two tokens selected, no vision blocking at all): 0.29.0 wrote the los into the mask's
 * alpha with custom blend modes on a Graphics; Foundry's own batch renderer drew it as a plain fill, painting every
 * mask white (all seen). Now only plain drawing and shaders: the los on its own texture, at most 8 textures a pass.
 */
const COMBINE_VERT = `
attribute vec2 aVertexPosition; attribute vec2 aUvs;
uniform mat3 projectionMatrix; uniform mat3 translationMatrix;
varying vec2 vUv;
void main() { vUv = aUvs; gl_Position = vec4((projectionMatrix * translationMatrix * vec3(aVertexPosition, 1.0)).xy, 0.0, 1.0); }`;
// Pass 1: uOut 0, the best mask; uOut 1, which eye (k + 1) / 4, 0 for none.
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
// 0.59.0 (the user: two tokens, the view still through the last one's mural): where both eyes see a texel, the one
// that sees it clearest wins, not the first: each mask carries its overlay's clearest channel in green (CLARITY_FRAG),
// the pick scores seen + half that. (The old build's masks are grey, green = red: the same order as before.)
const CLARITY_FRAG = `
precision mediump float;
varying vec2 vUv;
uniform sampler2D uM; uniform sampler2D uO;
void main() { float v = texture2D(uM, vUv).r; vec3 o = texture2D(uO, vUv).rgb; gl_FragColor = vec4(v, max(o.r, max(o.g, o.b)), v, 1.0); }`;
// Pass 2: the chosen eye's value (overlay or glass share), 1 where none.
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

const eyePool = [];   // [{ m, o, g, l }] render textures per eye
const combine = { pick: null, take: null, los: null, pickRt: null, clarity: null };

function poolRt(i, k, layout) {
  const e = (eyePool[i] ??= {});
  let rt = e[k];
  if (!rt || rt.destroyed) rt = e[k] = PIXI.RenderTexture.create({ width: layout.tw, height: layout.th, resolution: 1 });
  else if (rt.width !== layout.tw || rt.height !== layout.th) rt.resize(layout.tw, layout.th);
  return rt;
}

/** An eye's line of sight into `rt`: white where its vision's los polygon reaches, black elsewhere (none known: everywhere). */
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

/** Pass 1 into `target` (the best mask) and the pick texture (which eye). */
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

/** Pass 2: the picked eye's `values` (overlays or glass shares) into `target`. */
function takeInto(target, values, layout, renderer) {
  if (!combine.take || combine.take.destroyed) combine.take = quad(TAKE_FRAG, {});
  const u = combine.take.shader.uniforms;
  u.uPick = combine.pickRt;
  for (let k = 0; k < 4; k++) u[`uV${k}`] = values[k] ?? values[0];
  drawQuad(combine.take, target, layout, renderer);
}

/**
 * Paint what the plan asks into `out` ({ rt, ort?, grt? }): one eye straight in; several, each on its own and then
 * combined (above).
 */
/*
 * 0.49.0 (the user: the mural's outline needs Foundry's soft edge, to meet a plain wall's, but the alpha inside it
 * (between the lead and the panes) came out eroded and blurred): the soft edge on the outline only. The mask is drawn
 * twice: as the image has it (A, sharp) and as if the mural were solid (B, its outline alone); B's hidden share is
 * blurred (0.49.1: our own Gaussian, below); the mask hides A × blurred B. Deep inside the outline, B hides all: A as it is,
 * sharp; at the outline, soft as a plain wall's; outside, nothing.
 */
const SOFT_FRAG = `
precision mediump float;
varying vec2 vUv;
uniform sampler2D uA; uniform sampler2D uS; uniform sampler2D uB;
void main() {
  vec4 a = texture2D(uA, vUv), s = texture2D(uS, vUv);
  float hA = a.a * (1.0 - a.r), hS = s.a * (1.0 - s.r), hB = texture2D(uB, vUv).r;
  // The blurred outline, less what the image lets be seen inside it (sharp): its soft edge reaches out past the
  // wall as Foundry's does, and the holes inside keep their own edges.
  float v = 1.0 - clamp(hB - (hS - hA), 0.0, 1.0);
  gl_FragColor = vec4(v, v, v, 1.0);
}`;
/** The items as if each mural were solid where it stands (its outline): alpha 1 everywhere, Fill solid. */
const solidItems = items => items.map(it => ({ ...it, mural: { ...it.mural, look: { ...(it.mural?.look ?? {}), alphaLift: 1, alphaGain: 1, alphaInvert: false, alphaGamma: 1, sightDensity: 1, fillOpacity: 1 } } }));
const soft = { gauss: null, mesh: null, decode: null, solid: null, paint: null };

/*
 * 0.49.1 (the user's look at 0.49.0: the lead's core no longer black, a gap between the outline and its soft edge,
 * the dark glow round the panes only a little less): Foundry's blur filter, drawn into a texture of our own, didn't
 * give the plain blur this needs. Our own instead: a Gaussian, two passes (across, then down), of what the solid
 * mural hides, as wide as the filter the eye shadow had on screen (0.43.0's half share of Foundry's strength, which
 * the user found right round the wall): PIXI's blur of strength s in p passes spreads by sigma s * sqrt(1.056 / p).
 */
/** 0.50.0: the light's mask as the light shader reads it (mural-render.js injectMural): colour ÷ alpha, darkness 1. */
const LIGHT_DECODE_FRAG = `
precision mediump float;
varying vec2 vUv;
uniform sampler2D uL;
void main() {
  vec4 m = texture2D(uL, vUv);
  vec3 t = m.a > 1e-4 ? clamp(m.rgb / m.a, 0.0, 1.0) : vec3(0.0);
  gl_FragColor = vec4(t, 1.0);
}`;
/** 0.77.0: the paint pass decoded: what it "stopped" (1 − t) is the paint, added to the view. */
const PAINT_DECODE_FRAG = `
precision mediump float;
varying vec2 vUv;
uniform sampler2D uL;
void main() {
  vec4 m = texture2D(uL, vUv);
  vec3 t = m.a > 1e-4 ? clamp(m.rgb / m.a, 0.0, 1.0) : vec3(1.0);
  gl_FragColor = vec4(vec3(1.0) - t, 1.0);
}`;
/** 0.51.0: what passes below this (0–1) is solid: hidden. Lead and Fill at 1 pass 0; the glass lab's densest pane 0.15. */
export const SOLID_CUT = 0.05;
/** 0.60.0: the eye's points when it has a size (the rebuild: the eye as a bulb). */
export const EYE_SAMPLES = 8;
/** 0.61.0: the eye as a bulb near the wall (0.60.0) off: a point eye. */
export const EYE_AS_BULB = false;
/** 0.60.0: what a token needs to see to be seen: the rebuild's solid cut, else SIGHT's Limited (the old build). */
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
/** The rebuild (0.50.0 on): the client setting "Sight shadow" (new / current); the new one unless set to current. */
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

/** The soft outline (above) into `target`, from the sharp mask `a` and the solid one `b`; sigma in texels. */
function softOutline(target, a, b, layout, renderer, sigma) {
  const gx = poolRt(0, "gx", layout), bh = poolRt(0, "bh", layout);
  if (!soft.gauss || soft.gauss.destroyed) soft.gauss = quad(GAUSS_FRAG, { uT: b, uStep: new Float32Array([0, 0]), uSigma: 1, uFirst: 1 });
  // At most GAUSS_TAPS taps a side over 3 sigma: a tap a texel while it fits, wider apart past that (in sigma's units,
  // so the weights stay a Gaussian).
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

/** The outline's blur as a Gaussian's sigma in screen px (0.49.1, above), or 0 without Foundry's blur. */
function outlineBlurPx() {
  const B = canvas?.blur;
  if (!B?.enabled || !(Number(B.strength) > 0)) return 0;
  // 0.55.0, the rebuild: as wide as Foundry's own blur on its vision mask (its AlphaBlurFilter: blur in screen px,
  // spread over canvas.blur.passes passes of a 7-tap kernel, sigma blur × sqrt(1.076 / passes)), so the mural's
  // outline meets a plain wall's edge. Without that filter, Foundry's strength at the zoom.
  if (newBuild()) {
    const f = (canvas.masks?.vision?.filters ?? []).find(x => Number(x?.blur) > 0);
    const px = f ? Number(f.blur) : Number(B.strength) * (canvas.stage?.scale?.x ?? 1);
    return px * (Number(debugFlags.outline) || EYE_OUTLINE_MATCH) * Math.sqrt(1.076 / Math.max(1, Number(B.passes) || 2));
  }
  const passes = Math.max(1, Number(B.passes) || 2);
  return Number(B.strength) * EYE_BLUR_SHARE * Math.sqrt(1.056 / passes);
}
/** The same in the mask's texels. */
const outlineBlur = layout => outlineBlurPx() / Math.max(1e-3, layout.texel * (canvas.stage?.scale?.x ?? 1));

/** The rebuild (0.50.0–0.57.0, steps 1–4) for one eye: its overlay into `ort` (if any) and its mask into `rt`;
 *  pool slot `n` (0.58.0: one per eye, several eyes combined after). */
function newEyeInto(P, o, rig, items, rt, ort, layout, renderer, fogOnly, n = 0, prt = null) {
  // 0.50.0, the rebuild, step 1 (the user, 12-15: "an eye shadow that is exactly the same as a light shadow (bulb
  // size 0.0)"): the light's own drawing from the eyes, a point bulb, decoded as the light shader decodes it
  // (colour ÷ alpha), multiplies the view.
  // 0.60.0: the eye's size near the wall back (eyeSizeAt, EWH's lean fade): the eye is the bulb, as a light's is (a
  // disc of that size, EYE_SAMPLES points), so up close what passes is averaged over it and a thin bar is seen past.
  // 0.61.0 (the user: the averaged eye looked like an error up close, and the lead went see-through while the panes
  // stayed: the panes looked more solid than the lead): a point eye again, always (EYE_AS_BULB off); EWH's lean is
  // what moves the eye near a wall.
  const it = items.map(i => ({ ...i, eyeSize: 0, rig: EYE_AS_BULB && i.eyeSize > 0 && i.rig ? { ...i.rig, bulb: i.eyeSize / 2 } : i.rig }));
  const ls = it.some(i => i.rig?.bulb > 0) ? EYE_SAMPLES : 1;
  // Step 2 (0.51.0): hidden only where the mural is solid: the same drawing with the colour taken out (0.75.0: Gain 0,
  // Lift 0: black, so no tint (0.76.0) and what passes is 1 − density, Fill and Thickness as the light has them), cut
  // sharply at SOLID_CUT. Lead and a solid Fill hide; every pane, however dense or dark, is seen.
  const pl = poolRt(n, "pl", layout);
  const plain = it.map(i => ({ ...i, mural: { ...i.mural, look: { ...(i.mural?.look ?? {}), colourGain: 0, colourGamma: 1, colourLift: 0, colourInvert: false, saturation: 1, tint: "#ffffff" } } }));
  P.paint(pl, layout, rig, plain, { ...o, grey: false, eyeSize: 0, lightSamples: ls, sharp: true });
  // 0.77.0 (the user: sight as a painted sheet): what's behind the mural shows through by 1 − density, uncoloured
  // (the overlay: the plain drawing, decoded), and the mural's own colour is painted over it by its density (the paint
  // pass, added after). Lift 1 an all-white sheet; Sight tint how much paint (0: only darker). Was (0.50.0): the
  // light's drawing from the eyes, multiplied in.
  if (ort) {
    if (!soft.decode || soft.decode.destroyed) soft.decode = quad(LIGHT_DECODE_FRAG, {});
    soft.decode.shader.uniforms.uL = pl;
    drawQuad(soft.decode, ort, layout, renderer);
  }
  if (prt) {
    const pt = poolRt(n, "pt", layout);
    P.paint(pt, layout, rig, it, { ...o, grey: false, eyeSize: 0, lightSamples: ls, sharp: true, paint: true });
    if (!soft.paint || soft.paint.destroyed) soft.paint = quad(PAINT_DECODE_FRAG, {});
    soft.paint.shader.uniforms.uL = pt;
    drawQuad(soft.paint, prt, layout, renderer);
  }
  if (!soft.solid || soft.solid.destroyed) soft.solid = quad(SOLID_FRAG, {});
  // Step 3 (0.55.0): the soft edge on the mural's outline only, as wide as Foundry's own on its walls (its blur
  // on the vision mask, which no longer touches ours since 0.54.0): the same cut drawn for the mural as if solid
  // (its outline), blurred, less what the image lets be seen inside it, sharp (0.49.1's softOutline).
  // Step 4 (0.57.0): the fog records the same cut, sharp (Foundry softens what it records itself): seen through
  // every pane, not behind the lead or a solid Fill.
  const sig = debugFlags.soft !== false && !fogOnly ? outlineBlur(layout) : 0;
  if (sig > 0) {
    const A = poolRt(n, "sa", layout), Bs = poolRt(n, "sb", layout), pl2 = poolRt(n, "pl2", layout);
    soft.solid.shader.uniforms.uL = pl;
    drawQuad(soft.solid, A, layout, renderer);
    P.paint(pl2, layout, rig, solidItems(plain), { ...o, grey: false, eyeSize: 0, lightSamples: ls, sharp: true });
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
  out.noMask = false;
  out.paintDone = false;
  if ((out.soft || out.fog) && newBuild()) {
    // 0.58.0: several eyes too: each eye's own drawing, then the one that sees most (pickInto, takeInto), as before.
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
      if (out.prt && A.length) takeInto(out.prt, A, layout, renderer);   // 0.77.0: the same eye's paint
    }
    out.paintDone = !!out.prt;
    out.softDone = true;   // multiplied in unfiltered: its soft outline drawn in already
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
    if (out.grt) P.paint(out.grt, layout, p.rig, it, { ...o, grey: "glass" });
    return;
  }
  const M = [], L = [], O = [], G = [];
  p.eyes.forEach(({ er, items }, i) => {
    const m = poolRt(i, "m", layout);
    P.paint(m, layout, er.rig, items, { ...o, grey: true });
    M.push(m);
    const l = poolRt(i, "l", layout);
    losInto(l, er, layout, renderer);
    L.push(l);
    if (out.ort) { const t = poolRt(i, "o", layout); P.paint(t, layout, er.rig, items, { ...o, grey: "overlay" }); O.push(t); }
    if (out.grt) { const t = poolRt(i, "g", layout); P.paint(t, layout, er.rig, items, { ...o, grey: "glass" }); G.push(t); }
  });
  pickInto(out.rt, M, L, layout, renderer);
  if (out.ort) takeInto(out.ort, O, layout, renderer);
  if (out.grt) takeInto(out.grt, G, layout, renderer);
}

/** Bring the eye shadow up to date (each frame, before the canvas renders; cheap when nothing changed). */
export function update() {
  try {
    // Running or not decides whether murals' flat sight pieces stand (mural-sight.js): tell it when that changes.
    const tu = timing.on ? performance.now() : 0;
    const act = active();
    if (act !== state.active) { state.active = act; try { deps.onActiveChange?.(act); } catch (err) { console.error(`${MODULE_ID} | eye shadow`, err); } }
    let p = act ? plan() : null;
    if (p && !p.items) p = null;   // only images still loading
    if (timing.on) timing.plan.push(performance.now() - tu);
    const mask = visionMask();
    if (!p || !mask) {
      if (!mask && deps?.enabled?.() !== false && eyeRig()) stats.noMask++;
      if (timing.on) timing.update.push(performance.now() - tu);
      setDoors(act ? coveredIds() : null, act ? eyeTokens() : null);
      return off();
    }
    let redraw = p.key !== state.key || !state.rt || state.rt.destroyed;
    // The probe: a redraw every frame (or `every` ms), as a moving door's pieces would ask.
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
      // Four samples a texel (0.15.15) only where a texel is coarser than a screen px (the GPU's limit reached): at one
      // screen px a texel's staircase is too fine to see, and four samples there would cost four times (0.15.16).
      const ss = layout.texel * (canvas.stage?.scale?.x ?? 1) > 1.01;
      // 0.20.0: the overlay, over the same rect (same layout and samples, so its edges meet the mask's).
      if (!state.ort || state.ort.destroyed) state.ort = PIXI.RenderTexture.create({ width: layout.tw, height: layout.th, resolution: 1 });
      else if (state.ort.width !== layout.tw || state.ort.height !== layout.th) state.ort.resize(layout.tw, layout.th);
      // 0.77.0: the paint, over the same rect (the rebuild only; the old build leaves it unpainted).
      if (!state.prt || state.prt.destroyed) state.prt = PIXI.RenderTexture.create({ width: layout.tw, height: layout.th, resolution: 1 });
      else if (state.prt.width !== layout.tw || state.prt.height !== layout.th) state.prt.resize(layout.tw, layout.th);
      try {
        // 0.24.0: the glass share seen, only while a Bars-are-glass mural has Frost or Ripple (one more pass).
        if (p.glassView) {
          if (!state.grt || state.grt.destroyed) state.grt = PIXI.RenderTexture.create({ width: layout.tw, height: layout.th, resolution: 1 });
          else if (state.grt.width !== layout.tw || state.grt.height !== layout.th) state.grt.resize(layout.tw, layout.th);
        }
        // 0.29.0: every eye's (paintEyes).
        const out = { rt: state.rt, ort: state.ort, prt: state.prt, grt: p.glassView ? state.grt : null, soft: true };
        paintEyes(p, layout, ss, out, renderer);
        state.paintOn = out.paintDone;   // 0.77.0
        state.softDone = out.softDone;   // 0.49.0: the outline already soft (no blur on the sprite)
        state.noMask = out.noMask;       // 0.50.0: the rebuild's step 1 hides nothing
        state.glassOn = !!p.glassView;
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

/* -------------------------------------------- */
/*  Image bars: Slow Doors' doors (0.15.5)      */
/* -------------------------------------------- */

/** The doors the eye shadow drew this frame, and whose eyes it drew them from. */
const doors = { ids: new Set(), viewer: null, announced: new Set() };

/** What's covered changed (doors in or out, or another token's eyes): Slow Doors refreshes perception. */
function setDoors(ids, viewer) {
  const next = new Set(ids ?? []), was = doors.ids;
  const changed = new Set();
  // 0.29.0: `viewer` is the eyes' tokens (a list): the same eyes if the same tokens, in order.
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
  // 0.21.0 (the user: after a reload a mural door blocked the whole view until it was opened or a value changed):
  // the first time a door comes under the eye shadow after the canvas is drawn, tell the other modules what a value
  // change tells them (deps.doorsCovered: glassChanged / doorLightChanged, so Slow Doors reads the door again) and
  // ask for one vision refresh. Once per door per canvas; later changes are doorSightChanged's as before.
  if (fresh.length) {
    stats.doorsAnnounced += fresh.length;
    try { deps.doorsCovered?.(fresh); } catch (err) { console.error(`${MODULE_ID} | doorsCovered`, err); }
    try { canvas?.perception?.update?.({ initializeVision: true, refreshVision: true }); } catch { /* no canvas */ }
  }
}

/** A sight sweep's source (a Token, its vision source, its document) as a TokenDocument, or null. */
function tokenDocOf(v) {
  if (!v) return null;
  if (v.documentName === "Token") return v;
  if (v.document?.documentName === "Token") return v.document;
  if (v.object) return tokenDocOf(v.object);
  return null;
}

/**
 * For Slow Doors (1.47.20): is the eye shadow drawing this door now, from this viewer's eyes? True only for the
 * token the eye shadow is drawn from (another vision source on this client keeps Slow Doors' flat bars), while the
 * setting is on, there's a vision mask, the door's image is loaded and its pieces were in this frame's eye shadow.
 * Cheap (a Set lookup); never keep the answer.
 */
export function coversDoorSight(wall, viewer) {
  const id = typeof wall === "string" ? wall : wall?.document?.id ?? wall?.id;
  if (!id || !viewer || !deps || state.failed || !active()) return false;
  // 0.29.0: any of the eyes' tokens (each has its own eye shadow in the mask).
  if (!eyeTokens().some(t => sameToken(viewer, t))) return false;
  return coveredNow(id);
}

/**
 * Is this door in the eye shadow as it will be drawn for this frame (0.15.8)? Worked out when asked, from the door's
 * murals as they stand now, not from a list filled by the last update (Slow Doors' probe: read between updates, the
 * answer flickered while a door opened). The frame's drawing follows them: update() runs again just before the
 * canvas renders (prerender), after every edge change of the frame.
 */
function coveredNow(id) {
  for (const { e, src } of sightMurals()) {
    // 0.15.14 (the user: with the door open its lintel's shadow was darker and crisp, shut lighter and soft): the
    // wall round the doorway counts too. Open, the leaf gone, murals still draws the lintel, so the answer stays
    // true and EWH (0.5.2) leaves Slow Doors' lintel edges to it, instead of stacking its own strip on ours.
    if (!isDoor(e.doc) || (e.wall ?? e.doc?.id) !== id) continue;
    if (deps.imageFor(src, EYE_IMAGE)?.texture) return piecesMapped(e.doc);
  }
  return false;
}

/** The tokens the eye shadow is drawn from now (0.29.0: several). */
function eyeTokens() {
  return eyeRigs().map(er => er.token).filter(Boolean);
}

/** Every door coveredNow says yes to (for doorSightChanged). */
function coveredIds() {
  const out = new Set();
  for (const { e, src } of sightMurals()) if (isDoor(e.doc) && deps.imageFor(src, EYE_IMAGE)?.texture && piecesMapped(e.doc)) out.add(e.wall ?? e.doc?.id);
  return out;
}

/** The eyes' token itself, its vision source (.object) or its document; else the same token by id. */
function sameToken(viewer, t) {
  const d = t.document ?? null;
  if (viewer === t || viewer.object === t || (d && (viewer === d || viewer.document === d || viewer.object?.document === d))) return true;
  const a = tokenDocOf(viewer);
  return !!a && d?.id != null && a.id === d.id;
}

/**
 * Foundry's vision mask, hooked (0.15.9): whenever Foundry renders it (in the frame's render or on its own during a
 * vision refresh), our sprite is in it, last and showing. No drawing here (the eye shadow is drawn before: on the
 * ticker, on edgesChanged and on prerender); this only makes sure a rebuild of the mask's children can't leave it out.
 */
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
        sp.visible = debugFlags.mask !== false && !state.noMask;
        probe.maskWithSprite++;
        // 0.54.0 (found live in the user's Foundry: CanvasVisionMask carries Foundry's AlphaBlurFilter on the whole
        // container, so our sprite, a child, was blurred with Foundry's sight: the lead's grey core, the dark glow
        // round the panes and the hole, the soft rims): with the rebuild, the sprite sits out Foundry's filtered pass
        // (renderable off: its transform still kept up to date as a child) and is drawn into the mask's texture
        // straight after, unfiltered, the renderer's target put back as it was.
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

/* -------------------------------------------- */
/*  A probe for moving doors (0.15.9)           */
/* -------------------------------------------- */

const probe = { on: false, id: null, rows: [], last: "", t0: 0, maskRenders: 0, maskWithSprite: 0, draws: 0 };

/** One frame of the probe, just before the canvas renders: kept only when something in it changed. */
function probeRow() {
  const id = probe.id, doc = canvas?.scene?.walls?.get?.(id);
  let got = null;
  try { got = game.modules?.get?.("slow-doors")?.api?.doorPieces?.(doc) ?? null; } catch { got = null; }
  const p = plan(), leaves = (p?.items ?? []).filter(i => i.door && i.wall === id).map(i => i.mural);
  const r = v => Math.round(v);
  const row = {
    sd: got ? { state: got.state, open: Math.round((Number(got.open) || 0) * 100) / 100, live: !!got.live, doorway: got.doorway ?? null, pieces: (got.pieces ?? []).map(q => [...(q.segment ?? []).map(r), ...(q.u ?? []), q.bottom ?? null, q.top ?? null]) } : null,
    // Each drawn piece: a, b, u0, u1, its bottom and top (ft), and "solid" for the wall round the doorway (0.15.10).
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

/**
 * Probe a door while it moves (0.15.9, for Slow Doors): each frame just before the render, what Slow Doors' doorPieces
 * says, the leaves the eye shadow drew, whether that drawing is current, coversDoorSight, whether our sprite is in
 * Foundry's vision mask, and how often Foundry rendered that mask (and with our sprite in it). Rows only on change.
 */
export async function probeDoor(wallId, { seconds = 6 } = {}) {
  Object.assign(probe, { on: true, id: wallId, rows: [], last: "", t0: performance.now(), maskRenders: 0, maskWithSprite: 0, draws: stats.draws });
  hookMask();
  await new Promise(res => setTimeout(res, seconds * 1000));
  probe.on = false;
  const out = { wall: wallId, rows: probe.rows, stats: { prerender: stats.prerender, edgeRedraws: stats.edgeRedraws, reattached: stats.reattached, error: stats.error } };
  console.log(`${MODULE_ID} | door probe ${JSON.stringify(out)}`);
  return out;
}

/** The mask's sprite, the last thing drawn in Foundry's vision mask, over its rect in the world. */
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
  // Foundry's own vision blur on it too (0.15.18), else multiplied in as it is.
  const f = state.softDone || debugFlags.soft === false ? null : eyeFilters(renderer);
  sp.filters = f;
  sp.blendMode = f ? PIXI.BLEND_MODES.NORMAL : multiplyBlend(renderer);
  sp.visible = debugFlags.mask !== false && !state.noMask;
  // Last child: Foundry may add or rebuild its own after ours.
  if (sp.parent !== mask || mask.children[mask.children.length - 1] !== sp) { mask.addChild(sp); stats.attached++; if ("renderDirty" in mask) mask.renderDirty = true; }
  attachOverlay(renderer);
  state.on = true;
}

/*
 * The overlay (0.20.0, the user: "there should be more levels of transparency"; "it should be irrelevant to the light in
 * the scene since it is sight"). Foundry's vision mask is read by its lighting and by its fog, so a grey in it was no
 * share of the view: a pane letting a third by came out near black, and darker the darker the scene. Foundry's mask
 * now gets only seen or not (the Limited cut); this sprite multiplies the finished picture, beyond the murals, by what
 * each pane lets by in its colour (step 2: the view through stained glass is tinted pane by pane), and is 1 where the
 * mask hides (Foundry's fog shows there as it would). 0.21.0: the environment group's last child (under the fog and the
 * interface: walls, doors, borders, rulers stay as they are); before, above the canvas groups, below the interface.
 */
function overlayPlace() {
  // 0.21.0 (the user, v14: the overlay tinted wall lines, doors, drawings and icons, and a wedge past the window's
  // end): the last thing in Foundry's environment group (the map, tokens and lighting), so under its fog and its
  // interface. Foundry's own sight then hides what plain walls hide, whatever the overlay holds there (it can't see
  // them: the wedge was the dark behind the next wall, tinted), and explored fog is no longer dimmed by it.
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

/*
 * 0.56.0 (the user: tell our shadow apart from the edge of Foundry's vision and the fog): `api.eyeDebug({ pink: true })`
 * lays what our mask hides in pink over everything (above the fog, under the interface's buttons), so whatever is
 * dark without pink is Foundry's (its walls, its vision's edge, its fog), and pink is ours.
 */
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

/**
 * 0.77.0: the paint sprite, added (ADD) right after the overlay: the view = what's behind × the overlay + the paint.
 * In the same place, so Foundry's fog and interface come after it as after the overlay.
 */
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
  if (z !== null) o.zIndex = z;   // a parent sorting by zIndex: last in the environment, else just under the interface
  if (place.last) {
    // The environment's last child: reinsert only when something came after it.
    // (0.77.0: the paint sprite may follow it.)
    const kids = parent.children, n = kids.length;
    if (o.parent !== parent || !(kids[n - 1] === o || (kids[n - 1] === state.paint && kids[n - 2] === o))) {
      if (o.parent) o.parent.removeChild(o);
      parent.addChild(o);
      stats.overlayAttached = (stats.overlayAttached ?? 0) + 1;
    }
    return;
  }
  // Right before the interface (or the transition overlay): reinsert only when it isn't there already.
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

/*
 * Foundry's vision blur (0.15.18, the user: "a visible transition point" where a mural's eye shadow runs on from
 * Foundry's own sight edge, at any zoom). Foundry softens its vision shapes with canvas.blur's filter before they
 * reach its vision mask; our sprite, added to that mask afterwards, wasn't: crisp beside soft, the dark reaching a
 * blur's width further. Now it's blurred by the same filter (canvas.createBlurFilter, which Foundry keeps at its
 * strength as the zoom changes). Blurred as what it hides (1 − seen), so the filter's transparent padding hides
 * nothing; the last pass then darkens the mask by it: mask × (1 − hidden).
 */
const INVERT_FRAG = `
varying vec2 vTextureCoord;
uniform sampler2D uSampler;
void main() { vec4 c = texture2D(uSampler, vTextureCoord); float h = c.a * (1.0 - c.r); gl_FragColor = vec4(h, h, h, h); }`;
const blurState = { invert: null, blur: null, out: null, strength: null, full: null };
/** 0.43.0: the share of Foundry's vision blur the eye mask takes. */
export const EYE_BLUR_SHARE = 0.5;
/** 0.55.0: the rebuild's outline blur × this (1: Foundry's own width; tuned against a plain wall's edge live). */
export const EYE_OUTLINE_MATCH = 1;

function eyeFilters(renderer) {
  const B = canvas?.blur;
  if (!B?.enabled || typeof canvas.createBlurFilter !== "function" || !(Number(B.strength) > 0)) return null;
  try {
    blurState.invert ??= new PIXI.Filter(undefined, INVERT_FRAG);
    // 0.43.0 (the user: a dark glow inside each pane's patch, and in fog the panes grey inside a dark outline): a
    // pane's patch is small, and the soft edge, drawn over unexplored black, rings each one. Half Foundry's blur:
    // still no hard step where it meets Foundry's own sight edge (0.15.18), half the ring.
    if (!blurState.blur || blurState.blur.destroyed) blurState.blur = canvas.createBlurFilter(B.strength * EYE_BLUR_SHARE);
    if (!blurState.out) { blurState.out = new PIXI.Filter(); blurState.out.blendMode = hiddenBlend(renderer); }
    // Foundry sets its blur filters back to its own strength as the zoom changes: ours, half of it, each time.
    const want = Number(B.strength) * EYE_BLUR_SHARE;
    if ("blur" in blurState.blur && blurState.blur.blur !== want) blurState.blur.blur = want;
    stats.blur = want;
    return [blurState.invert, blurState.blur, blurState.out];
  } catch (err) { stats.error = String(err); return null; }
}

/** dst × (1 − src), colour and alpha alike: what a sprite hides, taken out of the mask. */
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
  if (state.paint && !state.paint.destroyed) state.paint.visible = false;   // 0.77.0
  if (state.sprite && !state.sprite.destroyed && state.sprite.visible) {
    state.sprite.visible = false;
    const m = state.sprite.parent;
    if (m && "renderDirty" in m) m.renderDirty = true;
  }
  state.on = false;
  state.glassOn = false;
  state.key = null;
}

/* -------------------------------------------- */
/*  Fog of war (0.15.3)                         */
/* -------------------------------------------- */

/*
 * The user (0.15.2): fog of war didn't follow the eye shadow. The eye shadow darkens Foundry's vision mask (what's
 * visible now), but fog exploration is committed from Foundry's own vision container (its sight shapes), and while
 * the eye shadow runs a mural wall has no flat pieces there: the floor the image hides was marked explored.
 * So while Foundry commits fog (FogManager#commit), the vision container gets the eye mask as its last child, and
 * a filter of its own so that mask darkens only the vision being committed, never what's already explored. The
 * mask scales colour and alpha alike (dst × g, below), so the vision lands on the exploration as
 * src + dst × (1 − src alpha): fog only ever gains what the eyes really saw. With no vision container, or a commit
 * that doesn't draw it, nothing changes (stats: fogCommits, fogApplied: commits that drew the mask).
 */
const FOG_VERT = `
attribute vec2 aVertexPosition; attribute vec2 aUvs;
uniform mat3 projectionMatrix; uniform mat3 translationMatrix;
varying vec2 vUv;
void main() { vUv = aUvs; gl_Position = vec4((projectionMatrix * translationMatrix * vec3(aVertexPosition, 1.0)).xy, 0.0, 1.0); }`;
// 0.15.11 (the user: a lintel at Fill Opacity 0.9 vanished from a raised token's view while a door moved): what fog
// records is seen or not, by the same cut as a token (SIGHT.limited), not the eye shadow's share. A 10 % share added
// up commit by commit (src + dst × (1 − src), 30 a second while a door moves) to fully explored within frames.
/*
 * 0.42.0 grew the fog's seen patches by Foundry's softening (2–24 px); 0.43.0 (the user: then the lead's parts of the
 * fog came out blobby, half explored) took it out again: the outline was the live view's soft edge, not the fog's.
 */
const FOG_FRAG = `
precision mediump float;
varying vec2 vUv; uniform sampler2D uMask; uniform float uCut;
void main() { float g = texture2D(uMask, vUv).r; gl_FragColor = vec4(smoothstep(uCut - 0.03, uCut + 0.03, g)); }`;

/** A blend scaling everything drawn under it (colour and alpha) by the source's alpha. */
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

/**
 * The fog's own copy of the eye mask (0.15.4), over the whole vision being committed. The user saw dim (explored)
 * slices the image hid, and black slivers fanning out where it didn't: Foundry commits fog when vision changes,
 * which came before our ticker had moved the eye shadow (a frame behind the token; right after a fog reset or a
 * redraw, not drawn at all), and the on-screen mask covers only the view and a margin, while fog takes the whole
 * vision. So the commit draws its own mask, now, for the eyes as they are and over the vision's bounds.
 */
/**
 * 0.73.0 (the user, choosing among the fog options: frosted glass past the Frost threshold explores nothing behind
 * it): for the fog only, where Frost × the texel's density is above the threshold (Frost hides tokens above), the
 * mural counts as solid, as Frost's look weighs it (0.72.0): a hole still explores, a dense pane not. Done with the
 * alpha grade: a Lift L such that density c = threshold ÷ Frost lands just past the solid cut (0.99: 1 % passes).
 */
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
  if (!p0?.items) return p0;   // null, or only images still loading ({ pending })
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

/** The fog's mask as a mesh over its rect in the world (grey into alpha), for the commit. */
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

/**
 * FogManager#commit, wrapped: Foundry's vision with the eye mask in it, for this commit only.
 * 0.17.2 (EWH's report): Foundry's commit is called exactly once on every path, never skipped. 0.15.4 returned
 * without it while an image loaded, and libWrapper unregistered the wrapper (from inside EWH's own wrapper on
 * refreshVisibility, which then failed). The setup and the clean-up can fail on their own; the commit runs anyway.
 */
function commitWithEye(wrapped, ...args) {
  const vision = canvas?.visibility?.vision;
  let node = null, before, set = false;
  try {
    const p = debugFlags.fog !== false && active() && typeof vision?.addChild === "function" ? fogMask() : null;
    const F = PIXI.AlphaFilter ?? PIXI.filters?.AlphaFilter;
    // A mural that should hide part of this vision has its image still loading: this commit records nothing (the
    // vision faded out for it), rather than what the mural will hide; Foundry commits again as vision changes.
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

/* -------------------------------------------- */
/*  Tokens (0.14.1)                             */
/* -------------------------------------------- */

/**
 * Of the light let through, how much sight gets by from the eyes at height `ez` (px) to `p` (x, y, z px): the product
 * over murals, each from its own lean point (0.21.1: `eye` on each item, EWH's leanPoint, else the eye's x, y).
 */
function sightBetween(ez, p, list, side = 0, up = 0) {
  let t = 1;
  for (const { m, read, eye, r = 0 } of list) {
    // 0.28.0: (up, side) a point of the eye's disc as a share of its radius here (EYE_FADE: per mural).
    const sd = side * r, ezm = ez + up * r;
    // The ray runs from the lower point (a lamp's floor) up to the higher (the lamp): symmetric, so either way round.
    // 0.24.0: the eye moved `side` px across the line of sight (0.25.0: a point of its disc, EYE_RADIUS).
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

/**
 * How much of the eye sees p (0.25.0; 0.27.0: its clearest part, as the shader): the light between them from thirteen
 * points of the eye's disc (EYE_RADIUS: its middle, six half way out, six at its rim), the most any lets by.
 */
const EYE_POINTS = [[0, 0], ...[0, 1, 2, 3, 4, 5].map(k => [Math.sin(k * Math.PI / 3) * 0.5, Math.cos(k * Math.PI / 3) * 0.5]),
  ...[0, 1, 2, 3, 4, 5].map(k => [Math.sin((k + 0.5) * Math.PI / 3), Math.cos((k + 0.5) * Math.PI / 3)])];
const eyeSees = (ez, p, list) => {
  let best = 0;
  for (const [j, i] of EYE_POINTS) { best = Math.max(best, sightBetween(ez, p, list, i, j)); if (best >= 1) break; }
  return best;
};
const seenFrom = (ez, p, list) => eyeSees(ez, p, list) >= seenCut();   // 0.60.0: the rebuild's cut with New

/** Does the segment lo → hi cross the mural's wall in plan (with its thickness)? A cheap test before the sums. */
function crossesInPlan(m, a, b) {
  const da = (a.x - m.ax) * m.nx + (a.y - m.ay) * m.ny, db = (b.x - m.ax) * m.nx + (b.y - m.ay) * m.ny;
  if (Math.min(da, db) > m.half || Math.max(da, db) < -m.half) return false;
  const ua = (a.x - m.ax) * m.ex + (a.y - m.ay) * m.ey, ub = (b.x - m.ax) * m.ex + (b.y - m.ay) * m.ey;
  return Math.max(ua, ub) >= -1 && Math.min(ua, ub) <= m.len + 1;
}

/**
 * Is this token hidden from the viewer by murals, in 3D? Every line from the eyes to it blocked: its feet, middle and
 * head (Wall Height's token height, else its size), at its middle and a third of its width either side, across the
 * view. False when it can't be told (no viewer, the viewer itself, nothing in the way).
 */
export function hidesToken(token) {
  if (!deps || !active() || !token) return false;
  const ers = eyeRigs();
  // One of the eyes itself: never hidden (it's where they look from).
  if (!ers.length || ers.some(er => er.token === token)) return false;
  const k = deps.pxPerUnit(), d = token.document ?? {};
  const size = canvas.dimensions?.size ?? 100;
  const c = token.center ?? { x: (Number(d.x) || 0) + (Number(d.width) || 1) * size / 2, y: (Number(d.y) || 0) + (Number(d.height) || 1) * size / 2 };
  const th = Number(d.flags?.["wall-height"]?.tokenHeight);
  const h = (th > 0 ? th : Math.max(Number(d.width) || 1, Number(d.height) || 1) * gridDist()) * k;
  const z0 = (Number(d.elevation) || 0) * k;
  const murals = [];
  for (const { e, src } of sightMurals()) {
    const px = pixelsFor(src);
    if (!px) return false;   // its image not read yet: Foundry's answer stands
    murals.push({ e, read: pixelReader(px) });
  }
  if (!murals.length) return false;
  // 0.29.0: hidden only if every eye whose line of sight reaches it is blocked (an eye that can't see it at all for
  // plain walls doesn't count; none reaches it: Foundry hides it anyway, or something else shows it: leave it).
  // 0.71.0 (the user: too blurry to target): murals frosted past the world's Frost threshold; a line through one
  // doesn't see the token.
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
    const list = murals.map(({ e, read }) => ({ m: forSight(e.face ? faceLight(e.mural, er.rig) : e.mural), read, eye: leanOf(er, e.doc), r: eyeSizeAt(er.eye, e.doc, er.token?.vision) / 2 }));
    const E = er.eye, dx = c.x - E.x, dy = c.y - E.y, dl = Math.hypot(dx, dy) || 1;
    const sx = -dy / dl, sy = dx / dl, half = (Number(d.width) || 1) * size / 3;
    for (const o of [0, -half, half]) for (const f of [0.05, 0.5, EYE]) {
      const p = { x: c.x + sx * o, y: c.y + sy * o, z: z0 + f * h };
      if (!throughFrost(E, p) && seenFrom(E.z, p, list)) return false;
    }
  }
  return reached > 0;
}

/** Does this eye's line of sight (its vision's los polygon) reach the point? Unknown: yes. */
function losReaches(er, pt) {
  const los = er.token?.vision?.los;
  if (!los || typeof los.contains !== "function") return true;
  try { return los.contains(pt.x, pt.y); } catch { return true; }
}

/**
 * Is this door's control (its icon) hidden from the viewer by murals (0.15.20)? The user: with Glass on (Slow Doors'
 * or the mural's) on a door the eyes look through, other doors' icons showed in the dark beyond it. Foundry shows a
 * door's icon when its flat sight reaches the door (testVisibility on the door's points); glass lets that flat sight
 * through, while what the mural's picture hides is only in our eye shadow. So a door Foundry would show is hidden
 * when the murals block every line from the eyes to that point, at its foot, middle and top. Murals on the door's own
 * wall don't count (its icon sits on them). False when it can't be told.
 */
export function hidesDoor(control, point) {
  const wall = control?.wall?.document ?? control?.wall ?? null;
  if (!deps || !active() || !wall || !point) return false;
  const ers = eyeRigs();
  if (!ers.length) return false;
  const k = deps.pxPerUnit(), wh = wall.flags?.["wall-height"] ?? {};
  const b = Number(wh.bottom), t = Number(wh.top);
  const bottom = (Number.isFinite(b) && wh.bottom !== null && wh.bottom !== "" ? b : deps.wallFloor?.(wall) ?? 0) * k;
  const top = Number.isFinite(t) && wh.top !== null && wh.top !== "" ? t * k : bottom + 2 * gridDist() * k;
  const murals = [];
  for (const { e, src } of sightMurals()) {
    if ((e.wall ?? e.doc?.id) === wall.id) continue;
    const px = pixelsFor(src);
    if (!px) return false;
    murals.push({ e, read: pixelReader(px) });
  }
  if (!murals.length) return false;
  // 0.29.0: as hidesToken, over every eye whose line of sight reaches it.
  let reached = 0;
  for (const er of ers) {
    if (!losReaches(er, point)) continue;
    reached++;
    const list = murals.map(({ e, read }) => ({ m: forSight(e.face ? faceLight(e.mural, er.rig) : e.mural), read, eye: leanOf(er, e.doc), r: eyeSizeAt(er.eye, e.doc, er.token?.vision) / 2 }));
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
  state.paint?.parent?.removeChild(state.paint); state.paint?.destroy(); state.prt?.destroy(true); state.paint = state.prt = null; state.paintOn = false;   // 0.77.0
  state.grt?.destroy(true); state.grt = null; state.glassOn = false;
  state.painter?.destroy();
  fog.node?.destroy(); fog.node = null;
  fog.rt?.destroy(true); fog.rt = null; fog.key = fog.layout = null;
  for (const e of eyePool) for (const rt of Object.values(e)) rt?.destroy?.(true);
  eyePool.length = 0;
  combine.pick?.destroy(); combine.take?.destroy(); combine.los?.destroy(); combine.pickRt?.destroy(true);
  combine.pick = combine.take = combine.los = combine.pickRt = null;
  doors.ids = new Set(); doors.viewer = null; doors.announced = new Set();
  leanCache.key = null; leanCache.map.clear();
  state.sprite = state.rt = state.painter = null;
  if (state.ticker) canvas?.app?.ticker?.remove?.(state.ticker);
  state.ticker = null;
  if (state.prerender) canvas?.app?.renderer?.off?.("prerender", state.prerender);
  const vm = canvas?.masks?.vision;
  if (vm?._pwmHooked) { vm.render = vm._pwmHooked; delete vm._pwmHooked; }
  state.prerender = null; state.failed = false;
  state.active = false;
}

/** Install (murals.js, at init). */
/*
 * 0.49.2: tests for the user (the lead's core part seen and a dark glow round the panes in Foundry, while headless
 * the sight mask is sharp and the lead fully hidden). `api.eyeDebug({ mask, overlay, soft, fog })` turns each part
 * off (false) or back on (true) and returns what Foundry's vision mask, blur and fog are set to;
 * `api.saveEyeMask()` downloads the eye shadow's own mask (top) and overlay (bottom) as one picture.
 */
const debugFlags = { mask: true, overlay: true, soft: true, fog: true, outline: 0, pink: false };   // outline (0.55.0): the outline blur × this for tuning (0: EYE_OUTLINE_MATCH)
export function eyeDebug(opts = {}) {
  for (const k of Object.keys(debugFlags)) if (k in opts) debugFlags[k] = k === "outline" ? Math.max(0, Number(opts[k]) || 0) : k === "pink" ? opts[k] === true : opts[k] !== false;
  state.key = null;   // drawn afresh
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
    // 0.15.8 (Slow Doors' probe: a see-through leaf while a barred door moved): once more just before the canvas
    // renders to the screen, after the frame's edge changes and Foundry's vision rebuild (which can take our sprite
    // out of its vision mask). Kept when nothing changed (its key); only renders to the screen, never re-entered.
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
  // 0.15.9 (Slow Doors' probe: a moving barred door showed its rest state, not the leaf): when Slow Doors places a
  // door's pieces, the eye shadow is redrawn there and then (murals.js has marked the murals dirty, its hook coming
  // first), before Slow Doors' sight sweep and Foundry's vision redraw that follow. Slow Doors' option 1.
  Hooks.on("slowDoors.edgesChanged", door => {
    const doc = door?.document ?? door;
    if (!isDoor(doc) || !deps.muralFlags(doc)) return;
    stats.edgeRedraws++;
    update();
  });
  Hooks.on("canvasTearDown", tearDown);
  // Tokens: Foundry's own test first; a token it shows is hidden if the murals block every line to it.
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
      // 0.15.20: a door's icon (DoorControl: its wall, no document of its own) seen only past a mural.
      else if (obj?.wall?.document && obj.document?.documentName !== "Token" && hidesDoor(obj, point)) { stats.doorsHidden++; hidden = true; }
    } catch (err) { stats.error = String(err); }
    if (T && obj?.document?.documentName === "Token") { T.tokenCalls++; T.ours += performance.now() - t1; }
    return hidden ? false : seen;
  });
  else console.warn(`${MODULE_ID} | eye shadow: CanvasVisibility#testVisibility not found; tokens in a mural's shadow stay visible`);
  // Fog of war (0.15.3): what's committed to fog is what the eye shadow lets through.
  const fogPath = ["CONFIG.Canvas.fogManager.prototype.commit", "foundry.canvas.perception.FogManager.prototype.commit", "FogManager.prototype.commit"]
    .find(p => typeof p.split(".").reduce((o, k) => o?.[k], globalThis) === "function");
  if (fogPath && d.wrap) d.wrap(fogPath, commitWithEye);
  else console.warn(`${MODULE_ID} | eye shadow: FogManager#commit not found; fog of war may record floor a mural hides`);
}

/* -------------------------------------------- */
/*  Timing probe (0.15.1)                       */
/* -------------------------------------------- */

/** min / mean / p95 / max of a list of ms, rounded. */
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
 * Time the eye shadow (for Slow Doors' image bars, which would redraw it as a door moves). Four phases of `seconds`
 * each, with the canvas running as usual (walk a token past the mural meanwhile):
 *   asNow: redrawn only when something changed; everyFrame: redrawn each frame (a door moving, unpaced);
 *   paced: redrawn `every` ms (slowDoors.edgesChanged, about 30 a second); gpu: each frame again, with gl.finish()
 *   round the paint, so its time includes the GPU's (the fps of that phase is lowered by the stall: ignore it).
 * Then a bench: Foundry's testVisibility and our hidesToken on each token on screen, `bench` times each.
 * testVisibility in the phases: how often Foundry calls it per frame and what it costs (its own, ours on top).
 * Returns (and logs) a report; ms throughout.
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
  // The bench: each token on screen, Foundry's test and ours.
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
  state.key = null;   // drawn afresh after the probe
  console.log(`${MODULE_ID} | eye shadow timing ${JSON.stringify(out)}`);
  return out;
}

/** For tests and diagnose. */
export const _test = { fogLook, eyeDebug, stats, eyePool, eyeSizeAt, eyeRigs, losReaches, state, plan, eyeRig, update, hidesToken, active, covers, timing, fog, doors, leanCache, sightBetween, seenFrom, eyeSees, overlayMask };
