import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, posix } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";
import { forbidden } from "../../tools/release.mjs";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));

describe("release zip", () => {
  const dir = mkdtempSync(join(tmpdir(), "wall-murals-release-"));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it("refuses tests, package manifests and node_modules other than the panel kit", () => {
    for (const path of ["test/unit/a.test.js", "assets/test/tree.webp", "docs/architecture.md", "tools/release.mjs", "package.json", "package-lock.json", "node_modules/pixi.js/dist/pixi.js", "checks/build.mjs", "checks/scenes/wall-murals-murals.json"]) expect(forbidden(path), path).toBe(true);
    for (const path of ["scripts/murals.js", "assets/stained-glass.webp", "node_modules/panel-kit/components/index.js", "node_modules/panel-kit/package.json", "checks/index.js", "checks/panel/scripts/panel.js"]) expect(forbidden(path), path).toBe(false);
  });

  it("holds every file that the manifest names and the scripts import", () => {
    const out = join(dir, "wall-murals.zip");
    execFileSync(process.execPath, ["tools/release.mjs", out], { cwd: ROOT });
    const entries = new Set(execFileSync("unzip", ["-Z1", out], { encoding: "utf8" }).split("\n").filter(Boolean));
    expect([...entries].filter(forbidden)).toEqual([]);

    const { esmodules, languages, packs } = JSON.parse(execFileSync("unzip", ["-p", out, "module.json"], { encoding: "utf8" }));
    const scripts = readdirSync(join(ROOT, "scripts"), { recursive: true }).filter(path => path.endsWith(".js")).map(path => `scripts/${path}`);
    const imported = scripts.flatMap(path => [...readFileSync(join(ROOT, path), "utf8").matchAll(/\b(?:from|import)\s*\(?\s*["'](\.\.?\/[^"']+)["']/g)].map(([, to]) => posix.join(dirname(path), to)));
    const needed = [...esmodules, ...languages.map(({ path }) => path), ...scripts, ...imported, "assets/stained-glass.webp", "LICENSE", "checks/panel/styles/guided-test.css", ...packs.map(({ path }) => `${path}/CURRENT`)];
    expect(imported).toContain("node_modules/panel-kit/components/index.js");
    expect(needed.filter(path => !entries.has(path))).toEqual([]);
  });
});
