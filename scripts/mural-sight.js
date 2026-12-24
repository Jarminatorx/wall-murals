/**
 * Sight through a mural, on this client only: the wall's own edge lets sight by, and short sight-only edges stand where
 * the image blocks at eye level. While the eye shadow runs, it is the wall's sight and no such edges stand.
 * It reads the card's small image copy, which is the same at every Quality, so Quality never changes what a token sees.
 */

import { MODULE_ID } from "./core/ids.js";
import { pixelReader } from "./core/image-copies/panes.js";
import { lookFrom } from "./core/look/look.js";
import { placeLook, heightFromImage, heightFromImageOn } from "./core/look/placement.js";
import { SIGHT, sightProfile, sightRuns, eyeRow } from "./core/sight/runs.js";
import { FROST_LIMITS } from "./core/sight/through-glass.js";
import { pixelsFor } from "./card-preview.js";
import { flagsChanged } from "./host/flags.js";
import { wrapPath } from "./host/wrap.js";
import { eyeOf, floorOf } from "./host/heights.js";

/** Grid squares above the floor, with no token to look from. */
const DEFAULT_EYE = 0.9;

let deps = null;
const pieces = new Map();   // wall id → [{ E (an edge set), edge }]
const touched = new Set();  // edge sets changed since the last refresh
let refreshQueued = false;
export const stats = { built: 0, pieces: 0, refreshes: 0, eyeCovered: 0 };

const SENSE = () => CONST.EDGE_SENSE_TYPES ?? CONST.WALL_SENSE_TYPES ?? {};
const gridDist = () => Number(canvas?.scene?.grid?.distance ?? canvas?.dimensions?.distance) || 5;
const isDoor = doc => Number(doc?.door) > 0;
const wantsSight = f => f?.sight === "image";

const sees = t => t?.hasSight ?? !!t?.document?.sight?.enabled;
/**
 * Whose eyes, first the main one: the controlled tokens with sight, else the first controlled. With none controlled, a
 * player sees by every token they own with sight, and a GM by none.
 */
export function viewers() {
  const tokens = canvas?.tokens, controlled = tokens?.controlled ?? [];
  if (controlled.length) { const s = controlled.filter(sees); return s.length ? s : [controlled[0]]; }
  if (game.user?.isGM) return [];
  return (tokens?.placeables ?? []).filter(p => p.isOwner && p.document?.sight?.enabled);
}

/** Sets the eye level of the flat edges and of the card's eye line. */
export function viewer() {
  return viewers()[0] ?? null;
}

export function eyeLevel() {
  return eyeLevelOf(viewer());
}

/** Selecting a wall releases the token, so the card keeps the one controlled last. */
let lastViewer = null;
const alive = t => !!t && !t.destroyed && (canvas?.tokens?.placeables ?? []).includes(t);
export function cardEye() {
  const t = viewer() ?? (alive(lastViewer) ? lastViewer : null);
  return { eye: eyeLevelOf(t), token: t };
}

/** An elevation, in scene units. */
export const eyeLevelOf = t => (t ? eyeOf(t) : floorOf() + DEFAULT_EYE * gridDist());

/**
 * A wall's sight runs for the mural settings `f` (saved or the sheet's), or null with no image yet.
 * `heights` and `eye` are elevations in scene units.
 */
export function sightFor(doc, f, pixels, heights, eye = eyeLevel()) {
  if (!pixels || !Array.isArray(doc?.c) || doc.c.length < 4) return null;
  const k = deps?.pxPerUnit?.() ?? 1;
  const lenUnits = Math.hypot(doc.c[2] - doc.c[0], doc.c[3] - doc.c[1]) / k;
  let { bottom, top } = heights;
  const fromImage = heightFromImageOn(f) && !isDoor(doc) ? heightFromImage(lenUnits, pixels.w, pixels.h) : null;
  if (fromImage) top = bottom + fromImage;
  if (!(top > bottom) || !(lenUnits > 0)) return null;
  const look = placeLook(lookFrom(f), lenUnits / (top - bottom), pixels.w / pixels.h, { w: lenUnits, h: top - bottom });
  const g = gridDist(), v = eyeRow(eye, bottom, top);
  const columns = Math.max(32, Math.min(512, Math.ceil(lenUnits / g * 16)));
  const profile = sightProfile(look, pixelReader(pixels), { columns, v, vBand: SIGHT.eyeBand * g / (top - bottom) });
  let runs = sightRuns(profile, lenUnits / g);
  // Frosted glass shows shapes without detail.
  const L0 = lookFrom(f);
  if (L0.frost >= FROST_LIMITS) {
    runs = runs.map(r => (r.kind === "open" ? { ...r, kind: "limited" } : r))
      .reduce((a, r) => { if (a.length && a.at(-1).kind === r.kind) a.at(-1).to = r.to; else a.push({ ...r }); return a; }, []);
  }
  return { eye, v, bottom, top, lengthUnits: lenUnits, runs, frosted: L0.frost >= FROST_LIMITS };
}

