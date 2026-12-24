import { viewedWalls, wallDocOf } from "../../host/canvas.js";
import { doorPiecesOf, slowDoorsRuns } from "../../host/slow-doors.js";
import { announceGlass } from "../../murals/doors/announce.js";
import { isDoor } from "../../murals/doors/pieces.js";
import { imageSrc, muralFlags, sightFromImage } from "../../murals/list.js";
import { eyeCopy, sightMurals } from "./casters.js";
import { active, eyeRigs, hasFailed, runs } from "./eyes.js";
import { stats } from "./instruments.js";

/**
 * Slow Doors drops all of a door's pieces from the viewer's sweep while coversDoorSight is true, so every piece needs a
 * slice of the picture (`u`). An empty slice is a leaf slid into the wall; a missing one is a door type murals can't map.
 */
function piecesMapped(doc) {
  const door = doorPiecesOf(doc);
  // Without an answer, murals draw core's leaves.
  return !door || door.pieces.every(({ u }) => Array.isArray(u) && u.length >= 2 && u.every(Number.isFinite));
}

/**
 * The ids of the doors whose murals the eye shadow draws, from the murals as they stand. The wall round the doorway counts
 * too: an open door has no leaf, but its lintel still casts, and Slow Doors must not stack its own lintel edge on ours.
 */
function coveredDoors() {
  const docs = new Set(sightMurals().filter(({ e, src }) => isDoor(e.doc) && eyeCopy(src).texture).map(({ e }) => e.doc));
  return new Set([...docs].filter(piecesMapped).map(doc => doc.id));
}

/** The document of a Token, a TokenDocument or a vision source. */
function tokenDocOf(viewer) {
  const token = viewer.object ?? viewer;
  return token.document ?? token;
}

function isEye(viewer) {
  const doc = tokenDocOf(viewer);
  return eyeRigs().some(({ token }) => token.document === doc || (doc.id != null && token.document.id === doc.id));
}

export const coversDoor = doc => runs() && coveredDoors().has(doc.id);

/** For Slow Doors: true only for a token the eye shadow draws from. Callers must ask each time and never keep the answer. */
export function coversDoorSight(wall, viewer) {
  const doc = wallDocOf(wall);
  return !!doc && !!viewer && runs() && isEye(viewer) && coveredDoors().has(doc.id);
}

/** For Slow Doors, which reads it live: while true, murals draw the view through the door, and it stays solid in Slow Doors' flat view. */
export function drawsDoorSight(wall) {
  const doc = wallDocOf(wall);
  return isDoor(doc) && sightFromImage(doc);
}

/** What other modules were last told: the doors covered, and for whose eyes. */
export const told = { ids: new Set(), viewers: "", announced: new Set() };

/** Fires doorSightChanged for each door whose cover changed; Slow Doors refreshes perception on it. `draws`: the eye shadow runs. */
export function tellDoors(draws) {
  const was = told.ids, ids = draws ? coveredDoors() : new Set();
  const viewers = ids.size ? eyeRigs().map(({ token }) => token.document.id).join(",") : "", sameViewers = viewers === told.viewers;
  const changed = [...new Set([...ids, ...was])].filter(id => !sameViewers || !ids.has(id) || !was.has(id));
  Object.assign(told, { ids, viewers });
  for (const id of changed) {
    stats.doorSightChanged++;
    Hooks.callAll("penumbraWallMurals.doorSightChanged", canvas.scene.walls.get(id) ?? { id });
  }
  announceFirstCover(changed.filter(id => ids.has(id) && !told.announced.has(id)));
}

/**
 * A door's first cover after the canvas is drawn also needs what a changed value sends: until Slow Doors reads the door
 * again, it blocks the whole view after a reload.
 */
function announceFirstCover(ids) {
  if (!ids.length) return;
  for (const id of ids) told.announced.add(id);
  stats.doorsAnnounced += ids.length;
  announceGlass(doc => ids.includes(doc.id));
  canvas.perception.update({ initializeVision: true, refreshVision: true });
}

export const forgetDoors = () => Object.assign(told, { ids: new Set(), viewers: "", announced: new Set() });

function whyUncovered(doc, picture) {
  if (!sightFromImage(doc)) return "Sight isn't From the image";
  if (!slowDoorsRuns()) return "Slow Doors is off";
  if (!picture) return "no picture (this door has no picture of its own)";
  if (hasFailed()) return "the eye shadow failed (see failures)";
  if (!active()) return "eye shadow not running (setting, viewer or vision mask)";
  if (!piecesMapped(doc)) return "a piece Slow Doors gives no picture slice (u) for";
  return "not cast now (its image loading, or no leaf in the doorway)";
}

/** For diagnose: why the eye shadow does or doesn't cover each mural door. */
export function doorReport() {
  const viewer = active() ? eyeRigs()[0].token.document.id : null, covered = runs() ? coveredDoors() : new Set();
  return viewedWalls().filter(doc => isDoor(doc) && muralFlags(doc)).map(doc => {
    const picture = imageSrc(doc);
    return { wall: doc.id, image: muralFlags(doc).image ?? null, picture, covered: covered.has(doc.id), viewer, why: covered.has(doc.id) ? "covered" : whyUncovered(doc, picture) };
  });
}
