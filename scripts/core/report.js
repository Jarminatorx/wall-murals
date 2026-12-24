import { MODULE_ID } from "./ids.js";

const reported = new Map();

/** For paths that run per wall or per frame: logs the first failure of a key and counts the rest. */
export function errorOnce(key, message, err) {
  const known = reported.get(key);
  if (known) { known.count++; return; }
  reported.set(key, { key, message, error: String(err?.stack ?? err), at: new Date().toISOString(), count: 1 });
  console.error(`${MODULE_ID} | ${message}`, err);
}

/** Every failure this session, for diagnose. */
export const failures = () => [...reported.values()].map(failure => ({ ...failure }));
