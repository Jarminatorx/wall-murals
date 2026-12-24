import * as fx from "../../../node_modules/panel-kit/fx.js";
import { LOOK_FLAGS, readFlag } from "../flag-schema.js";
import { tileMode, imageQ } from "./placement.js";

/** Murals saved before Ripple had a size keep their old waves: this many to the wall's height. */
const OLD_RIPPLE_WAVES = 3;

/** Their Ripple size, in grid squares, on a wall this many squares high. */
export const oldRippleSize = squares => readFlag(LOOK_FLAGS.rippleSize, squares / OLD_RIPPLE_WAVES);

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
  let L = look;
  if (L.rippleOld) L = { ...L, rippleSize: oldRippleSize(heightPx / (grid > 0 ? grid : 100)), rippleOld: false };
  const size = fxSizeOf(L, lenPx, heightPx, grid), tt = still || !Number.isFinite(t) ? 0 : t;
  const out = { ...L };
  if (!still) {
    const map = fx.fxMove(L, tt, size);
    if (map.moving) {
      out.rotation = (((L.rotation ?? 0) + map.angle) % 360 + 540) % 360 - 180;
      out.scaleX = L.scaleX * map.scale; out.scaleY = L.scaleY * map.scale;
      if (map.shift.x || map.shift.y) {
        // Drift runs along the axes Rotation sets and ignores Spin; it converts from px to shares of the wall.
        const a = map.shift.x * Math.abs(L.scaleX) * lenPx, b = map.shift.y * Math.abs(L.scaleY) * heightPx;
        const r = (L.rotation ?? 0) * Math.PI / 180, c = Math.cos(r), s = Math.sin(r);
        out.offsetX = L.offsetX + (a * c - b * s) / lenPx;
        out.offsetY = L.offsetY + (a * s + b * c) / heightPx;
      }
    }
  }
  if (L.swirl || L.swirlSpeed || L.ripple > 0) {
    // The twist stays on the still image's middle through Spin, Pulse and Drift.
    const cq = imageQ(out, 0.5 + (L.offsetX ?? 0), 0.5 + (L.offsetY ?? 0));
    out.fx = fx.fxUniforms(L, tt, size, { center: { x: cq[0], y: cq[1] } });
  } else delete out.fx;
  // In cycles, for the view through the glass.
  out.ripplePhase = (L.rippleSpeed * tt) % 1000;
  return out;
}
