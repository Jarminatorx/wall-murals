import { describe } from "vitest";
import { check } from "../../../support/checks.js";
import * as G from "../../../support/core.js";
import { near, wall } from "../../../support/shapes.js";

describe("what a texel does", () => {
  const rig = G.directionalRig({ toLight: 270, altitude: 45, floor: 0 });
  const T = (px, o = {}) => G.transmissionAt(wall(o), rig, 200, 50, () => px);
  check("lead (black, alpha 1): solid", T([0, 0, 0, 1]).every(v => near(v, 0)), T([0, 0, 0, 1]));
  check("a painting (alpha 1, any colour): solid", T([0.9, 0.5, 0.2, 1]).every(v => near(v, 0)));
  check("a clear hole (alpha 0): neither stops nor tints, whatever its colour", T([1, 0, 0, 0]).every(v => near(v, 1)) && T([0, 0, 0, 0]).every(v => near(v, 1)));
  const pane = T([1, 0, 0, 0.3]);
  // what passes = (1 − alpha) × the colour's hue.
  check("a red pane at alpha 0.3: red passes at 0.7, the rest stopped", near(pane[0], 0.7) && near(pane[1], 0) && near(pane[2], 0), pane);
  check("a white pane at alpha 0.5: half the light, uncoloured", T([1, 1, 1, 0.5]).every(v => near(v, 0.5)));
  check("a black pane at alpha 0.5: half the light, uncoloured (colour no second alpha)", T([0, 0, 0, 0.5]).every(v => near(v, 0.5)));
  check("a dark red pane passes as a bright one (the hue, not the brightness)", T([0.3, 0, 0, 0.5]).every((v, i) => near(v, [0.5, 0, 0][i])), T([0.3, 0, 0, 0.5]));
  // lead and panes alike let all through, uncoloured.
  // Sight density and Sight tint change sight only; the light as graded.
  { const pane = [1, 0, 0, 0.6], L1 = G.lookFrom({}), L2 = G.lookFrom({ sightDensity: 1.5, sightTint: 0 });
    const m1 = G.texelModel(pane, L1), m2 = G.texelModel(pane, L2);
    check("sight: Sight density 1.5 hides more (0.4 → 0.1 let by); the light unchanged", near(m1.sight, 0.4) && near(m2.sight, 0.1) && m1.T.every((v, i) => near(v, m2.T[i])), JSON.stringify([m1.sight, m2.sight]));
    check("sight: Sight tint 0: the view only darker, not red", near(m2.over[0], m2.over[1]) && near(G.texelSight(0.6, L2), 0.1));
    check("sight: Sight density 0 hides nothing", near(G.texelSight(1, G.lookFrom({ sightDensity: 0 })), 1)); }
  check("Gain 0: no image (lead and a pane let all through, uncoloured)", T([0, 0, 0, 1], { alphaGain: 0 }).every(v => near(v, 1)) && T([1, 0, 0, 0.3], { alphaGain: 0 }).every(v => near(v, 1)));
  check("Gain 0.1: a pane's colour faint (fading with its density)", (t => t[1] > 0.8 && t[1] < 0.99 && t[0] > t[1])(T([1, 0, 0, 0.3], { alphaGain: 0.1 })), T([1, 0, 0, 0.3], { alphaGain: 0.1 }));
  check("Gain 0.5: lead half there, grey", T([0, 0, 0, 1], { alphaGain: 0.5 }).every(v => near(v, 0.5)) && T([0.9, 0.1, 0.1, 1], { alphaGain: 0.5 }).every(v => near(v, 0.5)));
  check("Lift 1: even holes are solid", T([0, 0, 0, 0], { alphaLift: 1 }).every(v => near(v, 0)));
  check("Lift 0.4: a hole dims, uncoloured", T([1, 0, 0, 0], { alphaLift: 0.4 }).every(v => near(v, 0.6)));
  check("Invert: bars ↔ gaps (lead clear, holes solid)", T([0, 0, 0, 1], { alphaInvert: true }).every(v => near(v, 1)) && T([0, 0, 0, 0], { alphaInvert: true }).every(v => near(v, 0)));
  const inv = T([1, 0, 0, 0.7], { alphaInvert: true });
  check("Invert: a pane at 0.7 reads as one at 0.3", near(inv[0], 0.7) && near(inv[1], 0), inv);
  check("alpha grade: Lift and Gain 0–1, Invert a box", G.lookFrom({ alphaLift: 2, alphaGain: -1 }).alphaLift === 1 && G.lookFrom({ alphaGain: -1 }).alphaGain === 0 && G.lookFrom({ alphaInvert: "true" }).alphaInvert === true && G.lookFrom({}).alphaInvert === false);
  // Gamma bends the greys (a^(1/γ)); lead (1) and holes (0) don't move, nor whether the colour counts.
  { const g = x => G.alphaGrade(x, G.lookFrom({ alphaGamma: 0.3 }));
    check("alpha Gamma 0.3: 0.63 → about 0.21, 0.88 → about 0.65; 0 and 1 stay", near(g(0.63).d, 0.214, 0.01) && near(g(0.88).d, 0.653, 0.01) && g(0).d === 0 && g(1).d === 1, `${g(0.63).d} ${g(0.88).d}`);
    check("alpha Gamma 0.46: a thinned pane's colour fades with its density (below HOLE_ALPHA)", near(g(0.63).k, Math.min(1, g(0.63).d / G.HOLE_ALPHA)) && g(1).k === 0);
    check("alpha Gamma: Gain and Lift after it", near(G.alphaGrade(0.5, G.lookFrom({ alphaGamma: 2, alphaGain: 0.5 })).d, 0.5 * Math.SQRT1_2, 1e-6));
    check("alpha Gamma: clamped to its range, 1 by default", G.lookFrom({ alphaGamma: 0 }).alphaGamma === G.LOOK_FLAGS.alphaGamma.min && G.lookFrom({ alphaGamma: 9 }).alphaGamma === G.LOOK_FLAGS.alphaGamma.max && G.lookFrom({}).alphaGamma === 1); }
  check("colour counts on panes only: in over HOLE_ALPHA from a hole, out over SOLID_EDGE to a solid", G.alphaGrade(G.HOLE_ALPHA, G.LOOK_DEFAULTS).k === 1 && near(G.alphaGrade(G.HOLE_ALPHA / 2, G.LOOK_DEFAULTS).k, 0.25) && G.alphaGrade(1 - G.SOLID_EDGE, G.LOOK_DEFAULTS).k > 0.999 && G.alphaGrade(0, G.LOOK_DEFAULTS).k === 0 && G.alphaGrade(1, G.LOOK_DEFAULTS).k === 0);
  check("tint: on the pane, not the hole", (t => near(t[0], 0.5) && near(t[1], 0) && near(t[2], 0))(T([1, 1, 1, 0.5], { tint: "#ff0000" })) && T([1, 1, 1, 0], { tint: "#ff0000" }).every(v => near(v, 1)));
  check("sight: 1 − the density, whatever the colour", near(G.texelSight(0.3, G.LOOK_DEFAULTS), 0.7) && G.texelSight(1, G.LOOK_DEFAULTS) === 0 && near(G.texelSight(1, G.lookFrom({ alphaInvert: true })), 1));
});

