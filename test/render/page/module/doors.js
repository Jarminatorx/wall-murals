import { start, addWall } from "./start.js";

export default async function () {
  const { M, out, check, image, walls, mural, lights, make, lamp, at, flushAll } = await start();
  const far = make("far", { x: 1800, y: 100, dim: 200, elevation: 10 }, { document: { documentName: "AmbientLight", elevation: 10 } });
  M.flush();

  // ---- Doors (0.5.0) ----
  const door = { id: "d1", c: [300, 600, 500, 600], door: 1, ds: 0, light: 0, animation: { texture: image },
    flags: { "penumbra-wall-murals": { mural: { image: "@door", sight: "wall" } }, "wall-profile": { bottom: 0, top: 8 } } };
  addWall(walls, door);
  window.CONST.WALL_DOOR_STATES = { CLOSED: 0, OPEN: 1, LOCKED: 2 };
  Hooks.callAll("createWall", door);
  M.flush();
  const doorMurals = () => M._test.currentMurals().filter(e => e.wall === "d1");
  check("door: @door uses the door's own image", M.imageSrc(door) === image && doorMurals().length === 1);
  check("door, closed (no Slow Doors): casts along the wall", JSON.stringify([doorMurals()[0].mural.ax, doorMurals()[0].mural.bx, doorMurals()[0].mural.u0, doorMurals()[0].mural.u1]) === "[300,500,0,1]");
  // Open, no Slow Doors (0.6.0): core's leaf where it stands open (Slow Doors 1.44.1's coreDoorLeaves).
  const seg = e => [e.mural.ax, e.mural.ay, e.mural.bx, e.mural.by].map(v => Math.round(v));
  door.ds = 1; Hooks.callAll("updateWall", door, { ds: 1 }); M.flush();
  check("door, open swing (no Slow Doors): the leaf swung 90° about its hinge", doorMurals().length === 1 && seg(doorMurals()[0]).join() === "300,600,300,800", doorMurals().map(seg).join(" | "));
  door.animation = { texture: image, type: "swing", double: true };
  Hooks.callAll("updateWall", door, { animation: door.animation }); M.flush();
  check("door, open double swing: two leaves, each its half", doorMurals().length === 2 && doorMurals()[0].mural.u1 === 0.5 && seg(doorMurals()[0]).join() === "300,600,300,700" && seg(doorMurals()[1]).join() === "500,700,500,600", doorMurals().map(seg).join(" | "));
  door.animation = { texture: image, type: "slide" };
  Hooks.callAll("updateWall", door, { animation: door.animation }); M.flush();
  check("door, open slide: slid into the wall, nothing", doorMurals().length === 0);
  door.animation = { texture: image, type: "ascend" };
  Hooks.callAll("updateWall", door, { animation: door.animation }); M.flush();
  check("door, open ascend: raised by its height into the lintel, nothing", doorMurals().length === 0);
  door.ds = 0; Hooks.callAll("updateWall", door, { ds: 0 }); M.flush();
  check("door, shut ascend: along the wall", doorMurals().length === 1 && seg(doorMurals()[0]).join() === "300,600,500,600");
  door.animation = { texture: image, type: "slide" };
  door.ds = 1; Hooks.callAll("updateWall", door, { ds: 1 }); M.flush();
  door.animation = { texture: image };
  door.ds = 0; Hooks.callAll("updateWall", door, { ds: 0 }); M.flush();
  check("door, shut again: the whole door", doorMurals().length === 1 && doorMurals()[0].mural.u0 === 0 && doorMurals()[0].mural.u1 === 1);
  // Slow Doors holding it: a double door swinging.
  let answer = null;
  mods["slow-doors"] = { active: true, api: { isDoorMoving: () => false, doorPieces: d => (d.id === "d1" ? answer : null) } };
  answer = { state: "moving", open: 0.5, pieces: [
    { segment: [300, 600, 330, 670], u: [0, 0.5] },
    { segment: [500, 600, 470, 670], u: [0.5, 1], bottom: 1, top: 6 },
    { segment: [400, 600, 400, 640], u: null }
  ] };
  Hooks.callAll("wallProfile.edgesChanged");
  M.flush();
  const ps = doorMurals();
  check("Slow Doors: one mural per leaf, each its slice", ps.length === 2 && ps[0].mural.u0 === 0 && ps[0].mural.u1 === 0.5 && ps[1].mural.u0 === 0.5 && ps[1].mural.u1 === 1, JSON.stringify(ps.map(e => [e.mural.u0, e.mural.u1])));
  check("Slow Doors: a piece with u null casts nothing", !ps.some(e => e.mural.ax === 400));
  check("Slow Doors: a leaf's own bottom / top", ps[1].mural.bottom === 20 && ps[1].mural.top === 120 && ps[0].mural.top === 160, JSON.stringify(ps.map(e => [e.mural.bottom, e.mural.top])));
  check("Slow Doors: pieces cast within the wall's height", ps.every(e => e.mural.castBottom >= 0 && e.mural.castTop <= 160));
  check("Slow Doors: the lamp's mask has the door", M._test.stateOf(lamp).walls.has("d1"));
  // Ascend (Slow Doors 1.43.0): the leaf shifted up by open × Door Height, past the wall's 8 ft top.
  answer = { state: "moving", open: 0.4, pieces: [{ segment: [300, 600, 500, 600], u: [0, 1], bottom: 3, top: 11 }] };
  Hooks.callAll("wallProfile.edgesChanged"); M.flush();
  const up = doorMurals()[0]?.mural;
  check("Ascend: the image stays on the leaf (3–11 ft), only 3–8 ft casts", up && up.bottom === 60 && up.top === 220 && up.castBottom === 60 && up.castTop === 160, up && JSON.stringify([up.bottom, up.top, up.castBottom, up.castTop]));
  answer = { state: "moving", open: 1, pieces: [{ segment: [300, 600, 500, 600], u: [0, 1], bottom: 8.5, top: 16.5 }] };
  Hooks.callAll("wallProfile.edgesChanged"); M.flush();
  check("Ascend: a leaf wholly in the lintel casts nothing", doorMurals().length === 0);
  // 0.39.0 (the user: motions froze after a door moved): a spinning door mural, open with nothing casting (the
  // motion ticker stops), then shut again: its motions start again by themselves.
  {
    const keep = door.flags["penumbra-wall-murals"].mural.spin;
    door.flags["penumbra-wall-murals"].mural.spin = 30;
    Hooks.callAll("updateWall", door, { flags: { "penumbra-wall-murals": { mural: { spin: 30 } } } }); M.flush();
    M._test.run.last = 0; M._test.swayTick();
    const stopped = !M._test.run.stop;
    answer = { state: "moving", open: 0.5, pieces: [{ segment: [300, 600, 500, 600], u: [0, 1] }] };
    Hooks.callAll("wallProfile.edgesChanged"); M.flush();
    check("0.39 door: motions run again once the door has pieces (no knob touched)", stopped && !!M._test.run.stop, `stopped ${stopped} ticker ${!!M._test.run.stop}`);
    door.flags["penumbra-wall-murals"].mural.spin = keep;
    Hooks.callAll("updateWall", door, { flags: { "penumbra-wall-murals": { mural: { spin: keep } } } }); M.flush();
    answer = { state: "moving", open: 1, pieces: [{ segment: [300, 600, 500, 600], u: [0, 1], bottom: 8.5, top: 16.5 }] };
    Hooks.callAll("wallProfile.edgesChanged"); M.flush();
  }
  check("edgesChanged: lights near the door redraw, far ones don't", M._test.nearDoor(lamp, door) && !M._test.nearDoor(far, door));
  // Fully open: the leaf still stands, swung to its open place, and casts from there.
  answer = { state: "open", open: 1, pieces: [{ segment: [300, 600, 300, 800], u: [0, 1] }] };
  Hooks.callAll("wallProfile.edgesChanged"); M.flush();
  const swung = doorMurals();
  check("Slow Doors: a fully open leaf still casts, from where it swung to", swung.length === 1 && swung[0].mural.bx === 300 && swung[0].mural.by === 800, JSON.stringify(swung.map(e => [e.mural.ax, e.mural.ay, e.mural.bx, e.mural.by])));
  // 0.9.0: the doorway (Slow Doors' Door Bottom / Top): the image on it, the wall round it solid (Fill, solid on doors).
  answer = { state: "closed", open: 0, live: false, doorway: { bottom: 0, top: 6 }, pieces: [{ segment: [300, 600, 500, 600], u: [0, 1] }] };
  Hooks.callAll("wallProfile.edgesChanged"); M.flush();
  let dm = M._test.currentMurals().filter(e => e.wall === "d1");
  const leaf = dm.find(e => e.id === "d1#0")?.mural, above = dm.find(e => e.id === "d1#above")?.mural;
  check("doorway: the leaf's image on the doorway (0–6 ft), not the wall (0–8 ft)", leaf && leaf.bottom === 0 && leaf.top === 120 && leaf.castTop === 120, leaf && JSON.stringify([leaf.bottom, leaf.top, leaf.castTop]));
  check("doorway: the wall above it a solid stretch (6–8 ft), Fill solid by default on doors", above?.solid === true && above.bottom === 120 && above.top === 160 && above.look.fillOpacity === 1 && !dm.some(e => e.id === "d1#below"));
  // 0.12.0: shut, the leaf and the wall above lie on one line: one group (added up, no strip of light at the seam).
  const gLeaf = dm.find(e => e.id === "d1#0"), gAbove = dm.find(e => e.id === "d1#above");
  check("seam: a shut leaf and the wall above share a line group", !!gLeaf?.group && gLeaf.group === gAbove?.group, JSON.stringify([gLeaf?.group, gAbove?.group]));
  // The same band moving (no piece heights) as at rest: no jump as the door settles.
  answer = { state: "moving", open: 0.3, live: true, doorway: { bottom: 0, top: 6 }, pieces: [{ segment: [300, 600, 340, 680], u: [0, 1] }] };
  Hooks.callAll("wallProfile.edgesChanged"); M.flush();
  const moving = M._test.currentMurals().find(e => e.id === "d1#0")?.mural;
  check("doorway: moving, the same band (no jump)", moving && moving.bottom === leaf.bottom && moving.top === leaf.top);
  const swingG = M._test.currentMurals().filter(e => e.wall === "d1");
  check("seam: a swinging leaf is in no group (it stands off the line)", swingG.every(e => !e.group), JSON.stringify(swingG.map(e => e.group ?? null)));
  // A Fill set on the door is used for the wall round it.
  door.flags["penumbra-wall-murals"].mural.fillOpacity = 0.4;
  Hooks.callAll("updateWall", door, { flags: door.flags }); M.flush();
  check("doorway: the door's own Fill for the wall round it", M._test.currentMurals().find(e => e.id === "d1#above")?.mural.look.fillOpacity === 0.4);
  delete door.flags["penumbra-wall-murals"].mural.fillOpacity;
  answer = { state: "open", open: 1, live: false, pieces: [{ segment: [500, 600, 500, 600.01], u: [1, 1] }] };
  Hooks.callAll("wallProfile.edgesChanged"); M.flush();
  check("Slow Doors: a leaf slid into the wall (empty u) casts nothing", doorMurals().length === 0);
  answer = { state: "open", open: 1, pieces: [] };
  Hooks.callAll("wallProfile.edgesChanged"); M.flush();
  check("Slow Doors: destroyed (no pieces), nothing cast", doorMurals().length === 0);
  answer = null;
  Hooks.callAll("wallProfile.edgesChanged"); M.flush();
  check("Slow Doors returning null: Foundry's door state (closed: the whole door)", doorMurals().length === 1 && doorMurals()[0].mural.u1 === 1);
  delete mods["slow-doors"];
  // Slow Doors' glass takeover. 0.19.0 (no Glass box): the mural lets light through somewhere (its picture after the
  // alpha grade, or a see-through Fill round it).
  const tints = (mural, img = image) => M.tintsLight({ id: "t", animation: { texture: img }, flags: { "penumbra-wall-murals": { mural: { image: "@door", ...mural } } } });
  const sc2 = document.createElement("canvas"); sc2.width = 8; sc2.height = 8;
  { const g = sc2.getContext("2d"); g.fillStyle = "#402010"; g.fillRect(0, 0, 8, 8); }
  const solidImg = sc2.toDataURL("image/png");
  tints({}, solidImg);
  await new Promise(r => setTimeout(r, 300));
  check("tintsLight: a picture with clear parts lets light through", tints({}) === true);
  check("tintsLight: a fully solid picture (a painting) doesn't", tints({}, solidImg) === false);
  check("tintsLight: the painting with Gain lowered does", tints({ alphaGain: 0.5 }, solidImg) === true);
  check("tintsLight: Invert makes the painting clear", tints({ alphaInvert: true }, solidImg) === true);
  check("tintsLight: Lift 1 makes the holes solid", tints({ alphaLift: 1 }) === false);
  check("tintsLight: the painting framed by a see-through Fill does", tints({ scaleX: 0.5 }, solidImg) === true && tints({ scaleX: 0.5, fillOpacity: 1 }, solidImg) === false);
  check("tintsLight: the mural off, no", M.tintsLight({ id: "t", flags: { "penumbra-wall-murals": { mural: { image: "x.png", enabled: false } } } }) === false);
  check("tintsLight: no image, no", M.tintsLight({ id: "t", flags: { "penumbra-wall-murals": { mural: { image: "" } } } }) === false);
  // The sheet on a door: the door-image button.
  const dform = document.createElement("form");
  dform.innerHTML = `<footer class="form-footer"></footer>`;
  document.body.append(dform);
  const dapp = { document: { ...door, flags: { "penumbra-wall-murals": { mural: { image: "" } } } } };
  Hooks.callAll("renderWallConfig", dapp, dform);
  dform.querySelector(".pwm-door-image")?.click();
  check("sheet: picking an image for a wall with none turns its mural on", dform.querySelector(".pwm-legend-toggle")?.checked === true);
  check("sheet on a door: the door-image button puts @door", dform.querySelector('[name="flags.penumbra-wall-murals.mural.image"]').value === "@door");
  check("sheet on a door: Turn to face each light locked", dform.querySelector('[name="flags.penumbra-wall-murals.mural.face"]').disabled === true);
  check("sheet on a door: Fill Opacity shows 1 (solid by default; the plain field's placeholder here)", (el => Number(el?.value || el?.placeholder) === 1)(dform.querySelector('[name="flags.penumbra-wall-murals.mural.fillOpacity"]')));
  Hooks.callAll("closeWallConfig", dapp);
  // 0.13.1: an edit just before closing: its preview (due next frame) doesn't land after the close and stick.
  await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
  check("sheet: an edit's preview doesn't outlive the sheet", !M._test.previews.has("d1"));

  {
    const { previewOnCanvas } = await import("/scripts/ui/wall-section/live-preview.js");
    // glassChanged: Slow Doors is told when the preview of a door's mural changes.
    let glass = 0;
    const onGlass = d => { if (d?.id === "d1") glass++; };
    Hooks.on("penumbraWallMurals.glassChanged", onGlass);
    previewOnCanvas("d1", { image, alphaGain: 1 }); previewOnCanvas("d1", { image, alphaGain: 0.5 });
    await new Promise(r => setTimeout(r, 150));
    check("glassChanged: a door's preview tells Slow Doors (once per 100 ms)", glass === 1, glass);
    previewOnCanvas("d1", null);
    Hooks.off("penumbraWallMurals.glassChanged", onGlass);
    check("tintsLight: takes the placeable too", game.modules.get("penumbra-wall-murals").api.tintsLight({ document: { id: "x", door: 1, flags: { "penumbra-wall-murals": { mural: { image } } } } }) === true);
    flushAll();
  }
  return out;
}
