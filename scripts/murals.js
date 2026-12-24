/**
 * Each light with a mural in reach gets a small mask of what its murals let by, which Penumbra draws into it.
 * The wall's own Light restriction still applies: it must be None for the image's shadow to show.
 */

import { MODULE_ID } from "./core/ids.js";
import { heightFromImageOn } from "./core/look/placement.js";
import { segDist } from "./core/segment.js";
import { relevant, footprint } from "./core/shadow/footprint.js";
import { maskLayout, viewBound } from "./core/shadow/mask-layout.js";
import { faceLight } from "./core/shadow/mural.js";
import { pointRig, directionalRig } from "./core/shadow/rig.js";
import { eyeRow } from "./core/sight/runs.js";
import { addWallSection, kit, DEFAULT_IMAGE } from "./wall-sheet.js";
import { motionApi } from "./mural-motion.js";
import { installSight, queueWall as sightWall, applyAll as sightAll, sightFor, stats as sightStats } from "./mural-sight.js";
import { installGlassView, stats as glassStats, regions as glassRegions } from "./mural-glass-view.js";
import { installEyeShadow, redrawForDoors, eyeDebug, saveEyeMask, timeEyeShadow, castsEyeShadow, coversDoorSight, doorReport, probeDoor, tintsView as eyeTints, covers as eyeCovers, seenMask as eyeSeenMask, overlayMask as eyeOverlayMask, stats as eyeStats, _test as eyeTest, EYE_IMAGE } from "./mural-eye-shadow.js";
import { pxPerUnit, sceneRect, viewRect, viewedWalls, wallDocOf, lightSources } from "./host/canvas.js";
import { sizedTarget, dropTarget, alive, restoreTargetAfter } from "./host/gpu.js";
import { eachFrame } from "./host/ticker.js";
import { errorOnce, failures } from "./core/report.js";
import { savedMural, flagsChanged } from "./host/flags.js";
import { registerSettings, floorLampHeight, eyeShadowOn, sightBuild } from "./host/settings.js";
import { readLight, qualityLevel, onQualityChanged, shadeLights } from "./host/penumbra.js";
import { wrapPath } from "./host/wrap.js";
import { wallBounds, topWithoutOwn, heightsApply, heightsChanged, saveWallTop, onDefaultWallHeightChanged } from "./host/heights.js";
import { followDoors } from "./murals/doors/moving.js";
import { doorMoving, doorOf, doorOpenClear, doorStateChanged, isDoor, DOOR_MOVING_MS } from "./murals/doors/pieces.js";
import { heightOfPicture, muralTop, wallHeights, wallLength } from "./murals/heights.js";
import { imageFor, imageReport, naturalOf, onImageReady, pixelsFor, _test as imagesTest } from "./murals/images/copies.js";
import * as list from "./murals/list.js";
import { imageSrc, muralFlags } from "./murals/list.js";
import { moves, pose } from "./murals/motion.js";
import { MuralPainter, warmUp, warm, firstPaint } from "./murals/painter.js";
import { quality } from "./murals/quality.js";
import { blocksLight, tintsLight } from "./murals/see-through.js";
import { cardEye, eyeLevel, followViewers } from "./murals/viewers.js";

const KEY = Symbol(MODULE_ID);
const CLASS_PATH = "foundry.canvas.sources.PointLightSource";

/** Mask drawing per frame (ms); the lights left over draw next frame, from their latest state. */
const DRAW_BUDGET_MS = 4;

/** The wall's bounds with the sheet's unsaved values in place of the saved ones; a wallTop of Infinity is an emptied field. */
function boundsWith(doc, { wallBottom, wallTop }) {
  const saved = wallBounds(doc), bottom = wallBottom ?? saved.bottom;
  return { bottom, top: wallTop === Infinity ? topWithoutOwn(bottom) : wallTop ?? saved.top };
}

