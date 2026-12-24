import { start, startSight } from "./start.js";

export default async function () {
  const { M, G, out, check, renderer, image, walls, wallDoc, mural, lamp, at } = await start();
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
    check("eye shadow: on, the last thing in Foundry's vision mask, multiplying", ES.state.on && vmask.children.at(-1) === ES.state.sprite && ES.state.sprite.blendMode >= 7000, JSON.stringify(M._test.eyeTest.state.on));
    check("eye shadow: the floor behind the disc hidden (beyond where the disc's lower half lands)", shade(1400, 900) < 20, shade(1400, 900));
    check("eye shadow: nearer the wall (seen under the disc), seen", shade(1400, 1120) > 240, shade(1400, 1120));
    check("eye shadow: beside the disc's shadow, seen (round, not a wedge)", shade(1220, 900) > 240 && shade(1580, 900) > 240, `${shade(1220, 900)} ${shade(1580, 900)}`);
    // 0.60.0: who's hidden follows the build's cut: behind the solid disc hidden either way; at Alpha Gain 0.9 (10 %
    // passes), hidden with Current (below Limited, 15 %), seen with New (above the solid cut, 5 %).
    {
      const behind = { document: { id: "b60", x: 1350, y: 850, elevation: 0, width: 1, height: 1, flags: {} }, center: { x: 1400, y: 900 } };
      const set = (b, g) => { game.settings.set("penumbra-wall-murals", "eyeBuild", b); ew.flags["penumbra-wall-murals"].mural.alphaGain = g; Hooks.callAll("updateWall", ew, { flags: ew.flags }); M.flush(); ES.state.key = null; ES.update(); };
      set("new", 1); const n1 = ES.hidesToken(behind);
      set("new", 0.9); const n9 = ES.hidesToken(behind);
      set("current", 0.9); const c9 = ES.hidesToken(behind);
      delete ew.flags["penumbra-wall-murals"].mural.alphaGain; set("current", undefined); delete ew.flags["penumbra-wall-murals"].mural.alphaGain;
      Hooks.callAll("updateWall", ew, { flags: ew.flags }); M.flush(); ES.state.key = null; ES.update();
      check("0.60 tokens: behind the disc hidden (New); at 10 % seen with New, hidden with Current", n1 === true && n9 === false && c9 === true, JSON.stringify([n1, n9, c9]));
    }
    // 0.71.0 (the user): past the Frost threshold (0.5 by default) a token seen through the mural can't be seen.
    {
      const beside = { document: { id: "f71", x: 1530, y: 850, elevation: 0, width: 1, height: 1, flags: {} }, center: { x: 1580, y: 900 } };
      const setF = f => { if (f === undefined) delete ew.flags["penumbra-wall-murals"].mural.frost; else ew.flags["penumbra-wall-murals"].mural.frost = f; Hooks.callAll("updateWall", ew, { flags: ew.flags }); M.flush(); ES.state.key = null; ES.update(); };
      setF(0.2); const f3 = ES.hidesToken(beside);
      setF(0.8); const f8 = ES.hidesToken(beside);
      game.settings.set("penumbra-wall-murals", "frostHides", 1); const f8off = ES.hidesToken(beside);
      game.settings.set("penumbra-wall-murals", "frostHides", 0.3); setF(undefined);
      check("0.71 frost: seen through Frost 0.2; hidden through Frost 0.8 (threshold 0.3, 0.72.0); threshold 1: never", f3 === false && f8 === true && f8off === false, JSON.stringify([f3, f8, f8off]));
    }
    // 0.29.0: several eyes. A second controlled token off to the side (its line to the floor behind the disc passes
    // the wall's end): where its line of sight reaches, that floor is seen; with its los only round itself, not.
    {
      const box = (x0, y0, x1, y1) => ({ points: [x0, y0, x1, y0, x1, y1, x0, y1], contains: (x, y) => x >= x0 && x <= x1 && y >= y0 && y <= y1 });
      const v2 = { document: { id: "v2", x: 950, y: 1400, elevation: 0, width: 1, height: 1, flags: { "wall-height": { tokenHeight: 12 } }, sight: { enabled: true } }, isOwner: true, hasSight: true, vision: { data: { x: 1000, y: 1450 }, los: box(0, 0, 3000, 3000) }, center: { x: 1000, y: 1450 } };
      const other = { document: { id: "o9", x: 1350, y: 850, elevation: 0, width: 1, height: 1, flags: {} }, center: { x: 1400, y: 900 } };
      const redraw = () => { ES.state.key = null; ES.update(); };
      canvas.tokens.controlled = [viewer, v2];
      redraw();
      check("0.29 eyes: two controlled tokens, two eyes", ES.eyeRigs().length === 2, ES.eyeRigs().length);
      check("0.29 eyes: the floor behind the disc seen by the second eye (its los reaches it)", shade(1400, 900) > 240, shade(1400, 900));
      check("0.29 eyes: the overlay leaves it as seen (the seeing eye's)", oshade(1400, 900) > 240, oshade(1400, 900));
      check("0.29 eyes: a token there not hidden (the second eye sees it)", ES.hidesToken(other) === false);
      // 0.35.0 (the user: two tokens selected, no blocking at all): both on the same side, both behind the disc:
      // what neither sees stays hidden; what one sees is seen.
      v2.vision.data = { x: 1450, y: 1450 }; v2.center = { x: 1450, y: 1450 };
      redraw();
      check("0.35 eyes: two eyes the same side, the floor behind the disc from both: still hidden", shade(1400, 900) < 20, shade(1400, 900));
      check("0.35 eyes: two eyes the same side, open floor: seen", shade(1220, 900) > 240, shade(1220, 900));
      v2.vision.data = { x: 1000, y: 1450 }; v2.center = { x: 1000, y: 1450 };
      v2.vision.los = box(900, 1350, 1100, 1550);
      redraw();
      check("0.29 eyes: the second eye's los only round itself: the floor behind the disc hidden again", shade(1400, 900) < 20, shade(1400, 900));
      check("0.29 eyes: outside both eyes' murals, still seen", shade(1220, 900) > 240, shade(1220, 900));
      check("0.29 eyes: and the token there hidden (the first eye blocked, the second can't see there)", ES.hidesToken(other) === true);
      check("0.29 eyes: the second eye itself never hidden", ES.hidesToken(v2) === false);
      canvas.tokens.controlled = [viewer];
      redraw();
      check("0.29 eyes: back to one eye, as before", shade(1400, 900) < 20 && shade(1400, 1120) > 240, `${shade(1400, 900)} ${shade(1400, 1120)}`);
    }
    // Against the CPU: the same lamp-at-the-eyes sums.
    {
      const p = ES.plan(), it = p.items.find(i => i.mural.ax === 1200);
      const flat = (u, v) => { const r = Math.hypot(u - 0.5, v - 0.5); return r < 0.25 ? [0x30 / 255, 0, 0, 1] : [0, 0, 0, 0]; };
      let worst = 0;
      for (const [x, y] of [[1400, 900], [1400, 1120], [1300, 800], [1500, 950], [1400, 1000], [1250, 700]]) {
        const want = G.transmissionAt(it.mural, p.rig, x, y, flat, { eye: true })[0];   // the eye texel (0.15.0)
        worst = Math.max(worst, Math.abs(want * 255 - shade(x, y)));
      }
      check("eye shadow: matches the CPU (a lamp at the eyes, the eye texel)", worst < 40, worst);
    }
    // 0.15.16 (the user: the edge "a tiny bit blurry and eroded" beside a wall's): on screen, a texel of about one
    // screen px whatever the zoom (quarter-octave steps), and the floor behind the disc still hidden.
    {
      canvas.stage = { scale: { x: 1.12 }, pivot: { x: 1400, y: 950 } };
      ES.update();
      const L = ES.state.layout;
      check("eye shadow: on screen, a texel of one screen px at most (zoom 1.12: 2^-¼ world px)", Math.abs(L.texel - 2 ** -0.25) < 1e-9 && L.texel * 1.12 <= 1.01, L.texel);
      check("eye shadow: at that texel, the floor behind the disc hidden, beside it seen", shade(1400, 900) < 20 && shade(1580, 900) > 240, `${shade(1400, 900)} ${shade(1580, 900)}`);
      canvas.stage.scale.x = 0.5; ES.update();
      check("eye shadow: zoomed out to 0.5, 2 world px (still one screen px)", ES.state.layout.texel === 2, ES.state.layout.texel);
      delete canvas.stage; ES.update();
    }
    // 0.15.19 (the user: a mural wall "bulging out" past the walls it joins, and fatter round a hole): no fade of the
    // eye shadow's own onto the viewer's side or past its ends; it starts on the wall's line (Foundry's blur softens it).
    {
      const mf = ew.flags["penumbra-wall-murals"].mural;
      Object.assign(mf, { scaleX: 0.5, scaleY: 0.5, fillOpacity: 1 });
      Hooks.callAll("updateWall", ew, { flags: ew.flags }); M.flush(); ES.update();
      check("eye shadow: a solid stretch hides right behind the wall's line", shade(1250, 1194) < 30, shade(1250, 1194));
      check("eye shadow: nothing in front of the wall's line (no fade onto the viewer's side)", shade(1250, 1206) > 245 && shade(1250, 1203) > 245, `${shade(1250, 1206)} ${shade(1250, 1203)}`);
      for (const k of ["scaleX", "scaleY", "fillOpacity"]) delete mf[k];
      Hooks.callAll("updateWall", ew, { flags: ew.flags }); M.flush(); ES.update();
    }
    // 0.15.18 (the user: a step where the eye shadow runs on from Foundry's own, blurred, sight edge): Foundry's
    // vision blur on our sprite too; what it hides blurred (so the filter's padding hides nothing), the mask darkened by it.
    {
      const made = [];
      canvas.blur = { enabled: true, strength: 6 };
      canvas.createBlurFilter = st => { const f = new PIXI.BlurFilter(st, 4); made.push(f); return f; };
      ES.update();
      const sp = ES.state.sprite;
      check("0.49.1 blur: the outline softened by our own Gaussian (no Foundry filter), the sprite multiplied in unfiltered", !sp.filters && sp.blendMode >= 7000 && made.length === 0 && ES.state.softDone === true, JSON.stringify([sp.filters?.length, made.length, ES.state.softDone]));
      // Render the vision mask (white: all seen) with our sprite in it, and read it back.
      const L = ES.state.layout, rt = PIXI.RenderTexture.create({ width: 2000, height: 1500 });
      const c = new PIXI.Container(), white = c.addChild(new PIXI.Graphics().beginFill(0xffffff).drawRect(0, 0, 2000, 1500).endFill());
      const host = c.addChild(new PIXI.Container());   // world px = the texture's px
      const was = sp.parent; host.addChild(sp);
      renderer.render(c, { renderTexture: rt, clear: true });
      const px = renderer.extract.pixels(rt), v = (x, y) => { const o = (y * 2000 + x) * 4; return Math.round(px[o] * px[o + 3] / 255); };   // premultiplied, as the mask holds it
      check("blur: behind the disc still hidden, beside it seen, outside the eye shadow's rect untouched", v(1400, 900) < 30 && v(1580, 900) > 225 && v(L.rect[0] - 2 > 950 ? L.rect[0] - 2 : 1840, 1300) > 245, `${v(1400, 900)} ${v(1580, 900)}`);
      // Across the disc's shadow edge: a ramp of greys (blurred), not a step.
      const row = []; for (let x = 1440; x <= 1600; x += 2) row.push(v(x, 900));
      // 0.49.0 (the user: the alpha inside the mural eroded and blurred): the disc is inside the mural: its edge sharp.
      check("0.49 blur: the disc's edge (inside the mural) kept sharp", row.filter(g => g > 40 && g < 215).length <= 2 && row.some(g => g < 20) && row.some(g => g > 240), row.join(","));
      // The mural's outline is soft as Foundry's own wall edge: solid all over, its shadow's far end ramps.
      {
        const mf = ew.flags["penumbra-wall-murals"].mural;
        // 0.67.0: 99 % solid (a mural letting nothing by at all is a plain wall now, no eye shadow of its own).
        mf.fillOpacity = 1; mf.alphaLift = 0.99;
        Hooks.callAll("updateWall", ew, { flags: ew.flags }); M.flush(); ES.update();
        host.addChild(ES.state.sprite);
        renderer.render(c, { renderTexture: rt, clear: true });
        const q = renderer.extract.pixels(rt), w = (x, y) => { const o = (y * 2000 + x) * 4; return Math.round(q[o] * q[o + 3] / 255); };
        // Across the wall's line (the outline's near edge; the shadow fans out past the rect's sides here).
        const cols = []; for (let y = 1150; y <= 1260; y += 1) cols.push(w(1400, y));
        globalThis.__cols = cols.join(",");
        check("0.49 blur: the mural's outline soft, as Foundry's wall edge", cols.filter(g => g > 20 && g < 235).length >= 2 && cols.some(g => g < 20) && cols.some(g => g > 240), cols.join(","));
        // 0.49.1 (the user: a gap between the outline and its soft edge): one ramp, no lighter dip before it.
        {
          const lo = cols.findIndex(g => g < 20), hi = cols.findIndex((g, k) => k > lo && g > 240);
          const ramp = lo < 0 || hi < 0 ? [] : cols.slice(lo, hi + 1), dir = Math.sign((cols[hi] ?? 0) - (cols[lo] ?? 0));
          check("0.49.1 blur: across the outline one smooth ramp (no gap)", ramp.length > 2 && ramp.every((g, k) => k === 0 || (g - ramp[k - 1]) * dir >= -2), ramp.join(","));
        }
        delete mf.fillOpacity; delete mf.alphaLift;
        Hooks.callAll("updateWall", ew, { flags: ew.flags }); M.flush(); ES.update();
      }
      check("0.49.1 blur: half Foundry's strength as a Gaussian, in the mask's texels", Math.abs((ES.stats.blur ?? 0) - 6 * 0.5 * Math.sqrt(1.056 / 2) / (L.texel * (canvas.stage?.scale?.x ?? 1))) < 1e-6, `${ES.stats.blur} ${L.texel}`);
      (was ?? vmask).addChild(sp); white.destroy(); rt.destroy(true);
      // 0.49.2: the user's test switches.
      {
        const rep = M.api?.eyeDebug?.({ overlay: false, mask: false }) ?? ES.eyeDebug({ overlay: false, mask: false });
        ES.update();
        const off = !ES.state.sprite.visible && (!ES.state.overlay || !ES.state.overlay.visible);
        (M.api?.eyeDebug ?? ES.eyeDebug)({ overlay: true, mask: true, soft: false }); ES.update();
        const sharp = !ES.state.sprite.filters && ES.state.softDone === false && ES.state.sprite.visible;
        const back = (M.api?.eyeDebug ?? ES.eyeDebug)({ soft: true }); ES.update();
        check("0.49.2 eyeDebug: mask and overlay off; soft off draws it sharp, unfiltered; all back on; a report", off && sharp && ES.state.sprite.visible && ES.state.softDone === true && !!back.flags && "blur" in back && "visionMask" in back, JSON.stringify([off, sharp, ES.state.softDone, Object.keys(rep ?? {})]));
      }
      // 0.50.0, the rebuild's step 1: the light's drawing from the eyes tints the view; nothing hidden.
      {
        game.settings.set("penumbra-wall-murals", "eyeBuild", "new"); ES.update();
        const ov = ES.state.overlay, sp2 = ES.state.sprite;
        // 0.77.0: the paint sprite, added right after the overlay (the view = behind × overlay + paint), the rebuild only.
        {
          // (The mock has no environment group to place the overlay in: a holder stands in for it.)
          const holder = new PIXI.Container(), wasP = ov?.parent ?? null;
          if (ov && !wasP) { holder.addChild(new PIXI.Container()); holder.addChild(ov); holder.addChild(new PIXI.Container()); ES.update(); }
          const pa = ES.state.paint, par = ov?.parent;
          check("0.77 paint: its sprite right after the overlay, added, shown with the rebuild", !!pa && pa.visible && pa.blendMode === PIXI.BLEND_MODES.ADD && par && pa.parent === par && par.getChildIndex(pa) === par.getChildIndex(ov) + 1 && ES.overlayMask()?.paint === ES.state.prt, JSON.stringify([!!pa, pa?.visible, pa?.blendMode, par && pa && par.getChildIndex(pa) - par.getChildIndex(ov), ES.state.paintOn, !!ov?.parent, ov?.visible, !!pa?.parent]));
          const n0 = ES.stats.paintAttached ?? 0, o0 = ES.stats.overlayAttached ?? 0; ES.update(); ES.update();
          check("0.77 paint: not moved again frame after frame", (ES.stats.paintAttached ?? 0) === n0 && (ES.stats.overlayAttached ?? 0) === o0, JSON.stringify([n0, ES.stats.paintAttached, o0, ES.stats.overlayAttached]));
          if (!wasP) { ov?.parent?.removeChild(ov); pa?.parent?.removeChild(pa); }
        }
        const rt2 = PIXI.RenderTexture.create({ width: 2000, height: 1500 });
        const c2 = new PIXI.Container(); c2.addChild(new PIXI.Graphics().beginFill(0xffffff).drawRect(0, 0, 2000, 1500).endFill());
        const wasO = ov?.parent; if (ov) c2.addChild(ov);
        renderer.render(c2, { renderTexture: rt2, clear: true });
        const q = renderer.extract.pixels(rt2), w2 = (x, y) => { const o = (y * 2000 + x) * 4; return q[o]; };
        check("0.50 step 1: the view tinted by the light's drawing from the eyes: dark behind the disc, clear beside it", w2(1400, 900) < 40 && w2(1580, 900) > 215, JSON.stringify([w2(1400, 900), w2(1580, 900)]));
        if (ov && wasO) wasO.addChild(ov);
        // Step 2 (0.51.0): the sprite hides what's solid only, sharp and unfiltered.
        {
          const c3 = new PIXI.Container(); c3.addChild(new PIXI.Graphics().beginFill(0xffffff).drawRect(0, 0, 2000, 1500).endFill());
          const wasS = sp2.parent; c3.addChild(sp2);
          renderer.render(c3, { renderTexture: rt2, clear: true });
          const q3 = renderer.extract.pixels(rt2), w3 = (x, y) => { const o = (y * 2000 + x) * 4; return q3[o]; };
          const edge = []; for (let x = 1440; x <= 1600; x += 2) edge.push(w3(x, 900));
          check("0.51 step 2: the disc (solid) hidden, beside it seen; sharp (no blur filter), its edge at most 2 greys", sp2.visible && !sp2.filters && w3(1400, 900) < 30 && w3(1580, 900) > 225 && edge.filter(g => g > 30 && g < 225).length <= 2, JSON.stringify([sp2.visible, !!sp2.filters, w3(1400, 900), w3(1580, 900), edge.join(",")]));
          if (wasS) wasS.addChild(sp2);
        }
        rt2.destroy(true);
        game.settings.set("penumbra-wall-murals", "eyeBuild", "current"); ES.update();
        check("0.50 step 1: back to current, the sprite shows again", ES.state.sprite.visible && !ES.state.noMask);
        check("0.77 paint: none with the old build", !ES.state.paint?.visible && !ES.overlayMask()?.paint);
      }
      delete canvas.blur; delete canvas.createBlurFilter;
      ES.update();
      check("blur: without Foundry's blur, multiplied in as before", !sp.filters && sp.blendMode >= 7000);
    }
    // 0.15.3 (the user: fog of war didn't follow it): while fog commits, Foundry's vision carries the eye mask, so
    // the floor the disc hides isn't recorded as explored; what was explored before stays explored.
    {
      const ES2 = await import("/scripts/mural-eye-shadow.js");
      const vision = new PIXI.Container();
      const seen = vision.addChild(new PIXI.Graphics().beginFill(0xffffff).drawRect(1100, 500, 600, 1000).endFill());
      const explored = PIXI.RenderTexture.create({ width: 2000, height: 2000 });
      const old = new PIXI.Graphics().beginFill(0xffffff).drawRect(1350, 850, 100, 100).endFill();   // explored before, behind the disc
      renderer.render(old, { renderTexture: explored, clear: true });
      const was = canvas.visibility;
      canvas.visibility = { vision };
      window.__fogCommit = () => renderer.render(vision, { renderTexture: explored, clear: false });
      const c0 = ES2.stats.fogApplied;
      new foundry.canvas.perception.FogManager().commit();
      const px = renderer.extract.pixels(explored), e = (x, y) => px[(y * 2000 + x) * 4];
      const hid = [[1400, 800], [1400, 1000], [1300, 800], [1450, 700]].filter(([x, y]) => shade(x, y) < 20);
      check("fog: the floor the disc hides isn't explored", hid.length >= 2 && hid.every(([x, y]) => e(x, y) < 30), JSON.stringify(hid.map(([x, y]) => [x, y, shade(x, y), e(x, y)])));
      check("fog: beside it and nearer the wall, explored", e(1220, 900) > 225 && e(1580, 900) > 225 && e(1400, 1120) > 225, `${e(1220, 900)} ${e(1580, 900)} ${e(1400, 1120)}`);
      check("fog: explored before stays explored", e(1400, 900) > 225, e(1400, 900));
      check("fog: the mask drawn into the commit, then taken out again", ES2.stats.fogApplied === c0 + 1 && vision.children.length === 1 && vision.children[0] === seen && !vision.filters);
      // 0.57.0, the rebuild's step 4: fog records the same solid cut as the sight shadow.
      {
        game.settings.set("penumbra-wall-murals", "eyeBuild", "new"); ES.update();
        renderer.render(new PIXI.Graphics().beginFill(0).drawRect(0, 0, 2000, 2000).endFill(), { renderTexture: explored, clear: true });
        const c1 = ES2.stats.fogApplied;
        new foundry.canvas.perception.FogManager().commit();
        const pn = renderer.extract.pixels(explored), en = (x, y) => pn[(y * 2000 + x) * 4];
        check("0.57 fog (New): behind the disc not explored, beside it explored, the mask applied once", hid.every(([x, y]) => en(x, y) < 30) && en(1220, 900) > 225 && en(1580, 900) > 225 && ES2.stats.fogApplied === c1 + 1, JSON.stringify([hid.map(([x, y]) => en(x, y)), en(1220, 900), en(1580, 900), ES2.stats.fogApplied - c1]));
        // 0.73.0 (the user): past the Frost threshold (0.3), Frost × density above it explores nothing behind.
        {
          const mf = ew.flags["penumbra-wall-murals"].mural;
          const run = (lift, frost) => {
            mf.alphaLift = lift; mf.frost = frost;
            Hooks.callAll("updateWall", ew, { flags: ew.flags }); M.flush(); ES.update();
            renderer.render(new PIXI.Graphics().beginFill(0).drawRect(0, 0, 2000, 2000).endFill(), { renderTexture: explored, clear: true });
            new foundry.canvas.perception.FogManager().commit();
            const q = renderer.extract.pixels(explored);
            return [q[(900 * 2000 + 1220) * 4], q[(900 * 2000 + 1580) * 4]];
          };
          const clear = run(0.5, 0.5), frosted = run(0.5, 0.8);
          delete mf.alphaLift; delete mf.frost;
          Hooks.callAll("updateWall", ew, { flags: ew.flags }); M.flush(); ES.update();
          check("0.73 fog: half-dense glass: Frost 0.5 (0.5 × 0.5 = 0.25, under 0.3) explored; Frost 0.8 (0.4, over) not explored", clear.every(v => v > 225) && frosted.every(v => v < 30), JSON.stringify([clear, frosted]));
          const fl = ES2._test.fogLook({ frostSeen: 0.8, look: { frost: 0 } }, 0.3).look;
          check("0.73 fog: the fog's cut carries Frost and the threshold (none under it)", fl.fogFrost === 0.8 && fl.fogThr === 0.3 && ES2._test.fogLook({ frostSeen: 0.2, look: {} }, 0.3).look.fogFrost === undefined, JSON.stringify(fl));
        }
        game.settings.set("penumbra-wall-murals", "eyeBuild", "current"); ES.update();
        renderer.render(new PIXI.Graphics().beginFill(0).drawRect(0, 0, 2000, 2000).endFill(), { renderTexture: explored, clear: true });
        renderer.render(old, { renderTexture: explored, clear: false });
      }
      // 0.15.4: the commit draws the mask for the eyes as they are now (the ticker's copy may be a frame behind the
      // token, or not drawn yet after a redraw), over the whole vision being committed (not just the view).
      {
        const key0 = ES.state.key;
        viewer.vision.data.x = 1300; viewer.center.x = 1300;   // moved; the ticker hasn't run
        new foundry.canvas.perception.FogManager().commit();
        const fk = ES2._test.fog.key ?? "";
        check("fog: the commit's mask is for the eyes now, not the ticker's last", fk.includes("eye 1300.00,") && ES.state.key === key0, `${fk.slice(0, 80)} | ${String(key0).slice(0, 80)}`);
        const fr = ES2._test.fog.layout?.rect ?? [];
        check("fog: the commit's mask covers the vision's bounds", fr[0] <= 1100 && fr[1] <= 500 && fr[0] + fr[2] >= 1700 && fr[1] + fr[3] >= 1200, JSON.stringify(fr));
        viewer.vision.data.x = 1400; viewer.center.x = 1400;
      }
      // 0.15.11: a mural that lets a little sight by (Gain 0.9: 10 %) isn't explored commit by commit (30 a second
      // while a door moves): fog records seen or not, by the token's cut (SIGHT's Limited).
      {
        ew.flags["penumbra-wall-murals"].mural.alphaGain = 0.9;
        Hooks.callAll("updateWall", ew, { flags: ew.flags }); M.flush(); ES.update();
        renderer.render(new PIXI.Graphics().beginFill(0).drawRect(0, 0, 2000, 2000).endFill(), { renderTexture: explored, clear: true });
        for (let i = 0; i < 12; i++) new foundry.canvas.perception.FogManager().commit();
        const px2 = renderer.extract.pixels(explored), e2 = (x, y) => px2[(y * 2000 + x) * 4];
        const hid2 = [[1400, 800], [1400, 1000], [1300, 800], [1450, 700]].filter(([x, y]) => shade(x, y) < 40);
        check("fog: 12 commits through 10 % sight leave it unexplored (no adding up)", hid2.length >= 2 && hid2.every(([x, y]) => e2(x, y) < 30) && e2(1580, 900) > 225, JSON.stringify(hid2.map(([x, y]) => [x, y, shade(x, y), e2(x, y)])));
        delete ew.flags["penumbra-wall-murals"].mural.alphaGain;
        Hooks.callAll("updateWall", ew, { flags: ew.flags }); M.flush(); ES.update();
      }
      // No eye shadow drawing: the commit as Foundry has it.
      game.settings.set("penumbra-wall-murals", "eyeShadow", false);
      const ap = ES2.stats.fogApplied;
      new foundry.canvas.perception.FogManager().commit();
      check("fog: without the eye shadow, Foundry's own commit", ES2.stats.fogApplied === ap && vision.children.length === 1);
      game.settings.set("penumbra-wall-murals", "eyeShadow", true);
      // 0.17.2 (EWH's report: libWrapper unregistered the wrapper): Foundry's commit is called once on every path.
      {
        let calls = 0;
        window.__fogCommit = () => { calls++; renderer.render(vision, { renderTexture: explored, clear: false }); };
        const mf = ew.flags["penumbra-wall-murals"].mural, img0 = mf.image;
        // The light's copy loaded, the eye shadow's own copy (EYE_IMAGE px) still loading: a pending mural.
        game.settings.set("penumbra-wall-murals", "quality", "1");   // the light's copy 256 px, the eye's 512: two copies
        const slow = img0 + "#slow";
        M._test.images.set(`${slow}|${ES2.EYE_IMAGE}`, { src: slow, max: ES2.EYE_IMAGE, texture: null, error: null, promise: new Promise(() => {}) });
        mf.image = slow;
        Hooks.callAll("updateWall", ew, { flags: ew.flags }); M.flush();
        await Promise.all([...M._test.images.values()].filter(e => e.src === slow && e.texture === null && e.max !== ES2.EYE_IMAGE).map(e => e.promise));
        Hooks.callAll("updateWall", ew, { flags: ew.flags }); M.flush();
        renderer.render(new PIXI.Graphics().beginFill(0).drawRect(0, 0, 2000, 2000).endFill(), { renderTexture: explored, clear: true });
        const h0 = ES2.stats.fogHeld;
        new foundry.canvas.perception.FogManager().commit();
        const px3 = renderer.extract.pixels(explored);
        check("fog: an image still loading: Foundry's commit still called (once), recording nothing", calls === 1 && ES2.stats.fogHeld === h0 + 1 && px3[(900 * 2000 + 1580) * 4] < 30 && !vision.filters && vision.children.length === 1, `${calls} ${px3[(900 * 2000 + 1580) * 4]} held ${ES2.stats.fogHeld - h0} ${JSON.stringify(ES.plan({ bound: [0, 0, 2000, 2000] }) && Object.keys(ES.plan({ bound: [0, 0, 2000, 2000] })))} ${ES.plan()?.items?.map(i => i.wall)}`);
        mf.image = img0;
        game.settings.set("penumbra-wall-murals", "quality", "auto");
        Hooks.callAll("updateWall", ew, { flags: ew.flags }); M.flush(); ES.update();
        calls = 0;
        const add = vision.addChild; vision.addChild = () => { throw new Error("boom"); };
        new foundry.canvas.perception.FogManager().commit();
        vision.addChild = add; ES2.stats.error = null;
        check("fog: our setup failing, Foundry's commit still called once, the vision as it was", calls === 1 && !vision.filters && vision.children.length === 1, calls);
        let thrown = 0; window.__fogCommit = () => { calls++; throw new Error("theirs"); };
        calls = 0;
        try { new foundry.canvas.perception.FogManager().commit(); } catch { thrown++; }
        check("fog: Foundry's commit throwing: called once, its error passed on, cleaned up", calls === 1 && thrown === 1 && !vision.filters && vision.children.length === 1, `${calls} ${thrown}`);
      }
      window.__fogCommit = null; canvas.visibility = was; explored.destroy(true);
    }
  }
  return out;
}
