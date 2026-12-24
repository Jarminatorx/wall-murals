import { start, startSight, addWall } from "./start.js";

export default async function () {
  const { M, out, check, renderer, image, walls, wallDoc, mural, at } = await start();
  startSight();
  {
    const ES = M._test.eyeTest;
    const vmask = new PIXI.Container(); vmask.renderDirty = false;
    canvas.masks = { vision: vmask };
    // A 20 × 20 ft wall (x 1200–1600 at y 1200), clear but for a dark disc in its middle (radius a quarter of it).
    const dc = document.createElement("canvas"); dc.width = 128; dc.height = 128;
    const dg = dc.getContext("2d"); dg.fillStyle = "#300000"; dg.beginPath(); dg.arc(64, 64, 32, 0, 2 * Math.PI); dg.fill();
    const disc = dc.toDataURL("image/png");
    const ew = wallDoc("e1", [1200, 1200, 1600, 1200], { "penumbra-wall-murals": { mural: { image: disc, sight: "image", blend: 3 } }, "wall-profile": { bottom: 0, top: 20 } });
    addWall(walls, ew);
    // The viewer: eyes at 10.8 ft, 250 px in front of the wall.
    const viewer = { document: { x: 1350, y: 1400, elevation: 0, width: 1, height: 1, flags: { "wall-profile": { tokenHeight: 10.8 } }, sight: { enabled: true } }, isOwner: true, vision: { data: { x: 1400, y: 1450 } }, center: { x: 1400, y: 1450 } };
    canvas.tokens.controlled = [viewer];
    Hooks.callAll("updateWall", ew, { flags: ew.flags });
    const sleep = ms => new Promise(r => setTimeout(r, ms));
    for (let i = 0; i < 50 && !ES.state.on; i++) { ES.update(); await sleep(30); }
    const shade = (x, y) => {
      const L = ES.state.layout, px = renderer.extract.pixels(ES.state.rt);
      const i = Math.floor((x - L.rect[0]) / L.texel), j = Math.floor((y - L.rect[1]) / L.texel);
      if (i < 0 || j < 0 || i >= L.tw || j >= L.th) return 255;
      return px[(j * L.tw + i) * 4];
    };
    // 0.20.0: the overlay (what a pane lets by, in its colour), over the same rect; channel c.
    const oshade = (x, y, c = 0) => {
      const L = ES.state.layout, px = renderer.extract.pixels(ES.state.ort);
      const i = Math.floor((x - L.rect[0]) / L.texel), j = Math.floor((y - L.rect[1]) / L.texel);
      if (i < 0 || j < 0 || i >= L.tw || j >= L.th) return 255;
      return px[(j * L.tw + i) * 4 + c];
    };
    // 0.15.6 (the user): a raised token looks down on the level's floor, not a floor at its own elevation. A window low
    // on the wall stayed under a floor at 5 ft, and only its top corner let sight by.
    {
      viewer.document.elevation = 5;
      const r = ES.eyeRig().rig;
      check("eye shadow: a raised token's floor is the level's, its eyes raised", r.floor === 0 && Math.abs(r.z - (5 + 10.8) * 20) < 1e-6, JSON.stringify([r.floor, r.z]));
      const levelWas = canvas.level;
      canvas.level = { elevation: { bottom: 2 } };
      check("eye shadow: the viewed level's floor", ES.eyeRig().rig.floor === 40, ES.eyeRig().rig.floor);
      canvas.level = levelWas;
      viewer.vision.los = { level: { elevation: { base: 3, bottom: 1 } } };
      check("eye shadow: the floor of the level the viewer's sight is on", ES.eyeRig().rig.floor === 60, ES.eyeRig().rig.floor);
      delete viewer.vision.los;
      const { leanPoint, leanFade } = wallProfile;
      wallProfile.leanPoint = source => ({ x: source.data.x - 12, y: source.data.y + 7 });
      const leant = ES.plan()?.items?.[0]?.rig;
      check("lean: a wall's eye shadow is cast from Wall Profile's lean point, at the eye's height", !!leant && Math.abs(leant.x - (viewer.vision.data.x - 12)) < 1e-6 && Math.abs(leant.y - (viewer.vision.data.y + 7)) < 1e-6 && leant.z === ES.eyeRig().rig.z, JSON.stringify(leant));
      wallProfile.leanPoint = leanPoint;
      wallProfile.leanFade = () => 0.25;
      check("lean: the eye's size follows Wall Profile's lean fade", Math.abs(ES.plan()?.items?.[0]?.eyeSize - 0.25 * 2 * 20) < 1e-6, ES.plan()?.items?.[0]?.eyeSize);
      wallProfile.leanFade = () => 0;
      check("lean: Lean off is a point eye", ES.plan()?.items?.[0]?.eyeSize === 0);
      wallProfile.leanFade = leanFade;
      viewer.document.elevation = 0;
    }
    // 0.15.12 (the user): on Level 2 (floor 20 ft) a wall on every level, standing from the ground, still hides what it
    // hides: the floor behind it is its own lowest level's (0), not the viewed level's.
    {
      const L = [{ id: "A", elevation: { bottom: 0, top: 20 } }, { id: "B", elevation: { bottom: 20, top: 40 } }];
      const wasLv = canvas.scene.levels, levelWas = canvas.level; canvas.scene.levels = L; canvas.level = L[1];
      viewer.document.elevation = 25;
      ES.update();
      const it = ES.plan()?.items?.find(i => i.mural.ax === 1200);
      // 0.21.1 (the user's decision 11-28, as EWH and Slow Doors): the ground is the token's own level (20 ft), for every
      // mural: a wall standing below the viewer's floor hides nothing of it (0.15.12 used the wall's own floor, 0).
      check("levels: viewed from Level 2, the ground is the token's level (20 ft): a wall below it isn't drawn", ES.eyeRig().rig.floor === 400 && (!it || it.rig.floor === 400), JSON.stringify([it?.rig?.floor, ES.eyeRig().rig.floor]));
      canvas.scene.levels = wasLv; canvas.level = levelWas; viewer.document.elevation = 0; ES.update();
    }
    // Unchanged: kept. The viewer moves: drawn again, the shadow moves with it.
    const d0 = ES.state.key, n0 = M._test.eyeTest.state.key && (await import("/scripts/mural-eye-shadow.js")).stats.draws;
    ES.update();
    const st = (await import("/scripts/mural-eye-shadow.js")).stats;
    check("eye shadow: nothing changed, kept", st.draws === n0 && ES.state.key === d0);
    viewer.vision.data.x = 1300; viewer.center.x = 1300;
    ES.update();
    check("eye shadow: the viewer moves, drawn again", st.draws === n0 + 1 && ES.state.key !== d0);
    // 0.19.0: the disc thinned by Gain (0x30 of sight by) and tinted: the floor behind is only dimmed, by the density.
    viewer.vision.data.x = 1400; viewer.center.x = 1400;
    ew.flags["penumbra-wall-murals"].mural.alphaGain = 1 - 0x30 / 255; ew.flags["penumbra-wall-murals"].mural.tint = "#ffe0e0";
    Hooks.callAll("updateWall", ew, { flags: ew.flags }); M.flush();
    ES.update();
    // 0.20.0: Foundry's mask says seen (above Limited); the overlay holds how much: 1 − the density (a solid disc: no colour).
    check("eye shadow: a thinned disc is seen in Foundry's mask (above Limited)", shade(1400, 900) > 235, shade(1400, 900));
    // 0.27.0: read well inside the disc (the eye, 2 ft across, sees past its edge near 1400, 900).
    check("eye shadow overlay: the thinned disc lets 1 − its density by (0x30)", Math.abs(oshade(1400, 600) - 0x30) < 14 && Math.abs(oshade(1400, 600, 1) - oshade(1400, 600)) < 3, `${oshade(1400, 600)} ${oshade(1400, 600, 1)}`);
    check("eye shadow overlay: 1 beside the disc's shadow and nearer the wall", oshade(1220, 900) > 250 && oshade(1400, 1120) > 250, `${oshade(1220, 900)} ${oshade(1400, 1120)}`);
    check("eye shadow overlay: placed over the picture, multiplying", !!ES.state.overlay && ES.state.overlay.visible && ES.state.overlay.blendMode >= 7000, String(ES.state.overlay?.blendMode));
    // 0.21.0 (the user, v14: wall lines, doors and icons tinted; a wedge past the window): the environment's last
    // child, under the fog and the interface.
    {
      const envWas = canvas.environment, ifWas = canvas.interface;
      const env = new PIXI.Container(), iface = new PIXI.Container();
      env.addChild(new PIXI.Container()); canvas.stage?.addChild?.(env); canvas.stage?.addChild?.(iface);
      canvas.environment = env; canvas.interface = iface;
      ES.update();
      check("eye shadow overlay: the environment's last child, not in the interface", ES.state.overlay?.parent === env && env.children[env.children.length - 1] === ES.state.overlay && ES.state.overlay.parent !== iface, String(ES.state.overlay?.parent?.constructor?.name));
      env.addChild(new PIXI.Container()); ES.update();
      check("eye shadow overlay: kept last when something comes after it", env.children[env.children.length - 1] === ES.state.overlay);
      canvas.environment = envWas; canvas.interface = ifWas; env.parent?.removeChild(env); iface.parent?.removeChild(iface);
      ES.state.overlay?.parent?.removeChild(ES.state.overlay); ES.update();
    }
    // 0.14.4: Frost scatters the view beyond the glass, not the image on it: the eye shadow stays as it is.
    for (const fr of [0.05, 0.3, 0.75]) {
      ew.flags["penumbra-wall-murals"].mural.frost = fr;
      Hooks.callAll("updateWall", ew, { flags: ew.flags }); M.flush(); ES.update();
      check(`eye shadow: Frost ${fr} doesn't wear it away`, Math.abs(oshade(1400, 600) - 0x30) < 14 && shade(1400, 600) > 235 && oshade(1220, 900) > 240, `${oshade(1400, 600)} ${shade(1400, 600)} ${oshade(1220, 900)}`);
    }
    // 0.21.0 (the user: Invert worked for light, not for sight): ticked, the disc (alpha 1) is clear and the clear
    // image round it solid, in Foundry's mask and the overlay alike.
    {
      const mf = ew.flags["penumbra-wall-murals"].mural;
      Object.assign(mf, { frost: 0, alphaGain: 1, tint: "#ffffff", alphaInvert: true });
      Hooks.callAll("updateWall", ew, { flags: ew.flags }); M.flush(); ES.update();
      window.__invertProbe = { disc: [shade(1400, 900), oshade(1400, 900)], beside: [shade(1220, 900), oshade(1220, 900)], key: ES.state.key };
      check("eye shadow: Invert: the disc's shadow is seen, clear", shade(1400, 900) > 235 && oshade(1400, 900) > 240, JSON.stringify(window.__invertProbe));
      check("eye shadow: Invert: the clear image round the disc now hides", shade(1220, 900) < 30, JSON.stringify(window.__invertProbe));
      mf.alphaInvert = false;
      Hooks.callAll("updateWall", ew, { flags: ew.flags }); M.flush(); ES.update();
      check("eye shadow: Invert off again: the disc hides", shade(1400, 900) < 30, shade(1400, 900));
      mf.alphaGain = 1 - 0x30 / 255; mf.tint = "#ffe0e0"; mf.frost = 0.75;
      Hooks.callAll("updateWall", ew, { flags: ew.flags }); M.flush(); ES.update();
    }
    {
      // 0.14.4: while the eye shadow runs, the view through glass covers the whole pane (fog hides the rest).
      // 0.20.0: the eye shadow's overlay tints it, so the glass view keeps only Frost / Ripple there, untinted.
      const er = M._test.glassRegions().filter(r => r.id === "e1");
      const xs = er[0] ? [er[0].points[0], er[0].points[2]].sort((a, b) => a - b) : [];
      check("glass view: with the eye shadow, the whole pane (no untinted hole past the eye-level spans)", er.length === 1 && Math.abs(xs[0] - 1200) < 1 && Math.abs(xs[1] - 1600) < 1, JSON.stringify(er.map(r => r.points.slice(0, 4).map(Math.round))));
      check("glass view (0.20.0): with the eye shadow, Frost only: the overlay has the tint", er.length === 1 && er[0].tint.slice(0, 3).every(c => c === 1), JSON.stringify(er[0]?.tint));
    }
    delete ew.flags["penumbra-wall-murals"].mural.frost;
    Hooks.callAll("updateWall", ew, { flags: ew.flags }); M.flush(); ES.update();
    {
      const er = M._test.glassRegions().filter(r => r.id === "e1");
      check("glass view (0.20.0): with the eye shadow and no Frost or Ripple, none (the overlay tints the pane once)", er.length === 0, JSON.stringify(er.map(r => r.tint)));
    }
    delete ew.flags["penumbra-wall-murals"].mural.alphaGain; delete ew.flags["penumbra-wall-murals"].mural.tint;
    Hooks.callAll("updateWall", ew, { flags: ew.flags }); M.flush(); ES.update();
  }
  return out;
}