describe("sight through a texel", () => {
  const eyeT = (look, a, rgb = [0.4, 0, 0]) => G.wallTexel(G.lookFrom(look), 0.5, 0.5, 0, 0, 0, () => [...rgb, a], { eye: true })[0];
  check("eye: lead (alpha 1) hides all", eyeT({}, 1) === 0);
  check("eye: a pane at alpha 0.3 shows 0.7, whatever its colour", near(eyeT({}, 0.3), 0.7) && near(eyeT({}, 0.3, [0, 0, 0]), 0.7));
  check("eye: Tint doesn't hide (it colours)", near(eyeT({ tint: "#0000ff" }, 0.3), 0.7));
  check("eye: Gain and Lift and Invert count", near(eyeT({ alphaGain: 0.5 }, 1), 0.5) && eyeT({ alphaLift: 1 }, 0) === 0 && eyeT({ alphaInvert: true }, 1) === 1);
  check("eye: matches the sight profile", near(G.sightProfile(G.lookFrom({}), () => [0.3, 0.3, 0.3, 0.4], { columns: 4 })[0], 0.6));
});

describe("the light's colour, and the paint the view shows", () => {
  const red06 = () => [0.6, 0, 0, 0.5];
  const rig = G.directionalRig({ toLight: 270, altitude: 45, floor: 0 });
  const T = o => G.transmissionAt(wall(o), rig, 200, 50, red06);
  // The view past as a painted sheet: seen 1 − density, paint = colour × density × Sight tint.
  { const M = (px, look = {}) => { const L = G.lookFrom(look); return G.texelModel(G.gradeTexel(px, L), L); };
    check("paint: a red 0.6 pane at 0.5: seen 0.5, painted 0.3 red", near(M([0.6, 0, 0, 0.5]).seen, 0.5) && near(M([0.6, 0, 0, 0.5]).paint[0], 0.3) && near(M([0.6, 0, 0, 0.5]).paint[1], 0), M([0.6, 0, 0, 0.5]));
    check("paint: Lift 1 an all-white sheet (0.5 white over half what's behind)", M([0.6, 0, 0, 0.5], { colourLift: 1 }).paint.every(v => near(v, 0.5)));
    check("paint: Lift −1 none (only darker)", M([0.6, 0, 0, 0.5], { colourLift: -1 }).paint.every(v => near(v, 0)));
    check("paint: Sight tint 0 none; 0.5 half", M([0.6, 0, 0, 0.5], { sightTint: 0 }).paint.every(v => near(v, 0)) && near(M([0.6, 0, 0, 0.5], { sightTint: 0.5 }).paint[0], 0.15));
    check("paint: a clear hole none, seen all", M([1, 1, 1, 0]).paint.every(v => near(v, 0)) && near(M([1, 1, 1, 0]).seen, 1));
  }
  check("red 0.6 at alpha 0.5: (1 − 0.5) × red's hue", near(T({})[0], 0.5) && near(T({})[1], 0), T({}));
  check("colour Gain 0 (black): the alpha's grey shadow, 0.5", T({ colourGain: 0 }).every(v => near(v, 0.5)), T({ colourGain: 0 }));
  check("colour Lift −1 and Lift 1 both the alpha's grey (0.5); the lead stays solid", T({ colourLift: -1 }).every(v => near(v, 0.5)) && T({ colourLift: 1 }).every(v => near(v, 0.5)) && G.transmissionAt(wall({ colourLift: 1 }), rig, 200, 50, () => [0, 0, 0, 1]).every(v => near(v, 0)));
  check("Alpha Gamma 3 blocks more, Alpha Lift 1 blocks all; Lift 0.95 → 1 with no jump", T({ alphaGamma: 3 })[0] < T({})[0] - 0.05 && T({ alphaLift: 1 }).every(v => near(v, 0)) && T({ alphaLift: 0.95 })[0] < 0.06, [T({ alphaGamma: 3 }), T({ alphaLift: 0.95 })]);
});

