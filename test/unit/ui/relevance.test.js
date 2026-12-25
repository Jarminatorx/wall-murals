import { expect, test } from "vitest";
import { unusedKeys } from "../../../scripts/ui/wall-section/relevance.js";

const ALL_USED = { source: "image", tile: "off", sight: "image", pattern: "bars", patternRandom: null, door: false };
const PATTERN = ["pattern", "patternSize", "patternGap", "patternGapY", "patternRandom", "patternSeed"];
const DRIFT = ["drift", "driftAngle"], FILL = ["fillColor", "fillTransparency"];

test.each([
  ["one picture on the wall", {}, [...PATTERN, ...DRIFT]],
  ["a tiled picture", { tile: "mirror" }, [...PATTERN, ...FILL]],
  ["Sight as the wall", { sight: "wall" }, [...PATTERN, "sightDensity", "sightTint", ...DRIFT]],
  ["bars", { source: "pattern" }, ["image", "fit", "tile", "patternGapY", ...FILL]],
  ["a splatter", { source: "pattern", pattern: "splatter" }, ["image", "fit", "tile", ...FILL]],
  ["a door", { door: true }, [...PATTERN, ...DRIFT, "face"]]
])("the settings that cannot apply to %s", (_, change, unused) => {
  expect(unusedKeys({ ...ALL_USED, ...change })).toEqual(unused);
});
