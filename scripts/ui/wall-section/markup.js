import { LOOK_FLAGS, PATTERN_FLAGS, readFlag, WALL_FLAGS } from "../../core/flag-schema.js";
import { hasContent } from "../../core/picture.js";
import { muralField, savedMotion, savedMural } from "../../host/flags.js";
import { isDoor } from "../../murals/doors/pieces.js";
import { kit } from "../panel.js";
import { preview } from "../preview-window/index.js";
import { alphaRows, colourRows, imageRow, motionRows, muralRows, placementRows, slider, tickRow, units } from "../rows.js";
import { text } from "../text.js";

/** A macro may leave out `enabled`: the mural is then on when it has an image, a pattern or a base. */
const isOn = saved => readFlag(WALL_FLAGS.enabled, saved.enabled) ?? hasContent(saved);

const shownValues = saved => ({ ...saved, patternGapY: saved.patternGapY ?? saved.patternGap });

const choice = (flags, key) => ({ key, options: flags[key].options, default: flags[key].default });

function patternFields() {
  const unit = units(), of = (key, more) => ({ key, default: PATTERN_FLAGS[key].default, ...more });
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
  muralRows(values, [choice(WALL_FLAGS, "source")], "image") + imageRow(values, onDoor) + muralRows(values, patternFields(), "image");

const wallRows = values => [
  muralRows(values, [slider(WALL_FLAGS, "thickness", 0.1, { mid: WALL_FLAGS.thickness.mid, unit: units() })], "wall"),
  tickRow(values, "face"),
  muralRows(values, [
    choice(WALL_FLAGS, "sight"),
    slider(LOOK_FLAGS, "sightDensity", 0.05), slider(LOOK_FLAGS, "sightTint", 0.05), slider(LOOK_FLAGS, "frost", 0.05)
  ], "wall")
].join("");

export function buildSection(doc) {
  const saved = savedMural(doc) ?? {}, values = shownValues(saved), onDoor = isDoor(doc);
  const group = (key, title, rows, options) => kit.ui.sub(key, text(title), rows, options);
  const body = `${kit.ui.note("", { cls: "wm-status", hidden: true })}
    ${group("wm:image", "ImageLegend", imageRows(values, onDoor), { hint: text("ImageSectionHint") })}
    ${group("wm:wall", "WallLegend", wallRows(values), { hint: text("WallSectionHint") })}
    ${group("wm:colour", "ColourLegend", colourRows(values), { hint: text("ColourSectionHint") })}
    ${group("wm:alpha", "AlphaLegend", alphaRows(values), { hint: text("AlphaSectionHint") })}
    ${group("wm:placement", "PlacementLegend", preview.cardHtml({ side: placementRows(values, onDoor), sideGrid: true }), { grid: false })}
    ${group("wm:motion", "MotionLegend", motionRows(values, savedMotion(doc)?.sway))}`;
  return kit.ui.section("wm:main", text("Legend"), body, { cls: "wm-mural", toggle: { name: muralField("enabled"), checked: isOn(saved), hint: text("EnabledHint") } });
}
