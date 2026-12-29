import { describe, expect, it } from "vitest";
import { lookFrom, paneTint } from "../../../../scripts/core/look/look.js";
import { texelModel } from "../../../../scripts/core/look/texel.js";

const tintOf = tint => paneTint(lookFrom({ tint })), rounded = list => list.map(v => Math.round(v * 100) / 100);

describe("paneTint", () => {
  it("lets everything by for black, white, grey and no tint", () => {
    for (const tint of ["#000000", "#ffffff", "#808080", "", undefined]) expect(rounded(tintOf(tint)), tint).toEqual([1, 1, 1]);
  });

  it("colours fully at full brightness, and half as much at half", () => {
    expect(rounded(tintOf("#ff0000"))).toEqual([1, 0, 0]);
    expect(rounded(tintOf("#800000"))).toEqual([1, 0.5, 0.5]);
  });

  it("never changes how much a pane blocks", () => {
    const pane = [0.5, 0.5, 0.5, 0.5];
    for (const tint of ["#000000", "#400000", "#ff0000"]) {
      const { T, sight } = texelModel(pane, lookFrom({ tint }));
      expect([Math.max(...T), sight], tint).toEqual([0.5, 0.5]);
    }
  });
});
