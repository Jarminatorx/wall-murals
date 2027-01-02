// The card uses the shadows' own maths (core/), so it shows what casts. It reads a small copy of the image to stay
// cheap enough to redraw on every slider step.

import { lookFrom } from "../../core/look/look.js";
import { animatedLook } from "../../core/look/motion.js";
import { placeLook } from "../../core/look/placement.js";
import { layoutOf } from "./layout.js";
import { eyeLine, outline, snapGuides } from "./lines.js";
import { paintPixels } from "./pixels.js";

function fitCanvas(canvas, { W, H }) {
  if (canvas.width !== W) canvas.width = W;
  if (canvas.height !== H) canvas.height = H;
  const g = canvas.getContext("2d");
  g.fillStyle = "#000";
  g.fillRect(0, 0, W, H);
  return g;
}

/**
 * `t` is the wall's MotionClock, or seconds (null: still), `sway` a share of the wall, `px` display px per canvas px. Returns the canvas's size, the
 * wall's rect (`inner`), the look before motion (`look`), the doorway's shares from the wall's top (`b0`, `b1`) and the
 * eye line's row (`eyeY`).
 */
export function drawCard(canvas, { pixels, look, length, height, band = null, width, maxHeight, frame = 0, box = null, t = null, sway = 0, gridUnits = 5, sight = null, mode = "lit", outside = false, guides = null, px = 1 }) {
  const layout = layoutOf({ length, height, band, box, width, maxHeight, frame }), { w, h, W, H, b0, b1, bandShare } = layout;
  const q = 1 / px;
  const placed = placeLook(lookFrom(look), w / (h * bandShare), pixels ? pixels.w / pixels.h : 0, { w: length, h: height * bandShare });
  const surface = { lenPx: w, heightPx: h * bandShare, grid: (w / length) * gridUnits };
  const moved = length > 0 ? animatedLook(placed, t, surface, { still: t === null }) : placed;
  const g = fitCanvas(canvas, layout);
  paintPixels(g, layout, { pixels, look: moved, sway, mode, outside, cell: Math.max(2, 8 * q) });
  if (layout.pad > 0) outline(g, layout, band, q);
  const eyeY = sight ? eyeLine(g, layout, sight, q) : null;
  if (guides) snapGuides(g, layout, guides, q);
  return { w: W, h: H, inner: { x: layout.x, y: layout.y, w, h }, look: placed, b0, b1, eyeY };
}
