import { test, expect } from "foundry-test";
import { openScene, deleteScenes } from "../support/scene.js";

const IMAGE = "modules/penumbra-wall-murals/assets/stained-glass.webp";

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
  await expect(gmPage.locator(`[id="${sheetId}"] fieldset.pwm-mural`)).toBeVisible();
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
