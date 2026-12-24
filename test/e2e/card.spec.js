import { test, expect } from "foundry-test";
import { openScene, deleteScenes, halfPicture, controlToken } from "../support/scene.js";
import { closeWindows, openWallWindow, saveAsMade } from "../support/wall-window.js";

const WALL = [400, 500, 800, 500];

const wallWith = async (page, moduleId, mural = {}, data = {}) => ({ c: WALL, light: 0, flags: { [moduleId]: { mural: { image: await halfPicture(page), ...mural } }, "wall-profile": { bottom: 0, top: 10 } }, ...data });

/** What the card shows at shares of its width and height: "clear" for the checkerboard, else "black" or "picture". */
const shownAt = (card, points) => card.evaluate((canvas, points) => points.map(([u, v]) => {
  const [r, g, b] = canvas.getContext("2d").getImageData(Math.floor(u * canvas.width), Math.floor(v * canvas.height), 1, 1).data;
  return Math.max(r, g, b) < 4 ? "black" : r === g && g === b && r > 180 ? "clear" : "picture";
}), points);

/** The row, as a share of the card, of the line at the viewer's eyes; null for none. */
const eyeRow = card => card.evaluate(canvas => {
  const { width, height } = canvas, { data } = canvas.getContext("2d").getImageData(0, 0, width, height);
  for (let at = 0; at < data.length; at += 4) if (data[at + 1] > 200 && data[at] < 100 && data[at + 2] < 160) return Math.floor(at / 4 / width) / height;
  return null;
});

const heightField = (sheet, key) => sheet.locator(`[data-sd-height-row="${key}"] input:not([type="range"])`).first();
const type = (field, value) => field.evaluate((el, value) => {
  el.value = value;
  for (const type of ["input", "change"]) el.dispatchEvent(new Event(type, { bubbles: true }));
}, value);

async function openPreview(page, sheet) {
  await sheet.locator('[data-wm-pv="popout"]').evaluate(el => el.click());
  const preview = page.locator("#wm-preview"), canvas = preview.locator(".wm-pv-canvas");
  await expect(canvas).toBeVisible();
  return { preview, canvas };
}

test.beforeEach(({ gmPage }) => saveAsMade(gmPage, false));

test.afterEach(async ({ gmPage }) => {
  await closeWindows(gmPage);
  await deleteScenes(gmPage);
  await saveAsMade(gmPage, true);
});

test("the card shows what stops light, and grows with the wall's top before it is saved", async ({ gmPage, moduleId }) => {
  await openScene(gmPage, { walls: [await wallWith(gmPage, moduleId)] });
  const { sheet, setMural } = await openWallWindow(gmPage, moduleId), card = sheet.locator(".wm-pv-card-canvas"), size = sheet.locator(".wm-pv-card-size"), note = sheet.locator(".wm-pv-card-note");
  const [solidSide, clearSide, aboveWall] = [[0.25, 0.75], [0.75, 0.75], [0.75, 0.25]];
  await expect.poll(() => shownAt(card, [solidSide, clearSide, aboveWall])).toEqual(["black", "clear", "black"]);
  await expect(size).toHaveText("20 × 10 ft");
  await expect(note).toBeHidden();

  await setMural("scaleX", "-1");
  await expect.poll(() => shownAt(card, [solidSide, clearSide])).toEqual(["clear", "black"]);
  await setMural("scaleX", "");
  await type(heightField(sheet, "wallTop"), "20");
  await expect(size).toHaveText("20 × 20 ft");
  await expect.poll(() => shownAt(card, [aboveWall])).toEqual(["clear"]);
  await type(heightField(sheet, "wallTop"), "");
  await expect(note).toBeVisible();
});

test("the card of a door stands to the top of its doorway", async ({ gmPage, moduleId }) => {
  const wall = await wallWith(gmPage, moduleId, {}, { door: 1 });
  wall.flags["slow-doors"] = { enabled: true, doorTop: 7 };
  await openScene(gmPage, { walls: [wall] });
  const { sheet } = await openWallWindow(gmPage, moduleId);
  await expect(sheet.locator(".wm-pv-card-size")).toHaveText("20 × 7 ft");
});

