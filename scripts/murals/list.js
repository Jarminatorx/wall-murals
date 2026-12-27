import { DOOR_IMAGE } from "../core/ids.js";
import { readFlag, WALL_FLAGS } from "../core/flag-schema.js";
import { animatedLook, fxMovingLook, fxOn, motionTime } from "../core/look/motion.js";
import { lookFrom } from "../core/look/look.js";
import { patternOf, patternSrc } from "../core/pattern.js";
import { CLEAR_SRC, hasContent, isBaseAlone } from "../core/picture.js";
import { errorOnce } from "../core/report.js";
import { EDGE_SOFT } from "../core/shadow/edges.js";
import { lineGroups, muralFrom } from "../core/shadow/mural.js";
import { phaseOf, swaying } from "../core/sway.js";
import { gridSize, pxPerUnit, viewedWalls } from "../host/canvas.js";
import { savedMural } from "../host/flags.js";
import { doorOf, isDoor } from "./doors/pieces.js";
import { placedLook } from "./effective-look.js";
import { heightOfPicture, wallHeights, wallLength } from "./heights.js";
import { dropOldPatterns, keepOnly, readyCopy } from "./images/copies.js";
import { pictureSize } from "./images/textures.js";
import { motionsOf, pose } from "./motion.js";
import { quality } from "./quality.js";

/** Values of an open wall window that the wall does not hold yet, by wall id. */
const previews = new Map();
/** Foundry may still list a wall's placeable while its deleteWall hook runs. */
const deleted = new Set();
let list = [], stale = true;

export const markStale = () => { stale = true; };

/** `values` null: back to the wall's saved flags. Returns whether anything changed. */
export function previewMural(id, values) {
  if (values) previews.set(id, values);
  else if (!previews.delete(id)) return false;
  markStale();
  return true;
}

/** A wall's mural settings, an open sheet's unsaved ones first; null for a wall with no mural. */
export function muralFlags(doc) {
  const f = previews.get(doc?.id) ?? savedMural(doc);
  // A macro may leave out `enabled`.
  return f && f.enabled !== false && hasContent(f) ? f : null;
}

/** Sight on this wall comes from its mural's picture; elsewhere from the wall. */
export function sightFromImage(doc) {
  const f = muralFlags(doc);
  return !!f && readFlag(WALL_FLAGS.sight, f.sight) === "image";
}

/** Resolved on every read, so a later change to the door's picture shows. */
function doorImageOf(doc, image) {
  return image === DOOR_IMAGE ? (doc.animation?.texture ?? "").trim() : image;
}

export function imageSrc(doc, f = muralFlags(doc)) {
  if (isBaseAlone(f)) return CLEAR_SRC;
  const pattern = patternOf(f);
  return pattern ? patternSrc(pattern) : doorImageOf(doc, (f?.image ?? "").trim()) || null;
}

export const forgetWall = doc => deleted.add(doc.id);
export const isGone = doc => deleted.has(doc.id) || !!doc.object?.destroyed;

function swayOf(doc) {
  const sway = previews.get(doc.id)?.motion?.sway ?? motionsOf(doc).sway;
  return swaying(sway) ? sway : null;
}

const pointKey = (x, y) => `${Math.round(x)},${Math.round(y)}`;
const endsOf = ({ c: [ax, ay, bx, by] }) => [pointKey(ax, ay), pointKey(bx, by)];

/** Whether a point is the end of one mural wall alone. Two soft ends that overlap make a dark seam. */
function freeEnds(docs) {
  const walls = new Map();
  for (const end of docs.flatMap(endsOf)) walls.set(end, (walls.get(end) ?? 0) + 1);
  return end => walls.get(end) === 1;
}

/** What every entry of one wall shares: its settings, its picture and its measures, in scene units but `lengthPx`. */
function readWall(doc, f, src, texture) {
  const picture = pictureSize(texture), length = wallLength(doc), k = pxPerUnit(), wall = wallHeights(doc);
  const fromPicture = heightOfPicture(doc, f, picture);
  if (fromPicture) wall.top = wall.bottom + fromPicture;
  const door = isDoor(doc) ? doorOf(doc, wall) : null;
  // A door's picture is on its leaves, which fill the doorway and share it, so Fit and Cover measure the whole door.
  const band = door?.doorway ?? wall;
  return {
    doc, src, texture, k, wall, door, band, lengthPx: length * k,
    look: placedLook(doc, f, { w: length, h: band.top - band.bottom }, picture),
    thickness: readFlag(WALL_FLAGS.thickness, f.thickness) * k,
    softWidth: EDGE_SOFT * gridSize(),
    sway: swayOf(doc), face: f.face === true
  };
}

const rounded = v => Math.round(v * 10) / 10;

