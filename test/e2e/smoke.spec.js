import { test, expect } from "foundry-test";
import { openScene, deleteScenes } from "../support/scene.js";

const IMAGE = "modules/wall-murals/assets/stained-glass.webp";

test.afterEach(({ gmPage }) => deleteScenes(gmPage));

test("a mural casts for a lamp and its section opens in the wall window", async ({ gmPage, moduleId }) => {
  await openScene(gmPage);

  const { sheetId, lightId } = await gmPage.evaluate(async ({ id, image }) => {
    const [wall] = await canvas.scene.createEmbeddedDocuments("Wall", [{ c: [500, 500, 900, 500], light: 0, flags: { [id]: { mural: { image } } } }]);
    const [light] = await canvas.scene.createEmbeddedDocuments("AmbientLight", [{ x: 700, y: 300, elevation: 15, config: { dim: 40, bright: 20 } }]);
    await wall.sheet.render({ force: true });
    return { sheetId: wall.sheet.id, lightId: light.id };
  }, { id: moduleId, image: IMAGE });

  await gmPage.waitForFunction(({ id, lightId }) => {
    const source = canvas.lighting.get(lightId)?.lightSource;
    return !!source && !!game.modules.get(id).api.shadowMaskFor(source);
  }, { id: moduleId, lightId });
  await expect(gmPage.locator(`[id="${sheetId}"] fieldset.wm-mural`)).toBeVisible();
  expect(await gmPage.evaluate(id => game.modules.get(id).api.debug.diagnose().failures, moduleId)).toEqual([]);
});

test("the API holds what other modules and macros ask for, and the debug tools stand apart", async ({ gmPage, moduleId }) => {
  const { names, debug } = await gmPage.evaluate(id => {
    const { api } = game.modules.get(id);
    return { names: Object.keys(api).sort(), debug: Object.keys(api.debug).sort() };
  }, moduleId);
  expect(names).toEqual(["castsEyeShadow", "coversDoorSight", "debug", "drawsDoorSight", "eyeLevel", "motion", "quality", "refresh", "shadowMaskFor", "sightOf", "tintsLight"]);
  expect(debug).toEqual(["diagnose", "eyeDebug", "probeDoor", "saveEyeMask", "timeEyeShadow"]);
});

test("Game Settings shows the module's settings in short rows", async ({ gmPage, moduleId }) => {
  const app = await gmPage.evaluate(async () => { const app = game.settings.sheet; await app.render({ force: true }); return app.id; });
  try {
    const row = gmPage.locator(`[id="${app}"] .form-group:has([name="${moduleId}.eyeShadow"])`);
    await expect(row).toHaveClass(/wm-setting/);
    await expect(row.locator(".wm-setting-short")).toHaveText("What murals hide, in 3D");
  } finally {
    await gmPage.evaluate(() => game.settings.sheet.close());
  }
});

test("the timing tool reports its four phases and leaves the eye shadow as it was", async ({ gmPage, moduleId }) => {
  await openScene(gmPage, {
    tokenVision: true, environment: { globalLight: { enabled: true } },
    walls: [{ c: [400, 500, 1000, 500], light: 0, flags: { [moduleId]: { mural: { image: IMAGE, sight: "image" } } } }],
    tokens: [{ name: "viewer", x: 650, y: 750, sight: { enabled: true, range: 1000 } }]
  });
  const report = () => gmPage.evaluate(async id => {
    canvas.tokens.placeables[0].control();
    const { active, mask, phases, bench } = await game.modules.get(id).api.debug.timeEyeShadow({ seconds: 0.25, bench: 3 });
    return { active, murals: mask?.murals, phases: phases.map(({ name }) => name), forced: phases[1].redraws > phases[0].redraws, tokens: bench.tokens };
  }, moduleId);
  await expect.poll(report).toEqual({ active: true, murals: 1, phases: ["asNow", "everyFrame", "paced", "gpu"], forced: true, tokens: 1 });
});
