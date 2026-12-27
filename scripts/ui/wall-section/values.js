import { isBlank, MURAL_FLAGS, readFlag, SWAY_FLAGS, WALL_FLAGS } from "../../core/flag-schema.js";
import { hasContent } from "../../core/picture.js";
import { muralField, swayField } from "../../host/flags.js";

export const DOOR = "door";
export const LIGHT = "light";
export const field = muralField;

const pick = (session, flags, nameOf) => Object.fromEntries(Object.keys(flags).map(key => [key, session.get(nameOf(key))]));

/** The mural's settings and its sway, as the wall holds them. */
export const heldMural = session => pick(session, MURAL_FLAGS, muralField);
export const heldSway = session => pick(session, SWAY_FLAGS, swayField);

export const onDoor = session => Number(session.get(DOOR)) > 0;

/** A macro may leave out `enabled`: the mural is then on when it has an image, a pattern or a base. */
export const isOn = mural => readFlag(WALL_FLAGS.enabled, mural.enabled) ?? hasContent(mural);

// A blank choice is its default.
const READERS = {
  bool: (flag, value) => readFlag(flag, value),
  choice: (flag, value) => (isBlank(value) ? flag.default : value),
  number: (flag, value) => (isBlank(value) ? null : Number(value))
};
const read = (flags, held) => Object.fromEntries(Object.entries(flags).map(([key, flag]) => [key, (READERS[flag.kind] ?? ((_, value) => String(value ?? "")))(flag, held[key])]));

/** The settings as the window shows them, with `door` and `motion`. A door keeps its own height. */
export function readValues(session) {
  const held = heldMural(session), door = onDoor(session), values = read(MURAL_FLAGS, held);
  return {
    ...values, enabled: isOn(held), fit: door && values.fit === "height" ? MURAL_FLAGS.fit.default : values.fit,
    motion: { sway: read(SWAY_FLAGS, heldSway(session)) }, door
  };
}
