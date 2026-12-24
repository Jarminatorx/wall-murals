// Pictures to look at, written to test/out/. The test scene also checks that every lamp casts.
import fs from "node:fs";
import path from "node:path";
import { expect, test } from "vitest";
import { root, runPage, writePicture } from "./browser.js";

test("look: tree, stained glass, fence and hedge under lamps and directional lights", async () => {
  writePicture("look", await runPage("look.js"));
});

// STEPS and THICKEN=0 draw the wall another way, beside the usual picture, to compare.
test("stone wall: a long wall under a low directional light, a lamp and a torch", async () => {
  const { STEPS, THICKEN } = process.env;
  const suffix = STEPS || THICKEN ? `-${STEPS ?? 12}${THICKEN === "0" ? "-plain" : ""}` : "";
  writePicture(`stone-wall${suffix}`, await runPage("stone-wall.js", { arg: [Number(STEPS ?? 12), THICKEN !== "0"] }));
});

// LAB_CASES (JSON) replaces the page's own cases.
test("glass lab: what a token south of the window sees", async () => {
  writePicture("glass-lab-eye", await runPage("glass-lab-eye.js", { arg: JSON.parse(process.env.LAB_CASES ?? "null") }));
});

test("test scene: every image is in the module and every lamp casts", async () => {
  const layout = JSON.parse(fs.readFileSync(path.join(root, "test/scenes/mural-test.json"), "utf8"));
  const walls = [...layout.stations.map(s => s.wall), layout.stone.wall];
  const images = walls.map(w => (w.mural.image === "@door" ? w.door.texture : w.mural.image).replace("modules/penumbra-wall-murals/", ""));
  expect(images.filter(f => !fs.existsSync(path.join(root, f)))).toEqual([]);
  const { url, report } = await runPage("mural-test.js", { arg: layout });
  writePicture("mural-test", url);
  expect(report.filter(r => !(r.murals > 0 && r.shaded > 30))).toEqual([]);
});
