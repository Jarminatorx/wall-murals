// The view through glass (0.13.0, scripts/mural-glass-view.js) in headless Chromium against real PIXI 7.4:
// an overlay on the stage after everything copies the finished picture, and shows it again over the floor beyond a pane,
// tinted, blurred by Frost, the right way up and in the right place, panned and zoomed, to the screen or to a
// render texture; nothing outside the region changes; no viewer, no drawing.
import { reportChecks, runPage } from "./browser.js";

reportChecks(await runPage("glass-view.js"));
