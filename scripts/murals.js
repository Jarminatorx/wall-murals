import { MODULE_ID } from "./core/ids.js";
import { failures } from "./core/report.js";
import { eyeRow } from "./core/sight/runs.js";
import { applyAll as applyFlatSight, installFlatSight, queueWall as queueFlatSight, stats as flatSightStats } from "./features/flat-sight.js";
import { castersOf, flush, installLightMasks, lightReport, nearDoor, queueAll, queueMoving, queueNear, shadowMaskFor, stateOf, stats as maskStats } from "./features/light-masks/index.js";
import { pacing, updateMask } from "./features/light-masks/mask.js";
import { rigFor } from "./features/light-masks/rig.js";
import { followMotions, installMotion, motionApi, run, tick } from "./features/motion.js";
import { installWallTop, syncImageTop } from "./features/wall-top.js";
import { lightSources, viewedWalls, wallDocOf } from "./host/canvas.js";
import { savedMural, flagsChanged } from "./host/flags.js";
import { wallBounds, topWithoutOwn, heightsChanged, onDefaultWallHeightChanged } from "./host/heights.js";
import { qualityLevel, onQualityChanged } from "./host/penumbra.js";
import { registerSettings, eyeShadowOn, sightBuild } from "./host/settings.js";
import { eachFrame } from "./host/ticker.js";
import { installGlassView, stats as glassStats, regions as glassRegions } from "./mural-glass-view.js";
import { installEyeShadow, redrawForDoors, eyeDebug, saveEyeMask, timeEyeShadow, castsEyeShadow, coversDoorSight, doorReport, probeDoor, tintsView as eyeTints, covers as eyeCovers, seenMask as eyeSeenMask, overlayMask as eyeOverlayMask, stats as eyeStats, _test as eyeTest, EYE_IMAGE } from "./mural-eye-shadow.js";
import { announceGlass, announceGlassPaced } from "./murals/doors/announce.js";
import { followDoors } from "./murals/doors/moving.js";
import { doorMoving, doorOf, doorOpenClear, doorStateChanged, isDoor, DOOR_MOVING_MS } from "./murals/doors/pieces.js";
import { muralTop, wallLength } from "./murals/heights.js";
import { imageFor, imageReport, onImageReady, pixelsFor, _test as imagesTest } from "./murals/images/copies.js";
import * as list from "./murals/list.js";
import { imageSrc, muralFlags, sightFromImage } from "./murals/list.js";
import { warm, firstPaint } from "./murals/painter.js";
import { quality } from "./murals/quality.js";
import { tintsLight } from "./murals/see-through.js";
import { sightFor, sightOf } from "./murals/sight-line.js";
import { cardEye, eyeLevel, followViewers } from "./murals/viewers.js";
import { addWallSection, kit, DEFAULT_IMAGE } from "./wall-sheet.js";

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

/** `values` null: back to the wall's saved flags. */
export function setPreview(id, values) {
  if (!id || !list.previewMural(id, values)) return;
  queueAll();
  announceGlassPaced(id);
  queueFlatSight(id);
}

/** The sight runs on the sheet's card. eyeOnly: the eye's height alone, for Sight as the wall or an image still loading. */
function sightPreview(doc, values) {
  const f = { ...savedMural(doc), ...values };
  const src = imageSrc(doc, f);
  const own = boundsWith(doc, values), { bottom } = own, top = muralTop(bottom, own.top);
  const { eye, token } = cardEye();
  const who = token?.name ?? token?.document?.name ?? null;
  const size = cardSizeOf(doc, values);
  const t = size.height > 0 ? bottom + size.height : top;
  const s = f.sight === "image" ? sightFor(doc, f, pixelsFor(src), { bottom, top: t }, eye) : null;
  if (s) return { ...s, who };
  return Number.isFinite(eye) && t > bottom ? { eye, v: eyeRow(eye, bottom, t), runs: [], who, eyeOnly: true } : null;
}

/** The first step of a frame. */
export function refreshList() {
  if (list.refresh()) followMotions();
}
let stopRefreshing = null;

/** Slow Doors reads this live: while true, murals draw the view through the door, and it stays solid in Slow Doors' flat view. */
function drawsDoorSight(wall) {
  const doc = wallDocOf(wall);
  return isDoor(doc) && sightFromImage(doc);
}

