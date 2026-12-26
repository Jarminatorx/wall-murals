import { heightFromImageOn } from "../../core/look/placement.js";
import { WALL_TOP_FIELD } from "../../host/heights.js";
import { WALL_TOP_ROW } from "../../host/slow-doors.js";
import { text } from "../text.js";

/** Fit "Wall height from image" lets the image set the wall's top (features/wall-top.js), so the top's row locks. */
export function topLock(host) {
  let releases = null;
  const release = () => {
    for (const unlock of releases ?? []) unlock();
    releases = null;
  };
  return {
    follow(values) {
      const byImage = values.enabled && !values.door && heightFromImageOn(values);
      if (byImage === !!releases) return;
      if (byImage) releases = [WALL_TOP_FIELD, WALL_TOP_ROW].map(name => host.field(name).lock("wall-murals.fit", text("TopLocked")));
      else release();
    },
    release
  };
}
