// The GPU side in headless Chromium against real PIXI 7.4 (Foundry's renderer):
// - masks drawn by MuralPainter match mural-geometry.js's transmissionAt texel
//   for texel (point and directional lights, thin and thick, glass, two murals
//   multiplying, images premultiplied or not);
// - a light shader patched by injectMural multiplies its output by the mask at
//   the right place and the right way up.
import { reportChecks, runPage } from "./browser.js";

const { checks, firstBad } = await runPage("masks.js");
if (checks.some(c => !c.ok) && firstBad) console.log(JSON.stringify(firstBad));
reportChecks(checks);
