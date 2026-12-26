import { test, expect } from "foundry-test";
import { openScene, deleteScenes, lightAt, plainPicture, solidPicture } from "../support/scene.js";
import { closeWindows, openWallWindow, storedWall } from "../support/wall-window.js";

const DEFAULT_IMAGE = "modules/wall-murals/assets/stained-glass.webp";
const WALL = [400, 500, 1000, 500];
const LAMP = { x: 700, y: 700, elevation: 20, config: { dim: 60, bright: 30 } };
const BEHIND = { x: 700, y: 380 };

const wallWith = (moduleId, mural, data = {}) => ({ c: WALL, light: 0, flags: { [moduleId]: { mural }, "wall-profile": { bottom: 0, top: 10 } }, ...data });
const localized = (page, key, data) => page.evaluate(([key, data]) => game.i18n.format(`WALLMURALS.Sheet.${key}`, data), [key, data]);

test.afterEach(async ({ gmPage }) => {
  await closeWindows(gmPage);
  await deleteScenes(gmPage);
});

test("the status line says a tiled mural with Gain 0 is clear, whatever its Fill", async ({ gmPage, moduleId }) => {
  const image = await plainPicture(gmPage, "#000000");
  await openScene(gmPage, { walls: [wallWith(moduleId, { image, tile: "repeat", alphaGain: 0, fillTransparency: 0 })] });
  const { sheet } = await openWallWindow(gmPage, moduleId);
  await expect(sheet.locator(".wm-status")).toHaveText(await localized(gmPage, "StatusClear"));
});

test("the status line counts the lights a mural casts for, and says when the wall itself stops them", async ({ gmPage, moduleId }) => {
  const image = await solidPicture(gmPage);
  await openScene(gmPage, { walls: [wallWith(moduleId, { image })], lights: [LAMP] });
  const { sheet, setField } = await openWallWindow(gmPage, moduleId);
  await expect(sheet.locator(".wm-status")).toHaveText(await localized(gmPage, "StatusCasting", { n: 1 }));
  await setField("light", "20");
  await expect(sheet.locator(".wm-status.wm-warn")).toHaveText(await localized(gmPage, "LightNote"));
});

test("ticking Mural on a wall with a Base alone leaves its Image empty, and the wall casts its Base", async ({ gmPage, moduleId }) => {
  await openScene(gmPage, { walls: [wallWith(moduleId, { enabled: false, baseColor: "#ff0000", baseTransparency: 0.5 })], lights: [LAMP] });
  const { sheet, mural, update } = await openWallWindow(gmPage, moduleId);
  await sheet.locator(".wm-mural .wm-legend-toggle").check();
  expect(await mural("image").evaluate(el => el.value)).toBe("");
  await expect(sheet.locator(".wm-status")).toHaveText(await localized(gmPage, "StatusCasting", { n: 1 }));

  await update();
  await expect.poll(async () => (await lightAt(gmPage, moduleId, [BEHIND]))?.[0]).toBeCloseTo(0.5, 1);
});

test("ticking Mural on a plain wall fills in the default picture and lets light through, and saves so", async ({ gmPage, moduleId }) => {
  await openScene(gmPage, { walls: [{ c: WALL }] });
  const { sheet, field, mural, update } = await openWallWindow(gmPage, moduleId);
  const tick = sheet.locator(".wm-mural .wm-legend-toggle");
  await expect(tick).not.toBeChecked();

  await tick.check();
  const shown = async () => [await field("light").inputValue(), await mural("image").evaluate(el => el.value)];
  await expect.poll(shown).toEqual(["0", DEFAULT_IMAGE]);
  await tick.uncheck();
  await expect.poll(shown).toEqual(["20", DEFAULT_IMAGE]);
  await tick.check();
  await expect.poll(shown).toEqual(["0", DEFAULT_IMAGE]);

  await update();
  const { light, flags } = await storedWall(gmPage);
  expect([light, flags[moduleId].mural.enabled, flags[moduleId].mural.image]).toEqual([0, true, DEFAULT_IMAGE]);
});

test("every label of the wall window and the preview window has its words", async ({ gmPage, moduleId }) => {
  const image = await solidPicture(gmPage);
  await openScene(gmPage, { walls: [wallWith(moduleId, { image }, { door: 1 })] });
  const { sheet } = await openWallWindow(gmPage, moduleId);
  await sheet.locator('[data-wm-pv="popout"]').evaluate(el => el.click());
  const preview = gmPage.locator("#wm-preview");
  await expect(preview).toBeVisible();
  for (const part of [sheet.locator(".wm-mural"), preview]) expect(await part.evaluate(el => el.outerHTML.match(/WALLMURALS[\w.]*/g))).toBeNull();
});

