import { test, expect } from "foundry-test";
import { openScene, deleteScenes, plainPicture, halfPicture, lightAt, visibleTokens, controlToken } from "../support/scene.js";

const LAMP = { x: 700, y: 600, elevation: 10, config: { dim: 60, bright: 30 } };

test.afterEach(({ gmPage }) => deleteScenes(gmPage));

test("a scene's pictures leave the GPU once another scene opens", async ({ gmPage, moduleId }) => {
  const showPicture = async colour => {
    const image = await plainPicture(gmPage, colour);
    await openScene(gmPage, { walls: [{ c: [400, 500, 1000, 500], light: 0, flags: { [moduleId]: { mural: { image } } } }], lights: [LAMP] });
    await expect.poll(() => lightAt(gmPage, moduleId, [{ x: 700, y: 400 }])).not.toBeNull();
    return image;
  };
  const canvasTextures = () => gmPage.evaluate(() => Object.keys(PIXI.utils.BaseTextureCache).filter(key => key.startsWith("pixiid")).length);

  const old = await showPicture("#ff000080");
  const withOne = await canvasTextures();
  await showPicture("#00ff0080");
  await showPicture("#0000ff80");
  expect(await canvasTextures()).toBe(withOne);
  const held = await gmPage.evaluate(id => game.modules.get(id).api.debug.diagnose().images.map(i => i.src), moduleId);
  expect(held.some(src => src.startsWith(old))).toBe(false);
});

test("the eye shadow's meshes leave the GPU once another scene opens", async ({ gmPage, moduleId }) => {
  const image = await halfPicture(gmPage);
  // Foundry's and Penumbra's meshes name this attribute aTextureCoord.
  const muralMeshes = () => gmPage.evaluate(() => Object.values(canvas.app.renderer.geometry.managedGeometries).filter(g => g.attributes.aUvs).length);
  await openScene(gmPage, {
    tokenVision: true,
    environment: { globalLight: { enabled: true } },
    walls: [{ c: [400, 500, 1000, 500], flags: { [moduleId]: { mural: { image, sight: "image" } } } }],
    tokens: [
      { name: "viewer", x: 650, y: 750, sight: { enabled: true, range: 1000 } },
      { name: "behind solid", x: 500, y: 250 }
    ]
  });
  await controlToken(gmPage, "viewer");
  await expect.poll(() => visibleTokens(gmPage)).toEqual(["viewer"]);
  await expect.poll(muralMeshes).toBeGreaterThan(0);
  await openScene(gmPage);
  expect(await muralMeshes()).toBe(0);
});

test("a pattern casts with the Image field empty", async ({ gmPage, moduleId }) => {
  const mural = { enabled: true, image: "", source: "pattern", pattern: "bars" };
  await openScene(gmPage, { walls: [{ c: [400, 500, 1000, 500], light: 0, flags: { [moduleId]: { mural } } }], lights: [LAMP] });
  const across = Array.from({ length: 60 }, (_, i) => ({ x: 550 + 5 * i, y: 450 }));
  const darkest = async () => Math.min(...(await lightAt(gmPage, moduleId, across) ?? [1]));
  await expect.poll(darkest).toBeLessThan(0.2);
});

test("a scene with more patterns than are kept for a slider holds every one it shows", async ({ gmPage, moduleId }) => {
  const WALLS = 14;
  const walls = Array.from({ length: WALLS }, (_, i) => ({
    c: [100 + 80 * i, 500, 170 + 80 * i, 500], light: 0,
    flags: { [moduleId]: { mural: { enabled: true, source: "pattern", pattern: "bars", patternSize: 0.5 + 0.1 * i, sight: "image" } } }
  }));
  await openScene(gmPage, {
    tokenVision: true, environment: { globalLight: { enabled: true } }, walls, lights: [LAMP],
    tokens: [{ name: "viewer", x: 650, y: 750, sight: { enabled: true, range: 1000 } }]
  });
  await controlToken(gmPage, "viewer");
  const loaded = () => gmPage.evaluate(id => game.modules.get(id).api.debug.diagnose().images.filter(i => i.loaded).length, moduleId);
  // One copy for the light and one for the eye.
  await expect.poll(loaded).toBe(2 * WALLS);
  const drawn = () => gmPage.evaluate(id => game.modules.get(id).api.debug.diagnose().stats.draws, moduleId);
  const before = await drawn();
  await gmPage.waitForTimeout(500);
  expect(await drawn()).toBe(before);
});
