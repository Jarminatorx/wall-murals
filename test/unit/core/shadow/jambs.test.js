import { describe, expect, it } from "vitest";
import { jambsOf } from "../../../../scripts/core/shadow/jambs.js";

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
