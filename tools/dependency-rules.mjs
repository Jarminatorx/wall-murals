import { readdirSync, readFileSync } from "node:fs";
import { posix } from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "acorn";
import { analyze } from "eslint-scope";

const LAYERS = ["core", "host", "murals", "features", "ui", "root"];

const MODULE = "wall-murals";
const MODULE_NAMES = new Set(["MODULE_ID", "moduleId"]);
const MODULE_HOMES = {
  "penumbra": "host/penumbra.js",
  "wall-profile": "host/heights.js",
  "slow-doors": "host/slow-doors.js",
  "lib-wrapper": "host/wrap.js",
  "wall-height": null,
  "enhanced-wall-height": null
};
const WRAP_HOME = "host/wrap.js";
const FLAG_HOME = "host/flags.js";
const HOOK_HOME = "host/hook-table.js";
const KIT = "../node_modules/panel-kit/";
const KIT_LIB = `${KIT}lib/`;

export const RULES = {
  layers: "1. A file imports only from its own layer or a lower one.",
  coreGlobals: "2. core/ references no host global.",
  features: "3. Features never import each other.",
  moduleIds: "4. Another module's id appears only in its file under host/.",
  wraps: `5. libWrapper appears only in ${WRAP_HOME}.`,
  rawFlags: `6. Raw flag paths appear only in ${FLAG_HOME}.`,
  panelKit: "7. The panel kit's components and its window host are imported only under ui/, and its foundry/ only under host/. Its lib/ is pure.",
  cycles: "8. No import cycles.",
  hooks: `9. Only ${HOOK_HOME} listens to a hook.`
};

// Present in Node and in browsers alike, so a file that uses them still loads in a unit test.
const RUNTIME_GLOBALS = new Set([
  "Array", "ArrayBuffer", "Boolean", "Date", "Error", "Float32Array", "Float64Array", "Infinity", "Int32Array", "JSON",
  "Map", "Math", "NaN", "Number", "Object", "Promise", "RegExp", "Set", "String", "Symbol", "TypeError", "Uint8Array",
  "Uint8ClampedArray", "WeakMap", "WeakSet", "clearTimeout", "console", "isFinite", "isNaN", "parseFloat", "parseInt",
  "setTimeout", "undefined"
]);

const FLAG_PATH = /flags\??\.(?:-=)?(?:wall-murals|\$\{(?:MODULE_ID|moduleId)\})/g;
const HOOK_CALLS = new Set(["on", "once", "off"]);
const FLAG_CALLS = new Set(["getFlag", "setFlag", "unsetFlag"]);
// Longest first, so "enhanced-wall-height" is not read as "wall-height".
const MODULE_IDS = new RegExp(`(?<![\\w-])(?:${Object.keys(MODULE_HOMES).sort((a, b) => b.length - a.length).join("|")})(?![\\w-])`, "g");

function layerOf(path) {
  if (!path.includes("/")) return "root";
  const top = path.split("/")[0];
  if (!LAYERS.includes(top)) throw new Error(`${path} has no layer: move it under a layer directory`);
  return top;
}

const featureOf = path => path.split("/")[1].replace(/\.js$/, "");

function* nodesOf(value) {
  if (Array.isArray(value)) {
    for (const item of value) yield* nodesOf(item);
  } else if (value && typeof value.type === "string") {
    yield value;
    for (const child of Object.values(value)) if (child && typeof child === "object") yield* nodesOf(child);
  }
}

const isModuleId = node => (node?.type === "Identifier" && MODULE_NAMES.has(node.name)) || (node?.type === "Literal" && node.value === MODULE);

function templateText(node) {
  return node.quasis.map((quasi, i) => {
    const hole = node.expressions[i];
    return quasi.value.cooked + (hole ? `\${${hole.type === "Identifier" ? hole.name : ""}}` : "");
  }).join("");
}

function textOf(node) {
  if (node.type === "TemplateLiteral") return templateText(node);
  return node.type === "Literal" && typeof node.value === "string" ? node.value : "";
}

function flagSites(node) {
  switch (node.type) {
    case "MemberExpression":
      return node.computed && isModuleId(node.property) ? 1 : 0;
    case "Property":
      return node.computed && isModuleId(node.key) ? 1 : 0;
    case "CallExpression":
      return node.callee.type === "MemberExpression" && FLAG_CALLS.has(node.callee.property.name) && isModuleId(node.arguments[0]) ? 1 : 0;
    default:
      return [...textOf(node).matchAll(FLAG_PATH)].length;
  }
}

const isHookCall = ({ type, callee }) => type === "CallExpression" && callee.type === "MemberExpression" && callee.object.name === "Hooks" && HOOK_CALLS.has(callee.property.name);

function importSource(node) {
  if (node.type === "ImportDeclaration" || node.type === "ExportAllDeclaration" || node.type === "ExportNamedDeclaration") return node.source?.value;
  if (node.type === "ImportExpression" && node.source.type === "Literal") return node.source.value;
  return undefined;
}

