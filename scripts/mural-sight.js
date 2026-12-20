/**
 * Penumbra – Wall Murals: sight from the image (0.12.0). A window in a mural is a window for vision.
 *
 * Foundry's sight is flat, so a mural is read along one row, the viewer's eye level on the wall
 * (mural-geometry.js sightProfile / sightRuns). Where the image lets sight by there, it passes; where it lets
 * some by, it's Limited; elsewhere it's blocked. Eyes over the wall's top or under its bottom see past it.
 *
 * How (this client only; nothing saved): on a wall whose mural says Sight "From the image", the wall's own edge
 * stops blocking sight, and short sight-only edges stand where the image blocks at eye level (light, sound and
 * movement stay the wall's own). If this module is off, the wall blocks sight as it always did: nothing is revealed.
 * v14: a wall's edge belongs to its WallDocument (initializeEdge re-creates it when the wall changes) and each Level
 * has its own edges; pieces go into every edge set that holds the wall's own edge.
 *
 * Eye level: the controlled token's (else, for a player, the first token they own that has vision), its elevation +
 * 0.9 × its height (Wall Height's token height, else its size × the grid distance); with none, the viewed level's
 * floor + 0.9 squares. Read from a fixed small copy of the image (the card's), never Quality's, so Quality can't
 * change what a token sees (shared rule 1). Sway, Spin and Drift don't move it (vision isn't redrawn per frame).
 * Frosted glass (0.13.0): with Glass on and Frost from FROST_LIMITS, what would be open is Limited (shapes, no detail).
 * Doors: not yet (Slow Doors' edges); the sheet says so.
 * 0.14.1: while the eye shadow runs (mural-eye-shadow.js), it is the wall's sight: the own edge still lets sight by,
 * but no flat pieces stand (the eye shadow hides what the image hides, in 3D). Without it, the pieces are back.
 */

import { MODULE_ID, SIGHT, FROST_LIMITS, lookFrom, placeLook, sightProfile, sightRuns, eyeRow, pixelReader, heightFromImage, heightFromImageOn } from "./mural-geometry.js";
import { pixelsFor } from "./card-preview.js";

/** Eyes sit at this share of a token's height. */
export const EYE = 0.9;

let deps = null;   // from murals.js: { muralFlags, imageSrc, wallHeights, pxPerUnit, levelBottom, wrap, previewOf }
const pieces = new Map();   // wall id → [{ E (an edge set), edge }]
const touched = new Set();  // edge sets changed since the last refresh
let refreshQueued = false;
export const stats = { built: 0, pieces: 0, refreshes: 0, eyeCovered: 0 };

const SENSE = () => CONST.EDGE_SENSE_TYPES ?? CONST.WALL_SENSE_TYPES ?? {};
const gridDist = () => Number(canvas?.scene?.grid?.distance ?? canvas?.dimensions?.distance) || 5;
const isDoor = doc => Number(doc?.door) > 0;
const wantsSight = f => f?.sight === "image";

/**
 * Whose eyes (0.29.0, several, as Foundry's own vision): the controlled tokens that have vision (if none of them has,
 * the first controlled one, as before); with none controlled, for a player, every token they own that has vision;
 * else none. In that order (the first is viewer()).
 */
const sees = t => t?.hasSight ?? !!t?.document?.sight?.enabled;
export function viewers() {
  const tokens = canvas?.tokens, controlled = tokens?.controlled ?? [];
  if (controlled.length) { const s = controlled.filter(sees); return s.length ? s : [controlled[0]]; }
  if (game.user?.isGM) return [];
  return (tokens?.placeables ?? []).filter(p => p.isOwner && p.document?.sight?.enabled);
}

/** The first of them: the eye level of sight's flat pieces and the card's eye line. */
export function viewer() {
  return viewers()[0] ?? null;
}

export function eyeLevel() {
  return eyeLevelOf(viewer());
}

