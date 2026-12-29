import { faceLight } from "../../core/shadow/mural.js";
import { viewedWalls } from "../../host/canvas.js";
import { slowDoorsRuns } from "../../host/slow-doors.js";
import { isDoor } from "../../murals/doors/pieces.js";
import { imageFor } from "../../murals/images/copies.js";
import { current, imageSrc, sightFromImage } from "../../murals/list.js";
import { solidSight } from "../../murals/see-through.js";

/** Fixed whatever the Quality setting, so Quality leaves what a token sees unchanged. */
export const EYE_IMAGE = 1024;

export const eyeCopy = src => imageFor(src, EYE_IMAGE);

/** The picture the eye shadow draws the wall's mural from: "ready", "loading" or "failed". `onLoad` runs once a load under way ends. */
export function pictureState(doc, onLoad) {
  const { texture, error, promise } = eyeCopy(imageSrc(doc));
  if (texture) return "ready";
  if (error) return "failed";
  if (onLoad) promise.then(onLoad);
  return "loading";
}

/**
 * The loads that a fog commit must wait for: flat-sight.js shuts a wall while its picture loads, but Slow Doors stops sight
 * at a door by the door's own Sight alone. Looks at every wall, so it is for a commit and not for each frame.
 */
export function loadingDoors() {
  if (!slowDoorsRuns()) return [];
  return viewedWalls()
    .filter(doc => isDoor(doc) && doc.sight !== CONST.WALL_SENSE_TYPES.NORMAL && sightFromImage(doc) && imageSrc(doc))
    .map(doc => eyeCopy(imageSrc(doc))).filter(({ texture, error }) => !texture && !error).map(({ promise }) => promise);
}

/** The listed murals that sight passes by their picture, each with its picture's src. A door casts an eye shadow only from the pieces Slow Doors gives. */
export function sightMurals() {
  return current()
    // A mural that lets no sight by keeps the plain wall's.
    .filter(({ doc, jamb }) => !jamb && sightFromImage(doc) && !(isDoor(doc) && !slowDoorsRuns()) && !solidSight(doc))
    .map(e => ({ e, src: imageSrc(e.doc) }))
    .filter(({ src }) => src);
}

/** The mural as the eye at `rig` sees it. */
export function seenFrom({ face, mural }, rig) {
  const m = face ? faceLight(mural, rig) : mural;
  // Frost blurs the view beyond the glass and leaves the image on it sharp. Swirl and Ripple bend sight as they bend light.
  return { ...m, soft: 0, softA: false, softB: false, softZ: false, look: { ...m.look, frost: 0 }, frostSeen: Number(m.look.frost) };
}
