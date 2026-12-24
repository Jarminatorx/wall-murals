import { test, expect } from "foundry-test";
import { openScene, deleteScenes, plainPicture } from "../support/scene.js";

test.afterEach(({ gmPage }) => deleteScenes(gmPage));

test("the status line says a tiled mural with Gain 0 is clear, whatever its Fill", async ({ gmPage, moduleId }) => {
  const image = await plainPicture(gmPage, "#000000");
  await openScene(gmPage, { walls: [{ c: [400, 500, 1000, 500], light: 0, flags: { [moduleId]: { mural: { image, tile: "repeat", alphaGain: 0, fillOpacity: 1 } } } }] });
  const { sheetId, clear } = await gmPage.evaluate(async () => {
    const { sheet } = canvas.walls.placeables[0].document;
    await sheet.render({ force: true });
    return { sheetId: sheet.id, clear: game.i18n.localize("PENUMBRA_MURALS.Sheet.StatusClear") };
  });
  await expect(gmPage.locator(`[id="${sheetId}"] .pwm-status`)).toHaveText(clear);
});
