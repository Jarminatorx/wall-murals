/**
 * Penumbra – Wall Murals: the eye shadow (0.14.0). What a mural hides from the viewer, in 3D.
 *
 * Foundry's sight is flat: an edge blocks a whole line of sight or it doesn't. Sight from the image (mural-sight.js)
 * reads the mural along one row at eye level, which is all Foundry can use. But a disc on a window hides an ellipse of
 * floor behind it, not a wedge: it's the disc's shadow cast from the viewer's eyes. The maths is a light's: a lamp at
 * the eyes (mural-geometry.js pointRig, transmissionAt; MuralPainter draws it).
 *
 * - Whose eyes: the controlled token (else, for a player, their first token with vision), at its centre and eye level
 *   (mural-sight.js viewer / eyeLevel). The floor: the token's elevation.
 * - Which murals: regular walls with Sight from the image (not doors yet). What sight gets past a texel is its
 *   brightest channel, the image's colours counting only with Glass on (as sightProfile reads it).
 * - Where: a grey mask (white = seen) multiplied into Foundry's vision mask (canvas.masks.vision), the last thing drawn
 *   in it, so the floor hidden behind the mural shows as Foundry's fog does. It only ever darkens: it can't reveal
 *   anything Foundry hides (with it off, or failing, vision is Foundry's own).
 * - Tokens standing in the shadow are still Foundry's to show (not yet hidden).
 * - What a player can make out, so never Quality's (shared rule 1): a fixed image copy (EYE_IMAGE), mask grid and steps.
 * - Redrawn when the eye moves (a token walking: each frame it moves) or a mural changes; otherwise kept.
 * This client only; nothing saved. Setting: Eye shadows (client, on).
 */

import { MODULE_ID, pointRig, relevant, footprint, maskLayout, faceLight, MAX_SAMPLES } from "./mural-geometry.js";
import { MuralPainter, multiplyBlend } from "./mural-render.js";
import { viewer, eyeLevel } from "./mural-sight.js";

/** Fixed, whatever the Quality (shared rule 1): the image copy, the mask's finest texel and longest side. */
export const EYE_IMAGE = 512;
export const EYE_MASK = Object.freeze({ minTexel: 2, maxSide: 1024 });

let deps = null;   // from murals.js: { currentMurals, muralFlags, imageSrc, imageFor, pxPerUnit, enabled }
const state = { rt: null, sprite: null, painter: null, key: null, layout: null, on: false, ticker: null };
export const stats = { draws: 0, kept: 0, attached: 0, noMask: 0, error: null };

const isDoor = doc => Number(doc?.door) > 0;

/** The eye as a lamp: { rig, eye: { x, y, z } (px) } or null (no viewer, or Token Vision off). */
export function eyeRig() {
  const t = viewer();
  if (!t || canvas?.visibility?.tokenVision === false) return null;
  const k = deps.pxPerUnit(), d = t.document ?? {};
  // Where its vision is drawn from (the vision source follows the token as it animates), else its centre.
  const vd = t.vision?.data;
  const c = Number.isFinite(vd?.x) && Number.isFinite(vd?.y) ? { x: vd.x, y: vd.y } : t.center ?? { x: (Number(d.x) || 0) + (Number(d.width) || 1) * (canvas.dimensions?.size ?? 100) / 2, y: (Number(d.y) || 0) + (Number(d.height) || 1) * (canvas.dimensions?.size ?? 100) / 2 };
  const floor = (Number(d.elevation) || 0) * k, z = Math.max(eyeLevel() * k, floor + 1);
  const dims = canvas.dimensions ?? {}, reach = Math.hypot(dims.width ?? 4000, dims.height ?? 4000);
  return { rig: pointRig({ x: c.x, y: c.y, z, floor, radius: reach }), eye: { x: c.x, y: c.y, z } };
}

/** A mural as sight sees it: its colours only with Glass on (sightProfile's rule). */
function forSight(m) {
  const look = m.look ?? {};
  if (look.glassOn) return m;
  return { ...m, look: { ...look, glass: 0 }, glass: 0 };
}

