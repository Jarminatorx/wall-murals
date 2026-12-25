import { errorOnce } from "../core/report.js";

// One listener stands for many features, so a failure in one must not stop the rest.
const guarded = ({ id }, step, run) => (...args) => {
  try { run(...args); }
  catch (err) { errorOnce(`${id}.${step}`, `the ${id} feature failed in "${step}"`, err); }
};

/** Each hook's one listener, which calls the features in list order. */
export function listenersOf(features) {
  const reactions = new Map();
  for (const feature of features) {
    for (const [hook, react] of Object.entries(feature.hooks ?? {})) {
      if (!reactions.has(hook)) reactions.set(hook, []);
      reactions.get(hook).push(guarded(feature, hook, react));
    }
  }
  return new Map([...reactions].map(([hook, reacts]) => [hook, (...args) => { for (const react of reacts) react(...args); }]));
}

/** Every feature registers its settings before any of them runs its `init`. */
export function initFeatures(features) {
  for (const step of ["registerSettings", "init"]) {
    for (const feature of features) if (feature[step]) guarded(feature, step, () => feature[step]())();
  }
}

/** Starts the features in list order. A feature is `{ id, registerSettings, init, hooks }`, the last three as it needs them. */
export function start(features) {
  Hooks.once("init", () => {
    initFeatures(features);
    for (const [hook, listener] of listenersOf(features)) Hooks.on(hook, listener);
  });
}

/** For a window: listens to a hook until `signal` aborts. */
export function onHook(name, listener, signal) {
  const id = Hooks.on(name, listener);
  signal.addEventListener("abort", () => Hooks.off(name, id));
}
