import { CLARITY_FRAG, GAUSS_FRAG, GAUSS_TAPS, MAX_EYES, PICK_FRAG, QUAD_VERT, SOFT_FRAG, TAKE_FRAG } from "../../core/shader/eye-shadow.js";
import { clearsTo, dropTarget, sizedTarget, unitQuad } from "../../host/gpu.js";

const textures = new Map();   // name and eye → a render texture kept between draws
const quads = new Map();      // fragment shader → its quad
let polygon = null;

/** The working texture `name` of the eye in slot `eye`. */
export function pooled(name, eye, { tw, th }, options) {
  const key = `${name}${eye}`, rt = sizedTarget(textures.get(key), tw, th, options);
  textures.set(key, rt);
  return rt;
}

/** Fills `target` by one of the eye shadow's fragment shaders. Each call must give every uniform. */
export function runPass(fragment, uniforms, target, { tw, th }, renderer) {
  if (!quads.has(fragment)) {
    const quad = unitQuad(QUAD_VERT, fragment, { ...uniforms });
    quad.state.blend = false;
    quads.set(fragment, quad);
  }
  const quad = quads.get(fragment);
  Object.assign(quad.shader.uniforms, uniforms);
  quad.scale.set(tw, th);
  renderer.render(quad, { renderTexture: target, clear: true });
}

/** White where the eye's line of sight reaches; all white with no polygon. */
export function losInto(target, { token }, { rect: [x, y, w, h], tw, th }, renderer) {
  const points = token.vision?.los?.points;
  polygon ??= new PIXI.Graphics();
  polygon.clear().beginFill(0xffffff, 1);
  if (points?.length >= 6) polygon.drawPolygon(points.map((v, i) => (i % 2 ? (v - y) * th / h : (v - x) * tw / w)));
  else polygon.drawRect(0, 0, tw, th);
  polygon.endFill();
  clearsTo(target, [0, 0, 0, 1]);
  renderer.render(polygon, { renderTexture: target, clear: true });
}

const slots = (name, list) => Object.fromEntries(Array.from({ length: MAX_EYES }, (_, k) => [`${name}${k}`, list[k] ?? list[0]]));

/** The mask of the eye that sees most at each texel, from each eye's { mask, los }. takeInto then follows the same choice. */
export function pickInto(target, eyes, layout, renderer) {
  const uniforms = { uN: eyes.length, ...slots("uM", eyes.map(({ mask }) => mask)), ...slots("uL", eyes.map(({ los }) => los)) };
  runPass(PICK_FRAG, { ...uniforms, uOut: 0 }, target, layout, renderer);
  runPass(PICK_FRAG, { ...uniforms, uOut: 1 }, picked(layout), layout, renderer);
}

const picked = layout => pooled("picked", "", layout, { scaleMode: PIXI.SCALE_MODES.NEAREST });

export function takeInto(target, values, layout, renderer) {
  runPass(TAKE_FRAG, { uPick: picked(layout), ...slots("uV", values) }, target, layout, renderer);
}

export function clarityInto(target, mask, overlay, layout, renderer) {
  runPass(CLARITY_FRAG, { uM: mask, uO: overlay }, target, layout, renderer);
}

const SOLID_LOOK = { alphaLift: 1, alphaGain: 1, alphaInvert: false, alphaGamma: 1, sightDensity: 1, fillTransparency: 0 };

/** The items with every texel solid, whose mask is the murals' outline. */
export const solidItems = items => items.map(item => ({ ...item, mural: { ...item.mural, look: { ...item.mural.look, ...SOLID_LOOK } } }));

/** `shape` with the outline it has as `solid` blurred, and its holes sharp. `sigma` is in texels. */
export function softOutline(target, shape, solid, sigma, layout, renderer) {
  const across = pooled("blurAcross", "", layout), blurred = pooled("blurred", "", layout);
  // The taps reach 3 sigma: one a texel while they fit, wider apart past that, with sigma in tap units.
  const step = Math.max(1, 3 * sigma / GAUSS_TAPS), uSigma = sigma / step;
  runPass(GAUSS_FRAG, { uT: solid, uU: shape, uStep: new Float32Array([step / layout.tw, 0]), uSigma, uFirst: 1 }, across, layout, renderer);
  runPass(GAUSS_FRAG, { uT: across, uU: across, uStep: new Float32Array([0, step / layout.th]), uSigma, uFirst: 0 }, blurred, layout, renderer);
  runPass(SOFT_FRAG, { uA: shape, uS: solid, uB: blurred }, target, layout, renderer);
}

export function freePasses() {
  for (const rt of textures.values()) dropTarget(rt);
  for (const quad of quads.values()) quad.destroy();
  polygon?.destroy();
  textures.clear();
  quads.clear();
  polygon = null;
}
