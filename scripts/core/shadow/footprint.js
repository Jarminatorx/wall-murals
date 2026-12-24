import { segDist } from "../segment.js";
import { castTop, castBottom } from "./mural.js";
import { muralRig, bulbRim } from "./rig.js";

export function relevant(m, rig) {
  rig = muralRig(m, rig);
  if (!(rig?.bulb > 0)) return relevantOne(m, rig);
  return bulbRim(rig).some(r => relevantOne(m, r));
}

function relevantOne(m, rig) {
  if (!m || !(castTop(m) > rig.floor)) return false;
  if (rig.kind === "directional") return true;
  if (!(castBottom(m) < rig.z)) return false;   // a lamp below all of it lights the floor beneath
  return segDist(rig.x, rig.y, m.ax, m.ay, m.bx, m.by) <= rig.radius + m.half;
}

/**
 * A convex polygon (flat [x, y, …], world px) that holds this mural's shadow, a little larger than needed. Null means
 * anywhere in the light's reach: a lamp inside the mural or with it all round.
 */
export function footprint(m, rig) {
  rig = muralRig(m, rig);
  {
    let pad = 0;
    // Free edges fade outward by the soft width.
    if (m?.soft > 0 && (m.softA || m.softB || m.softZ)) pad += m.soft;
    if (pad > 0) m = { ...m, ax: m.ax - m.ex * pad, ay: m.ay - m.ey * pad, bx: m.bx + m.ex * pad, by: m.by + m.ey * pad, len: m.len + 2 * pad, castBottom: castBottom(m) - pad, bottom: m.bottom - pad, castTop: castTop(m) + pad, top: m.top + pad };
  }
  if (!(rig?.bulb > 0)) return footprintOne(m, rig);
  const pts = [];
  for (const r of bulbRim(rig)) {
    const f = footprintOne(m, r);
    if (!f) return null;
    for (let i = 0; i < f.length; i += 2) pts.push([f[i], f[i + 1]]);
  }
  return grow(hull(pts), 2);
}

function footprintOne(m, rig) {
  const zs = [Math.max(castBottom(m), rig.floor), castTop(m)];
  const offs = m.half > 0 ? [-m.half, m.half] : [0];
  const corners = [];
  for (const o of offs) for (const [x, y] of [[m.ax, m.ay], [m.bx, m.by]]) for (const z of zs) corners.push([x + o * m.nx, y + o * m.ny, z]);
  const pts = corners.map(([x, y]) => [x, y]);
  // The fade at the wall's line falls on the light's side, which can be either one.
  if (m.soft > 0) for (const o of [-(m.half + m.soft), m.half + m.soft]) for (const [x, y] of [[m.ax, m.ay], [m.bx, m.by]]) pts.push([x + o * m.nx, y + o * m.ny]);
  if (rig.kind === "directional") {
    const hx = rig.dx / rig.dz, hy = rig.dy / rig.dz;
    for (const [x, y, z] of corners) pts.push([x - (z - rig.floor) * hx, y - (z - rig.floor) * hy]);
    return grow(hull(pts), 2);
  }
  // A lamp inside the mural's box casts every way.
  const lx = rig.x - m.ax, ly = rig.y - m.ay, along = lx * m.ex + ly * m.ey, across = lx * m.nx + ly * m.ny;
  if (along >= -1 && along <= m.len + 1 && Math.abs(across) <= m.half + 1) return null;
  const far = rig.radius * 1.05, h = rig.z - rig.floor;
  let clamped = false;
  for (const [x, y, z] of corners) {
    const dx = x - rig.x, dy = y - rig.y, d = Math.hypot(dx, dy);
    if (!(d > 1e-6)) return null;
    let s = z < rig.z - 1e-6 ? h / (rig.z - z) : Infinity;
    if (s * d > far) { s = far / d; clamped = true; }
    pts.push([rig.x + s * dx, rig.y + s * dy]);
  }
  if (clamped) {
    // The far side follows the light's edge: a point every 10° between the corners' outermost directions.
    const mid = Math.atan2((m.ay + m.by) / 2 - rig.y, (m.ax + m.bx) / 2 - rig.x);
    let lo = Infinity, hi = -Infinity;
    for (const [x, y] of corners) {
      let a = Math.atan2(y - rig.y, x - rig.x) - mid;
      a = Math.atan2(Math.sin(a), Math.cos(a));
      lo = Math.min(lo, a); hi = Math.max(hi, a);
    }
    if (hi - lo >= Math.PI - 0.01) return null;
    const steps = Math.max(1, Math.ceil((hi - lo) / (Math.PI / 18)));
    for (let i = 0; i <= steps; i++) {
      const a = mid + lo + (hi - lo) * i / steps;
      pts.push([rig.x + far * Math.cos(a), rig.y + far * Math.sin(a)]);
    }
  }
  return grow(hull(pts), 2);
}

/** Convex hull (monotone chain), flat [x, y, …], counter-clockwise on screen. */
export function hull(points) {
  const p = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p.flat();
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower = [], upper = [];
  for (const q of p) { while (lower.length >= 2 && cross(lower.at(-2), lower.at(-1), q) <= 0) lower.pop(); lower.push(q); }
  for (const q of p.reverse()) { while (upper.length >= 2 && cross(upper.at(-2), upper.at(-1), q) <= 0) upper.pop(); upper.push(q); }
  return lower.slice(0, -1).concat(upper.slice(0, -1)).flat();
}

/** Pushes each corner `by` px away from the centre. */
function grow(flat, by) {
  const n = flat.length / 2;
  if (n < 3) return flat;
  let cx = 0, cy = 0;
  for (let i = 0; i < flat.length; i += 2) { cx += flat[i]; cy += flat[i + 1]; }
  cx /= n; cy /= n;
  const out = [];
  for (let i = 0; i < flat.length; i += 2) {
    const dx = flat[i] - cx, dy = flat[i + 1] - cy, d = Math.hypot(dx, dy) || 1;
    out.push(flat[i] + by * dx / d, flat[i + 1] + by * dy / d);
  }
  return out;
}

/** Takes either winding. */
export function insideConvex(flat, x, y) {
  let sign = 0;
  for (let i = 0, j = flat.length - 2; i < flat.length; j = i, i += 2) {
    const c = (flat[i] - flat[j]) * (y - flat[j + 1]) - (flat[i + 1] - flat[j + 1]) * (x - flat[j]);
    if (Math.abs(c) < 1e-9) continue;
    const s = Math.sign(c);
    if (sign && s !== sign) return false;
    sign = s;
  }
  return true;
}
