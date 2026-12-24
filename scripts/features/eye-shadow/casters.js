import { faceLight } from "../../core/shadow/mural.js";
import { slowDoorsRuns } from "../../host/slow-doors.js";
import { isDoor } from "../../murals/doors/pieces.js";
import { imageFor } from "../../murals/images/copies.js";
import { current, imageSrc, sightFromImage } from "../../murals/list.js";
import { solidSight } from "../../murals/see-through.js";

/** Fixed whatever the Quality setting, so Quality leaves what a token sees unchanged. */
export const EYE_IMAGE = 1024;

export const eyeCopy = src => imageFor(src, EYE_IMAGE);

/** Whether the eye shadow has the picture it draws the wall's mural from; `onLoad` runs once one under way has loaded. */
export function hasPicture(doc, onLoad) {
  const { texture, error, promise } = eyeCopy(imageSrc(doc));
  if (!texture && !error) promise.then(onLoad);
  return !!texture;
}

/** The listed murals that sight passes by their picture, each with its picture's src. A door casts an eye shadow only from the pieces Slow Doors gives. */
export function sightMurals() {
  return current()
    // A mural that lets no sight by keeps the plain wall's.
    .filter(({ doc }) => sightFromImage(doc) && !(isDoor(doc) && !slowDoorsRuns()) && !solidSight(doc))
    .map(e => ({ e, src: imageSrc(e.doc) }))
    .filter(({ src }) => src);
}

/** The mural as the eye at `rig` sees it. */
export function seenFrom({ face, mural }, rig) {
  const m = face ? faceLight(mural, rig) : mural;
  // Frost blurs the view beyond the glass and leaves the image on it sharp. Swirl and Ripple bend sight as they bend light.
  return { ...m, soft: 0, softA: false, softB: false, softZ: false, look: { ...m.look, frost: 0 }, frostSeen: Number(m.look.frost) };
}