/** Length and height in scene units; `band` is the doorway as shares of the height, from the top. */
function cardSizeOf(doc, values = {}) {
  const { bottom, top: ownTop } = boundsWith(doc, values), top = muralTop(bottom, ownTop);
  const out = { length: wallLength(doc), height: Math.max(0, top - bottom), units: canvas.scene.grid.units, endless: Number.isFinite(ownTop) ? null : "wall", band: null };
  if (values.door !== false && isDoor(doc)) {
    const { doorway, endless } = doorOf(doc, { bottom, top });
    if (endless) out.endless = "door";
    // The card stands to Door Top on a Slow Doors door.
    if (doorway && doorway.top > bottom) {
      out.height = doorway.top - bottom;
      out.endless = endless ? "door" : null;
      out.band = { from: 0, to: (doorway.top - doorway.bottom) / out.height };
    }
  }
  return out;
}

/** A swung leaf stands up to a door's length off the wall line, so the light's radius grows by that much. */
function nearDoor(src, doc) {
  if (src?.[KEY]?.walls?.has(doc.id)) return true;
  const light = src?.data ? readLight(src) : null;
  if (!light || light.direction) return !!light;
  const c = doc.c ?? [], reach = Math.hypot(c[2] - c[0], c[3] - c[1]);
  return segDist(light.x, light.y, c[0], c[1], c[2], c[3]) <= light.radius + reach;
}

/** `values` null: back to the wall's saved flags. */
export function setPreview(id, values) {
  if (!id || !list.previewMural(id, values)) return;
  queueAll();
  glassChangedFor(w => w.id === id, true);
  sightWall(id);
}

/** The sight runs on the sheet's card. eyeOnly: the eye's height alone, for Sight as the wall or an image still loading. */
function sightPreview(doc, values) {
  const f = { ...savedMural(doc), ...values };
  const src = imageSrc(doc, { ...f, enabled: true });
  const own = boundsWith(doc, values), { bottom } = own, top = muralTop(bottom, own.top);
  const { eye, token } = cardEye();
  const who = token?.name ?? token?.document?.name ?? null;
  const size = cardSizeOf(doc, values);
  const t = size.height > 0 ? bottom + size.height : top;
  const s = f.sight === "image" ? sightFor(doc, f, pixelsFor(src), { bottom, top: t }, eye) : null;
  if (s) return { ...s, who };
  return Number.isFinite(eye) && t > bottom ? { eye, v: eyeRow(eye, bottom, t), runs: [], who, eyeOnly: true } : null;
}

/** The wall's sight runs at this client's eye level, or null on a door or a wall with Sight as the wall. */
function sightOf(wall) {
  const doc = wallDocOf(wall);
  const f = muralFlags(doc);
  if (f?.sight !== "image" || isDoor(doc)) return null;
  return sightFor(doc, f, pixelsFor(imageSrc(doc, f)), wallHeights(doc));
}

/**
 * The glassChanged hook tells Slow Doors to read tintsLight again when an image loads or a sheet previews, since no
 * updateWall follows. `paced`: at most every 100 ms a wall, for a slider drag.
 */
const glassTold = new Map();
function glassChangedFor(test, paced = false) {
  if (!canvas.ready) return;
  for (const doc of viewedWalls()) {
    if (!isDoor(doc) || !test(doc)) continue;
    const tell = () => { glassTold.delete(doc.id); Hooks.callAll("penumbraWallMurals.glassChanged", doc); };
    if (!paced) { tell(); continue; }
    if (!glassTold.has(doc.id)) glassTold.set(doc.id, setTimeout(tell, 100));
  }
}

/**
 * The Wall Top that Fit "Wall height from image" sets (an elevation, to 0.01), or null. `onLoad` runs once the
 * image's size is known.
 */
function imageTopOf(doc, f, onLoad) {
  if (!f || f.enabled === false || !heightFromImageOn(f) || isDoor(doc)) return null;
  const size = naturalOf(imageSrc(doc, { ...f, enabled: true }), onLoad);
  const height = size && heightOfPicture(doc, f, size);
  return height ? Math.round((wallHeights(doc).bottom + height) * 100) / 100 : null;
}

/** The active GM's client saves. The save returns through updateWall with the same top, which ends the loop. */
function syncImageTop(doc) {
  if (!doc?.id || list.isGone(doc) || !heightsApply(doc.parent)) return;
  const gm = game.users?.activeGM;
  if (gm ? !gm.isSelf : !game.user?.isGM) return;
  const top = imageTopOf(doc, savedMural(doc), () => syncImageTop(doc));
  if (top === null || Math.abs(wallBounds(doc).top - top) < 0.005) return;
  saveWallTop(doc, top);
}

