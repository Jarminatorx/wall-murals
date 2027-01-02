import { ramp } from "../look/wall-texel.js";
import { bulbGap } from "./rig.js";

/*
 * Penumbra draws the shadows of the plain walls beside a door, and the two masks multiply. Where the door meets a wall each
 * stops half the bulb, and multiplied averages let a quarter of the light through. So a door's piece is averaged over the
 * bulb points that the walls beside it leave open, which holds for a leaf at any angle. For light only.
 */

/** How soon walls that hide the whole bulb count as no piece at all: small, so the seam stays dark, and past one step of an 8-bit mask. */
export const JAMB_EASE = 0.01;

/**
 * The neighbouring walls that run straight on from a door's `line`: { start, end }, each null or { from, reach }, `from` being
 * the neighbour's index and `reach` how far along it runs (px). `height(i)` picks between two at the same end: the taller wins.
 */
export function jambsOf([ax, ay, bx, by], neighbours, height = () => 0, tol = 0.5) {
  const beside = { start: null, end: null }, len = Math.hypot(bx - ax, by - ay);
  if (!(len > 1e-6)) return beside;
  const ex = (bx - ax) / len, ey = (by - ay) / len;
  neighbours.forEach(([cx, cy, dx, dy], from) => {
    if ([[cx, cy], [dx, dy]].some(([x, y]) => Math.abs((x - ax) * ey - (y - ay) * ex) > tol)) return;
    const along = [[cx, cy], [dx, dy]].map(([x, y]) => (x - ax) * ex + (y - ay) * ey), lo = Math.min(...along), hi = Math.max(...along);
    const side = Math.abs(hi) <= tol ? "start" : Math.abs(lo - len) <= tol ? "end" : null, reach = side === "start" ? -lo : hi - len;
    if (!side || !(reach > tol)) return;
    if (!beside[side] || height(from) > height(beside[side].from)) beside[side] = { from, reach };
  });
  return beside;
}

/**
 * The share of one bulb point's light that the walls round a doorway stop on its way from O along V. `way`: the door's line
 * (ax, ay, ex, ey, len), `start` and `end`: { reach, bottom, top } or null, and `lintel`: [bottom, sill, head, top], the wall
 * below and above the doorway, or null. In px. Shader twin: wayStops.
 */
export function wayStops(way, rig, O, V, n) {
  const rx = O[0] - way.ax, ry = O[1] - way.ay, dv = V[1] * way.ex - V[0] * way.ey;
  if (Math.abs(dv) < 1e-9) return 0;
  const t = -(ry * way.ex - rx * way.ey) / dv;
  if (t < 0 || t > 1) return 0;
  const a = rx * way.ex + ry * way.ey + t * (V[0] * way.ex + V[1] * way.ey), z = O[2] + t * V[2], gap = bulbGap(rig, n, t, Math.hypot(...V));
  const between = (v, lo, hi) => Math.min(ramp(v - lo, gap), ramp(hi - v, gap));
  const jamb = (side, past) => (side ? between(past, 0, side.reach) * between(z, side.bottom, side.top) : 0);
  const [bottom, sill, head, top] = way.lintel ?? [0, 0, 0, 0];
  const round = way.lintel ? between(a, 0, way.len) * Math.max(sill > bottom ? between(z, bottom, sill) : 0, top > head ? between(z, head, top) : 0) : 0;
  return Math.min(1, jamb(way.start, -a) + jamb(way.end, a - way.len) + round);
}

/** What a piece stops of the light left open: `stopped` and `blocked` are sums over n bulb points. Shader twin: shadeAt. */
export const ofTheOpen = (stopped, blocked, n) => stopped / (n - (1 - JAMB_EASE) * blocked);
