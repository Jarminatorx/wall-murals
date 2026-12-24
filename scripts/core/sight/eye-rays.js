import { castBottom, castTop } from "../shadow/mural.js";
import { transmissionAt } from "../shadow/ray.js";
import { pointRig } from "../shadow/rig.js";

/** A cheap test before transmissionAt. */
function crossesInPlan(m, a, b) {
  const da = (a.x - m.ax) * m.nx + (a.y - m.ay) * m.ny, db = (b.x - m.ax) * m.nx + (b.y - m.ay) * m.ny;
  if (Math.min(da, db) > m.half || Math.max(da, db) < -m.half) return false;
  const ua = (a.x - m.ax) * m.ex + (a.y - m.ay) * m.ey, ub = (b.x - m.ax) * m.ex + (b.y - m.ay) * m.ey;
  return Math.max(ua, ub) >= -1 && Math.min(ua, ub) <= m.len + 1;
}

/**
 * The share of sight from an eye at height `z` to `p` (world px) through `panes`, [{ m, read, eye }], each looked through
 * from its own `eye`. A share below `least` is given as it stands then, with the other panes unread.
 */
export function sightBetween(z, p, panes, least = 0) {
  let share = 1;
  for (const { m, read, eye } of panes) {
    const from = { x: eye.x, y: eye.y, z };
    // pointRig needs its lamp above its floor, and the ray reads the same either way round.
    const [lo, hi] = from.z <= p.z ? [from, p] : [p, from];
    if (!crossesInPlan(m, lo, hi)) continue;
    const rig = pointRig({ x: hi.x, y: hi.y, z: hi.z, floor: lo.z, radius: Infinity });
    share *= Math.max(...transmissionAt(m, rig, lo.x, lo.y, read, { texW: 192, texH: 192, eye: true }).slice(0, 3));
    if (share < least) return share;
  }
  return share;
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
