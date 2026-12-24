import { heightFromImageOn } from "../../core/look/placement.js";
import { wallHeightFields } from "../../host/heights.js";
import { slowDoorsSections } from "../../host/slow-doors.js";
import { text } from "../text.js";

/** Slow Doors puts its own row in place of Wall Profile's. */
const topRow = form => slowDoorsSections(form).wallTop ?? wallHeightFields(form)?.top.closest(".form-group") ?? null;

const CONTROLS = "input, select, button, range-picker, textarea";

/** The locked row of each form, and how to release it. */
const locks = new WeakMap();

function lock(row) {
  // What another module disabled stays disabled afterwards.
  const controls = [...row.querySelectorAll(CONTROLS)].filter(control => !control.disabled), note = document.createElement("p");
  for (const control of controls) control.disabled = true;
  row.classList.add("pwm-top-locked");
  row.title = text("TopLocked");
  note.className = "pwm-top-note hint";
  note.textContent = text("TopLocked");
  row.after(note);
  return () => {
    for (const control of controls) control.disabled = false;
    row.classList.remove("pwm-top-locked");
    row.title = "";
    note.remove();
  };
}

/** Fit "Wall height from image" lets the image set the wall's top (features/wall-top.js), so the top's row locks. */
export function lockTop(form, values) {
  const byImage = values.enabled && !values.door && heightFromImageOn(values), row = byImage ? topRow(form) : null, was = locks.get(form);
  if (row === (was?.row ?? null)) return;
  was?.release();
  locks.delete(form);
  if (row) locks.set(form, { row, release: lock(row) });
}
