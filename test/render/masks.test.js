// Masks that MuralPainter draws in headless Chromium, on the PIXI that Foundry uses, against the CPU's transmissionAt.
import { reportChecks, runPage } from "./browser.js";

reportChecks(await runPage("masks/index.js"));
