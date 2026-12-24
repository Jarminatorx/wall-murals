import { describe } from "vitest";
import { check } from "../../../support/checks.js";
import * as G from "../../../support/core.js";
import { wall } from "../../../support/shapes.js";

describe("soft edges at the wall", () => {
  const black = () => [0, 0, 0, 1];
  const lamp = G.pointRig({ x: 200, y: 100, z: 300, floor: 0, radius: 2000 });
  const on = { soft: 12, softA: true, softB: true, softZ: true };
  const hard = wall(), soft = wall(on), shared = wall({ ...on, softA: false });
  const T = (m, x, y) => G.transmissionAt(m, lamp, x, y, black)[0];
  // At y = −30 the hard shadow's end a is at x = −60 (the ray from the lamp over (0, 0)).
  check("soft: inside the end, full as before", T(soft, -55, -30) < 0.02 && T(hard, -55, -30) < 0.02);
  check("soft: just past a free end, partly shaded (hard: lit)", T(soft, -64, -30) > 0.15 && T(soft, -64, -30) < 0.85 && T(hard, -64, -30) === 1, T(soft, -64, -30));
  check("soft: well past it, lit", T(soft, -80, -30) === 1);
  check("soft: an end shared with another mural wall stays hard", T(shared, -64, -30) === 1 && T(shared, -55, -30) < 0.02);
  check("soft: right behind the wall, full", T(soft, 200, -0.01) < 0.02 && T(soft, 200, -3) < 0.02 && T(hard, 200, -3) < 0.02, [T(soft, 200, -0.01), T(soft, 200, -3)].join());
  check("soft: past the soft width behind the wall, full", T(soft, 200, -20) < 0.02);
  // The ramp lies on the light's side: full on the line, fading to nothing the soft width out (no step on the line).
  check("soft: on the light's side at the line, full (as just behind it)", T(soft, 200, 0.01) < 0.02, T(soft, 200, 0.01));
  // a light's fade reaches only a quarter of the soft width in front (3 px of 12): no "cap" past the line.
  check("soft: on the light's side, half lit 1.5 px out, lit from a quarter of the width", Math.abs(T(soft, 200, 1.5) - 0.5) < 0.02 && T(soft, 200, 3.5) === 1 && T(hard, 200, 1.5) === 1, [T(soft, 200, 1.5), T(soft, 200, 3.5)].join());
  check("soft: the footprint holds the light's side of the line", G.insideConvex(G.footprint(soft, lamp), 200, 5));
  // The shadow's far edge (the wall's top): z ramps out too. Top 100 over a lamp at 300: the far edge at y = −50.
  check("soft: past the top's edge, partly shaded", T(soft, 200, -53) > 0.1 && T(soft, 200, -53) < 0.9 && T(hard, 200, -53) === 1, T(soft, 200, -53));
  const fp = G.footprint(soft, lamp);
  check("soft: the footprint holds the soft ends", G.insideConvex(fp, -64, -30) && G.insideConvex(fp, 200, -53));
  check("soft: none by default (old murals, tests)", hard.soft === 0 && !hard.softA);
  check("soft: the width in squares", G.EDGE_SOFT > 0 && G.EDGE_SOFT <= 0.2);
});
