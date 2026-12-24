import { MODULE_ID } from "../../core/ids.js";
import { isPatternSrc } from "../../core/pattern.js";
import { errorOnce } from "../../core/report.js";
import { openPicture, pixelsWithin } from "../../host/picture.js";
import { freeTextures, prepareTextures } from "./textures.js";

/** Px, the longest side of the copy that the card and sight read. It is the same at every Quality. */
const SMALL_MAX = 192;
/** Each step of a slider drag draws a new pattern. */
const UNUSED_PATTERNS_KEPT = 6;

const copies = new Map();   // "src|max" → { src, max, texture, pixels, error, promise, loadMs, prepMs }
const small = new Map();    // src → { data, w, h } | { error } | Promise
const sizes = new Map();    // src → its own { w, h }
const listeners = [];

/** Runs `listener(src)` once a copy for the shaders is ready, or could not be read. */
export const onImageReady = listener => listeners.push(listener);

/** The copy for the shaders with its longest side at most `max` px, loaded once. Its `texture` is null until then. */
export function imageFor(src, max) {
  const id = `${src}|${max}`;
  let copy = copies.get(id);
  if (!copy) {
    copy = { src, max, texture: null, pixels: null, error: null, promise: null };
    copies.set(id, copy);
    copy.promise = load(id, copy);
  }
  return copy;
}

async function load(id, copy) {
  const { src } = copy, asked = performance.now();
  let img;
  try { img = await openPicture(src); }
  catch (err) {
    copy.error = err.message;
    console.warn(`${MODULE_ID} | image failed to load: ${src}`);
    return;
  }
  // Dropped while it loaded: a texture made now would have no owner to free it.
  if (copies.get(id) !== copy) return;
  const loaded = performance.now();
  sizes.set(src, { w: img.width, h: img.height });
  try { Object.assign(copy, prepareTextures(img, copy.max)); }
  catch (err) {
    copy.error = String(err);
    errorOnce(`image.${src}`, `the image ${src} cannot be read, so its murals cast nothing`, err);
  }
  copy.loadMs = Math.round(loaded - asked);
  copy.prepMs = Math.round(performance.now() - loaded);
  for (const listener of listeners) listener(src);
}

/** imageFor's copy once it has loaded, and until then a loaded one of another size, or null. */
export function readyCopy(src, max) {
  const copy = imageFor(src, max);
  return copy.texture ? copy : [...copies.values()].find(other => other.src === src && other.texture) ?? null;
}

/** Null while the small copy loads and where it failed. `onLoad` runs once a load under way ends. */
export function pixelsFor(src, onLoad) {
  if (!src) return null;
  if (!small.has(src)) {
    const loading = readSmall(src).then(result => { if (small.get(src) === loading) small.set(src, result); });
    small.set(src, loading);
  }
  const known = small.get(src);
  if (!(known instanceof Promise)) return known.data ? known : null;
  if (onLoad) known.then(() => onLoad());
  return null;
}

async function readSmall(src) {
  let img;
  try { img = await openPicture(src); }
  catch (err) { return { error: err.message }; }
  sizes.set(src, { w: img.width, h: img.height });
  try { return pixelsWithin(img, SMALL_MAX); }
  catch (err) {
    errorOnce(`pixels.${src}`, `the image ${src} cannot be read, so its card and its sight are missing`, err);
    return { error: String(err) };
  }
}

/** The picture's full size, or null while it loads; `onLoad` runs once it has. */
export function naturalOf(src, onLoad) {
  if (!src) return null;
  if (!sizes.has(src)) pixelsFor(src, onLoad);
  return sizes.get(src) ?? null;
}

export function imageState(src) {
  if (!src) return "none";
  const known = small.get(src);
  if (!known || known instanceof Promise) return "loading";
  return known.data ? "ok" : "error";
}

function drop(src) {
  small.delete(src);
  for (const [id, copy] of copies) {
    if (copy.src !== src) continue;
    copies.delete(id);
    if (copy.texture) freeTextures(copy.texture);
  }
}

/** Frees every picture but those in `used`, a set of srcs. */
export function keepOnly(used) {
  for (const src of new Set([...copies.values()].map(copy => copy.src))) if (!used.has(src)) drop(src);
}

/** Frees the older patterns that are not in `used`, a set of srcs. */
export function dropOldPatterns(used) {
  const unused = [...new Set([...small.keys(), ...[...copies.values()].map(copy => copy.src)])].filter(src => isPatternSrc(src) && !used.has(src));
  for (const src of unused.slice(0, -UNUSED_PATTERNS_KEPT)) drop(src);
}

/** For diagnose. */
export const imageReport = () => [...copies].map(([src, copy]) => ({ src, loaded: !!copy.texture, error: copy.error, loadMs: copy.loadMs ?? null, prepMs: copy.prepMs ?? null }));

export const _test = { copies };
