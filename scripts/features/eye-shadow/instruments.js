/** Counts for diagnose. */
export const stats = {
  draws: 0, kept: 0, attached: 0, overlayAttached: 0, paintAttached: 0, reattached: 0, drawnAfter: 0, maskRenders: 0, maskWithSprite: 0,
  tokensHidden: 0, doorsHidden: 0, fogCommits: 0, fogApplied: 0, fogDraws: 0, fogHeld: 0, doorSightChanged: 0, doorsAnnounced: 0,
  prerender: 0, edgeRedraws: 0, eyes: 0, blur: 0
};

/** What api.debug.eyeDebug switches. `outline` multiplies the outline's blur for tuning; 0 leaves it as it is. */
export const switches = { mask: true, overlay: true, soft: true, fog: true, outline: 0, pink: false };

/** What api.debug.timeEyeShadow measures, in ms. `force` redraws every frame, or every `every` ms; `sync` counts the GPU's time. */
export const clock = { on: false, force: false, every: 0, sync: false, last: 0, update: [], plan: [], paint: [], visibility: null };

export function timed(list, work) {
  if (!clock.on) return work();
  const start = performance.now();
  try { return work(); }
  finally { clock[list].push(performance.now() - start); }
}

export function timedPaint({ gl }, work) {
  const sync = clock.on && clock.sync;
  if (sync) gl.finish();
  timed("paint", () => {
    work();
    if (sync) gl.finish();
  });
}

export function redrawForced() {
  if (!clock.on || !clock.force) return false;
  const now = performance.now();
  if (clock.every && now - clock.last < clock.every - 1) return false;
  clock.last = now;
  return true;
}
