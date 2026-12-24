import { isBlank } from "../core/flag-schema.js";
import { lookFrom } from "../core/look/look.js";
import { placeLook } from "../core/look/placement.js";
import { isDoor } from "./doors/pieces.js";

/** Fill on a door defaults to solid, so the wall round the doorway stops light. */
export const wallLook = (doc, f) => lookFrom(isDoor(doc) && isBlank(f.fillTransparency) ? { ...f, fillTransparency: 0 } : f);

/** wallLook with Fit worked out for a surface of `size`, { w, h } in scene units, and a picture of { w, h } in px. */
export const placedLook = (doc, f, size, picture) => placeLook(wallLook(doc, f), size.w / Math.max(1e-6, size.h), picture.w / picture.h, size);
