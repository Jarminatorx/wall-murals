/**
 * Sight through a mural, on this client only: the wall's own edge lets sight by, and short sight-only edges stand where
 * the image blocks at eye level. While the eye shadow runs, it is the wall's sight and no such edges stand.
 * It reads the card's small image copy, which is the same at every Quality, so Quality never changes what a token sees.
 */

import { MODULE_ID } from "./core/ids.js";
import { pixelReader } from "./core/image-copies/panes.js";
import { SIGHT, sightProfile, sightRuns, eyeRow } from "./core/sight/runs.js";
import { FROST_LIMITS } from "./core/sight/through-glass.js";
import { errorOnce } from "./core/report.js";
import { gridDistance, viewedWalls } from "./host/canvas.js";
import { addSightEdges, overrideSense, isOverridden } from "./host/edges.js";
import { flagsChanged } from "./host/flags.js";
import { wrapPath } from "./host/wrap.js";
import { isDoor } from "./murals/doors/pieces.js";
import { placedLook } from "./murals/effective-look.js";
import { heightOfPicture, wallHeights, wallLength } from "./murals/heights.js";
import { pixelsFor } from "./murals/images/copies.js";
import { imageSrc, muralFlags } from "./murals/list.js";
import { blocksLight, solidSight } from "./murals/see-through.js";
import { eyeLevel } from "./murals/viewers.js";

let deps = null;
const pieces = new Map();   // wall id → { ids, remove } of its short edges
let refreshQueued = false;
export const stats = { built: 0, pieces: 0, refreshes: 0, eyeCovered: 0 };

const wantsSight = f => f?.sight === "image";

/**
 * A wall's sight runs for the mural settings `f` (saved or the sheet's), or null with no image yet.
 * `heights` and `eye` are elevations in scene units.
 */
export function sightFor(doc, f, pixels, heights, eye = eyeLevel()) {
  if (!pixels) return null;
  const length = wallLength(doc), { bottom } = heights, top = bottom + (heightOfPicture(doc, f, pixels) ?? heights.top - bottom);
  if (!(top > bottom) || !(length > 0)) return null;
  const look = placedLook(doc, f, { w: length, h: top - bottom }, pixels), frosted = look.frost >= FROST_LIMITS;
  const g = gridDistance(), v = eyeRow(eye, bottom, top);
  const columns = Math.max(32, Math.min(512, Math.ceil(length / g * 16)));
  const profile = sightProfile(look, pixelReader(pixels), { columns, v, vBand: SIGHT.eyeBand * g / (top - bottom) });
  let runs = sightRuns(profile, length / g);
  // Frosted glass shows shapes without detail.
  if (frosted) {
    runs = runs.map(r => (r.kind === "open" ? { ...r, kind: "limited" } : r))
      .reduce((a, r) => { if (a.length && a.at(-1).kind === r.kind) a.at(-1).to = r.to; else a.push({ ...r }); return a; }, []);
  }
  return { eye, v, bottom, top, lengthUnits: length, runs, frosted };
}

let lightTouched = false;

function clearPieces(id) {
  pieces.get(id)?.remove();
  pieces.delete(id);
}

export function applyWall(doc) {
  // Foundry makes the edges of a scene opened from a blank canvas before it sets the grid; canvasReady then applies every wall.
  if (!doc?.id || !deps || !canvas.dimensions) return;
  clearPieces(doc.id);
  const f = muralFlags(doc);
  const { NONE, LIMITED, NORMAL } = CONST.EDGE_SENSE_TYPES;
  // Slow Doors and the eye shadow handle a door's sight.
  const on = wantsSight(f) && !isDoor(doc);
  const runs = on ? sightFor(doc, f, pixelsFor(imageSrc(doc, f), () => queueWall(doc.id)), wallHeights(doc))?.runs : null;
  // A mural that lets no sight by leaves the wall its own.
  const take = on && !!runs && !solidSight(doc);
  overrideSense(doc, "sight", take ? NONE : null);
  // A mural that lets no light by stops it on the wall's own edge.
  const blocks = !isDoor(doc) && blocksLight(doc, () => queueWall(doc.id));
  if (overrideSense(doc, "light", blocks ? NORMAL : null)) lightTouched = true;
  const eye = take && deps.eyeCovers(doc);
  if (eye) stats.eyeCovered++;
  if (take && !eye) {
    const [ax, ay, bx, by] = doc.c, at = t => ({ x: ax + (bx - ax) * t, y: ay + (by - ay) * t });
    const specs = runs.map((r, i) => ({ id: `${MODULE_ID}.${doc.id}.${i}`, a: at(r.from), b: at(r.to), sight: r.kind === "limited" ? LIMITED : NORMAL, open: r.kind === "open" })).filter(spec => !spec.open);
    if (specs.length) pieces.set(doc.id, { ids: specs.map(spec => spec.id), remove: addSightEdges(doc, specs) });
    stats.pieces += specs.length;
  }
  stats.built++;
  queueRefresh();
}

export function applyAll() {
  const walls = viewedWalls();
  for (const id of [...pieces.keys()]) if (!walls.some(w => w.id === id)) clearPieces(id);
  for (const doc of walls) if (pieces.has(doc.id) || muralFlags(doc) || isOverridden(doc)) applyWall(doc);
}

const queuedWalls = new Set();
let wallTimer = 0;
export function queueWall(id) {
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
  clearTimeout(eyeTimer);
  eyeTimer = setTimeout(() => { const e = eyeLevel(); if (e !== lastEye) { lastEye = e; applyAll(); } }, 50);
}

function queueRefresh() {
  if (refreshQueued) return;
  refreshQueued = true;
  requestAnimationFrame(() => {
    refreshQueued = false;
    const light = lightTouched; lightTouched = false;
    if (canvas.ready) canvas.perception.update({ initializeVision: true, refreshVision: true, ...(light ? { initializeLighting: true, refreshLighting: true } : {}) });
    stats.refreshes++;
  });
}

export function installSight(d) {
  deps = d;
  // v14 makes a wall's edge again on any change to the wall.
  wrapPath("foundry.documents.WallDocument.prototype.initializeEdge", function (wrapped, ...args) {
    const out = wrapped(...args);
    try { if (!args[0]?.deleted) applyWall(this); else clearPieces(this.id); } catch (err) { errorOnce(`sight.${this.id}`, `the wall ${this.id} keeps its own sight and light: its mural's failed`, err); }
    return out;
  }, "a mural's sight and light on its wall go when the wall changes");
  Hooks.on("initializeEdges", () => { pieces.clear(); setTimeout(() => { if (canvas.ready) applyAll(); }, 0); });
  Hooks.on("canvasReady", () => { lastEye = eyeLevel(); applyAll(); });
  Hooks.on("canvasTearDown", () => {
    pieces.clear();
    queuedWalls.clear();
    clearTimeout(wallTimer); wallTimer = 0;
    clearTimeout(eyeTimer);
  });
  Hooks.on("updateWall", (doc, changes) => { if (flagsChanged(changes) || pieces.has(doc.id)) queueWall(doc.id); });
  Hooks.on("deleteWall", doc => clearPieces(doc.id));
  Hooks.on("controlToken", eyeMaybeMoved);
  Hooks.on("updateToken", eyeMaybeMoved);
}

export const _test = { pieces };
