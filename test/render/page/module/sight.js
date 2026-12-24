import { start } from "./start.js";

export default async function () {
  const { M, out, check, image, walls, wallDoc, mural, at } = await start();
  // ---- Sight from the image (0.12.0): v14-like edges, this client only ----
  {
    const sleep = ms => new Promise(r => setTimeout(r, ms));
    const until = async (f, ms = 2000) => { const t0 = performance.now(); while (!f() && performance.now() - t0 < ms) await sleep(20); return f(); };
    foundry.canvas.geometry = { edges: { Edge: class { constructor(a, b, o = {}) { Object.assign(this, { a, b, ...o }); } } } };
    const edges = new Map(); let refreshed = 0;
    edges.refresh = () => { refreshed++; };
    const perceived = [];
    canvas.edges = edges;
    canvas.perception = { update: o => perceived.push(o) };
    canvas.tokens = { controlled: [], placeables: [] };
    canvas.scene.walls = { get: id => walls.find(w => w.document.id === id)?.document, *[Symbol.iterator]() { yield* walls.map(w => w.document); } };
    // A 20 × 10 ft stone wall (400 px at 20 px a foot) with a diamond window in its middle (as the geometry test).
    const wc = document.createElement("canvas"); wc.width = 128; wc.height = 64;
    const wg = wc.getContext("2d");
    wg.fillStyle = "#666"; wg.fillRect(0, 0, 128, 64);
    wg.globalCompositeOperation = "destination-out"; wg.beginPath(); wg.moveTo(64, 0.2 * 64); wg.lineTo(64 + 0.15 * 128, 32); wg.lineTo(64, 0.8 * 64); wg.lineTo(64 - 0.15 * 128, 32); wg.closePath(); wg.fill();
    const win = wc.toDataURL("image/png");
    const sw = wallDoc("s1", [0, 1000, 400, 1000], { "penumbra-wall-murals": { mural: { image: win, sight: "image", blend: 3 } }, "wall-height": { bottom: 0, top: 10 } });
    const own = { id: "s1", a: { x: 0, y: 1000 }, b: { x: 400, y: 1000 }, sight: 20, light: 0, move: 20, sound: 20, direction: 0, object: { document: sw } };
    edges.set("s1", own);
    walls.push({ document: sw });
    Hooks.callAll("canvasReady");
    const piecesNow = () => [...edges.values()].filter(e => e._pwmPiece);
    await until(() => piecesNow().length >= 2);
    const ps = piecesNow().sort((p, q) => p.a.x - q.a.x);
    check("sight: the wall's own edge lets sight by (this client)", own.sight === 0 && own._pwmSight === 20, JSON.stringify([own.sight, own._pwmSight]));
    // No token: eyes at the floor + 0.9 squares (4.5 ft of 10: row 0.55): the diamond is open 0.375–0.625 of the wall.
    check("sight: two blocking pieces either side of the window", ps.length === 2 && ps.every(p => p.sight === 20 && p.light === 0 && p.move === 0 && p.sound === 0) && Math.abs(ps[0].b.x - 150) < 10 && Math.abs(ps[1].a.x - 250) < 10, JSON.stringify(ps.map(p => [p.a.x, p.b.x, p.sight])));
    await until(() => refreshed > 0 && perceived.some(o => o.initializeVision));   // the refresh comes on the next frame
    check("sight: vision refreshed (edges, then perception)", refreshed > 0 && perceived.some(o => o.initializeVision));
    check("sight: no flags v14 calls obsolete (refreshEdges)", perceived.every(o => !("refreshEdges" in o)));
    // 0.75.1: with v14's getEdges (it works the intersections out itself) the deprecated refresh isn't called.
    edges.getEdges = () => [];
    const r0 = refreshed, p0 = perceived.length;
    Hooks.callAll("canvasReady");
    await until(() => perceived.length > p0);
    check("0.75.1 sight: no CanvasEdges#refresh where getEdges is (v14), vision still refreshed", refreshed === r0 && perceived.length > p0, JSON.stringify([refreshed, r0, perceived.length, p0]));
    delete edges.getEdges;
    check("sight: the API gives the runs", game.modules.get("penumbra-wall-murals").api.sightOf(sw)?.runs?.map(r => r.kind).join() === "block,open,block");
    // A tall token (eyes over the wall's 10 ft top): no pieces, all seen past.
    const tok = { document: { elevation: 8, width: 1, height: 1, flags: {}, sight: { enabled: true } }, isOwner: true };
    canvas.tokens.controlled = [tok];
    Hooks.callAll("controlToken", tok, true);
    await until(() => piecesNow().length === 0);
    check("sight: eyes over the top see past it", piecesNow().length === 0 && own.sight === 0);
    // Eyes low (a token on the floor, 2 ft tall by Wall Height: eyes at 1.8 ft, row 0.82): under the diamond, all blocked.
    tok.document.elevation = 0; tok.document.flags = { "wall-height": { tokenHeight: 2 } };
    Hooks.callAll("updateToken", tok.document, { elevation: 0 });
    await until(() => piecesNow().length === 1);
    check("sight: eyes below the window: one blocking piece, the whole wall", piecesNow().length === 1 && piecesNow()[0].a.x === 0 && piecesNow()[0].b.x === 400, JSON.stringify(piecesNow().map(p => [p.a.x, p.b.x])));
    // Back to As the wall: the wall's own sight back, no pieces.
    sw.flags["penumbra-wall-murals"].mural.sight = "wall";
    Hooks.callAll("updateWall", sw, { flags: { "penumbra-wall-murals": { mural: { sight: "wall" } } } });
    await until(() => own._pwmSight === undefined);
    check("sight: As the wall again: its own sight back, no pieces", own.sight === 20 && own._pwmSight === undefined && piecesNow().length === 0);
    // 0.66.0 (found live): Alpha Lift 1, nothing lets light by: the wall's own edge stops light (this client); back at 0.
    perceived.length = 0;
    sw.flags["penumbra-wall-murals"].mural.alphaLift = 1; sw.flags["penumbra-wall-murals"].mural.sight = "image";
    Hooks.callAll("updateWall", sw, { flags: { "penumbra-wall-murals": { mural: { alphaLift: 1, sight: "image" } } } });
    await until(() => own.light === 20);
    await sleep(80);
    check("0.67 sight: a mural letting nothing by keeps its wall's own sight (no pieces, no eye shadow)", own.sight === 20 && own._pwmSight === undefined && piecesNow().length === 0 && M.solidSight(sw), JSON.stringify([own.sight, own._pwmSight, piecesNow().length]));
    await until(() => perceived.some(o => o.initializeLighting));
    check("0.66 light: a mural letting no light by stops light on its wall, lighting refreshed", own.light === 20 && own._pwmLight === 0 && perceived.some(o => o.initializeLighting), JSON.stringify([own.light, own._pwmLight, perceived]));
    sw.flags["penumbra-wall-murals"].mural.alphaLift = 0;
    Hooks.callAll("updateWall", sw, { flags: { "penumbra-wall-murals": { mural: { alphaLift: 0 } } } });
    await until(() => own._pwmLight === undefined);
    check("0.66 light: the window back (Lift 0): its light put back", own.light === 0 && own._pwmLight === undefined, JSON.stringify([own.light, own._pwmLight]));
    await until(() => own.sight === 0);
    check("0.67 sight: the window back: sight from the image again", own.sight === 0 && own._pwmSight === 20, JSON.stringify([own.sight, own._pwmSight]));
    sw.flags["penumbra-wall-murals"].mural.sight = "wall";
    Hooks.callAll("updateWall", sw, { flags: { "penumbra-wall-murals": { mural: { sight: "wall" } } } });
    await until(() => own._pwmSight === undefined);
    // The mural off: the same (a plain wall).
    sw.flags["penumbra-wall-murals"].mural.sight = "image"; sw.flags["penumbra-wall-murals"].mural.enabled = false;
    Hooks.callAll("updateWall", sw, { flags: { "penumbra-wall-murals": { mural: { enabled: false } } } });
    await sleep(120);
    check("sight: mural off, the wall's own sight", own.sight === 20 && piecesNow().length === 0);
    // 0.13.3: v14 doesn't key a wall's edge by the wall's id (Foundry showed sight doing nothing). Its key is the edge's
    // own; a Level's collection holds the same edge. Both get the pieces; every copy of the own edge lets sight by.
    {
      const sw2 = wallDoc("s2", [0, 1200, 400, 1200], { "penumbra-wall-murals": { mural: { image: win, sight: "image", blend: 3 } }, "wall-height": { bottom: 0, top: 10 } });
      const own2 = { id: "Wall.s2", a: { x: 0, y: 1200 }, b: { x: 400, y: 1200 }, sight: 20, light: 0, move: 20, sound: 20, direction: 0 };
      const ref2 = { ...own2 };   // the wall's own reference, a separate copy
      sw2.object = { document: sw2, edge: ref2 }; own2.object = sw2.object;
      const lvlEdges = new Map(); lvlEdges.set("Wall.s2", own2);
      canvas.scene.levels = [{ edges: lvlEdges }];
      edges.set("Wall.s2", own2);
      walls.push({ document: sw2 });
      tok.document.elevation = 0; tok.document.flags = {};   // eyes at 4.5 ft: the window's row
      canvas.tokens.controlled = [];
      Hooks.callAll("updateWall", sw2, { flags: { "penumbra-wall-murals": { mural: { sight: "image" } } } });
      const p2 = E => [...E.values()].filter(e => e._pwmPiece && e.id.includes(".s2."));
      await until(() => p2(edges).length >= 2);
      check("sight (v14 keys): the edge found by its own id, its sight let by", own2.sight === 0 && own2._pwmSight === 20 && ref2.sight === 0, JSON.stringify([own2.sight, ref2.sight]));
      check("sight (v14 keys): pieces either side of the window, in the Level's collection too", p2(edges).length === 2 && p2(lvlEdges).length === 2 && p2(edges).every(e => p2(lvlEdges).includes(e)));
      sw2.flags["penumbra-wall-murals"].mural.sight = "wall";
      Hooks.callAll("updateWall", sw2, { flags: { "penumbra-wall-murals": { mural: { sight: "wall" } } } });
      await until(() => own2._pwmSight === undefined);
      check("sight (v14 keys): As the wall again, every copy back", own2.sight === 20 && ref2.sight === 20 && p2(edges).length === 0 && p2(lvlEdges).length === 0);
      walls.splice(walls.findIndex(w => w.document === sw2), 1);
      edges.delete("Wall.s2");
      canvas.scene.levels = undefined;
    }
    // A door: not yet (its edges are Slow Doors').
    delete sw.flags["penumbra-wall-murals"].mural.enabled; sw.door = 1;
    Hooks.callAll("updateWall", sw, { door: 1 });
    await sleep(120);
    check("sight: not on doors yet", own.sight === 20 && piecesNow().length === 0 && game.modules.get("penumbra-wall-murals").api.sightOf(sw) === null);
    sw.door = 0;
    // Deleted: its pieces go.
    canvas.tokens.controlled = []; Hooks.callAll("controlToken", tok, false);
    Hooks.callAll("updateWall", sw, { door: 0 });
    await until(() => piecesNow().length >= 2);
    walls.splice(walls.findIndex(w => w.document === sw), 1);
    Hooks.callAll("deleteWall", sw);
    check("sight: a deleted wall's pieces go", piecesNow().length === 0);
    // The sheet: a Sight select in Image; on a door it's locked; the card draws the eye line (green in the window).
    walls.push({ document: sw });
    const sf = document.createElement("form");
    sf.innerHTML = `<fieldset><select name="light"><option value="0" selected>None</option></select><select name="door"><option value="0" selected>None</option><option value="1">Door</option></select></fieldset><footer class="form-footer"></footer>`;
    document.body.append(sf);
    const sapp = { document: sw, element: sf, setPosition() {} };
    Hooks.callAll("renderWallConfig", sapp, sf);
    const sel = sf.querySelector(`select[name="flags.penumbra-wall-murals.mural.sight"]`);
    check("sight: the sheet's Sight select, From the image", sel?.value === "image" && !sel.disabled);
    await sleep(150);
    // The card: the eye line at row 0.55 of the wall, green in the window's middle, red at the ends.
    const cardCnv = sf.querySelector(".pwm-pv-card-canvas");
    const cg = cardCnv.getContext("2d");
    const inner = (() => { const d = cg.getImageData(0, 0, cardCnv.width, cardCnv.height).data; let best = null;
      for (let y = 0; y < cardCnv.height; y++) for (let x = 0; x < cardCnv.width; x++) { const o = (y * cardCnv.width + x) * 4; if (d[o + 1] > 200 && d[o] < 100 && d[o + 2] < 160) { best ??= { y, x0: x, x1: x }; if (y === best.y) best.x1 = x; } }
      return best; })();
    check("sight: the card draws a green eye line in the window", !!inner && inner.x1 - inner.x0 > 10, JSON.stringify(inner));
    // 0.21.0 (the user: below a 4 ft top the line vanished): eyes above the top, the line still drawn (dashed) above the wall.
    {
      const CP = await import("/scripts/card-preview.js");
      const c2 = document.createElement("canvas");
      const r2 = CP.drawCard(c2, { pixels: null, look: {}, length: 20, height: 3, box: { length: 20, height: 20 }, width: 260, maxHeight: 320, frame: 6, sight: { eye: 5, v: -0.7, runs: [{ from: 0, to: 1, kind: "open" }] } });
      check("sight: eyes over a low wall, the eye line drawn above it", Number.isFinite(r2.eyeY) && r2.eyeY < r2.inner.y && r2.eyeY > 0, JSON.stringify([r2.eyeY, r2.inner]));
    }
    // 0.24.0 (the user: the eye line only moved once a knob was touched): a selected token raised moves it, no edit.
    {
      const rowOf = () => { const d = cg.getImageData(0, 0, cardCnv.width, cardCnv.height).data;
        for (let y = 0; y < cardCnv.height; y++) for (let x = 0; x < cardCnv.width; x++) { const o = (y * cardCnv.width + x) * 4; if (d[o + 1] > 200 && d[o] < 100 && d[o + 2] < 160) return y; } return null; };
      const before = rowOf();
      const tk = { document: { id: "eyeTok", elevation: 0, width: 1, height: 1, flags: {}, sight: { enabled: true } }, isOwner: true, vision: { data: { x: 300, y: 300 } }, center: { x: 300, y: 300 }, destroyed: false };
      const was = canvas.tokens.controlled;
      canvas.tokens.controlled = [tk]; canvas.tokens.placeables = [...(canvas.tokens.placeables ?? []), tk];
      Hooks.callAll("controlToken", tk, true);
      await sleep(80);
      const sel1 = rowOf();
      tk.document.elevation = 1;
      Hooks.callAll("updateToken", tk.document, { elevation: 1 });
      await sleep(80);
      const raised = rowOf();
      check("0.24: the card's eye line follows the selected token raised, with no edit", Number.isFinite(sel1) && Number.isFinite(raised) && raised < sel1, `${before} → selected ${sel1} → raised ${raised}`);
      tk.document.elevation = 0;
      Hooks.callAll("refreshToken", tk);
      await sleep(80);
      check("0.24: and back down on its refresh", rowOf() === sel1, `${rowOf()} vs ${sel1}`);
      canvas.tokens.controlled = was; canvas.tokens.placeables = canvas.tokens.placeables.filter(t => t !== tk);
      Hooks.callAll("controlToken", tk, false);
    }
    const doorSel = sf.querySelector('select[name="door"]');
    doorSel.value = "1"; doorSel.dispatchEvent(new Event("change", { bubbles: true }));
    check("sight: on a door without Slow Doors' image bars (no Slow Doors, not @door), dimmed with a note, still settable", !sel.disabled && sel.closest(".pwm-row")?.classList.contains("pwm-na") && sel.closest(".pwm-row")?.dataset.tooltip?.includes("SightDoorOff"));
    sf.remove();
  }

  // ---- 0.13.1: a deleted wall's mural goes at once, even while Foundry still lists its placeable ----
  {
    const sleep = ms => new Promise(r => setTimeout(r, ms));
    const ghost = wallDoc("ghost", [0, 2000, 300, 2000], { "penumbra-wall-murals": { mural: { image, blend: 3 } }, "wall-height": { bottom: 0, top: 10 } });
    walls.push({ document: ghost });
    Hooks.callAll("createWall", ghost);
    M.flush();
    check("ghost: a new wall's mural is listed", M._test.currentMurals().some(e => e.wall === "ghost"));
    Hooks.callAll("deleteWall", ghost);   // its placeable still in the list, as Foundry may have it during the hook
    M.flush();
    check("ghost: deleted, gone at once (placeable still listed)", !M._test.currentMurals().some(e => e.wall === "ghost"));
    walls.splice(walls.findIndex(w => w.document === ghost), 1);
    await sleep(100);
    check("ghost: and after the second look", !M._test.currentMurals().some(e => e.wall === "ghost"));
  }

  // ---- Glass (0.13.0; 0.19.0 no Glass box): the view through glass, frosted sight, the sheet's Alpha and Effects ----
  {
    const sleep = ms => new Promise(r => setTimeout(r, ms));
    const until = async (f, ms = 2000) => { const t0 = performance.now(); while (!f() && performance.now() - t0 < ms) await sleep(20); return f(); };
    const edges = canvas.edges;
    // The same diamond window as above, on a wall at y = 1400 (x 0–400), Sight from the image, tinted.
    const wc = document.createElement("canvas"); wc.width = 128; wc.height = 64;
    const wg = wc.getContext("2d");
    wg.fillStyle = "#666"; wg.fillRect(0, 0, 128, 64);
    wg.globalCompositeOperation = "destination-out"; wg.beginPath(); wg.moveTo(64, 0.2 * 64); wg.lineTo(64 + 0.15 * 128, 32); wg.lineTo(64, 0.8 * 64); wg.lineTo(64 - 0.15 * 128, 32); wg.closePath(); wg.fill();
    const mural = { image: wc.toDataURL("image/png"), sight: "image", tint: "#80c0ff" };
    const gw = wallDoc("g1", [0, 1400, 400, 1400], { "penumbra-wall-murals": { mural }, "wall-height": { bottom: 0, top: 10 } });
    const own = { id: "g1", a: { x: 0, y: 1400 }, b: { x: 400, y: 1400 }, sight: 20, light: 0, move: 20, sound: 20, direction: 0, object: { document: gw } };
    edges.set("g1", own);
    walls.push({ document: gw });
    const tok = { document: { elevation: 0, width: 1, height: 1, flags: {}, sight: { enabled: true } }, isOwner: true, vision: { data: { x: 200, y: 1600 } }, center: { x: 200, y: 1600 } };
    canvas.tokens.controlled = [tok];
    Hooks.callAll("controlToken", tok, true);
    M._test.markDirty?.(); Hooks.callAll("updateWall", gw, { flags: { "penumbra-wall-murals": { mural } } });
    const api = game.modules.get("penumbra-wall-murals").api;
    await until(() => !!api.glassOf(gw));
    check("glass: tintsLight: the window lets light through", api.tintsLight(gw) === true);
    const g2 = api.glassOf(gw) ?? {};
    check("glass: glassOf gives the Tint and Frost", g2.glass === true && g2.tint === "#80c0ff" && g2.tintStrength === 1 && g2.frost === 0, JSON.stringify({ ...g2, mean: undefined }));
    // The view through it: one region, over the window's see-through span only (x ≈ 150–250 at eye level), beyond it.
    const regs = () => M._test.glassRegions().filter(r => r.id === "g1");
    await until(() => regs().length === 1);
    const r = regs()[0];
    const xs = r ? [r.points[0], r.points[2]].sort((a, b) => a - b) : [];
    check("glass view: one region, over the window's span", !!r && Math.abs(xs[0] - 150) < 12 && Math.abs(xs[1] - 250) < 12 && r.points[5] < 1400, JSON.stringify(r?.points?.map(Math.round)));
    check("glass view: tinted by Tint", !!r && Math.abs(r.tint[0] - 128 / 255) < 1e-3 && Math.abs(r.tint[1] - 192 / 255) < 1e-3 && Math.abs(r.tint[2] - 1) < 1e-6, JSON.stringify(r?.tint));
    // Frosted (0.7): sight through the window is Limited (shapes, no detail).
    mural.frost = 0.7;
    Hooks.callAll("updateWall", gw, { flags: { "penumbra-wall-murals": { mural: { frost: 0.7 } } } });
    const lim = () => [...edges.values()].filter(e => e._pwmPiece && e.id.includes(".g1.") && e.sight === 10);
    await until(() => lim().length === 1);
    check("glass: frosted, sight through the window is Limited", lim().length === 1 && Math.abs(lim()[0].a.x - 150) < 12, JSON.stringify(lim().map(e => [e.a.x, e.b.x, e.sight])));
    check("glass: frosted, the API says so", api.sightOf(gw)?.frosted === true && api.sightOf(gw).runs.map(x => x.kind).join() === "block,limited,block");
    // No Tint, no Frost: no view drawn (nothing to tint or blur), sight through the window open again; still glass
    // for Slow Doors (the hole lets light through).
    mural.frost = 0; mural.tint = "#ffffff";
    Hooks.callAll("updateWall", gw, { flags: { "penumbra-wall-murals": { mural: { frost: 0, tint: "#ffffff" } } } });
    await until(() => lim().length === 0 && regs().length === 0);
    check("glass: no Tint or Frost: no view, the window open, still see-through", api.tintsLight(gw) === true && regs().length === 0 && lim().length === 0);
    // 0.46.0: Glass dropped (the user): glassParts null whatever the flag says.
    mural.glassParts = "bars";
    Hooks.callAll("updateWall", gw, { flags: { "penumbra-wall-murals": { mural: { glassParts: "bars" } } } });
    check("0.46: glassParts null even with an old Bars flag", api.glassParts(gw) === null && (api.glassOf(gw) ?? {}).glassParts === null);
    mural.glassParts = "none";
    Hooks.callAll("updateWall", gw, { flags: { "penumbra-wall-murals": { mural: { glassParts: "none" } } } });
    check("0.24: glassParts null for a wall with no mural", api.glassParts("nope") === null);
    // 0.19.0: no image, no mural (no plain pane).
    const pane = wallDoc("p1", [600, 1400, 800, 1400], { "penumbra-wall-murals": { mural: { image: "", tint: "#ff0000" } }, "wall-height": { bottom: 0, top: 10 } });
    walls.push({ document: pane });
    Hooks.callAll("updateWall", pane, { flags: { "penumbra-wall-murals": { mural: { tint: "#ff0000" } } } });
    await sleep(60);
    check("glass: no image is no mural (0.19.0: no plain pane)", !M._test.currentMurals().some(e => e.wall === "p1") && api.tintsLight(pane) === false);
    // 0.13.1: a Slow Doors door with Mural glass: Slow Doors still draws its view until its handshake says otherwise.
    const gdoor = wallDoc("gd", [600, 1600, 800, 1600], { "penumbra-wall-murals": { mural: { image: mural.image, tint: "#ff0000" } }, "wall-height": { bottom: 0, top: 10 } });
    gdoor.door = 1; gdoor.ds = 0;
    walls.push({ document: gdoor });
    canvas.tokens.controlled = [{ ...tok, vision: { data: { x: 700, y: 1800 } }, center: { x: 700, y: 1800 } }];
    const sdWas = mods["slow-doors"];
    mods["slow-doors"] = { active: true, api: { doorPieces: () => null } };
    Hooks.callAll("updateWall", gdoor, { flags: {} });
    await until(() => M._test.currentMurals().some(e => e.wall === "gd"));
    const gdRegions = () => M._test.glassRegions().filter(r => String(r.id).startsWith("gd"));
    check("glass view: a Slow Doors door, no handshake: left to Slow Doors (no double tint)", gdRegions().length === 0);
    mods["slow-doors"].api.leavesGlassViewToMurals = true;
    check("glass view: Slow Doors' handshake: murals draw it", gdRegions().length >= 1, JSON.stringify(M._test.glassRegions().map(r => r.id)));
    mods["slow-doors"] = sdWas;
    check("glass view: without Slow Doors, a door's glass view is murals'", gdRegions().length >= 1);
    walls.splice(walls.findIndex(w => w.document === gdoor), 1);
    // No viewer (a GM with nothing selected): no view.
    canvas.tokens.controlled = [];
    check("glass view: no viewer, none", M._test.glassRegions().length === 0);
    walls.splice(walls.findIndex(w => w.document === pane), 1);
    walls.splice(walls.findIndex(w => w.document === gw), 1);
    edges.delete("g1");
    Hooks.callAll("deleteWall", gw);
    // The sheet (0.19.0): Alpha (Invert, Lift, Gain) and Effects (Frost %, Ripple %); Ripple makes the card play.
    const gform = document.createElement("form");
    gform.innerHTML = `<fieldset><select name="light"><option value="20" selected>Normal</option><option value="0">None</option></select></fieldset><footer class="form-footer"></footer>`;
    document.body.append(gform);
    const gdoc = wallDoc("g2", [0, 0, 200, 0], { "penumbra-wall-murals": { mural: { image: "", enabled: false } } });
    walls.push({ document: gdoc });
    Hooks.callAll("renderWallConfig", { document: gdoc, element: gform, setPosition() {} }, gform);
    const rows = key => [...gform.querySelectorAll(`[data-pwm-key="${key}"] .pwm-grid > .pwm-row`)].map(r => r.textContent.trim().replace(/\s+/g, " ").split(" ")[0].split(".").pop());
    check("sheet: Alpha's rows: Gain, Gamma, Lift, Invert (0.39.0)", rows("pwm:alpha").join() === "AlphaGain,AlphaGamma,AlphaLift,AlphaInvert", rows("pwm:alpha").join());
    // 0.24.0 (the user): Frost under Image (after Sight and Glass); Ripple in Motion, laid out as the gobo's.
    check("sheet: Image's rows: Source, Image, Pattern, Size, Gap, Gap Y, Randomness, Seed (0.39.0)", rows("pwm:image").join() === "Source,Image,Pattern,PatternSize,PatternGap,PatternGapY,PatternRandom,PatternSeed", rows("pwm:image").join());
    check("sheet: Wall's rows: Thickness, Face, Sight, Sight density, Sight tint, Frost (0.48.0)", rows("pwm:wall").join() === "Thickness,Face,Sight,SightDensity,SightTint,Frost", rows("pwm:wall").join());
    const mrows = [...gform.querySelectorAll('[data-pwm-key="pwm:motion"] .pwm-grid > .pwm-row')].map(r => [...r.classList].find(c => c.startsWith("pwm-fx-"))?.slice(7) ?? r.querySelector("[name]")?.name.split(".").pop());
    check("sheet: Motion's rows as the gobo's (Spin … Ripple tint), then Sway", mrows.join() === "spin,drift,driftAngle,pulse,pulseSpeed,pulseShape,swirl,swirlRadius,swirlSpeed,ripple,rippleSize,rippleSpeed,rippleAngle,rippleTint,amount,speed,gust", mrows.join());
    {
      const WS = await import("/scripts/wall-sheet.js");
      const fld = k => gform.querySelector(`[name="flags.penumbra-wall-murals.mural.${k}"]`);
      const resettable = ["drift", "pulseSpeed", "swirlRadius", "spin", "rippleSize", "thickness", "frost"];
      check("0.24: right-click Reset on curved sliders too (Drift, Pulse speed, Swirl size…)", resettable.every(k => WS.menuDefaultOf(fld(k)) === ""), resettable.map(k => `${k}:${WS.menuDefaultOf(fld(k))}`).join(" "));
      check("0.24: Tint resets to white; selects and boxes have no Reset", WS.menuDefaultOf(fld("tint")) === "#ffffff" && WS.menuDefaultOf(fld("alphaInvert")) === undefined);
    }
    check("sheet: Colour's rows: Gain, Gamma, Lift, Saturation, Tint, Invert (0.39.0)", rows("pwm:colour").join() === "ColourGain,ColourGamma,ColourLift,Saturation,Tint,ColourInvert", rows("pwm:colour").join());
    check("sheet: no Glass box", !gform.querySelector(".pwm-glass-on") && !gform.querySelector('[name="flags.penumbra-wall-murals.mural.glassOn"]'));
    const { kit } = await import("/scripts/wall-sheet.js");
    // 0.23.0 (kit 1.9.0, the user: plain numbers over %): Frost, Ripple and Vivid are 0–1 rows; no % anywhere in the section.
    const box = k => gform.querySelector(`.pwm-mural [name="flags.penumbra-wall-murals.mural.${k}"]`);
    // The row's slider (kit 1.10: the named field can be a hidden box behind a curved slider; Ripple's ends are the kit's).
    const span = k => { const r = box(k)?.closest(".pwm-row")?.querySelector('input[type="range"]'); const w = kit.weightedOf?.(box(k)); return w ? [w.valueAt(0), w.valueAt(1)] : r ? [Number(r.min), Number(r.max)] : null; };
    check("sheet: Frost, Ripple as plain 0–1 numbers; Tint's default white",
      ["frost", "ripple"].every(k => span(k)?.join() === "0,1")
      && gform.querySelector('[data-pwm-key="pwm:colour"] [name="flags.penumbra-wall-murals.mural.tint"]')?.value === "#ffffff",
      JSON.stringify(["frost", "ripple"].map(span)));
    check("sheet: no % unit left in the Mural section", ![...gform.querySelectorAll(".pwm-mural .pwm-unit")].some(u => u.textContent.trim() === "%"),
      [...gform.querySelectorAll(".pwm-mural .pwm-unit")].map(u => u.textContent.trim()).join("|"));
    check("sheet: one named field per row (the box and slider aren't saved twice)", ["frost", "ripple"].every(k => box(k).closest(".pwm-row").querySelectorAll("[name]").length === 1));
    const en = gform.querySelector(".pwm-legend-toggle");
    en.checked = true; en.dispatchEvent(new Event("change", { bubbles: true }));
    await sleep(350);
    const inv = gform.querySelector('[name="flags.penumbra-wall-murals.mural.alphaInvert"]');
    inv.checked = true; inv.dispatchEvent(new Event("change", { bubbles: true }));
    await sleep(60);
    check("sheet: Invert saves as a box", inv.type === "checkbox" && M._test.currentMurals?.() !== undefined);
    const rip = box("ripple");
    rip.value = "0.5"; rip.dispatchEvent(new Event("change", { bubbles: true }));
    check("sheet: Ripple 0.5 typed saves 0.5", gform.querySelector('[name="flags.penumbra-wall-murals.mural.ripple"]').value === "0.5");
    await sleep(60);
    // 0.22.0: the kit's card draws on its next frames. (0.23.0: kit 1.9.0 has no size container on the card, so
    // Murals' 0.22.0 override is gone.)
    for (let i = 0; i < 3; i++) await new Promise(r => requestAnimationFrame(r));
    check("sheet: Ripple makes the card play", !gform.querySelector('[data-pwm-pv="play"]').hidden);
    // Kit 1.6: the section's on/off box is the kit's legend box (after the title), and off dims the body once.
    {
      const lg = gform.querySelector("fieldset.pwm-mural > legend"), box = lg?.querySelector(".pwm-legend-toggle");
      check("kit 1.6: the legend's box after the word Mural, named enabled", !!box && lg.querySelector(".pwm-legend-title")?.compareDocumentPosition(box) & Node.DOCUMENT_POSITION_FOLLOWING && box.name === "flags.penumbra-wall-murals.mural.enabled");
      check("kit 1.6: sub-heads are the kit's (same keys)", [...gform.querySelectorAll("fieldset.pwm-mural .pwm-sub")].map(d => d.dataset.pwmKey).join() === "pwm:image,pwm:wall,pwm:colour,pwm:alpha,pwm:placement,pwm:motion" && !!gform.querySelector('.pwm-sub[data-pwm-key="pwm:placement"] .pwm-pv-place'));
    }
    // Kit 1.6: Game Settings: this module's rows compact, with their short description; another module's untouched.
    {
      const sform = document.createElement("form");
      sform.innerHTML = `<div class="form-group"><label>PENUMBRA_MURALS.EyeShadow.Name</label><div class="form-fields"><input type="checkbox" name="penumbra-wall-murals.eyeShadow"></div><p class="hint">long hint</p></div>
        <div class="form-group"><label>Other</label><div class="form-fields"><input name="other-module.x"></div><p class="hint">theirs</p></div>`;
      document.body.append(sform);
      game.settings.settings = new Map([["penumbra-wall-murals.eyeShadow", { name: "PENUMBRA_MURALS.EyeShadow.Name" }]]);
      game.i18n.has = k => k === "PENUMBRA_MURALS.EyeShadow.Short";
      Hooks.callAll("renderSettingsConfig", { element: sform }, sform);
      const [mine, theirs] = sform.querySelectorAll(".form-group");
      check("kit 1.6: our setting compact, its short description shown", mine.classList.contains("pwm-setting") && !!mine.querySelector(".pwm-setting-short") && !theirs.classList.contains("pwm-setting"), mine.outerHTML.slice(0, 300));
      game.settings.settings = undefined; delete game.i18n.has;
      sform.remove();
    }
    walls.splice(walls.findIndex(w => w.document === gdoc), 1);
    gform.remove();
  }
  return out;
}
