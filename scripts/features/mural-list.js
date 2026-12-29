import { flagsChanged } from "../host/flags.js";
import { DEFAULT_WALL_HEIGHT_CHANGED, EDGES_CHANGED, heightsChanged } from "../host/heights.js";
import { QUALITY_CHANGED, qualityLevel } from "../host/penumbra.js";
import { registerSettings } from "../host/settings.js";
import { eachFrame } from "../host/ticker.js";
import { announceGlass } from "../murals/doors/announce.js";
import { followDoors } from "../murals/doors/moving.js";
import { DOOR_MOVING_MS, doorStateChanged } from "../murals/doors/pieces.js";
import { imageReport, onImageReady } from "../murals/images/copies.js";
import * as list from "../murals/list.js";
import { quality } from "../murals/quality.js";
import { tintsLight } from "../murals/see-through.js";
import { sightOf } from "../murals/sight-line.js";
import { eyeLevel } from "../murals/viewers.js";

/** Foundry may still list the wall while deleteWall runs, so everything is looked at again this much later (ms). */
const SECOND_LOOK = 60;

/** What the other features do as the list changes; see muralList. */
let tell = null;
let stopRefreshing = null;

/** The first step of a frame. */
function refreshList() {
  if (list.refresh()) tell.rebuilt();
}

function redrawAll() {
  list.markStale();
  tell.stale();
}

function wallsReheighted() {
  redrawAll();
  tell.reheighted();
}

function wallCameOrWent(doc) {
  if (!list.muralFlags(doc) && !list.listsDoors()) return;
  redrawAll();
  setTimeout(redrawAll, SECOND_LOOK);
}

const doors = followDoors({
  follows: doc => !!list.muralFlags(doc),
  moved(docs) {
    list.markStale();
    refreshList();
    tell.doorsMoved(docs);
  }
});

function redrawNow() {
  redrawAll();
  refreshList();
  tell.drawNow();
}

/** Whether a change to a plain wall changes the seam between it and a door. */
const movesJamb = changes => list.listsDoors() && ("c" in changes || "light" in changes || "door" in changes || heightsChanged(changes));

const qualityNow = () => ({ level: qualityLevel(), ...quality() });

const measures = ({ id, mural }) => ({ wall: id, length: Math.round(mural.len), bottom: Math.round(mural.bottom), top: Math.round(mural.top), thickness: mural.half * 2 });

/**
 * Keeps the list of murals in step with the scene, ahead of every feature that reads it. `listeners`: `stale()` once murals
 * have changed, `rebuilt()` once the list has them, `reheighted()` once walls may stand at other heights, `doorsMoved(docs)`,
 * and `drawNow()` where a macro asks for the lights at once.
 */
export function muralList(listeners) {
  tell = listeners;
  return {
    id: "muralList",
    registerSettings: () => registerSettings({ redraw: redrawAll }),
    init() {
      onImageReady(src => {
        redrawAll();
        announceGlass(doc => list.imageSrc(doc) === src);
      });
    },
    hooks: {
      canvasReady() {
        list.openScene();
        tell.rebuilt();
        stopRefreshing ??= eachFrame("list", refreshList);
      },
      canvasTearDown() {
        stopRefreshing?.();
        stopRefreshing = null;
        doors.forget();
        list.closeScene();
      },
      createWall: wallCameOrWent,
      deleteWall(doc) {
        list.forgetWall(doc);
        wallCameOrWent(doc);
      },
      updateWall(doc, changes) {
        if (list.muralFlags(doc) || flagsChanged(changes) || list.current().some(entry => entry.wall === doc.id) || movesJamb(changes)) redrawAll();
        if (!("ds" in changes)) return;
        doorStateChanged(doc);
        setTimeout(list.markStale, DOOR_MOVING_MS + 100);
      },
      updateScene(scene, changes) {
        if (scene === canvas.scene && heightsChanged(changes)) wallsReheighted();
      },
      [DEFAULT_WALL_HEIGHT_CHANGED]: wallsReheighted,
      [EDGES_CHANGED]() {
        if (canvas.ready) doors.look();
      },
      [QUALITY_CHANGED]: redrawAll
    },
    api: { refresh: redrawNow, tintsLight, sightOf: wall => sightOf(wall), eyeLevel, quality: qualityNow },
    report: () => ({
      murals: list.current().map(measures), images: imageReport(), quality: qualityNow(),
      swaying: list.current().filter(entry => entry.sway).map(entry => entry.id)
    })
  };
}
