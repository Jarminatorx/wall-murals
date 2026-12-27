import { test, expect } from "foundry-test";
import { openScene, deleteScenes, coloursAt, halfPicture, plainPicture, setMural, setSetting, controlToken } from "../support/scene.js";
import { storedWall } from "../support/wall-window.js";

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
    // Input alone: the window saves the field on change.
    await gmPage.locator(`[id="${sheetId}"] [name="flags.${moduleId}.mural.sight"]`).evaluate(el => { el.value = "image"; el.dispatchEvent(new Event("input", { bubbles: true })); });
    await expect.poll(paneEnds).toEqual([[700, 1000]]);
    expect((await storedWall(gmPage)).flags[moduleId].mural.sight).toBe("wall");
  } finally {
    await setEyeShadow(true);
  }
});

const VIEWER = { name: "viewer", x: 650, y: 750, sight: { enabled: true, range: 1000 } };
const BEYOND = { x: 730, y: 300 }, NEAR = { x: 730, y: 700 };

for (const [on, drawnBy] of [[true, "the eye shadow"], [false, "the glass view"]]) {
  test(`${drawnBy} tints the floor beyond a pane and none before it, wherever the view is`, async ({ gmPage, moduleId }) => {
    const image = await plainPicture(gmPage, "#ffffff80");
    await setSetting(gmPage, moduleId, "eyeShadow", on);
    try {
      await openScene(gmPage, {
        tokenVision: true, environment: { globalLight: { enabled: true } },
        walls: [{ c: [400, 500, 1000, 500], light: 0, sight: 0, flags: { [moduleId]: { mural: { image, tint: "#ff0000" } } } }], tokens: [VIEWER]
      });
      const blueShare = async point => { const [[red, , blue]] = await coloursAt(gmPage, [point]); return blue / Math.max(red, 0.01); };
      const pan = (x, y, scale) => gmPage.evaluate(view => canvas.pan(view), { x, y, scale });
      await controlToken(gmPage, "viewer");
      for (const view of [[700, 500, 0.6], [760, 460, 1]]) {
        await pan(...view);
        await expect.poll(() => blueShare(BEYOND)).toBeLessThan(0.8);
        expect(await blueShare(NEAR)).toBeGreaterThan(0.9);
      }
      await gmPage.evaluate(() => canvas.tokens.releaseAll());
      await expect.poll(() => blueShare(BEYOND)).toBeGreaterThan(0.9);
    } finally {
      await setSetting(gmPage, moduleId, "eyeShadow", true);
    }
  });
}

test("Frost blurs the floor beyond a pane as much as the pane is dense, and nothing before it", async ({ gmPage, moduleId }) => {
  const [dense, thin] = [await plainPicture(gmPage, "#000000cc"), await plainPicture(gmPage, "#00000010")];
  await openScene(gmPage, {
    tokenVision: true, environment: { globalLight: { enabled: true } }, backgroundColor: "#202020",
    walls: [{ c: [400, 500, 1000, 500], light: 0, sight: 0, flags: { [moduleId]: { mural: { image: dense } } } }], tokens: [VIEWER],
    drawings: [{ x: 725, y: 100, shape: { type: "r", width: 10, height: 800 }, fillType: 1, fillColor: "#ffffff", fillAlpha: 1, strokeWidth: 0, interface: false }]
  });
  await gmPage.evaluate(() => canvas.pan({ x: 700, y: 500, scale: 1 }));
  await controlToken(gmPage, "viewer");
  const barOver = async ({ x, y }) => { const [[bar], [beside]] = await coloursAt(gmPage, [{ x, y }, { x: x + 15, y }]); return bar / beside; };
  const beyond = async () => (await coloursAt(gmPage, [BEYOND]))[0][0];
  await expect.poll(beyond).toBeLessThan(0.3);
  await expect.poll(() => barOver(BEYOND)).toBeGreaterThan(1.4);
  await setMural(gmPage, moduleId, { frost: 0.6 });
  await expect.poll(() => barOver(BEYOND)).toBeLessThan(1.35);
  expect(await barOver(NEAR)).toBeGreaterThan(1.4);
  await setMural(gmPage, moduleId, { image: thin });
  await expect.poll(beyond).toBeGreaterThan(0.6);
  expect(await barOver(BEYOND)).toBeGreaterThan(1.4);
});
