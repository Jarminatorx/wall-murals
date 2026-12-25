import { expect, test } from "vitest";
import { idleKeys } from "../../../scripts/ui/wall-section/relevance.js";

const ALL_USED = { source: "image", tile: "off", sight: "image", pattern: "bars", patternRandom: null };
const PATTERN = ["pattern", "patternSize", "patternGap", "patternGapY", "patternRandom", "patternSeed"];
const DRIFT = ["drift", "driftAngle"], FILL = ["fillColor", "fillTransparency"];

test.each([
  ["one picture on the wall", {}, [...PATTERN, ...DRIFT]],
  ["a tiled picture", { tile: "mirror" }, [...PATTERN, ...FILL]],
  ["Sight as the wall", { sight: "wall" }, [...PATTERN, "sightDensity", "sightTint", ...DRIFT]],
  ["bars", { source: "pattern" }, ["image", "fit", "tile", "patternGapY", "patternSeed", ...FILL]],
  ["random bars", { source: "pattern", patternRandom: 0.2 }, ["image", "fit", "tile", "patternGapY", ...FILL]],
  ["a splatter", { source: "pattern", pattern: "splatter" }, ["image", "fit", "tile", ...FILL]]
])("the idle settings of %s", (_, change, idle) => {
  expect(idleKeys({ ...ALL_USED, ...change })).toEqual(idle);
});
