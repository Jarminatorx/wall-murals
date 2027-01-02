import { animatedLook, directionalRig, faceLight, lookFrom, paneMap, placeLook, pointRig } from "../../../support/core.js";
import { compare } from "./compare.js";
import { check, muralAlong } from "./lab.js";
import { premultiplied, stacked, stackedWithPanes, straight } from "./pictures.js";

const SLOPED = [100, 200, 400, 260], LEVEL = [100, 200, 400, 200], WINDOW = [120, 220, 380, 260];
const FAR_BOUND = [-600, -600, 2400, 2400];

const lampHigh = pointRig({ x: 250, y: 0, z: 260, floor: 0, radius: 800 });
const lampLow = pointRig({ x: 250, y: 20, z: 90, floor: 0, radius: 700 });
const slant = directionalRig({ toLight: 230, altitude: 35, floor: 0 });
const along = directionalRig({ toLight: 180, altitude: 40, floor: 0 });
const bulbLamp = { ...lampHigh, bulb: 45 };
const wideSun = degrees => ({ ...slant, bulb: Math.tan(degrees * Math.PI / 180) });

const thin = muralAlong(SLOPED);
const glass = muralAlong(SLOPED, { bottom: 20 });
const thick = muralAlong(LEVEL, { top: 120, thickness: 30 });
const second = muralAlong([150, 420, 380, 380], { top: 90 });
const styled = muralAlong(SLOPED, { bottom: 20, alphaGain: 0.8, alphaLift: 0.1, colourGain: 1.4, saturation: 0.6, tile: "repeat", scaleX: -0.4, scaleY: 0.7, offsetX: 0.13, offsetY: -0.2 });

/** The mural at a moment `t` of its motions. */
function moved(line, more, t) {
  const m = muralAlong(line, more);
  return { ...m, look: animatedLook(m.look, t, { lenPx: m.len, heightPx: m.top - m.bottom, grid: 100 }) };
}

function compareLights() {
  compare("lamp above, thin", { rig: lampHigh, murals: [thin], source: straight });
  compare("lamp below the top, thin", { rig: lampLow, murals: [thin], source: straight });
  compare("lamp, glass", { rig: lampHigh, murals: [glass], source: straight });
  compare("lamp, premultiplied image", { rig: lampHigh, murals: [glass], source: premultiplied });
  compare("directional, thick at a slant", { rig: slant, murals: [thick], source: straight });
  compare("directional, thick end on", { rig: along, murals: [thick], source: straight });
  compare("lamp, two murals multiply", { rig: lampHigh, murals: [thin, second], source: straight });
  const deep = muralAlong(LEVEL, { top: 300, thickness: 20 });
  compare("lamp 22 ft up, 1 ft deep (stepped by texels)", { rig: pointRig({ x: -150, y: -350, z: 440, floor: 0, radius: 1400 }), murals: [deep], source: straight, bound: FAR_BOUND });
  const longWall = muralAlong([100, 200, 700, 200], { top: 120, thickness: 30 }), grazing = pointRig({ x: -200, y: 120, z: 220, floor: 0, radius: 1400 });
  compare("grazing a long thick wall, 6 steps, thickened copies", { rig: grazing, murals: [longWall], source: stacked, bound: FAR_BOUND, maxSteps: 6 });
}

function compareLooks() {
  compare("lamp, glass with every control set", { rig: lampHigh, murals: [styled], source: straight });
  compare("lamp, every control set, premultiplied", { rig: lampHigh, murals: [styled], source: premultiplied });
  compare("lamp, glass with every control set, thickened copies", { rig: lampHigh, murals: [styled], source: stacked, maxSteps: 8 });
  const once = muralAlong(LEVEL, { top: 120, thickness: 30, scaleX: 0.5, offsetX: 0.3, saturation: 0, alphaInvert: true });
  compare("directional, thick, one copy offset", { rig: slant, murals: [once], source: straight });
  compare("lamp, graded glass, thick", { rig: lampHigh, murals: [muralAlong(LEVEL, { top: 120, thickness: 30, saturation: 0.6 })], source: straight });
  const inverted = muralAlong(SLOPED, { colourInvert: true, colourGamma: 2.5, colourGain: 4, colourLift: 0.1 });
  compare("lamp, glass, Invert + Gamma 2.5 + Gain 4 + Lift 0.1", { rig: lampHigh, murals: [inverted], source: straight, shadow: false });
  compare("lamp, glass, Gamma 0.4 + Lift −0.2", { rig: lampHigh, murals: [muralAlong(SLOPED, { colourGamma: 0.4, colourLift: -0.2 })], source: straight, shadow: false });
  const turned = muralAlong(LEVEL, placeLook(lookFrom({ scaleX: 0.5, scaleY: 0.8, rotation: 30, saturation: 1.6, fillColor: "#40a0ff", fillTransparency: 0.6 }), 300 / 150, 2));
  compare("lamp, rotated 30° with grading and a tinted Fill", { rig: lampHigh, murals: [turned], source: stacked });
}

