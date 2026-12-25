import { readFileSync } from "node:fs";
import { describe, it, expect } from "vitest";
import { findBreaches, growth, readSources } from "../../tools/dependency-rules.mjs";

const recorded = JSON.parse(readFileSync(new URL("./dependency-breaches.json", import.meta.url), "utf8"));

describe("the runtime files and the dependency rules of docs/architecture.md", () => {
  // When a step removes breaches, record the shorter list: node tools/dependency-rules.mjs > test/unit/dependency-breaches.json
  it("has no breach beyond the recorded list", () => {
    expect(growth(findBreaches(readSources()), recorded)).toEqual([]);
  });

  it("reads the entry file", () => {
    expect(Object.keys(readSources())).toContain("murals.js");
  });
});

describe("the rule checker", () => {
  const clean = { layers: [], coreGlobals: [], features: [], moduleIds: {}, wraps: {}, rawFlags: {}, panelKit: [], cycles: [], hooks: {} };
  const breaches = sources => findBreaches({ "core/look.js": "", "host/canvas.js": "", "murals/list.js": "", ...sources });

  it("accepts imports that run downward, and each module's id in its own file", () => {
    expect(breaches({
      "murals.js": 'import "./ui/card.js"; import "./features/eye-shadow/index.js";',
      "ui/card.js": 'import "../../node_modules/panel-kit/components/index.js"; import "../../node_modules/panel-kit/lib/motion.js"; import "../features/eye-shadow/index.js";',
      "features/eye-shadow/index.js": 'import "./fog.js"; import "../../murals/list.js"; const load = () => import("../../host/canvas.js");',
      "features/eye-shadow/fog.js": 'import "../../host/slow-doors.js"; const format = "penumbra-mural-v1", hook = "wallMurals.maskChanged";',
      "core/sway.js": 'import "../../node_modules/panel-kit/lib/motion.js"; import "./look.js";',
      "host/penumbra.js": 'game.modules.get("penumbra"); game.settings.get("penumbra", "general.quality");',
      "host/heights.js": 'game.modules.get("wall-profile");',
      "host/slow-doors.js": 'game.modules.get("slow-doors");',
      "host/hook-table.js": 'Hooks.once("init", () => {});',
      "murals/doors.js": 'Hooks.callAll("wallMurals.glassChanged");',
      "host/wrap.js": 'libWrapper.register(); game.modules.get("lib-wrapper");',
      "host/flags.js": 'export const read = (doc, key) => doc.flags?.[MODULE_ID]?.[key];'
    })).toEqual(clean);
  });

  it("rule 1: an import from a higher layer", () => {
    expect(breaches({ "host/edges.js": 'import "../murals/list.js";' }).layers).toEqual(["host/edges.js -> murals/list.js (host -> murals)"]);
  });

  it("rule 1: a file in a layer imports one that has not moved yet", () => {
    expect(breaches({ "core/ray.js": 'import "../mural-list.js";', "mural-list.js": "" }).layers)
      .toEqual(["core/ray.js -> mural-list.js (core -> root)"]);
  });

  it("rule 2: a host global in core/, and none where a local binding carries the name", () => {
    expect(breaches({ "core/ray.js": "export const cast = (canvas, n) => canvas.width + Math.max(n, PIXI.VERSION) + game.x;" }).coreGlobals)
      .toEqual(["core/ray.js uses PIXI", "core/ray.js uses game"]);
  });

  it("rule 3: one feature imports another", () => {
    expect(breaches({ "features/eye-shadow/fog.js": 'import "../motion.js";', "features/motion.js": "" }).features)
      .toEqual(["features/eye-shadow/fog.js -> features/motion.js"]);
  });

  it("rule 4: another module's id outside its home, in strings and templates, counted per file", () => {
    expect(breaches({
      "features/motion.js": 'game.modules.get("slow-doors"); const key = "penumbra.general.quality", path = `flags.wall-height.${side}`;',
      "host/heights.js": 'game.modules.get("enhanced-wall-height");'
    }).moduleIds).toEqual({ "features/motion.js": 3, "host/heights.js": 1 });
  });

  it("rule 5: libWrapper outside host/wrap.js", () => {
    expect(breaches({ "features/motion.js": "if (globalThis.libWrapper) libWrapper.register();" }).wraps).toEqual({ "features/motion.js": 2 });
  });

  it("rule 6: every form of raw flag access, counted per file", () => {
    expect(breaches({
      "ui/card.js": [
        "const a = doc.flags[MODULE_ID]?.mural;",
        'const b = doc?.flags?.["wall-murals"];',
        "doc.update({ flags: { [MODULE_ID]: { mural: null } } });",
        'doc.getFlag(MODULE_ID, "mural"); doc.setFlag("wall-murals", "mural", {});',
        'const c = `flags.${moduleId}.motion` + "flags.-=wall-murals";'
      ].join("\n")
    }).rawFlags).toEqual({ "ui/card.js": 7 });
  });

  it("rule 7: the panel kit outside its layers, apart from its pure library", () => {
    expect(breaches({ "features/motion.js": 'import "../../node_modules/panel-kit/lib/motion.js"; import "../../node_modules/panel-kit/foundry/render.js";', "core/sway.js": 'import "../../node_modules/panel-kit/components/index.js";' }).panelKit)
      .toEqual(["core/sway.js -> ../node_modules/panel-kit/components/index.js", "features/motion.js -> ../node_modules/panel-kit/foundry/render.js"]);
  });

  it("rule 8: a cycle, however long", () => {
    expect(breaches({
      "host/a.js": 'import "./b.js";',
      "host/b.js": 'import "./c.js";',
      "host/c.js": 'import "./a.js"; import "./canvas.js";'
    }).cycles).toEqual(["host/a.js <-> host/b.js <-> host/c.js"]);
  });

  it("rule 9: a hook listened to outside host/hook-table.js, counted per file", () => {
    expect(breaches({ "features/motion.js": 'const id = Hooks.on("canvasPan", pan); Hooks.off("canvasPan", id); Hooks.callAll("panned");' }).hooks)
      .toEqual({ "features/motion.js": 2 });
  });

  it("refuses a directory that is no layer", () => {
    expect(() => breaches({ "helpers/a.js": "" })).toThrow(/has no layer/);
  });

  it("refuses an import of a missing file", () => {
    expect(() => breaches({ "host/a.js": 'import "./gone.js";' })).toThrow(/no runtime file/);
  });

  it("reports only what grew past the recorded list", () => {
    const found = { ...clean, layers: ["a -> b (host -> ui)"], rawFlags: { "x.js": 3, "y.js": 1 } };
    expect(growth(found, { layers: ["a -> b (host -> ui)"], rawFlags: { "x.js": 2, "y.js": 1 } }))
      .toEqual([expect.stringContaining("x.js has 3 sites, 2 recorded")]);
  });
});
