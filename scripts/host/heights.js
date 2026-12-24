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

/** The top of a wall whose own top is emptied: Default Wall Height above its bottom, or none. */
export function topWithoutOwn(bottom) {
  const height = wallProfile().defaultWallHeight();
  return height > 0 ? bottom + height : Infinity;
}

/** A Token's or TokenDocument's eye, as an elevation. */
export const eyeOf = token => wallProfile().eye(token);

/** A token's eye above its feet, in scene units. */
export const tokenHeight = tokenDoc => eyeOf(tokenDoc) - (Number(tokenDoc.elevation) || 0);

/** Where a vision source looks over walls from: one point for every wall, so the shadows of walls that meet line up. */
export const leanPoint = visionSource => wallProfile().leanPoint(visionSource);

/** How much of its lean a vision source has at the wall: 1 against it, 0 out of range or with Lean off. */
export const leanFade = (visionSource, [ax, ay, bx, by]) => wallProfile().leanFade(visionSource, { x: ax, y: ay }, { x: bx, y: by });

export const heightsApply = scene => wallProfile().heightsApply(scene);

export const heightsChanged = changes => wallProfile().heightsChanged(changes);

export function saveWallTop(wallDoc, top) {
  const { bottom } = wallProfile().getWallBounds(wallDoc);
  return wallDoc.update(wallProfile().wallBoundsUpdate(bottom, top));
}

export const onDefaultWallHeightChanged = listener => Hooks.on("wallProfile.defaultWallHeightChanged", listener);

/** An edge that another module gave Wall Profile was added, moved or removed; once a tick, with no word of which. */
export const onEdgesChanged = listener => Hooks.on("wallProfile.edgesChanged", listener);

/** Wall Profile's section of a wall's window and its two fields; null where it adds none. */
export function wallHeightFields(root) {
  const section = wallProfile().wallConfigSection(root);
  if (!section) return null;
  const field = key => section.querySelector(`[name="flags.wall-profile.${key}"]`);
  return { section, top: field("top"), bottom: field("bottom") };
}