/** The token controlled last (0.21.0): the card's eye line keeps it while the Walls layer has it released. */
let lastViewer = null;
const alive = t => !!t && !t.destroyed && (canvas?.tokens?.placeables ?? []).includes(t);
/**
 * The card's eye (0.21.0, the user: "the Eye line based on the eye height of a selected token"): the viewer's, else
 * the token controlled last on this scene (selecting a wall releases it), else the default. { eye, token }.
 */
export function cardEye() {
  const t = viewer() ?? (alive(lastViewer) ? lastViewer : null);
  return { eye: eyeLevelOf(t), token: t };
}

/** A token's eye level (scene units, absolute); none: the viewed level's floor + 0.9 squares. */
export function eyeLevelOf(t) {
  const d = t?.document;
  // 0.15.13 (EWH 0.5.2): with Wall Height active, the eye is its Token#losHeight (elevation + its token height), as
  // Enhanced Wall Height's and Slow Doors' are, so their strips and our shadows meet at the same lines of sight.
  if (t && game.modules?.get?.("wall-height")?.active && Number.isFinite(Number(t.losHeight))) return Number(t.losHeight);
  if (d) {
    const th = Number(d.flags?.["wall-height"]?.tokenHeight);
    const h = th > 0 ? th : Math.max(Number(d.width) || 1, Number(d.height) || 1) * gridDist();
    return (Number(d.elevation) || 0) + EYE * h;
  }
  return (deps?.levelBottom?.() ?? 0) + EYE * gridDist();
}

/**
 * A wall's sight runs for these mural settings `f` (saved or the sheet's): { eye, v, runs, lengthUnits } or null
 * (no image yet). `pixels`: a { data, w, h } copy (the card's, ≤ 192 px). `heights`: { bottom, top } (scene units).
 */
export function sightFor(doc, f, pixels, heights, eye = eyeLevel()) {
  if (!pixels || !Array.isArray(doc?.c) || doc.c.length < 4) return null;
  const k = deps?.pxPerUnit?.() ?? 1;
  const lenUnits = Math.hypot(doc.c[2] - doc.c[0], doc.c[3] - doc.c[1]) / k;
  let { bottom, top } = heights;
  // Height from the image (0.8.0): as tall as the image for the wall's length, as the shadows have it.
  const fromImage = heightFromImageOn(f) && !isDoor(doc) ? heightFromImage(lenUnits, pixels.w, pixels.h) : null;
  if (fromImage) top = bottom + fromImage;
  if (!(top > bottom) || !(lenUnits > 0)) return null;
  const look = placeLook(lookFrom(f), lenUnits / (top - bottom), pixels.w / pixels.h, { w: lenUnits, h: top - bottom });
  const g = gridDist(), v = eyeRow(eye, bottom, top);
  const columns = Math.max(32, Math.min(512, Math.ceil(lenUnits / g * 16)));
  const profile = sightProfile(look, pixelReader(pixels), { columns, v, vBand: SIGHT.eyeBand * g / (top - bottom) });
  let runs = sightRuns(profile, lenUnits / g);
  // Frosted glass (0.13.0): from FROST_LIMITS up, shapes but no detail: what would be open is Limited.
  const L0 = lookFrom(f);
  if (L0.frost >= FROST_LIMITS) {
    runs = runs.map(r => (r.kind === "open" ? { ...r, kind: "limited" } : r))
      .reduce((a, r) => { if (a.length && a.at(-1).kind === r.kind) a.at(-1).to = r.to; else a.push({ ...r }); return a; }, []);
  }
  return { eye, v, bottom, top, lengthUnits: lenUnits, runs, frosted: L0.frost >= FROST_LIMITS };
}

/**
 * The key a wall's own edge is stored under. v14 doesn't key it by the wall's id (0.13.3: Foundry showed
 * murals' sight doing nothing at all: every lookup by doc.id missed). Taken from the edge itself, as Slow Doors does.
 */
export function ownEdgeId(doc) {
  return doc?.edge?.id ?? doc?.object?.edge?.id ?? doc?.id;
}

