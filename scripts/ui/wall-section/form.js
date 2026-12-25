import { isBlank, MURAL_FLAGS, SWAY_FLAGS } from "../../core/flag-schema.js";
import { muralField, swayField } from "../../host/flags.js";
import { wallHeightFields } from "../../host/heights.js";

const named = (root, name) => root.querySelector(`[name="${name}"]`);

export const fieldOf = (root, key) => named(root, muralField(key));
export const rowOf = (root, key) => fieldOf(root, key).closest(".wm-row");
export const lightField = form => named(form, "light");
export const doorField = form => named(form, "door");

// A blank choice is its default.
const READERS = {
  bool: field => field.checked,
  choice: (field, flag) => field.value || flag.default,
  number: field => (isBlank(field.value) ? null : Number(field.value))
};

const read = (field, flag) => (READERS[flag.kind] ?? (({ value }) => String(value ?? "")))(field, flag);

/** A setting without a row is left out. */
function readFlags(form, flags, nameOf) {
  const fields = Object.entries(flags).map(([key, flag]) => [key, flag, named(form, nameOf(key))]);
  return Object.fromEntries(fields.filter(([, , field]) => field).map(([key, flag, field]) => [key, read(field, flag)]));
}

const edited = field => !!field && field.value !== field.defaultValue;

/** Unsaved heights only: an unchanged field may be older than the wall, whose heights also change on the canvas. */
function editedHeights(form) {
  const { top, bottom } = wallHeightFields(form) ?? {}, heights = {};
  if (edited(top)) heights.wallTop = isBlank(top.value) ? Infinity : Number(top.value);
  if (edited(bottom) && !isBlank(bottom.value)) heights.wallBottom = Number(bottom.value);
  return heights;
}

/** The mural's settings as the form has them, with `door`, `motion`, and the wall's heights where they were edited. */
export function readForm(form, doc) {
  return {
    ...readFlags(form, MURAL_FLAGS, muralField), ...editedHeights(form),
    motion: { sway: readFlags(form, SWAY_FLAGS, swayField) },
    door: Number(doorField(form)?.value ?? doc.door) > 0
  };
}
