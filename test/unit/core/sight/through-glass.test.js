import { describe } from "vitest";
import { check } from "../../../support/checks.js";
import * as G from "../../../support/core.js";
import { near } from "../../../support/shapes.js";

describe("the view through glass", () => {
  const eye = { x: 0, y: 200, z: 100 };
  const reg = G.throughRegion(eye, [-100, 0, 100, 0], { bottom: 0, top: 200 }, 1000);
  const inside = (pts, x, y) => G.insideConvex(pts, x, y);
  check("view: the floor beyond the pane, between the rays past its ends", reg && inside(reg, 0, -300) && inside(reg, 140, -200) && !inside(reg, 0, 100) && !inside(reg, 300, -200), JSON.stringify(reg?.map(v => Math.round(v))));
  // Eyes over the top see through it down onto the floor out to where the line past the top lands.
  {
    const hi = G.throughRegion({ ...eye, z: 250 }, [-100, 0, 100, 0], { bottom: 0, top: 200 }, 1e4);
    const d = Math.hypot(100 - eye.x, 0 - eye.y), far = Math.hypot(hi?.[4] - eye.x, hi?.[5] - eye.y);
    check("view: eyes over the glass see through it down to where the line past its top lands", !!hi && Math.abs(far - d * 250 / 50) < 1e-6, JSON.stringify([hi, d, far]));
  }
  check("view: eyes under the glass see past it (none)", G.throughRegion({ ...eye, z: -5 }, [-100, 0, 100, 0], { bottom: 0, top: 200 }) === null);
  check("view: eyes on the pane's line, none", G.throughRegion({ x: 300, y: 0, z: 100 }, [-100, 0, 100, 0]) === null);
  check("view: see-through spans from sight runs", JSON.stringify(G.paneSpans([{ from: 0, to: 0.3, kind: "block" }, { from: 0.3, to: 0.5, kind: "open" }, { from: 0.5, to: 0.6, kind: "limited" }, { from: 0.6, to: 1, kind: "block" }])) === "[[0.3,0.6]]");
  check("view: Frost's blur, 0.32 squares at 1 (Slow Doors')", near(G.frostViewPx(1, 100), 32) && G.frostViewPx(0, 100) === 0);
});