/* -------------------------------------------- */
/*  Lights                                      */
/* -------------------------------------------- */

/** The light as murals see it, in world px, or null for a light that ignores them. */
export function rigFor(source) {
  const d = source?.data;
  if (!d || d.walls === false || d.disabled) return null;
  const light = readLight(source);
  if (!light) return null;
  const k = pxPerUnit(), floor = light.floor * k;
  if (light.direction) {
    const { toLight, altitude } = light.direction;
    return { ...directionalRig({ toLight, altitude, floor }), bulb: light.bulb ? Math.tan(light.bulb.deg * Math.PI / 180) : 0 };
  }
  if (!(light.radius > 0)) return null;
  // Penumbra gives no height to a lamp on the floor. From there every ray would cross the picture's lowest row alone.
  const z = light.z ?? light.floor + floorLampHeight();
  return { ...pointRig({ x: light.x, y: light.y, z: z * k, floor, radius: light.radius }), bulb: light.bulb?.px ?? 0 };
}

let painter = null;
let viewedLevel = null;

/** Core's rule: a light sees the walls on its own level, else on the viewed one. */
const lightLevel = source => source.level ?? canvas.level;

const muralFor = (e, rig) => (e.face ? faceLight(e.mural, rig) : e.mural);

function updateMask(source) {
  const st = (source[KEY] ??= {});
  const rig = rigFor(source);
  st.directional = rig?.kind === "directional";
  const level = lightLevel(source);
  // A wall whose mural blocks all light stops it itself (mural-sight.js); a mask too makes the shadow thicker and blurrier.
  const cast = rig ? list.current().filter(e => e.doc.includedInLevel(level) && (isDoor(e.doc) || !blocksLight(e.doc))).map(e => ({ e, m: muralFor(e, rig) })).filter(x => relevant(x.m, rig)) : [];
  if (!cast.length) return setOff(source);
  const q = quality();
  let bound, maxSide;
  // One mask over a big scene is coarse, so a directional light's covers the view, snapped so small pans keep it.
  if (rig.kind === "directional") {
    bound = viewBound(viewRect(0.15), sceneRect());
    maxSide = q.viewSide;
  } else {
    bound = [rig.x - rig.radius, rig.y - rig.radius, 2 * rig.radius, 2 * rig.radius];
    maxSide = q.maxSide;
  }
  const items = cast.map(({ e, m }) => ({ mural: m, texture: e.texture, footprint: footprint(m, rig), sig: e.sig, group: e.group ?? null }));
  const layout = bound && maskLayout(items.map(i => i.footprint), bound, { minTexel: q.minTexel, maxSide });
  if (!layout) return setOff(source);
  const rk = [...(rig.kind === "point" ? [rig.x, rig.y, rig.z, rig.floor, rig.radius] : [rig.dx, rig.dy, rig.dz, rig.floor]), rig.bulb];
  const base = `${qualityLevel()}|${rk.map(v => v.toFixed(4)).join(",")}|${layout.rect.join(",")}|${items.map(i => i.sig).join(";")}`;
  // A changing mask redraws at most once per motionMs, always at full Quality; a trailing draw catches the last change.
  const key = base;
  const now = performance.now();
  if (pacing.on && st.key && st.key !== key && alive(st.rt) && now - (st.drawnAt ?? -Infinity) < q.motionMs) {
    stats.paced++;
    drawLater(source, st, q.motionMs - (now - st.drawnAt));
    return;
  }
  if (st.key !== key || !alive(st.rt)) {
    st.rt = sizedTarget(st.rt, layout.tw, layout.th);
    painter ??= new MuralPainter(canvas.app.renderer);
    painter.paint(st.rt, layout, rig, items, { maxSteps: q.maxSteps, lightSamples: q.lightSamples });
    st.key = key;
    st.drawnAt = now;
    stats.draws++;
    st.changed = true;
  } else stats.kept++;
  st.layout = layout;
  st.murals = items.length;
  st.swaying = cast.some(x => moves(x.e));
  st.walls = new Set(cast.map(x => x.e.wall));
  st.on = true;
  // A light has one glow gain: the strongest Glow of its murals.
  st.glow = Math.max(0, ...cast.filter(x => !x.e.mural.solid).map(x => x.e.mural.look?.glow ?? 1));
  shadeChanged(source);
  if (st.changed) { st.changed = false; maskChanged(source); }
}

