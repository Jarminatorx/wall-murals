import * as fx from "../../../node_modules/panel-kit/lib/motion.js";
import { tileMode, imageQ } from "./placement.js";

/** One copy of the image in grid squares: the `size` fx.js takes. `grid` is px per square. */
function fxSizeOf(look, lenPx, heightPx, grid = 100) {
  const g = grid > 0 ? grid : 100;
  return { w: Math.max(1e-3, Math.abs(look.scaleX ?? 1) * lenPx / g), h: Math.max(1e-3, Math.abs(look.scaleY ?? 1) * heightPx / g) };
}

/** True for any fx.js motion. A still Swirl or Ripple counts: it bends the image. */
export const fxOn = look => !!(look?.spin || look?.pulse || (look?.drift && tileMode(look) !== "off") || look?.swirl || look?.swirlSpeed || look?.ripple > 0);

export const fxMovingLook = look => fx.fxMoving(look ?? {});

/** The time a wall's motions are at, in seconds. */
export const motionTime = wallId => fx.fxTime({ id: wallId });

/**
 * The look at time t (seconds). Spin, Pulse and Drift fold into Scale, Rotation and Offset once a frame, so they cost
 * nothing per pixel; Swirl and Ripple become the warp's uniforms, `fx`. `still` drops the moves and holds the warp at
 * t = 0. `lenPx` and `heightPx` measure the wall or doorway the image is on.
 */
export function animatedLook(look, t, { lenPx, heightPx, grid = 100 } = {}, { still = false } = {}) {
  if (!fxOn(look) || !(lenPx > 0) || !(heightPx > 0)) return look;
  const size = fxSizeOf(look, lenPx, heightPx, grid), tt = still || !Number.isFinite(t) ? 0 : t;
  const out = { ...look };
  if (!still) {
    const map = fx.fxMove(look, tt, size);
    if (map.moving) {
      out.rotation = (((look.rotation ?? 0) + map.angle) % 360 + 540) % 360 - 180;
      out.scaleX = look.scaleX * map.scale; out.scaleY = look.scaleY * map.scale;
      if (map.shift.x || map.shift.y) {
        // Drift runs along the axes Rotation sets and ignores Spin; it converts from px to shares of the wall.
        const a = map.shift.x * Math.abs(look.scaleX) * lenPx, b = map.shift.y * Math.abs(look.scaleY) * heightPx;
        const r = (look.rotation ?? 0) * Math.PI / 180, c = Math.cos(r), s = Math.sin(r);
        out.offsetX = look.offsetX + (a * c - b * s) / lenPx;
        out.offsetY = look.offsetY + (a * s + b * c) / heightPx;
      }
    }
  }
  if (look.swirl || look.swirlSpeed || look.ripple > 0) {
    // The twist stays on the still image's middle through Spin, Pulse and Drift.
    const cq = imageQ(out, 0.5 + (look.offsetX ?? 0), 0.5 + (look.offsetY ?? 0));
    out.fx = fx.fxUniforms(look, tt, size, { center: { x: cq[0], y: cq[1] } });
  } else delete out.fx;
  // In cycles, for the view through the glass.
  out.ripplePhase = (look.rippleSpeed * tt) % 1000;
  return out;
}
