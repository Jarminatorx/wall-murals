import { BLUR_LEVELS } from "../image-copies/pyramids.js";
import { LOOK_DEFAULTS } from "../look/look.js";
import { blurPaneW, fillShare } from "../look/texel.js";
import { ramp, wallTexel } from "../look/wall-texel.js";
import { softFront, edgeSoft, edgeFade, nearHalf } from "./edges.js";
import { ofTheOpen, wayStops } from "./jambs.js";
import { castBottom, castTop, pieceU } from "./mural.js";
import { muralRig, bulbSamples, rigSample, bulbOffset, bulbGap } from "./rig.js";
import { MAX_SAMPLES, steps, stepsPerSample, levelFor, texelsCrossed, gapLod } from "./steps.js";

/**
 * The light [r, g, b] that reaches a floor point past this mural. `sample(u, v, level)` returns the image's straight
 * [r, g, b, a, pane], 0–1. Shader twin: shadeAt.
 */
export function transmissionAt(m, rig, px, py, sample, opts = {}) {
  rig = muralRig(m, rig);
  const n = bulbSamples(rig, opts.lightSamples ?? 1), stopped = [0, 0, 0, 0], way = opts.eye ? null : m.way;
  let blocked = 0;
  for (let i = 0; i < n; i++) {
    const point = n === 1 ? rig : rigSample(rig, bulbOffset(i, n)), T = throughRay(m, point, px, py, sample, opts, n);
    const ray = way && rayFrom(m, point, px, py), stops = way ? wayStops(way, point, ray.O, ray.V, n) : 0;
    [1 - T[0], 1 - T[1], 1 - T[2], T.solid].forEach((share, c) => { stopped[c] += Math.min(share, 1 - stops); });
    blocked += stops;
  }
  const [r, g, b, solid] = stopped.map(share => ofTheOpen(share, blocked, n));
  return withSolid([1 - r, 1 - g, 1 - b], solid);
}

/** A line group's light: 1 − Σ (1 − T) per channel. Shader twin: GROUP_FRAG. */
export function groupTransmission(ms, rig, px, py, sample, opts = {}) {
  const stopped = [0, 0, 0];
  let solid = 0;
  for (const m of ms) {
    const T = transmissionAt(m, rig, px, py, typeof sample === "function" ? sample : sample.get(m), opts);
    for (let c = 0; c < 3; c++) stopped[c] += 1 - T[c];
    solid += T.solid;
  }
  return withSolid(stopped.map(share => Math.max(0, 1 - share)), solid);
}

/**
 * Tags T with `solid`, the share of the light a solid part stopped. The light shader shows that share as dark as a wall,
 * whatever Penumbra's shadow darkness.
 */
function withSolid(T, solid) {
  T.solid = Math.min(1, Math.max(0, solid || 0));
  return T;
}

export const solidAlpha = solid => 1 - 0.5 * solid;

/**
 * Straight RGBA from blurred copy `lod` (fractions mix two copies, premultiplied), plus the pane weight. That weight
 * comes from the sharp alpha: a blur across a solid's edge has a pane's alpha and the solid's dark colour.
 */
function blurred(blur, u, v, lod, levels, invert = false) {
  const l = Math.min(levels - 1, Math.max(0, lod)), k0 = Math.floor(l), k1 = Math.min(levels - 1, k0 + 1), f = l - k0;
  const a = blur(u, v, k0), b = f > 0 ? blur(u, v, k1) : a;
  const A = a[3] * (1 - f) + b[3] * f;
  const rgb = [0, 1, 2].map(c => (A > 1e-4 ? (a[c] * a[3] * (1 - f) + b[c] * b[3] * f) / A : 0));
  return [...rgb, A, blurPaneW(blur(u, v, 0)[3], invert)];
}

/**
 * One ray, from one of n bulb points. Every edge it meets, and the image itself, is softened by the gap between
 * neighbouring points' crossings, so n rays blend into one penumbra. Shader twin: throughRay.
 */