/**
 * The light's mask as Penumbra draws it, null for none. Format "penumbra-mural-v1": premultiplied RGB = what passes × A,
 * A = 1 − solid / 2, over `rect` in world px.
 */
function shadowMaskFor(source) {
  const st = source?.[KEY];
  if (!st?.on || !alive(st.rt)) return null;
  return { texture: st.rt, rect: Float32Array.from(st.layout.rect), format: "penumbra-mural-v1", glow: st.glow };
}
const shadeChanged = shadeLights(MODULE_ID, shadowMaskFor);
function maskChanged(source) {
  Hooks.callAll("penumbraWallMurals.maskChanged", source);
}

function castersOf(id) {
  let n = 0;
  for (const src of lightSources()) if (src?.[KEY]?.on && src[KEY].walls?.has(id)) n++;
  return n;
}

/** Tests turn this off to see each change drawn at once. */
const pacing = { on: true };

/** A timer already set stays: its draw reads the latest state. */
function drawLater(source, st, ms) {
  if (st.later) return;
  st.later = setTimeout(() => { st.later = null; if (!source.destroyed) queue(source); }, Math.max(1, ms) + 1);
}

function setOff(source) {
  const st = (source[KEY] ??= {});
  const was = st.on;
  st.on = false;
  st.murals = 0;
  shadeChanged(source);
  if (was) maskChanged(source);
}

function release(source) {
  const st = source?.[KEY];
  if (!st) return;
  st.rt = dropTarget(st.rt); st.on = false; st.key = null;
  clearTimeout(st.later); st.later = null;
  pending.delete(source);
}

/* -------------------------------------------- */
/*  Drawing just before the canvas renders      */
/* -------------------------------------------- */

const pending = new Set();
const stats = { draws: 0, kept: 0, paced: 0, deferred: 0, swayTicks: 0, culled: 0 };
let stopDrawing = null;

function queue(source) {
  pending.add(source);
  stopDrawing ??= eachFrame("masks", flush);
}

/** Without a canvas nothing is queued; canvasReady queues every light. */
function queueAll() {
  if (!canvas.ready) return;
  for (const src of lightSources()) queue(src);
}

/* -------------------------------------------- */
/*  Sway                                        */
/* -------------------------------------------- */

/** `ticker` stops the motion while it runs. */
const run = { ticker: null, last: 0 };

function swayTick() {
  const now = performance.now();
  if (now - run.last < quality().motionMs) return;
  run.last = now;
  const moving = list.current().filter(moves);
  if (!moving.length) { stopSway(); return; }
  const t = Date.now();
  for (const e of moving) pose(e, t);
  stats.swayTicks++;
  // A light whose mural shadows are off screen keeps its last mask until the view reaches it.
  const view = viewRect(0.1);
  for (const src of lightSources()) {
    const st = src?.[KEY];
    if (!st?.swaying) continue;
    if (st.layout && !overlaps(st.layout.rect, view)) { stats.culled++; continue; }
    queue(src);
  }
}

const overlaps = (a, b) => a[0] < b[0] + b[2] && b[0] < a[0] + a[2] && a[1] < b[1] + b[3] && b[1] < a[1] + a[3];
function stopSway() {
  run.ticker?.();
  run.ticker = null;
}
function updateSway() {
  if (list.current().some(moves)) run.ticker ??= eachFrame("motion", swayTick);
  else stopSway();
}

/** The first step of a frame. */
export function refreshList() {
  if (list.refresh()) updateSway();
}
let stopRefreshing = null;