test("a mural that a macro made without Sight has it from the image, on the wall and in its window", async ({ gmPage, moduleId }) => {
  const image = await solidPicture(gmPage);
  await openScene(gmPage, { walls: [wallWith(moduleId, { image, sight: undefined })] });
  const ownSight = () => gmPage.evaluate(() => canvas.walls.placeables[0].document.edge.sight);
  const { mural } = await openWallWindow(gmPage, moduleId);
  await expect(mural("sight")).toHaveValue("");
  await expect(mural("sight")).toHaveAttribute("data-wm-default", "image");
  await expect.poll(ownSight).toBe(0);
});

test("the first picture picked for a wall turns its mural on", async ({ gmPage, moduleId }) => {
  await openScene(gmPage, { walls: [{ c: WALL }] });
  const { sheet, setMural } = await openWallWindow(gmPage, moduleId);
  await setMural("image", DEFAULT_IMAGE);
  await expect(sheet.locator(".wm-mural .wm-legend-toggle")).toBeChecked();
});

test("opening a mural's window and pressing Update changes nothing that is stored", async ({ gmPage, moduleId }) => {
  const image = await solidPicture(gmPage);
  const mural = { image, enabled: true, fit: "cover", scaleX: 1.5, offsetY: -0.25, tint: "#336699", thickness: 2, spin: 30, driftAngle: 45, rippleTint: 0.5, colourInvert: true, sight: "image" };
  await openScene(gmPage, { walls: [wallWith(moduleId, mural)] });
  const before = await storedWall(gmPage), { update } = await openWallWindow(gmPage, moduleId);
  await update();
  expect(await storedWall(gmPage)).toEqual(before);
});

test("an edit shows on the canvas before it is saved, and closing the window takes it back", async ({ gmPage, moduleId }) => {
  const image = await solidPicture(gmPage);
  await openScene(gmPage, { walls: [wallWith(moduleId, { image })], lights: [LAMP] });
  await expect.poll(() => lightAt(gmPage, moduleId, [BEHIND])).toEqual([0]);
  const { mural, setMural, close } = await openWallWindow(gmPage, moduleId);

  const before = await storedWall(gmPage);
  await mural("alphaGain").evaluate(el => { el.value = "0"; el.dispatchEvent(new Event("input", { bubbles: true })); });
  await expect.poll(() => lightAt(gmPage, moduleId, [BEHIND])).not.toEqual([0]);
  expect(await storedWall(gmPage)).toEqual(before);

  await setMural("alphaGain", "0.5");
  await expect.poll(async () => (await storedWall(gmPage)).flags[moduleId].mural.alphaGain).toBe(0.5);
  await close();
  expect(await storedWall(gmPage)).toEqual(before);
  await expect.poll(() => lightAt(gmPage, moduleId, [BEHIND])).toEqual([0]);
});

test("the section stands below the wall's own sections, and stays there on a door", async ({ gmPage, moduleId }) => {
  await openScene(gmPage, { walls: [{ c: WALL }] });
  const { sheet, setField } = await openWallWindow(gmPage, moduleId);
  const lastSection = () => sheet.evaluate(root => {
    const shown = [...root.querySelectorAll("fieldset")].filter(el => !el.parentElement.closest("fieldset") && el.getClientRects().length);
    return shown.at(-1).classList.contains("wm-mural");
  });
  await expect.poll(lastSection).toBe(true);
  await setField("door", "1");
  await expect.poll(lastSection).toBe(true);
});

test("a pattern hides the rows of an image, and an image those of a pattern; the seed waits for some randomness", async ({ gmPage, moduleId }) => {
  const image = await solidPicture(gmPage);
  await openScene(gmPage, { walls: [wallWith(moduleId, { image })] });
  const { row, setMural } = await openWallWindow(gmPage, moduleId);
  const hidden = async keys => (await Promise.all(keys.map(key => row(key).evaluate(el => el.hidden)))).map((is, i) => (is ? keys[i] : null)).filter(Boolean);
  const all = ["image", "fit", "tile", "pattern", "patternSize", "patternGapY", "patternSeed"];

  await expect.poll(() => hidden(all)).toEqual(["pattern", "patternSize", "patternGapY", "patternSeed"]);
  await setMural("source", "pattern");
  await expect.poll(() => hidden(all)).toEqual(["image", "fit", "tile", "patternGapY"]);
  await expect(row("patternSeed")).toHaveClass(/wm-na/);
  await setMural("pattern", "splatter");
  await expect.poll(() => hidden(all)).toEqual(["image", "fit", "tile"]);
  await expect(row("patternSeed")).not.toHaveClass(/wm-na/);
});

