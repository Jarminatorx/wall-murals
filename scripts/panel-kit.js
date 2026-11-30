/**
 * Penumbra – Wall Murals: the module's one panel kit (prefix pwm), in a module of its own (0.22.0) so the sheet and
 * the preview, which import each other, can both make things from it as they load.
 */
import { createKit } from "../kit/kit.js";
import { MODULE_ID } from "./mural-geometry.js";

export const kit = createKit({ prefix: "pwm", storeKey: `${MODULE_ID}.panel.collapsed` });
