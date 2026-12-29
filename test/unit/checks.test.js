import { existsSync, readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { testProblems } from "../../checks/panel/scripts/steps.js";
import { readMacro } from "../../checks/build-scenes.mjs";
import { MURAL_FLAGS, readFlag } from "../../scripts/core/flag-schema.js";

const path = url => fileURLToPath(new URL(url, import.meta.url));
const PANEL = path("../../checks/panel/"), MODULE = path("../../node_modules/foundry-test/module/"), SCENES = path("../../checks/scenes/"), ROOT = path("../../");
const LISTS = { Wall: "walls", AmbientLight: "lights", Token: "tokens", Drawing: "drawings" };

const scenes = readdirSync(SCENES).map(file => JSON.parse(readFileSync(SCENES + file, "utf8"))).filter(({ flags }) => flags["guided-test"])
  .map(scene => ({ scene, checks: scene.flags["guided-test"].checks })).sort((a, b) => a.checks.order - b.checks.order);
const actionsOf = ({ baseline, steps }) => [...baseline, ...steps.flatMap(({ setup, press = [] }) => [...setup, ...press.flatMap(({ actions, back }) => [...actions, ...back.actions])])];
const muralKeys = changes => Object.entries(changes).filter(([key]) => key.startsWith("flags.wall-murals.mural.")).map(([key, value]) => [key.split(".").at(-1), value]);

describe("checks/, the guided test Wall Murals ships", () => {
  // A test run takes the newest foundry-test, and the panel here may be an older release.
  const versionIn = dir => readFileSync(`${dir}scripts/version.js`, "utf8");
  it.skipIf(versionIn(PANEL) !== versionIn(MODULE))("holds foundry-test's panel unchanged", () => {
    const files = readdirSync(PANEL, { recursive: true, withFileTypes: true }).filter(file => file.isFile()).map(file => `${file.parentPath.slice(PANEL.length)}/${file.name}`);
    expect(files.length).toBeGreaterThan(5);
    for (const file of files) expect(readFileSync(PANEL + file, "utf8"), file).toBe(readFileSync(MODULE + file, "utf8"));
  });

  it("says for every check what to expect, what passes and what fails", () => {
    expect(new Set(scenes.map(({ checks }) => checks.test))).toEqual(new Set(["Wall Murals – Murals"]));
    expect(testProblems(scenes.map(({ checks }) => checks))).toEqual([]);
  });

  it("holds the macro's own checks: node checks/build-scenes.mjs writes them", async () => {
    const built = await readMacro();
    const own = ({ key, baseline, steps }) => JSON.parse(JSON.stringify({ key, baseline, steps }));
    expect(scenes.map(({ checks }) => own(checks))).toEqual(built.scenes.map(own));
  });

  it("acts only on documents its scene holds", () => {
    for (const { scene, checks } of scenes) for (const { type, id } of actionsOf(checks).filter(action => action.id)) {
      const marks = Object.values(type ? { [type]: LISTS[type] } : LISTS).flatMap(list => scene[list]).map(doc => doc.flags["guided-test"]?.id);
      expect(marks, `${checks.key}: ${type ?? "viewer"} ${id}`).toContain(id);
    }
  });

  it("sets only values that a mural takes, on keys it has", () => {
    for (const { scene, checks } of scenes) {
      const looks = [...scene.walls.flatMap(wall => Object.entries(wall.flags["wall-murals"]?.mural ?? {})), ...actionsOf(checks).filter(({ do: what }) => what === "update").flatMap(({ changes }) => muralKeys(changes))];
      for (const [key, value] of looks) {
        expect(MURAL_FLAGS, `${checks.key}: ${key}`).toHaveProperty(key);
        expect(readFlag(MURAL_FLAGS[key], value), `${checks.key}: ${key}`).toEqual(value);
      }
    }
  });

  it("puts back in its baseline every mural value that a check changes", () => {
    for (const { checks } of scenes) {
      const keysIn = actions => new Set(actions.filter(({ do: what }) => what === "update").flatMap(({ id, changes }) => Object.keys(changes).map(key => `${id} ${key}`)));
      const back = keysIn(checks.baseline);
      expect([...keysIn(actionsOf({ ...checks, baseline: [] }))].filter(key => !back.has(key) && !/slow-doors\.bar(Ratio|Randomness)$/.test(key)), checks.key).toEqual([]);
    }
  });

  it("uses only pictures that ship", () => {
    const pictures = new Set(JSON.stringify(scenes).match(/modules\/wall-murals\/[^"]+/g));
    expect(pictures.size).toBeGreaterThan(5);
    for (const picture of pictures) {
      expect(picture).not.toContain("/test/");
      expect(existsSync(ROOT + picture.replace("modules/wall-murals/", "")), picture).toBe(true);
    }
  });
});
