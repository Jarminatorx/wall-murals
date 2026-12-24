import fs from "node:fs";
import path from "node:path";
import { outDir, reportChecks, runPage, writePicture } from "../browser.js";

const html = `<!doctype html><html><body><script src="/pixi.js"></script><script src="/test/render/page/module/foundry-stub.js"></script></body></html>`;

/** Runs test/render/page/module/<name>.js on the stubbed Foundry and reports its checks. */
export async function runModulePage(name) {
  const { checks, shots } = await runPage(`module/${name}.js`, {
    html,
    routes: { "/slow.png": () => {} },   // never answered: an image still loading
    async prepare(page) {
      fs.mkdirSync(outDir, { recursive: true });
      await page.exposeFunction("shootElement", async (selector, picture) => {
        try { await page.locator(selector).first().screenshot({ path: path.join(outDir, `${picture}.png`) }); return true; } catch (err) { return String(err); }
      });
    }
  });
  for (const [picture, url] of Object.entries(shots)) writePicture(picture, url);
  reportChecks(checks);
}
