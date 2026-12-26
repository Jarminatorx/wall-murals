import { expect, test } from "vitest";
import { unusedKeys } from "../../../scripts/ui/wall-section/relevance.js";

const ALL_USED = { source: "image", tile: "off", sight: "image", pattern: "bars", patternRandom: null, door: false };
const PATTERN = ["pattern", "patternSize", "patternGap", "patternGapY", "patternRandom", "patternSeed"];
const DRIFT = ["drift", "driftAngle"], FILL = ["fillColor", "fillTransparency"];

test.each([
  ["a picture over the whole wall", {}, [...PATTERN, ...FILL, ...DRIFT]],
  ["a picture larger than the wall, moved within it", { scaleX: -2, offsetX: 0.5 }, [...PATTERN, ...FILL, ...DRIFT]],
  ["a smaller picture", { scaleX: 0.5 }, [...PATTERN, ...DRIFT]],
  ["a picture moved off an edge", { offsetY: 0.1 }, [...PATTERN, ...DRIFT]],
  ["a turned picture", { rotation: 10 }, [...PATTERN, ...DRIFT]],
  ["a picture fitted inside the wall", { fit: "fit" }, [...PATTERN, ...DRIFT]],
  ["a picture that spins", { spin: 5 }, [...PATTERN, ...DRIFT]],
  ["a picture that sways", { motion: { sway: { amount: 1 } } }, [...PATTERN, ...DRIFT]],
  ["a tiled picture", { tile: "mirror" }, [...PATTERN, ...FILL]],
  ["Sight as the wall", { sight: "wall" }, [...PATTERN, "sightDensity", "sightTint", ...FILL, ...DRIFT]],
  ["bars", { source: "pattern" }, ["image", "fit", "tile", "patternGapY", ...FILL]],
  ["a splatter", { source: "pattern", pattern: "splatter" }, ["image", "fit", "tile", ...FILL]],
  ["a door", { door: true }, [...PATTERN, ...DRIFT, "face"]],
  ["a tiled picture on a door", { door: true, tile: "mirror" }, [...PATTERN, "face"]]
])("the settings that cannot apply to %s", (_, change, unused) => {
  expect(unusedKeys({ ...ALL_USED, ...change })).toEqual(unused);
});
