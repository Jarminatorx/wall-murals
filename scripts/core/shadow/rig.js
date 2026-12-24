import { segDist } from "../segment.js";

/*
 * A light's bulb: `rig.bulb` is the radius (px) of a flat disc at the lamp's height, or the tangent of a directional
 * light's angular radius. A floor point averages the light from n points of the disc, and each reads the image blurred
 * by the gap to its neighbours on the wall, so the copies merge into one penumbra.
 */
export const MAX_LIGHT_SAMPLES = 16;

const GOLDEN_ANGLE = 2.399963229728653;

/** Raises a lamp at or below the floor to 1 px above it: the maths divides by its height. */
export function pointRig({ x, y, z, floor = 0, radius }) {
  return { kind: "point", x, y, z: Math.max(z, floor + 1), floor, radius };
}

/** Parallel light from `toLight` (screen degrees: 0 east, 90 south) at `altitude` degrees. */
export function directionalRig({ toLight, altitude, floor = 0 }) {
  const t = toLight * Math.PI / 180, a = Math.min(89.9, Math.max(0.5, altitude)) * Math.PI / 180;
  return { kind: "directional", dx: Math.cos(t) * Math.cos(a), dy: Math.sin(t) * Math.cos(a), dz: Math.sin(a), floor };
}

/** Point i of n on the unit disc, along a sunflower spiral. Shader twin: shadeAt. */
export function bulbOffset(i, n) {
  if (!(n > 1)) return [0, 0];
  const r = Math.sqrt((i + 0.5) / n), a = i * GOLDEN_ANGLE;
  return [r * Math.cos(a), r * Math.sin(a)];
}

/** The light from point `o` (unit disc) of its bulb. Shader twin: shadeAt. */
export function rigSample(rig, o) {
  const b = rig.bulb ?? 0;
  if (!(b > 0)) return rig;
  if (rig.kind === "point") return { ...rig, x: rig.x + b * o[0], y: rig.y + b * o[1] };
  const d = [rig.dx, rig.dy, rig.dz];
  let e1 = Math.abs(d[2]) < 0.99 ? [-d[1], d[0], 0] : [1, 0, 0];
  const l1 = Math.hypot(...e1); e1 = e1.map(c => c / l1);
  const e2 = [d[1] * e1[2] - d[2] * e1[1], d[2] * e1[0] - d[0] * e1[2], d[0] * e1[1] - d[1] * e1[0]];
  const v = [0, 1, 2].map(c => d[c] + b * (o[0] * e1[c] + o[1] * e2[c]));
  const l = Math.hypot(...v);
  return { ...rig, dx: v[0] / l, dy: v[1] / l, dz: Math.max(1e-3, v[2] / l) };
}

export const bulbSamples = (rig, n) => (rig?.bulb > 0 ? Math.max(1, Math.min(MAX_LIGHT_SAMPLES, Math.round(n) || 1)) : 1);

/**
 * The bulb's centre and 8 rim points, at 1.5 times its radius: each point's softened edge reaches half a gap further,
 * and with 4 points that gap equals the bulb's radius.
 */
export function bulbRim(rig) {
  const out = [rig];
  for (let i = 0; i < 8; i++) out.push(rigSample(rig, [1.5 * Math.cos(i * Math.PI / 4), 1.5 * Math.sin(i * Math.PI / 4)]));
  return out;
}

/**
 * The gap (world px) between neighbouring bulb points' rays where they cross the wall, a share t of the way to the
 * light. n points spread over a disc of radius r sit about 2r ÷ √n apart. Shader twin: throughRay.
 */
export function bulbGap(rig, n, t, vLen) {
  if (!(n > 1) || !(rig.bulb > 0)) return 0;
  return 2 * t * (rig.kind === "point" ? rig.bulb : vLen * rig.bulb) / Math.sqrt(n);
}

/** Caps a lamp's bulb just short of the mural, as Penumbra's Soft Shadows does for a wall, so the bulb stays on one side. */
export function muralRig(m, rig) {
  if (!(rig?.bulb > 0) || rig.kind !== "point") return rig;
  const cap = 0.999 * Math.max(0, segDist(rig.x, rig.y, m.ax, m.ay, m.bx, m.by) - m.half);
  return rig.bulb <= cap ? rig : { ...rig, bulb: cap };
}
