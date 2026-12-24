import { test, expect } from "foundry-test";
import { openScene, deleteScenes, halfPicture, visibleTokens, controlToken } from "../support/scene.js";

// Finding m8: Murals reads the grid before Foundry sets it when a scene opens on a blank canvas. Step 2 repairs it, and this line then goes.
test.use({ ignoreErrors: [/reading 'distancePixels'/] });

test.beforeEach(async ({ gmPage, moduleId }) => {
  const image = await halfPicture(gmPage);
  await openScene(gmPage, {
    tokenVision: true,
    environment: { globalLight: { enabled: true } },
    walls: [{ c: [400, 500, 1000, 500], flags: { [moduleId]: { mural: { image, sight: "image" } } } }],
    tokens: [
      { name: "viewer", x: 650, y: 750, sight: { enabled: true, range: 1000 } },
      { name: "behind solid", x: 500, y: 250 },
      { name: "behind clear", x: 800, y: 250 }
    ]
  });
});

test.afterEach(({ gmPage }) => deleteScenes(gmPage));

test("a token behind the solid part is hidden until the viewer sees it through the clear part", async ({ gmPage }) => {
  await expect.poll(() => visibleTokens(gmPage)).toEqual(["behind clear", "behind solid", "viewer"]);
  await controlToken(gmPage, "viewer");
  await expect.poll(() => visibleTokens(gmPage)).toEqual(["behind clear", "viewer"]);

  await gmPage.evaluate(() => canvas.tokens.controlled[0].document.update({ x: 800, y: 550 }));
  await expect.poll(() => visibleTokens(gmPage)).toEqual(["behind clear", "behind solid", "viewer"]);
});

test("fog of war records the floor seen through the clear part and none behind the solid part", async ({ gmPage }) => {
  const explored = (x, y) => gmPage.evaluate(point => canvas.fog.isPointExplored(point), { x, y, elevation: 0 });
  await controlToken(gmPage, "viewer");
  await expect.poll(() => explored(850, 300)).toBe(true);
  expect(await explored(550, 300)).toBe(false);
});
