import { test, expect } from "foundry-test";
import { deleteScenes, lightAt, openScene, solidPicture } from "../support/scene.js";
import { closeWindows, openWallWindow, storedWall } from "../support/wall-window.js";

const WALL = [400, 500, 1000, 500], BEHIND = { x: 700, y: 380 };
const LAMP = { x: 700, y: 700, elevation: 20, config: { dim: 60, bright: 30 } };

async function openMural(page, moduleId, mural = {}, bounds = { bottom: 0, top: 10 }) {
  const image = await solidPicture(page);
  await openScene(page, { walls: [{ c: WALL, light: 0, flags: { [moduleId]: { mural: { image, ...mural } }, "wall-profile": bounds } }], lights: [LAMP] });
  const before = await storedWall(page);
  await page.evaluate(() => {
    globalThis.writes = [];
    globalThis.watching = Hooks.on("updateWall", (doc, { _id, ...changes }) => writes.push(foundry.utils.flattenObject(changes)));
  });
  return { image, before, ...await openWallWindow(page, moduleId) };
}

const writes = page => page.evaluate(() => globalThis.writes);
const muralOf = async (page, moduleId) => (await storedWall(page)).flags[moduleId].mural;
const light = (page, moduleId) => async () => (await lightAt(page, moduleId, [BEHIND]))?.[0];

/** A slider's box dragged through values, with no release. */
const drag = (field, values) => field.evaluate(async (el, values) => {
  for (const value of values) {
    el.value = value;
    el.dispatchEvent(new Event("input", { bubbles: true }));
    await new Promise(done => setTimeout(done, 40));
  }
}, values);
const release = field => field.evaluate(el => el.dispatchEvent(new Event("change", { bubbles: true })));

test.afterEach(async ({ gmPage }) => {
  await gmPage.evaluate(() => Hooks.off("updateWall", globalThis.watching));
  await closeWindows(gmPage);
  await deleteScenes(gmPage);
});

test("the shadow follows a drag, one write leaves when it rests, and the close button restores", async ({ gmPage, moduleId }) => {
  const { sheet, mural, before } = await openMural(gmPage, moduleId), lit = light(gmPage, moduleId);
  await expect.poll(lit).toBe(0);
  await drag(mural("alphaGain"), ["0.8", "0.6", "0.4", "0.2"]);
  await expect.poll(lit).toBeGreaterThan(0.5);
  expect([await writes(gmPage), await storedWall(gmPage)]).toEqual([[], before]);
  await release(mural("alphaGain"));
  await expect.poll(() => writes(gmPage)).toEqual([{ [`flags.${moduleId}.mural.alphaGain`]: 0.2 }]);
  await sheet.locator('[data-action="close"]').first().click();
  await expect(sheet).toHaveCount(0);
  expect(await storedWall(gmPage)).toEqual(before);
  await expect.poll(lit).toBe(0);
});

test("a drag cut short by Escape leaves the shadow as it was, with no write", async ({ gmPage, moduleId }) => {
  const { sheet, mural, before } = await openMural(gmPage, moduleId), lit = light(gmPage, moduleId);
  await expect.poll(lit).toBe(0);
  await drag(mural("alphaGain"), ["0.5", "0"]);
  await expect.poll(lit).toBeGreaterThan(0.5);
  await gmPage.keyboard.press("Escape");
  await expect(sheet).toHaveCount(0);
  await expect.poll(lit).toBe(0);
  expect([await writes(gmPage), await storedWall(gmPage)]).toEqual([[], before]);
});

test("Update keeps an edit of a look, a motion and Foundry's own Light", async ({ gmPage, moduleId }) => {
  const { sheet, setMural, setField } = await openMural(gmPage, moduleId);
  await setMural("tint", "#336699");
  await setField(`flags.${moduleId}.motion.sway.amount`, "2");
  await setField("light", "20");
  await sheet.locator('button[type="submit"]').click();
  await expect(sheet).toHaveCount(0);
  const { light, flags } = await storedWall(gmPage);
  expect([light, flags[moduleId].mural.tint, flags[moduleId].motion]).toEqual([20, "#336699", { sway: { amount: 2 } }]);
});

test("a height moves the mural's shadow before it is saved", async ({ gmPage, moduleId }) => {
  const { field } = await openMural(gmPage, moduleId, {}, { bottom: 0, top: 30 }), lit = light(gmPage, moduleId);
  await expect.poll(lit).toBe(0);
  await drag(field("sd-height-wallTop"), ["10", "2"]);
  await expect.poll(lit).toBe(1);
  expect(await writes(gmPage)).toEqual([]);
});

test("Fit takes the height from the image, and close puts the wall's top back with it", async ({ gmPage, moduleId }) => {
  const { setMural, close, before } = await openMural(gmPage, moduleId), topOf = async () => (await storedWall(gmPage)).flags["wall-profile"].top;
  await setMural("fit", "height");
  await expect.poll(topOf).toBe(30);
  await close();
  await expect.poll(topOf).toBe(10);
  expect(await storedWall(gmPage)).toEqual(before);
});

test("a redraw while typing keeps the text and the caret, and an edit in progress", async ({ gmPage, moduleId }) => {
  const { mural } = await openMural(gmPage, moduleId), box = mural("scaleX");
  await mural("scaleX").scrollIntoViewIfNeeded();
  await box.fill("1");
  await gmPage.evaluate(() => canvas.walls.placeables[0].document.sheet.render());
  await gmPage.waitForTimeout(150);
  await box.pressSequentially("5");
  await expect(box).toHaveValue("15");
  await box.press("Tab");
  await expect.poll(async () => (await muralOf(gmPage, moduleId)).scaleX).toBe(15);
});

test("another GM's edit reaches the open window and stays on close", async ({ gmPage, joinAs, moduleId }) => {
  const { mural, setMural, close } = await openMural(gmPage, moduleId), other = await joinAs("Assistant");
  await other.waitForFunction(() => globalThis.game?.ready);
  await setMural("rotation", "30");
  await expect.poll(async () => (await muralOf(gmPage, moduleId)).rotation).toBe(30);
  await other.evaluate(id => game.scenes.getName("__e2e_wall_murals").walls.contents[0].update({ [`flags.${id}.mural.saturation`]: 2 }), moduleId);
  await expect(mural("saturation")).toHaveValue("2");
  await close();
  const { rotation, saturation } = await muralOf(gmPage, moduleId);
  expect([rotation, saturation]).toEqual([undefined, 2]);
});

test("a Base picked under a clear tick leaves the mural off and the wall's Light alone", async ({ gmPage, moduleId }) => {
  await openScene(gmPage, { walls: [{ c: WALL, light: 0 }] });
  await gmPage.evaluate(() => { globalThis.watching = Hooks.on("updateWall", () => {}); });
  const { sheet, setMural, field, update } = await openWallWindow(gmPage, moduleId);
  await setMural("baseTransparency", "0.5");
  await expect.poll(async () => (await muralOf(gmPage, moduleId))?.enabled).toBe(false);
  await expect(sheet.locator(".wm-mural .wm-legend-toggle")).not.toBeChecked();
  await expect(field("light")).toHaveValue("0");
  await update();
  const { light, flags } = await storedWall(gmPage);
  expect([light, flags[moduleId].mural]).toEqual([0, { baseTransparency: 0.5, enabled: false }]);
});
