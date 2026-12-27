import { MODULE_ID } from "../core/ids.js";

// Asked for at each call: Wall Profile attaches its api at init, and this module may load first.
const wallProfile = () => game.modules.get("wall-profile").api;

/** The floor of a level; of the viewed level for none. */
export const floorOf = level => wallProfile().floorAt({ level });

/** The floor under a vision source's line of sight. */
export const floorUnder = visionSource => wallProfile().floorAt({ source: visionSource });

// A wall with no bottom stands on the lowest floor among its levels, so its picture spans the same heights whichever level is viewed.
function lowestLevel(wallDoc) {
  const all = [...(canvas.scene?.levels ?? [])], ids = new Set(wallDoc?.levels);
  const own = all.filter(level => ids.has(level.id));
  return (own.length ? own : all).reduce((low, level) => (low && floorOf(low) <= floorOf(level) ? low : level), null);
}

/** A wall's { bottom, top } as sweeps use them, its bottom always finite; top is Infinity for a wall with none. */
export function wallBounds(wallDoc) {
  const level = lowestLevel(wallDoc);
  const { bottom, top } = wallProfile().sweepBounds(wallDoc, { level });
  return { bottom: Number.isFinite(bottom) ? bottom : floorOf(level), top };
}

/** A Token's or TokenDocument's eye, as an elevation. */
export const eyeOf = token => wallProfile().eye(token);

/** A token's eye above its feet, in scene units. */
export const tokenHeight = tokenDoc => eyeOf(tokenDoc) - (Number(tokenDoc.elevation) || 0);

/** Where a vision source looks over walls from: one point for every wall, so the shadows of walls that meet line up. */
export const leanPoint = visionSource => wallProfile().leanPoint(visionSource);

export const heightsApply = scene => wallProfile().heightsApply(scene);

export const heightsChanged = changes => wallProfile().heightsChanged(changes);

export function saveWallTop(wallDoc, top) {
  const { bottom } = wallProfile().getWallBounds(wallDoc);
  return wallDoc.update(wallProfile().wallBoundsUpdate(bottom, top));
}

export const DEFAULT_WALL_HEIGHT_CHANGED = "wallProfile.defaultWallHeightChanged";

/** The hook that says an edge another module gave Wall Profile was added, moved or removed; once a tick, with no word of which. */
export const EDGES_CHANGED = "wallProfile.edgesChanged";

export const WALL_TOP_FIELD = "flags.wall-profile.top";
export const WALL_HEIGHT_FIELDS = Object.freeze([WALL_TOP_FIELD, "flags.wall-profile.bottom"]);

/** Keeps a Wall Profile from before the panel kit's host from saving the wall window's fields a second time. */
export const answerWallProfile = () => wallProfile().registerProvider(MODULE_ID, { appliesWallChanges: () => true, ownsConfigField: () => true });
