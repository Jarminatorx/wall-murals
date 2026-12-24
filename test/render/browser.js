import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";
import { check } from "../support/checks.js";
import { GL_ARGS } from "../support/gl.js";

const require = createRequire(import.meta.url);
export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
export const outDir = path.join(root, "test/out");
// pixi.js's "exports" hide its dist folder.
const pixiFile = path.join(path.dirname(require.resolve("pixi.js")), "../dist/pixi.min.js");

const BLANK = `<!doctype html><html><body><script src="/pixi.js"></script></body></html>`;
const TYPES = { ".webp": "image/webp", ".png": "image/png", ".json": "application/json" };

function serve(route, html, routes) {
  const { pathname } = new URL(route.request().url());
  if (pathname === "/") return route.fulfill({ body: html, contentType: "text/html" });
  if (pathname === "/pixi.js") return route.fulfill({ path: pixiFile, contentType: "text/javascript" });
  if (routes[pathname]) return routes[pathname](route);
  const file = path.join(root, pathname.replace("/modules/penumbra-wall-murals/", "/"));
  if (!fs.existsSync(file)) return route.fulfill({ status: 404, body: "" });
  return route.fulfill({ path: file, contentType: TYPES[path.extname(file)] ?? "text/javascript" });
}

/** Runs the default export of test/render/page/<script> in headless Chromium and returns what it returns. */
export async function runPage(script, { arg, html = BLANK, routes = {}, prepare } = {}) {
  const browser = await chromium.launch({ args: GL_ARGS });
  const errors = [];
  try {
    const page = await browser.newPage();
    page.on("console", m => { if (m.type() === "error") errors.push(m.text()); });
    page.on("pageerror", e => errors.push(e.message));
    await page.route("http://t/**", route => serve(route, html, routes));
    await prepare?.(page);
    await page.goto("http://t/");
    // A string: Vitest rewrites import() in functions, and the page lacks its helper.
    return await page.evaluate(`import("/test/render/page/${script}").then(m => m.default(${JSON.stringify(arg) ?? ""}))`);
  } catch (err) {
    err.message += `\n${errors.join("\n")}`;
    throw err;
  } finally {
    await browser.close();
  }
}

export function reportChecks(checks) {
  for (const { name, ok, detail } of checks) check(name, ok, detail);
}

export function writePicture(name, dataUrl) {
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, `${name}.png`), Buffer.from(dataUrl.split(",")[1], "base64"));
}
