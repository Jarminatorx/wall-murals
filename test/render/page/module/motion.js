import { start } from "./start.js";

export default async function () {
  const { M, out, check, image, mural, lights, make, lamp, at, flushAll } = await start();
  const far = make("far", { x: 1800, y: 100, dim: 200, elevation: 10 }, { document: { documentName: "AmbientLight", elevation: 10 } });
  M.flush();
  // ---- Sway (as Penumbra's motions: the API writes the flag; each client leans it from its clock) ----
  const api = game.modules.get("penumbra-wall-murals").api;
  mural.update = async changes => {
    for (const [k, v] of Object.entries(changes)) { const ks = k.split("."); let o = mural; for (const x of ks.slice(0, -1)) o = (o[x] ??= {}); o[ks.at(-1)] = v; }
    Hooks.callAll("updateWall", mural, changes);
  };
  await api.motion.start(mural, "sway", { amount: 2, speed: 1, gust: 0 });
  check("sway: started (flag with epoch)", mural.flags["penumbra-wall-murals"].motion.sway.amount === 2 && mural.flags["penumbra-wall-murals"].motion.sway.epoch > 0);
  M.flush();
  check("sway: ticker on", !!M._test.run.stop);
  const e0 = M._test.currentMurals().find(e => e.id === "w1");
  const draws0 = M._test.stats.draws;
  let leans = new Set();
  for (let i = 0; i < 4; i++) {
    await new Promise(r => setTimeout(r, 140));
    M._test.run.last = 0; M._test.swayTick(); M.flush();
    leans.add(e0.mural.sway.toFixed(4));
  }
  check("sway: the lean moves (2 ft at most, a share of the 20 ft wall)", leans.size >= 3 && [...leans].every(v => Math.abs(Number(v)) <= 0.1 + 1e-6), [...leans].join(" "));
  check("sway: the lamp's mask redrawn as it moves", M._test.stats.draws >= draws0 + 3, `${draws0} → ${M._test.stats.draws}`);
  check("sway: lights out of reach untouched", !M._test.stateOf(far)?.swaying);
  await api.motion.stop(mural, "sway");
  M.flush();
  check("sway: stopped, ticker off", !M._test.run.stop && !M._test.currentMurals().find(e => e.id === "w1").sway);

  // ---- 0.10.2: Spin / Drift animate; the sheet's Motion; a door's card stands to Door Top ----
  {
    mural.flags["penumbra-wall-murals"].mural.spin = 30;
    Hooks.callAll("updateWall", mural, { flags: mural.flags }); flushAll();
    const e = M._test.currentMurals().find(x => x.id === "w1");
    check("spin: the mural animates (on the motion ticker)", !!e?.anim && M._test.stateOf(lamp).swaying === true);
    const r0 = e.mural.look.rotation;
    await new Promise(r => setTimeout(r, 120)); M._test.swayTick();
    check("spin: it turns as time passes", Math.abs(M._test.currentMurals().find(x => x.id === "w1").mural.look.rotation - r0) > 0.5);
    delete mural.flags["penumbra-wall-murals"].mural.spin;
    Hooks.callAll("updateWall", mural, { flags: mural.flags }); flushAll();
    // The door's card: Slow Doors' doorway 0–7 ft on a 10 ft wall: the card 7 ft tall, the doorway all of it.
    const { wallOnCard } = await import("/scripts/ui/card/wall.js");
    mods["slow-doors"] = { active: true, api: { doorPieces: () => ({ state: "closed", open: 0, doorway: { bottom: 0, top: 7 }, pieces: [] }) } };
    const cs = wallOnCard({ id: "dd", door: 1, c: [0, 0, 200, 0], flags: { "wall-profile": { top: 10 } } });
    check("door card: stands to Door Top (7 ft), not Wall Top", cs.height === 7 && cs.band && cs.band.from === 0 && cs.band.to === 1, JSON.stringify(cs));
    delete mods["slow-doors"];
    // The sheet's Motion: Speed, Spin, Drift, Direction; Drift dimmed while Tile is off.
    const fm = document.createElement("form"); fm.innerHTML = `<footer class="form-footer"></footer>`; document.body.append(fm);
    Hooks.callAll("renderWallConfig", { document: { id: "mo", c: [0, 0, 100, 0], flags: { "penumbra-wall-murals": { mural: { image }, motion: { sway: { amount: 1, speed: 0.5 } } } } } }, fm);
    const q = n => fm.querySelector(`[name="${n}"]`);
    check("motion: Speed, Spin, Drift, Direction fields", !!q("flags.penumbra-wall-murals.motion.sway.speed") && ["spin", "drift", "driftAngle"].every(k => q(`flags.penumbra-wall-murals.mural.${k}`)));
    check("motion: Drift and Direction dimmed while Tile is off (the kit's followSelect)", [...fm.querySelectorAll(".pwm-fx-drift, .pwm-fx-driftAngle")].length === 2 && [...fm.querySelectorAll(".pwm-fx-drift, .pwm-fx-driftAngle")].every(r => r.classList.contains("pwm-na")));
    const tileSel = q("flags.penumbra-wall-murals.mural.tile");
    check("placement: Tile is off / repeat / mirror", tileSel?.tagName === "SELECT" && [...tileSel.options].map(o => o.value).join() === "off,repeat,mirror");
    tileSel.value = "mirror"; tileSel.dispatchEvent(new Event("change", { bubbles: true }));
    check("motion: Drift follows Tile (mirror)", [...fm.querySelectorAll(".pwm-fx-drift")].every(r => !r.classList.contains("pwm-na")));
    tileSel.value = "off"; tileSel.dispatchEvent(new Event("change", { bubbles: true }));
    check("motion: the kit's Pulse and Swirl rows, Ripple's size, speed and direction", ["pulse", "pulseSpeed", "pulseShape", "swirl", "swirlRadius", "swirlSpeed", "rippleSize", "rippleSpeed", "rippleAngle"].every(k => q(`flags.penumbra-wall-murals.mural.${k}`)));
    check("placement: Scale and Offset take any value (step any)", ["scaleX", "scaleY", "offsetX", "offsetY"].every(k => q(`flags.penumbra-wall-murals.mural.${k}`).step === "any"));
  }
  return out;
}
