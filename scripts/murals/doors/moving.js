import { viewedWalls } from "../../host/canvas.js";
import { onEdgesChanged } from "../../host/heights.js";
import { doorPiecesOf, isDoorMoving } from "../../host/slow-doors.js";
import { eachFrame } from "../../host/ticker.js";

/**
 * Calls `moved(docs)` with the doors, among those `follows(doc)` accepts, whose pieces are elsewhere than at the last look.
 * Wall Profile announces a change of edges after the frame has rendered, so a door that moves is looked at every frame too.
 */
export function followDoors({ follows, moved }) {
  const last = new Map();   // wall id → its pieces, as text
  let stop = null;

  function look() {
    const doors = viewedWalls().filter(doc => doc.door > 0 && follows(doc));
    const changed = doors.filter(doc => {
      const pieces = JSON.stringify(doorPiecesOf(doc)), was = last.get(doc.id);
      last.set(doc.id, pieces);
      return pieces !== was;
    });
    if (doors.some(isDoorMoving)) stop ??= eachFrame("doors", look);
    else rest();
    if (changed.length) moved(changed);
  }

  function rest() {
    stop?.();
    stop = null;
  }

  onEdgesChanged(() => { if (canvas.ready) look(); });
  Hooks.on("canvasTearDown", () => { rest(); last.clear(); });
}