/** Every edge collection on the scene: v14 keeps one per Level (canvas.edges is the viewed one). */
function allEdgeSets() {
  const sets = new Set();
  const add = E => { if (E && typeof E.get === "function") sets.add(E); };
  add(canvas?.edges);
  for (const lvl of canvas?.scene?.levels ?? []) add(lvl?.edges ?? lvl?.object?.edges);
  for (const lvl of canvas?.levels?.placeables ?? canvas?.levels?.values?.() ?? []) add(lvl?.edges);
  return [...sets];
}

/** Is this edge the wall's own (not one of our pieces)? */
const isOwn = (edge, doc) => !!edge && !edge._pwmPiece && (edge.object === doc.object && !!doc.object || edge.object === doc || edge.object?.document === doc);

/** Edge sets holding this wall's own edge, each with its key: [{ E, id }]. By the edge's own id, else by its wall. */
function edgeSets(doc, scan = true) {
  const out = [], id = ownEdgeId(doc);
  for (const E of allEdgeSets()) {
    if (E.get(id) && !E.get(id)._pwmPiece) { out.push({ E, id }); continue; }
    if (E.get(doc.id) && !E.get(doc.id)._pwmPiece) { out.push({ E, id: doc.id }); continue; }
    // Last resort: the edge whose wall this is (only for a wall being brought up to date, never every wall).
    if (scan) for (const [k, edge] of E.entries?.() ?? []) if (isOwn(edge, doc)) { out.push({ E, id: k }); break; }
  }
  return out;
}

/** Foundry's sight sweep splits walls only where it knows they cross, learnt when walls are drawn: tell it. */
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

/** Set an edge's sight (a plain field in v13 / v14; defined over it if it's read-only). 0.66.0: or its light. */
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

/** Bring one wall's sight up to date: its own edge, and its pieces. */
export function applyWall(doc) {
  if (!doc?.id || !deps) return;
  clearPieces(doc.id);
  const f = deps.muralFlags(doc);
  const sets = edgeSets(doc);
  const { NONE = 0, LIMITED = 10, NORMAL = 20 } = SENSE();
  const on = wantsSight(f) && !isDoor(doc);
  const runs = on ? sightFor(doc, f, pixelsFor(deps.imageSrc(doc, f), () => queueWall(doc.id)), deps.wallHeights(doc, f))?.runs : null;
  // 0.67.0: nothing lets sight by: the wall's own sight, as a plain wall (no pieces, no eye shadow).
  const take = on && !!runs && !deps.solidSight?.(doc);
  // The wall's own edge stops blocking sight while its image decides (put back when that's turned off): every copy
  // perception might read, the entry in each collection and the wall's own reference (as Slow Doors does).
  const copies = new Set(sets.map(({ E, id }) => E.get(id)));
  for (const e of [doc.edge, doc.object?.edge]) if (e && !e._pwmPiece) copies.add(e);
  for (const own of copies) {
    if (take) { if (own._pwmSight === undefined) { own._pwmSight = own.sight; setSight(own, NONE); } }
    else if (own._pwmSight !== undefined) { setSight(own, own._pwmSight); delete own._pwmSight; }
  }
  // 0.66.0: a mural that lets no light by anywhere stops light as a plain wall does (this client; put back after).
  const blocks = !isDoor(doc) && !!deps.blocksLight?.(doc, () => queueWall(doc.id));
  for (const own of copies) {
    if (blocks) { if (own._pwmLight === undefined) { own._pwmLight = own.light; setField(own, "light", NORMAL); lightTouched = true; } }
    else if (own._pwmLight !== undefined) { setField(own, "light", own._pwmLight); delete own._pwmLight; lightTouched = true; }
  }
  for (const { E, id } of sets) { const own = E.get(id); try { E.set(id, own); } catch { /* read-only */ } touched.add(E); }
  const Edge = foundry?.canvas?.geometry?.edges?.Edge;
  // 0.14.1: while the eye shadow runs it's this wall's sight, in 3D (mural-eye-shadow.js): no flat pieces on top.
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
      // One edge in every collection holding the wall (as Slow Doors shares one across Levels).
      for (const { E } of sets) { E.set(pid, edge); list.push({ E, edge }); }
      linkCrossings(edge, sets.map(s => s.E));
      stats.pieces++;
    });
    if (list.length) pieces.set(doc.id, list);
  }
  stats.built++;
  queueRefresh();
}

