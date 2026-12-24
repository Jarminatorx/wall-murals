import { LOOK_VERSION } from "../flag-schema.js";
import { lookFrom } from "../look/look.js";

/**
 * A mural in world px, or null when it has no length or no height to cast. `slice` is the part of the image a door piece
 * carries, from one end of `line` to the other. A door leaf that rises into the lintel or sinks into the floor casts only
 * within `clip`, and its image stays fixed to it. `soft` is a width on the floor and the edges that fade outward: the
 * line's `start` and `end`, and `topAndBottom`. `solid` marks the wall round a doorway, which is all Fill.
 */
export function muralFrom({ line: [ax, ay, bx, by], bottom, top, clip = {}, slice = [0, 1], thickness = 0, soft = {}, solid = false, look = {} }) {
  const dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy);
  const lo = Math.max(bottom, clip.bottom ?? -Infinity), hi = Math.min(top, clip.top ?? Infinity);
  if (!(len > 1e-6) || !(top > bottom) || !(hi > lo)) return null;
  const ex = dx / len, ey = dy / len;
  return {
    ax, ay, bx, by, len, ex, ey, nx: -ey, ny: ex,
    half: Math.max(0, thickness) / 2,
    bottom, top, castBottom: lo, castTop: hi,
    u0: slice[0], u1: slice[1],
    look: lookFrom({ blend: LOOK_VERSION, ...look }),
    solid,
    soft: Math.max(0, soft.width ?? 0), softA: !!soft.start, softB: !!soft.end, softZ: !!soft.topAndBottom
  };
}

/** Turns the mural about its middle to face the light in plan, so a lone card (a tree) never shows its edge. */
export function faceLight(m, rig) {
  const cx = (m.ax + m.bx) / 2, cy = (m.ay + m.by) / 2;
  let dx, dy;
  if (rig.kind === "point") { dx = rig.x - cx; dy = rig.y - cy; } else { dx = rig.dx; dy = rig.dy; }
  const d = Math.hypot(dx, dy);
  if (!(d > 1e-6)) return m;
  // The image reads left to right as the light sees it; screen y runs south.
  const ex = dy / d, ey = -dx / d, h = m.len / 2;
  return { ...m, ax: cx - ex * h, ay: cy - ey * h, bx: cx + ex * h, by: cy + ey * h, ex, ey, nx: -ey, ny: ex };
}

/** The heights that cast, after the clip. */
export const castBottom = m => m.castBottom ?? m.bottom;

export const castTop = m => m.castTop ?? m.top;

/** A share along this piece as a share along the whole image. */
export const pieceU = (m, t) => (m.u0 ?? 0) + ((m.u1 ?? 1) - (m.u0 ?? 0)) * t;

/**
 * Groups of two or more pieces on one wall line and thickness, within `tol` px, as indices into `ms`. A ray crosses the
 * line once, so two pieces never stop the same ray and what they stop adds up. Multiplying their averages instead lets
 * light through at the seam: half stopped by each piece leaves ½ × ½ = ¼.
 */
export function lineGroups(ms, tol = 0.5) {
  const seen = new Set(), out = [];
  ms.forEach((A, i) => {
    if (!A || seen.has(i)) return;
    const g = [i];
    ms.forEach((B, k) => {
      if (k <= i || !B || seen.has(k) || Math.abs((A.half ?? 0) - (B.half ?? 0)) > tol) return;
      const off = (x, y) => (x - A.ax) * A.nx + (y - A.ay) * A.ny;
      if (Math.abs(off(B.ax, B.ay)) <= tol && Math.abs(off(B.bx, B.by)) <= tol) g.push(k);
    });
    if (g.length > 1) { g.forEach(k => seen.add(k)); out.push(g); }
  });
  return out;
}
