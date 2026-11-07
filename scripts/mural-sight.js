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
 */

import { MODULE_ID, SIGHT, FROST_LIMITS, lookFrom, placeLook, sightProfile, sightRuns, eyeRow, pixelReader, heightFromImage } from "./mural-geometry.js";
import { pixelsFor } from "./card-preview.js";

/** Eyes sit at this share of a token's height. */
export const EYE = 0.9;

let deps = null;   // from murals.js: { muralFlags, imageSrc, wallHeights, pxPerUnit, levelBottom, wrap, previewOf }
const pieces = new Map();   // wall id → [{ E (an edge set), edge }]
const touched = new Set();  // edge sets changed since the last refresh
let refreshQueued = false;
export const stats = { built: 0, pieces: 0, refreshes: 0 };

const SENSE = () => CONST.EDGE_SENSE_TYPES ?? CONST.WALL_SENSE_TYPES ?? {};
const gridDist = () => Number(canvas?.scene?.grid?.distance ?? canvas?.dimensions?.distance) || 5;
const isDoor = doc => Number(doc?.door) > 0;
const wantsSight = f => f?.sight === "image";

/** The viewer's eye level (scene units, absolute). */
export function eyeLevel() {
  const tokens = canvas?.tokens;
  let t = tokens?.controlled?.[0] ?? null;
  if (!t && !game.user?.isGM) t = tokens?.placeables?.find(p => p.isOwner && p.document?.sight?.enabled) ?? null;
  const d = t?.document;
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
  const fromImage = f.heightFromImage === true && !isDoor(doc) ? heightFromImage(lenUnits, pixels.w, pixels.h) : null;
  if (fromImage) top = bottom + fromImage;
  if (!(top > bottom) || !(lenUnits > 0)) return null;
  const look = placeLook(lookFrom(f), lenUnits / (top - bottom), pixels.w / pixels.h);
  const g = gridDist(), v = eyeRow(eye, bottom, top);
  const columns = Math.max(32, Math.min(512, Math.ceil(lenUnits / g * 16)));
  const profile = sightProfile(look, pixelReader(pixels), { columns, v, vBand: SIGHT.eyeBand * g / (top - bottom) });
  let runs = sightRuns(profile, lenUnits / g);
  // Frosted glass (0.13.0): from FROST_LIMITS up, shapes but no detail: what would be open is Limited.
  const L0 = lookFrom(f);
  if (L0.glassOn && L0.frost >= FROST_LIMITS) {
    runs = runs.map(r => (r.kind === "open" ? { ...r, kind: "limited" } : r))
      .reduce((a, r) => { if (a.length && a.at(-1).kind === r.kind) a.at(-1).to = r.to; else a.push({ ...r }); return a; }, []);
  }
  return { eye, v, bottom, top, lengthUnits: lenUnits, runs, frosted: L0.glassOn && L0.frost >= FROST_LIMITS };
}

/** Edge sets holding this wall's own edge (v14: every Level's that has it; else canvas.edges). */
function edgeSets(doc) {
  const sets = new Set();
  const add = E => { if (E && typeof E.get === "function" && E.get(doc.id)) sets.add(E); };
  add(canvas?.edges);
  for (const lvl of canvas?.scene?.levels ?? []) add(lvl?.edges ?? lvl?.object?.edges);
  for (const lvl of canvas?.levels?.placeables ?? canvas?.levels?.values?.() ?? []) add(lvl?.edges);
  return [...sets];
}

/** Set an edge's sight (a plain field in v13 / v14; defined over it if it's read-only). */
function setSight(edge, value) {
  try { edge.sight = value; } catch { /* read-only */ }
  if (edge.sight !== value) Object.defineProperty(edge, "sight", { value, writable: true, configurable: true, enumerable: true });
}

function clearPieces(id) {
  for (const { E, edge } of pieces.get(id) ?? []) { try { E.delete(edge.id); } catch { /* gone */ } touched.add(E); }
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
  for (const E of sets) {
    const own = E.get(doc.id);
    if (!own) continue;
    // The wall's own edge: it stops blocking sight while its image decides (put back when that's turned off).
    if (on && runs) {
      if (own._pwmSight === undefined) { own._pwmSight = own.sight; setSight(own, NONE); touched.add(E); }
    } else if (own._pwmSight !== undefined) { setSight(own, own._pwmSight); delete own._pwmSight; touched.add(E); }
    if (!on || !runs) continue;
    const Edge = foundry?.canvas?.geometry?.edges?.Edge;
    if (!Edge) continue;
    const [ax, ay, bx, by] = doc.c, list = pieces.get(doc.id) ?? [];
    runs.forEach((r, i) => {
      if (r.kind === "open") return;
      const a = { x: ax + (bx - ax) * r.from, y: ay + (by - ay) * r.from }, b = { x: ax + (bx - ax) * r.to, y: ay + (by - ay) * r.to };
      const id = `${MODULE_ID}.${doc.id}.${i}`;
      const edge = new Edge(a, b, { id, object: own.object ?? doc.object ?? doc, type: "wall", direction: own.direction ?? 0,
        light: NONE, sight: r.kind === "limited" ? LIMITED : NORMAL, sound: NONE, move: NONE });
      edge._pwmPiece = true;
      E.set(id, edge);
      list.push({ E, edge });
      stats.pieces++;
    });
    if (list.length) pieces.set(doc.id, list);
    touched.add(E);
  }
  stats.built++;
  queueRefresh();
}

/** Every wall again (the eye moved, the canvas was drawn). */
export function applyAll() {
  const walls = canvas?.walls?.placeables?.map(w => w.document) ?? [...(canvas?.scene?.walls ?? [])];
  for (const id of [...pieces.keys()]) if (!walls.some(w => w.id === id)) clearPieces(id);
  for (const doc of walls) if (pieces.has(doc.id) || wantsSight(deps?.muralFlags(doc)) || edgeSets(doc).some(E => E.get(doc.id)?._pwmSight !== undefined)) applyWall(doc);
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
    for (const E of touched) try { E.refresh?.(); } catch (err) { console.warn(`${MODULE_ID} | edges refresh`, err); }
    touched.clear();
    try { canvas?.perception?.update?.({ refreshEdges: true, initializeVision: true }); }
    catch { try { canvas?.perception?.update?.({ initializeVision: true }); } catch { /* no canvas */ } }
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
  Hooks.on("controlToken", eyeMaybeMoved);
  Hooks.on("updateToken", (doc, changes) => { if ("elevation" in (changes ?? {}) || "width" in (changes ?? {}) || foundry.utils?.hasProperty?.(changes ?? {}, "flags.wall-height")) eyeMaybeMoved(); });
}

/** For tests. */
export const _test = { pieces, edgeSets };