/** Every wall again (the eye moved, the canvas was drawn). */
export function applyAll() {
  const walls = canvas?.walls?.placeables?.map(w => w.document) ?? [...(canvas?.scene?.walls ?? [])];
  for (const id of [...pieces.keys()]) if (!walls.some(w => w.id === id)) clearPieces(id);
  for (const doc of walls) if (pieces.has(doc.id) || deps?.muralFlags(doc) || [doc.edge, doc.object?.edge, ...edgeSets(doc, false).map(({ E, id }) => E.get(id))].some(e => e?._pwmSight !== undefined || e?._pwmLight !== undefined)) applyWall(doc);
}

const queuedWalls = new Set();
let wallTimer = 0;
/** This wall soon (its image loaded, the sheet's preview changed). */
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
/** The eye may have moved (a token controlled, its elevation): every sight wall again, if it did. */
function eyeMaybeMoved() {
  clearTimeout(eyeTimer);
  eyeTimer = setTimeout(() => { const e = eyeLevel(); if (e !== lastEye) { lastEye = e; applyAll(); } }, 50);
}

/** Edges changed: their intersections again, and vision. Once a frame. */
function queueRefresh() {
  if (refreshQueued) return;
  refreshQueued = true;
  const go = () => {
    refreshQueued = false;
    // 0.75.1 (the user: v14's warning "CanvasEdges#refresh has been deprecated"): v14 works the intersections out
    // itself in getEdges after our set / delete; refresh only where there's no getEdges (before v14).
    for (const E of touched) try { if (typeof E.getEdges !== "function") E.refresh?.(); } catch (err) { console.warn(`${MODULE_ID} | edges refresh`, err); }
    touched.clear();
    const light = lightTouched; lightTouched = false;
    try { canvas?.perception?.update?.({ initializeVision: true, refreshVision: true, ...(light ? { initializeLighting: true, refreshLighting: true } : {}) }); } catch { /* no canvas */ }
    stats.refreshes++;
  };
  if (globalThis.requestAnimationFrame) requestAnimationFrame(go); else setTimeout(go, 0);
}

/** Install (murals.js, at init). */
export function installSight(d) {
  deps = d;
  // A wall's edge made again (v14: WallDocument#initializeEdge, on any change): its sight again, at once.
  d.wrap("foundry.documents.WallDocument.prototype.initializeEdge", function (wrapped, ...args) {
    const out = wrapped(...args);
    try { if (!args[0]?.deleted) applyWall(this); else clearPieces(this.id); } catch (err) { console.error(`${MODULE_ID} | sight`, err); }
    return out;
  });
  Hooks.on("initializeEdges", () => { pieces.clear(); setTimeout(applyAll, 0); });
  Hooks.on("canvasReady", () => { lastEye = eyeLevel(); applyAll(); });
  Hooks.on("canvasTearDown", () => { pieces.clear(); touched.clear(); });
  Hooks.on("updateWall", (doc, changes) => { if (foundry.utils?.hasProperty?.(changes ?? {}, `flags.${MODULE_ID}`) || pieces.has(doc.id)) queueWall(doc.id); });
  Hooks.on("deleteWall", doc => clearPieces(doc.id));
  Hooks.on("controlToken", (t, on) => { if (on && t) lastViewer = t; eyeMaybeMoved(); });
  Hooks.on("canvasTearDown", () => { lastViewer = null; });
  Hooks.on("updateToken", (doc, changes) => { if ("elevation" in (changes ?? {}) || "width" in (changes ?? {}) || foundry.utils?.hasProperty?.(changes ?? {}, "flags.wall-height")) eyeMaybeMoved(); });
}

/** For tests. */
export const _test = { pieces, edgeSets, ownEdgeId };
