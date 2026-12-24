import { animatedLook, motionTime } from "../core/look/motion.js";
import { MOTION_DEFAULTS, MOTION_TYPES, swayOffset, withSpeed } from "../core/sway.js";
import { pxPerUnit } from "../host/canvas.js";
import { savedMotion } from "../host/flags.js";

/** A wall document's active motions, with the defaults filled in. */
export function motionsOf(doc) {
  const saved = savedMotion(doc) ?? {};
  return Object.fromEntries(MOTION_TYPES.filter(type => saved[type]).map(type => [type, { ...MOTION_DEFAULTS[type], ...withSpeed(saved[type]) }]));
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
  mural.sway = sway ? swayOffset(sway, now, entry.phase) * pxPerUnit() / entry.doorLen : 0;
  if (sway) signature.push(mural.sway.toFixed(5));
  if (anim) {
    mural.look = animatedLook(entry.look0, motionTime(entry.wall), anim);
    signature.push(lookSignature(mural.look));
  }
  entry.sig = signature.join(":");
}
