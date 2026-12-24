import { test, expect } from "foundry-test";
import { openScene, deleteScenes, halfPicture, lightAt, redAt } from "../support/scene.js";

const DARK = { tokenVision: false, environment: { darknessLevel: 1 } };
const BEHIND_SOLID = { x: 600, y: 450 }, BEHIND_CLEAR = { x: 800, y: 450 }, BEHIND_WALL = { x: 700, y: 800 };

const muralWall = async (page, moduleId) => ({ c: [500, 500, 900, 500], light: 0, flags: { [moduleId]: { mural: { image: await halfPicture(page) } } } });
const readLamp = page => page.evaluate(() => game.modules.get("penumbra").api.readLight(canvas.lighting.placeables[0].lightSource));

test.afterEach(({ gmPage }) => deleteScenes(gmPage));

test("Penumbra draws a mural's shadow and a plain wall's in the same light", async ({ gmPage, moduleId }) => {
  await openScene(gmPage, {
    ...DARK,
    walls: [await muralWall(gmPage, moduleId), { c: [500, 720, 900, 720] }],
    lights: [{ x: 700, y: 600, elevation: 10, config: { dim: 40, bright: 40, luminosity: 0.5 } }]
  });
  await expect.poll(async () => (await redAt(gmPage, [BEHIND_CLEAR]))[0]).toBeGreaterThan(0.2);
  const lit = (await redAt(gmPage, [BEHIND_CLEAR]))[0];
  await expect.poll(async () => (await redAt(gmPage, [BEHIND_SOLID]))[0]).toBeLessThan(lit / 2);
  expect((await redAt(gmPage, [BEHIND_WALL]))[0]).toBeLessThan(lit / 2);
  expect(await gmPage.evaluate(() => game.modules.get("penumbra").api.status().failures)).toEqual([]);
});

test("a mural casts in parallel for a directional light", async ({ gmPage, moduleId }) => {
  await openScene(gmPage, { ...DARK, walls: [await muralWall(gmPage, moduleId)], lights: [{ x: 700, y: 900, config: { dim: 40, bright: 20 } }] });
  await gmPage.evaluate(() => game.modules.get("penumbra").api.directional.makeDirectional(canvas.scene.lights.contents[0], { altitude: 40 }));
  await expect.poll(async () => (await readLamp(gmPage))?.type).toBe("directional");
  const rig = () => gmPage.evaluate(id => game.modules.get(id).api.debug.diagnose(canvas.lighting.placeables[0].lightSource).light?.rig.kind, moduleId);
  await expect.poll(rig).toBe("directional");
  await expect.poll(async () => {
    const { toLight } = (await readLamp(gmPage)).direction, turn = toLight * Math.PI / 180;
    const behind = x => ({ x: x - 40 * Math.cos(turn), y: 500 - 40 * Math.sin(turn) });
    const shares = await lightAt(gmPage, moduleId, [behind(600), behind(800)]);
    return shares?.map(share => Math.round(share));
  }).toEqual([0, 1]);
});

test("a mural stands on the floor its spotlight shines on", async ({ gmPage, moduleId }) => {
  await openScene(gmPage, { ...DARK, walls: [await muralWall(gmPage, moduleId)], lights: [{ x: 700, y: 700, elevation: 20, config: { dim: 40, bright: 20 } }] });
  await gmPage.evaluate(() => game.modules.get("penumbra").api.spot.makeSpotlight(canvas.scene.lights.contents[0]));
  await expect.poll(async () => (await readLamp(gmPage))?.type).toBe("spot");
  const { z, floor } = await readLamp(gmPage);
  const rig = () => gmPage.evaluate(id => {
    const { z, floor } = game.modules.get(id).api.debug.diagnose(canvas.lighting.placeables[0].lightSource).light.rig;
    return [z / canvas.dimensions.distancePixels, floor / canvas.dimensions.distancePixels];
  }, moduleId);
  await expect.poll(rig).toEqual([z, floor]);
});

test.describe("Penumbra's Quality", () => {
  const setQuality = (page, level) => page.evaluate(level => game.settings.set("penumbra", "general.quality", level), level);
  let was;
  test.beforeEach(async ({ gmPage }) => { was = await gmPage.evaluate(() => game.settings.get("penumbra", "general.quality")); });
  test.afterEach(({ gmPage }) => setQuality(gmPage, was));

  test("sets how fine a mural's shadow is", async ({ gmPage, moduleId }) => {
    await openScene(gmPage, { ...DARK, walls: [await muralWall(gmPage, moduleId)], lights: [{ x: 700, y: 600, elevation: 10, config: { dim: 40, bright: 20 } }] });
    const texel = () => gmPage.evaluate(id => game.modules.get(id).api.debug.diagnose(canvas.lighting.placeables[0].lightSource).light?.texel, moduleId);
    await setQuality(gmPage, "1");
    await expect.poll(texel).toBeGreaterThanOrEqual(4);
    await setQuality(gmPage, "5");
    await expect.poll(texel).toBeLessThanOrEqual(2);
  });
});
