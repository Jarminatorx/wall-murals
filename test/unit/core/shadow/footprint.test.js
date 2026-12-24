import { describe } from "vitest";
import { check } from "../../../support/checks.js";
import * as G from "../../../support/core.js";
import { mural, solid, wall } from "../../../support/shapes.js";

describe("the footprint", () => {
  let missed = 0, total = 0, nulls = 0;
  const cases = [];
  for (let k = 0; k < 24; k++) {
    const m = mural({ ax: 100 + (k * 13) % 50, ay: 200, bx: 300, by: 260 + (k * 7) % 60, bottom: k % 3 === 0 ? 30 : 0, top: 80 + (k * 11) % 90, thickness: k % 2 ? 0 : 16 });
    const rig = k % 4 === 3
      ? G.directionalRig({ toLight: (k * 47) % 360, altitude: 20 + (k * 9) % 60, floor: 0 })
      : G.pointRig({ x: 50 + (k * 71) % 400, y: 40 + (k * 31) % 400, z: 40 + (k * 29) % 300, floor: 0, radius: 300 + (k * 17) % 300 });
    cases.push([m, rig]);
  }
  for (const [m, rig] of cases) {
    if (!G.relevant(m, rig)) continue;
    const f = G.footprint(m, rig);
    if (f === null) { nulls++; continue; }
    for (let y = -400; y <= 900; y += 9) for (let x = -400; x <= 900; x += 9) {
      if (rig.kind === "point" && Math.hypot(x - rig.x, y - rig.y) > rig.radius) continue;
      const T = G.transmissionAt(m, rig, x, y, solid);
      if (T[0] > 0.999) continue;
      total++;
      if (!G.insideConvex(f, x, y)) missed++;
    }
  }
  check("footprints hold every shadowed point", missed === 0 && total > 1000, `missed ${missed} of ${total} (null ${nulls})`);
  // A lamp inside a thick mural: everywhere.
  check("lamp inside: footprint is everywhere", G.footprint(wall({ thickness: 20 }), G.pointRig({ x: 200, y: 0, z: 50, radius: 500 })) === null);
});