test("a drag on the card moves the picture, the wheel scales it, and Shift with the wheel turns it", async ({ gmPage, moduleId }) => {
  await openScene(gmPage, { walls: [await wallWith(gmPage, moduleId)] });
  const { sheet, mural } = await openWallWindow(gmPage, moduleId), card = sheet.locator(".wm-pv-card-canvas");
  await card.scrollIntoViewIfNeeded();
  const { x, y, width, height } = await card.boundingBox(), middle = [x + width / 2, y + height / 2], valueOf = async key => Number(await mural(key).evaluate(el => el.value));
  await gmPage.mouse.move(...middle);
  await gmPage.mouse.down();
  await gmPage.mouse.move(middle[0] + 40, middle[1], { steps: 3 });
  await gmPage.mouse.up();
  await expect.poll(() => valueOf("offsetX")).toBeGreaterThan(0.05);
  await gmPage.mouse.wheel(0, -100);
  await expect.poll(async () => [await valueOf("scaleX"), await valueOf("scaleY")]).toEqual([1.05, 1.05]);
  await card.dispatchEvent("wheel", { deltaY: -100, shiftKey: true });
  await expect.poll(() => valueOf("rotation")).toBe(5);
});

test("a picture that spins plays on the card until it is paused", async ({ gmPage, moduleId }) => {
  await openScene(gmPage, { walls: [await wallWith(gmPage, moduleId, { spin: 90 })] });
  const { sheet } = await openWallWindow(gmPage, moduleId), card = sheet.locator(".wm-pv-card-canvas"), play = sheet.locator('[data-wm-pv="play"]');
  await card.scrollIntoViewIfNeeded();
  const changes = async () => { const picture = () => card.evaluate(canvas => canvas.toDataURL()), was = await picture(); await gmPage.waitForTimeout(250); return await picture() !== was; };
  await expect.poll(changes).toBe(true);
  await play.evaluate(el => el.click());
  await expect.poll(changes).toBe(false);
});

test("the card's eye line rises with the selected token", async ({ gmPage, moduleId }) => {
  await openScene(gmPage, { walls: [await wallWith(gmPage, moduleId, { sight: "image" })], tokens: [{ name: "viewer", x: 550, y: 750, sight: { enabled: true, range: 1000 } }] });
  await controlToken(gmPage, "viewer");
  const { sheet } = await openWallWindow(gmPage, moduleId), card = sheet.locator(".wm-pv-card-canvas");
  const raise = elevation => gmPage.evaluate(elevation => canvas.tokens.placeables[0].document.update({ elevation }), elevation);
  await expect.poll(() => eyeRow(card)).not.toBeNull();
  const standing = await eyeRow(card);
  await raise(3);
  await expect.poll(() => eyeRow(card)).toBeLessThan(standing - 0.05);
  await raise(0);
  await expect.poll(() => eyeRow(card)).toBe(standing);
});

test("in the preview window a drag snaps to the wall's middle, Alt drags freely, and the arrows step", async ({ gmPage, moduleId }) => {
  await openScene(gmPage, { walls: [await wallWith(gmPage, moduleId)] });
  const { sheet, mural, setMural } = await openWallWindow(gmPage, moduleId), { canvas } = await openPreview(gmPage, sheet);
  const offset = async () => Number(await mural("offsetX").evaluate(el => el.value));
  const drag = async by => {
    const { x, y, width, height } = await canvas.boundingBox(), middle = [x + width / 2, y + height / 2];
    await gmPage.mouse.move(...middle);
    await gmPage.mouse.down();
    await gmPage.mouse.move(middle[0] + by, middle[1]);
    await gmPage.mouse.up();
  };
  await setMural("offsetX", "0.1");
  const { width } = await canvas.boundingBox();
  await drag(-0.1 * width * 0.9);
  await expect.poll(offset).toBe(0);
  await gmPage.keyboard.down("Alt");
  await drag(4);
  await gmPage.keyboard.up("Alt");
  await expect.poll(offset).toBeGreaterThan(0);
  expect(await offset()).toBeLessThan(0.03);

  await setMural("offsetX", "");
  await canvas.focus();
  await gmPage.keyboard.press("ArrowRight");
  await expect.poll(offset).toBe(0.025);
  await gmPage.keyboard.press("Shift+ArrowRight");
  await expect.poll(offset).toBe(0.275);
  // Panel kit commits a key's step 300 ms later, and throws if the window has closed by then.
  await gmPage.waitForTimeout(400);
});

test("the preview window marks the wall's length, height and eye line, and shows the picture's own colours", async ({ gmPage, moduleId }) => {
  await openScene(gmPage, { walls: [await wallWith(gmPage, moduleId, { baseColor: "#ff0000", baseTransparency: 0 })] });
  const { sheet } = await openWallWindow(gmPage, moduleId), { preview, canvas } = await openPreview(gmPage, sheet);
  await expect(preview.locator(".wm-pv-dims text")).toHaveText(["20 ft", "10 ft", /^Eye/]);
  await expect.poll(() => shownAt(canvas, [[0.7, 0.45]])).toEqual(["black"]);
  await preview.locator('[data-wm-pv="view:mode:image"]').evaluate(el => el.click());
  await expect.poll(() => shownAt(canvas, [[0.7, 0.45]])).toEqual(["picture"]);
});
