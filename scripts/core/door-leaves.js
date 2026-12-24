/**
 * A core door's leaves at rest, in Slow Doors' own layout, for doors without that module. Each has its segment and `u`,
 * the slice of the image it carries (empty once slid into the wall). An Ascend or Descend leaf stays along the wall and
 * moves by coreDoorHeights. `wall`: { c, ds, animation }; `OPEN`: CONST.WALL_DOOR_STATES.OPEN.
 */
export function coreDoorLeaves(wall, OPEN = 1) {
  const [x1, y1, x2, y2] = wall.c;
  const a = wall.animation ?? {};
  const type = a.type === "ascend" || a.type === "descend" ? "slide" : (a.type || "swing");
  const s = a.strength ?? 1, dir = Number(a.direction ?? 1), rev = dir === 2 || dir === -1;
  const t = Number(wall.ds) === OPEN ? 1 : 0;
  const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
  const turn = (px, py, cx, cy, ang) => [cx + (px - cx) * Math.cos(ang) - (py - cy) * Math.sin(ang), cy + (px - cx) * Math.sin(ang) + (py - cy) * Math.cos(ang)];
  const ang = (Math.PI / 2) * s * t;
  if (a.type === "ascend" || a.type === "descend") return [{ segment: [x1, y1, x2, y2], u: [0, 1] }];
  if (!a.double) {
    if (type === "swing") return [{ segment: [x1, y1, ...turn(x2, y2, x1, y1, rev ? -ang : ang)], u: [0, 1] }];
    if (type === "swivel") return [{ segment: [...turn(x1, y1, mx, my, ang * dir), ...turn(x2, y2, mx, my, ang * dir)], u: [0, 1] }];
    if (type === "slide") {
      const f = t * s, shown = Math.min(Math.max(f, 0), 1);
      return rev ? [{ segment: [x1 + f * (x2 - x1), y1 + f * (y2 - y1), x2, y2], u: [0, 1 - shown] }]
                 : [{ segment: [x1, y1, x2 + f * (x1 - x2), y2 + f * (y1 - y2)], u: [shown, 1] }];
    }
    return [{ segment: [x1, y1, x2, y2], u: [0, 1] }];
  }
  if (type === "swing") {
    const A = rev ? -ang : ang, B = rev ? ang : -ang;
    return [{ segment: [x1, y1, ...turn(mx, my, x1, y1, A)], u: [0, 0.5] }, { segment: [...turn(mx, my, x2, y2, B), x2, y2], u: [0.5, 1] }];
  }
  if (type === "swivel") {
    const g = ang * dir, ax = (x1 + mx) / 2, ay = (y1 + my) / 2, bx = (mx + x2) / 2, by = (my + y2) / 2;
    return [{ segment: [...turn(x1, y1, ax, ay, g), ...turn(mx, my, ax, ay, g)], u: [0, 0.5] },
            { segment: [...turn(mx, my, bx, by, -g), ...turn(x2, y2, bx, by, -g)], u: [0.5, 1] }];
  }
  if (type === "slide") {
    const f = t * s, shown = Math.min(Math.max(f, 0), 1) * 0.5;
    return [{ segment: [x1, y1, mx + f * (x1 - mx), my + f * (y1 - my)], u: [shown, 0.5] },
            { segment: [mx + f * (x2 - mx), my + f * (y2 - my), x2, y2], u: [0.5, 1 - shown] }];
  }
  return [{ segment: [x1, y1, x2, y2], u: [0, 1] }];
}

/** The raised or sunk heights of an open Ascend or Descend leaf; null for any other door. */
export function coreDoorHeights(wall, bottom, top, OPEN = 1) {
  const type = wall.animation?.type;
  if (Number(wall.ds) !== OPEN || (type !== "ascend" && type !== "descend")) return null;
  const h = (top - bottom) * (wall.animation?.strength ?? 1);
  return type === "ascend" ? { bottom: bottom + h, top: top + h } : { bottom: bottom - h, top: top - h };
}

/** False for a leaf slid into the wall. */
export const carriesImage = p => Array.isArray(p?.u) && p.u.length >= 2 && p.u.every(Number.isFinite) && Math.abs(p.u[1] - p.u[0]) > 1e-4;
