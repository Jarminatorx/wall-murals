import { describe, expect, it, test } from "vitest";
import { carriesImage, coreDoorHeights, coreDoorLeaves } from "../../../scripts/core/door-leaves.js";

const SHUT = 0, OPEN = 1;
const door = (animation, ds = OPEN) => ({ c: [300, 600, 500, 600], ds, animation });
/** The leaves that carry the picture, as [ax, ay, bx, by, from, to]. */
const leaves = wall => coreDoorLeaves(wall, OPEN).filter(carriesImage).map(({ segment, u }) => [...segment.map(Math.round), ...u]);

const WHOLE = [300, 600, 500, 600, 0, 1];

test.each([
  ["shut", door({ type: "swing" }, SHUT), [WHOLE]],
  ["with no animation, open", door(undefined), [[300, 600, 300, 800, 0, 1]]],
  ["that swings", door({ type: "swing" }), [[300, 600, 300, 800, 0, 1]]],
  ["that swings the other way", door({ type: "swing", direction: -1 }), [[300, 600, 300, 400, 0, 1]]],
  ["that swings in two leaves", door({ type: "swing", double: true }), [[300, 600, 300, 700, 0, 0.5], [500, 700, 500, 600, 0.5, 1]]],
  ["that swivels", door({ type: "swivel" }), [[400, 500, 400, 700, 0, 1]]],
  ["that slides into the wall", door({ type: "slide" }), []],
  ["that slides half way", door({ type: "slide", strength: 0.5 }), [[300, 600, 400, 600, 0.5, 1]]],
  ["that slides half way in two leaves", door({ type: "slide", strength: 0.5, double: true }), [[300, 600, 350, 600, 0.25, 0.5], [450, 600, 500, 600, 0.5, 0.75]]],
  ["that ascends", door({ type: "ascend" }), [WHOLE]]
])("a door %s has its leaves where Foundry puts them", (_, wall, expected) => {
  expect(leaves(wall)).toEqual(expected);
});

describe("the heights of an open leaf", () => {
  it("rise or sink by the door's height", () => {
    expect(coreDoorHeights(door({ type: "ascend" }), 0, 8, OPEN)).toEqual({ bottom: 8, top: 16 });
    expect(coreDoorHeights(door({ type: "descend", strength: 0.5 }), 0, 8, OPEN)).toEqual({ bottom: -4, top: 4 });
  });

  it("stay the wall's on a shut door and on one that swings", () => {
    expect([coreDoorHeights(door({ type: "ascend" }, SHUT), 0, 8, OPEN), coreDoorHeights(door({ type: "swing" }), 0, 8, OPEN)]).toEqual([null, null]);
  });
});
