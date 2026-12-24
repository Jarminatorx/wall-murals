// A file of its own: the sheet and the preview import each other, and both use the kit as they load.
import { createKit } from "../node_modules/panel-kit/kit.js";
import { MODULE_ID } from "./core/ids.js";

export const kit = createKit({ prefix: "pwm", storeKey: `${MODULE_ID}.panel.collapsed` });
