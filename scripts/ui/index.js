import { MODULE_ID } from "../core/ids.js";
import { kit } from "./panel.js";
import { installStyles } from "./styles.js";
import { installWallSection } from "./wall-section/index.js";

export function installUi() {
  installStyles();
  installWallSection();
  Hooks.on("renderSettingsConfig", (app, element) => kit.settings.compact(element, { module: MODULE_ID }));
}
