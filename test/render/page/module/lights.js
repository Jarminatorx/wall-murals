import { start } from "./start.js";

export default async function () {
  const { M, out, check, image, walls, wallDoc, mural, P, lights, make, lamp, at, flushAll } = await start();
  check("api", !!game.modules.get("penumbra-wall-murals").api?.diagnose);
  const st = M._test.stateOf(lamp);
  check("lamp: mask on, handed to Penumbra", st?.on && !!st.rt && window.__shadeOf(lamp)?.texture === st.rt);
  check("lamp: rig", M.rigFor(lamp).z === 15 * 20 && M.rigFor(lamp).floor === 0);
  // 0.15.0: masks are drawn before Penumbra's soft shadows compose them (LOW + 1): ours at LOW + 2 (a moving light flickered).
  { let l = canvas.app.ticker._head?.next, pr = null; while (l) { if (l.fn === M.flush) pr = l.priority; l = l.next; }
    check("ticker: masks drawn at LOW + 2, before Penumbra's soft shadows (LOW + 1)", pr === PIXI.UPDATE_PRIORITY.LOW + 2, pr); }
  check("lamp: shadow behind the opaque part", at(lamp, 560, 540)[0] < 10, at(lamp, 560, 540));
  check("lamp: light through the clear quarter", at(lamp, 330, 540)[0] > 245, at(lamp, 330, 540));
  check("lamp: lit in front", at(lamp, 500, 450)[0] > 245);

  // Unchanged: kept, not redrawn.
  const draws = M._test.stats.draws;
  lamp.initialize({ ...lamp.data }); M.flush();
  check("unchanged: kept", M._test.stats.draws === draws && M._test.stats.kept > 0);

  // Lights that don't get a mask.
  const far = make("far", { x: 1800, y: 100, dim: 200, elevation: 10 }, { document: { documentName: "AmbientLight", elevation: 10 } });
  const wallless = make("wallless", { x: 500, y: 300, dim: 800, elevation: 10, walls: false });
  M.flush();
  for (const [n, s] of [["out of reach", far], ["walls off", wallless]]) {
    check(`${n}: no mask`, !window.__shadeOf(s) && !M._test.stateOf(s)?.rt);
  }

  const floorLamp = make("floor", { x: 500, y: 300, dim: 800 }, { document: { documentName: "AmbientLight", elevation: 0 } });
  check("on the floor: Height of lights on the floor (default 10)", M.rigFor(floorLamp).z === 10 * 20);

  // A directional light: parallel, its mask over the scene's murals.
  const sun = { document: { documentName: "AmbientLight", elevation: 0 }, reading: { type: "directional", z: null, direction: { toLight: 270, altitude: 45 } } };
  const dir = make("dir", { x: 1000, y: -3000, dim: 6000 }, sun);
  M.flush();
  check("directional: parallel rig, mask on", M.rigFor(dir).kind === "directional" && !!window.__shadeOf(dir));
  // 10 ft at 45°: a 10 ft (200 px) shadow to the south.
  check("directional: shadow 10 ft long", at(dir, 560, 650)[0] < 10 && at(dir, 560, 720)[0] > 245, `${at(dir, 560, 650)} ${at(dir, 560, 720)}`);
  // Penumbra's bulb softens the mural's shadow as it does the walls'.
  const hardAt = at(dir, 560, 700)[0];
  sun.reading.bulb = { deg: 4 };
  lamp.object.reading = { bulb: { px: 100 } };
  check("bulb: a directional light's angle (tan of 4°)", Math.abs(M.rigFor(dir).bulb - Math.tan(4 * Math.PI / 180)) < 1e-9);
  check("bulb: a lamp's radius in px", M.rigFor(lamp).bulb === 100);
  game.modules.get("penumbra-wall-murals").api.refresh();
  for (let i = 0; i < 12; i++) M.flush();   // past the 4 ms budget a light waits for the next flush
  const softAt = at(dir, 560, 700)[0];
  check("bulb: the shadow's edge goes soft (its middle half lit), its heart and the light beyond as before", softAt > 60 && softAt < 200 && at(dir, 560, 640)[0] < 10 && at(dir, 560, 740)[0] > 245, `hard ${hardAt} soft ${softAt} ${at(dir, 560, 640)} ${at(dir, 560, 740)}`);
  check("bulb: the image has its blurred copies", !!M._test.currentMurals().find(e => e.id === "w1")?.texture.penumbraBlur?.texture);
  delete sun.reading.bulb;
  delete lamp.object.reading;
  game.modules.get("penumbra-wall-murals").api.refresh();
  check("bulb gone: hard again", at(dir, 560, 700)[0] === hardAt, `${at(dir, 560, 700)[0]} ${hardAt}`);

  // The wall moves away: masks go.
  mural.c = [1500, 1400, 1600, 1400];
  Hooks.callAll("updateWall", mural, { c: mural.c });
  M.flush();
  check("wall moved away: lamp's mask off", !window.__shadeOf(lamp));
  mural.c = [300, 500, 700, 500];
  Hooks.callAll("updateWall", mural, { c: mural.c });
  M.flush();
  check("wall back: lamp's mask on", !!window.__shadeOf(lamp));

  // A missing image: an error, no mural.
  const bad = wallDoc("w2", [300, 600, 700, 600], { "penumbra-wall-murals": { mural: { image: "http://t/missing.png" } } });
  walls.push({ document: bad });
  Hooks.callAll("createWall", bad);
  M.flush();
  await Promise.all([...M._test.images.values()].map(e => e.promise));
  check("missing image: an error, skipped", [...M._test.images.values()].find(e => e.src === "http://t/missing.png")?.error && !M._test.currentMurals().some(e => e.id === "w2"));
  // No top of its own: the world's Mural height.
  check("no top: world height (0.9.0: the mural's own Height is gone; default 20)", M.wallHeights(bad).top === 20 && M.wallHeights({ flags: { "penumbra-wall-murals": { mural: { image: "x", height: 4 } } } }).top === 20);

  // ---- Quality ----
  window.__quality = 1;
  Hooks.callAll("penumbraQuality", 1);
  M.flush();
  await new Promise(r => setTimeout(r, 60)); M.flush();
  const q1 = M._test.stateOf(lamp);
  check("quality 1: coarser masks (4 px texels at least)", q1.layout.texel >= 4, q1.layout.texel);
  check("quality 1: a 256 px image copy", [...M._test.images.values()].some(e => e.src === image && e.max === 256));
  window.__quality = 5;
  Hooks.callAll("penumbraQuality", 5);
  M.flush(); await new Promise(r => setTimeout(r, 60)); M.flush();
  check("quality 5: finest masks", M._test.stateOf(lamp).layout.texel <= 2, M._test.stateOf(lamp).layout.texel);
  window.__quality = 3;
  Hooks.callAll("penumbraQuality", 3); M.flush();

  // ---- 0.8.0: turning to face the light, height from the image, the cost guard, copy / paste ----
  {
    const card = wallDoc("f1", [1100, 700, 1300, 700], { "penumbra-wall-murals": { mural: { image, blend: 2 } }, "wall-profile": { bottom: 0, top: 10 } });
    walls.push({ document: card });
    Hooks.callAll("createWall", card);
    const side = make("side", { x: 1700, y: 700, dim: 900, elevation: 15 }, { document: { documentName: "AmbientLight", elevation: 15 } });
    flushAll();
    check("face off: a lamp edge on to the card, no shadow behind it", at(side, 1000, 700)[0] > 245, at(side, 1000, 700));
    card.flags["penumbra-wall-murals"].mural.face = true;
    Hooks.callAll("updateWall", card, { flags: card.flags }); flushAll();
    check("face on: turned to the lamp, its shadow behind it", at(side, 1000, 700)[0] < 30, at(side, 1000, 700));
    const e = () => M._test.currentMurals().find(x => x.id === "f1");
    check("face: the wall itself stays as it is (each light turns its own copy)", e().face === true && e().mural.ay === 700 && e().mural.by === 700);
    // Height from the image: the mock image is 2 : 1, the card 200 px (10 ft) long: 5 ft tall, whatever its wall's top.
    card.flags["penumbra-wall-murals"].mural.heightFromImage = true;
    card.update = () => {};
    Hooks.callAll("updateWall", card, { flags: card.flags }); flushAll();
    check("height from image: 10 ft long, a 2 : 1 image, 5 ft tall", Math.abs(e().mural.top - 100) < 1e-6 && e().mural.bottom === 0, e().mural.top);
    // The cost guard (0.9.0): always full Quality; while changing, at most one draw per motionMs, the last one later.
    M._test.pacing.on = true;
    game.modules.get("penumbra-wall-murals").api.refresh(); flushAll();   // earlier steps settled first: the baseline is this test's own change only
    await new Promise(r => setTimeout(r, 120));
    const st = M._test.stateOf(side), draws0 = M._test.stats.draws, paced0 = M._test.stats.paced;
    side.data.x = 1690; game.modules.get("penumbra-wall-murals").api.refresh(); flushAll();
    side.data.x = 1680; game.modules.get("penumbra-wall-murals").api.refresh(); flushAll();
    check("cost guard: a second change within motionMs waits (paced), drawn once", M._test.stats.draws === draws0 + 1 && M._test.stats.paced > paced0, `${M._test.stats.draws - draws0} ${M._test.stats.paced - paced0}`);
    await new Promise(r => setTimeout(r, 160)); flushAll();
    check("cost guard: the last change drawn a moment later, at full Quality", M._test.stats.draws === draws0 + 2, `${M._test.stats.draws - draws0}`);
    M._test.pacing.on = false;
  }

  // ---- 0.11.0: placement after Slow Doors, the Penumbra hook, culling, the moving card, glassChanged ----
  {
    // 0.13.1 (the user): at the bottom of the wall's sections, under its heights, below Slow Doors, door or not.
    const sdForm = document.createElement("form");
    sdForm.innerHTML = `<fieldset class="core-restrictions"><select name="light"><option value="0">None</option><option value="20" selected>Normal</option></select></fieldset><fieldset class="core-door"><select name="door"><option value="0" selected>None</option><option value="1">Door</option></select></fieldset><fieldset class="wh"><input name="flags.wall-profile.top"><input name="flags.wall-profile.bottom"></fieldset><fieldset class="core-anim"><select name="animation.type"></select></fieldset><fieldset class="slow-doors-config-fieldset sd-section" hidden><legend>Slow Doors</legend></fieldset><fieldset class="tagger"></fieldset><footer class="form-footer"></footer>`;
    document.body.append(sdForm);
    Hooks.callAll("renderWallConfig", { document: { id: "sdw", door: 0, c: [0, 0, 100, 0], flags: {} } }, sdForm);
    const sec = sdForm.querySelector("fieldset.pwm-mural");
    check("place: Door Type None, still below Slow Doors' (hidden) section", sec?.previousElementSibling?.classList.contains("slow-doors-config-fieldset"), sec?.previousElementSibling?.className);
    const doorSel = sdForm.querySelector('select[name="door"]');
    doorSel.value = "1"; doorSel.dispatchEvent(new Event("change", { bubbles: true }));
    check("place: a door, the same place", sec.previousElementSibling?.classList.contains("slow-doors-config-fieldset"));
    // Slow Doors reorders (its section moved to the end, below ours): ours follows it back to the bottom.
    sdForm.querySelector(".tagger").before(sdForm.querySelector(".slow-doors-config-fieldset"));
    sdForm.querySelector(".tagger").after(sdForm.querySelector(".slow-doors-config-fieldset"));
    await new Promise(r => setTimeout(r, 20));
    check("place: Slow Doors moves, ours follows below it", sec.previousElementSibling?.classList.contains("slow-doors-config-fieldset"), sec.previousElementSibling?.className);
    const P = (await import("/scripts/wall-sheet.js"))._test.placeSection;
    sdForm.querySelector(".slow-doors-config-fieldset").remove();
    check("place: without Slow Doors, after core's Door Animation", P(sdForm, sec) === "door-animation" && sec.previousElementSibling?.classList.contains("core-anim"));
    sdForm.querySelector(".core-anim").remove();
    check("place: no door animation, under the heights", P(sdForm, sec) === "heights" && sec.previousElementSibling?.classList.contains("wh"));
    sdForm.querySelector(".wh").remove(); sdForm.querySelector(".core-door").remove();
    check("place: a plain wall, after the restrictions", P(sdForm, sec) === "restrictions" && sec.previousElementSibling?.classList.contains("core-restrictions"));
    check("sheet: a new wall's mural starts off", sec.querySelector(".pwm-legend-toggle").checked === false && sec.classList.contains("pwm-off"));
    // 0.13.3: ticking Mural on a wall with no image fills the slot with the default stained glass.
    {
      const en = sec.querySelector(".pwm-legend-toggle"), im = sec.querySelector('[name="flags.penumbra-wall-murals.mural.image"]');
      en.checked = true; en.dispatchEvent(new Event("change", { bubbles: true }));
      check("sheet: ticking Mural with no image puts the default stained glass in", im?.value === "modules/penumbra-wall-murals/assets/stained-glass.webp", im?.value);
      im.value = "x.webp"; en.checked = false; en.dispatchEvent(new Event("change", { bubbles: true }));
      en.checked = true; en.dispatchEvent(new Event("change", { bubbles: true }));
      check("sheet: an image already there stays", im.value === "x.webp");
      im.value = ""; en.checked = false; en.dispatchEvent(new Event("change", { bubbles: true }));
    }
    sdForm.remove();

    // The Penumbra hook: the mask, its world rect and format; the hook fires when a light's mask is drawn.
    let told = 0;
    const onMask = () => told++;
    Hooks.on("penumbraWallMurals.maskChanged", onMask);
    const api = game.modules.get("penumbra-wall-murals").api;
    const m = api.shadowMaskFor(lamp);
    check("hook: shadowMaskFor gives the mask, its world rect and format", m && m.texture === M._test.stateOf(lamp).rt && m.rect.length === 4 && m.format === "penumbra-mural-v1", JSON.stringify(m && { r: Array.from(m.rect), f: m.format }));
    check("hook: no mask, null", api.shadowMaskFor({}) === null);
    mural.flags["penumbra-wall-murals"].mural.alphaGain = 0.4;
    Hooks.callAll("updateWall", mural, { flags: mural.flags }); flushAll();
    check("hook: maskChanged fires when a light's mask is drawn again", told > 0, told);
    delete mural.flags["penumbra-wall-murals"].mural.alphaGain;
    Hooks.callAll("updateWall", mural, { flags: mural.flags }); flushAll();
    Hooks.off("penumbraWallMurals.maskChanged", onMask);

    // Culling: an animated mural redraws only the lights whose shadows are on screen.
    const realApp = canvas.app;
    canvas.stage = { scale: { x: 1 }, pivot: { x: 500, y: 500 } };
    const viewApp = { ...realApp, renderer: { screen: { width: 400, height: 400 } } };
    canvas.app = viewApp;
    const v = M._test.viewRect();
    check("cull: the view in world px", v && Math.abs(v[0] - 260) < 1e-6 && Math.abs(v[2] - 480) < 1e-6, v);
    canvas.app = realApp;
    mural.flags["penumbra-wall-murals"].mural.spin = 20;
    Hooks.callAll("updateWall", mural, { flags: mural.flags }); flushAll();
    canvas.app = viewApp;
    canvas.stage.pivot = { x: 50000, y: 50000 };
    const c0 = M._test.stats.culled;
    M._test.run.last = 0; M._test.swayTick();
    check("cull: lights out of view skipped", M._test.stats.culled > c0, M._test.stats.culled - c0);
    canvas.stage.pivot = { x: 500, y: 500 };
    const c1 = M._test.stats.culled;
    M._test.run.last = 0; M._test.swayTick();
    check("cull: in view, redrawn", M._test.stats.culled === c1);
    // 0.17.1: a directional light's mask covers the view (snapped), not the scene; a pan draws it again.
    {
      const dirSrc = canvas.effects.lightSources.get("dir");
      canvas.app = { ...realApp, renderer: Object.create(realApp.renderer, { screen: { value: { width: 400, height: 400 } } }) };
      Hooks.callAll("canvasPan"); flushAll();
      const st = M._test.stateOf(dirSrc), r0 = st?.layout?.rect;
      check("directional: the mask within the view (snapped), not the whole scene", st?.on && r0[0] >= 256 && r0[0] + r0[2] <= 768 && r0[1] + r0[3] <= 768, String(r0));
      canvas.stage.pivot = { x: 505, y: 495 };   // within one snap step (64 px here)
      Hooks.callAll("canvasPan"); flushAll();
      check("directional: a small pan keeps the mask", String(M._test.stateOf(dirSrc).layout.rect) === String(r0), `${M._test.stateOf(dirSrc).layout.rect} ${M._test.viewRect(0.15)}`);
      canvas.stage.pivot = { x: 1800, y: 1300 };
      Hooks.callAll("canvasPan"); flushAll();
      check("directional: panned away from the murals, off", !M._test.stateOf(dirSrc).on);
      canvas.stage.pivot = { x: 500, y: 500 };
      Hooks.callAll("canvasPan"); flushAll();
      check("directional: back, on again", M._test.stateOf(dirSrc).on && String(M._test.stateOf(dirSrc).layout.rect) === String(r0));
      canvas.app = viewApp;
    }
    canvas.app = realApp; delete canvas.stage;
    delete mural.flags["penumbra-wall-murals"].mural.spin;
    Hooks.callAll("updateWall", mural, { flags: mural.flags }); flushAll();

    // The moving card: with Spin set, it changes from frame to frame; the film button pauses it.
    const mf = document.createElement("form");
    mf.innerHTML = `<footer class="form-footer"></footer>`;
    document.body.append(mf);
    const mdoc = { id: "mv", c: [0, 0, 200, 0], flags: { "penumbra-wall-murals": { mural: { image, spin: 90, blend: 3 } } } };
    Hooks.callAll("renderWallConfig", { document: mdoc }, mf);
    // 0.22.0: the kit's card plays only while it's in view.
    // (0.36.0: the card itself, as the Pattern group sits above it now.)
    (mf.querySelector(".pwm-pv-card-canvas") ?? mf).scrollIntoView();
    await new Promise(r => setTimeout(r, 80));
    const cv = mf.querySelector(".pwm-pv-card-canvas"), snap = () => cv.getContext("2d").getImageData(0, 0, cv.width, cv.height).data.join();
    const a = snap(); await new Promise(r => setTimeout(r, 250)); const b = snap();
    check("card: Spin plays on the card", a !== b && !mf.querySelector('[data-pwm-pv="play"]').hidden);
    mf.querySelector('[data-pwm-pv="play"]').click();
    // 0.22.0: the still card is drawn on the next frame.
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    const c = snap(); await new Promise(r => setTimeout(r, 250));
    check("card: paused, still", c === snap());
    Hooks.callAll("closeWallConfig", null);
    mf.remove();
  }

  // ---- 0.8.1: levels, by core's own rule ----
  {
    const onLevel = M._test.onLevel, L1 = { id: "L1" }, L2 = { id: "L2" };
    check("levels: no levels listed, every level", onLevel({ levels: [] }, L1) && onLevel({}, L2));
    check("levels: listed levels only (array or Set)", onLevel({ levels: ["L1"] }, L1) && !onLevel({ levels: new Set(["L1"]) }, L2));
    check("levels: core's own test first", onLevel({ levels: ["L1"], includedInLevel: l => l.id === "L2" }, L2) && !onLevel({ includedInLevel: () => false }, L1));
    check("levels: no level known, every mural", onLevel({ levels: ["L1"] }, null));
    // The lamp on level 1, the main mural on level 2 only: no shadow; back on every level: the shadow.
    // No shadow: the mask off (no murals for this light) or clear there.
    const shade = () => (M._test.stateOf(lamp).on ? at(lamp, 500, 560)[0] : 255);
    const before = shade();
    lamp.level = L1; mural.levels = ["L2"];
    Hooks.callAll("updateWall", mural, { levels: mural.levels }); flushAll();
    check("levels: a mural on another level casts nothing for this light", shade() > 245 && before < 60, `${before} → ${shade()}`);
    mural.levels = ["L1"];
    Hooks.callAll("updateWall", mural, { levels: mural.levels }); flushAll();
    check("levels: on the light's level, it casts", shade() < 60, shade());
    // A light on every level follows the level viewed.
    delete lamp.level; mural.levels = ["L2"]; canvas.level = L1;
    Hooks.callAll("updateWall", mural, { levels: mural.levels }); Hooks.callAll("lightingRefresh"); flushAll();
    const onL1 = shade();
    canvas.level = L2; Hooks.callAll("lightingRefresh"); flushAll();
    check("levels: a light on every level sees the viewed level's murals", onL1 > 245 && shade() < 60, `${onL1} ${shade()}`);
    // 0.15.12 (the user): a wall with no bottom on three levels (floors 0, 20, 35 ft), top 15.5 ft. Viewing Level 2
    // (its floor above the wall's top) left the mural no height: it vanished. It stands on its lowest level's floor.
    {
      const L = [{ id: "A", elevation: { bottom: 0, top: 20 } }, { id: "B", elevation: { bottom: 20, top: 35 } }, { id: "C", elevation: { bottom: 35, top: 50 } }];
      const wasLv = canvas.scene.levels; canvas.scene.levels = L;
      const doc = { id: "lv", c: [0, 0, 280, 0], levels: new Set(["A", "B", "C"]), flags: { "wall-profile": { top: 15.5 } } };
      canvas.level = L[1];
      const h = M.wallHeights(doc);
      check("levels: a wall with no bottom stands on its lowest level's floor, whichever level is viewed", h.bottom === 0 && h.top === 15.5, JSON.stringify(h));
      doc.levels = new Set(["B", "C"]);
      check("levels: on Levels 2 and 3 only, it stands on Level 2's floor", M.wallHeights(doc).bottom === 20);
      doc.levels = new Set();
      check("levels: on every level (none listed), the scene's lowest floor", M.wallHeights(doc).bottom === 0);
      canvas.scene.levels = wasLv;
    }
    delete canvas.level; mural.levels = [];
    Hooks.callAll("updateWall", mural, { levels: [] }); Hooks.callAll("lightingRefresh"); flushAll();
  }

  mural.flags["penumbra-wall-murals"].mural.glow = 2;
  Hooks.callAll("updateWall", mural, { flags: mural.flags }); flushAll();
  check("glow: Penumbra gets the mural's Glow with its mask", window.__shadeOf(lamp)?.glow === 2, window.__shadeOf(lamp)?.glow);

  // Tear down: masks freed.
  Hooks.callAll("canvasTearDown");
  check("tear down: masks freed", !M._test.stateOf(lamp).rt);
  return out;
}
