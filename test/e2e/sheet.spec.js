import { test, expect } from "foundry-test";
import { openScene, deleteScenes, lightAt, plainPicture, setSetting, solidPicture } from "../support/scene.js";
import { openWallWindow } from "../support/wall-window.js";

const DEFAULT_IMAGE = "modules/penumbra-wall-murals/assets/stained-glass.webp";
const WALL = [400, 500, 1000, 500];
const LAMP = { x: 700, y: 700, elevation: 20, config: { dim: 60, bright: 30 } };
const BEHIND = { x: 700, y: 380 };

const wallWith = (moduleId, mural, data = {}) => ({ c: WALL, light: 0, flags: { [moduleId]: { mural }, "wall-profile": { bottom: 0, top: 10 } }, ...data });
const savedWall = page => page.evaluate(() => canvas.walls.placeables[0].document.toObject());
const localized = (page, key, data) => page.evaluate(([key, data]) => game.i18n.format(`PENUMBRA_MURALS.Sheet.${key}`, data), [key, data]);

// Slow Doors, or else Wall Profile, saves each change of the wall window as it is made. With both off, a value stays in the window until Update Wall.
const saveAsMade = async (page, on) => {
  await setSetting(page, "slow-doors", "liveWallConfig", on);
  await setSetting(page, "wall-profile", "applyImmediately", on);
};

test.beforeEach(({ gmPage }) => saveAsMade(gmPage, false));

test.afterEach(async ({ gmPage }) => {
  await gmPage.evaluate(() => Promise.all([...foundry.applications.instances.values()].filter(app => app.id === "pwm-preview" || app.document?.documentName === "Wall").map(app => app.close())));
  await deleteScenes(gmPage);
  await saveAsMade(gmPage, true);
});

test("the status line says a tiled mural with Gain 0 is clear, whatever its Fill", async ({ gmPage, moduleId }) => {
  const image = await plainPicture(gmPage, "#000000");
  await openScene(gmPage, { walls: [wallWith(moduleId, { image, tile: "repeat", alphaGain: 0, fillOpacity: 1 })] });
  const { sheet } = await openWallWindow(gmPage, moduleId);
  await expect(sheet.locator(".pwm-status")).toHaveText(await localized(gmPage, "StatusClear"));
});

test("the status line counts the lights a mural casts for, and says when the wall itself stops them", async ({ gmPage, moduleId }) => {
  const image = await solidPicture(gmPage);
  await openScene(gmPage, { walls: [wallWith(moduleId, { image })], lights: [LAMP] });
  const { sheet, setField } = await openWallWindow(gmPage, moduleId);
  await expect(sheet.locator(".pwm-status")).toHaveText(await localized(gmPage, "StatusCasting", { n: 1 }));
  await setField("light", "20");
  await expect(sheet.locator(".pwm-status.pwm-warn")).toHaveText(await localized(gmPage, "LightNote"));
});

test("ticking Mural on a plain wall fills in the default picture and lets light through, and saves so", async ({ gmPage, moduleId }) => {
  await openScene(gmPage, { walls: [{ c: WALL }] });
  const { sheet, field, mural, save } = await openWallWindow(gmPage, moduleId);
  const tick = sheet.locator(".pwm-mural .pwm-legend-toggle");
  await expect(tick).not.toBeChecked();

  await tick.check();
  expect([await field("light").inputValue(), await mural("image").evaluate(el => el.value)]).toEqual(["0", DEFAULT_IMAGE]);
  await tick.uncheck();
  expect(await field("light").inputValue()).toBe("20");
  await tick.check();

  await save();
  const { light, flags } = await savedWall(gmPage);
  expect([light, flags[moduleId].mural.enabled, flags[moduleId].mural.image]).toEqual([0, true, DEFAULT_IMAGE]);
});

test("every label of the wall window and the preview window has its words", async ({ gmPage, moduleId }) => {
  const image = await solidPicture(gmPage);
  await openScene(gmPage, { walls: [wallWith(moduleId, { image }, { door: 1 })] });
  const { sheet } = await openWallWindow(gmPage, moduleId);
  await sheet.locator('[data-pwm-pv="popout"]').evaluate(el => el.click());
  const preview = gmPage.locator("#pwm-preview");
  await expect(preview).toBeVisible();
  for (const part of [sheet.locator(".pwm-mural"), preview]) expect(await part.evaluate(el => el.outerHTML.match(/PENUMBRA_MURALS[\w.]*/g))).toBeNull();
});

