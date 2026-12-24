import { LOOK_FLAGS, LOOK_VERSION, PATTERN_FLAGS, readFlag, WALL_FLAGS } from "../../core/flag-schema.js";
import { rippleUnsized } from "../../core/look/look.js";
import { oldRippleSize } from "../../core/look/motion.js";
import { patternOf } from "../../core/pattern.js";
import { gridDistance } from "../../host/canvas.js";
import { muralField, savedMotion, savedMural } from "../../host/flags.js";
import { isDoor } from "../../murals/doors/pieces.js";
import { wallOnCard } from "../card/wall.js";
import { kit } from "../panel.js";
import { preview } from "../preview-window/index.js";
import { alphaRows, colourRows, imageRow, motionRows, muralRows, placementRows, slider, tickRow, unitsHtml } from "../rows.js";
import { text } from "../text.js";

/** Without a saved choice, a mural is on when it has an image or a pattern. */
const isOn = saved => readFlag(WALL_FLAGS.enabled, saved.enabled) ?? (!!patternOf(saved) || !!saved.image?.trim());

/** An older mural's Height from image box shows as Fit "height". */
function fitOf(saved) {
  const fit = readFlag(LOOK_FLAGS.fit, saved.fit);
  return fit === "stretch" && readFlag(WALL_FLAGS.heightFromImage, saved.heightFromImage) ? "height" : fit;
}

/** An older Ripple has no size: its waves were a third of the wall's height. The window shows that size and saves it. */
function rippleSizeOf(saved, doc) {
  if (!rippleUnsized(saved)) return saved.rippleSize;
  return Math.round(oldRippleSize(wallOnCard(doc, saved).height / gridDistance()) * 100) / 100;
}

const shownValues = (saved, doc) => ({
  ...saved,
  source: patternOf(saved) ? "pattern" : "image", fit: fitOf(saved), rippleSize: rippleSizeOf(saved, doc),
  sight: saved.sight ?? "image", patternGapY: saved.patternGapY ?? saved.patternGap
});

const choice = (flags, key) => ({ key, options: flags[key].options, default: flags[key].default });

function patternFields() {
  const unit = unitsHtml(), of = (key, more) => ({ key, default: PATTERN_FLAGS[key].default, ...more });
  return [
    choice(PATTERN_FLAGS, "pattern"),
    of("patternSize", { min: 0.05, max: 10, step: 0.05, unit }),
    of("patternGap", { min: 0, max: 10, step: 0.01, unit, mid: 1 }),
    of("patternGapY", { min: 0, max: 10, step: 0.01, unit, mid: 1 }),
    of("patternRandom", { min: 0, max: 1, step: 0.01 }),
    of("patternSeed", { min: 1, max: 100, step: 1 })
  ];
}

const imageRows = (values, onDoor) =>
  muralRows(values, [{ key: "source", options: WALL_FLAGS.source.options }], "image") + imageRow(values, onDoor) + muralRows(values, patternFields(), "image");

const wallRows = values => [
  muralRows(values, [slider(WALL_FLAGS, "thickness", 0.1, { mid: WALL_FLAGS.thickness.mid, unit: unitsHtml() })], "wall"),
  tickRow(values, "face"),
  muralRows(values, [
    choice(WALL_FLAGS, "sight"),
    slider(LOOK_FLAGS, "sightDensity", 0.05), slider(LOOK_FLAGS, "sightTint", 0.05), slider(LOOK_FLAGS, "frost", 0.05)
  ], "wall")
].join("");

const hidden = (key, value) => `<input type="hidden" name="${muralField(key)}" value="${value}">`;

/** The hidden heightFromImage clears an older mural's box, whose choice Fit now holds. */
export function sectionHtml(doc) {
  const saved = savedMural(doc) ?? {}, values = shownValues(saved, doc), onDoor = isDoor(doc);
  const group = (key, title, rows, options) => kit.ui.sub(key, text(title), rows, options);
  return `
    ${kit.ui.legend(text("Legend"), { toggle: { name: muralField("enabled"), checked: isOn(saved), hint: text("EnabledHint") } })}
    <p class="pwm-note pwm-status" hidden></p>
    ${hidden("blend", LOOK_VERSION)}${hidden("heightFromImage", false)}
    ${group("pwm:image", "ImageLegend", imageRows(values, onDoor), { hint: text("ImageSectionHint") })}
    ${group("pwm:wall", "WallLegend", wallRows(values), { hint: text("WallSectionHint") })}
    ${group("pwm:colour", "ColourLegend", colourRows(values), { hint: text("ColourSectionHint") })}
    ${group("pwm:alpha", "AlphaLegend", alphaRows(values), { hint: text("AlphaSectionHint") })}
    ${group("pwm:placement", "PlacementLegend", preview.cardHtml({ side: placementRows(values, onDoor), sideGrid: true }), { grid: false })}
    ${group("pwm:motion", "MotionLegend", motionRows(values, savedMotion(doc)?.sway))}`;
}
