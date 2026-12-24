import { viewedWalls } from "../../host/canvas.js";
import { isDoor } from "./pieces.js";

const PACE_MS = 100;
const paced = new Map();   // wall id → the timer of its next word

function tell(doc) {
  paced.delete(doc.id);
  Hooks.callAll("penumbraWallMurals.glassChanged", doc);
}

/** Tells Slow Doors to read tintsLight again for the doors `test` accepts, where no updateWall follows: an image loaded, or a sheet previews. */
export function announceGlass(test) {
  if (!canvas.ready) return;
  for (const doc of viewedWalls()) if (isDoor(doc) && test(doc)) tell(doc);
}

/** At most once every 100 ms a door, for a slider drag. */
export function announceGlassPaced(id) {
  if (!canvas.ready || paced.has(id)) return;
  const doc = viewedWalls().find(wall => wall.id === id);
  if (isDoor(doc)) paced.set(id, setTimeout(() => tell(doc), PACE_MS));
}