test("a mural that a macro made without Sight has it from the image, on the wall and in its window", async ({ gmPage, moduleId }) => {
  const image = await solidPicture(gmPage);
  await openScene(gmPage, { walls: [wallWith(moduleId, { image, sight: undefined })] });
  const ownSight = () => gmPage.evaluate(() => canvas.walls.placeables[0].document.edge.sight);
  const { mural } = await openWallWindow(gmPage, moduleId);
  await expect(mural("sight")).toHaveValue("image");
  await expect.poll(ownSight).toBe(0);
});

test("the first picture picked for a wall turns its mural on", async ({ gmPage, moduleId }) => {
  await openScene(gmPage, { walls: [{ c: WALL }] });
  const { sheet, setMural } = await openWallWindow(gmPage, moduleId);
  await setMural("image", DEFAULT_IMAGE);
  await expect(sheet.locator(".pwm-mural .pwm-legend-toggle")).toBeChecked();
});

test("opening a mural's window and saving it changes no setting of an image mural", async ({ gmPage, moduleId }) => {
  const image = await solidPicture(gmPage);
  const mural = { image, enabled: true, fit: "cover", scaleX: 1.5, offsetY: -0.25, tint: "#336699", thickness: 2, spin: 30, driftAngle: 45, rippleTint: 0.5, colourInvert: true, sight: "image" };
  await openScene(gmPage, { walls: [wallWith(moduleId, mural)] });
  const { save } = await openWallWindow(gmPage, moduleId);
  await save();
  expect((await savedWall(gmPage)).flags[moduleId].mural).toMatchObject(mural);
});

test("an edit shows on the canvas before it is saved, and closing the window takes it back", async ({ gmPage, moduleId }) => {
  const image = await solidPicture(gmPage);
  await openScene(gmPage, { walls: [wallWith(moduleId, { image })], lights: [LAMP] });
  await expect.poll(() => lightAt(gmPage, moduleId, [BEHIND])).toEqual([0]);
  const { setMural, close } = await openWallWindow(gmPage, moduleId);

  await setMural("alphaGain", "0");
  await expect.poll(() => lightAt(gmPage, moduleId, [BEHIND])).not.toEqual([0]);
  expect((await savedWall(gmPage)).flags[moduleId].mural.alphaGain).toBeUndefined();

  await setMural("alphaGain", "0.5");
  await close();
  await expect.poll(() => lightAt(gmPage, moduleId, [BEHIND])).toEqual([0]);
});

test("the section stands below the wall's own sections, and stays there on a door", async ({ gmPage, moduleId }) => {
  await openScene(gmPage, { walls: [{ c: WALL }] });
  const { sheet, setField } = await openWallWindow(gmPage, moduleId);
  const lastSection = () => sheet.evaluate(root => {
    const shown = [...root.querySelectorAll("fieldset")].filter(el => !el.parentElement.closest("fieldset") && el.getClientRects().length);
    return shown.at(-1).classList.contains("pwm-mural");
  });
  await expect.poll(lastSection).toBe(true);
  await setField("door", "1");
  await expect.poll(lastSection).toBe(true);
});

test("a pattern greys the rows of an image, and an image those of a pattern", async ({ gmPage, moduleId }) => {
  const image = await solidPicture(gmPage);
  await openScene(gmPage, { walls: [wallWith(moduleId, { image })] });
  const { row, setMural } = await openWallWindow(gmPage, moduleId);
  const greyed = async keys => (await Promise.all(keys.map(key => row(key).evaluate(el => el.classList.contains("pwm-na"))))).map((is, i) => (is ? keys[i] : null)).filter(Boolean);
  const all = ["image", "fit", "tile", "pattern", "patternSize", "patternGapY", "patternSeed"];

  expect(await greyed(all)).toEqual(["pattern", "patternSize", "patternGapY", "patternSeed"]);
  await setMural("source", "pattern");
  expect(await greyed(all)).toEqual(["image", "fit", "tile", "patternGapY", "patternSeed"]);
  await setMural("pattern", "splatter");
  expect(await greyed(all)).toEqual(["image", "fit", "tile"]);
});

