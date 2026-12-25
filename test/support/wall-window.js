import { setSetting } from "./scene.js";

/** Slow Doors, or else Wall Profile, saves each change of the wall window as it is made. With both off, a value stays in the window until Update Wall. */
export async function saveAsMade(page, on) {
  await setSetting(page, "slow-doors", "liveWallConfig", on);
  await setSetting(page, "wall-profile", "applyImmediately", on);
}

export const closeWindows = page => page.evaluate(() => Promise.all([...foundry.applications.instances.values()].filter(app => app.id === "wm-preview" || app.document?.documentName === "Wall").map(app => app.close())));

/** Opens the first wall's window and returns ways to read and set its fields. */
export async function openWallWindow(page, moduleId) {
  const id = await page.evaluate(async () => {
    const { sheet } = canvas.walls.placeables[0].document;
    await sheet.render({ force: true });
    return sheet.id;
  });
  const sheet = page.locator(`[id="${id}"]`);
  const field = name => sheet.locator(`[name="${name}"]`).first(), mural = key => field(`flags.${moduleId}.mural.${key}`);
  // By event: the row may sit in a folded group, and a file picker is no input to type in.
  const setField = (name, value) => field(name).evaluate((el, value) => {
    el.value = value;
    for (const type of ["input", "change"]) el.dispatchEvent(new Event(type, { bubbles: true }));
  }, value);
  return {
    sheet, field, mural, setField,
    setMural: (key, value) => setField(`flags.${moduleId}.mural.${key}`, value),
    row: key => mural(key).locator("xpath=ancestor-or-self::*[contains(concat(' ', @class, ' '), ' wm-row ')][1]"),
    save: () => page.evaluate(() => canvas.walls.placeables[0].document.sheet.submit()),
    close: () => page.evaluate(() => canvas.walls.placeables[0].document.sheet.close())
  };
}
