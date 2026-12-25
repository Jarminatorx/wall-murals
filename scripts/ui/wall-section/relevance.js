import { PATTERN_FLAGS } from "../../core/flag-schema.js";
import { muralField } from "../../host/flags.js";
import { slowDoorsRuns } from "../../host/slow-doors.js";
import { kit } from "../panel.js";
import { text } from "../text.js";

const PATTERN_KEYS = Object.keys(PATTERN_FLAGS);
const SIGHT_KEYS = ["sightDensity", "sightTint"];
const FILL_KEYS = ["fillColor", "fillTransparency"];
const DRIFT_KEYS = ["drift", "driftAngle"];
const RULED_KEYS = [...PATTERN_KEYS, ...SIGHT_KEYS, ...FILL_KEYS, ...DRIFT_KEYS, "image", "fit", "tile", "face"];

export const fieldOf = (root, key) => root.querySelector(`[name="${muralField(key)}"]`);
export const rowOf = (root, key) => fieldOf(root, key)?.closest(".wm-row") ?? null;

/**
 * The settings that cannot apply beside the other choices. A pattern tiles itself, a tiled picture leaves no wall for
 * Fill, bars run up the wall and have no gap that way, and a door's leaves stand where the door puts them.
 */
export function unusedKeys({ source, tile, sight, pattern, door }) {
  const isPattern = source === "pattern", tiled = isPattern || tile !== "off";
  return [
    ...(isPattern ? ["image", "fit", "tile", ...(pattern === "bars" ? ["patternGapY"] : [])] : PATTERN_KEYS),
    ...(sight === "image" ? [] : SIGHT_KEYS),
    ...(tiled ? FILL_KEYS : DRIFT_KEYS),
    ...(door ? ["face"] : [])
  ];
}

/** The seed waits for some randomness. A splatter always uses it. */
const seedWaits = ({ pattern, patternRandom }) => pattern !== "splatter" && !(patternRandom > 0);

/** Hides the rows that cannot apply, in the wall window or the preview window. Returns whether any came or went. */
export function hideUnused(root, values) {
  const unused = new Set(unusedKeys(values));
  let changed = false;
  for (const key of RULED_KEYS) {
    const row = rowOf(root, key);
    if (!row || row.hidden === unused.has(key)) continue;
    row.hidden = unused.has(key);
    changed = true;
  }
  return changed;
}

function explain(row, words) {
  if (words) row.dataset.tooltip = words;
  else delete row.dataset.tooltip;
}

/** On a door, sight needs Slow Doors' pieces and a picture. The choice takes effect once both exist. */
function showDoorSight(section, { door, image, source }) {
  const row = rowOf(section, "sight"), works = slowDoorsRuns() && (source === "pattern" || !!image.trim());
  kit.dim(row, "door", door && !works);
  explain(row, door && text(works ? "SightDoor" : "SightDoorOff"));
}

/** A row that waits on another row's value is dimmed, and can still be set. */
export function showRelevance(section, values) {
  kit.dim(rowOf(section, "patternSeed"), "waits", seedWaits(values));
  showDoorSight(section, values);
  return hideUnused(section, values);
}
