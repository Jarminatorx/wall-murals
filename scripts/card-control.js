/**
 * Penumbra – Wall Murals: the card controller (0.17.0).
 *
 * One per open Wall config sheet (keyed by the sheet's application), kept across the sheet's re-renders. The sheet's
 * Mural section binds it on every render (`bind`): what the card shows (`opts`), the sheet's field values, and how to
 * set them. The preview window (preview-window.js) works only through it, so the sheet stays the one source of truth:
 * the window keeps no values, and every change it makes goes into the sheet's own fields, as if typed there (the live
 * preview, the status line, revert-on-close and saving are all the sheet's).
 *
 * It also keeps which sheet was used last (`activeControl`): the window follows it unless pinned.
 */

const controls = new Map();   // app -> CardControl
const recent = [];            // CardControls, least recently used first
const watchers = new Set();   // fn(active CardControl | null)

export class CardControl {
  constructor(app) {
    this.app = app;
    this.subs = new Set();
    this.impl = null;
    /** Edits the sheet's section has handled (tests: one per edit, however often the sheet re-rendered). */
    this.edits = 0;
  }
  get doc() { return this.app?.document ?? null; }
  /** Bound to a live section. */
  get alive() { return !!this.impl?.section?.isConnected; }
  /** The sheet's section has rendered (again): it hands over how to read and set it. */
  bind(impl) { this.impl = impl; this.notify("bind"); }
  /** The sheet's mural values, typed as the module reads them. */
  values() { return this.impl?.values() ?? {}; }
  /** The sheet's field for a mural key or a full field name. */
  field(k) { return this.impl?.field(k) ?? null; }
  /** A number field's value, blank = its default. */
  num(k) { return this.impl?.num(k) ?? 0; }
  /** Set mural fields in the sheet (keys → values; "" or null = blank), firing input and change as if typed. */
  set(patch) { this.impl?.setFields(patch); }
  /**
   * Set one sheet field by its name to a raw value (a string, or a boolean for a tick box), firing the same event
   * the window's control fired ("input" or "change").
   */
  setRaw(name, value, type = "change") {
    const el = this.impl?.form?.querySelector(`[name="${name}"]`);
    if (!el) return false;
    if (el.type === "checkbox") el.checked = value === true;
    else el.value = value === null || value === undefined ? "" : String(value);
    el.dispatchEvent(new Event(type, { bubbles: true }));
    return true;
  }
  /** What the card draws now: { opts, size, moving, values } (opts for drawCard, without the sheet's box). */
  opts(now = null) { return this.impl?.opts(now) ?? null; }
  isDoor() { return !!this.impl?.isDoor(); }
  /** Scale's link, Play: the sheet's own buttons hold the state. */
  get linked() { return this.impl?.link?.get() ?? false; }
  set linked(v) { this.impl?.link?.set(!!v); }
  get playing() { return this.impl?.play?.get() ?? true; }
  set playing(v) { this.impl?.play?.set(!!v); }
  /** Reset Placement, through the sheet's own confirm. */
  reset() { return this.impl?.reset(); }
  subscribe(fn) { this.subs.add(fn); return () => this.subs.delete(fn); }
  /** kind: "values" (a field changed or the card was redrawn for an edit), "bind" (re-rendered), "close". */
  notify(kind) { for (const fn of [...this.subs]) { try { fn(kind, this); } catch (err) { console.error(err); } } }
}

/** The controller for a sheet (made on first use). */
export function controlFor(app) {
  let ctl = controls.get(app);
  if (!ctl) { ctl = new CardControl(app); controls.set(app, ctl); }
  return ctl;
}

/** This sheet was used (rendered, clicked, focused): it becomes the one the window follows. */
export function touchControl(ctl) {
  if (!ctl) return;
  const was = activeControl();
  const i = recent.indexOf(ctl);
  if (i >= 0) recent.splice(i, 1);
  recent.push(ctl);
  if (was !== ctl) tell();
}

/** The sheet closed: its controller goes; the window moves to the sheet used before it (or to none). */
export function dropControl(app) {
  const ctl = controls.get(app);
  if (!ctl) return;
  controls.delete(app);
  const was = activeControl();
  const i = recent.indexOf(ctl);
  if (i >= 0) recent.splice(i, 1);
  ctl.notify("close");
  ctl.impl = null;
  ctl.subs.clear();
  if (was === ctl) tell();
}

/** The sheet used last that is still open (its section on the page), or null. */
export function activeControl() {
  for (let i = recent.length - 1; i >= 0; i--) if (recent[i].alive) return recent[i];
  return null;
}

/** Watch which sheet is used last. Returns a function that stops watching. */
export function onActiveControl(fn) { watchers.add(fn); return () => watchers.delete(fn); }

function tell() {
  const ctl = activeControl();
  for (const fn of [...watchers]) { try { fn(ctl); } catch (err) { console.error(err); } }
}

/** For tests. */
export const _test = { controls, recent };