// Alpha Gain fades the whole texel towards clear, colour too; hue kept, bars darkest.
describe("Alpha Gain", () => {
  const L = g => ({ ...G.LOOK_DEFAULTS, alphaGain: g });
  const teal = [0.1, 0.6, 0.6, 0.5, 1], lead = [0, 0, 0, 1, 1];
  const t1 = G.texelModel(teal, L(1)).T, t01 = G.texelModel(teal, L(0.1)).T, l01 = G.texelModel(lead, L(0.1)).T;
  const want = t1.map(c => 1 - 0.1 * (1 - c));
  check("Gain 0.1: a pane is its Gain-1 self mixed 90 % towards clear", t01.every((c, i) => Math.abs(c - want[i]) < 1e-6), JSON.stringify([t01, want]));
  check("Gain 0.1: the lead lets 90 % by, still darker than the pane", Math.abs(l01[0] - 0.9) < 1e-6 && l01.every((c, i) => c < t01[i] + 1e-9), JSON.stringify([l01, t01]));
  check("Gain 0.1: the pane keeps its hue (red stopped most)", t01[0] < t01[1] && Math.abs(t01[1] - t01[2]) < 1e-6, JSON.stringify(t01));
  check("Gain 1: unchanged by the fade", JSON.stringify(G.texelModel(teal, L(1)).T) === JSON.stringify(t1));
  // Sight density 0.1 fades the overlay as Gain 0.1 fades the light.
  const o1 = G.texelModel(teal, L(1)).over, o01 = G.texelModel(teal, { ...L(1), sightDensity: 0.1 }).over;
  check("Sight density 0.1: the overlay mixed 90 % towards clear, hue kept", o01.every((c, i) => Math.abs(c - (1 - 0.1 * (1 - o1[i]))) < 1e-6), JSON.stringify([o01, o1]));
});