/** Runs on the ticker, because render textures must be drawn outside Foundry's own render. */
export function flush() {
  if (!pending.size) return;
  const lights = [...pending];
  pending.clear();
  restoreTargetAfter(canvas.app.renderer, () => {
    const t0 = performance.now();
    for (let i = 0; i < lights.length; i++) {
      if (i > 0 && performance.now() - t0 > DRAW_BUDGET_MS) { for (const s of lights.slice(i)) pending.add(s); stats.deferred += lights.length - i; break; }
      const src = lights[i];
      if (src.destroyed) continue;
      try { updateMask(src); } catch (err) { errorOnce(`mask.${src.sourceId}`, `the light ${src.sourceId} has no mural shadows: its mask failed`, err); setOff(src); }
    }
  });
}

/* -------------------------------------------- */
/*  Following the light sources                 */
/* -------------------------------------------- */

function followLightSources() {
  const P = `${CLASS_PATH}.prototype`;
  wrapPath(`${P}.initialize`, function (wrapped, ...args) {
    const out = wrapped(...args);
    queue(this);
    return out;
  }, "a light's mural shadows stay as they were when the light changes");
  wrapPath(`${P}.destroy`, function (wrapped, ...args) {
    release(this);
    return wrapped(...args);
  }, "the masks of deleted lights stay in memory");
}

/* -------------------------------------------- */
/*  Hooks and API                               */
/* -------------------------------------------- */

const touchesMural = (doc, changes) => !!muralFlags(doc) || flagsChanged(changes);

/** Slow Doors reads this live: while true, murals draw the view through the door, and it stays solid in Slow Doors' flat view. */
export function drawsDoorSight(wall) {
  const doc = wallDocOf(wall);
  if (!isDoor(doc)) return false;
  return muralFlags(doc)?.sight === "image";
}

function diagnose(source) {
  source ??= canvas.lighting.controlled[0]?.lightSource ?? [...lightSources()].find(s => s?.[KEY]?.on);
  if (source && !source.data && "lightSource" in source) source = source.lightSource;
  const st = source?.[KEY];
  const out = {
    murals: list.current().map(e => ({ wall: e.id, length: Math.round(e.mural.len), bottom: Math.round(e.mural.bottom), top: Math.round(e.mural.top), thickness: e.mural.half * 2 })),
    images: imageReport(),
    firstDraw: { warm: { ...warm }, firstPaintMs: firstPaint.ms },
    light: source ? { id: source.sourceId, rig: rigFor(source), on: !!st?.on, murals: st?.murals ?? 0, mask: st?.rt ? `${st.rt.width}x${st.rt.height}` : "none", texel: st?.layout?.texel ?? null } : null,
    quality: { level: qualityLevel(), ...quality() },
    swaying: list.current().filter(e => e.sway).map(e => e.id),
    stats: { ...stats }, failures: failures(), sight: { eye: eyeLevel(), ...sightStats }, glassView: { ...glassStats }, eyeShadow: { on: eyeTest.state.on, ...eyeStats, doors: doorReport() }
  };
  console.log(`${MODULE_ID} | diagnose ${JSON.stringify(out)}`);
  return out;
}

function redrawAll() {
  list.markStale();
  queueAll();
}

function logVersion() {
  console.log(`${MODULE_ID} ${game.modules.get(MODULE_ID).version} | sight shadow ${sightBuild()} | eye shadows ${eyeShadowOn() ? "on" : "off"}`);
}

