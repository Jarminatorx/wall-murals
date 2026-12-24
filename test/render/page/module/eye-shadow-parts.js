const part = name => import(`/scripts/features/eye-shadow/${name}.js`);

/** What the sections about the eye shadow step and read, gathered from its files. */
export async function eyeShadowParts() {
  const [index, attach, debug, drawing, eyes, fog, hiding, plan, instruments, doors, timing] = await Promise.all(["index", "attach", "debug", "drawing", "eyes", "fog", "hiding", "plan", "instruments", "doors", "timing"].map(part));
  const { sprites, isAttached } = attach, { drawing: drawn, forgetDrawing } = drawing;
  const state = {
    get on() { return isAttached(); },
    get active() { return eyes.active(); },
    get failed() { return eyes.hasFailed(); },
    get sprite() { return sprites.mask; },
    get overlay() { return sprites.overlay; },
    get paint() { return sprites.paint; }
  };
  for (const name of ["rt", "ort", "prt", "layout", "key"]) Object.defineProperty(state, name, { get: () => drawn[name] });
  return {
    ...index, state, forgetDrawing, plan: plan.plan, eyeRig: eyes.eyeRig, eyeRigs: eyes.eyeRigs, hidesToken: hiding.hidesToken,
    fog: fog.fog, fogLook: fog.fogLook, told: doors.told, coversDoorSight: doors.coversDoorSight, stats: instruments.stats, clock: instruments.clock,
    eyeDebug: debug.eyeDebug, timeEyeShadow: timing.timeEyeShadow
  };
}
