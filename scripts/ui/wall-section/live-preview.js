import { queueWall } from "../../features/flat-sight.js";
import { queueAll } from "../../features/light-masks/index.js";
import { announceGlassPaced } from "../../murals/doors/announce.js";
import { markStale, previewMural } from "../../murals/list.js";

function redraw(id) {
  queueAll();
  announceGlassPaced(id);
  queueWall(id);
}

/** The wall holds each edit of a live window. Beside a Slow Doors from before the host it does not, so its values are kept here. */
export function showOnCanvas({ session, document: doc }, values) {
  if (session.live) markStale();
  else previewMural(doc.id, values);
  redraw(doc.id);
}

export function forgetPreview({ document: doc }) {
  if (previewMural(doc.id, null)) redraw(doc.id);
}
