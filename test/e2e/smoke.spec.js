import { test, expect } from "foundry-test";

const SCENE = "__e2e_wall_murals_smoke";
const IMAGE = "modules/penumbra-wall-murals/assets/stained-glass.webp";

test.afterEach(async ({ gmPage }) => {
  await gmPage.evaluate(async name => {
    await Scene.deleteDocuments(game.scenes.filter(s => s.name === name).map(s => s.id));
  }, SCENE);
});

test("a mural casts for a lamp and its section opens in the wall window", async ({ gmPage, moduleId }) => {
  // Foundry refuses a scene switch while the first canvas loads, and that load may not have begun yet.
  await gmPage.waitForFunction(() => !canvas.loading && (canvas.ready || !game.scenes.viewed));
  await gmPage.evaluate(async name => { await (await Scene.create({ name, width: 1400, height: 1000, padding: 0 })).view(); }, SCENE);
  await gmPage.waitForFunction(name => canvas.ready && canvas.scene?.name === name, SCENE);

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
});
