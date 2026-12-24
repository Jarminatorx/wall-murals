import { castBottom, castTop } from "../shadow/mural.js";
import { transmissionAt } from "../shadow/ray.js";
import { pointRig } from "../shadow/rig.js";

// Points of the eye's disc, [side, up] in shares of its radius: the middle, six half way out, six at the rim.
const ring = (share, turn) => Array.from({ length: 6 }, (_, k) => [share * Math.cos((k + turn) * Math.PI / 3), share * Math.sin((k + turn) * Math.PI / 3)]);
const EYE_POINTS = [[0, 0], ...ring(0.5, 0), ...ring(1, 0.5)];

/** A cheap test before transmissionAt. */
function crossesInPlan(m, a, b) {
  const da = (a.x - m.ax) * m.nx + (a.y - m.ay) * m.ny, db = (b.x - m.ax) * m.nx + (b.y - m.ay) * m.ny;
  if (Math.min(da, db) > m.half || Math.max(da, db) < -m.half) return false;
  const ua = (a.x - m.ax) * m.ex + (a.y - m.ay) * m.ey, ub = (b.x - m.ax) * m.ex + (b.y - m.ay) * m.ey;
  return Math.max(ua, ub) >= -1 && Math.min(ua, ub) <= m.len + 1;
}

/**
 * The share of sight from an eye at height `z` to `p` (world px) through `panes`, [{ m, read, eye, r }], each looked through
 * from its own `eye`. `at` is the point of the eye's disc, whose radius is `r`. A share below `least` is given as it stands
 * then, with the other panes unread.
 */
export function sightBetween(z, p, panes, least = 0, [side, up] = EYE_POINTS[0]) {
  let share = 1;
  for (const { m, read, eye, r } of panes) {
    const dx = p.x - eye.x, dy = p.y - eye.y, d = Math.hypot(dx, dy) || 1;
    const from = { x: eye.x - dy / d * side * r, y: eye.y + dx / d * side * r, z: z + up * r };
    // pointRig needs its lamp above its floor, and the ray reads the same either way round.
    const [lo, hi] = from.z <= p.z ? [from, p] : [p, from];
    if (!crossesInPlan(m, lo, hi)) continue;
    const rig = pointRig({ x: hi.x, y: hi.y, z: hi.z, floor: lo.z, radius: Infinity });
    share *= Math.max(...transmissionAt(m, rig, lo.x, lo.y, read, { texW: 192, texH: 192, eye: true }).slice(0, 3));
    if (share < least) return share;
  }
  return share;
}

/** What the eye sees of `p` with its clearest point. */
export function eyeSees(z, p, panes, least) {
  let best = 0;
  for (const point of EYE_POINTS) {
    best = Math.max(best, sightBetween(z, p, panes, least, point));
    if (best >= 1) break;
  }
  return best;
}

/** Whether the line from `eye` to `p` (world px) crosses the mural within the heights that cast. */
export function crossesPane(m, eye, p) {
  const rx = p.x - eye.x, ry = p.y - eye.y, sx = m.bx - m.ax, sy = m.by - m.ay, den = rx * sy - ry * sx;
  if (Math.abs(den) < 1e-9) return false;
  const t = ((m.ax - eye.x) * sy - (m.ay - eye.y) * sx) / den, u = ((m.ax - eye.x) * ry - (m.ay - eye.y) * rx) / den;
  if (t <= 0 || t >= 1 || u < 0 || u > 1) return false;
  const z = eye.z + t * (p.z - eye.z);
  return z >= castBottom(m) && z <= castTop(m);
}