/** What the eye shadow draws now: { rig, items, key } or null (nothing to draw). */
export function plan() {
  if (!deps || deps.enabled?.() === false) return null;
  const er = eyeRig();
  if (!er) return null;
  const { rig } = er, items = [], sigs = [];
  for (const e of deps.currentMurals()) {
    const f = deps.muralFlags(e.doc);
    if (f?.sight !== "image" || isDoor(e.doc) || e.group) continue;
    const src = deps.imageSrc(e.doc, f);
    const img = src ? deps.imageFor(src, EYE_IMAGE) : null;
    if (!img?.texture) continue;
    const m = forSight(e.face ? faceLight(e.mural, rig) : e.mural);
    if (!m || !relevant(m, rig)) continue;
    items.push({ mural: m, texture: img.texture, footprint: footprint(m, rig) });
    sigs.push(`${e.sig}|${src}`);
  }
  if (!items.length) return null;
  const s = canvas.dimensions?.sceneRect ?? { x: 0, y: 0, width: 4000, height: 4000 };
  const layout = maskLayout(items.map(i => i.footprint), [s.x, s.y, s.width, s.height], EYE_MASK);
  if (!layout) return null;
  const key = `${[rig.x, rig.y, rig.z, rig.floor].map(v => v.toFixed(2)).join(",")}|${layout.rect.join(",")}|${sigs.join(";")}`;
  return { rig, items, layout, key };
}

/** Foundry's vision mask, if this Foundry has one we can draw into. */
const visionMask = () => { const v = canvas?.masks?.vision; return v && typeof v.addChild === "function" ? v : null; };

/** Bring the eye shadow up to date (each frame, before the canvas renders; cheap when nothing changed). */
export function update() {
  try {
    const p = plan();
    const mask = visionMask();
    if (!p || !mask) {
      if (!mask && p) stats.noMask++;
      return off();
    }
    if (p.key !== state.key || !state.rt || state.rt.destroyed) {
      const { layout } = p, renderer = canvas.app.renderer;
      if (!state.rt || state.rt.destroyed) state.rt = PIXI.RenderTexture.create({ width: layout.tw, height: layout.th, resolution: 1 });
      else if (state.rt.width !== layout.tw || state.rt.height !== layout.th) state.rt.resize(layout.tw, layout.th);
      state.painter ??= new MuralPainter(renderer);
      const prev = renderer.renderTexture?.current ?? null;
      try { state.painter.paint(state.rt, layout, p.rig, p.items, { maxSteps: MAX_SAMPLES, lightSamples: 1, grey: true }); }
      finally { try { renderer.renderTexture.bind(prev && !prev.destroyed ? prev : null); } catch { renderer.renderTexture.bind(null); } }
      state.key = p.key;
      state.layout = layout;
      stats.draws++;
      if ("renderDirty" in mask) mask.renderDirty = true;
    } else stats.kept++;
    attach(mask);
  } catch (err) {
    stats.error = String(err);
    console.error(`${MODULE_ID} | eye shadow`, err);
    off();
  }
}

/** The mask's sprite, the last thing drawn in Foundry's vision mask, over its rect in the world. */
function attach(mask) {
  const renderer = canvas.app.renderer;
  if (!state.sprite || state.sprite.destroyed) {
    state.sprite = new PIXI.Sprite(state.rt);
    state.sprite.name = `${MODULE_ID}.eyeShadow`;
    state.sprite.blendMode = multiplyBlend(renderer);
  }
  const sp = state.sprite, [x, y, w, h] = state.layout.rect;
  if (sp.texture !== state.rt) sp.texture = state.rt;
  sp.position.set(x, y);
  sp.width = w; sp.height = h;
  sp.visible = true;
  // Last child: Foundry may add or rebuild its own after ours.
  if (sp.parent !== mask || mask.children[mask.children.length - 1] !== sp) { mask.addChild(sp); stats.attached++; if ("renderDirty" in mask) mask.renderDirty = true; }
  state.on = true;
}

function off() {
  if (state.sprite && !state.sprite.destroyed && state.sprite.visible) {
    state.sprite.visible = false;
    const m = state.sprite.parent;
    if (m && "renderDirty" in m) m.renderDirty = true;
  }
  state.on = false;
  state.key = null;
}

function tearDown() {
  off();
  state.sprite?.parent?.removeChild(state.sprite);
  state.sprite?.destroy();
  state.rt?.destroy(true);
  state.painter?.destroy();
  state.sprite = state.rt = state.painter = null;
  if (state.ticker) canvas?.app?.ticker?.remove?.(state.ticker);
  state.ticker = null;
}

/** Install (murals.js, at init). */
export function installEyeShadow(d) {
  deps = d;
  Hooks.on("canvasReady", () => {
    const ticker = canvas?.app?.ticker;
    if (!ticker || state.ticker) return;
    state.ticker = update;
    ticker.add(update, null, (PIXI.UPDATE_PRIORITY?.LOW ?? -25) + 1);
  });
  Hooks.on("canvasTearDown", tearDown);
}

/** For tests and diagnose. */
export const _test = { state, plan, eyeRig, update };
