import { expect, test } from "foundry-test";

const TEST = "Wall Murals – Murals";

const clear = (page) => page.evaluate(async (name) => {
  await Scene.deleteDocuments(game.scenes.filter((s) => s.flags["guided-test"]?.checks?.test === name).map((s) => s.id));
  // Importing the whole compendium puts its scenes' folder in one named for the compendium.
  const names = [name, game.packs.get("wall-murals.check-scenes").title];
  await Folder.deleteDocuments(game.folders.filter((f) => f.type === "Scene" && names.includes(f.name)).map((f) => f.id));
}, TEST);

test.beforeEach(({ gmPage }) => clear(gmPage));
test.afterEach(({ gmPage }) => clear(gmPage));

test("the compendium imports every scene, and viewing one opens its checks", async ({ gmPage }) => {
  // Foundry refuses a scene switch while the first canvas loads, and that load may not have begun yet.
  await gmPage.waitForFunction(() => !canvas.loading && (canvas.ready || !game.scenes.viewed));
  // A world with no scene in view opens an import by itself. A switch before its check is set up leaves the panel on that check.
  await gmPage.evaluate(async () => {
    const hadView = !!game.scenes.viewed;
    await game.packs.get("wall-murals.check-scenes").importAll();
    if (hadView) await game.scenes.find((s) => s.flags["guided-test"]?.checks).view();
  });
  await gmPage.waitForFunction(() => canvas.ready && canvas.scene?.flags["guided-test"]?.checks);
  const panel = gmPage.locator("#guided-test");
  await expect(panel).toHaveCount(1);
  await expect(panel.locator(".gt-where")).toHaveText(/^\d+a\. /);
  await expect(panel.locator(".gt-busy")).toHaveCount(0);

  await gmPage.evaluate(async () => {
    const { viewScene } = await import("/modules/wall-murals/checks/panel/scripts/build.js");
    await viewScene(game.scenes.find((s) => s.flags["guided-test"]?.checks?.key === "pictures"));
  });
  await expect(panel.locator(".gt-results .gt-item")).toHaveCount(52);
  await panel.locator(".gt-go").click();
  await expect(panel.locator(".gt-where")).toHaveText("1a. A picture and its shadow");
  await expect(panel.locator(".gt-heading h2")).toHaveText("A picture casts its shadow");
  await expect(panel.locator(".gt-busy")).toHaveCount(0);
  await expect(gmPage.locator(".notification.error")).toHaveCount(0);
});

test("the settings button lists the tests by module, and choosing one imports and opens it", async ({ gmPage }) => {
  await gmPage.waitForFunction(() => !canvas.loading && (canvas.ready || !game.scenes.viewed));
  await gmPage.evaluate(() => game.settings.sheet.render({ force: true }));
  const settings = gmPage.locator("#settings-config");
  await settings.locator('[data-tab="wall-murals"]').first().click();
  await settings.locator('button[data-key="wall-murals.guided-test"]').click();
  const panel = gmPage.locator("#guided-test");
  await expect(panel.locator(".gt-heading h2")).toHaveText("Test library");
  const murals = panel.locator(".gt-browser section", { has: gmPage.locator("h4", { hasText: "Wall Murals" }) }).locator(".gt-test");
  await murals.click();
  await expect(panel.locator(".window-title")).toHaveText(TEST, { timeout: 20_000 });
  await expect(panel.locator(".gt-where")).toHaveText("1a. A picture and its shadow");
  await expect(panel.locator(".gt-busy")).toHaveCount(0);

  await panel.locator(".gt-picker").click();
  await panel.locator(".gt-menu .gt-show", { hasText: "Test library" }).click();
  await expect(murals).toHaveClass(/current/);
  await murals.click();
  await expect(panel.locator(".gt-results .gt-item")).toHaveCount(52);
  await expect(panel).toHaveCount(1);
  await gmPage.evaluate(() => game.settings.sheet.close());
});