function scan(source) {
  const ast = parse(source, { ecmaVersion: "latest", sourceType: "module", ranges: true });
  const found = { imports: new Set(), flags: 0, wraps: 0, hooks: 0, moduleIds: [] }, importPaths = new Set();
  for (const node of nodesOf(ast)) {
    const from = importSource(node);
    if (from) {
      found.imports.add(from);
      importPaths.add(node.source);
      continue;
    }
    if (importPaths.has(node)) continue;
    found.flags += flagSites(node);
    found.hooks += isHookCall(node) ? 1 : 0;
    found.wraps += node.type === "Identifier" && node.name === "libWrapper" ? 1 : 0;
    found.moduleIds.push(...[...textOf(node).matchAll(MODULE_IDS)].map(([id]) => id));
  }
  const free = analyze(ast, { ecmaVersion: 2022, sourceType: "module" }).globalScope.through.map(ref => ref.identifier.name);
  found.globals = [...new Set(free)].filter(name => !RUNTIME_GLOBALS.has(name)).sort();
  return found;
}

function resolve(from, specifier, known) {
  const target = posix.normalize(posix.join(posix.dirname(from), specifier));
  if (!known.has(target) && !target.startsWith(KIT)) throw new Error(`${from} imports ${specifier}, which is no runtime file`);
  return target;
}

function cyclesIn(graph) {
  const index = new Map(), low = new Map(), stack = [], cycles = [];
  const visit = file => {
    index.set(file, index.size);
    low.set(file, index.get(file));
    stack.push(file);
    for (const next of graph.get(file)) {
      if (!index.has(next)) {
        visit(next);
        low.set(file, Math.min(low.get(file), low.get(next)));
      } else if (stack.includes(next)) {
        low.set(file, Math.min(low.get(file), index.get(next)));
      }
    }
    if (low.get(file) !== index.get(file)) return;
    const members = stack.splice(stack.indexOf(file));
    if (members.length > 1 || graph.get(file).has(file)) cycles.push(members.sort().join(" <-> "));
  };
  for (const file of graph.keys()) if (!index.has(file)) visit(file);
  return cycles.sort();
}

function recordImport(breaches, file, target) {
  const layer = layerOf(file), targetLayer = layerOf(target);
  const edge = `${file} -> ${target}`;
  if (LAYERS.indexOf(targetLayer) > LAYERS.indexOf(layer)) breaches.layers.push(`${edge} (${layer} -> ${targetLayer})`);
  if (layer === "features" && targetLayer === "features" && featureOf(file) !== featureOf(target)) breaches.features.push(edge);
}

const mayImportKit = (layer, target) =>
  [KIT_LIB, ...({ host: [`${KIT}foundry/`], ui: [`${KIT}components/`, `${KIT}host/`] }[layer] ?? [])].some(part => target.startsWith(part));

function recordSites(breaches, file, found) {
  if (layerOf(file) === "core") breaches.coreGlobals.push(...found.globals.map(name => `${file} uses ${name}`));
  const strays = found.moduleIds.filter(id => MODULE_HOMES[id] !== file).length;
  if (strays) breaches.moduleIds[file] = strays;
  if (found.wraps && file !== WRAP_HOME) breaches.wraps[file] = found.wraps;
  if (found.hooks && file !== HOOK_HOME) breaches.hooks[file] = found.hooks;
  if (found.flags && file !== FLAG_HOME) breaches.rawFlags[file] = found.flags;
}

/** The breaches of each rule in `sources`, a map from a path under the module's source root to the file's text. */
export function findBreaches(sources) {
  const known = new Set(Object.keys(sources));
  const breaches = { layers: [], coreGlobals: [], features: [], moduleIds: {}, wraps: {}, rawFlags: {}, panelKit: [], cycles: [], hooks: {} };
  const graph = new Map();

  for (const file of [...known].sort()) {
    const found = scan(sources[file]);
    const targets = [...found.imports].sort().map(specifier => resolve(file, specifier, known));
    const [kit, own] = [targets.filter(target => target.startsWith(KIT)), targets.filter(target => !target.startsWith(KIT))];
    for (const target of own) recordImport(breaches, file, target);
    breaches.panelKit.push(...kit.filter(target => !mayImportKit(layerOf(file), target)).map(target => `${file} -> ${target}`));
    graph.set(file, new Set(own));
    recordSites(breaches, file, found);
  }

  breaches.cycles = cyclesIn(graph);
  return breaches;
}

const newEntries = (rule, list, was = []) => list.filter(breach => !was.includes(breach)).map(breach => `${RULES[rule]} ${breach}`);

const grownCounts = (rule, counts, was = {}) => Object.entries(counts)
  .filter(([file, sites]) => sites > (was[file] ?? 0))
  .map(([file, sites]) => `${RULES[rule]} ${file} has ${sites} sites, ${was[file] ?? 0} recorded`);

/** The breaches in `found` that `recorded` lacks: a new entry, or a file with more sites than its recorded count. */
export function growth(found, recorded) {
  return Object.entries(found).flatMap(([rule, value]) =>
    (Array.isArray(value) ? newEntries(rule, value, recorded[rule]) : grownCounts(rule, value, recorded[rule])));
}

/** The module's runtime files, keyed by their path under scripts/. */
export function readSources(root = fileURLToPath(new URL("../scripts/", import.meta.url))) {
  const names = readdirSync(root, { recursive: true }).map(name => name.split("\\").join("/")).filter(name => name.endsWith(".js"));
  return Object.fromEntries(names.map(name => [name, readFileSync(posix.join(root, name), "utf8")]));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  console.log(JSON.stringify(findBreaches(readSources()), null, 2));
}
