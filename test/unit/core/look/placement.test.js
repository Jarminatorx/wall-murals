import { describe } from "vitest";
import { check } from "../../../support/checks.js";
import * as G from "../../../support/core.js";
import { near } from "../../../support/shapes.js";

describe("Fit \"height\"", () => {
  check("Fit 'height': listed, and the wall's height from the image", G.LOOK_FLAGS.fit.options.includes("height") && G.heightFromImageOn({ fit: "height" }) && G.heightFromImageOn({ heightFromImage: true }) && !G.heightFromImageOn({ fit: "cover" }));
  const L = G.placeLook(G.lookFrom({ fit: "height" }), 2, 1.5);
  check("Fit 'height': the image on the wall as it is (no Fit / Cover scaling)", L.scaleX === 1 && L.scaleY === 1 && L.fit === "height", JSON.stringify([L.scaleX, L.scaleY, L.fit]));
  check("height from image: 20 ft wall, a 3 : 4 image: 26.7 ft", near(G.heightFromImage(20, 3, 4), 80 / 3) && G.heightFromImage(0, 3, 4) === null);
});
