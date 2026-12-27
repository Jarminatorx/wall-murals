import { LOOK_FLAGS, PATTERN_FLAGS, WALL_FLAGS } from "../../core/flag-schema.js";
import { muralField } from "../../host/flags.js";
import { kit } from "../panel.js";
import { preview } from "../preview-window/index.js";
import { alphaRows, colourRows, imageRow, motionRows, muralRows, placementRows, slider, tickRow, units } from "../rows.js";
import { text } from "../text.js";
import { heldMural, heldSway, isOn, onDoor } from "./values.js";

/** A blank gap up the wall takes the gap along it. */
export const gapUpDefault = ({ patternGap }) => patternGap ?? PATTERN_FLAGS.patternGap.default;

const choice = (flags, key) => ({ key, options: flags[key].options, default: flags[key].default });

function patternFields(values) {
  const unit = units(), of = (key, more) => ({ key, default: PATTERN_FLAGS[key].default, ...more });
  return [
    choice(PATTERN_FLAGS, "pattern"),
    of("patternSize", { min: 0.05, max: 10, step: 0.05, unit }),
    of("patternGap", { min: 0, max: 10, step: 0.01, unit, mid: 1 }),
    of("patternGapY", { min: 0, max: 10, step: 0.01, unit, mid: 1, default: gapUpDefault(values) }),
    of("patternRandom", { min: 0, max: 1, step: 0.01 }),
    of("patternSeed", { min: 1, max: 100, step: 1 })
  ];
}

const imageRows = (values, door) =>
  muralRows(values, [choice(WALL_FLAGS, "source")], "image") + imageRow(values, door) + muralRows(values, patternFields(values), "image");

const wallRows = values => [
  muralRows(values, [slider(WALL_FLAGS, "thickness", 0.1, { mid: WALL_FLAGS.thickness.mid, unit: units() })], "wall"),
  tickRow(values, "face"),
  muralRows(values, [
    choice(WALL_FLAGS, "sight"),
    slider(LOOK_FLAGS, "sightDensity", 0.05), slider(LOOK_FLAGS, "sightTint", 0.05), slider(LOOK_FLAGS, "frost", 0.05)
  ], "wall")
].join("");

export function buildSection(session) {
  const values = heldMural(session), door = onDoor(session);
  const group = (key, title, rows, options) => kit.ui.sub(key, text(title), rows, options);
  const body = `${kit.ui.note("", { cls: "wm-status", hidden: true })}
    ${group("wm:image", "ImageLegend", imageRows(values, door), { hint: text("ImageSectionHint") })}
    ${group("wm:wall", "WallLegend", wallRows(values), { hint: text("WallSectionHint") })}
    ${group("wm:colour", "ColourLegend", colourRows(values), { hint: text("ColourSectionHint") })}
    ${group("wm:alpha", "AlphaLegend", alphaRows(values), { hint: text("AlphaSectionHint") })}
    ${group("wm:placement", "PlacementLegend", preview.cardHtml({ side: placementRows(values, door), sideGrid: true }), { grid: false })}
    ${group("wm:motion", "MotionLegend", motionRows(values, heldSway(session)))}`;
  return kit.ui.section("wm:main", text("Legend"), body, { cls: "wm-mural", toggle: { name: muralField("enabled"), checked: isOn(values), hint: text("EnabledHint") } });
}
