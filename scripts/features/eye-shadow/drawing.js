import { zoom } from "../../host/canvas.js";
import { alive, dropTarget, sizedTarget } from "../../host/gpu.js";
import { redrawForced, stats, timedPaint } from "./instruments.js";
import { paintEyes } from "./paint.js";

/**
 * The mask as last drawn for the screen, over layout.rect: `rt` what is seen, `ort` what each pane lets by, multiplied into
 * the view, and `prt` the murals' own colour, added after it.
 */
export const drawing = { rt: null, ort: null, prt: null, layout: null, key: null, softDone: false, hasPaint: false };

/** Draws the plan unless it stands already, and returns whether it drew. */
export function draw(plan) {
  const { layout, key } = plan, forced = redrawForced();
  if (!forced && key === drawing.key && alive(drawing.rt)) {
    stats.kept++;
    return false;
  }
  for (const name of ["rt", "ort", "prt"]) drawing[name] = sizedTarget(drawing[name], layout.tw, layout.th);
  // Four samples a texel only where a texel is coarser than a screen px, at the GPU's size limit.
  const supersample = layout.texel * zoom() > 1.01;
  timedPaint(canvas.app.renderer, () => Object.assign(drawing, paintEyes(plan, drawing, { supersample })));
  Object.assign(drawing, { layout, key });
  stats.draws++;
  return true;
}

/** The next draw paints again, whatever its plan. */
export const forgetDrawing = () => { drawing.key = null; };

export function freeDrawing() {
  for (const name of ["rt", "ort", "prt"]) drawing[name] = dropTarget(drawing[name]);
  Object.assign(drawing, { key: null, hasPaint: false });
}
