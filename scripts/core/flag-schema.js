import { FX_DEFAULTS, FX_RANGES } from "../../node_modules/panel-kit/fx.js";

const bool = () => ({ kind: "bool", default: false });
const text = () => ({ kind: "text", default: "" });
const colour = value => ({ kind: "colour", default: value });
const choice = (options, value) => ({ kind: "choice", options, default: value });
const number = (value, min = -Infinity, max = Infinity, more = {}) => ({ kind: "number", default: value, min, max, ...more });

function deepFreeze(value) {
  if (value && typeof value === "object") Object.values(value).forEach(deepFreeze);
  return Object.freeze(value);
}

/** Saved with each mural as `blend`. An older look with a blank Ripple size has waves sized by the wall's height. */
export const LOOK_VERSION = 5;

// Limits are what a reader holds a value to. A slider may offer less.
// `mid` is the value at the middle of a curved slider.
export const WALL_FLAGS = deepFreeze({
  // Without a value, a mural is on when it has a picture or a pattern.
  enabled: { kind: "bool", default: null },
  source: { kind: "choice", options: ["image", "pattern"], default: null },
  image: text(),
  // A mural saved without a value has Sight as the wall.
  sight: choice(["wall", "image"], "wall"),
  blend: number(0),
  // Scene units.
  thickness: number(0, 0, 100, { mid: 5 }),
  heightFromImage: bool(),
  face: bool()
});

const IMAGE_FLAGS = deepFreeze({
  colourGain: number(1, 0, 10),
  colourGamma: number(1, 0.1, 5),
  colourLift: number(0, -1, 1),
  colourInvert: bool(),
  saturation: number(1, 0, 4),
  tint: colour("#ffffff"),
  glow: number(1, 0, 2),
  alphaLift: number(0, 0, 1),
  alphaGain: number(1, 0, 1),
  alphaGamma: number(1, 0.1, 3),
  alphaInvert: bool(),
  sightDensity: number(1, 0, 2),
  sightTint: number(1, 0, 1),
  // "height" sets the wall's height from the image; the others place the image on the wall as it stands.
  fit: choice(["stretch", "fit", "cover", "height"], "stretch"),
  scaleX: number(1, -100, 100),
  scaleY: number(1, -100, 100),
  offsetX: number(0, -100, 100),
  offsetY: number(0, -100, 100),
  rotation: number(0, -360, 360),
  fillColor: colour("#000000"),
  // A door's Fill defaults to 1.
  fillOpacity: number(0, 0, 1),
  frost: number(0, 0, 1)
});

/** The motions and Tile, which the panel kit's fxLook reads. */
const FX_FLAGS = deepFreeze(Object.fromEntries(Object.entries(FX_DEFAULTS).map(([key, value]) => {
  const { options, min, max } = FX_RANGES[key];
  return [key, options ? choice([...options], value) : number(value, min, max)];
})));

export const LOOK_FLAGS = Object.freeze({ ...IMAGE_FLAGS, ...FX_FLAGS });

/** Sizes and gaps are in scene units. A blank patternGapY takes patternGap. */
export const PATTERN_FLAGS = deepFreeze({
  pattern: choice(["bars", "grid", "dots", "splatter"], "bars"),
  patternSize: number(1, 0.01),
  patternGap: number(1, 0),
  patternGapY: number(1, 0),
  patternRandom: number(0, 0, 1),
  patternSeed: number(1, -Infinity, Infinity, { round: true })
});

/** Every key under flags[module].mural. */
export const MURAL_FLAGS = Object.freeze({ ...WALL_FLAGS, ...LOOK_FLAGS, ...PATTERN_FLAGS });

/** Every key under flags[module].motion.sway: scene units the top leans, swings a second, and 0 steady to 1 gusty. */
export const SWAY_FLAGS = deepFreeze({
  amount: number(1),
  speed: number(0.25, 0, 5),
  gust: number(0.5, 0, 1)
});

export const defaultsOf = flags => Object.freeze(Object.fromEntries(Object.entries(flags).map(([key, flag]) => [key, flag.default])));

export const isBlank = value => value === null || value === undefined || value === "";

const isTrue = value => value === true || value === "true";

function readNumber({ min, max, round }, value, fallback) {
  const n = isBlank(value) ? NaN : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, round ? Math.round(n) : n));
}

const READERS = {
  bool: (flag, value, fallback) => (isBlank(value) ? fallback : isTrue(value)),
  number: readNumber,
  choice: ({ options }, value, fallback) => (options.includes(value) ? value : fallback),
  text: (flag, value, fallback) => (isBlank(value) ? fallback : String(value)),
  colour: (flag, value, fallback) => value || fallback
};

/** A stored value as the module uses it: within the flag's limits, or `fallback` where it is blank or unusable. */
export const readFlag = (flag, value, fallback = flag.default) => READERS[flag.kind](flag, value, fallback);