/** The key a wall's own edge is stored under: v14 keys it by the edge's id, which differs from the wall's. */
export function ownEdgeId(doc) {
  return doc?.edge?.id ?? doc?.object?.edge?.id ?? doc?.id;
}

/** v14 keeps one edge collection per Level; canvas.edges is the viewed one. */
function allEdgeSets() {
  const sets = new Set();
  const add = E => { if (E && typeof E.get === "function") sets.add(E); };
  add(canvas?.edges);
  for (const lvl of canvas?.scene?.levels ?? []) add(lvl?.edges ?? lvl?.object?.edges);
  for (const lvl of canvas?.levels?.placeables ?? canvas?.levels?.values?.() ?? []) add(lvl?.edges);
  return [...sets];
}

const isOwn = (edge, doc) => !!edge && !edge._pwmPiece && (edge.object === doc.object && !!doc.object || edge.object === doc || edge.object?.document === doc);

/** The edge sets that hold this wall's own edge, with its key. `scan` walks every edge, so only a wall being updated asks for it. */
function edgeSets(doc, scan = true) {
  const out = [], id = ownEdgeId(doc);
  for (const E of allEdgeSets()) {
    if (E.get(id) && !E.get(id)._pwmPiece) { out.push({ E, id }); continue; }
    if (E.get(doc.id) && !E.get(doc.id)._pwmPiece) { out.push({ E, id: doc.id }); continue; }
    if (scan) for (const [k, edge] of E.entries?.() ?? []) if (isOwn(edge, doc)) { out.push({ E, id: k }); break; }
  }
  return out;
}

/** Foundry's sight sweep splits edges only at crossings it recorded when it drew the walls. */
function linkCrossings(edge, sets) {
  if (typeof edge?.recordIntersections !== "function") return;
  const minX = Math.min(edge.a.x, edge.b.x) - 1, maxX = Math.max(edge.a.x, edge.b.x) + 1;
  const minY = Math.min(edge.a.y, edge.b.y) - 1, maxY = Math.max(edge.a.y, edge.b.y) + 1;
  const seen = new Set([edge]);
  for (const E of sets) {
    let near = null;
    if (typeof E.getEdges === "function" && globalThis.PIXI?.Rectangle) {
      try { near = E.getEdges(new PIXI.Rectangle(minX, minY, maxX - minX, maxY - minY), { includeInnerBounds: false, includeOuterBounds: false }); } catch { near = null; }
    }
    for (const other of near ?? E.values()) {
      if (seen.has(other) || !other?.a || !other?.b || other._pwmPiece) continue;
      seen.add(other);
      if (Math.max(other.a.x, other.b.x) < minX || Math.min(other.a.x, other.b.x) > maxX
        || Math.max(other.a.y, other.b.y) < minY || Math.min(other.a.y, other.b.y) > maxY) continue;
      try { edge.recordIntersections(other); } catch { /* best-effort */ }
    }
  }
}

/** Redefines the field where this Foundry makes it read-only. */
function setField(edge, key, value) {
  try { edge[key] = value; } catch { /* read-only */ }
  if (edge[key] !== value) Object.defineProperty(edge, key, { value, writable: true, configurable: true, enumerable: true });
}
const setSight = (edge, value) => setField(edge, "sight", value);
let lightTouched = false;

function clearPieces(id) {
  const unlinked = new Set();
  for (const { E, edge } of pieces.get(id) ?? []) {
    if (!unlinked.has(edge)) { unlinked.add(edge); try { edge.removeIntersections?.(); } catch { /* best-effort */ } }
    try { E.delete(edge.id); } catch { /* gone */ }
    touched.add(E);
  }
  pieces.delete(id);
}

