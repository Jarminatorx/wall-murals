import { test, expect } from "foundry-test";
import { openScene, deleteScenes } from "../support/scene.js";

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
