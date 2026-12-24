// A file of its own: the sheet and the preview import each other, and both use the kit as they load.
import { createKit } from "../kit/kit.js";
import { MODULE_ID } from "./mural-geometry.js";

export const kit = createKit({ prefix: "pwm", storeKey: `${MODULE_ID}.panel.collapsed` });
