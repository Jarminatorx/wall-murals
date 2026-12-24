import { queueWall } from "../../features/flat-sight.js";
import { queueAll } from "../../features/light-masks/index.js";
import { announceGlassPaced } from "../../murals/doors/announce.js";
import { previewMural } from "../../murals/list.js";

/** Shows unsaved values on the canvas, or with null the wall's saved ones. */
export function previewOnCanvas(id, values) {
  if (!previewMural(id, values)) return;
  queueAll();
  announceGlassPaced(id);
  queueWall(id);
}
