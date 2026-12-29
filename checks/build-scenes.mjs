// Writes checks/scenes from the check macro with no Foundry: node checks/build-scenes.mjs
// `npm run checks -- --scenes` does the same in a test Foundry, and its files are the better ones: Foundry checks each
// document. Here the macro runs against a stand-in, and blank-documents.json fills in every field that the macro leaves
// out. Its documents come from Slow Doors' and Penumbra's exports out of Foundry 14.371.
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { sourceFiles, stableId } from "../node_modules/foundry-test/src/export.js";
import { testProblems } from "./panel/scripts/steps.js";

const path = url => fileURLToPath(new URL(url, import.meta.url));
const MACRO = path("../test/scenes/murals-check-macro.js"), SCENES = path("scenes/");
const BLANK = JSON.parse(readFileSync(path("blank-documents.json"), "utf8"));

const isObject = value => value !== null && typeof value === "object" && !Array.isArray(value);
const merge = (blank, data) => {
  const out = structuredClone(blank);
  for (const [key, value] of Object.entries(data)) out[key] = isObject(value) && isObject(out[key]) ? merge(out[key], value) : structuredClone(value);
  return out;
};

const KINDS = { Wall: ["walls", BLANK.wall], AmbientLight: ["lights", BLANK.light], Token: ["tokens", BLANK.token], Drawing: ["drawings", BLANK.drawing] };

function filled(type, data) {
  const doc = merge(KINDS[type][1], data);
  // Foundry stores a wall's animation only on a door.
  if (type === "Wall") doc.animation = data.animation ? merge(BLANK.animation, data.animation) : null;
  return doc;
}

/** The test the macro hands to api.build. */
export async function readMacro(source = readFileSync(MACRO, "utf8")) {
  let built = null;
  const problems = [], notify = message => problems.push(message);
  const modules = { get: () => ({ active: true, api: { build: test => { built = test; } } }) };
  const run = new Function("game", "ui", "CONST", `return ${source.slice(source.indexOf("(async"))}`);
  await run({ user: { isGM: true }, modules, paused: false }, { notifications: { warn: notify, error: notify } }, {
    EDGE_SENSE_TYPES: { NONE: 0, NORMAL: 20 }, WALL_MOVEMENT_TYPES: { NONE: 0, NORMAL: 20 }, WALL_DOOR_TYPES: { DOOR: 1 }, WALL_DOOR_STATES: { CLOSED: 0, OPEN: 1 },
    TOKEN_DISPLAY_MODES: { ALWAYS: 50 }, FOG_EXPLORATION_MODES: { DISABLED: 0, INDIVIDUAL: 1 }, DRAWING_FILL_TYPES: { SOLID: 1 }
  });
  if (!built) throw new Error(`the macro built no test: ${problems.join("; ")}`);
  problems.push(...testProblems(built.scenes));
  if (problems.length) throw new Error(problems.join("; "));
  return built;
}

/** A test's folder and scenes as Foundry would store them, each document with the `_key` foundryvtt-cli files it under. */
export async function toDocuments({ test, report = {}, scenes }) {
  const folder = { ...structuredClone(BLANK.folder), name: test, _id: stableId(test) };
  folder._key = `!folders!${folder._id}`;
  const docs = [];
  for (const [order, { key, title, data, make, baseline = [], steps }] of scenes.entries()) {
    const id = stableId(`${test}/${key}`), { backgroundColor, ...fields } = data;
    const doc = merge(BLANK.scene, { ...fields, navigation: false, name: title, folder: folder._id, sort: (order + 1) * 100000 });
    for (const [list] of Object.values(KINDS)) doc[list] = [];
    await make({
      createEmbeddedDocuments(type, list) {
        const [field] = KINDS[type];
        doc[field].push(...list.map(item => filled(type, { _id: stableId(`${id}/${field}/${doc[field].length}/${JSON.stringify(item)}`), ...item })));
      }
    });
    Object.assign(doc, { _id: id, _key: `!scenes!${id}` });
    if (backgroundColor) doc.levels[0].background.color = backgroundColor;
    for (const field of ["levels", ...Object.values(KINDS).map(([list]) => list)]) for (const child of doc[field]) child._key = `!scenes.${field}!${id}.${child._id}`;
    doc.flags["guided-test"] = { checks: structuredClone({ test, key, order, baseline, steps, report }) };
    docs.push({ key, doc });
  }
  return { test, folder, scenes: docs };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const files = sourceFiles(await toDocuments(await readMacro()));
  rmSync(SCENES, { recursive: true, force: true });
  mkdirSync(SCENES, { recursive: true });
  for (const { name, doc } of files) writeFileSync(SCENES + name, `${JSON.stringify(doc, null, 2)}\n`);
  console.log(`${files.length - 1} scenes, ${files.reduce((sum, { doc }) => sum + (doc.flags?.["guided-test"]?.checks.steps.length ?? 0), 0)} checks`);
}