describe("the base", () => {
  const M = (px, look = {}) => { const L = G.lookFrom(look); return G.texelModel(G.gradeTexel(px, L), L); };
  const same = (a, b) => ["T", "over", "paint"].every(key => a[key].every((v, i) => near(v, b[key][i]))) && near(a.sight, b.sight) && near(a.seen, b.seen);
  const RED = { baseColor: "#ff0000" }, hole = [0, 0, 0, 0], lead = [0, 0, 0, 1], blue = [0, 0, 1, 0.5], rim = [0, 0, 0, 0.5, 0];
  check("transparency 1 changes nothing", [hole, lead, blue, rim].every(px => same(M(px, RED), M(px))));
  for (const baseTransparency of [0.9, 0.5, 0]) for (const sight of [{}, { sightDensity: 0.5 }, { sightDensity: 1.5, sightTint: 0.4 }]) {
    check(`a hole over a base of transparency ${baseTransparency} is a pane painted so, ${JSON.stringify(sight)}`, same(M(hole, { ...RED, baseTransparency, ...sight }), M([1, 0, 0, 1 - baseTransparency], sight)));
  }
  check("a pane keeps its own colour", same(M(blue, { ...RED, baseTransparency: 0.5 }), M(blue)));
  check("a solid stays solid", M(lead, { ...RED, baseTransparency: 0.5 }).T.every(v => near(v, 0)));
  check("the rim of a solid lets by half of what the base does", near(M(rim, { ...RED, baseTransparency: 0.6 }).T[0], 0.3) && near(M(rim, { ...RED, baseTransparency: 0.6 }).T[1], 0));
  check("Invert puts the base where the picture was solid", same(M(lead, { ...RED, baseTransparency: 0.5, alphaInvert: true }), M([1, 0, 0, 0.5])));
  check("Gain 0 leaves the base alone", same(M(lead, { ...RED, baseTransparency: 0.5, alphaGain: 0 }), M([1, 0, 0, 0.5])));
  check("the colour grade and Tint leave the base alone", same(M(hole, { ...RED, baseTransparency: 0.5, colourInvert: true, tint: "#00ff00" }), M([1, 0, 0, 0.5])));
  check("flat sight passes the base's transparency", near(G.texelSight(0, G.lookFrom({ ...RED, baseTransparency: 0.3 })), 0.3) && near(G.texelSight(1, G.lookFrom({ ...RED, baseTransparency: 0.3 })), 0));
});
