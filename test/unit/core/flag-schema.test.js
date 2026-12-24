import { describe, expect, it } from "vitest";
import { isBlank, MURAL_FLAGS, readFlag, SWAY_FLAGS } from "../../../scripts/core/flag-schema.js";

const { alphaGamma, colourInvert, fit, patternSeed, tint } = MURAL_FLAGS;

describe("readFlag", () => {
  it("holds a number to its limits and takes one written as text", () => {
    expect([9, -1, "0.5"].map(value => readFlag(alphaGamma, value))).toEqual([3, 0.1, 0.5]);
  });

  it("gives the default for a blank or unusable number", () => {
    expect([undefined, null, "", "abc", NaN].map(value => readFlag(alphaGamma, value))).toEqual([1, 1, 1, 1, 1]);
  });

  it("gives the caller's fallback in place of the default", () => {
    expect(readFlag(SWAY_FLAGS.amount, null, 0)).toBe(0);
  });

  it("rounds a whole number", () => {
    expect(readFlag(patternSeed, 3.6)).toBe(4);
  });

  it("takes only a listed choice", () => {
    expect([readFlag(fit, "cover"), readFlag(fit, "tile")]).toEqual(["cover", "stretch"]);
  });

  it("reads a tick saved as text", () => {
    expect([true, "true", false, "false", null].map(value => readFlag(colourInvert, value))).toEqual([true, true, false, false, false]);
  });

  it("gives the default for an empty colour", () => {
    expect([readFlag(tint, ""), readFlag(tint, "#123456")]).toEqual(["#ffffff", "#123456"]);
  });
});

describe("the schema", () => {
  it("holds every default within its own limits", () => {
    const outside = Object.entries({ ...MURAL_FLAGS, ...SWAY_FLAGS }).filter(([, flag]) => !isBlank(flag.default) && readFlag(flag, flag.default) !== flag.default);
    expect(outside).toEqual([]);
  });
});
