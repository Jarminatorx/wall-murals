import { LOOK_VERSION } from "../flag-schema.js";
import { lookFrom } from "../look/look.js";

/** A mural from its wall (world px), or null when it has no length or no height to cast. */
export function muralFrom({ ax, ay, bx, by, bottom, top, thickness = 0, u0 = 0, u1 = 1, clipBottom = -Infinity, clipTop = Infinity, solid = false, soft = 0, softA = false, softB = false, softZ = false, ...look }) {
  const dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy);
  // A door leaf rising into the lintel or sinking into the floor casts only within the clip; its image stays fixed to it.
  const lo = Math.max(bottom, clipBottom), hi = Math.min(top, clipTop);
  if (!(len > 1e-6) || !(top > bottom) || !(hi > lo)) return null;
  const ex = dx / len, ey = dy / len;
  const L = lookFrom({ blend: LOOK_VERSION, ...look });
  return {
    ax, ay, bx, by, len, ex, ey, nx: -ey, ny: ex,
    half: Math.max(0, Number(thickness) || 0) / 2,
    bottom, top, castBottom: lo, castTop: hi,
    // The slice of the image a door piece carries, from its end a to its end b.
    u0: Number.isFinite(u0) ? u0 : 0, u1: Number.isFinite(u1) ? u1 : 1,
    look: L,
    // The wall round a doorway: all Fill.
    solid: !!solid,
    // `soft` is a width on the floor in px; the flags mark the edges that fade outward (EDGE_SOFT).
    soft: Math.max(0, Number(soft) || 0), softA: !!softA, softB: !!softB, softZ: !!softZ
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
