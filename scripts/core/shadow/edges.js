/**
 * Soft edges, in grid squares on the floor. Free ends, top and bottom fade outward from the hard edge, so the mural
 * stays full to its edge and covers a neighbour's soft edge. An end shared with another mural wall stays hard.
 */
export const EDGE_SOFT = 0.08;

/** The share of the soft width that a light's fade reaches in front of the wall's line. */
export const LIGHT_FRONT = 0.25;

export const softFront = m => m.soft * LIGHT_FRONT;

/** An edge's softening: [width, how far its middle sits outside the edge]. Shader twin: edgeSoft. */
export const edgeSoft = (free, es, gap) => (free && es > gap ? [es, (es - gap) / 2] : [gap, 0]);

/** Full on the wall's line and behind it, fading to nothing over softFront on the light's side. Shader twin: `fl` in throughRay. */
export const edgeFade = (m, dist, front) => (m.soft > 0 ? (front ? Math.min(1, Math.max(0, 1 - dist / softFront(m))) : 1) : 1);

/** The sine, in plan, of the angle between a ray and the wall at which nothing of the thickness is left on the light's side. */
export const NEAR_GONE = 0.35;

/**
 * How much of half the thickness stands on the light's side of the wall's line. All of it with the light in line with the
 * wall, so the shadow keeps its width; none with the light to one side, where it would darken the floor in front of the wall.
 * `dv`: the ray's step V across the wall. Shader twin: nearHalf.
 */
export function nearHalf(half, dv, V) {
  const s = Math.min(1, Math.abs(dv) / Math.max(1e-9, Math.hypot(V[0], V[1])) / NEAR_GONE);
  return half * (1 - s * s * (3 - 2 * s));
}
