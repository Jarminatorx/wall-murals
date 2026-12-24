import { test, expect } from "foundry-test";
import { openScene, deleteScenes, diagnose, isExplored, solidPicture, visibleTokens, controlToken } from "../support/scene.js";

const GROUND = "levelground00000", UPPER = "levelupper000000";
const LEVELS = [{ _id: GROUND, name: "Ground", elevation: { bottom: 0, top: 20 } }, { _id: UPPER, name: "Upper", elevation: { bottom: 20, top: 40 } }];

const wallOn = (moduleId, image, levels, bounds = {}) => ({ c: [400, 500, 1000, 500], light: 0, levels, flags: { [moduleId]: { mural: { image } }, "wall-profile": bounds } });
const view = async (page, level) => {
  await page.evaluate(level => canvas.scene.view({ level }), level);
  await page.waitForFunction(level => canvas.ready && canvas.level.id === level, level);
};

test.afterEach(({ gmPage }) => deleteScenes(gmPage));

test("a torch carried on a level below casts no shadow of this level's mural, and casts one of a mural on both", async ({ gmPage, moduleId }) => {
  const image = await solidPicture(gmPage);
  await openScene(gmPage, {
    levels: [LEVELS[0], { ...LEVELS[1], visibility: { levels: [GROUND] } }], walls: [wallOn(moduleId, image, [UPPER], { bottom: 0, top: 20 })],
    tokens: [{ name: "bearer", x: 650, y: 550, elevation: 0, level: GROUND, light: { dim: 60, bright: 30 } }]
  });
  await view(gmPage, UPPER);
  const seen = async () => [(await diagnose(gmPage, moduleId)).murals.length, ...await gmPage.evaluate(id => {
    const light = canvas.tokens.placeables[0]?.light;
    return [light?.active, light?.level.id, !!light && !!game.modules.get(id).api.shadowMaskFor(light)];
  }, moduleId)];
  await expect.poll(seen).toEqual([1, true, GROUND, false]);
  await gmPage.evaluate(levels => canvas.scene.walls.contents[0].update({ levels }), [GROUND, UPPER]);
  await expect.poll(seen).toEqual([1, true, GROUND, true]);
});

test("a wall with no bottom stands on its lowest level's floor, whichever level is viewed", async ({ gmPage, moduleId }) => {
  const image = await solidPicture(gmPage);
  await openScene(gmPage, { levels: LEVELS, walls: [wallOn(moduleId, image, [GROUND, UPPER], { top: 15 })] });
  const heights = async () => (await diagnose(gmPage, moduleId)).murals.map(({ bottom, top }) => [bottom, top]);
  await expect.poll(heights).toEqual([[0, 300]]);
  await view(gmPage, UPPER);
  await expect.poll(heights).toEqual([[0, 300]]);
});

test("a mural below the floor a viewer stands on hides nothing there", async ({ gmPage, moduleId }) => {
  const image = await solidPicture(gmPage);
  await openScene(gmPage, {
    levels: LEVELS, tokenVision: true, environment: { globalLight: { enabled: true } },
    walls: [wallOn(moduleId, image, [GROUND, UPPER], { bottom: 0, top: 10 })],
    tokens: [{ name: "viewer", x: 650, y: 750, elevation: 20, level: UPPER, sight: { enabled: true, range: 1000 } }, { name: "beyond", x: 650, y: 150, elevation: 20, level: UPPER }]
  });
  await view(gmPage, UPPER);
  await controlToken(gmPage, "viewer");
  await expect.poll(() => visibleTokens(gmPage)).toEqual(["beyond", "viewer"]);
});

test("a raised token looks down on its level's floor, and a mural hides the part near its foot", async ({ gmPage, moduleId }) => {
  const image = await solidPicture(gmPage);
  await openScene(gmPage, {
    tokenVision: true, environment: { globalLight: { enabled: true } },
    walls: [wallOn(moduleId, image, [], { bottom: 0, top: 10 })],
    tokens: [{ name: "viewer", x: 650, y: 750, elevation: 10, sight: { enabled: true, range: 1000 } }]
  });
  await controlToken(gmPage, "viewer");
  await expect.poll(() => isExplored(gmPage, 100, 300)).toBe(true);
  expect(await isExplored(gmPage, 700, 300)).toBe(false);
});
