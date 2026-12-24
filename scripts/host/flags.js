import { MODULE_ID } from "../core/ids.js";

const ROOT = `flags.${MODULE_ID}`;

// Read raw: Foundry's getFlag throws for a wall that came from outside a world with this module on.
const savedFlags = wallDoc => wallDoc?.flags?.[MODULE_ID];

export const savedMural = wallDoc => savedFlags(wallDoc)?.mural;
export const savedMotion = wallDoc => savedFlags(wallDoc)?.motion;

/** The form field and update path of a mural flag; with no key, what each of them starts with. */
export const muralField = (key = "") => `${ROOT}.mural.${key}`;
export const swayField = key => `${ROOT}.motion.sway.${key}`;
export const isMuralsField = name => name.startsWith(`${ROOT}.`);

/** Whether an update touches any of this module's flags. */
export const flagsChanged = changes => foundry.utils.hasProperty(changes, ROOT);

export const saveMotion = (wallDoc, type, values) => wallDoc.update({ [`${ROOT}.motion.${type}`]: values });

/** Every motion, with no type. */
export const clearMotion = (wallDoc, type) => wallDoc.update({ [type ? `${ROOT}.motion.${type}` : `${ROOT}.motion`]: null });
