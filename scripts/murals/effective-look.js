import { isBlank } from "../core/flag-schema.js";
import { lookFrom } from "../core/look/look.js";
import { placeLook } from "../core/look/placement.js";
import { isBaseAlone } from "../core/picture.js";
import { isDoor } from "./doors/pieces.js";

/**
 * The settings as they work on this wall. Fill on a door defaults to solid, so the wall round the doorway stops light.
 * A Base alone covers the wall, whatever Fit and Tile were left at.
 */
export function effectiveFlags(f, onDoor) {
  const placed = isBaseAlone(f) ? { ...f, fit: "stretch", tile: "repeat" } : f;
  return onDoor && isBlank(f.fillTransparency) ? { ...placed, fillTransparency: 0 } : placed;
}

export const wallLook = (doc, f) => lookFrom(effectiveFlags(f, isDoor(doc)));

/** wallLook with Fit worked out for a surface of `size`, { w, h } in scene units, and a picture of { w, h } in px. */
export const placedLook = (doc, f, size, picture) => placeLook(wallLook(doc, f), size.w / Math.max(1e-6, size.h), picture.w / picture.h, size);
