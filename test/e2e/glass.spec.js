import { test, expect } from "foundry-test";
import { openScene, deleteScenes, halfPicture, controlToken } from "../support/scene.js";

test.afterEach(({ gmPage }) => deleteScenes(gmPage));

test("with a blind token selected first, the view through glass starts from the token that sees", async ({ gmPage, moduleId }) => {
  await openScene(gmPage, {
    tokenVision: true,
    tokens: [
      { name: "blind", x: 400, y: 750, sight: { enabled: false } },
      { name: "seer", x: 800, y: 750, sight: { enabled: true, range: 1000 } }
    ]
  });
  const eye = await gmPage.evaluate(async id => {
    const named = name => canvas.tokens.placeables.find(t => t.name === name);
    named("blind").control();
    named("seer").control({ releaseOthers: false });
    const { eyePoint, viewer } = await import(`/modules/${id}/scripts/murals/viewers.js`);
    return eyePoint(viewer());
  }, moduleId);
  expect(eye).toMatchObject({ x: 850, y: 800 });
});

test("the view through glass follows the Sight chosen in the wall window before it is saved", async ({ gmPage, moduleId }) => {
  const setEyeShadow = on => gmPage.evaluate(([id, on]) => game.settings.set(id, "eyeShadow", on), [moduleId, on]);
  const paneEnds = () => gmPage.evaluate(async id => {
    const { regions } = await import(`/modules/${id}/scripts/features/glass-view/panes.js`);
    const { covers, tintsView } = await import(`/modules/${id}/scripts/features/eye-shadow/index.js`);
    return regions({ covers, tintsView }).map(({ segment }) => [segment[0], segment[2]].map(x => Math.round(x / 50) * 50));
  }, moduleId);
  const image = await halfPicture(gmPage);
  await setEyeShadow(false);
  try {
    await openScene(gmPage, {
      tokenVision: true,
      walls: [{ c: [400, 500, 1000, 500], flags: { [moduleId]: { mural: { image, sight: "wall", tint: "#ff0000", frost: 0.2 } } } }],
      tokens: [{ name: "viewer", x: 650, y: 750, sight: { enabled: true, range: 1000 } }]
    });
    await controlToken(gmPage, "viewer");
    await expect.poll(paneEnds).toEqual([[400, 1000]]);
    const sheetId = await gmPage.evaluate(async () => {
      const { sheet } = canvas.walls.placeables[0].document;
      await sheet.render({ force: true });
      return sheet.id;
    });
    // Input alone: Slow Doors saves the field on change.
    await gmPage.locator(`[id="${sheetId}"] [name="flags.${moduleId}.mural.sight"]`).evaluate(el => { el.value = "image"; el.dispatchEvent(new Event("input", { bubbles: true })); });
    await expect.poll(paneEnds).toEqual([[700, 1000]]);
    expect(await gmPage.evaluate(id => canvas.walls.placeables[0].document.getFlag(id, "mural").sight, moduleId)).toBe("wall");
  } finally {
    await setEyeShadow(true);
  }
});
