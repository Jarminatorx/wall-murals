import { heightFromImageOn } from "../core/look/placement.js";
import { viewedWalls } from "../host/canvas.js";
import { flagsChanged, savedMural } from "../host/flags.js";
import { heightsApply, heightsChanged, saveWallTop, wallBounds } from "../host/heights.js";
import { isDoor } from "../murals/doors/pieces.js";
import { heightOfPicture, wallHeights } from "../murals/heights.js";
import { naturalOf } from "../murals/images/copies.js";
import { imageSrc, isGone } from "../murals/list.js";

/**
 * The Wall Top that Fit "Wall height from image" sets (an elevation, to 0.01), or null. `onLoad` runs once the
 * image's size is known.
 */
function imageTopOf(doc, f, onLoad) {
  if (!f || f.enabled === false || !heightFromImageOn(f) || isDoor(doc)) return null;
  const size = naturalOf(imageSrc(doc, f), onLoad);
  const height = size && heightOfPicture(doc, f, size);
  return height ? Math.round((wallHeights(doc).bottom + height) * 100) / 100 : null;
}

/** The active GM's client saves. The save returns through updateWall with the same top, which ends the loop. */
export function syncImageTop(doc) {
  if (!doc?.id || isGone(doc) || !heightsApply(doc.parent)) return;
  const gm = game.users?.activeGM;
  if (gm ? !gm.isSelf : !game.user?.isGM) return;
  const top = imageTopOf(doc, savedMural(doc), () => syncImageTop(doc));
  if (top === null || Math.abs(wallBounds(doc).top - top) < 0.005) return;
  saveWallTop(doc, top);
}

export const wallTop = {
  id: "wallTop",
  hooks: {
    createWall: doc => syncImageTop(doc),
    updateWall(doc, changes) {
      if (changes.c || flagsChanged(changes) || heightsChanged(changes)) syncImageTop(doc);
    },
    canvasReady() {
      for (const doc of viewedWalls()) syncImageTop(doc);
    }
  }
};
