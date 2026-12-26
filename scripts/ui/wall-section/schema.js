import { MURAL_FLAGS, SWAY_FLAGS } from "../../core/flag-schema.js";
import { MODULE_ID } from "../../core/ids.js";
import { muralField, swayField } from "../../host/flags.js";
import { WALL_HEIGHT_FIELDS } from "../../host/heights.js";
import { WALL_TOP_ROW } from "../../host/slow-doors.js";
import { defineSchema } from "../../../node_modules/panel-kit/lib/settings.js";
import { rowText } from "../text.js";

const KINDS = { bool: "boolean", text: "string", colour: "colour", choice: "choice", number: "number" };
const CONTROLS = { bool: "tick", text: "file", colour: "colour", choice: "choice", number: "slider" };
const NO_ROW = new Set(["glow"]);
/** The active GM's client saves the wall's top after a change of these, where Fit takes the height from the image (features/wall-top.js). */
const SETS_HEIGHT = new Set(["enabled", "source", "image", "fit", "baseTransparency"]);

// Slow Doors' row stands in for Wall Profile's, and the session then follows the row alone.
const HEIGHTS = [...WALL_HEIGHT_FIELDS, WALL_TOP_ROW];

/** A flag as the panel kit's store describes it. */
export const storedOf = ({ kind, default: value, min, max, options }) => ({
  kind: KINDS[kind], default: value,
  ...(Number.isFinite(min) && { min }), ...(Number.isFinite(max) && { max }), ...(options && { choices: options })
});

const settingOf = ([key, flag]) => ({
  key, stored: storedOf(flag),
  ...(!NO_ROW.has(key) && { shown: { control: CONTROLS[flag.kind] } }),
  ...(SETS_HEIGHT.has(key) && { follows: HEIGHTS })
});

const SWAY = "sway.";

export const muralSchema = defineSchema({
  module: MODULE_ID,
  name: key => (key.startsWith(SWAY) ? swayField(key.slice(SWAY.length)) : muralField(key)),
  text: rowText,
  settings: [...Object.entries(MURAL_FLAGS), ...Object.entries(SWAY_FLAGS).map(([key, flag]) => [`${SWAY}${key}`, flag])].map(settingOf)
});
