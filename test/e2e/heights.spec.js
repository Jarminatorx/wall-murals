import { test, expect } from "foundry-test";
import { openScene, deleteScenes, solidPicture, lightAt, visibleTokens, controlToken } from "../support/scene.js";

// A lamp 20 ft up and 200 px from the wall: a 10 ft top throws its shadow 200 px past the wall, a 5 ft bottom lets light in for 67 px.
const LAMP = { x: 700, y: 700, elevation: 20, config: { dim: 60, bright: 30 } };
const [CLOSE, MIDDLE, FAR] = [30, 120, 300].map(past => ({ x: 700, y: 500 - past }));

const wallWith = (moduleId, image, bounds, mural = {}) => ({
  c: [400, 500, 1000, 500], light: 0, flags: { [moduleId]: { mural: { image, sight: "image", ...mural } }, "wall-profile": bounds }
});

const wallBounds = page => page.evaluate(() => game.modules.get("wall-profile").api.getWallBounds(canvas.walls.placeables[0]));

const setSetting = (page, module, key, value) => page.evaluate(([module, key, value]) => game.settings.set(module, key, value), [module, key, value]);

test.afterEach(({ gmPage }) => deleteScenes(gmPage));

test("a mural's shadow starts and ends where the wall's bottom and top put it", async ({ gmPage, moduleId }) => {
  const image = await solidPicture(gmPage);
  await openScene(gmPage, { walls: [wallWith(moduleId, image, { bottom: 5, top: 10 })], lights: [LAMP] });
  await expect.poll(() => lightAt(gmPage, moduleId, [CLOSE, MIDDLE, FAR])).toEqual([1, 0, 1]);

  await gmPage.evaluate(() => game.modules.get("wall-profile").api.setWallBounds(0, 10));
  await expect.poll(() => lightAt(gmPage, moduleId, [CLOSE, MIDDLE, FAR])).toEqual([0, 0, 1]);
});

test("Default Wall Height sets the top of a mural whose wall has none", async ({ gmPage, moduleId }) => {
  const image = await solidPicture(gmPage);
  await openScene(gmPage, { walls: [wallWith(moduleId, image, {})], lights: [LAMP] });
  await expect.poll(() => lightAt(gmPage, moduleId, [MIDDLE, FAR])).toEqual([0, 0]);
  await setSetting(gmPage, "wall-profile", "defaultWallHeight", 10);
  try {
    await expect.poll(() => lightAt(gmPage, moduleId, [MIDDLE, FAR])).toEqual([0, 1]);
  } finally {
    await setSetting(gmPage, "wall-profile", "defaultWallHeight", 0);
  }
});

test("token heights decide who sees and who is seen over a mural", async ({ gmPage, moduleId }) => {
  const image = await solidPicture(gmPage);
  const setHeight = (name, height) => gmPage.evaluate(([name, height]) => {
    const token = canvas.tokens.placeables.find(t => t.name === name).document;
    return token.update(game.modules.get("wall-profile").api.tokenHeightUpdate(height));
  }, [name, height]);
  await openScene(gmPage, {
    tokenVision: true,
    environment: { globalLight: { enabled: true } },
    walls: [wallWith(moduleId, image, { bottom: 0, top: 10 })],
    tokens: [
      { name: "viewer", x: 650, y: 750, sight: { enabled: true, range: 1000 } },
      { name: "behind", x: 650, y: 150 }
    ]
  });
  await controlToken(gmPage, "viewer");
  await expect.poll(() => visibleTokens(gmPage)).toEqual(["viewer"]);

  await setHeight("viewer", 40);
  await expect.poll(() => visibleTokens(gmPage)).toEqual(["behind", "viewer"]);
});

test("a token taller than the solid part of a mural is seen above it", async ({ gmPage, moduleId }) => {
  const image = await solidPicture(gmPage, 0.5);
  await openScene(gmPage, {
    tokenVision: true,
    environment: { globalLight: { enabled: true } },
    walls: [wallWith(moduleId, image, { bottom: 0, top: 20 })],
    tokens: [
      { name: "viewer", x: 650, y: 750, sight: { enabled: true, range: 1000 } },
      { name: "short", x: 550, y: 250 },
      { name: "tall", x: 750, y: 250, flags: { "wall-profile": { tokenHeight: 30 } } }
    ]
  });
  await controlToken(gmPage, "viewer");
  await expect.poll(() => visibleTokens(gmPage)).toEqual(["tall", "viewer"]);
});