test("Drift needs a picture that tiles, and Fill one that leaves some wall bare", async ({ gmPage, moduleId }) => {
  const image = await solidPicture(gmPage);
  await openScene(gmPage, { walls: [wallWith(moduleId, { image })] });
  const { row, setMural } = await openWallWindow(gmPage, moduleId);
  await expect(row("fillTransparency")).toHaveJSProperty("hidden", true);
  await setMural("scaleX", "0.5");
  await expect(row("drift")).toHaveJSProperty("hidden", true);
  await expect(row("fillTransparency")).toHaveJSProperty("hidden", false);
  await setMural("tile", "repeat");
  await expect(row("drift")).toHaveJSProperty("hidden", false);
  await expect(row("fillTransparency")).toHaveJSProperty("hidden", true);
});

test("on a door, the turn to face each light is hidden and the height from the image is locked", async ({ gmPage, moduleId }) => {
  const image = await solidPicture(gmPage);
  await openScene(gmPage, { walls: [wallWith(moduleId, { image, fit: "height" })] });
  const { mural, row, setField } = await openWallWindow(gmPage, moduleId);
  await expect(row("face")).toHaveJSProperty("hidden", false);
  await setField("door", "1");
  await expect(row("face")).toHaveJSProperty("hidden", true);
  await expect(mural("fit")).toHaveValue("");
  await expect(mural("fit").locator('option[value="height"]')).toBeDisabled();
});

test("the preview window writes into the wall window and follows it, and keeps nothing once that closes", async ({ gmPage, moduleId }) => {
  const image = await solidPicture(gmPage);
  await openScene(gmPage, { walls: [wallWith(moduleId, { image })] });
  const { sheet, mural, setMural, close } = await openWallWindow(gmPage, moduleId);
  await sheet.locator('[data-wm-pv="popout"]').evaluate(el => el.click());
  const preview = gmPage.locator("#wm-preview"), inPreview = key => preview.locator(`.wm-pv-panel [name="flags.${moduleId}.mural.${key}"]`);
  await expect(preview).toBeVisible();

  await inPreview("offsetX").evaluate(el => { el.value = "0.2"; el.dispatchEvent(new Event("change", { bubbles: true })); });
  await expect(mural("offsetX")).toHaveValue("0.2");
  await setMural("rotation", "30");
  await expect(inPreview("rotation")).toHaveValue("30");

  const card = preview.locator(".wm-pv-canvas");
  await card.focus();
  await gmPage.keyboard.press("]");
  await expect(mural("rotation")).toHaveValue("31");
  await setMural("offsetX", "");
  const box = await card.boundingBox(), [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  await gmPage.mouse.move(x, y);
  await gmPage.mouse.down();
  await gmPage.mouse.move(x + 90, y, { steps: 3 });
  await gmPage.mouse.up();
  await expect.poll(async () => Number(await mural("offsetX").inputValue())).toBeGreaterThan(0.05);

  await close();
  await expect(preview.locator(".wm-pv-empty")).toBeVisible();
  expect((await storedWall(gmPage)).flags[moduleId].mural.offsetX).toBeUndefined();
});

test("Reset puts the placement back once it is confirmed", async ({ gmPage, moduleId }) => {
  const image = await solidPicture(gmPage);
  await openScene(gmPage, { walls: [wallWith(moduleId, { image, fit: "cover", tile: "mirror", scaleX: 2, scaleY: 2, offsetX: 0.3, rotation: 45, tint: "#336699" })] });
  const { sheet, mural } = await openWallWindow(gmPage, moduleId);
  await sheet.locator('[data-wm-pv="reset"]').evaluate(el => el.click());
  await gmPage.locator('dialog button[data-action="yes"], .dialog button[data-action="yes"]').click();
  await expect(mural("fit")).toHaveValue("");
  const values = keys => Promise.all(keys.map(key => mural(key).evaluate(el => el.value)));
  expect(await values(["tile", "scaleX", "scaleY", "offsetX", "rotation", "tint"])).toEqual(["", "", "", "", "", "#336699"]);
});

test("a window drawn again handles each edit once and keeps its preview", async ({ gmPage, moduleId }) => {
  const image = await solidPicture(gmPage);
  await openScene(gmPage, { walls: [wallWith(moduleId, { image })], lights: [LAMP] });
  const { sheet, setMural } = await openWallWindow(gmPage, moduleId);
  await gmPage.evaluate(() => canvas.walls.placeables[0].document.sheet.render());
  await expect(sheet.locator("fieldset.wm-mural")).toHaveCount(1);
  await setMural("alphaGain", "0");
  await expect.poll(() => lightAt(gmPage, moduleId, [BEHIND])).not.toEqual([0]);
});
