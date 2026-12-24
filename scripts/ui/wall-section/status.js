import { DOOR_IMAGE } from "../../core/ids.js";
import { patternOf } from "../../core/pattern.js";
import { castersOf } from "../../features/light-masks/index.js";
import { doorMoving, doorOpenClear } from "../../murals/doors/pieces.js";
import { imageState } from "../../murals/images/copies.js";
import { imageSrc } from "../../murals/list.js";
import { kit } from "../panel.js";
import { format, text } from "../text.js";
import { lightField } from "./form.js";

const ICONS = { warning: "fa-triangle-exclamation", note: "fa-circle-info", good: "fa-circle-check" };
/** Lights update a frame or two after an edit (ms). */
const SETTLE = 300;
const MOVING_AGAIN = 500;

const warning = key => ({ tone: "warning", words: text(key) });
const note = key => ({ tone: "note", words: text(key) });

function imageProblem(doc, values) {
  const image = values.image.trim(), src = imageSrc(doc, values);
  if (!image && !patternOf(values)) return warning("StatusNoImage");
  if (src) return imageState(src) === "error" ? warning("StatusImageError") : null;
  return warning(image === DOOR_IMAGE ? "StatusNoDoorImage" : "StatusNoBarsImage");
}

/** Zero Gain and Lift clear the whole picture, which may be deliberate: a note is enough. */
function isClear({ alphaGain, alphaLift, baseTransparency, fillTransparency, door, source, tile }) {
  const fills = source !== "pattern" && tile === "off" && (fillTransparency ?? (door ? 0 : 1)) < 1;
  return (alphaGain ?? 1) <= 0 && (alphaLift ?? 0) <= 0 && (baseTransparency ?? 1) >= 1 && !fills;
}

function lightStatus(doc) {
  const lights = castersOf(doc.id);
  if (lights > 0) return { tone: "good", words: format("StatusCasting", { n: lights }) };
  if (doorOpenClear(doc)) return note("StatusDoorOpen");
  return doorMoving(doc) ? { ...note("StatusDoorMoving"), again: MOVING_AGAIN } : warning("StatusNoLight");
}

/** The first thing that stops the shadow, or how many lights cast it. */
function statusOf(doc, form, values) {
  if (!values.enabled) return note("StatusOff");
  const problem = imageProblem(doc, values);
  if (problem) return problem;
  if (Number(lightField(form)?.value ?? doc.light) !== CONST.EDGE_SENSE_TYPES.NONE) return warning("LightNote");
  return isClear(values) ? note("StatusClear") : lightStatus(doc);
}

/** The line under the section's title. `show` updates it now, `showSoon` once the lights have settled. */
export function statusLine({ app, doc, form, section, read, signal }) {
  const line = section.querySelector(".wm-status");
  let timer = 0;
  const showIn = ms => {
    clearTimeout(timer);
    timer = setTimeout(show, ms);
  };
  function show() {
    const { tone, words, again } = statusOf(doc, form, read()), opens = line.hidden;
    line.hidden = false;
    line.innerHTML = `<i class="fa-solid ${ICONS[tone]}"></i>${kit.escapeHtml(words)}`;
    line.classList.toggle("wm-warn", tone === "warning");
    if (opens) kit.refit(app);
    if (again) showIn(again);
  }
  signal.addEventListener("abort", () => clearTimeout(timer));
  return { show, showSoon: () => showIn(SETTLE) };
}
