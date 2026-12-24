import { describe, expect, it } from "vitest";
import { pixelReader } from "../../../../scripts/core/image-copies/panes.js";
import { crossesPane, sightBetween } from "../../../../scripts/core/sight/eye-rays.js";
import { mural } from "../../../support/shapes.js";

/** Pickets 10 px wide every 20 px, on a wall along x at y 200, 150 px tall. */
function fence() {
  const w = 64, h = 8, data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x += 2) data[(y * w + x) * 4 + 3] = 255;
  return { m: mural({ ax: 0, ay: 200, bx: 640, by: 200, bottom: 0, top: 150 }), read: pixelReader({ data, w, h }) };
}

describe("sight between an eye and a point", () => {
  const beyond = { x: 325, y: 600, z: 30 }, close = [{ ...fence(), eye: { x: 325, y: 196 } }];

  it("is blocked by a picket, however close the eye", () => {
    expect(sightBetween(60, beyond, close)).toBeLessThan(0.15);
  });

  it("is whole through the gap beside the picket", () => {
    const eye = { x: 335, y: 196 };
    expect(sightBetween(60, { x: 335, y: 600, z: 30 }, [{ ...close[0], eye }])).toBeGreaterThan(0.9);
  });

  it("is whole on the eye's own side of the wall", () => {
    expect(sightBetween(60, { x: 325, y: 100, z: 30 }, close)).toBe(1);
  });
});

describe("a line that crosses a pane", () => {
  const { m } = fence(), eye = { x: 300, y: 100, z: 100 };

  it("passes between its ends and its heights", () => {
    expect(crossesPane(m, eye, { x: 300, y: 300, z: 0 })).toBe(true);
  });

  it.each([
    ["short of it", { x: 300, y: 150, z: 0 }],
    ["past its end", { x: 1200, y: 300, z: 0 }],
    ["over its top", { x: 300, y: 300, z: 300 }],
    ["along it", { x: 500, y: 100, z: 100 }]
  ])("does not run %s", (_, p) => {
    expect(crossesPane(m, eye, p)).toBe(false);
  });
});
