/**
 * The mask's world rect and texel size for these footprints (a null one means all of `bound`, [x, y, w, h]). The rect
 * snaps to a grid of `texel` px, so a light that moves a little keeps its texels in place. Null when nothing is inside.
 */
export function maskLayout(footprints, bound, { minTexel = 2, maxSide = 1024, step = 2 } = {}) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const f of footprints) {
    if (f === null) { x0 = bound[0]; y0 = bound[1]; x1 = bound[0] + bound[2]; y1 = bound[1] + bound[3]; break; }
    for (let i = 0; i < f.length; i += 2) { x0 = Math.min(x0, f[i]); x1 = Math.max(x1, f[i]); y0 = Math.min(y0, f[i + 1]); y1 = Math.max(y1, f[i + 1]); }
  }
  x0 = Math.max(x0, bound[0]); y0 = Math.max(y0, bound[1]);
  x1 = Math.min(x1, bound[0] + bound[2]); y1 = Math.min(y1, bound[1] + bound[3]);
  if (!(x1 > x0 && y1 > y0)) return null;
  let texel = minTexel;
  while (Math.max(x1 - x0, y1 - y0) / texel > maxSide) texel *= step;
  const gx0 = Math.floor(x0 / texel) * texel, gy0 = Math.floor(y0 / texel) * texel;
  const tw = Math.max(1, Math.ceil((x1 - gx0) / texel)), th = Math.max(1, Math.ceil((y1 - gy0) / texel));
  return { rect: [gx0, gy0, tw * texel, th * texel], tw, th, texel };
}

/**
 * The view within the scene (world px, [x, y, w, h]), snapped outward to steps of about an eighth of its long side, so
 * a small pan keeps the same rect and the mask stands. Null when the scene is out of view.
 */
export function viewBound(view, scene) {
  if (!view || !(view[2] > 0) || !(view[3] > 0)) return scene;
  const cell = 2 ** Math.ceil(Math.log2(Math.max(view[2], view[3]) / 8));
  const x0 = Math.max(scene[0], Math.floor(view[0] / cell) * cell), y0 = Math.max(scene[1], Math.floor(view[1] / cell) * cell);
  const x1 = Math.min(scene[0] + scene[2], Math.ceil((view[0] + view[2]) / cell) * cell);
  const y1 = Math.min(scene[1] + scene[3], Math.ceil((view[1] + view[3]) / cell) * cell);
  return x1 > x0 && y1 > y0 ? [x0, y0, x1 - x0, y1 - y0] : null;
}
