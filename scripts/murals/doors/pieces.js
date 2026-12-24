import { carriesImage, coreDoorHeights, coreDoorLeaves } from "../../core/door-leaves.js";
import { doorPiecesOf, isDoorMoving, isMoving } from "../../host/slow-doors.js";

export const isDoor = doc => Number(doc?.door) > 0;

const given = v => (v === null || v === undefined ? null : Number(v));

/** Each door's last doorway from Slow Doors, for a moving answer that leaves it out. */
const lastDoorway = new Map();

function doorwayNow(doc, door) {
  if (door.doorway) lastDoorway.set(doc.id, door.doorway);
  // Without its doorway the wall above a moving door drops out mid-swing.
  else if (isMoving(door)) return lastDoorway.get(doc.id) ?? null;
  return door.doorway ?? null;
}

/** The doorway clipped to the wall's heights; null when none is given or it fills the wall. */
function clipDoorway(doorway, wall) {
  const low = given(doorway?.bottom), high = given(doorway?.top);
  if (low === null && high === null) return null;
  const bottom = Math.max(wall.bottom, low ?? wall.bottom), top = Math.min(wall.top, high ?? wall.top);
  if (!(top > bottom)) return null;
  return bottom <= wall.bottom + 1e-6 && top >= wall.top - 1e-6 ? null : { bottom, top };
}

/**
 * A door's pieces, each with the slice `u` of the picture it carries. Without Slow Doors, core's door at rest stands in.
 * `bars`: Slow Doors' own bars. `doorway` null: the leaves fill the whole wall. `endless`: Slow Doors gives the doorway no top. Elevations are in scene units.
 */
export function doorOf(doc, heights) {
  const door = doorPiecesOf(doc);
  if (door) {
    const doorway = doorwayNow(doc, door), top = given(doorway?.top);
    return { pieces: door.pieces.filter(carriesImage), bars: door.bars ?? [], doorway: clipDoorway(doorway, heights), endless: top !== null && !Number.isFinite(top) };
  }
  const { OPEN } = CONST.WALL_DOOR_STATES, raised = coreDoorHeights(doc, heights.bottom, heights.top, OPEN);
  return { pieces: coreDoorLeaves(doc, OPEN).filter(carriesImage).map(piece => ({ ...piece, ...raised })), bars: [], doorway: null, endless: false };
}

/** Tests the door's state: core's open leaves still count as pieces, though drawing clips them away. */
export const doorOpenClear = doc => isDoor(doc) && doc.ds === CONST.WALL_DOOR_STATES.OPEN;

/** Core reports no door movement, so a door counts as moving for this long after its state changes (ms). */
export const DOOR_MOVING_MS = 2500;
const changedAt = new Map();
export const doorStateChanged = doc => changedAt.set(doc.id, performance.now());

export const doorMoving = doc => isDoor(doc) && (isDoorMoving(doc) || performance.now() - (changedAt.get(doc.id) ?? -Infinity) < DOOR_MOVING_MS);
