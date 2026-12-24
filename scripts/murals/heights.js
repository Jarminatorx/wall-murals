import { heightFromImage, heightFromImageOn } from "../core/look/placement.js";
import { pxPerUnit } from "../host/canvas.js";
import { wallBounds } from "../host/heights.js";
import { muralHeight } from "../host/settings.js";
import { isDoor } from "./doors/pieces.js";

/** The top of a mural on a wall from `bottom` to `top`, which is Infinity for a wall with none. */
export const muralTop = (bottom, top) => (Number.isFinite(top) ? top : bottom + muralHeight());

/** A wall's { bottom, top } as its mural stands on it, both finite. */
export function wallHeights(doc) {
  const { bottom, top } = wallBounds(doc);
  return { bottom, top: muralTop(bottom, top) };
}

/** In scene units. */
export function wallLength({ c: [ax, ay, bx, by] }) {
  return Math.hypot(bx - ax, by - ay) / pxPerUnit();
}

/** How high a picture `w` × `h` stands where Fit takes the wall's height from it; null elsewhere, and on a door. */
export const heightOfPicture = (doc, f, { w, h }) => (heightFromImageOn(f) && !isDoor(doc) ? heightFromImage(wallLength(doc), w, h) : null);
