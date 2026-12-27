/**
 * Sight through a mural, on this client only: the wall's own edge lets sight by, and short sight-only edges stand where
 * the image blocks at eye level. While the eye shadow runs, it is the wall's sight and no such edges stand.
 * It reads the card's small image copy, which is the same at every Quality, so Quality never changes what a token sees.
 */

import { MODULE_ID } from "../core/ids.js";
import { errorOnce } from "../core/report.js";
import { viewedWalls } from "../host/canvas.js";
import { addSightEdges, overrideSense, isOverridden } from "../host/edges.js";
import { flagsChanged } from "../host/flags.js";
import { wrapPath } from "../host/wrap.js";
import { isDoor } from "../murals/doors/pieces.js";
import { imageState } from "../murals/images/copies.js";
import { imageSrc, muralFlags, sightFromImage } from "../murals/list.js";
import { blocksLight, solidSight } from "../murals/see-through.js";
import { sightOf } from "../murals/sight-line.js";
import { eyeLevel } from "../murals/viewers.js";

let eyeShadowCovers = null, eyeShadowPicture = null;
const pieces = new Map();   // wall id → the function that takes its short edges out
const stats = { built: 0, pieces: 0, refreshes: 0, eyeCovered: 0 };

function clearPieces(id) {
  pieces.get(id)?.();
  pieces.delete(id);
}

function addPieces(doc, runs) {
  const { LIMITED, NORMAL } = CONST.EDGE_SENSE_TYPES;
  const [ax, ay, bx, by] = doc.c, at = t => ({ x: ax + (bx - ax) * t, y: ay + (by - ay) * t });
  const specs = runs.flatMap(({ from, to, kind }, i) => (kind === "open" ? [] : [{ id: `${MODULE_ID}.${doc.id}.${i}`, a: at(from), b: at(to), sight: kind === "limited" ? LIMITED : NORMAL }]));
  if (specs.length) pieces.set(doc.id, addSightEdges(doc, specs));
  stats.pieces += specs.length;
}

/** What a mural makes of its wall's sight now: "open" with the `runs` that stand in for it, "shut", or "own" where it leaves the wall alone. */
function sightNow(doc, onLoad) {
  // Slow Doors and the eye shadow handle a door's sight.
  if (isDoor(doc) || !sightFromImage(doc)) return { state: "own" };
  // Whatever the wall's own Sight, it is shut until the picture can stand in: fog of war would record the floor behind for good.
  const whileLoading = picture => ({ state: picture === "loading" ? "shut" : "own" });
  // Foundry makes the edges of a scene opened from a blank canvas before it sets the grid, and refreshes vision before canvasReady.
  if (!canvas.dimensions) return whileLoading("loading");
  const sight = sightOf(doc, onLoad);
  if (!sight) return whileLoading(imageState(imageSrc(doc)));
  if (solidSight(doc)) return { state: "shut" };
  const picture = eyeShadowCovers(doc) ? eyeShadowPicture(doc, onLoad) : "ready";
  return picture === "ready" ? { state: "open", runs: sight.runs } : whileLoading(picture);
}

function applyWall(doc) {
  if (!doc.id) return;
  clearPieces(doc.id);
  const { NONE, NORMAL } = CONST.EDGE_SENSE_TYPES, again = () => queueWall(doc.id);
  const { state, runs } = sightNow(doc, again);
  overrideSense(doc, "sight", { open: NONE, shut: NORMAL, own: null }[state]);
  // canvasReady applies every wall again.
  if (!canvas.dimensions) return;
  // A mural that lets no light by stops it on the wall's own edge.
  const blocks = !isDoor(doc) && blocksLight(doc, again);
  const lightChanged = overrideSense(doc, "light", blocks ? NORMAL : null);
  if (state === "open") {
    if (eyeShadowCovers(doc)) stats.eyeCovered++;
    else addPieces(doc, runs);
  }
  stats.built++;
  refreshSight(lightChanged);
}

export function applyAll() {
  const walls = viewedWalls();
  for (const id of [...pieces.keys()]) if (!walls.some(w => w.id === id)) clearPieces(id);
  for (const doc of walls) if (pieces.has(doc.id) || muralFlags(doc) || isOverridden(doc)) applyWall(doc);
}

const queuedWalls = new Set();
let wallTimer = 0;
export function queueWall(id) {
  const wall = canvas.scene?.walls.get(id);
  // Only stopping sight is urgent: the list drops a mural whose picture has changed at the next frame.
  if (wall && isOverridden(wall) && sightNow(wall).state !== "open") applyWall(wall);
  queuedWalls.add(id);
  if (wallTimer) return;
  wallTimer = setTimeout(() => {
    wallTimer = 0;
    for (const wid of queuedWalls) { const doc = canvas.scene?.walls.get(wid); if (doc) applyWall(doc); else clearPieces(wid); }
    queuedWalls.clear();
  }, 30);
}

let eyeTimer = 0, lastEye = null;
function eyeMaybeMoved() {
  // Tokens also change after canvasTearDown, when nothing would stop the timer. canvasReady reads the eye again.
  if (!canvas.ready) return;
  clearTimeout(eyeTimer);
  eyeTimer = setTimeout(() => { const e = eyeLevel(); if (e !== lastEye) { lastEye = e; applyAll(); } }, 50);
}

/** Foundry gathers these until its next frame. Asked for any later, a refresh could record fog through the lines of sight from before. */
function refreshSight(lightChanged) {
  if (!canvas.ready) return;
  canvas.perception.update({ initializeVision: true, refreshVision: true, ...(lightChanged ? { initializeLighting: true, refreshLighting: true } : {}) });
  stats.refreshes++;
}

function wrapEdges() {
  // v14 makes a wall's edge again on any change to the wall.
  wrapPath("foundry.documents.WallDocument.prototype.initializeEdge", function (wrapped, ...args) {
    const out = wrapped(...args);
    try { if (!args[0]?.deleted) applyWall(this); else clearPieces(this.id); } catch (err) { errorOnce(`sight.${this.id}`, `the wall ${this.id} keeps its own sight and light: its mural's failed`, err); }
    return out;
  }, "a mural's sight and light on its wall go when the wall changes");
}

/** `covered(doc)`: the eye shadow is the wall's sight now. `picture(doc, onLoad)`: the state of the picture it draws, "ready", "loading" or "failed". */
export function flatSight({ covered, picture }) {
  eyeShadowCovers = covered;
  eyeShadowPicture = picture;
  return {
    id: "flatSight",
    init: wrapEdges,
    hooks: {
      initializeEdges() {
        pieces.clear();
        setTimeout(() => { if (canvas.ready) applyAll(); }, 0);
      },
      canvasReady() {
        lastEye = eyeLevel();
        // A wall on another level was shut too, before its level was known.
        for (const doc of canvas.scene.walls) if (isOverridden(doc)) overrideSense(doc, "sight", null);
        applyAll();
      },
      canvasTearDown() {
        pieces.clear();
        queuedWalls.clear();
        clearTimeout(wallTimer);
        wallTimer = 0;
        clearTimeout(eyeTimer);
      },
      updateWall(doc, changes) {
        if (flagsChanged(changes) || pieces.has(doc.id)) queueWall(doc.id);
      },
      deleteWall: doc => clearPieces(doc.id),
      controlToken: eyeMaybeMoved,
      updateToken: eyeMaybeMoved
    },
    report: () => ({ sight: { eye: eyeLevel(), ...stats } })
  };
}
