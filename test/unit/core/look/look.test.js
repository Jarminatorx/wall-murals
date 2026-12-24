import { describe } from "vitest";
import { check } from "../../../support/checks.js";
import * as G from "../../../support/core.js";
import { near, solid, wall } from "../../../support/shapes.js";

describe("the look: grading, placement and Fill", () => {
  const L = o => G.lookFrom({ ...o });
  const uv = (o, u, v) => G.imageUv(L(o), u, v);
  check("uv: defaults are the wall", JSON.stringify(uv({}, 0.3, 0.7)) === "[0.3,0.7]");
  // Scale about the wall's middle.
  check("uv: half scale sits in the middle, clear past it", JSON.stringify(uv({ scaleX: 0.5 }, 0.5, 0.5)) === "[0.5,0.5]" && near(uv({ scaleX: 0.5 }, 0.3, 0.5)[0], 0.1) && uv({ scaleX: 0.5 }, 0.2, 0.5) === null && uv({ scaleX: 0.5 }, 0.8, 0.5) === null);
  check("uv: half scale both ways: a window in the middle", uv({ scaleX: 0.5, scaleY: 0.5 }, 0.5, 0.5) !== null && uv({ scaleX: 0.5, scaleY: 0.5 }, 0.5, 0.1) === null);
  check("uv: offset moves the middle", JSON.stringify(uv({ scaleX: 0.5, offsetX: 0.25 }, 0.75, 0.5)) === "[0.5,0.5]");
  check("uv: repeat tiles", near(uv({ scaleX: 0.5, repeat: true }, 0.625, 0.5)[0], 0.75) && near(uv({ scaleX: 0.5, repeat: true }, 0.1, 0.5)[0], 0.7));
  // Fit / Cover keep the image's shape (a 20 × 10 wall, a square image).
  const P = (fit, ia = 1) => G.placeLook(L({ fit }), 2, ia);
  check("fit: a square image on a 2:1 wall fills its height, half its length", near(P("fit").scaleX, 0.5) && near(P("fit").scaleY, 1));
  check("cover: fills its length, half the height shows", near(P("cover").scaleX, 1) && near(P("cover").scaleY, 2));
  check("fit: a 4:1 image on a 2:1 wall fills its length", near(P("fit", 4).scaleX, 1) && near(P("fit", 4).scaleY, 0.5));
  check("stretch: as it is", near(P("stretch").scaleX, 1) && near(P("stretch").scaleY, 1));
  check("fit keeps Scale: 0.5 halves it", near(G.placeLook(L({ fit: "fit", scaleX: 0.5, scaleY: 0.5 }), 2, 1).scaleX, 0.25));
  check("uv: offset moves it", near(uv({ offsetX: 0.25 }, 0.5, 0.5)[0], 0.25) && uv({ offsetX: 0.25 }, 0.1, 0.5) === null);
  check("uv: negative scale mirrors", near(uv({ scaleX: -1 }, 0.2, 0.5)[0], 0.8) && near(uv({ scaleY: -1 }, 0.5, 0.1)[1], 0.9));
  check("uv: offset with repeat wraps", near(uv({ offsetX: 0.25, repeat: true }, 0.1, 0.5)[0], 0.85));
  const g = (o, t) => G.gradeTexel(t, L(o));
  check("grade: defaults leave it", JSON.stringify(g({}, [0.2, 0.4, 0.6, 0.8])) === JSON.stringify([0.2, 0.4, 0.6, 0.8]));
  const grey = g({ saturation: -1 }, [1, 0, 0, 1]);
  check("grade: saturation −1 is grey", near(grey[0], grey[1]) && near(grey[1], grey[2]) && near(grey[0], 0.2126));
  check("grade: brightness", near(g({ brightness: 0.5 }, [0.8, 0.4, 0.2, 1])[0], 0.4) && near(g({ brightness: 2 }, [0.8, 0.4, 0.2, 1])[0], 1));
  // in^(1/Gamma) × Gain + Lift, Invert after.
  check("grade: Gamma 2 lightens a mid grey (0.25 → 0.5), black and white stay", near(g({ colourGamma: 2 }, [0.25, 0.25, 0.25, 1])[0], 0.5) && near(g({ colourGamma: 2 }, [0, 0, 0, 1])[0], 0) && near(g({ colourGamma: 2 }, [1, 1, 1, 1])[0], 1));
  // Gamma per channel (lighter, a little washed out); Gain keeps the hue, past full towards white
  // quickly (Gain 10 on a mid colour almost white); Invert first, so Lift 1 is white and Gain 0 black with it too.
  { const red = [0.8, 0.2, 0.2, 1], ratio = c => c[1] / c[0];
    check("grade: Gain 1.25 on a red: full red, same hue", near(ratio(g({ colourGain: 1.25 }, red)), 0.25) && near(g({ colourGain: 1.25 }, red)[0], 1));
    check("grade: Gain 3: past full, well towards white", (c => near(c[0], 1) && c[1] > 0.5 && c[1] < 0.9)(g({ colourGain: 3 }, red)), g({ colourGain: 3 }, red));
    check("grade: Gain 10 on a mid colour is almost white", g({ colourGain: 10 }, [0.4, 0.2, 0.1, 1]).slice(0, 3).every(v => v > 0.85), g({ colourGain: 10 }, [0.4, 0.2, 0.1, 1]));
    check("grade: WHITE_AT × full is white", g({ colourGain: 10 }, [1, 0, 0, 1]).slice(0, 3).every(v => near(v, 1)));
    check("grade: Gamma 3 on a red: lighter and washed out (the green and blue come up more)", (c => c[0] > 0.9 && ratio(c) > 0.5)(g({ colourGamma: 3 }, red)), g({ colourGamma: 3 }, red));
    check("grade: Gamma 0.5 darker and richer", (c => near(c[0], 0.64) && near(c[1], 0.04))(g({ colourGamma: 0.5 }, red)));
    for (const inv of [false, true]) {
      check(`grade: Lift 1 white, Lift −1 black, Gain 0 black (Invert ${inv})`, g({ colourLift: 1, colourInvert: inv }, red).slice(0, 3).every(v => near(v, 1)) && g({ colourLift: -1, colourInvert: inv }, red).slice(0, 3).every(v => near(v, 0)) && g({ colourGain: 0, colourInvert: inv }, red).slice(0, 3).every(v => near(v, 0)));
      check(`grade: Gain 10 brighter, never darker (Invert ${inv})`, (s0 => g({ colourGain: 10, colourInvert: inv }, red).slice(0, 3).every((v, i) => v >= s0[i] - 1e-9))(g({ colourInvert: inv }, red)));
    } }
  check("grade: Lift adds (0.2 + 0.3), and clamps", near(g({ colourLift: 0.3 }, [0.2, 0.9, 0, 1])[0], 0.5) && near(g({ colourLift: 0.3 }, [0.2, 0.9, 0, 1])[1], 1) && near(g({ colourLift: -0.3 }, [0.2, 0.9, 0, 1])[0], 0));
  check("grade: Gain × (an old Brightness reads as Gain)", near(g({ colourGain: 3 }, [0.2, 0, 0, 1])[0], 0.6) && near(g({ brightness: 0.5 }, [0.8, 0, 0, 1])[0], 0.4));
  check("grade: Invert before the grade", near(g({ colourInvert: true, colourGain: 0.5 }, [0.8, 0, 1, 1])[0], 0.1) && near(g({ colourInvert: true }, [0.8, 0, 1, 1])[1], 1));
  check("grade: Saturation up to 4", G.lookFrom({ saturation: 9 }).saturation === 4);
  // Saturation 0–2, 1 as it is.
  const g3 = (o, t) => G.gradeTexel(t, G.lookFrom({ ...o }));
  check("grade: saturation 0 is grey, 1 as it is", near(g3({ saturation: 0 }, [1, 0, 0, 1])[1], 0.2126) && JSON.stringify(g3({}, [0.2, 0.4, 0.6, 1])) === JSON.stringify([0.2, 0.4, 0.6, 1]));
  check("grade: no negatives", G.lookFrom({ saturation: -1 }).saturation === 0 && G.lookFrom({ colourGain: -1 }).colourGain === 0);
  check("a look read twice stays the same", JSON.stringify(G.lookFrom(G.lookFrom({ saturation: 0.5, alphaLift: 0.4, alphaInvert: true, tint: "#336699" }))) === JSON.stringify(G.lookFrom({ saturation: 0.5, alphaLift: 0.4, alphaInvert: true, tint: "#336699" })));
  check("grade: the alpha as it is (the alpha grade applies when it casts)", near(g({ alphaGain: 0.5 }, [0, 0, 0, 0.4])[3], 0.4));
  const rig = G.directionalRig({ toLight: 270, altitude: 45, floor: 0 });
  check("Gain 0.5 on an opaque image: half the light", near(G.transmissionAt(wall({ alphaGain: 0.5 }), rig, 200, 50, solid)[0], 0.5));
  check("scale 0.5, no repeat: the middle casts, the ends don't", G.transmissionAt(wall({ scaleX: 0.5 }), rig, 200, 50, solid)[0] < 1e-3 && G.transmissionAt(wall({ scaleX: 0.5 }), rig, 50, 50, solid)[0] > 0.999 && G.transmissionAt(wall({ scaleX: 0.5 }), rig, 350, 50, solid)[0] > 0.999);
  // Fill: the rest of the wall, like Slow Doors' glass (colour × (1 − opacity)).
  const filled = o => G.transmissionAt(wall({ scaleX: 0.5, fillColor: "#ff8000", ...o }), rig, 350, 50, solid);
  // the light takes Fill's colour by its Opacity: mix(1, colour, o); 0 nothing, 1 exactly the colour.
  check("fill: opacity 0 is nothing there, whatever the colour", filled({}).every(v => near(v, 1)), filled({}));
  const f5 = filled({ fillOpacity: 0.5 });
  check("fill: opacity 0.5 tints halfway", near(f5[0], 1) && near(f5[1], 0.5 + 0.5 * 128 / 255, 1e-3) && near(f5[2], 0.5), f5);
  check("fill: pure red at 0.99 is red, not black", (t => t[0] > 0.99 && t[1] < 0.02 && t[2] < 0.02)(G.transmissionAt(wall({ scaleX: 0.5, fillColor: "#ff0000", fillOpacity: 0.99 }), rig, 350, 50, solid)));
  check("fill: black (the default colour) at 1 is solid", G.transmissionAt(wall({ scaleX: 0.5, fillOpacity: 1 }), rig, 350, 50, solid).every(v => near(v, 0)));
  check("fill: white at 0 is nothing there", G.transmissionAt(wall({ scaleX: 0.5 }), rig, 350, 50, solid).every(v => near(v, 1)));
  check("fill: not with Repeat (the image covers the wall)", G.transmissionAt(wall({ scaleX: 0.5, repeat: true, fillColor: "#000000", fillOpacity: 1 }), rig, 350, 50, () => [0, 0, 0, 0]).every(v => near(v, 1)));
  check("fill: the image itself unchanged", G.transmissionAt(wall({ scaleX: 0.5, fillColor: "#ff0000", fillOpacity: 0.3 }), rig, 200, 50, () => [0, 0, 0, 0]).every(v => near(v, 1)));
  check("a look read twice keeps its fill", near(G.lookFrom(G.lookFrom({ fillColor: "#00ff00" })).fillR, 0) && near(G.lookFrom(G.lookFrom({ fillColor: "#00ff00" })).fillG, 1));
  check("scale 0.5, repeat: both halves", G.transmissionAt(wall({ scaleX: 0.5, repeat: true }), rig, 300, 50, solid)[0] < 1e-3);
});