export function applyWall(doc) {
  // Foundry makes the edges of a scene opened from a blank canvas before it sets the grid; canvasReady then applies every wall.
  if (!doc?.id || !deps || !canvas.dimensions) return;
  clearPieces(doc.id);
  const f = deps.muralFlags(doc);
  const sets = edgeSets(doc);
  const { NONE = 0, LIMITED = 10, NORMAL = 20 } = SENSE();
  // Slow Doors and the eye shadow handle a door's sight.
  const on = wantsSight(f) && !isDoor(doc);
  const runs = on ? sightFor(doc, f, pixelsFor(deps.imageSrc(doc, f), () => queueWall(doc.id)), deps.wallHeights(doc))?.runs : null;
  // A mural that lets no sight by leaves the wall its own.
  const take = on && !!runs && !deps.solidSight?.(doc);
  // Perception may read any copy of the edge: each collection's entry or the wall's own reference.
  const copies = new Set(sets.map(({ E, id }) => E.get(id)));
  for (const e of [doc.edge, doc.object?.edge]) if (e && !e._pwmPiece) copies.add(e);
  for (const own of copies) {
    if (take) { if (own._pwmSight === undefined) { own._pwmSight = own.sight; setSight(own, NONE); } }
    else if (own._pwmSight !== undefined) { setSight(own, own._pwmSight); delete own._pwmSight; }
  }
  // A mural that lets no light by stops it on the wall's own edge.
  const blocks = !isDoor(doc) && !!deps.blocksLight?.(doc, () => queueWall(doc.id));
  for (const own of copies) {
    if (blocks) { if (own._pwmLight === undefined) { own._pwmLight = own.light; setField(own, "light", NORMAL); lightTouched = true; } }
    else if (own._pwmLight !== undefined) { setField(own, "light", own._pwmLight); delete own._pwmLight; lightTouched = true; }
  }
  for (const { E, id } of sets) { const own = E.get(id); try { E.set(id, own); } catch { /* read-only */ } touched.add(E); }
  const Edge = foundry?.canvas?.geometry?.edges?.Edge;
  const eye = take && !!deps.eyeCovers?.(doc);
  if (eye) stats.eyeCovered++;
  if (take && !eye && Edge && sets.length) {
    const own = sets[0].E.get(sets[0].id);
    const [ax, ay, bx, by] = doc.c, list = [];
    runs.forEach((r, i) => {
      if (r.kind === "open") return;
      const a = { x: ax + (bx - ax) * r.from, y: ay + (by - ay) * r.from }, b = { x: ax + (bx - ax) * r.to, y: ay + (by - ay) * r.to };
      const pid = `${MODULE_ID}.${doc.id}.${i}`;
      const P = globalThis.PIXI?.Point;
      const edge = new Edge(P ? new P(a.x, a.y) : a, P ? new P(b.x, b.y) : b, { id: pid, object: own.object ?? doc.object ?? doc, type: "wall", direction: own.direction ?? 0,
        light: NONE, sight: r.kind === "limited" ? LIMITED : NORMAL, sound: NONE, move: NONE });
      edge._pwmPiece = true;
      // One edge, shared by every collection that holds the wall.
      for (const { E } of sets) { E.set(pid, edge); list.push({ E, edge }); }
      linkCrossings(edge, sets.map(s => s.E));
      stats.pieces++;
    });
    if (list.length) pieces.set(doc.id, list);
  }
  stats.built++;
  queueRefresh();
}

export function applyAll() {
  const walls = canvas?.walls?.placeables?.map(w => w.document) ?? [...(canvas?.scene?.walls ?? [])];
  for (const id of [...pieces.keys()]) if (!walls.some(w => w.id === id)) clearPieces(id);
  for (const doc of walls) if (pieces.has(doc.id) || deps?.muralFlags(doc) || [doc.edge, doc.object?.edge, ...edgeSets(doc, false).map(({ E, id }) => E.get(id))].some(e => e?._pwmSight !== undefined || e?._pwmLight !== undefined)) applyWall(doc);
}

const queuedWalls = new Set();
let wallTimer = 0;
export function queueWall(id) {
  queuedWalls.add(id);
  if (wallTimer) return;
  wallTimer = setTimeout(() => {
    wallTimer = 0;
    for (const wid of queuedWalls) { const doc = canvas?.scene?.walls?.get?.(wid); if (doc) applyWall(doc); else clearPieces(wid); }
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
  const go = () => {
    refreshQueued = false;
    // v14 works the crossings out in getEdges and deprecates refresh.
    for (const E of touched) try { if (typeof E.getEdges !== "function") E.refresh?.(); } catch (err) { console.warn(`${MODULE_ID} | edges refresh`, err); }
    touched.clear();
    const light = lightTouched; lightTouched = false;
    try { canvas?.perception?.update?.({ initializeVision: true, refreshVision: true, ...(light ? { initializeLighting: true, refreshLighting: true } : {}) }); } catch { /* no canvas */ }
    stats.refreshes++;
  };
  if (globalThis.requestAnimationFrame) requestAnimationFrame(go); else setTimeout(go, 0);
}

export function installSight(d) {
  deps = d;
  // v14 makes a wall's edge again on any change to the wall.
  wrapPath("foundry.documents.WallDocument.prototype.initializeEdge", function (wrapped, ...args) {
    const out = wrapped(...args);
    try { if (!args[0]?.deleted) applyWall(this); else clearPieces(this.id); } catch (err) { console.error(`${MODULE_ID} | sight`, err); }
    return out;
  }, "a mural's sight and light on its wall go when the wall changes");
  Hooks.on("initializeEdges", () => { pieces.clear(); setTimeout(applyAll, 0); });
  Hooks.on("canvasReady", () => { lastEye = eyeLevel(); applyAll(); });
  Hooks.on("canvasTearDown", () => { pieces.clear(); touched.clear(); });
  Hooks.on("updateWall", (doc, changes) => { if (flagsChanged(changes) || pieces.has(doc.id)) queueWall(doc.id); });
  Hooks.on("deleteWall", doc => clearPieces(doc.id));
  Hooks.on("controlToken", (t, on) => { if (on && t) lastViewer = t; eyeMaybeMoved(); });
  Hooks.on("canvasTearDown", () => { lastViewer = null; });
  Hooks.on("updateToken", eyeMaybeMoved);
}

export const _test = { pieces, edgeSets, ownEdgeId };