function throughRay(m, rig, px, py, sample, { texW = 256, texH = 256, maxSteps = MAX_SAMPLES, levels = 1, blur = null, blurLevels = BLUR_LEVELS, eye = false } = {}, n = 1) {
  let { O, V } = rayFrom(m, rig, px, py);
  let rx = O[0] - m.ax, ry = O[1] - m.ay;
  let d0 = rx * m.nx + ry * m.ny, dv = V[0] * m.nx + V[1] * m.ny;
  const near = nearHalf(m.half, dv, V);
  // Just in front of the wall's line the ray misses the wall. It reads the mirror point behind instead and fades out,
  // which turns the step along the line into a ramp wider than the mask's texels.
  const dist = Math.abs(d0) - near;
  const crosses = Math.abs(dv) > 1e-9 && -d0 / dv >= 0 && -d0 / dv <= 1;
  // Beside a thick mural in line with the light, a ray can enter its side without crossing the middle: that is real shadow, which the soft front doesn't fade.
  const box = { lo: 0, hi: 1 };
  if (m.half > 0) {
    clipDepth(d0, dv, m.half, near, box);
    clipLinear(rx * m.ex + ry * m.ey, V[0] * m.ex + V[1] * m.ey, 0, m.len, box);
  }
  const enters = m.half > 0 && box.hi > box.lo;
  const front = m.soft > 0 && !crosses && dist < softFront(m);
  if (front) {
    O = [O[0] - 2 * d0 * m.nx, O[1] - 2 * d0 * m.ny, O[2]];
    if (rig.kind === "point") V = [V[0] + 2 * d0 * m.nx, V[1] + 2 * d0 * m.ny, V[2]];
    rx = O[0] - m.ax; ry = O[1] - m.ay;
    d0 = rx * m.nx + ry * m.ny; dv = V[0] * m.nx + V[1] * m.ny;
  }
  const tw = Math.abs(dv) > 1e-9 ? Math.min(1, Math.max(0, -d0 / dv)) : 0.5, vLen = Math.hypot(...V);
  const gap = bulbGap(rig, n, tw, vLen);
  // `soft` is a width on the floor; near a lamp's floor point it covers less of the wall.
  const es = m.soft > 0 ? m.soft * (rig.kind === "point" ? Math.max(0, 1 - tw) : 1) : 0;
  const [wA, sA] = edgeSoft(m.softA, es, gap), [wB, sB] = edgeSoft(m.softB, es, gap), [wZ, sZ] = edgeSoft(m.softZ, es, gap);
  const cb = castBottom(m), ct = castTop(m);
  const r = { lo: 0, hi: 1 };
  clipLinear(O[2], V[2], cb - sZ - wZ / 2, ct + sZ + wZ / 2, r);
  const ve = V[0] * m.ex + V[1] * m.ey;
  clipLinear(rx * m.ex + ry * m.ey, ve, -sA - wA / 2, m.len + sB + wB / 2, r);
  const thin = m.half < 1e-3;
  if (thin) {
    if (Math.abs(dv) < 1e-9) return withSolid([1, 1, 1], 0);
    const tc = -d0 / dv;
    if (tc < r.lo || tc > r.hi) return withSolid([1, 1, 1], 0);
    r.lo = r.hi = tc;
  } else clipDepth(d0, dv, m.half, near, r);
  if (r.hi < r.lo) return withSolid([1, 1, 1], 0);
  const look = m.look ?? LOOK_DEFAULTS;
  const span = r.hi - r.lo, ns = thin ? 1 : steps(m, look, span, ve, V[2], texW, texH, stepsPerSample(maxSteps, n));
  const level = thin ? 0 : levelFor(texelsCrossed(m, look, span, ve, V[2], texW, texH) / ns, levels);
  const lod = gapLod(m, look, gap, texW, texH);
  const read = (u, v) => (blur && lod > 0 && lod >= level ? blurred(blur, u, v, lod, blurLevels, !!look.alphaInvert) : sample(u, v, level));
  const gapU = gap * Math.abs((m.u1 ?? 1) - (m.u0 ?? 0)) / m.len, gapV = gap / (m.top - m.bottom);
  // The image is pushed straight through the thickness. The least light any step passes gives one crisp shadow, and a
  // path longer than the thickness darkens it further: least^(path in plan ÷ thickness).
  const k = thin ? 1 : Math.max(1, span * Math.hypot(V[0], V[1]) / (2 * m.half));
  const least = [1, 1, 1], out = { fill: 0 };
  let solid = 0;
  for (let i = 0; i < ns; i++) {
    const t = r.lo + span * (i + 0.5) / ns;
    const x = O[0] + t * V[0], y = O[1] + t * V[1], z = O[2] + t * V[2];
    const al = (x - m.ax) * m.ex + (y - m.ay) * m.ey;
    // The share of the bulb that sees the wall's box here.
    const cov = Math.min(ramp(al + sA, wA), ramp(m.len - al + sB, wB)) * ramp(Math.min(z - cb, ct - z) + sZ, wZ);
    if (!(cov > 0)) continue;
    const u = pieceU(m, Math.min(1, Math.max(0, al / m.len))), v = (m.top - Math.min(ct, Math.max(cb, z))) / (m.top - m.bottom);
    const T0 = wallTexel(look, u, v, m.sway ?? 0, gapU, gapV, read, { solid: m.solid, out, eye });
    for (let c = 0; c < 3; c++) least[c] = Math.min(least[c], 1 - cov * (1 - T0[c]));
    // Fill, and image that lets almost nothing by, count as wall.
    const mx = Math.max(T0[0], T0[1], T0[2]), sm = Math.min(1, Math.max(0, mx / 0.03)), lets = sm * sm * (3 - 2 * sm);
    solid = Math.max(solid, cov * Math.max(out.fill * fillShare(look), eye ? 0 : 1 - lets));
  }
  const fl = edgeFade(m, dist, front && !enters);
  return withSolid(least.map(v => 1 - fl * (1 - Math.max(0, v) ** k)), solid * fl);
}

/** Origin O and step V from a floor point towards the light, for t from 0 to 1. */
export function rayFrom(m, rig, px, py) {
  const O = [px, py, rig.floor];
  if (rig.kind === "point") return { O, V: [rig.x - px, rig.y - py, rig.z - rig.floor] };
  // Far enough along the light to clear the mural's top.
  const k = (m.top - rig.floor + 1) / Math.max(rig.dz, 1e-3);
  return { O, V: [rig.dx * k, rig.dy * k, rig.dz * k] };
}

/** Narrows r to the mural's depth: `near` on the light's side of the line, `half` behind it. */
const clipDepth = (d0, dv, half, near, r) => clipLinear(d0, dv, dv > 0 ? -half : -near, dv > 0 ? near : half, r);

/** Narrows r to the t where f0 + t·fv lies within [a, b]. Shader twin: clipLinear. */
function clipLinear(f0, fv, a, b, r) {
  if (Math.abs(fv) < 1e-9) { if (f0 < a || f0 > b) { r.lo = 1; r.hi = 0; } return; }
  const t1 = (a - f0) / fv, t2 = (b - f0) / fv;
  r.lo = Math.max(r.lo, Math.min(t1, t2));
  r.hi = Math.min(r.hi, Math.max(t1, t2));
}