function diagnose(source) {
  source ??= canvas.lighting.controlled[0]?.lightSource ?? [...lightSources()].find(s => stateOf(s)?.on);
  if (source && !source.data && "lightSource" in source) source = source.lightSource;
  const out = {
    murals: list.current().map(e => ({ wall: e.id, length: Math.round(e.mural.len), bottom: Math.round(e.mural.bottom), top: Math.round(e.mural.top), thickness: e.mural.half * 2 })),
    images: imageReport(),
    firstDraw: { warm: { ...warm }, firstPaintMs: firstPaint.ms },
    light: source ? lightReport(source) : null,
    quality: { level: qualityLevel(), ...quality() },
    swaying: list.current().filter(e => e.sway).map(e => e.id),
    stats: { ...maskStats, motionTicks: run.ticks }, failures: failures(), sight: { eye: eyeLevel(), ...flatSightStats }, glassView: { ...glassStats }, eyeShadow: { on: eyeTest.state.on, ...eyeStats, doors: doorReport() }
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
  kit.installStyles();
  // Ahead of the features' own canvasReady hooks, which read the list.
  Hooks.on("canvasReady", () => {
    list.openScene();
    followMotions();
    stopRefreshing ??= eachFrame("list", refreshList);
  });
  installLightMasks();
  installMotion({ posed: queueMoving });
  onImageReady(src => {
    queueAll();
    announceGlass(doc => imageSrc(doc) === src);
  });
  // The first image takes about a second to prepare, so a sheet opened on a wall with no mural starts the default one,
  // at the light's size and at sight's.
  Hooks.on("renderWallConfig", app => {
    const doc = app?.document ?? app?.object;
    if (muralFlags(doc)) return;
    requestIdleCallback(() => { imageFor(DEFAULT_IMAGE, quality().image); imageFor(DEFAULT_IMAGE, EYE_IMAGE); }, { timeout: 1500 });
  });
  Hooks.on("canvasTearDown", () => {
    stopRefreshing?.();
    stopRefreshing = null;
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
    if (muralFlags(doc) || flagsChanged(changes) || list.current().some(e => e.wall === doc.id)) redrawAll();
    if ("ds" in changes) { doorStateChanged(doc); setTimeout(list.markStale, DOOR_MOVING_MS + 100); }
  });
  installWallTop();
  followDoors({ follows: doc => !!muralFlags(doc), moved: docs => {
    list.markStale();
    refreshList();
    queueNear(docs);
    redrawForDoors();
  } });
  Hooks.on("renderWallConfig", (app, element) => addWallSection(app, element, { preview: setPreview, sizeOf: cardSizeOf, castersOf, sightOf: sightPreview, doorOpenClear, doorMoving, srcOf: (doc, values) => imageSrc(doc, { ...savedMural(doc), ...values }) }));
  Hooks.on("renderSettingsConfig", (_app, element) => {
    kit.settings.compact(element, { module: MODULE_ID });
  });
  const reheight = () => { redrawAll(); applyFlatSight(); };
  onDefaultWallHeightChanged(reheight);
  Hooks.on("updateScene", (scene, changes) => { if (scene === canvas.scene && heightsChanged(changes)) reheight(); });
  followViewers();
  installFlatSight({ covered: eyeCovers });
  installGlassView({ sightOf, eyeCovers, eyeTints, eyeSeenMask, eyeOverlayMask });
  installEyeShadow({ onActiveChange: applyFlatSight, doorsCovered: docs => announceGlass(doc => docs.includes(doc)) });
  onQualityChanged(redrawAll);
  // A save has already written the flags.
  Hooks.on("closeWallConfig", app => setPreview(app?.document?.id, null));
  // Slow Doors and Wall Profile read coversDoorSight, and Wall Profile castsEyeShadow, in every sight sweep.
  const mod = game.modules.get(MODULE_ID);
  mod.api = { refresh: () => { redrawAll(); refreshList(); flush(); }, diagnose, tintsLight, maskFor: s => stateOf(s)?.rt ?? null, shadowMaskFor, motion: motionApi(), sightOf: wall => sightOf(wall), eyeLevel, timeEyeShadow, eyeDebug, saveEyeMask, castsEyeShadow, coversDoorSight, drawsDoorSight, probeDoor, quality: () => ({ level: qualityLevel(), ...quality() }) };
});

export { flush, rigFor };

export const _test = { eyeTest, glassRegions, nearDoor, swayTick: tick, run, updateMask, stateOf, currentMurals: list.current, images: imagesTest.copies, stats: maskStats, previews: list._test.previews, pacing, cardSizeOf, syncImageTop, doorOpenClear, doorMoving };