function pieceEntry(w, piece, i, fades) {
  const { doc, k, band, door } = w;
  // A rising or sinking leaf has heights of its own, and casts only within the doorway.
  const bottom = piece.bottom ?? band.bottom, top = piece.top ?? band.top;
  const mural = muralFrom({
    line: piece.segment, bottom: bottom * k, top: top * k, clip: { bottom: band.bottom * k, top: band.top * k },
    slice: piece.u, thickness: w.thickness, soft: { width: w.softWidth, ...fades }, look: w.look
  });
  if (!mural) return null;
  const look0 = mural.look, surface = { lenPx: w.lengthPx, heightPx: (band.top - band.bottom) * k, grid: gridSize() };
  // A still Swirl or Ripple bends the picture once; a moving one redraws.
  if (fxOn(look0)) mural.look = animatedLook(look0, motionTime(doc.id), surface);
  return {
    id: door ? `${doc.id}#${i}` : doc.id, wall: doc.id, doc, mural, texture: w.texture, doorLen: w.lengthPx,
    sway: w.sway, phase: phaseOf(doc.id), anim: fxMovingLook(mural.look) ? surface : null, look0,
    // A door's leaves stand where the door puts them.
    face: w.face && !door,
    base: [
      `${doc.id}#${i}`, piece.segment.map(rounded), piece.u, [bottom, top], [band.bottom, band.top], mural.half,
      Object.values(look0), w.src, w.face ? "face" : "", [mural.soft, +mural.softA, +mural.softB, +mural.softZ]
    ].join(":")
  };
}

/** A part of the door that is all Fill, whatever the picture shows there. */
function fillEntry(w, tag, { line, bottom, top, look }) {
  const { doc, k } = w;
  const mural = muralFrom({ line, bottom: bottom * k, top: top * k, thickness: w.thickness, soft: { width: w.softWidth }, solid: true, look });
  if (!mural) return null;
  return {
    id: `${doc.id}#${tag}`, wall: doc.id, doc, mural, texture: w.texture, doorLen: w.lengthPx, sway: null, phase: 0, face: false,
    base: [`${doc.id}#${tag}`, line.map(rounded), [bottom, top], mural.half, [look.fillR, look.fillG, look.fillB, look.fillTransparency]].join(":")
  };
}

/** The wall below or above the doorway. */
const surroundEntry = (w, tag, bottom, top) => fillEntry(w, tag, { line: w.doc.c, bottom, top, look: w.look });

const SOLID_LOOK = Object.freeze(lookFrom({ fillTransparency: 0 }));

/** One of Slow Doors' own bars. A rising or sinking bar shows only within the doorway. */
function barEntry(w, { segment, bottom, top }, i) {
  const { band } = w;
  return fillEntry(w, `bar${i}`, { line: segment, bottom: Math.max(band.bottom, bottom ?? band.bottom), top: Math.min(band.top, top ?? band.top), look: SOLID_LOOK });
}

/** Entries on one wall line add up what they stop and enter the mask as one, so no strip of light shows between them. */
function groupLines(entries, tag) {
  lineGroups(entries.map(entry => entry.mural)).forEach((group, g) => {
    for (const i of group) {
      entries[i].group = `${entries[i].wall}:${tag}${g}`;
      entries[i].base += `:${tag}${g}`;
    }
  });
  return entries;
}

function doorEntries(w) {
  const { door, wall, band } = w, entries = door.pieces.map((piece, i) => pieceEntry(w, piece, i, {}));
  if (door.doorway) entries.push(surroundEntry(w, "below", wall.bottom, band.bottom), surroundEntry(w, "above", band.top, wall.top));
  // Bars stand in front of the picture on its own line, so the two multiply and need groups of their own.
  const bars = door.bars.map((bar, i) => barEntry(w, bar, i));
  return [...groupLines(entries.filter(Boolean), "g"), ...groupLines(bars.filter(Boolean), "b")];
}

function wallEntries(w, isFree) {
  const [start, end] = endsOf(w.doc);
  const entry = pieceEntry(w, { segment: w.doc.c, u: [0, 1] }, 0, { start: isFree(start), end: isFree(end), topAndBottom: true });
  return entry ? [entry] : [];
}

function entriesOf(doc, f, isFree) {
  const src = imageSrc(doc, f), texture = src && readyCopy(src, quality().image)?.texture;
  if (!texture) return [];
  const w = readWall(doc, f, src, texture), entries = w.door ? doorEntries(w) : wallEntries(w, isFree);
  for (const entry of entries) pose(entry);
  return entries;
}

/** Builds the list from the walls as they stand, and starts loading the pictures it lacks. */
export function rebuild() {
  stale = false;
  const walls = viewedWalls().filter(doc => !isGone(doc)).map(doc => ({ doc, f: muralFlags(doc) })).filter(({ f }) => f);
  const isFree = freeEnds(walls.map(({ doc }) => doc));
  list = walls.flatMap(({ doc, f }) => {
    try { return entriesOf(doc, f, isFree); }
    catch (err) { errorOnce(`mural.${doc.id}`, `the mural on the wall ${doc.id} casts nothing: it could not be read`, err); return []; }
  });
  dropOldPatterns(new Set(walls.map(({ doc, f }) => imageSrc(doc, f))));
}

/** Rebuilds the list if something changed since the last time, and returns whether it did. Each frame does this before anything reads it. */
export function refresh() {
  if (!stale) return false;
  rebuild();
  return true;
}

/**
 * The murals whose picture has loaded, as the last rebuild found them, with a door's pieces one each: { id, wall, doc,
 * mural, texture, sig, group?, face, … }. Lengths and heights are in world px.
 */
export const current = () => list;

export function openScene() {
  deleted.clear();
  keepOnly(new Set(viewedWalls().map(doc => imageSrc(doc))));
  rebuild();
}

export function closeScene() {
  list = [];
  markStale();
}
