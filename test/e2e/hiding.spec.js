import { test, expect } from "foundry-test";
import { openScene, deleteScenes, halfPicture, plainPicture, solidPicture, stripPicture, visibleTokens, controlToken } from "../support/scene.js";

const muralWall = (moduleId, c, mural) => ({ c, flags: { [moduleId]: { mural: { sight: "image", ...mural } }, "wall-profile": { bottom: 0, top: 20 } } });
const DAYLIGHT = { tokenVision: true, environment: { globalLight: { enabled: true } } };

test.afterEach(({ gmPage }) => deleteScenes(gmPage));

test("a post between a viewer and a token hides it, however close the viewer's eye is to the post", async ({ gmPage, moduleId }) => {
  const image = await stripPicture(gmPage, 4 / 64);
  await openScene(gmPage, {
    ...DAYLIGHT,
    walls: [muralWall(moduleId, [540, 500, 860, 500], { image })],
    tokens: [
      { name: "viewer", x: 650, y: 480, sight: { enabled: true, range: 1000 } },
      { name: "behind post", x: 650, y: 150 },
      { name: "beside post", x: 800, y: 150 }
    ]
  });
  await controlToken(gmPage, "viewer");
  await expect.poll(() => visibleTokens(gmPage)).toEqual(["beside post", "viewer"]);
});

test("heavy Frost on a mural that turns to face its viewer hides the token beyond it", async ({ gmPage, moduleId }) => {
  const image = await plainPicture(gmPage, "#ffffff40");
  // The wall runs along the line of sight, so only the turned mural crosses it.
  await openScene(gmPage, {
    ...DAYLIGHT,
    walls: [muralWall(moduleId, [700, 400, 700, 600], { image, face: true, frost: 0 })],
    tokens: [
      { name: "viewer", x: 650, y: 750, sight: { enabled: true, range: 1000 } },
      { name: "beyond", x: 650, y: 150 }
    ]
  });
  await controlToken(gmPage, "viewer");
  await expect.poll(() => visibleTokens(gmPage)).toEqual(["beyond", "viewer"]);
  await gmPage.evaluate(id => canvas.walls.placeables[0].document.update({ [`flags.${id}.mural.frost`]: 1 }), moduleId);
  await expect.poll(() => visibleTokens(gmPage)).toEqual(["viewer"]);
});

test("a mural that turns hides tokens from the point its viewer leans to", async ({ gmPage, moduleId }) => {
  const image = await solidPicture(gmPage);
  // The viewer at (700, 570) leans over the low wall to about (700, 533). Turned to the lean point, the mural covers the
  // whole of the token to its right; turned to the viewer's centre, it would leave that token's near side in view.
  await openScene(gmPage, {
    ...DAYLIGHT,
    walls: [
      { c: [300, 500, 800, 500], move: 0, flags: { "wall-profile": { bottom: 0, top: 2 } } },
      muralWall(moduleId, [740, 430, 740, 550], { image, face: true })
    ],
    tokens: [
      { name: "viewer", x: 650, y: 520, sight: { enabled: true, range: 1000 } },
      { name: "right", x: 944, y: 426 },
      { name: "left", x: 450, y: 150 }
    ]
  });
  await controlToken(gmPage, "viewer");
  const leanY = () => gmPage.evaluate(() => game.modules.get("wall-profile").api.leanPoint(canvas.tokens.controlled[0].vision).y);
  await expect.poll(leanY).toBeCloseTo(533, 0);
  await expect.poll(() => visibleTokens(gmPage)).toEqual(["left", "viewer"]);
});

test("the icon of a door behind the solid part is hidden, and that of the mural's own door is not", async ({ gmPage, moduleId }) => {
  const image = await halfPicture(gmPage), door = c => ({ c, door: 1, flags: { "wall-profile": { bottom: 0, top: 6 } } });
  await openScene(gmPage, {
    ...DAYLIGHT,
    walls: [{ ...muralWall(moduleId, [400, 500, 1000, 500], { image }), door: 1 }, door([500, 250, 600, 250]), door([800, 250, 900, 250])],
    tokens: [{ name: "viewer", x: 650, y: 750, sight: { enabled: true, range: 1000 } }]
  });
  const icons = () => gmPage.evaluate(() => canvas.walls.placeables.map(({ doorControl }) => doorControl.isVisible));
  await controlToken(gmPage, "viewer");
  await expect.poll(icons).toEqual([true, false, true]);
});
