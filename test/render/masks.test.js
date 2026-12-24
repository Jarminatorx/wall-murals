// The GPU side in headless Chromium against real PIXI 7.4 (Foundry's renderer):
// - masks drawn by MuralPainter match mural-geometry.js's transmissionAt texel
//   for texel (point and directional lights, thin and thick, glass, two murals
//   multiplying, images premultiplied or not);
// - a light shader patched by injectMural multiplies its output by the mask at
//   the right place and the right way up;
// - with Penumbra's own patches (soft shadows' mask, the animation projection,
//   gobos), in either order: compiles, and the mural stays on the light's real
//   position when an animation is projected.
import fs from "node:fs";
import path from "node:path";
import { test } from "vitest";
import { reportChecks, root, runPage } from "./browser.js";

const penumbra = process.env.PENUMBRA_PATH ?? path.resolve(root, "../penumbra");
const havePenumbra = fs.existsSync(path.join(penumbra, "scripts/soft-geometry.js"));
const penumbraFile = name => ({ [`/penumbra/scripts/${name}`]: route => route.fulfill({ path: path.join(penumbra, "scripts", name), contentType: "text/javascript" }) });

const { checks, firstBad } = await runPage("masks.js", { arg: havePenumbra, routes: { ...penumbraFile("soft-geometry.js"), ...penumbraFile("projection.js") } });
if (checks.some(c => !c.ok) && firstBad) console.log(JSON.stringify(firstBad));
reportChecks(checks);
if (!havePenumbra) test.skip("with Penumbra's own shader patches (scripts/soft-geometry.js not found)", () => {});
