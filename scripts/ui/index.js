import { MODULE_ID } from "../core/ids.js";
import { kit } from "./panel.js";
import { installStyles } from "./styles.js";

export { offerWallWindow, wallSection } from "./wall-section/index.js";

/** What every window of the module shares, and its page in Game Settings. */
export const windows = {
  id: "windows",
  init: installStyles,
  hooks: {
    renderSettingsConfig: (app, element) => kit.settings.compact(element, { module: MODULE_ID })
  }
};
