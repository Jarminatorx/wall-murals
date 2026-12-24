// The rows that the wall window and the preview window share. `values` holds a mural's settings, saved or from the form.

import { FX_FIELDS } from "../../node_modules/panel-kit/fx.js";
import { LOOK_FLAGS } from "../core/flag-schema.js";
import { LOOK_DEFAULTS } from "../core/look/look.js";
import { muralField, swayField } from "../host/flags.js";
import { kit } from "./panel.js";
import { rowText, text } from "./text.js";

const { escapeAttr } = kit;

/** Shown where a scene's units belong. Units are typed by the GM. */
export const unitsHtml = () => kit.escapeHtml(canvas.scene.grid.units);

/** Rows from the kit's field descriptions. */
export const muralRows = (values, fields, group) => kit.rows.fields(muralField(), values, fields, { text: rowText, group });

/** A slider over a setting's range. With `mid`, that value sits at the slider's middle. */
export const slider = (flags, key, step, more = {}) => ({ key, min: flags[key].min, max: flags[key].max, default: flags[key].default, step, ...more });

export const tickRow = (values, key) =>
  kit.ui.row(rowText(key), rowText(`${key}Hint`), `<input type="checkbox" name="${muralField(key)}" ${values[key] === true ? "checked" : ""}>`);

export function imageRow({ image }, onDoor) {
  const hint = onDoor ? `${text("ImageHint")} ${text("DoorImageHint")}` : text("ImageHint");
  const doorButton = onDoor ? `<button type="button" class="wm-door-image" data-tooltip="${escapeAttr(text("UseDoorImage"))}"><i class="fa-solid fa-door-closed"></i></button>` : "";
  return kit.ui.row(text("Image"), hint, `<div class="wm-ctl"><file-picker name="${muralField("image")}" type="image" value="${escapeAttr(image)}"></file-picker>${doorButton}</div>`);
}

// These three multiply, so 1 sits in the middle.
const COLOUR_FIELDS = [
  slider(LOOK_FLAGS, "colourGain", 0.01, { mid: 1 }),
  slider(LOOK_FLAGS, "colourGamma", 0.01, { mid: 1 }),
  slider(LOOK_FLAGS, "colourLift", 0.01),
  slider(LOOK_FLAGS, "saturation", 0.01, { mid: 1 }),
  { key: "tint", colour: true, default: LOOK_DEFAULTS.tint }
];

export const colourRows = values => muralRows(values, COLOUR_FIELDS, "colour") + tickRow(values, "colourInvert");

const ALPHA_FIELDS = ["alphaGain", "alphaGamma", "alphaLift"].map(key => slider(LOOK_FLAGS, key, 0.05));

const BASE_FIELDS = [
  { key: "baseColor", colour: true, default: LOOK_DEFAULTS.baseColor },
  slider(LOOK_FLAGS, "baseTransparency", 0.05)
];

export const alphaRows = values => muralRows(values, ALPHA_FIELDS, "alpha") + tickRow(values, "alphaInvert") + muralRows(values, BASE_FIELDS, "alpha");

/** A door's Fill defaults to 0: the wall round the doorway is solid. */
const placementFields = onDoor => [
  { key: "fit", options: LOOK_FLAGS.fit.options, default: LOOK_DEFAULTS.fit },
  { key: "tile", options: LOOK_FLAGS.tile.options, default: LOOK_DEFAULTS.tile },
  { key: "scale", pair: ["scaleX", "scaleY"], step: 0.05, default: LOOK_DEFAULTS.scaleX, link: true },
  { key: "offset", pair: ["offsetX", "offsetY"], step: 0.05, default: LOOK_DEFAULTS.offsetX },
  { key: "rotation", min: -180, max: 180, step: 1, unit: "°", default: LOOK_DEFAULTS.rotation },
  { key: "fillColor", colour: true, default: LOOK_DEFAULTS.fillColor },
  { key: "fillTransparency", min: 0, max: 1, step: 0.05, default: onDoor ? 0 : LOOK_DEFAULTS.fillTransparency }
];

export const placementRows = (values, onDoor) => muralRows(values, placementFields(onDoor), "place");

const MOTION_FIELDS = FX_FIELDS.filter(({ key }) => key !== "tile");

/** `sway`: the saved motion, or the form's. */
export function motionRows(values, sway = {}) {
  const fields = [
    { key: "amount", min: 0, max: 5, step: 0.1, default: 0, unit: unitsHtml() },
    { key: "speed", min: 0.05, max: 2, step: 0.05, default: 0.25, needs: "amount" },
    { key: "gust", min: 0, max: 1, step: 0.05, default: 0.5, needs: "amount" }
  ];
  return muralRows(values, MOTION_FIELDS, "fx")
    + kit.rows.fields(swayField, sway, fields, { text: key => text(`Sway${key[0].toUpperCase()}${key.slice(1)}`), group: "sway" });
}

const COLOURS = ["tint", "baseColor", "fillColor"];

/** What the right-click menu's Reset puts in a field: "" clears it to its default, undefined offers no Reset. */
export function resetValueOf(field) {
  const key = COLOURS.find(colour => field.name === muralField(colour));
  if (key) return LOOK_DEFAULTS[key];
  if (field.type === "checkbox" || field.tagName === "SELECT") return undefined;
  const { placeholder } = kit.weightedOf(field)?.box ?? field;
  return placeholder ? "" : undefined;
}
