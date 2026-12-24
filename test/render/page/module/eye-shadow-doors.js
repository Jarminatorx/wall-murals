import { start, startSight } from "./start.js";

export default async function () {
  const { M, G, out, check, renderer, image, walls, wallDoc, mural, at } = await start();
  startSight(walls);
  {
    const ES = M._test.eyeTest;
    const vmask = new PIXI.Container(); vmask.renderDirty = false;
    canvas.masks = { vision: vmask };
    // A 20 × 20 ft wall (x 1200–1600 at y 1200), clear but for a dark disc in its middle (radius a quarter of it).
    const dc = document.createElement("canvas"); dc.width = 128; dc.height = 128;
    const dg = dc.getContext("2d"); dg.fillStyle = "#300000"; dg.beginPath(); dg.arc(64, 64, 32, 0, 2 * Math.PI); dg.fill();
    const disc = dc.toDataURL("image/png");
    const ew = wallDoc("e1", [1200, 1200, 1600, 1200], { "penumbra-wall-murals": { mural: { image: disc, sight: "image", blend: 3 } }, "wall-height": { bottom: 0, top: 20 } });
    walls.push({ document: ew });
    // The viewer: 12 ft tall (eyes at 10.8 ft), 250 px in front of the wall.
    const viewer = { document: { x: 1350, y: 1400, elevation: 0, width: 1, height: 1, flags: { "wall-height": { tokenHeight: 12 } }, sight: { enabled: true } }, isOwner: true, vision: { data: { x: 1400, y: 1450 } }, center: { x: 1400, y: 1450 } };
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
    // 0.14.1: while it runs it's the wall's only sight: its own edge lets sight by, no flat pieces on it.
    {
      const own = { id: "Wall.e1", a: { x: 1200, y: 1200 }, b: { x: 1600, y: 1200 }, sight: 20, light: 0, move: 20, sound: 20, direction: 0 };
      ew.object = { document: ew, edge: own }; own.object = ew.object;
      canvas.edges.set("Wall.e1", own);
      Hooks.callAll("updateWall", ew, { flags: { "penumbra-wall-murals": { mural: { sight: "image" } } } });
      const ep = () => [...canvas.edges.values()].filter(e => e._pwmPiece && e.id.includes(".e1."));
      await sleep(120); ES.update();
      check("eye shadow: running, the wall's sight is its: own edge lets sight by, no flat pieces", ES.state.active && own.sight === 0 && ep().length === 0, JSON.stringify([ES.state.active, own.sight, ep().length]));
      // It can't run (no vision mask): the flat pieces at eye level are back (the disc covers the eyes' row).
      const vm = canvas.masks; canvas.masks = {};
      ES.update(); await sleep(60);
      check("eye shadow: unable to run, the flat pieces back", !ES.state.active && ep().length >= 1 && own.sight === 0, ep().length);
      canvas.masks = vm; ES.update(); await sleep(60);
      check("eye shadow: running again, the pieces gone", ES.state.active && ep().length === 0);
      // Tokens: hidden when every line from the eyes to them is blocked.
      const CP = await import("/scripts/card-preview.js");
      await new Promise(r => { CP.pixelsFor(disc, r); setTimeout(r, 300); });
      const vis = new foundry.canvas.groups.CanvasVisibility();
      const tokenAt = (x, y, tall = 5) => ({ document: { documentName: "Token", x: x - 50, y: y - 50, elevation: 0, width: 1, height: 1, flags: { "wall-height": { tokenHeight: tall } } }, center: { x, y } });
      const behind = tokenAt(1400, 900), beside = tokenAt(1150, 900), tall = tokenAt(1400, 900, 30), near = tokenAt(1400, 1350);
      check("tokens: one behind the disc is hidden", vis.testVisibility(behind.center, { object: behind }) === false);
      check("tokens: one beside it is seen", vis.testVisibility(beside.center, { object: beside }) === true);
      check("tokens: a tall one behind it is seen (its head over the disc)", vis.testVisibility(tall.center, { object: tall }) === true);
      check("tokens: one on the viewer's side is seen", vis.testVisibility(near.center, { object: near }) === true);
      // 0.24.0 (the user: a token pressed to a fence couldn't see one beyond it). 0.25.0: the eye has a size, what it
      // sees averaged over it (0.27.0: what its clearest part sees). Pickets 10 px wide every 20 px; the eye 4 px from
      // the fence, in front of a picket: from one point blocked, from the eye's clearest part seen.
      {
        const G = await import("/scripts/mural-geometry.js");
        const W = 64, px = { data: new Uint8ClampedArray(W * 8 * 4), w: W, h: 8 };
        for (let y = 0; y < 8; y++) for (let x = 0; x < W; x++) if (x % 2 === 0) px.data[(y * W + x) * 4 + 3] = 255;
        const m = G.muralFrom({ ax: 0, ay: 200, bx: 640, by: 200, bottom: 0, top: 150 });
        const r = ES.eyeSizeAt({ x: 325, y: 196 }, { c: [0, 200, 640, 200] }) / 2;
        const list = [{ m, read: G.pixelReader(px), eye: { x: 325, y: 196 }, r }];
        const p = { x: 325, y: 600, z: 30 };
        check("0.24: token test, from one point at a picket the token beyond is blocked", ES.sightBetween(60, p, list) < 0.15, ES.sightBetween(60, p, list));
        const avg = ES.eyeSees(60, p, list);
        check("0.27: token test, the clearest part of the eye sees through the fence", avg > 0.9, avg);
        check("0.25: token test, so the token beyond is seen", ES.seenFrom(60, p, list) === true);
        // 0.28.0 (the user: as EWH's lean, none from 15 ft off, ramping up as the token nears): the eye's size by
        // distance to the wall (EYE_FADE). Mock: 20 px a ft.
        check("0.28: against the wall the eye is its full 2 ft", Math.abs(ES.eyeSizeAt({ x: 325, y: 200 }, { c: [0, 200, 640, 200] }) - 40) < 1e-9);
        check("0.28: 7.5 ft off, half that", Math.abs(ES.eyeSizeAt({ x: 325, y: 50 }, { c: [0, 200, 640, 200] }) - 20) < 1e-9);
        check("0.28: 15 ft off and further, a point", ES.eyeSizeAt({ x: 325, y: -100 }, { c: [0, 200, 640, 200] }) === 0 && ES.eyeSizeAt({ x: 325, y: -400 }, { c: [0, 200, 640, 200] }) === 0);
        const far = [{ ...list[0], eye: { x: 325, y: -200 }, r: 0 }];
        check("0.28: from 20 ft back, a point eye: through a picket blocked, as one point", ES.eyeSees(60, { x: 330, y: 600, z: 30 }, far) === ES.sightBetween(60, { x: 330, y: 600, z: 30 }, far));
      }
      // 0.15.20 (the user: with glass on a door, other doors' icons showed in the dark beyond it): a door's icon
      // (DoorControl: its wall) Foundry would show is hidden when the murals block every line to it.
      {
        const doorAt = (x, y, id = "dc") => ({ wall: { document: { id, c: [x - 50, y, x + 50, y], flags: { "wall-height": { bottom: 0, top: 6 } } } } });
        const behindD = doorAt(1400, 900), besideD = doorAt(1150, 900), nearD = doorAt(1400, 1350);
        check("doors: an icon behind the disc is hidden", vis.testVisibility({ x: 1400, y: 900 }, { object: behindD }) === false);
        check("doors: one beside it, or on the viewer's side, is seen", vis.testVisibility({ x: 1150, y: 900 }, { object: besideD }) === true && vis.testVisibility({ x: 1400, y: 1350 }, { object: nearD }) === true);
        const tall = doorAt(1400, 900, "dt"); tall.wall.document.flags["wall-height"].top = 60;
        check("doors: a tall door behind it, its top clearing the disc, is seen", vis.testVisibility({ x: 1400, y: 900 }, { object: tall }) === true);
        const own = doorAt(1400, 1200, "e1");
        check("doors: the mural's own wall doesn't hide its icon", vis.testVisibility({ x: 1400, y: 1200 }, { object: own }) === true);
      }
      check("tokens: the viewer itself, and things that aren't tokens, as Foundry says", vis.testVisibility(viewer.center, { object: viewer }) === true && vis.testVisibility({ x: 1400, y: 900 }, {}) === true);
      // 0.15.1: the timing probe (for Slow Doors' image bars) runs its four phases and the bench, and leaves things as they were.
      {
        const EM = await import("/scripts/mural-eye-shadow.js");
        const was = { ready: canvas.ready, visibility: canvas.visibility, placeables: canvas.tokens.placeables };
        canvas.ready = true; canvas.visibility = vis; canvas.tokens.placeables = [behind, beside, near];
        canvas.app.ticker.start();
        const names = [];
        const rep = await EM.timeEyeShadow({ seconds: 0.25, bench: 3, onPhase: n => names.push(n) });
        canvas.app.ticker.stop();
        const ph = Object.fromEntries((rep?.phases ?? []).map(p => [p.name, p]));
        check("timing: four phases and the bench", names.join(",") === "asNow,everyFrame,paced,gpu,bench" && rep.active === true && rep.mask?.murals >= 1, JSON.stringify(names));
        check("timing: redrawn every frame when forced, paced fewer, kept when nothing changed", ph.everyFrame.redraws >= 3 && ph.gpu.redraws >= 3 && ph.asNow.redraws <= 1 && ph.paced.redraws <= ph.everyFrame.redraws, JSON.stringify((rep?.phases ?? []).map(p => [p.name, p.redraws, p.fps])));
        check("timing: paint and testVisibility timed", ph.gpu.paintMs?.mean > 0 && rep.bench.tokens === 3 && rep.bench.hidesTokenMsPerToken?.mean >= 0 && rep.bench.testVisibilityMsPerToken?.mean >= 0, JSON.stringify([ph.gpu.paintMs, rep.bench]));
        check("timing: off afterwards", EM._test.timing.on === false);
        console.log("timing (swiftshader, not a GPU): " + JSON.stringify({ gpu: ph.gpu.paintMs, hidesToken: rep.bench.hidesTokenMsPerToken, mask: rep.mask }));
        Object.assign(canvas, { ready: was.ready, visibility: was.visibility }); canvas.tokens.placeables = was.placeables;
      }
      game.settings.set("penumbra-wall-murals", "eyeShadow", false);
      check("tokens: Eye shadows off, as Foundry says", vis.testVisibility(behind.center, { object: behind }) === true);
      game.settings.set("penumbra-wall-murals", "eyeShadow", true);
      canvas.edges.delete("Wall.e1"); delete ew.object;
      for (const e of ep()) canvas.edges.delete(e.id);
    }
    // 0.15.5: image bars on Slow Doors' doors. A door (x 1700–1900 at y 1200) with Sight from the image and @door
    // (its own picture: the disc), Slow Doors' doorPieces giving its leaf: the eye shadow draws it, and tells Slow Doors.
    {
      const EM = await import("/scripts/mural-eye-shadow.js");
      const api = game.modules.get("penumbra-wall-murals").api;
      const bars = { id: "bars", c: [1700, 1200, 1900, 1200], door: 1, ds: 0, light: 0, animation: { texture: disc },
        flags: { "penumbra-wall-murals": { mural: { image: "@door", sight: "image", blend: 3 } }, "wall-height": { bottom: 0, top: 10 } } };
      walls.push({ document: bars });
      const sdWas = mods["slow-doors"];
      mods["slow-doors"] = { active: true, api: { doorPieces: d => (d.id === "bars" ? { state: "closed", open: 0, pieces: [{ segment: [1700, 1200, 1900, 1200], u: [0, 1], bottom: 0, top: 10 }] } : null) } };
      canvas.scene.walls = { get: id => walls.find(w => w.document.id === id)?.document, *[Symbol.iterator]() { yield* walls.map(w => w.document); } };
      const told = [];
      const onTold = d => told.push(d?.id);
      Hooks.on("penumbraWallMurals.doorSightChanged", onTold);
      Hooks.callAll("updateWall", bars, { flags: bars.flags }); M.flush();
      ES.update();
      check("image bars: the door's leaf in the eye shadow", EM._test.doors.ids.has("bars") && ES.plan()?.items?.some(i => i.door && i.wall === "bars"), JSON.stringify([...EM._test.doors.ids]));
      check("image bars: coversDoorSight for the viewer whose eyes draw it (token, its vision source or document)", api.coversDoorSight("bars", viewer) === true && api.coversDoorSight("bars", { object: viewer }) === true && api.coversDoorSight("bars", viewer.document) === true);
      const other = { document: { documentName: "Token", id: "other" } };
      check("image bars: not for another vision source, nor with none given", api.coversDoorSight("bars", other) === false && api.coversDoorSight("bars") === false);
      check("image bars: a door it doesn't cover, false", api.coversDoorSight("d1", viewer) === false);
      check("image bars: Slow Doors told (doorSightChanged)", told.includes("bars"), JSON.stringify(told));
      // 0.21.0 (the user: after a reload a mural door blocked the view until opened): the first cover also tells
      // what a value change tells (glassChanged), once per canvas.
      {
        const gl = []; const onG = d => gl.push(d?.id);
        Hooks.on("penumbraWallMurals.glassChanged", onG);
        EM._test.doors.announced.delete("bars"); EM._test.doors.ids.delete("bars");
        const a0 = EM.stats.doorsAnnounced;
        ES.update(); ES.update();
        check("image bars: a door's first cover tells glassChanged once", EM.stats.doorsAnnounced === a0 + 1 && gl.filter(x => x === "bars").length === 1, JSON.stringify([EM.stats.doorsAnnounced - a0, gl]));
        Hooks.off("penumbraWallMurals.glassChanged", onG);
      }
      check("image bars: castsDoorLight while its leaf is cast", api.castsDoorLight("bars") === true && api.castsDoorLight(bars) === true);
      // 0.15.19 (Slow Doors): drawsDoorSight: the door's mural on with Sight from the image, whatever its Glass.
      check("drawsDoorSight: on, Sight from the image", api.drawsDoorSight("bars") === true && api.drawsDoorSight(bars) === true && api.drawsDoorSight("d1") === false);
      bars.flags["penumbra-wall-murals"].mural.sight = "wall";
      check("drawsDoorSight: Sight as the wall, false", api.drawsDoorSight("bars") === false);
      bars.flags["penumbra-wall-murals"].mural.sight = "image"; bars.flags["penumbra-wall-murals"].mural.enabled = false;
      check("drawsDoorSight: the mural off, false", api.drawsDoorSight("bars") === false);
      delete bars.flags["penumbra-wall-murals"].mural.enabled;
      // 0.16.1 (Slow Doors 1.47.28: no Bars Image any more): the 3D bars switch on any door with Slow Doors: the mural
      // on, Sight from the image, a picture of its own (empty: the door's own image).
      {
        const f3 = document.createElement("form");
        f3.innerHTML = `<fieldset><select name="light"><option value="20" selected>Normal</option><option value="0">None</option></select><select name="door"><option value="1" selected>Door</option></select></fieldset><footer class="form-footer"></footer>`;
        document.body.append(f3);
        const d3 = { id: "b3", door: 1, c: [0, 0, 200, 0], animation: { texture: disc }, flags: { "penumbra-wall-murals": { mural: { image: "", enabled: false } } } };
        Hooks.callAll("renderWallConfig", { document: d3, element: f3, setPosition() {} }, f3);
        const q = k => f3.querySelector(`[name="flags.penumbra-wall-murals.mural.${k}"]`);
        // 0.24.0 (the user): no 3D bars box; the Mural box, Sight and Image do it.
        check("0.24: no 3D bars box on a door; no @bars button", !f3.querySelector(".pwm-bars3d") && f3.querySelector(".pwm-bars-image")?.hidden === true);
        q("image").value = "@door"; q("image").dispatchEvent(new Event("change", { bubbles: true }));
        check("0.24: an image on a door turns the mural on", q("enabled").checked === true);
        Hooks.callAll("closeWallConfig", { document: d3 });
        f3.remove();
        const sdWas3 = mods["slow-doors"]; delete mods["slow-doors"];
        mods["slow-doors"] = sdWas3;
      }
      // 0.15.8 (Slow Doors' probe): a moving leaf. Its pieces change (edgesChanged) and Slow Doors' sweep asks before
      // our next update: still true, worked out now; the frame's render then draws the leaf where it is now.
      {
        const sdPieces = mods["slow-doors"].api.doorPieces;
        let seg = [1700, 1200, 1800, 1200];
        mods["slow-doors"].api.doorPieces = d => (d.id === "bars" ? { state: "moving", open: 0.5, live: true, pieces: [{ segment: seg, u: [0, 0.5], bottom: 0, top: 10 }] } : null);
        Hooks.callAll("slowDoors.edgesChanged", bars);
        check("moving door: covered while its pieces change, before our next update", api.coversDoorSight("bars", viewer) === true);
        const before = ES.state.key;
        renderer.render(new PIXI.Container());   // a frame to the screen: prerender brings the eye shadow up to date
        const leaf = ES.plan()?.items?.find(i => i.door && i.wall === "bars")?.mural;
        check("moving door: drawn for the leaf where it is now, before the frame renders", ES.state.key === ES.plan()?.key && Math.round(leaf?.bx) === 1800, JSON.stringify([leaf?.ax, leaf?.bx]));
        // Foundry rebuilds its vision mask mid-frame (our sprite out of it): back before the render.
        vmask.removeChild(ES.state.sprite);
        renderer.render(new PIXI.Container());
        check("moving door: our sprite back in Foundry's vision mask, last, before the render", vmask.children.at(-1) === ES.state.sprite && ES.state.sprite.visible);
        // Slid almost into the wall, then a frame later a little more: true each time it's asked (no flicker).
        const seen = [];
        for (const x of [1710, 1705, 1702]) { seg = [1700, 1200, x, 1200]; Hooks.callAll("slowDoors.edgesChanged", bars); seen.push(api.coversDoorSight("bars", viewer)); }
        check("moving door: no flicker while it opens", seen.every(Boolean), JSON.stringify(seen));
        // 0.15.9 (Slow Doors' probe): a Slide leaf as Slow Doors hands it: a at the wall end it slides into, b sliding
        // toward a, u = [open, 1]. The disc (the picture's middle) slides with the leaf: half open, it's at the wall end.
        {
          let open = 0, live = false;
          mods["slow-doors"].api.doorPieces = d => (d.id === "bars" ? { state: live ? "moving" : "closed", open, live, pieces: [{ segment: [1900, 1200, 1900 - 200 * (1 - open), 1200], u: [open, 1], bottom: 0, top: 10 }] } : null);
          viewer.vision.data.x = 1800; viewer.center.x = 1800;   // in front of the door (the mock scene ends at x 2000)
          const at = () => { Hooks.callAll("slowDoors.edgesChanged", bars); renderer.render(new PIXI.Container()); };
          const row = () => Array.from({ length: 15 }, (_, i) => 1640 + 25 * i).map(x => shade(x, 1000));
          at(); const shut = row();
          live = true; open = 0.5;
          Hooks.callAll("slowDoors.edgesChanged", bars);
          check("sliding leaf: redrawn there and then on edgesChanged (before Slow Doors' sweep and Foundry's vision redraw)", ES.state.key === ES.plan()?.key);
          renderer.render(new PIXI.Container());
          const half = row();
          // Shut: the disc's shadow straight behind the door's middle (x 1715–1865 here); half open: u [0.5, 1] from the
          // wall end, so the disc's right half sits at the wall end and its shadow moves with it (x 1890 on).
          const dark = r => r.map((v, i) => (v < 40 ? 1640 + 25 * i : null)).filter(v => v !== null);
          const ds = dark(shut), dh = dark(half);
          check("sliding leaf: the shadow slides with the leaf (u = [open, 1] from the wall end)", ds.length >= 4 && ds[0] < 1760 && dh.length >= 2 && dh[0] >= 1880 && !dh.some(x => x < 1880), JSON.stringify({ ds, dh }));
          // Foundry renders its vision mask with our sprite taken out: the mask's render puts it back first.
          vmask.removeChild(ES.state.sprite);
          vmask.render(renderer);
          check("vision mask: rendered with our sprite in it, last, even after its children were rebuilt", vmask.children.at(-1) === ES.state.sprite);
          // The probe for Slow Doors: a row per change, frame by frame.
          const pr = api.probeDoor("bars", { seconds: 0.3 });
          for (const o of [0.6, 0.7]) { open = o; Hooks.callAll("slowDoors.edgesChanged", bars); renderer.render(new PIXI.Container()); await new Promise(r => setTimeout(r, 30)); }
          const rep2 = await pr;
          check("probe: rows with what Slow Doors said, what was drawn, current, covers, sprite", rep2.rows.length >= 2 && rep2.rows.every(r => r.current && r.covers && r.sprite && r.drawn.length === 1) && rep2.rows.at(-1).drawn[0][4] === 0.7, JSON.stringify(rep2.rows.slice(-2)));
          live = false;
          viewer.vision.data.x = 1400; viewer.center.x = 1400;
        }
        // 0.15.10 (the user, a raised token at a swinging door): the wall above the doorway (the lintel) stays while the
        // door moves, also when the moving answer leaves out the doorway; and its shadow is there at rest.
        {
          const wasH = bars.flags["wall-height"].top; bars.flags["wall-height"].top = 11;
          let swing = 0, withDoorway = true;
          mods["slow-doors"].api.doorPieces = d => {
            if (d.id !== "bars") return null;
            const ang = swing * Math.PI / 2, seg = [1700, 1200, 1700 + 200 * Math.cos(ang), 1200 + 200 * Math.sin(ang)];
            return { state: swing ? "moving" : "closed", open: swing, live: !!swing, ...(withDoorway ? { doorway: { bottom: 0, top: 8 } } : {}), pieces: [{ segment: seg, u: [0, 1] }] };
          };
          viewer.vision.data.x = 1800; viewer.center.x = 1800; viewer.document.elevation = 10;
          const lintel = () => ES.plan()?.items?.find(i => i.door && i.wall === "bars" && i.mural.solid)?.mural;
          Hooks.callAll("updateWall", bars, { flags: bars.flags }); Hooks.callAll("slowDoors.edgesChanged", bars); renderer.render(new PIXI.Container());
          check("lintel: at rest, the wall above the doorway (8–11 ft) is in the eye shadow, and its shadow hides the floor beyond", !!lintel() && Math.round(lintel().bottom) === 160 && Math.round(lintel().top) === 220 && shade(1800, 980) < 60, `${lintel()?.bottom} ${lintel()?.top} ${shade(1800, 980)}`);
          // 0.15.16 (the user: the lintel below the eyes, at Fill Opacity 0.9, lighter and softer than a wall): sight
          // below Limited is none, so 10 % through hides fully, as Foundry's own walls do.
          bars.flags["penumbra-wall-murals"].mural.fillOpacity = 0.9;
          Hooks.callAll("updateWall", bars, { flags: bars.flags }); Hooks.callAll("slowDoors.edgesChanged", bars); renderer.render(new PIXI.Container());
          check("lintel: Fill Opacity 0.9 (10 % through, under Limited) hides fully, as a wall", shade(1800, 980) < 6, shade(1800, 980));
          delete bars.flags["penumbra-wall-murals"].mural.fillOpacity;
          Hooks.callAll("updateWall", bars, { flags: bars.flags }); Hooks.callAll("slowDoors.edgesChanged", bars); renderer.render(new PIXI.Container());
          swing = 0.4; withDoorway = false;
          Hooks.callAll("slowDoors.edgesChanged", bars); renderer.render(new PIXI.Container());
          check("lintel: swinging, with no doorway in the moving answer, the lintel stays", !!lintel() && Math.round(lintel().bottom) === 160 && shade(1800, 980) < 60, `${lintel()?.bottom} ${shade(1800, 980)}`);
          // 0.15.14: open, the leaf gone, the lintel still drawn: covered (EWH then leaves Slow Doors' lintel to us).
          const sdOpen = mods["slow-doors"].api.doorPieces;
          mods["slow-doors"].api.doorPieces = d => (d.id === "bars" ? { state: "open", open: 1, live: false, doorway: { bottom: 0, top: 8 }, pieces: [] } : null);
          Hooks.callAll("slowDoors.edgesChanged", bars); renderer.render(new PIXI.Container());
          check("lintel: open, no leaf, the lintel drawn: still covered (no second, crisp strip from EWH)", !!lintel() && api.coversDoorSight("bars", viewer) === true && api.castsDoorLight("bars") === false);
          mods["slow-doors"].api.doorPieces = sdOpen;
          withDoorway = true; swing = 0;
          viewer.vision.data.x = 1400; viewer.center.x = 1400; viewer.document.elevation = 0; bars.flags["wall-height"].top = wasH;
        }
        mods["slow-doors"].api.doorPieces = sdPieces;
        Hooks.callAll("slowDoors.edgesChanged", bars); M.flush(); ES.update();
      }
      check("image bars: no flat sight pieces of ours on the door", ![...(canvas.edges?.values?.() ?? [])].some(e => e._pwmPiece && String(e.id).includes(".bars.")));
      // The setting off: no longer covered, Slow Doors told (its flat bars back).
      told.length = 0;
      game.settings.set("penumbra-wall-murals", "eyeShadow", false); ES.update();
      check("image bars: Eye shadows off, false and Slow Doors told", api.coversDoorSight("bars", viewer) === false && told.includes("bars"));
      game.settings.set("penumbra-wall-murals", "eyeShadow", true); ES.update();
      // Another viewer's eyes: told again; the old viewer no longer covered.
      told.length = 0;
      const second = { document: { ...viewer.document, id: "second", documentName: "Token" }, isOwner: true, vision: { data: { x: 1800, y: 1450 } }, center: { x: 1800, y: 1450 } };
      canvas.tokens.controlled = [second]; ES.update();
      check("image bars: another token's eyes: it alone, Slow Doors told", api.coversDoorSight("bars", second) === true && api.coversDoorSight("bars", viewer) === false && told.includes("bars"));
      canvas.tokens.controlled = [viewer]; ES.update();
      // 0.16.1 (Slow Doors 1.47.28): any picture of the mural's own is the door's bars.
      bars.flags["penumbra-wall-murals"].mural.image = disc;
      Hooks.callAll("updateWall", bars, { flags: bars.flags }); M.flush(); ES.update();
      check("image bars: a picture of its own (not @door) covers too", api.coversDoorSight("bars", viewer) === true && EM._test.doors.ids.has("bars"));
      // Slow Doors 1.47.27 drops every piece while covered: a piece it gives no picture slice (u) for means not covered.
      {
        const sdp = mods["slow-doors"].api.doorPieces;
        mods["slow-doors"].api.doorPieces = d => { const r = sdp(d); return r ? { ...r, pieces: [...r.pieces, { segment: [1700, 1200, 1750, 1250], u: null }] } : r; };
        Hooks.callAll("slowDoors.edgesChanged", bars); M.flush(); ES.update();
        check("image bars: a piece with no u (not drawn), not covered", api.coversDoorSight("bars", viewer) === false && !EM._test.doors.ids.has("bars"));
        mods["slow-doors"].api.doorPieces = sdp;
        Hooks.callAll("slowDoors.edgesChanged", bars); M.flush(); ES.update();
      }
      // 0.15.7: "@bars", Slow Doors' Bars Image (doorPieces' barsImage), or that image's own path: covered too.
      const sdBars = mods["slow-doors"].api.doorPieces;
      let barsImage = disc;
      mods["slow-doors"].api.doorPieces = d => { const r = sdBars(d); return r ? { ...r, barsImage } : r; };
      for (const [img, label] of [["@bars", "@bars"], [disc, "the Bars Image's own path"]]) {
        bars.flags["penumbra-wall-murals"].mural.image = img;
        Hooks.callAll("updateWall", bars, { flags: bars.flags }); M.flush(); ES.update();
        check(`image bars: ${label}, covered`, api.coversDoorSight("bars", viewer) === true && M.imageSrc(bars) === disc, M.imageSrc(bars));
      }
      const rep = api.diagnose().eyeShadow.doors.find(r => r.wall === "bars");
      check("diagnose: doors is an array of { wall, image, picture, covered, viewer, why }", Array.isArray(api.diagnose().eyeShadow.doors) && rep && ["wall", "image", "picture", "covered", "viewer", "why"].every(k => k in rep));
      check("image bars: diagnose says it's covered and for whom", rep?.covered === true && rep.why === "covered", JSON.stringify(rep));
      barsImage = null;
      bars.flags["penumbra-wall-murals"].mural.image = "@bars";
      Hooks.callAll("updateWall", bars, { flags: bars.flags }); M.flush(); ES.update();
      check("image bars: @bars with no Bars Image, none", api.coversDoorSight("bars", viewer) === false && api.castsDoorLight("bars") === false);
      mods["slow-doors"].api.doorPieces = sdBars;
      // The mural off: castsDoorLight false.
      bars.flags["penumbra-wall-murals"].mural.image = "@door"; bars.flags["penumbra-wall-murals"].mural.enabled = false;
      Hooks.callAll("updateWall", bars, { flags: bars.flags }); M.flush(); ES.update();
      check("image bars: the mural off, castsDoorLight false, not covered", api.castsDoorLight("bars") === false && api.coversDoorSight("bars", viewer) === false);
      // Without Slow Doors: none (a core door's edge is Foundry's).
      delete bars.flags["penumbra-wall-murals"].mural.enabled;
      mods["slow-doors"] = sdWas;
      Hooks.callAll("updateWall", bars, { flags: bars.flags }); M.flush(); ES.update();
      check("image bars: without Slow Doors, none", !EM._test.doors.ids.has("bars"));
      Hooks.off("penumbraWallMurals.doorSightChanged", onTold);
      walls.splice(walls.findIndex(w => w.document === bars), 1);
      Hooks.callAll("deleteWall", bars); M.flush(); ES.update();
    }
    // Off: the setting, no viewer, or Sight as the wall: nothing drawn into the vision mask.
    game.settings.set("penumbra-wall-murals", "eyeShadow", false);
    ES.update();
    check("eye shadow: the setting off, none", !ES.state.on && ES.state.sprite.visible === false);
    game.settings.set("penumbra-wall-murals", "eyeShadow", true);
    canvas.tokens.controlled = [];
    ES.update();
    check("eye shadow: no viewer (a GM, nothing selected), none", !ES.state.on);
    canvas.tokens.controlled = [viewer];
    ew.flags["penumbra-wall-murals"].mural.sight = "wall";
    Hooks.callAll("updateWall", ew, { flags: ew.flags }); M.flush();
    ES.update();
    check("eye shadow: Sight as the wall, none from this mural", !ES.plan()?.items?.some(i => i.mural.ax === 1200));
    delete canvas.masks;
    ES.update();
    check("eye shadow: no vision mask (another Foundry), nothing, no error", !ES.state.on && !(await import("/scripts/mural-eye-shadow.js")).stats.error);
    walls.splice(walls.findIndex(w => w.document === ew), 1);
    canvas.tokens.controlled = [];
  }
  return out;
}
