import { MODULE_ID } from "./core/ids.js";
import { failures } from "./core/report.js";
import * as eyeShadow from "./features/eye-shadow/index.js";
import { applyAll as applyFlatSight, installFlatSight, stats as flatSightStats } from "./features/flat-sight.js";
import { installGlassView, stats as glassStats } from "./features/glass-view/index.js";
import { flush, installLightMasks, lightReport, nearDoor, queueAll, queueMoving, queueNear, shadowMaskFor, stateOf, stats as maskStats } from "./features/light-masks/index.js";
import { pacing, updateMask } from "./features/light-masks/mask.js";
import { rigFor } from "./features/light-masks/rig.js";
import { followMotions, installMotion, motionApi, run, tick } from "./features/motion.js";
import { installWallTop, syncImageTop } from "./features/wall-top.js";
import { lightSources, wallDocOf } from "./host/canvas.js";
import { flagsChanged } from "./host/flags.js";
import { heightsChanged, onDefaultWallHeightChanged } from "./host/heights.js";
import { qualityLevel, onQualityChanged } from "./host/penumbra.js";
import { registerSettings, eyeShadowOn } from "./host/settings.js";
import { eachFrame } from "./host/ticker.js";
import { announceGlass } from "./murals/doors/announce.js";
import { followDoors } from "./murals/doors/moving.js";
import { doorStateChanged, isDoor, DOOR_MOVING_MS } from "./murals/doors/pieces.js";
import { imageReport, onImageReady, _test as imagesTest } from "./murals/images/copies.js";
import * as list from "./murals/list.js";
import { imageSrc, muralFlags, sightFromImage } from "./murals/list.js";
import { warm, firstPaint } from "./murals/painter.js";
import { quality } from "./murals/quality.js";
import { tintsLight } from "./murals/see-through.js";
import { sightOf } from "./murals/sight-line.js";
import { eyeLevel, followViewers } from "./murals/viewers.js";
import { installUi } from "./ui/index.js";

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
    stats: { ...maskStats, motionTicks: run.ticks }, failures: failures(), sight: { eye: eyeLevel(), ...flatSightStats }, glassView: { ...glassStats }, eyeShadow: { on: eyeShadow.isAttached(), ...eyeShadow.stats, doors: eyeShadow.doorReport() }
  };
  console.log(`${MODULE_ID} | diagnose ${JSON.stringify(out)}`);
  return out;
}

function redrawAll() {
  list.markStale();
  queueAll();
}

function logVersion() {
  console.log(`${MODULE_ID} ${game.modules.get(MODULE_ID).version} | eye shadows ${eyeShadowOn() ? "on" : "off"}`);
}

Hooks.once("init", () => {
  registerSettings({
    redraw: redrawAll,
    refreshVision: () => { if (canvas.ready) canvas.perception.update({ refreshVision: true }); }
  });
  logVersion();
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
    eyeShadow.redrawForDoors();
  } });
  installUi();
  const reheight = () => { redrawAll(); applyFlatSight(); };
  onDefaultWallHeightChanged(reheight);
  Hooks.on("updateScene", (scene, changes) => { if (scene === canvas.scene && heightsChanged(changes)) reheight(); });
  followViewers();
  installFlatSight({ covered: eyeShadow.covers });
  installGlassView(eyeShadow);
  eyeShadow.installEyeShadow({ activeChanged: applyFlatSight });
  onQualityChanged(redrawAll);
  // Slow Doors and Wall Profile read coversDoorSight, and Wall Profile castsEyeShadow, in every sight sweep.
  const mod = game.modules.get(MODULE_ID);
  const { timeEyeShadow, eyeDebug, saveEyeMask, castsEyeShadow, coversDoorSight, probeDoor } = eyeShadow;
  mod.api = {
    refresh: () => { redrawAll(); refreshList(); flush(); },
    diagnose, tintsLight, maskFor: source => stateOf(source)?.rt ?? null, shadowMaskFor, motion: motionApi(), sightOf: wall => sightOf(wall), eyeLevel,
    timeEyeShadow, eyeDebug, saveEyeMask, castsEyeShadow, coversDoorSight, drawsDoorSight, probeDoor,
    quality: () => ({ level: qualityLevel(), ...quality() })
  };
});

export { flush, rigFor };

export const _test = { nearDoor, swayTick: tick, run, updateMask, stateOf, currentMurals: list.current, images: imagesTest.copies, stats: maskStats, previews: list._test.previews, pacing, syncImageTop };
