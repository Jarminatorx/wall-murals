import { isBlank } from "../../core/flag-schema.js";
import { DOOR_IMAGE, MODULE_ID } from "../../core/ids.js";
import { isBaseAlone } from "../../core/picture.js";
import { EYE_IMAGE } from "../../features/eye-shadow/index.js";
import { imageFor } from "../../murals/images/copies.js";
import { quality } from "../../murals/quality.js";
import { field, heldMural, isOn, LIGHT } from "./values.js";

export const DEFAULT_IMAGE = `modules/${MODULE_ID}/assets/stained-glass.webp`;

/**
 * The first image takes about a second to prepare, so a window opened on a wall with no mural starts the default one, at
 * the light's size and at sight's.
 */
export function readyDefaultImage() {
  requestIdleCallback(() => {
    imageFor(DEFAULT_IMAGE, quality().image);
    imageFor(DEFAULT_IMAGE, EYE_IMAGE);
  }, { timeout: 1500 });
}

/** The mural casts the shadow itself, so turning it on lets light through the wall, and turning it off puts Light back. */
function lightFollower(session) {
  const { NONE, NORMAL } = CONST.EDGE_SENSE_TYPES;
  let before = null;
  return on => {
    const light = Number(session.get(LIGHT));
    if (on === (light === NONE)) return {};
    if (on) before = light;
    return { [LIGHT]: on ? NONE : before ?? NORMAL };
  };
}

const isUsers = ({ origin }) => origin === "user";
const ENABLED = field("enabled"), IMAGE = field("image");
const isFirstImage = ({ name, value, previous }) => name === IMAGE && !isBlank(value) && isBlank(previous);

/**
 * Turning a mural on fills in a picture where it has none, and the first image picked for a wall turns its mural on.
 * A wall whose mural says nothing of `enabled` is on once it has something to draw: the tick shows that, and any other edit
 * under a clear tick keeps the mural off.
 */
export function followTurnOn({ session }, tick) {
  const light = lightFollower(session);
  let keptOff = false;
  const lacksPicture = () => {
    const held = heldMural(session);
    return !held.image?.trim() && !isBaseAlone(held);
  };
  const turn = on => session.setMany({ ...(on && lacksPicture() && { [IMAGE]: DEFAULT_IMAGE }), ...light(on) });
  const followContent = edit => {
    if (edit && !tick.checked) {
      keptOff = true;
      session.set(ENABLED, false, edit.phase);
    } else tick.checked = tick.defaultChecked = isOn(heldMural(session));
  };
  return session.subscribe(changes => {
    const edits = changes.filter(isUsers), settled = edits.filter(({ phase }) => phase === "change"), turned = settled.findLast(({ name }) => name === ENABLED);
    if (turned) {
      if (!(keptOff && turned.value === false)) turn(!!turned.value);
      keptOff = false;
    } else if (settled.some(isFirstImage) && session.get(ENABLED) !== true) session.set(ENABLED, true);
    else if (isBlank(session.get(ENABLED))) followContent(edits.findLast(({ name }) => name !== IMAGE));
  }, [field()]);
}

export function wireDoorImage({ session }, section) {
  section.querySelector(".wm-door-image")?.addEventListener("click", () => session.set(IMAGE, DOOR_IMAGE));
}
