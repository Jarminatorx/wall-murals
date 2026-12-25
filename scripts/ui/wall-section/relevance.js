// A row that does nothing beside the other settings greys out in place, since hiding it would move the rest. It can
// still be set. The preview window copies the grey.

import { PATTERN_FLAGS } from "../../core/flag-schema.js";
import { slowDoorsRuns } from "../../host/slow-doors.js";
import { kit } from "../panel.js";
import { text } from "../text.js";
import { fieldOf, rowOf } from "./form.js";

const PATTERN_KEYS = Object.keys(PATTERN_FLAGS);
const SIGHT_KEYS = ["sightDensity", "sightTint"];
const FILL_KEYS = ["fillColor", "fillTransparency"];
const DRIFT_KEYS = ["drift", "driftAngle"];
const RULED_KEYS = [...PATTERN_KEYS, ...SIGHT_KEYS, ...FILL_KEYS, ...DRIFT_KEYS, "image", "fit", "tile"];

/** A splatter always uses the seed. Bars run up the wall, so they have no gap that way. */
function idlePatternKeys({ pattern, patternRandom }) {
  const idle = pattern === "bars" ? ["patternGapY"] : [];
  return pattern === "splatter" || patternRandom > 0 ? idle : [...idle, "patternSeed"];
}

/** The settings that do nothing for these values. A pattern tiles itself, and a tiled picture leaves no wall for Fill. */
export function idleKeys(values) {
  const isPattern = values.source === "pattern", tiled = isPattern || values.tile !== "off";
  return [
    ...(isPattern ? ["image", "fit", "tile", ...idlePatternKeys(values)] : PATTERN_KEYS),
    ...(values.sight === "image" ? [] : SIGHT_KEYS),
    ...(tiled ? FILL_KEYS : DRIFT_KEYS)
  ];
}

export function showRelevance(section, values) {
  const idle = new Set(idleKeys(values));
  for (const key of RULED_KEYS) kit.dim(rowOf(section, key), "idle", idle.has(key));
  for (const key of ["fit", "tile"]) rowOf(section, key).title = idle.has(key) ? text("PatternTiles") : "";
  for (const key of FILL_KEYS) for (const control of rowOf(section, key).querySelectorAll("input, color-picker")) control.disabled = idle.has(key);
}

function explain(row, words) {
  if (words) row.dataset.tooltip = words;
  else delete row.dataset.tooltip;
}

/** A door keeps its own height, and its leaves stand where the door puts them. */
export function lockForDoor(section, { door, image, source }) {
  const fit = fieldOf(section, "fit"), height = fit.querySelector('option[value="height"]');
  height.disabled = door;
  if (door && height.selected) fit.value = "";
  const face = rowOf(section, "face");
  fieldOf(section, "face").disabled = door;
  kit.dim(face, "door", door);
  explain(face, door && text("FaceDoorLocked"));
  // On a door, sight needs Slow Doors' pieces and a picture. The choice takes effect once both exist.
  const sight = rowOf(section, "sight"), works = slowDoorsRuns() && (source === "pattern" || !!image.trim());
  kit.dim(sight, "door", door && !works);
  explain(sight, door && text(works ? "SightDoor" : "SightDoorOff"));
}
