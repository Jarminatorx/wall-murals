import { LOOK_FLAGS, readFlag } from "./flag-schema.js";
import { patternOf } from "./pattern.js";

/** The picture of a mural that is all Base: clear all over. */
export const CLEAR_SRC = "clear:";

const hasPicture = f => !!patternOf(f) || !!f?.image?.trim();

const hasBase = f => readFlag(LOOK_FLAGS.baseTransparency, f?.baseTransparency) < 1;

/** A Base with no picture, which covers the whole wall. */
export const isBaseAlone = f => !hasPicture(f) && hasBase(f);

/** Whether the settings give a mural anything to draw. */
export const hasContent = f => hasPicture(f) || hasBase(f);