Hooks.once("init", () => {
  registerSettings({
    redraw: redrawAll,
    refreshVision: () => { if (canvas.ready) canvas.perception.update({ refreshVision: true }); }
  });
  logVersion();
  followLightSources();
  kit.installStyles();
  Hooks.on("canvasReady", () => {
    list.openScene();
    updateSway();
    stopRefreshing ??= eachFrame("list", refreshList);
    queueAll();
    warmUp(canvas.app.renderer);
  });
  onImageReady(src => {
    queueAll();
    glassChangedFor(doc => imageSrc(doc) === src);
  });
  // The first image takes about a second to prepare, so a sheet opened on a wall with no mural starts the default one,
  // at the light's size and at sight's.
  Hooks.on("renderWallConfig", app => {
    const doc = app?.document ?? app?.object;
    if (muralFlags(doc)) return;
    requestIdleCallback(() => { imageFor(DEFAULT_IMAGE, quality().image); imageFor(DEFAULT_IMAGE, EYE_IMAGE); }, { timeout: 1500 });
  });
  // Swaying lights skipped off screen catch up at once, and a directional light's mask follows the view.
  Hooks.on("canvasPan", () => {
    if (run.ticker) run.last = 0;
    for (const src of lightSources()) if (src?.[KEY]?.directional) queue(src);
  });
  Hooks.on("canvasTearDown", () => {
    stopSway();
    for (const src of lightSources()) release(src);
    pending.clear();
    stopDrawing?.();
    stopDrawing = null;
    stopRefreshing?.();
    stopRefreshing = null;
    painter?.destroy(); painter = null;
    list.closeScene();
  });
  // Foundry may still list the wall while deleteWall runs, so everything is looked at again a moment later.
  for (const h of ["createWall", "deleteWall"]) Hooks.on(h, doc => {
    if (h === "deleteWall") list.forgetWall(doc);
    if (!muralFlags(doc)) return;
    redrawAll();
    setTimeout(redrawAll, 60);
  });
  Hooks.on("updateWall", (doc, changes) => {
    if (touchesMural(doc, changes) || list.current().some(e => e.wall === doc.id)) redrawAll();
    if (changes && "ds" in changes) { doorStateChanged(doc); setTimeout(list.markStale, DOOR_MOVING_MS + 100); }
    if (changes.c || flagsChanged(changes) || heightsChanged(changes)) syncImageTop(doc);
  });
  Hooks.on("createWall", doc => syncImageTop(doc));
  Hooks.on("canvasReady", () => { for (const doc of viewedWalls()) syncImageTop(doc); });
  followDoors({ follows: doc => !!muralFlags(doc), moved: docs => {
    list.markStale();
    refreshList();
    for (const src of lightSources()) if (docs.some(doc => nearDoor(src, doc))) queue(src);
    redrawForDoors();
  } });
  Hooks.on("renderWallConfig", (app, element) => addWallSection(app, element, { preview: setPreview, sizeOf: cardSizeOf, castersOf, sightOf: sightPreview, doorOpenClear, doorMoving, srcOf: (doc, values) => imageSrc(doc, { ...savedMural(doc), ...values, enabled: true }) }));
  Hooks.on("renderSettingsConfig", (_app, element) => {
    kit.settings.compact(element, { module: MODULE_ID });
  });
  const reheight = () => { redrawAll(); sightAll(); };
  onDefaultWallHeightChanged(reheight);
  Hooks.on("updateScene", (scene, changes) => { if (scene === canvas.scene && heightsChanged(changes)) reheight(); });
  followViewers();
  installSight({ eyeCovers });
  installGlassView({ sightOf, eyeCovers, eyeTints, eyeSeenMask, eyeOverlayMask });
  installEyeShadow({ onActiveChange: () => sightAll(), doorsCovered: docs => { const ids = new Set(docs.map(d => d.id)); glassChangedFor(w => ids.has(w.id)); } });
  onQualityChanged(redrawAll);
  // A save has already written the flags.
  Hooks.on("closeWallConfig", app => setPreview(app?.document?.id, null));
  Hooks.on("lightingRefresh", () => {
    // A light with no level of its own sees the viewed level's murals.
    const lv = canvas.level.id;
    if (lv !== viewedLevel) { viewedLevel = lv; queueAll(); }
  });
  // Slow Doors and Wall Profile read coversDoorSight, and Wall Profile castsEyeShadow, in every sight sweep.
  const mod = game.modules.get(MODULE_ID);
  mod.api = { refresh: () => { redrawAll(); refreshList(); flush(); }, diagnose, tintsLight, maskFor: s => s?.[KEY]?.rt ?? null, shadowMaskFor, motion: motionApi(), sightOf, eyeLevel, timeEyeShadow, eyeDebug, saveEyeMask, castsEyeShadow, coversDoorSight, drawsDoorSight, probeDoor, quality: () => ({ level: qualityLevel(), ...quality() }) };
});

export const _test = { eyeTest, glassRegions, nearDoor, swayTick, run, updateMask, stateOf: s => s?.[KEY] ?? null, currentMurals: list.current, images: imagesTest.copies, stats, previews: list._test.previews, pacing, cardSizeOf, syncImageTop, doorOpenClear, doorMoving };
