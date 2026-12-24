import { alphaGrade, footprint, gradeTexel, lookFrom, maskLayout, pointRig, texelModel, texelTransmission } from "../../../support/core.js";
import { check, farPoint, muralAlong, paintMask, paintOne, wholeLayout } from "./lab.js";
import { blurredTexture, bufferTexture, pictureOf, stencil, straight } from "./pictures.js";

const RGB = [0, 1, 2];
const near = (got, want, tolerance) => got.every((value, c) => Math.abs(value - want[c]) < tolerance);

/** The red pane of the test picture, found where the light passes as the CPU says it does, against the CPU's paint. */
function checkPaintPass() {
  const mural = muralAlong([100, 200, 400, 260], { bottom: 20 }), rig = pointRig({ x: 250, y: 0, z: 260, floor: 0, radius: 800 });
  const items = [{ mural, texture: straight.texture, footprint: footprint(mural, rig) }];
  const layout = maskLayout([items[0].footprint], [-600, -600, 1600, 1600], { minTexel: 4, maxSide: 256 });
  const light = paintMask(layout, rig, items, { maxSteps: 24 }), paint = paintMask(layout, rig, items, { maxSteps: 24, eye: true, paint: true });
  const cpu = texelModel(gradeTexel([220, 40, 40, 200].map(value => value / 255), mural.look), mural.look);
  const shares = (pixels, i) => RGB.map(c => pixels[i * 4 + c] / 255);
  const pane = Array.from({ length: layout.tw * layout.th }, (_, i) => i).filter(i => near(shares(light, i), cpu.T, 0.03));
  const errors = pane.map(i => Math.max(...shares(paint, i).map((value, c) => Math.abs(1 - value - cpu.paint[c])))), mean = errors.reduce((sum, error) => sum + error, 0) / errors.length;
  check("paint pass: the red pane painted as the CPU says (colour × density)", pane.length > 20 && mean < 0.03 && cpu.paint[0] > 0.3, JSON.stringify({ texels: pane.length, mean, paint: cpu.paint }));
}

/** On a coarse mask one sample a texel gives a staircase, and four give its edge the greys between. */
function checkSupersampling() {
  const solid = bufferTexture(stencil(8, 8, () => true)), layout = wholeLayout([-400, -400, 1600, 1600]);
  const items = [{ mural: muralAlong([100, 200, 400, 260]), texture: solid, footprint: null }], eye = pointRig({ x: 250, y: 0, z: 260, floor: 0, radius: 800 });
  const reds = supersample => paintMask(layout, eye, items, { maxSteps: 8, eye: true, supersample }).filter((_, i) => i % 4 === 0);
  const one = reds(false), four = reds(true), greys = pixels => pixels.filter(value => value > 20 && value < 235).length;
  check("eye shadow, four samples a texel: its edges have in-between greys", greys(four) > 2 * greys(one) + 50, `one ${greys(one)} four ${greys(four)}`);
  const flat = value => value < 5 || value > 250, inside = [...one.keys()].filter(i => flat(one[i]) && flat(four[i])), same = inside.filter(i => Math.abs(one[i] - four[i]) < 3);
  check("eye shadow, four samples a texel: the inside unchanged", same.length / inside.length > 0.995 && four.filter(value => value < 5).length > 1000, `${same.length}/${inside.length}`);
}

function checkPointEye() {
  const rail = blurredTexture(stencil(8, 64, (x, y) => y >= 37 && y <= 39));
  const overRail = paintOne(wholeLayout([0, 0, 500, 6000], 10), farPoint(250, 40, 60), { mural: muralAlong([0, 200, 500, 200]), texture: rail }, { eye: true });
  const [far, close] = [overRail(250, 5000), overRail(250, 300)];
  check("the eye is a point: a rail at its height hides the far floor and none near the wall", far < 30 && close > 225, `${far} ${close}`);
  const pickets = blurredTexture(stencil(64, 8, x => x % 2 === 0));
  const pastFence = paintOne(wholeLayout([0, 200, 640, 600]), farPoint(325, -200, 60), { mural: muralAlong([0, 200, 640, 200]), texture: pickets }, { eye: true });
  const [picket, gap] = [pastFence(325, 204), pastFence(335, 204)];
  check("the eye is a point: a fence's stripes stay crisp, hidden behind a picket and seen behind a gap", picket < 30 && gap > 225, `${picket} ${gap}`);
}

const LAYOUT = wholeLayout([0, 0, 600, 600]), EYE = pointRig({ x: 250, y: 40, z: 60, floor: 0, radius: 2000 });

/** The eye's pass over a wall at y 200 with one picture all over it. */
function eyePass(rgba, look, options) {
  const { look: read, ...mural } = muralAlong([100, 200, 400, 200], look), { fog = {}, ...pass } = options;
  const at = paintOne(LAYOUT, EYE, { mural: { ...mural, look: { ...read, ...fog } }, texture: bufferTexture(pictureOf(8, 8, () => rgba)) }, { eye: true, ...pass });
  return (x, y) => RGB.map(c => at(x, y, c) / 255);
}

function checkPane() {
  const rgba = [200, 60, 30, 153], flags = { alphaGamma: 0.5, tint: "#e0ffff" }, look = lookFrom(flags);
  const { d } = alphaGrade(0.6, look), want = texelTransmission(gradeTexel(rgba.map(value => value / 255), look), look);
  check("the eye's pass: Gamma 0.5 takes alpha 0.6 to a density of 0.36", Math.abs(d - 0.36) < 0.005, d.toFixed(3));
  const at = eyePass(rgba, flags, {}), got = at(250, 300), beside = [at(250, 100), at(590, 230)];
  check("the eye's pass: the pane's colour × (1 − density), as the CPU's", near(got, want, 0.03), `${got} vs ${want}`);
  check("the eye's pass: 1 where nothing's in the way", beside.flat().every(value => value > 250 / 255), beside);
}

function checkBase() {
  const flags = { baseColor: "#30a0ff", baseTransparency: 0.55, sightDensity: 1.2, sightTint: 0.6 }, cpu = texelModel([0, 0, 0, 0], lookFrom(flags));
  const behindWall = options => eyePass([0, 0, 0, 0], flags, options)(250, 300);
  const seen = behindWall({}), paint = behindWall({ paint: true }).map(value => 1 - value);
  check("the eye's pass: a clear picture over a base, as the CPU's", near(seen, cpu.over, 0.02), `${seen} vs ${cpu.over}`);
  check("the paint pass: a clear picture shows its base, as the CPU's", near(paint, cpu.paint, 0.02), `${paint} vs ${cpu.paint}`);
  const hidden = behindWall({ fog: { fogFrost: 1, fogThr: 0.3 } }), shown = behindWall({ fog: { fogFrost: 1, fogThr: 0.9 } });
  check("the fog's pass: Frost on a dense enough base is solid", near(hidden, [0, 0, 0], 0.02) && near(shown, cpu.over, 0.02), `${hidden} and ${shown}`);
}

export function checkEye() {
  checkPaintPass();
  checkSupersampling();
  checkPointEye();
  checkPane();
  checkBase();
}
