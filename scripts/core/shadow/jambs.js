/** How far along a neighbouring wall a door's jamb reaches, in grid squares: past any bulb's blur at the seam. */
export const JAMB_REACH = 1;

/** How soon a jamb's wall counts as stopping all the light: small, so the seam stays dark, and past one step of an 8-bit mask. */
export const JAMB_EASE = 0.01;

/**
 * The share a door's line stops of the light its neighbours let by, where the line stops `all` and its jambs alone `jambs`.
 * The neighbours' own shadows multiply the light as well, and counting a jamb in both narrows the light beside the door.
 * Where a neighbour stops everything this is 0, and its own shadow stays as it is. Shader twin: GROUP_FRAG.
 */
export const withoutJambs = (all, jambs) => Math.max(0, Math.min(1, all) - jambs) / (1 - jambs + JAMB_EASE * jambs);

/**
 * The stretch of each neighbouring wall that runs on from an end of a door's `line`, straight along it: { line, from },
 * `from` being the neighbour's index. A door's murals and the walls beside it cast in separate masks, which multiply: at the
 * seam each stops half the bulb, and a quarter of the light comes through. A jamb puts the wall into the door's own line group.
 */
export function jambsOf([ax, ay, bx, by], neighbours, reach, tol = 0.5) {
  const len = Math.hypot(bx - ax, by - ay);
  if (!(len > 1e-6)) return [];
  const ex = (bx - ax) / len, ey = (by - ay) / len;
  return neighbours.flatMap(([cx, cy, dx, dy], from) => {
    if ([[cx, cy], [dx, dy]].some(([x, y]) => Math.abs((x - ax) * ey - (y - ay) * ex) > tol)) return [];
    const along = [[cx, cy], [dx, dy]].map(([x, y]) => (x - ax) * ex + (y - ay) * ey), lo = Math.min(...along), hi = Math.max(...along);
    const stretch = Math.abs(hi) <= tol ? [Math.max(lo, -reach), 0] : Math.abs(lo - len) <= tol ? [len, Math.min(hi, len + reach)] : null;
    if (!stretch || !(stretch[1] - stretch[0] > tol)) return [];
    return [{ from, line: stretch.flatMap(t => [ax + ex * t, ay + ey * t]) }];
  });
}
