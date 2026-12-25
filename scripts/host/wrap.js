import { MODULE_ID } from "../core/ids.js";
import { errorOnce } from "../core/report.js";

/** `fn(wrapped, ...args)` must call `wrapped`. `consequence` says what the user sees where this Foundry lacks the method. */
export function wrapPath(path, fn, consequence) {
  const method = path.split(".").reduce((owner, key) => owner?.[key], globalThis);
  if (typeof method !== "function") { errorOnce(`wrap.${path}`, `${path} not found; ${consequence}`, new Error(path)); return; }
  libWrapper.register(MODULE_ID, path, fn, "WRAPPER");
}
