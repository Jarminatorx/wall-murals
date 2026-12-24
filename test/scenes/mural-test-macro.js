// Penumbra – Wall Murals test scene. Paste into a Script macro and run it as GM.
// Builds the scene from modules/penumbra-wall-murals/test/scenes/mural-test.json (laid out like the module's
// headless picture test, test/render/page/look.js): twelve booths, each a lamp north of a mural with its shadow falling
// south, a label on each; a 64 ft broken stone wall; a directional light (hidden: show it to try it).
// Images: modules/penumbra-wall-murals/assets/test/. Wants Wall Height (heights) and Penumbra (bulbs: soft
// shadows; the directional light). Without Penumbra the shadows are hard and there's no directional light.
// Run it again for a fresh copy.
(async () => {
  const MOD = "penumbra-wall-murals";
  const base = `modules/${MOD}/test/scenes/`;
  if (!game.user.isGM) return ui.notifications.warn("Wall Murals test: GM only.");
  if (!game.modules.get(MOD)?.active) return ui.notifications.error("Wall Murals test: turn on Penumbra – Wall Murals first.");
  const L = await (await fetch(base + "mural-test.json")).json();
  const g = L.grid.size, [cols, rows] = L.squares, ft = L.grid.distance;
  const penumbra = game.modules.get("penumbra")?.active ? game.modules.get("penumbra").api : null;
  const scene = await Scene.create({
    name: L.name, width: cols * g, height: rows * g, padding: 0,
    grid: { size: g, distance: ft, units: L.grid.units },
    backgroundColor: L.background,
    environment: { darknessLevel: L.darkness },
    tokenVision: false
  });
  await scene.view();

  const S = CONST.EDGE_SENSE_TYPES ?? CONST.WALL_SENSE_TYPES, M = CONST.WALL_MOVEMENT_TYPES ?? S;
  const px = v => v * g;
  /** A mural wall: visual only (it stops nothing: light passes for the mural to shade it); booth 4 also blocks sight. */
  const muralWall = w => {
    const { motion, ...mural } = w.mural;
    const doc = {
      // Sight from the image (0.12.0): a wall that blocks sight, its mural letting it through the window.
      c: w.c.map(px), move: M.NONE, sight: w.sight === "normal" ? S.NORMAL : S.NONE, light: S.NONE, sound: S.NONE,
      flags: { [MOD]: { mural, ...(motion ? { motion } : {}) }, "wall-height": { bottom: w.bottom, top: w.top } }
    };
    if (w.door) Object.assign(doc, {
      move: M.NORMAL, door: CONST.WALL_DOOR_TYPES.DOOR, ds: CONST.WALL_DOOR_STATES.CLOSED,
      animation: { type: w.door.type, double: !!w.door.double, texture: w.door.texture, direction: 1, strength: 1, duration: 750 }
    });
    return doc;
  };
  const walls = [...L.stations.map(s => muralWall(s.wall)), muralWall(L.stone.wall)];
  await scene.createEmbeddedDocuments("Wall", walls);

  const lamp = l => ({
    x: px(l.x), y: px(l.y), elevation: l.elevation,
    config: { dim: l.dim, bright: l.bright, color: "#ffd9a0", alpha: 0.3 },
    // Penumbra's Bulb size (a diameter, grid squares): soft edges, for walls and murals alike.
    flags: l.bulb ? { penumbra: { shadows: { bulb: l.bulb } } } : {}
  });
  await scene.createEmbeddedDocuments("AmbientLight", [...L.stations.map(s => lamp(s.lamp)), ...L.stone.lamps.map(lamp)]);

  // Labels: each booth's name and what to look for.
  try {
    await scene.createEmbeddedDocuments("Drawing", [...L.stations, L.stone].map(s => ({
      x: px(s.label[0]), y: px(s.label[1]), shape: { type: "r", width: px(11), height: px(1.4) },
      text: `${s.title}\n${s.about}`, fontSize: 26, textColor: "#ffffff", strokeWidth: 0, fillType: 0, textAlpha: 0.9
    })));
  } catch (err) { console.warn("Wall Murals test: labels not made", err); }

  let note = "";
  if (penumbra?.directional?.create) {
    try {
      const D = L.directional;
      const doc = await penumbra.directional.create({ x: px(D.x), y: px(D.y), rotation: D.rotation, altitude: D.altitude });
      await doc?.update?.({ hidden: !!D.hidden, [`flags.penumbra.shadows.size`]: D.size });
      note = " The directional light is hidden: show it (Lighting layer) to try it.";
    } catch (err) { console.warn("Wall Murals test: directional light not made", err); }
  } else note = " No Penumbra: hard shadows, no directional light.";
  if (!game.modules.get("wall-height")?.active) note += " Without Wall Height, murals use their own Height (bottoms at the floor).";
  ui.notifications.info(`${L.name}: ${walls.length} murals, ${L.stations.length + L.stone.lamps.length} lamps.${note}`, { permanent: true });
})();
