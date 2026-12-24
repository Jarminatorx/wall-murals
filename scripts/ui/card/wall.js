// A wall as its card shows it. `unsaved` holds an open window's values, whose `wallBottom` and `wallTop` stand in for the
// wall's own; a `wallTop` of Infinity is an emptied field.

import { eyeRow } from "../../core/sight/runs.js";
import { savedMural } from "../../host/flags.js";
import { topWithoutOwn, wallBounds } from "../../host/heights.js";
import { doorOf, isDoor } from "../../murals/doors/pieces.js";
import { muralTop, wallLength } from "../../murals/heights.js";
import { pixelsFor } from "../../murals/images/copies.js";
import { imageSrc } from "../../murals/list.js";
import { sightFor } from "../../murals/sight-line.js";
import { cardEye } from "../../murals/viewers.js";

function boundsOf(doc, { wallBottom, wallTop }) {
  const saved = wallBounds(doc), bottom = wallBottom ?? saved.bottom;
  return { bottom, top: wallTop === Infinity ? topWithoutOwn(bottom) : wallTop ?? saved.top };
}

/**
 * Its measures in scene units. `band` is the doorway, as shares of the height from the top; `endless` says which of "wall"
 * and "door" has no top and stands at a stand-in height.
 */
export function wallOnCard(doc, unsaved = {}) {
  const { bottom, top: ownTop } = boundsOf(doc, unsaved), top = muralTop(bottom, ownTop);
  const wall = { length: wallLength(doc), height: Math.max(0, top - bottom), units: canvas.scene.grid.units, endless: Number.isFinite(ownTop) ? null : "wall", band: null };
  if (unsaved.door === false || !isDoor(doc)) return wall;
  const { doorway, endless } = doorOf(doc, { bottom, top }), doorEnd = endless ? "door" : null;
  if (!(doorway?.top > bottom)) return { ...wall, endless: doorEnd ?? wall.endless };
  // The card stands to Door Top on a Slow Doors door.
  const height = doorway.top - bottom;
  return { ...wall, height, endless: doorEnd, band: { from: 0, to: (doorway.top - doorway.bottom) / height } };
}

/** What sight does along the wall. `eyeOnly`: the eye's height alone, for Sight as the wall and for an image still loading. */
export function sightOnCard(doc, unsaved) {
  const mural = { ...savedMural(doc), ...unsaved }, { bottom } = boundsOf(doc, unsaved), { height } = wallOnCard(doc, unsaved);
  const { eye, token } = cardEye(), who = token?.name ?? null, top = bottom + height;
  const seen = mural.sight === "image" ? sightFor(doc, mural, pixelsFor(imageSrc(doc, mural)), { bottom, top }, eye) : null;
  if (seen) return { ...seen, who };
  return height > 0 ? { eye, v: eyeRow(eye, bottom, top), runs: [], who, eyeOnly: true } : null;
}
