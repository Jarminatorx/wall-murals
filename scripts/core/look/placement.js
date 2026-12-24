import * as fx from "../../../node_modules/panel-kit/fx.js";
import { readFlag, WALL_FLAGS } from "../flag-schema.js";
import { patternOf } from "../pattern.js";

/** True for the `height` Fit and for the older heightFromImage flag. Callers exclude doors. */
export const heightFromImageOn = f => !patternOf(f) && (f?.fit === "height" || readFlag(WALL_FLAGS.heightFromImage, f?.heightFromImage));

/** The wall height that leaves a w × h image unstretched on a wall `length` long. */
export const heightFromImage = (length, w, h) => (length > 0 && w > 0 && h > 0 ? length * h / w : null);

/** Folds Fit into Scale for a wall of this shape. `wallAspect` is length ÷ height, `imageAspect` width ÷ height. */
export function placeLook(look, wallAspect, imageAspect, wall = null) {
  // Rotation turns the image in the wall's own units, so it needs the wall's shape.
  if (wallAspect > 0) look = { ...look, aspect: wallAspect };
  // `wall` is in scene units, as the pattern's tile is.
  if (look.patternTile && wall?.w > 0 && wall?.h > 0) return { ...look, scaleX: look.scaleX * look.patternTile[0] / wall.w, scaleY: look.scaleY * look.patternTile[1] / wall.h };
  if ((look.fit !== "fit" && look.fit !== "cover") || !(wallAspect > 0) || !(imageAspect > 0)) return look;
  const r = imageAspect / wallAspect;   // > 1: the image is wider than the wall, for its height
  const out = { ...look };
  if ((look.fit === "fit") === (r > 1)) out.scaleY = look.scaleY / r; else out.scaleX = look.scaleX * r;
  return out;
}

/** Where on the image a wall point falls (u from a to b, v down from the top, 0–1), or null. `sway` is a share of the wall. */
export function imageUv(look, u, v, sway = 0, warp = null) { return imageRead(look, u, v, sway, warp).uv; }

/**
 * imageUv plus `k`, Ripple's shimmer, which multiplies the light on image and Fill alike. `warp` holds fx.js's uniforms.
 * A turning Swirl adds a second reading `uv2`, mixed in by `mix`.
 */
export function imageRead(look, u, v, sway = 0, warp = null) {
  let q = imageQ(look, u, v, sway), k = 1, q2 = null, mix = 0;
  if (warp) {
    const w = fx.fxWarpU({ x: q[0], y: q[1] }, warp);
    q = [w.x, w.y]; k = w.k;
    if (w.flow && w.mix > 0) { q2 = [w.x2, w.y2]; mix = w.mix; }
  }
  const mode = tileMode(look);
  const place = q => {
    if (mode !== "off") { const t = fx.fxTile({ x: q[0], y: q[1] }, mode); q = [t.x, t.y]; }
    else if (q[0] < 0 || q[0] > 1 || q[1] < 0 || q[1] > 1) return null;
    return [look.scaleX < 0 ? 1 - q[0] : q[0], look.scaleY < 0 ? 1 - q[1] : q[1]];
  };
  // At the crossover the second reading stands alone.
  if (q2 && mix >= 1) return { uv: place(q2), k };
  return q2 ? { uv: place(q), k, uv2: place(q2), mix } : { uv: place(q), k };
}

/** A look with only `repeat` set reads as "repeat". */
export const tileMode = look => fx.tileOf(look?.tile, look?.repeat);

/** The mode as the shader numbers it. */
export const tileIndex = look => fx.tileIndex(tileMode(look));

/**
 * The image position before the warp, Tile and mirroring: Sway, Offset, Rotation (degrees, clockwise as the wall is
 * seen, in the wall's own units so the image keeps its shape), then Scale about the middle. Shader twin: wallT.
 */
export function imageQ(look, u, v, sway = 0) {
  // The foot stays still and the top leans by `sway`, curving up.
  if (sway) u -= sway * (1 - v) * (1 - v);
  let dx = u - 0.5 - look.offsetX, dy = v - 0.5 - look.offsetY;
  const rot = look.rotation ?? 0;
  if (rot) {
    const A = look.aspect ?? 1, t = rot * Math.PI / 180, c = Math.cos(t), s = Math.sin(t);
    const x = dx * A, y = dy;
    dx = (c * x + s * y) / A; dy = -s * x + c * y;
  }
  return [dx / Math.abs(look.scaleX) + 0.5, dy / Math.abs(look.scaleY) + 0.5];
}
