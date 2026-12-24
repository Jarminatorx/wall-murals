import { reportChecks, runPage } from "./browser.js";

reportChecks(await runPage("glass-view.js"));