test("Drift needs a picture that tiles, and Fill one that does not", async ({ gmPage, moduleId }) => {
  const image = await solidPicture(gmPage);
  await openScene(gmPage, { walls: [wallWith(moduleId, { image })] });
  const { row, mural, setMural } = await openWallWindow(gmPage, moduleId);
  await expect(row("drift")).toHaveClass(/pwm-na/);
  await expect(mural("fillOpacity")).toBeEnabled();
  await setMural("tile", "repeat");
  await expect(row("drift")).not.toHaveClass(/pwm-na/);
  await expect(mural("fillOpacity")).toBeDisabled();
});

test("on a door, the turn to face each light and the height from the image are locked", async ({ gmPage, moduleId }) => {
  const image = await solidPicture(gmPage);
  await openScene(gmPage, { walls: [wallWith(moduleId, { image, fit: "height" })] });
  const { mural, setField } = await openWallWindow(gmPage, moduleId);
  await expect(mural("face")).toBeEnabled();
  await setField("door", "1");
  await expect(mural("face")).toBeDisabled();
  expect(await mural("fit").inputValue()).toBe("stretch");
});

test("the preview window writes into the wall window and follows it, and keeps nothing once that closes", async ({ gmPage, moduleId }) => {
  const image = await solidPicture(gmPage);
  await openScene(gmPage, { walls: [wallWith(moduleId, { image })] });
  const { sheet, mural, setMural, close } = await openWallWindow(gmPage, moduleId);
  await sheet.locator('[data-pwm-pv="popout"]').evaluate(el => el.click());
  const preview = gmPage.locator("#pwm-preview"), inPreview = key => preview.locator(`.pwm-pv-panel [name="flags.${moduleId}.mural.${key}"]`);
  await expect(preview).toBeVisible();

  await inPreview("offsetX").evaluate(el => { el.value = "0.2"; el.dispatchEvent(new Event("change", { bubbles: true })); });
  await expect(mural("offsetX")).toHaveValue("0.2");
  await setMural("rotation", "30");
  await expect(inPreview("rotation")).toHaveValue("30");

  const card = preview.locator(".pwm-pv-canvas");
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
  await expect(preview.locator(".pwm-pv-empty")).toBeVisible();
  expect((await savedWall(gmPage)).flags[moduleId].mural.offsetX).toBeUndefined();
});

test("Reset puts the placement back once it is confirmed", async ({ gmPage, moduleId }) => {
  const image = await solidPicture(gmPage);
  await openScene(gmPage, { walls: [wallWith(moduleId, { image, fit: "cover", tile: "mirror", scaleX: 2, scaleY: 2, offsetX: 0.3, rotation: 45, tint: "#336699" })] });
  const { sheet, mural } = await openWallWindow(gmPage, moduleId);
  await sheet.locator('[data-pwm-pv="reset"]').evaluate(el => el.click());
  await gmPage.locator('dialog button[data-action="yes"], .dialog button[data-action="yes"]').click();
  await expect(mural("fit")).toHaveValue("stretch");
  const values = keys => Promise.all(keys.map(key => mural(key).evaluate(el => el.value)));
  expect(await values(["tile", "scaleX", "scaleY", "offsetX", "rotation", "tint"])).toEqual(["off", "", "", "", "", "#336699"]);
});

test("a window drawn again handles each edit once and keeps its preview", async ({ gmPage, moduleId }) => {
  const image = await solidPicture(gmPage);
  await openScene(gmPage, { walls: [wallWith(moduleId, { image })], lights: [LAMP] });
  const { sheet, setMural } = await openWallWindow(gmPage, moduleId);
  await gmPage.evaluate(() => canvas.walls.placeables[0].document.sheet.render());
  await expect(sheet.locator("fieldset.pwm-mural")).toHaveCount(1);
  await setMural("alphaGain", "0");
  await expect.poll(() => lightAt(gmPage, moduleId, [BEHIND])).not.toEqual([0]);
});
