import { errorOnce } from "../core/report.js";

// Optional. Asked for at each call: Slow Doors attaches its api at init, and this module may load first.
function slowDoors() {
  const module = game.modules.get("slow-doors");
  return module?.active ? module.api : null;
}

export const slowDoorsRuns = () => !!slowDoors();

/**
 * A door as Slow Doors has it now: { state, open, live, doorway, pieces: [{ segment, u, bottom?, top? }], bars: [{ segment, bottom?, top? }] }, in scene units.
 * An older Slow Doors gives no `bars`.
 * Null without Slow Doors, for a wall that is no door, and where Slow Doors failed, so that core's door stands in.
 */
export function doorPiecesOf(wallDoc) {
  try { return slowDoors()?.doorPieces(wallDoc) ?? null; }
  catch (err) { errorOnce(`slow-doors.${wallDoc?.id}`, `Slow Doors gave no pieces for the door ${wallDoc?.id}; its mural follows Foundry's own door`, err); return null; }
}

/** Whether Slow Doors is moving the door now. Its pieces are `live` at rest too, where a panel stands in the doorway. */
export function isDoorMoving(wallDoc) {
  try { return slowDoors()?.isDoorMoving(wallDoc.id) ?? false; }
  catch (err) { errorOnce("slow-doors.isDoorMoving", "Slow Doors does not say which doors move; a mural on a moving door follows it a frame late", err); return false; }
}

export const isMoving = door => !!door && (!!door.live || door.state === "moving");

/** Whether Slow Doors draws the view through its own doors' glass; murals tinting it too would tint it twice. */
export function drawsDoorGlass() {
  const api = slowDoors();
  return !!api && !api.leavesGlassViewToMurals;
}

/** Its own row for the wall's top, by field name. */
export const WALL_TOP_ROW = "sd-height-wallTop";

/** A Slow Doors from before the panel kit's host saves every field of the wall window itself, and cannot be told to stop. */
export const savesWallWindow = () => slowDoorsRuns() && game.settings.settings.has("slow-doors.liveWallConfig");