test("Fit from the image saves the wall's top as the wall is drawn and dragged", async ({ gmPage, moduleId }) => {
  const image = await solidPicture(gmPage);
  await openScene(gmPage);
  await gmPage.evaluate(data => canvas.scene.createEmbeddedDocuments("Wall", [data]), wallWith(moduleId, image, { bottom: 2 }, { fit: "height" }));
  await expect.poll(() => wallBounds(gmPage)).toEqual({ bottom: 2, top: 32 });
  await gmPage.evaluate(() => canvas.walls.placeables[0].document.update({ c: [400, 500, 800, 500] }));
  await expect.poll(() => wallBounds(gmPage)).toEqual({ bottom: 2, top: 22 });
});

for (const [owner, slowDoorsOff] of [["Slow Doors'", false], ["Wall Profile's", true]]) {
  test(`Fit from the image locks ${owner} Wall Top in the wall window`, async ({ gmPage, moduleId }) => {
    const image = await solidPicture(gmPage);
    await setSetting(gmPage, "slow-doors", "globalDisable", slowDoorsOff);
    try {
      await openScene(gmPage, { walls: [wallWith(moduleId, image, { bottom: 0, top: 10 }, { fit: "height" })] });
      const sheetId = await gmPage.evaluate(async () => {
        const { sheet } = canvas.walls.placeables[0].document;
        await sheet.render({ force: true });
        return sheet.id;
      });
      const sheet = gmPage.locator(`[id="${sheetId}"]`);
      const top = sheet.locator(slowDoorsOff ? '[name="flags.wall-profile.top"]' : '[data-sd-height-row="wallTop"] input').first();
      const bottom = sheet.locator(slowDoorsOff ? '[name="flags.wall-profile.bottom"]' : '[data-sd-height-row="wallBottom"] input').first();
      await expect(top).toBeDisabled();
      await expect(bottom).toBeEnabled();
      await expect(sheet.locator(".pwm-top-note")).toHaveCount(1);
      await sheet.locator(`[name="flags.${moduleId}.mural.fit"]`).evaluate(el => { el.value = "stretch"; el.dispatchEvent(new Event("change", { bubbles: true })); });
      await expect(top).toBeEnabled();
      await expect(sheet.locator(".pwm-top-note")).toHaveCount(0);
    } finally {
      await setSetting(gmPage, "slow-doors", "globalDisable", false);
    }
  });
}

test("flat sight follows a change of the viewer's token height", async ({ gmPage, moduleId }) => {
  const image = await solidPicture(gmPage, 0.5);
  await setSetting(gmPage, moduleId, "eyeShadow", false);
  try {
    await openScene(gmPage, {
      tokenVision: true,
      environment: { globalLight: { enabled: true } },
      walls: [wallWith(moduleId, image, { bottom: 0, top: 20 })],
      tokens: [{ name: "viewer", x: 650, y: 750, sight: { enabled: true, range: 1000 } }, { name: "behind", x: 650, y: 150 }]
    });
    await controlToken(gmPage, "viewer");
    await expect.poll(() => visibleTokens(gmPage)).toEqual(["viewer"]);
    await gmPage.evaluate(() => canvas.tokens.controlled[0].document.update(game.modules.get("wall-profile").api.tokenHeightUpdate(15)));
    await expect.poll(() => visibleTokens(gmPage)).toEqual(["behind", "viewer"]);
  } finally {
    await setSetting(gmPage, moduleId, "eyeShadow", true);
  }
});

test("a viewer leans over a low mural that tokens can walk through, as over a low wall", async ({ gmPage, moduleId }) => {
  const image = await solidPicture(gmPage);
  await openScene(gmPage, {
    tokenVision: true,
    environment: { globalLight: { enabled: true } },
    walls: [{ ...wallWith(moduleId, image, { bottom: 0, top: 2 }), move: 0 }],
    tokens: [{ name: "viewer", x: 650, y: 520, sight: { enabled: true, range: 1000 } }]
  });
  await controlToken(gmPage, "viewer");
  const lean = () => gmPage.evaluate(() => {
    const { center, vision } = canvas.tokens.controlled[0];
    return center.y - game.modules.get("wall-profile").api.leanPoint(vision).y;
  });
  await expect.poll(lean, { timeout: 3000 }).toBeGreaterThan(20);

  await gmPage.evaluate(id => canvas.walls.placeables[0].document.update({ sight: 0, [`flags.${id}.mural.sight`]: "wall" }), moduleId);
  await expect.poll(lean).toBe(0);
});
