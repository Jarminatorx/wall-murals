// The GPU side in headless Chromium against real PIXI 7.4 (Foundry's renderer):
// - masks drawn by MuralPainter match core/shadow/ray.js's transmissionAt texel
//   for texel (point and directional lights, thin and thick, glass, two murals
//   multiplying, images premultiplied or not).
import { reportChecks, runPage } from "./browser.js";

const { checks, firstBad } = await runPage("masks.js");
if (checks.some(c => !c.ok) && firstBad) console.log(JSON.stringify(firstBad));
reportChecks(checks);
