import { describe, expect, it } from "vitest";
import { jambsOf } from "../../../../scripts/core/shadow/jambs.js";
import { groupTransmission, lineGroups, pointRig } from "../../../support/core.js";
import { mural, solid } from "../../../support/shapes.js";

const DOOR = [600, 800, 1000, 800], beside = (...walls) => jambsOf(DOOR, walls);

describe("jambsOf", () => {
  it("runs on along the walls that carry on from the door, whichever way they were drawn", () => {
    expect(beside([0, 800, 600, 800], [1600, 800, 1000, 800])).toEqual({ start: { from: 0, reach: 600 }, end: { from: 1, reach: 600 } });
  });

  it("leaves out corners, walls apart from the door, and walls along it", () => {
    expect(beside([600, 800, 600, 400], [0, 800, 590, 800], [600, 800, 1000, 800], [700, 800, 900, 800], [0, 400, 600, 400])).toEqual({ start: null, end: null });
  });

  it("follows a slanted door drawn from right to left", () => {
    const { start } = jambsOf([300, 400, 0, 0], [[300, 400, 600, 800]]);
    expect([start.from, Math.round(start.reach)]).toEqual([0, 500]);
  });

  it("takes the taller of two walls at one end", () => {
    expect(jambsOf(DOOR, [[0, 800, 600, 800], [300, 800, 600, 800]], i => [10, Infinity][i]).start).toEqual({ from: 1, reach: 300 });
  });
});

describe("a door between walls that Penumbra shadows", () => {
  // The guided test's 8b to 8d: a 10 ft doorway with a wall above it to 20 ft, and a lamp 25 ft up. 100 px a square.
  const lamp = { ...pointRig({ x: 800, y: 1250, z: 500, floor: 0, radius: 4000 }), bulb: 30 };
  const from = (ax, ay, bx, by, bottom, top, more = {}) => mural({ ax, ay, bx, by, bottom, top, fillTransparency: 0, ...more });
  const along = (x0, x1, bottom, top, more) => from(x0, 800, x1, 800, bottom, top, more);
  const side = { reach: 2000, bottom: 0, top: 1e6 }, way = { ax: 600, ay: 800, ex: 1, ey: 0, len: 400, start: side, end: side, lintel: null }, whole = { ...way, lintel: [0, 0, 200, 400] };
  // The neighbours' own shadows, as Penumbra draws them.
  const walls = [along(-2000, 600, 0, 20000, { solid: true }), along(1000, 4000, 0, 20000, { solid: true })];
  const options = { lightSamples: 16 }, light = (ms, x, y, sample = solid) => groupTransmission(ms, lamp, x, y, sample, options)[0];
  const across = Array.from({ length: 200 }, (_, i) => 200 + i * 6), lintel = { ...along(600, 1000, 200, 400, { solid: true }), way };

  /** The light past a door's leaf and the wall above it, in the line groups that murals/list.js makes. */
  function past(leaf, x, y) {
    const joined = lineGroups([leaf, lintel]).length > 0;
    const light1 = joined ? light([{ ...leaf, way }, lintel], x, y) : light([{ ...leaf, way: whole }], x, y) * light([lintel], x, y);
    return light1 * light(walls, x, y);
  }
  const turned = deg => { const a = deg * Math.PI / 180; return from(600, 800, 600 + 400 * Math.cos(a), 800 + 400 * Math.sin(a), 0, 200); };

  it("leaves the neighbours' own shadows as they are", () => {
    for (const y of [-1700, -1300]) for (const x of across) expect(Math.abs(past(turned(0), x, y) - light(walls, x, y)), `at ${x}, ${y}`).toBeLessThan(0.01);
  });

  it("lets no line of light through a shut door's seams", () => {
    for (const y of [300, 400, 500, 600, 700, 760]) for (const x of across) expect(past(turned(0), x, y), `at ${x}, ${y}`).toBeLessThan(0.02);
    expect(Math.max(...across.map(x => light([turned(0)], x, 700) * light(walls, x, 700)))).toBeGreaterThan(0.1);
  });

  it("lets none through at the hinge as a swing door starts to open", () => {
    for (const deg of [0.05, 0.1, 0.15, 0.5, 2, 5, 10, -0.1, -0.5, -2, -5, -10]) {
      // From the hinge's side to the middle of the doorway: the other edge opens.
      for (const y of [600, 700, 760]) for (const x of across.filter(x => x < 800)) expect(past(turned(deg), x, y), `${deg}° at ${x}, ${y}`).toBeLessThan(0.03);
    }
  });

  it("changes little from one moment of the swing to the next", () => {
    for (const [a, b] of [[0, 0.1], [0.1, 0.2], [0.2, 0.3], [0, -0.1], [-0.1, -0.2]]) for (const y of [300, 500, 700]) for (const x of across) {
      expect(Math.abs(past(turned(a), x, y) - past(turned(b), x, y)), `${a}° to ${b}° at ${x}, ${y}`).toBeLessThan(0.05);
    }
  });

  it("lets no line by where a bar in front of glass meets the wall", () => {
    // Slow Doors' bars and the glass between them multiply.
    const pane = { ...along(600, 1000, 0, 200, { fillTransparency: 1, baseColor: "#ff0000", baseTransparency: 0.7 }), way }, bar = { ...along(600, 700, 0, 200, { solid: true }), way };
    const at = x => light([bar], x, 700) * light([pane], x, 700, () => [0, 0, 0, 0]) * light(walls, x, 700);
    // The bar's shadow at y 700 runs from x 556 to 678.
    for (let x = 500; x <= 660; x += 4) expect(at(x), `at ${x}`).toBeLessThan(0.02);
    expect(at(760)).toBeGreaterThan(0.6);
  });
});
