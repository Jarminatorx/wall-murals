/** Frost's blur of the view through the glass, in grid squares at Frost 1 (Slow Doors' Frost uses the same). */
export const FROST_VIEW = 0.32;

/** From this Frost up, sight through the image is Limited. */
export const FROST_LIMITS = 0.6;

/**
 * The floor a viewer sees through a pane: a quad (flat, world px) between the rays from the eye past its two ends, out
 * to `reach` px. Null when the eye is on the pane's line or below its bottom.
 */
export function throughRegion(eye, [ax, ay, bx, by], { bottom = -Infinity, top = Infinity } = {}, reach = 1e4) {
  // An eye above the top sees the floor through the pane only out to where its line past the top lands, k times the
  // pane's distance.
  let k = Infinity;
  if (Number.isFinite(eye.z) && eye.z > top) { if (!Number.isFinite(bottom) || top <= bottom) return null; k = (eye.z - bottom) / (eye.z - top); }
  else if (Number.isFinite(eye.z) && eye.z < bottom) return null;   // its lines through the pane go up
  const side = (bx - ax) * (eye.y - ay) - (by - ay) * (eye.x - ax);
  if (Math.abs(side) < 1e-6 * Math.max(1, Math.hypot(bx - ax, by - ay))) return null;
  const out = (px, py) => {
    const dx = px - eye.x, dy = py - eye.y, d = Math.hypot(dx, dy) || 1;
    const r = Math.min(reach, Number.isFinite(k) ? d * (k - 1) : reach);
    return [px + dx / d * r, py + dy / d * r];
  };
  return [ax, ay, bx, by, ...out(bx, by), ...out(ax, ay)];
}

export const frostViewPx = (frost, grid) => Math.max(0, frost) * FROST_VIEW * grid;
