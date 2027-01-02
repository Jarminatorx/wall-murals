import { lookFrom } from "../../core/look/look.js";
import { fxMovingLook } from "../../core/look/motion.js";
import { heightFromImage, heightFromImageOn } from "../../core/look/placement.js";
import { phaseOf, swaying } from "../../core/sway.js";
import { gridDistance } from "../../host/canvas.js";
import { effectiveFlags } from "../../murals/effective-look.js";
import { pixelsFor } from "../../murals/images/copies.js";
import { imageSrc } from "../../murals/list.js";
import { clockOf, leanNow } from "../../murals/motion.js";
import { sightOnCard, wallOnCard } from "./wall.js";

/**
 * What a wall's card draws from an open window's values: the options for drawCard, the wall's measures, and whether anything
 * moves. `now` is an animation frame's time in ms; null draws it still. `onLoad` runs once the image has loaded.
 */
export function readCard(doc, unsaved, { now = null, onLoad }) {
  const { door } = unsaved, size = wallOnCard(doc, unsaved), pixels = pixelsFor(imageSrc(doc, unsaved), onLoad);
  if (pixels && !door && heightFromImageOn(unsaved)) size.height = heightFromImage(size.length, pixels.w, pixels.h) ?? size.height;
  const look = effectiveFlags(unsaved, door);
  const { sway } = unsaved.motion, moving = swaying(sway) || fxMovingLook(lookFrom(look));
  // The shadows use the same clock, so the card moves in step with them.
  const t = moving && now !== null ? clockOf(doc.id) : null;
  const lean = t !== null && sway && size.length > 0 ? leanNow(doc.id, sway, phaseOf(doc.id)) / size.length : 0;
  const { length, height, band } = size;
  return { opts: { pixels, look, length, height, band, t, sway: lean, gridUnits: gridDistance(), sight: sightOnCard(doc, unsaved) }, size, moving };
}
