import { describe, expect, it } from "vitest";
import { jambsOf } from "../../../../scripts/core/shadow/jambs.js";
import { groupTransmission, pointRig } from "../../../support/core.js";
import { mural, solid } from "../../../support/shapes.js";

const DOOR = [600, 800, 1000, 800], jamb = (...walls) => jambsOf(DOOR, walls, 100);

describe("jambsOf", () => {
  it("runs on along the walls that carry on from the door, whichever way they were drawn", () => {
    expect(jamb([0, 800, 600, 800], [1600, 800, 1000, 800])).toEqual([{ from: 0, line: [500, 800, 600, 800] }, { from: 1, line: [1000, 800, 1100, 800] }]);
  });

  it("goes no further than a short wall", () => {
    expect(jamb([570, 800, 600, 800])).toEqual([{ from: 0, line: [570, 800, 600, 800] }]);
  });

  it("leaves out corners, walls apart from the door, and walls along it", () => {
    expect(jamb([600, 800, 600, 400], [0, 800, 590, 800], [600, 800, 1000, 800], [700, 800, 900, 800], [0, 400, 600, 400])).toEqual([]);
  });

  it("follows a slanted door drawn from right to left", () => {
    const [{ line }] = jambsOf([300, 400, 0, 0], [[300, 400, 600, 800]], 50);
    expect(line.map(Math.round)).toEqual([330, 440, 300, 400]);
  });
});

describe("a door's jambs in its line group", () => {
  // The guided test's 8d: a 10 ft door between walls that jambs stand for up to 20 ft, and a lamp 25 ft up. 100 px a square.
  const lamp = { ...pointRig({ x: 800, y: 1250, z: 500, floor: 0, radius: 4000 }), bulb: 30 };
  const along = (x0, x1, top, more = {}) => mural({ ax: x0, ay: 800, bx: x1, by: 800, bottom: 0, top, fillTransparency: 0, ...more });
  const leaf = along(600, 1000, 200), jambs = [along(500, 600, 400, { solid: true }), along(1000, 1100, 400, { solid: true })].map(m => ({ ...m, jamb: true }));
  // The neighbours' own shadows, as Penumbra draws them.
  const walls = [along(-2000, 600, 20000, { solid: true }), along(1000, 4000, 20000, { solid: true })];
  const options = { lightSamples: 16 }, light = (ms, x, y) => groupTransmission(ms, lamp, x, y, solid, options)[0];
  const shown = (ms, x, y) => light(ms, x, y) * light(walls, x, y);
  const across = Array.from({ length: 100 }, (_, i) => 200 + i * 12);

  it("leaves the neighbours' own shadows as they are", () => {
    for (const y of [100, 200, 300]) for (const x of across) expect(Math.abs(shown([leaf, ...jambs], x, y) - light(walls, x, y)), `at ${x}, ${y}`).toBeLessThan(0.01);
  });

  it("lets no line of light through between the door and its neighbours", () => {
    for (const y of [600, 700, 760]) for (const x of across) expect(shown([leaf, ...jambs], x, y), `at ${x}, ${y}`).toBeLessThan(0.02);
    expect(Math.max(...across.map(x => shown([leaf], x, 700)))).toBeGreaterThan(0.1);
  });

  it("lets no line by where a bar in front of glass meets the wall", () => {
    // Slow Doors' bars and the glass between them multiply, each group with the jambs.
    const pane = along(600, 1000, 200, { fillTransparency: 1, baseColor: "#ff0000", baseTransparency: 0.7 }), bar = along(600, 700, 200, { solid: true });
    const past = x => light([bar, ...jambs], x, 700) * groupTransmission([pane, ...jambs], lamp, x, 700, () => [0, 0, 0, 0], options)[0] * light(walls, x, 700);
    // The bar's shadow at y 700 runs from x 556 to 678.
    for (let x = 500; x <= 660; x += 4) expect(past(x), `at ${x}`).toBeLessThan(0.02);
    expect(past(760)).toBeGreaterThan(0.6);
  });

  it("takes no more than its share for a solid part", () => {
    expect(groupTransmission(jambs, lamp, 300, 300, solid, options).solid).toBeLessThan(0.01);
    expect(groupTransmission([leaf, ...jambs], lamp, 800, 700, solid, options).solid).toBeGreaterThan(0.99);
  });
});