function compareBases() {
  const base = { baseColor: "#30a0ff", baseTransparency: 0.55 };
  compare("lamp, a base in the clear parts", { rig: lampHigh, murals: [muralAlong(SLOPED, { bottom: 20, ...base })], source: straight });
  compare("lamp, a base with the alpha inverted and thinned", { rig: lampHigh, murals: [muralAlong(SLOPED, { bottom: 20, ...base, alphaInvert: true, alphaGain: 0.7 })], source: straight });
  compare("lamp, a thick mural with a base", { rig: lampHigh, murals: [muralAlong(LEVEL, { top: 120, thickness: 30, ...base })], source: straight });
}

function compareWindows() {
  const filled = muralAlong(WINDOW, { top: 140, thickness: 8, scaleX: 0.55, scaleY: 0.5, offsetX: 0.08, fillColor: "#3080ff", fillTransparency: 0.65 });
  compare("lamp, a window with Fill", { rig: lampHigh, murals: [filled], source: straight });
  compare("lamp with a bulb, a window with Fill", { rig: bulbLamp, murals: [filled], source: stacked, lightSamples: 16 });
  const frosted = muralAlong(WINDOW, { top: 140, scaleX: 0.6, scaleY: 0.6, fillColor: "#4060c0", fillTransparency: 0.4, frost: 0.6 });
  compare("lamp, a frosted window (hard light)", { rig: lampHigh, murals: [frosted], source: stacked });
  compare("lamp with a bulb, a frosted window", { rig: bulbLamp, murals: [frosted], source: stacked, lightSamples: 12 });
  compare("directional, thick and frosted", { rig: slant, murals: [muralAlong(LEVEL, { top: 120, thickness: 20, frost: 0.4 })], source: stacked, maxSteps: 12 });
  const tinted = muralAlong(WINDOW, { top: 140, scaleX: 0.6, scaleY: 0.6, fillColor: "#ffffff", fillTransparency: 0.7, tint: "#60a0ff" });
  compare("lamp, a tinted glass window in Fill", { rig: lampHigh, murals: [tinted], source: stacked });
  compare("directional, thick tinted glass at a slant", { rig: slant, murals: [muralAlong([100, 200, 400, 230], { top: 120, thickness: 24, tint: "#40ff40" })], source: stacked, maxSteps: 12 });
  const { data, w, h } = straight.picture, panes = paneMap(data, w, h);
  check("pane map: the test image has both panes and rims", panes.some(v => v > 0.99) && panes.some(v => v < 0.01), [Math.min(...panes), Math.max(...panes)]);
  compare("lamp, tinted glass with the pane map", { rig: lampHigh, murals: [muralAlong([120, 220, 380, 220], { top: 140, tint: "#ffd080" })], source: stackedWithPanes });
}

function compareDoors() {
  const leaf = muralAlong([150, 220, 330, 300], { top: 140, thickness: 10, u0: 0.25, u1: 0.75 });
  compare("lamp, a door piece (its slice of the image)", { rig: lampHigh, murals: [leaf], source: straight });
  const risen = muralAlong(WINDOW, { bottom: 50, top: 190, clipBottom: 0, clipTop: 140, thickness: 8 });
  compare("lamp, a risen leaf clipped at the lintel", { rig: lampHigh, murals: [risen], source: straight });
  const doorway = muralAlong(LEVEL, { top: 100, fillTransparency: 0 }), above = muralAlong(LEVEL, { bottom: 100, top: 200, fillTransparency: 0, solid: true });
  compare("lamp with a bulb, a doorway and the wall above, added up", { rig: bulbLamp, murals: [doorway, above, second], source: stacked, lightSamples: 16, groups: [[0, 1]] });
  const side = { reach: 100, bottom: 0, top: 1e6 }, way = { ax: 100, ay: 200, ex: 1, ey: 0, len: 300, start: side, end: { ...side, reach: 1000, top: 150 }, lintel: null }, whole = { ...way, lintel: [0, 0, 100, 200] };
  compare("lamp with a bulb, a doorway between walls", { rig: bulbLamp, murals: [{ ...doorway, way }, { ...above, way }], source: stacked, lightSamples: 16, groups: [[0, 1]] });
  const swung = { ...muralAlong([100, 200, 360, 350], { top: 100 }), way: whole };
  compare("lamp with a bulb, a leaf swung from the wall", { rig: bulbLamp, murals: [swung, { ...above, way }], source: stacked, lightSamples: 16 });
  compare("directional with a bulb, a leaf swung from the wall", { rig: wideSun(3), murals: [swung], source: stacked, lightSamples: 16 });
  const left = muralAlong([100, 200, 250, 200], { top: 120, u0: 0, u1: 0.5, thickness: 6 }), right = muralAlong([250, 200, 400, 200], { top: 120, u0: 0.5, u1: 1, thickness: 6 });
  compare("directional with a bulb, a closed double door, added up", { rig: wideSun(3), murals: [left, right], source: stacked, lightSamples: 12, groups: [[0, 1]] });
}

