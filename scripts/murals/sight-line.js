import { pixelReader } from "../core/image-copies/panes.js";
import { SIGHT, eyeRow, sightProfile, sightRuns } from "../core/sight/runs.js";
import { FROST_LIMITS } from "../core/sight/through-glass.js";
import { gridDistance, wallDocOf } from "../host/canvas.js";
import { isDoor } from "./doors/pieces.js";
import { placedLook } from "./effective-look.js";
import { heightOfPicture, wallHeights, wallLength } from "./heights.js";
import { pixelsFor } from "./images/copies.js";
import { imageSrc, muralFlags, sightFromImage } from "./list.js";
import { eyeLevel } from "./viewers.js";

/** Frosted glass shows shapes without detail. */
const frostedRuns = runs => runs.map(run => (run.kind === "open" ? { ...run, kind: "limited" } : run)).reduce((merged, run) => {
  if (merged.at(-1)?.kind === run.kind) merged.at(-1).to = run.to;
  else merged.push({ ...run });
  return merged;
}, []);

/**
 * A wall's sight runs for the mural settings `f` (saved or the sheet's), or null with no image yet.
 * `heights` and `eye` are elevations in scene units.
 */
export function sightFor(doc, f, pixels, heights, eye = eyeLevel()) {
  if (!pixels) return null;
  const length = wallLength(doc), { bottom } = heights, top = bottom + (heightOfPicture(doc, f, pixels) ?? heights.top - bottom);
  if (!(top > bottom) || !(length > 0)) return null;
  const look = placedLook(doc, f, { w: length, h: top - bottom }, pixels), frosted = look.frost >= FROST_LIMITS;
  const g = gridDistance(), v = eyeRow(eye, bottom, top);
  const columns = Math.max(32, Math.min(512, Math.ceil(length / g * 16)));
  const profile = sightProfile(look, pixelReader(pixels), { columns, v, vBand: SIGHT.eyeBand * g / (top - bottom) });
  const runs = sightRuns(profile, length / g);
  return { eye, v, bottom, top, lengthUnits: length, runs: frosted ? frostedRuns(runs) : runs, frosted };
}

/** The wall's sight runs at this client's eye level, or null on a door, on a wall with Sight as the wall, and while the image loads; `onLoad` then runs once it has. */
export function sightOf(wall, onLoad) {
  const doc = wallDocOf(wall);
  if (!sightFromImage(doc) || isDoor(doc)) return null;
  const f = muralFlags(doc);
  return sightFor(doc, f, pixelsFor(imageSrc(doc, f), onLoad), wallHeights(doc));
}
