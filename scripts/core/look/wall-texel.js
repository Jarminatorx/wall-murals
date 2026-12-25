import * as fx from "../../../node_modules/panel-kit/lib/motion.js";
import { tileMode, imageQ } from "./placement.js";
import { fillTransmission, texelSight, texelTransmission, gradeTexel } from "./texel.js";

/** A box filter's share of an edge, `inside` px inside it. Width 0 gives a hard edge. Shader twin: ramp. */
export const ramp = (inside, width) => (width > 0 ? Math.min(1, Math.max(0, 0.5 + inside / width)) : inside >= 0 ? 1 : 0);

/**
 * The light (or with `eye`, the sight) through the wall at (u, v), shares of the wall. gapU and gapV soften the image's
 * edge against Fill. Shader twin: wallT.
 */
export function wallTexel(look, u, v, sway, gapU, gapV, read, { solid = false, out = null, eye = false } = {}) {
  const mode = tileMode(look), tiles = mode !== "off";
  const fill = tiles && !solid ? [1, 1, 1] : fillTransmission(look);
  if (solid) { if (out) out.fill = 1; return eye ? Array(3).fill(Math.max(...fill)) : fill; }
  // The warp bends light and sight alike; Ripple's shimmer belongs to the light.
  let q = imageQ(look, u, v, sway), k = 1, q2 = null, mix = 0;
  if (look.fx) {
    const w = fx.fxWarpU({ x: q[0], y: q[1] }, look.fx);
    q = [w.x, w.y]; k = w.k;
    if (w.flow) { q2 = [w.x2, w.y2]; mix = Math.min(1, Math.max(0, w.mix)); }
  }
  const one = (q, o) => wallRead(look, q, mode, fill, gapU, gapV, read, eye, o);
  let T;
  if (!q2 || mix <= 0) T = one(q, out);
  else if (mix >= 1) T = one(q2, out);
  else {
    const oa = {}, ob = {}, a = one(q, oa), b = one(q2, ob);
    T = a.map((c, i) => c + (b[i] - c) * mix);
    if (out) out.fill = oa.fill + (ob.fill - oa.fill) * mix;
  }
  return !eye && k !== 1 ? T.map(c => c * k) : T;
}

/** One reading of the image at q, after the warp and before Tile. Shader twin: wallRead. */
function wallRead(look, q, mode, fill, gapU, gapV, read, eye, out) {
  q = [q[0], q[1]];
  let cov = 1;
  if (mode !== "off") { const t = fx.fxTile({ x: q[0], y: q[1] }, mode); q = [t.x, t.y]; }
  else {
    for (let i = 0; i < 2; i++) {
      const s = Math.abs(i ? look.scaleY : look.scaleX), inside = Math.min(q[i], 1 - q[i]) * s;
      // The image blends into Fill from its edge outward, so it stays full where it runs to the wall's end.
      const g = i ? gapV : gapU;
      cov *= ramp(inside + g / 2, g);
      q[i] = Math.min(1, Math.max(0, q[i]));
    }
  }
  if (out) out.fill = mode !== "off" ? 0 : 1 - cov;
  if (look.scaleX < 0) q[0] = 1 - q[0];
  if (look.scaleY < 0) q[1] = 1 - q[1];
  if (eye) {
    // Sight reads density alone, and Fill's brightest channel.
    const fg = Math.max(...fill);
    if (!(cov > 0)) return [fg, fg, fg];
    const gi = texelSight(read(q[0], q[1])[3], look), gv = cov >= 1 ? gi : fg + (gi - fg) * cov;
    return [gv, gv, gv];
  }
  if (!(cov > 0)) return fill;
  const img = texelTransmission(gradeTexel(read(q[0], q[1]), look), look);
  return cov >= 1 ? img : img.map((c, i) => fill[i] + (c - fill[i]) * cov);
}
