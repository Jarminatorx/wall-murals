import { fxTime } from "../../node_modules/panel-kit/lib/motion.js";
import { animatedLook, MotionClock } from "../core/look/motion.js";
import { MOTION_DEFAULTS, MOTION_TYPES, swayAt, swayPace } from "../core/sway.js";
import { pxPerUnit } from "../host/canvas.js";
import { savedMotion } from "../host/flags.js";

/** One clock a wall, for its shadows and its card alike. Kept between scenes, so a redraw doesn't start the motions again. */
const clocks = new Map();
export function clockOf(wallId) {
  if (!clocks.has(wallId)) clocks.set(wallId, new MotionClock({ seed: fxTime({ id: wallId }), time: () => performance.now() }));
  return clocks.get(wallId);
}

/** How far a wall's sway leans now, in scene units. */
export const leanNow = (wallId, sway, phase, now = Date.now()) => swayAt(sway, clockOf(wallId).swings(swayPace(sway), now) + phase);

/** A motion that was saved without its amount is still: only api.motion.start fills in a default one. */
const SAVED_DEFAULTS = Object.freeze({ sway: { ...MOTION_DEFAULTS.sway, amount: 0 } });

/** A wall document's active motions, with the defaults filled in. */
export function motionsOf(doc) {
  const saved = savedMotion(doc) ?? {};
  return Object.fromEntries(MOTION_TYPES.filter(type => saved[type]).map(type => [type, { ...SAVED_DEFAULTS[type], ...saved[type] }]));
}

export const moves = entry => !!(entry.sway || entry.anim);

function lookSignature({ rotation, offsetX, offsetY, scaleX, scaleY, fx }) {
  const warp = fx ? [fx.A[0], fx.B[0], fx.D?.[0] ?? 0].map(v => v.toFixed(4)).join(",") : "";
  return `${rotation.toFixed(3)},${[offsetX, offsetY, scaleX, scaleY].map(v => v.toFixed(5)).join(",")},${warp}`;
}

/** Sets where a listed mural's motions stand now, and `sig`, which decides whether its masks redraw. */
export function pose(entry, now = Date.now()) {
  const { mural, sway, anim } = entry, signature = [entry.base];
  // A share of the wall's length.
  mural.sway = sway ? leanNow(entry.wall, sway, entry.phase, now) * pxPerUnit() / entry.doorLen : 0;
  if (sway) signature.push(mural.sway.toFixed(5));
  if (anim) {
    mural.look = animatedLook(entry.look0, clockOf(entry.wall), anim);
    signature.push(lookSignature(mural.look));
  }
  entry.sig = signature.join(":");
}