function compareSoftness() {
  compare("lamp with a 45 px bulb, thin, 16 points", { rig: bulbLamp, murals: [thin], source: stacked, lightSamples: 16 });
  compare("lamp with a bulb, stained glass, 8 points", { rig: { ...lampLow, bulb: 30 }, murals: [glass], source: stacked, lightSamples: 8 });
  compare("lamp with a bulb, thick, 12 points (steps per point fewer)", { rig: bulbLamp, murals: [thick], source: stacked, lightSamples: 12, maxSteps: 16 });
  compare("directional with an angular bulb (4°), 16 points", { rig: wideSun(4), murals: [thin, second], source: stacked, lightSamples: 16 });
  const card = faceLight(muralAlong([250, 150, 250, 350], { top: 80 }), lampLow);
  compare("lamp with a bulb, a card turned to face it", { rig: { ...lampLow, bulb: 25 }, murals: [card], source: stacked, lightSamples: 8 });
  const soft = { soft: 12, softA: true, softB: true, softZ: true };
  compare("lamp, soft edges, thin", { rig: lampHigh, murals: [muralAlong(SLOPED, soft)], source: straight });
  compare("lamp below the top, soft edges, one end shared", { rig: lampLow, murals: [muralAlong(SLOPED, { bottom: 20, ...soft, softB: false })], source: straight });
  compare("directional, soft edges, thick", { rig: slant, murals: [muralAlong(LEVEL, { top: 120, thickness: 30, ...soft })], source: straight });
  compare("lamp with a bulb, soft edges (the wider wins)", { rig: bulbLamp, murals: [muralAlong(SLOPED, soft)], source: stacked, lightSamples: 16 });
}

function compareMotions() {
  const leaning = { ...muralAlong(SLOPED, { thickness: 12 }), sway: 0.06 };
  compare("lamp, a leaning (swaying) thick mural", { rig: lampHigh, murals: [leaning], source: straight });
  const rippled = moved([100, 220, 400, 220], { top: 140, ripple: 1, tint: "#ffe0a0" }, 3.1);
  check("fx: the rippled test mural has its warp", rippled.look.fx?.B[3] === 1);
  compare("lamp with a bulb, rippled glass", { rig: bulbLamp, murals: [rippled], source: stacked, lightSamples: 8 });
  const travelling = moved([100, 220, 400, 250], { top: 140, ripple: 0.8, rippleSize: 0.7, rippleSpeed: 0.3, rippleAngle: 30, tint: "#a0e0ff" }, 2.2);
  compare("lamp, a travelling Ripple", { rig: lampHigh, murals: [travelling], source: stacked });
  const swirled = moved(SLOPED, { swirl: 200, swirlRadius: 0.9, swirlSpeed: 40, spin: 20, pulse: 0.1 }, 1.3);
  compare("lamp, Swirl with Spin and Pulse", { rig: lampHigh, murals: [swirled], source: straight });
  const mirrored = moved([100, 200, 400, 230], { top: 120, tile: "mirror", scaleX: 0.35, scaleY: -0.6, offsetX: 0.1, drift: 0.7, driftAngle: 20, swirl: 60 }, 4.4);
  compare("directional, Mirror tile drifting, with Swirl", { rig: slant, murals: [mirrored], source: straight });
  const mirrorRipple = moved(LEVEL, { top: 120, thickness: 20, tile: "mirror", scaleX: 0.4, ripple: 0.6, rippleSize: 0.5 }, 0.8);
  compare("directional, thick, Mirror and a Ripple", { rig: slant, murals: [mirrorRipple], source: stacked, maxSteps: 12 });
}

export function compareAll() {
  compareLights();
  compareLooks();
  compareBases();
  compareWindows();
  compareDoors();
  compareSoftness();
  compareMotions();
}
