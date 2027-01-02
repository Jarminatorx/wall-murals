// Wall Murals – Murals guided test: one scene for each thing a mural does. Build it with
// `npx foundry-test guide test/scenes/murals-check-macro.js` (`--only <key>` builds one scene again).
// `node checks/build-scenes.mjs` writes the scenes that ship, with no Foundry.
(async () => {
  const test = "Wall Murals – Murals", ID = "wall-murals", NEEDS = [ID, "wall-profile", "penumbra", "slow-doors"];
  if (!game.user.isGM) return ui.notifications.warn(`${test}: GM only.`);
  const guided = game.modules.get("guided-test"), missing = NEEDS.filter(id => !game.modules.get(id)?.active);
  if (!guided?.active) return ui.notifications.error(`${test}: needs the Guided Test module, which foundry-test installs in test worlds. Build it with npx foundry-test guide.`);
  if (missing.length) return ui.notifications.error(`${test}: turn on ${missing.join(", ")}.`);

  // The paused banner covers the middle of every view.
  if (game.paused) game.togglePause(false, { broadcast: true });

  const g = 100, sq = n => Math.round(n * g);
  const S = CONST.EDGE_SENSE_TYPES ?? CONST.WALL_SENSE_TYPES, M = CONST.WALL_MOVEMENT_TYPES ?? S;
  const { CLOSED, OPEN } = CONST.WALL_DOOR_STATES;
  const mark = id => ({ "guided-test": { id } }), picture = name => `modules/${ID}/assets/checks/${name}.webp`;
  const STAINED = `modules/${ID}/assets/stained-glass.webp`;

  // What a check may change on a mural, at the value it goes back to.
  const DEFAULTS = {
    enabled: true, source: "image", image: "", sight: "image", thickness: 0, face: false, saturation: 1, tint: "#000000",
    alphaInvert: false, alphaGain: 1, alphaLift: 0, baseColor: "#ffffff", baseTransparency: 1, sightDensity: 1, frost: 0,
    fit: "stretch", scaleX: 1, scaleY: 1, offsetX: 0, offsetY: 0, rotation: 0, tile: "off", fillColor: "#000000", fillTransparency: 1,
    pattern: "bars", patternSize: 1, patternGap: 1, patternGapY: 1, spin: 0, drift: 0, pulse: 0, ripple: 0
  };
  const muralChanges = look => Object.fromEntries(Object.entries(look).map(([key, value]) => [`flags.${ID}.mural.${key}`, value]));
  const update = (type, id, changes) => ({ do: "update", type, id, changes });
  const set = (id, look, more = {}) => update("Wall", id, { ...muralChanges(look), ...more });

  // A mural wall. `reset` is the baseline action that puts back everything a check can change on it.
  const mural = (id, [x0, y0, x1, y1], { top = 10, bottom = 0, ...more } = {}, look = {}) => {
    const { flags, ...data } = more;
    return {
      doc: {
        c: [sq(x0), sq(y0), sq(x1), sq(y1)], move: M.NORMAL, sight: S.NORMAL, light: S.NONE, sound: S.NORMAL, ...data,
        flags: { ...mark(id), "wall-profile": { bottom, top }, [ID]: { mural: { ...DEFAULTS, ...look } }, ...flags }
      },
      reset: set(id, { ...DEFAULTS, ...look }, { "flags.wall-profile.bottom": bottom, "flags.wall-profile.top": top, ...(data.door ? { ds: CLOSED } : {}) })
    };
  };
  const plainWall = (x0, y0, x1, y1) => ({ c: [sq(x0), sq(y0), sq(x1), sq(y1)], move: M.NORMAL, sight: S.NORMAL, light: S.NORMAL, sound: S.NORMAL });

  // Only the light under check: no mist and no bounced light.
  const quiet = { volumes: { enabled: false }, bounce: { mode: "off" } };
  const light = (id, name, x, y, elevation, { penumbra = {}, hidden = false, ...more } = {}) => ({
    name, x: sq(x), y: sq(y), elevation, hidden, walls: true, config: { dim: 80, bright: 50, color: "#ffffff", alpha: 0.3 },
    flags: { penumbra: { ...quiet, shadows: { bulb: 0.3 }, ...penumbra }, ...mark(id) }, ...more
  });
  const show = (id, shown = true) => update("AmbientLight", id, { hidden: !shown });
  const token = (id, name, x, y, more = {}) => ({
    name, x: sq(x), y: sq(y), width: 1, height: 1, displayName: CONST.TOKEN_DISPLAY_MODES.ALWAYS,
    texture: { src: "icons/svg/mystery-man.svg", tint: "#ff6a3d" }, sight: { enabled: false }, flags: mark(id), ...more
  });
  const viewer = (x, y) => token("viewer", "Player POV", x, y, { texture: { src: "icons/svg/eye.svg", tint: "#ff6a3d" }, sight: { enabled: true, range: 0 } });

  // Walls and light icons do not show on the token layer, so a scene draws the ones a check names.
  const line = (x0, y, x1) => ({ x: sq(x0), y: sq(y) - 3, shape: { type: "r", width: sq(x1 - x0), height: 6 }, strokeWidth: 0, fillType: CONST.DRAWING_FILL_TYPES.SOLID, fillColor: "#ffffff", fillAlpha: 1, interface: true });
  const labelAt = (x, y) => ({ x: sq(x) - 100, y: sq(y) - 20 });
  const label = (text, x, y, id = null) => ({ ...labelAt(x, y), ...(id ? { flags: mark(id) } : {}), shape: { type: "r", width: 200, height: 40 }, strokeWidth: 0, fillType: 0, text, fontSize: 24, textColor: "#ffffff", interface: true });
  const stripe = x => ({ x: sq(x), y: sq(0.5), shape: { type: "r", width: 12, height: sq(9) }, strokeWidth: 0, fillType: CONST.DRAWING_FILL_TYPES.SOLID, fillColor: "#202020", fillAlpha: 1, interface: false });

  const room = (width, height, { day = false, fog = false } = {}) => ({
    width: sq(width), height: sq(height), padding: 0, backgroundColor: "#999999", grid: { size: g, distance: 5, units: "ft" }, tokenVision: day,
    fog: { mode: fog ? CONST.FOG_EXPLORATION_MODES.INDIVIDUAL : CONST.FOG_EXPLORATION_MODES.DISABLED }, environment: { darknessLevel: day ? 0 : 1, globalLight: { enabled: day } }
  });
  const place = async (scene, { walls = [], lights = [], drawings = [], tokens = [] }) => {
    if (tokens.length) await scene.createEmbeddedDocuments("Token", tokens);
    if (drawings.length) await scene.createEmbeddedDocuments("Drawing", drawings);
    if (walls.length) await scene.createEmbeddedDocuments("Wall", walls);
    // A spotlight names its target by id.
    if (lights.length) await scene.createEmbeddedDocuments("AmbientLight", lights, { keepId: true });
  };

  // Centres a subject in the space right of the panel and above the hotbar, on a screen 1440 px wide.
  const look = (x, y, scale) => ({ do: "pan", x: Math.round(sq(x) - 330 / scale), y: Math.round(sq(y) + 60 / scale), scale });
  const see = (x, y) => ({ do: "viewer", id: "viewer", x: sq(x), y: sq(y) });
  const flip = (label, actions, back, backActions) => [{ label, actions: [actions].flat(), back: { label: back, actions: [backActions].flat() } }];
  const settings = (...list) => list.map(([key, value, reload]) => ({ do: "setting", key, value, ...(reload ? { reload } : {}) }));
  const base = settings(["penumbra.softShadows.enabled", true, true], [`${ID}.eyeShadow`, true], [`${ID}.frostHides`, 0.3], [`${ID}.floorLampHeight`, 10], [`${ID}.defaultHeight`, 20]);
  const doors = settings(["slow-doors.globalDisable", false], ["slow-doors.allDoors", true]);

  // The usual stage: a mural on the white line, and a lamp 25 ft up below it, so its shadow lies above the line, upright.
  const LINE = 8, LAMP = [8, 12.5], LAMP_UP = 25;
  const AT_STAGE = look(8, 8.4, 0.9);
  const lamp = (more = {}) => light("lamp", "Lamp", ...LAMP, LAMP_UP, more);
  const lampBack = (more = {}) => update("AmbientLight", "lamp", { x: sq(LAMP[0]), y: sq(LAMP[1]), elevation: LAMP_UP, hidden: false, "flags.penumbra.shadows.bulb": 0.3, ...more });
  const onLine = half => [8 - half, LINE, 8 + half, LINE];
  const stage = (half, walls, more = {}) => ({
    data: room(16, 14),
    make: scene => place(scene, { walls: walls.map(w => w.doc), drawings: [line(8 - half, LINE, 8 + half), label("✛ Lamp", ...LAMP, "lampLabel")], lights: [lamp()], ...more })
  });
  const DARK = "The scene is dark but for one lamp, at “Lamp”. The mural stands on the wall at the white line.";

  const tree = mural("wall", onLine(0.9), { top: 12 }, { image: picture("tree") });
  const lampLabel = x => update("Drawing", "lampLabel", labelAt(x, LAMP[1]));
  const pictures = {
    key: "pictures", title: "A picture and its shadow", ...stage(0.9, [tree]), baseline: [...base, tree.reset, lampBack(), lampLabel(LAMP[0])],
    steps: [
      {
        title: "A picture casts its shadow", conditions: `${DARK} Its picture is a tree.`, you: "Look, then press Turn the mural off to compare.",
        expect: "A dark tree lies on the floor above the white line: its trunk starts at the line, and its crown is at the far end.",
        pass: "The shadow has the shape of a tree, and goes when the mural is off.", fail: "There is no shadow, it is a plain block, or it lies below the line.",
        setup: [AT_STAGE], press: flip("Turn the mural off", set("wall", { enabled: false }), "Turn the mural on", set("wall", { enabled: true }))
      },
      {
        title: "The shadow turns with the lamp", conditions: `${DARK} The lamp is straight below the line.`, you: "Press Move the lamp left, then Move the lamp back.",
        expect: "With the lamp on the left, the tree's shadow leans to the right.",
        pass: "The crown swings right, and the trunk still starts at the white line.", fail: "The shadow stays put, leans left, or leaves the line.",
        setup: [AT_STAGE], press: flip("Move the lamp left", [lampBack({ x: sq(5) }), lampLabel(5)], "Move the lamp back", [lampBack(), lampLabel(LAMP[0])])
      },
      {
        title: "A higher lamp, a shorter shadow", conditions: `${DARK} The lamp is 25 ft up.`, you: "Press Raise the lamp, then Lower the lamp.",
        expect: "With the lamp raised, the tree's shadow is less than half as long.",
        pass: "The shadow shortens towards the white line, and grows back.", fail: "Its length stays the same, or it grows as the lamp rises.",
        setup: [AT_STAGE], press: flip("Raise the lamp", lampBack({ elevation: 50 }), "Lower the lamp", lampBack())
      },
      {
        title: "Half as dense, half as dark", conditions: `${DARK} Alpha Gain is 1, so the tree is solid.`, you: "Press Set Gain to 0.5, then Set Gain to 1.",
        expect: "At Gain 0.5 the tree's shadow turns from dark to grey, and keeps its shape.",
        pass: "The shadow is clearly lighter at 0.5.", fail: "It stays as dark, or disappears.",
        setup: [AT_STAGE], press: flip("Set Gain to 0.5", set("wall", { alphaGain: 0.5 }), "Set Gain to 1", set("wall", { alphaGain: 1 }))
      },
      {
        title: "Invert swaps solid and clear", conditions: `${DARK} Alpha's Invert is off.`, you: "Press Turn Invert on, then Turn Invert off.",
        expect: "With Invert on, a bright tree stands in a dark block.",
        pass: "The tree is lit, and the space round it is dark.", fail: "The tree stays dark, or the whole block is dark.",
        setup: [AT_STAGE], press: flip("Turn Invert on", set("wall", { alphaInvert: true }), "Turn Invert off", set("wall", { alphaInvert: false }))
      },
      {
        title: "A pattern in place of a picture", conditions: `${DARK} Its Source is Pattern, and the pattern is Bars.`, you: "Look, then press Change to dots.",
        expect: "Separate dark bars run up from the white line, with light between them.",
        pass: "There are separate bars, and rows of dots after the press.", fail: "The tree still shows, or the bars run together.",
        setup: [AT_STAGE, set("wall", { source: "pattern" })], press: flip("Change to dots", set("wall", { pattern: "dots" }), "Change to bars", set("wall", { pattern: "bars" }))
      }
    ]
  };

  const pane = mural("wall", onLine(1.25), { top: 10 }, { image: STAINED });
  const BARS = { source: "pattern", patternSize: 1.25, patternGap: 1.25 }, BLUE = { baseColor: "#3070ff", baseTransparency: 0.6 }, RED = { baseColor: "#ff0000", baseTransparency: 0.7 };
  const glass = {
    key: "glass", title: "Coloured glass and Base", ...stage(1.25, [pane]), baseline: [...base, pane.reset, lampBack()],
    steps: [
      {
        title: "Stained glass throws colour", conditions: `${DARK} Its picture is a stained-glass window.`, you: "Look, then press Take the colour out to compare.",
        expect: "Patches of several colours lie on the floor above the white line, with dark lines between them.",
        pass: "The patches are coloured, and turn grey after the press.", fail: "The patches are grey from the start, or there are no dark lines.",
        setup: [AT_STAGE], press: flip("Take the colour out", set("wall", { saturation: 0 }), "Put the colour back", set("wall", { saturation: 1 }))
      },
      {
        title: "Tint colours the glass", conditions: `${DARK} Tint is black, which is no tint.`, you: "Press Tint it red, then Clear the tint.",
        expect: "With the red tint, every patch of glass on the floor is a shade of red.",
        pass: "No blue, green or yellow patch is left.", fail: "Other colours still show, or the whole floor turns red.",
        setup: [AT_STAGE], press: flip("Tint it red", set("wall", { tint: "#ff0000" }), "Clear the tint", set("wall", { tint: "#000000" }))
      },
      {
        title: "Base fills the gaps", conditions: `${DARK} It is a pattern of bars. Base is blue, and Base transparency is 0.6.`, you: "Look, then press Make the gaps clear to compare.",
        expect: "The light between the bars' shadows is blue.",
        pass: "Blue strips lie between dark bars, and turn white after the press.", fail: "The strips are white from the start, or the bars turn blue.",
        setup: [AT_STAGE, set("wall", { ...BARS, ...BLUE })], press: flip("Make the gaps clear", set("wall", { baseTransparency: 1 }), "Make the gaps blue", set("wall", { baseTransparency: 0.6 }))
      },
      {
        title: "A solid Base closes the gaps", conditions: `${DARK} It is a pattern of bars. Base is blue, and Base transparency is 0.6.`, you: "Press Make the Base solid, then Make it glass.",
        expect: "With Base transparency at 0, the whole shadow is dark, with no gaps.",
        pass: "The blue strips go dark.", fail: "Light still comes through between the bars.",
        setup: [AT_STAGE, set("wall", { ...BARS, ...BLUE })], press: flip("Make the Base solid", set("wall", { baseTransparency: 0 }), "Make it glass", set("wall", { baseTransparency: 0.6 }))
      },
      {
        title: "Where Base stops", conditions: `${DARK} Its picture is five strips, from clear on the left to solid on the right. Base is red, and Base transparency is 0.7.`, you: "Write a note if the red should reach further, or stop sooner.",
        expect: "From left to right, the strips on the floor are red, a duller red, light grey, dark grey and black.",
        pass: "Only the first two strips are red.", fail: "There is no red, or the grey strips are red too.",
        setup: [AT_STAGE, set("wall", { image: picture("strips"), ...RED })]
      },
      {
        title: "Base with no picture", conditions: `${DARK} It has no picture. Base is red, and Base transparency is 0.7.`, you: "Look, then press Make the Base clear to compare.",
        expect: "One even red shape lies above the white line, with no pattern in it.",
        pass: "It is one plain red shape, and goes after the press.", fail: "It has patches or lines, or there is nothing.",
        setup: [AT_STAGE, set("wall", { image: "", ...RED })], press: flip("Make the Base clear", set("wall", { baseTransparency: 1 }), "Make the Base red", set("wall", { baseTransparency: 0.7 }))
      }
    ]
  };

  const sign = mural("wall", onLine(1.5), { top: 10 }, { image: picture("arrow") });
  const ARROW = `${DARK} Its picture is an arrow that points right.`;
  const third = 1 / 3;
  const placement = {
    key: "placement", title: "Placing the picture", ...stage(1.5, [sign]), baseline: [...base, sign.reset, lampBack()],
    steps: [
      {
        title: "Scale mirrors the picture", conditions: ARROW, you: "Look, then press Mirror it.",
        expect: "The arrow's shadow points right at first, and left with Scale X at −1.",
        pass: "It points right, then left.", fail: "It points left at first, or never turns.",
        setup: [AT_STAGE], press: flip("Mirror it", set("wall", { scaleX: -1 }), "Mirror it back", set("wall", { scaleX: 1 }))
      },
      {
        title: "Rotation turns it clockwise", conditions: `${ARROW} Scale is 0.6, so it has room to turn.`, you: "Press Turn it 90°, then Turn it back.",
        expect: "At Rotation 90, the arrow's shadow points down, at the white line.",
        pass: "It points at the white line.", fail: "It points away from the line, or stays as it was.",
        setup: [AT_STAGE, set("wall", { scaleX: 0.6, scaleY: 0.6 })], press: flip("Turn it 90°", set("wall", { rotation: 90 }), "Turn it back", set("wall", { rotation: 0 }))
      },
      {
        title: "Offset moves it along the wall", conditions: `${ARROW} Scale is 0.4.`, you: "Press Move it right, then Move it back.",
        expect: "With Offset X at 0.3, the small arrow's shadow moves to the right.",
        pass: "It moves right and keeps its shape.", fail: "It moves left, up or down, or changes shape.",
        setup: [AT_STAGE, set("wall", { scaleX: 0.4, scaleY: 0.4 })], press: flip("Move it right", set("wall", { offsetX: 0.3 }), "Move it back", set("wall", { offsetX: 0 }))
      },
      {
        title: "Tile repeats the picture", conditions: `${ARROW} Scale is a third, and Tile is off.`, you: "Press Turn Tile on, then Turn Tile off.",
        expect: "With Tile on, nine small arrows lie on the floor, in three rows of three.",
        pass: "There are nine arrows, and one after Tile is off.", fail: "There is one arrow both times, or the arrows overlap.",
        setup: [AT_STAGE, set("wall", { scaleX: third, scaleY: third })], press: flip("Turn Tile on", set("wall", { tile: "repeat" }), "Turn Tile off", set("wall", { tile: "off" }))
      },
      {
        title: "Fill makes a wall round it", conditions: `${ARROW} Scale is 0.5, and Fill's Transparency is 1.`, you: "Press Make Fill solid, then Make Fill clear.",
        expect: "With Fill solid, the small arrow sits in a lit window with a dark frame round it.",
        pass: "The frame is dark, and the window round the arrow stays lit.", fail: "The window goes dark too, or no frame shows.",
        setup: [AT_STAGE, set("wall", { scaleX: 0.5, scaleY: 0.5 })], press: flip("Make Fill solid", set("wall", { fillTransparency: 0 }), "Make Fill clear", set("wall", { fillTransparency: 1 }))
      }
    ]
  };

  const heights = {
    key: "heights", title: "The wall's height", ...stage(1.5, [sign]), baseline: [...base, sign.reset, lampBack()],
    steps: [
      {
        title: "A lower wall, a shorter shadow", conditions: `${ARROW} The wall is 10 ft tall.`, you: "Press Lower the wall to 5 ft, then Raise it to 10 ft.",
        expect: "At 5 ft the arrow's shadow is squashed towards the white line, less than half as long.",
        pass: "The shadow shortens and grows back.", fail: "It stays the same, or part of the arrow is cut off.",
        setup: [AT_STAGE], press: flip("Lower the wall to 5 ft", set("wall", {}, { "flags.wall-profile.top": 5 }), "Raise it to 10 ft", set("wall", {}, { "flags.wall-profile.top": 10 }))
      },
      {
        title: "A raised mural lets light under it", conditions: `${DARK} It is a solid Base with no picture, from 0 to 10 ft up.`, you: "Press Raise its bottom to 4 ft, then Lower it to the floor.",
        expect: "With its bottom at 4 ft, a strip of light lies between the white line and the shadow.",
        pass: "The strip appears, and closes again.", fail: "The shadow still starts at the line.",
        setup: [AT_STAGE, set("wall", { image: "", baseTransparency: 0, baseColor: "#000000" })], press: flip("Raise its bottom to 4 ft", set("wall", {}, { "flags.wall-profile.bottom": 4 }), "Lower it to the floor", set("wall", {}, { "flags.wall-profile.bottom": 0 }))
      },
      {
        title: "Fit takes the height from the picture", conditions: `${ARROW} The wall is 4 ft tall, so the arrow is squashed.`, you: "Press Fit the wall to the picture.",
        expect: "The wall grows to 10 ft, and the arrow's shadow grows with it.",
        pass: "The arrow is more than twice as tall after the press.", fail: "It stays squashed.",
        setup: [AT_STAGE, set("wall", {}, { "flags.wall-profile.top": 4 })],
        press: flip("Fit the wall to the picture", set("wall", { fit: "height" }), "Squash it again", set("wall", { fit: "stretch" }, { "flags.wall-profile.top": 4 }))
      }
    ]
  };

  const SPOT = "muralCheckSpot01", AIM = "muralCheckAim001";
  const card = mural("wall", onLine(0.9), { top: 12 }, { image: picture("tree") });
  const lamps = {
    lamp: () => lamp(), second: () => light("second", "Second lamp", 11.5, 12.5, LAMP_UP, { hidden: true }),
    moon: () => light("moon", "Directional light", 8, 13, 0, { hidden: true, rotation: 180, penumbra: { shadows: { size: 0.3 }, directional: { altitude: 35, orbit: "off", speed: 6, dayLength: 24, epoch: 0, worldEpoch: 0 } }, config: { dim: 30, bright: 15 } }),
    spot: () => ({ _id: SPOT, ...light("spot", "Spotlight", ...LAMP, LAMP_UP, { hidden: true, config: { dim: 10, bright: 5 }, penumbra: { spot: { role: "source", targetId: AIM, cone: 36, penumbra: 6, dropoff: 2, falloff: 0.5, range: 300, pool: "bright", dim: null } } }) }),
    aim: () => ({ _id: AIM, ...light("aim", "Spotlight target", 8, 6.5, 0, { config: { dim: 5, bright: 0 }, penumbra: { spot: { role: "target" } } }), walls: false })
  };
  const only = id => ["lamp", "moon", "spot"].map(other => show(other, other === id));
  const swap = (label, id) => flip(label, only(id), "Back to the lamp", only("lamp"));
  const STREAKS = { source: "pattern", patternSize: 1.8, patternGap: 1.8 };
  const lights = {
    key: "lights", title: "Every kind of light",
    data: room(16, 14),
    make: scene => place(scene, { walls: [card.doc], drawings: [line(7.1, LINE, 8.9), label("✛ Lamp", ...LAMP), label("✛ Second lamp", 11.5, 12.5), label("✛ Side", 3.5, LINE)], lights: Object.values(lamps).map(make => make()) }),
    baseline: [...base, ...settings(["penumbra.spot.enabled", true, true], ["penumbra.directional.enabled", true, true]), card.reset, lampBack(), show("second", false), show("moon", false), show("spot", false)],
    steps: [
      {
        title: "Two lamps, two shadows", conditions: "One lamp shines from “Lamp”. The one at “Second lamp” is off.", you: "Press Light the second lamp, then Put it out.",
        expect: "With both lamps on, the tree has two shadows: one straight up, and one that leans to the left.",
        pass: "Two shadows show, both from the white line.", fail: "There is still one, or the second leans right.",
        setup: [AT_STAGE], press: flip("Light the second lamp", show("second"), "Put it out", show("second", false))
      },
      {
        title: "A directional light's shadows are parallel", conditions: "The mural is a pattern of bars. The lamp shines on it, so the bars' shadows spread apart.", you: "Look at the bars, then press Change to a directional light.",
        expect: "Under the directional light, the bars' shadows run side by side and never spread.",
        pass: "They stay the same distance apart all along.", fail: "They still fan out, or there are none.",
        setup: [AT_STAGE, set("wall", STREAKS)], press: swap("Change to a directional light", "moon")
      },
      {
        title: "A spotlight casts the mural", conditions: "The lamp shines on the tree. A spotlight stands at the same place, switched off.", you: "Press Change to the spotlight.",
        expect: "A pool of light lies round the white line, with the tree's shadow in it.",
        pass: "The tree shows in the pool, and the floor outside the pool is dark.", fail: "The pool has no tree in it, or the whole floor is lit.",
        setup: [AT_STAGE], press: swap("Change to the spotlight", "spot")
      },
      {
        title: "A bigger bulb, a softer shadow", conditions: "The mural is a pattern of bars. The lamp's bulb is small, so their edges are sharp.", you: "Press Use a big bulb, then Use a small bulb.",
        expect: "With the big bulb, the bars' edges blur more the further they are from the white line.",
        pass: "They are sharp at the line and blurred at the far end.", fail: "They stay sharp, or blur evenly all along.",
        setup: [AT_STAGE, set("wall", STREAKS)], press: flip("Use a big bulb", lampBack({ "flags.penumbra.shadows.bulb": 1.5 }), "Use a small bulb", lampBack())
      },
      {
        title: "A tree turns to face the lamp", conditions: "The lamp stands at “Side”, in line with the wall, so it sees only the picture's edge. Face each light is off.", you: "Press Turn on Face each light, then Turn it off.",
        expect: "With Face each light on, a whole tree lies on the floor, from the middle of the white line to the right.",
        pass: "The tree's full shape appears, on its side.", fail: "There is only a thin line, or nothing.",
        setup: [AT_STAGE, lampBack({ x: sq(3.5), y: sq(LINE) })], press: flip("Turn on Face each light", set("wall", { face: true }), "Turn it off", set("wall", { face: false }))
      },
      {
        title: "Thickness gives the edge a shadow", conditions: "The lamp stands at “Side”, in line with the wall. Thickness is 0.", you: "Press Make it 3 ft thick, then Make it thin.",
        expect: "At 3 ft thick, a dark band lies on the floor to the right of the white line.",
        pass: "The band is wide at 3 ft, and a thin line or nothing at 0.", fail: "Nothing changes.",
        setup: [AT_STAGE, lampBack({ x: sq(3.5), y: sq(LINE) })], press: flip("Make it 3 ft thick", set("wall", { thickness: 3 }), "Make it thin", set("wall", { thickness: 0 }))
      },
      {
        title: "A light on the floor still casts", conditions: "The lamp's elevation is 0. The mural is 5 ft tall, and Height of lights on the floor is 10.", you: "Press Set the height to 25, then Set it to 10.",
        expect: "The tree's shadow shows at both settings, and is shorter at 25.",
        pass: "The shadow is there, and shortens at 25.", fail: "There is no shadow, or its length stays the same.",
        setup: [AT_STAGE, set("wall", {}, { "flags.wall-profile.top": 5 }), lampBack({ elevation: 0 })],
        press: flip("Set the height to 25", settings([`${ID}.floorLampHeight`, 25]), "Set it to 10", settings([`${ID}.floorLampHeight`, 10]))
      },
      {
        title: "A thick mural's shadow stays on the wall", conditions: "The mural is 3 ft thick. The lamp stands below the white line, off to the left.", you: "Press Move the lamp in line, then Move it back.",
        expect: "The foot of the trunk's shadow stays in the same place across the white line, wherever the lamp is.",
        pass: "The foot only widens with the lamp in line, and the shadow has no gap in it.", fail: "The foot jumps across the line, or a sliver of light lies inside the shadow.",
        setup: [AT_STAGE, set("wall", { thickness: 3 }), lampBack({ x: sq(5) })], press: flip("Move the lamp in line", lampBack({ x: sq(3.5), y: sq(LINE) }), "Move it back", lampBack({ x: sq(5) }))
      }
    ]
  };

  // Daylight, a wall from side to side with the mural in its middle, and a token either side of the picture's edge.
  const AT_ROOM = look(7, 5.2, 0.85);
  const view = mural("wall", [4, 5, 10, 5], { top: 20 }, { image: picture("half") });
  const north = [token("a", "A", 5, 2.5), token("b", "B", 8, 2.5)];
  const daylight = (walls, more = {}, options = {}) => ({
    data: room(14, 11, { day: true, ...options }),
    make: scene => place(scene, { walls: [plainWall(0, 5, 4, 5), plainWall(10, 5, 14, 5), ...walls.map(w => w.doc)], drawings: [line(0, 5, 14)], tokens: [...north, viewer(6.5, 7.5)], ...more })
  });
  const HALF = "It is day. A wall runs along the white line, and you look through the Player POV token below it. The mural in the middle is solid on its left half and clear on its right.";
  const PANE = "It is day. A wall runs along the white line, and you look through the Player POV token below it. The mural in the middle is one pane of half-dense grey glass.";
  const sight = {
    key: "sight", title: "What a token sees", ...daylight([view], { drawings: [line(0, 5, 14), stripe(6.2), stripe(7), stripe(7.8)] }),
    baseline: [...base, view.reset, see(6.5, 7.5), update("Token", "viewer", { elevation: 0 })],
    steps: [
      {
        title: "The solid half hides", conditions: HALF, you: "Look, then press Sight as the wall to compare.",
        expect: "Token B shows above the white line, and token A does not.",
        pass: "Only B shows, and neither shows after the press.", fail: "A shows, or B is hidden from the start.",
        setup: [AT_ROOM], press: flip("Sight as the wall", set("wall", { sight: "wall" }), "Sight from the image", set("wall", { sight: "image" }))
      },
      {
        title: "The view changes as you move", conditions: HALF, you: "Press Step up to the clear half, then Step back.",
        expect: "From close to the clear half, tokens A and B both show.",
        pass: "A appears, and hides again when you step back.", fail: "A stays hidden, or shows from both places.",
        setup: [AT_ROOM], press: flip("Step up to the clear half", see(8, 5.5), "Step back", see(6.5, 7.5))
      },
      {
        title: "Tinted glass tints the view", conditions: `${PANE} Tint is red. The glass itself is grey, so it hazes the view with no tint too.`, you: "Look, then press Clear the tint to compare.",
        expect: "The floor seen through the mural, above the white line, is red, and the floor below the line is grey.",
        pass: "Red shows above the line only, and after the press a grey haze is left: the glass itself.", fail: "The floor below the line is red too, or neither is.",
        setup: [AT_ROOM, set("wall", { image: picture("glass"), tint: "#ff0000" })], press: flip("Clear the tint", set("wall", { tint: "#000000" }), "Tint it red", set("wall", { tint: "#ff0000" }))
      },
      {
        title: "Frost blurs the view", conditions: `${PANE} Three dark stripes run up the floor.`, you: "Press Add Frost, then Take it away.",
        expect: "With Frost, the stripes blur above the white line and stay sharp below it.",
        pass: "They blur above the line only.", fail: "They stay sharp above it, or blur below it too.",
        setup: [AT_ROOM, set("wall", { image: picture("glass") })], press: flip("Add Frost", set("wall", { frost: 1 }), "Take it away", set("wall", { frost: 0 }))
      },
      {
        title: "Heavy Frost hides a token", conditions: `${HALF} Alpha's Lift makes the clear half a pane of half-dense glass, with light Frost.`, you: "Press Heavy Frost, then Light Frost.",
        expect: "With heavy Frost, token B is hidden.",
        pass: "B shows through light Frost, and not through heavy Frost.", fail: "B shows through both, or neither.",
        setup: [AT_ROOM, set("wall", { alphaLift: 0.5, frost: 0.2 })], press: flip("Heavy Frost", set("wall", { frost: 0.8 }), "Light Frost", set("wall", { frost: 0.2 }))
      },
      {
        title: "Sight density 0 hides nothing", conditions: `${HALF} Sight density is 1.`, you: "Press Set Sight density to 0, then Set it to 1.",
        expect: "At Sight density 0, tokens A and B both show.",
        pass: "A shows at 0, and hides at 1.", fail: "A stays hidden.",
        setup: [AT_ROOM], press: flip("Set Sight density to 0", set("wall", { sightDensity: 0 }), "Set it to 1", set("wall", { sightDensity: 1 }))
      },
      {
        title: "A raised token sees over it", conditions: `${HALF} The mural is 8 ft tall, and the token stands on the floor.`, you: "Press Raise the token 15 ft, then Put it on the floor.",
        expect: "From 15 ft up, token A shows over the solid half.",
        pass: "A shows while the token is raised.", fail: "A stays hidden, or shows from the start.",
        setup: [AT_ROOM, set("wall", {}, { "flags.wall-profile.top": 8 })], press: flip("Raise the token 15 ft", update("Token", "viewer", { elevation: 15 }), "Put it on the floor", update("Token", "viewer", { elevation: 0 }))
      }
    ]
  };

  const RESET_FOG = { do: "run", js: "await canvas.fog.reset();" };
  const fog = {
    key: "fog", title: "What fog remembers", ...daylight([view], {}, { fog: true }), baseline: [...base, view.reset, see(6.5, 7.5)],
    steps: [{
      title: "Fog keeps only what was seen", conditions: `${HALF} The fog of war was cleared a moment ago.`, you: "Wait two seconds, then press Block the view.",
      expect: "Above the white line, the part seen through the clear half stays as a dim memory, and the part behind the solid half is black.",
      pass: "The right-hand part is dim, and the left-hand part is black.", fail: "Both parts are black, or both are dim.",
      setup: [AT_ROOM, RESET_FOG], hold: 5, press: flip("Block the view", set("wall", { sight: "wall" }), "Open the view", set("wall", { sight: "image" }))
    }]
  };

  const doorway = (type, look, slowDoors = {}, animation = {}) => mural("door", [6, LINE, 10, LINE], {
    top: 10, door: CONST.WALL_DOOR_TYPES.DOOR, ds: CLOSED, animation: { type, duration: 2000, ...animation },
    flags: { "slow-doors": { enabled: true, passThrough: false, proximity: false, ...slowDoors } }
  }, { fillTransparency: 0, ...look });
  const opens = flip("Open the door", update("Wall", "door", { ds: OPEN }), "Shut the door", update("Wall", "door", { ds: CLOSED }));
  const gate = doorway("slide", { image: picture("gate") }, {}, { texture: picture("gate") });
  const doorLight = {
    key: "door-light", title: "Doors and light", data: room(16, 14),
    make: scene => place(scene, { walls: [plainWall(0, LINE, 6, LINE), plainWall(10, LINE, 16, LINE), gate.doc], drawings: [line(0, LINE, 6), line(10, LINE, 16), label("✛ Lamp", ...LAMP)], lights: [lamp()] }),
    baseline: [...base, ...doors, gate.reset, update("Wall", "door", { "animation.type": "slide", "flags.slow-doors.bars": 0 }), lampBack()],
    steps: [
      {
        title: "A gate casts its bars", conditions: "The scene is dark but for one lamp, at “Lamp”. A gate stands shut in the gap between the white lines.", you: "Look, and leave the door shut.",
        expect: "The shadow of a barred gate lies on the floor above the gap, with light between the bars.",
        pass: "Separate bars show.", fail: "The floor above the gap is all dark, or all lit.",
        setup: [AT_STAGE]
      },
      {
        title: "The shadow slides with the door", conditions: "The gate is a sliding door, and it is shut.", you: "Press Open the door and watch the floor for two seconds. Then press Shut the door.",
        expect: "The bars' shadow slides aside with the gate, and leaves the floor above the gap lit.",
        pass: "The shadow moves along with the gate, and comes back with it.", fail: "It stays put, or jumps at the end.",
        setup: [AT_STAGE], press: opens, hold: 5
      },
      {
        title: "The shadow turns with a swing door", conditions: "The gate is a swing door, and it is shut.", you: "Press Open the door and watch the floor for two seconds. Then press Shut the door.",
        expect: "The bars' shadow turns with the gate as it swings open.",
        pass: "The shadow turns as the gate turns, and no light flashes at the hinge.", fail: "It stays put, jumps at the end, or a line of light shows beside the gate as it starts or stops.",
        setup: [AT_STAGE, update("Wall", "door", { "animation.type": "swing" })], press: opens, hold: 5
      },
      {
        title: "A mural borrows the door's picture", conditions: "The door already shows a picture of a gate. The mural has none of its own: its Image is @door, so it uses the door's.", you: "Look, then press Turn the mural off to compare.",
        expect: "The shadow of a barred gate lies on the floor above the gap.",
        pass: "The bars show, as with a picture of its own.", fail: "There is no shadow, or a plain block.",
        setup: [AT_STAGE, set("door", { image: "@door" })], press: flip("Turn the mural off", set("door", { enabled: false }), "Turn the mural on", set("door", { enabled: true }))
      },
      {
        title: "Red glass between a door's bars", conditions: "The door has three bars of its own, from Slow Doors. The mural has no picture. Base is red, and Base transparency is 0.7.", you: "Look, then press Make the Base solid.",
        expect: "Three dark bars lie on the floor above the gap, with red light between them.",
        pass: "The gaps are red, and go dark after the press.", fail: "The gaps are white, or the bars are red.",
        setup: [AT_STAGE, set("door", { image: "", ...RED }, { "flags.slow-doors.bars": 3, "flags.slow-doors.barRatio": 0.5, "flags.slow-doors.barRandomness": 0 })],
        press: flip("Make the Base solid", set("door", { baseTransparency: 0 }), "Make it red glass", set("door", { baseTransparency: 0.7 }))
      }
    ]
  };

  const shutter = mural("door", [4, 5, 10, 5], {
    top: 20, door: CONST.WALL_DOOR_TYPES.DOOR, ds: CLOSED, animation: { type: "slide", duration: 1500 },
    flags: { "slow-doors": { enabled: true, passThrough: false, proximity: false } }
  }, { image: picture("half"), fillTransparency: 0 });
  const doorSight = {
    key: "door-sight", title: "Doors and sight", ...daylight([shutter]), baseline: [...base, ...doors, shutter.reset, see(6.5, 7.5)],
    steps: [
      {
        title: "A shut door hides by its picture", conditions: "It is day. A door stands in the middle of the white line, shut. Its mural is solid on its left half and clear on its right. You look through the Player POV token.", you: "Look, and leave the door shut.",
        expect: "Token B shows above the white line, and token A does not.",
        pass: "Only B shows.", fail: "Both show, or neither.",
        setup: [AT_ROOM]
      },
      {
        title: "The view opens with the door", conditions: "The door is shut, and token A is hidden behind its solid half.", you: "Press Open the door and watch for two seconds. Then press Shut the door.",
        expect: "Token A shows once the door is open.",
        pass: "A comes into view, and hides again when the door shuts.", fail: "A stays hidden, or shows while the door is shut.",
        setup: [AT_ROOM], press: opens, hold: 5
      },
      {
        title: "A solid Base shuts the view", conditions: "The door is shut. Base transparency is 1, so the clear half is clear.", you: "Press Make the Base solid, then Make it clear.",
        expect: "With the Base solid, token B is hidden too.",
        pass: "B hides, and comes back.", fail: "B still shows.",
        setup: [AT_ROOM], press: flip("Make the Base solid", set("door", { baseTransparency: 0 }), "Make it clear", set("door", { baseTransparency: 1 }))
      }
    ]
  };

  const moving = mural("wall", onLine(1.5), { top: 10 }, { image: picture("arrow") });
  const STILL = update("Wall", "wall", { [`flags.${ID}.motion.sway`]: null });
  const startStop = look => flip("Stop it", set("wall", Object.fromEntries(Object.keys(look).map(key => [key, 0]))), "Start it", set("wall", look));
  const swaying = { [`flags.${ID}.motion.sway`]: { amount: 3, speed: 0.5, gust: 0 } };
  const motion = {
    key: "motion", title: "Murals that move", ...stage(1.5, [moving]), baseline: [...base, moving.reset, STILL, lampBack()],
    steps: [
      {
        title: "A tree sways", conditions: `${DARK} Its picture is a tree, and Sway is on.`, you: "Watch the shadow, then press Stop it.",
        expect: "The crown of the tree's shadow moves from side to side, while the foot of its trunk stays at the white line.",
        pass: "The crown moves, the foot does not, and it stops after the press.", fail: "Nothing moves, or the whole tree slides.",
        setup: [AT_STAGE, set("wall", { image: picture("tree") }), update("Wall", "wall", swaying)], press: flip("Stop it", STILL, "Start it", update("Wall", "wall", swaying))
      },
      {
        title: "Spin turns the picture", conditions: `${ARROW} Scale is 0.6, and Spin is 45.`, you: "Watch the shadow for eight seconds, then press Stop it.",
        expect: "The arrow's shadow turns round and round, clockwise.",
        pass: "It turns clockwise, and points right after the press. Start it sets off from there.", fail: "It stands still, turns the other way, or starts from another angle.",
        setup: [AT_STAGE, set("wall", { scaleX: 0.6, scaleY: 0.6, spin: 45 })], press: startStop({ spin: 45 }), hold: 8
      },
      {
        title: "Drift slides a pattern", conditions: `${DARK} It is a pattern of bars, and Drift is 0.5.`, you: "Watch the bars, then press Stop it.",
        expect: "The bars' shadows slide sideways without a break: as one leaves, the next comes in.",
        pass: "They slide steadily, and stop after the press.", fail: "They stand still, or run out and leave a gap.",
        setup: [AT_STAGE, set("wall", { source: "pattern", patternSize: 1.5, patternGap: 1.5, drift: 0.5 })], press: startStop({ drift: 0.5 })
      },
      {
        title: "Pulse grows and shrinks it", conditions: `${ARROW} Scale is 0.6, and Pulse is 0.4.`, you: "Watch the shadow, then press Stop it.",
        expect: "The arrow's shadow grows and shrinks, over and over.",
        pass: "Its size changes, and stops after the press.", fail: "It stays one size.",
        setup: [AT_STAGE, set("wall", { scaleX: 0.6, scaleY: 0.6, pulse: 0.4 })], press: startStop({ pulse: 0.4 })
      },
      {
        title: "Ripple bends it like water", conditions: `${ARROW} Ripple is 1.`, you: "Watch the arrow's edges for twenty seconds, then press Stop it.",
        expect: "The edges of the arrow's shadow bend in and out in waves.",
        pass: "The edges wave without a skip, and are straight after the press.", fail: "They are straight from the start, or skip to another place.",
        setup: [AT_STAGE, set("wall", { ripple: 1 })], press: startStop({ ripple: 1 })
      }
    ]
  };

  // The wall and its light stand in the gap between the checks panel and the wall window.
  const pinned = mural("wall", [4, 6, 10, 6], { top: 15 }, { image: STAINED });
  const open = { do: "sheet", type: "Wall", id: "wall", position: { left: 960, top: 40 } };
  const field = (key, value) => ({ do: "field", name: `flags.${ID}.mural.${key}`, value });
  const AT_WINDOW = { do: "pan", x: 650, y: 350, scale: 0.6 };
  const windowScene = {
    key: "window", title: "The wall window", data: room(20, 14),
    make: scene => place(scene, { walls: [pinned.doc], drawings: [line(4, 6, 10)], lights: [light("lamp", "Lamp", 7, 9, 20)] }),
    baseline: [{ do: "close" }, ...base, pinned.reset],
    steps: [
      {
        title: "The shadow follows a drag", conditions: "The wall's window is open. The stained glass throws coloured light above the white line.", you: "In the Mural section, find Placement. Drag the picture in the preview from side to side.",
        expect: "The coloured light slides along the white line while you drag.",
        pass: "It moves with the picture.", fail: "It stays still, or moves only when you let go.",
        setup: [AT_WINDOW, open]
      },
      {
        title: "Closing puts everything back", conditions: "Tint was set to red in the open window and is not saved, so the light above the white line is red.", you: "First see that the light is red. Then press Close the window.",
        expect: "Once the window closes, the light has the glass's own colours again.",
        pass: "The colours come back.", fail: "The light stays red.",
        setup: [AT_WINDOW, open, field("tint", "#ff0000")], press: flip("Close the window", { do: "close" }, "Open it with red", [open, field("tint", "#ff0000")])
      },
      {
        title: "Update Wall keeps a change", conditions: "Tint was set to red in the open window and is not saved, so the light above the white line is red.", you: "Click Update Wall at the foot of the window.",
        expect: "The window closes, and the light stays red.",
        pass: "The light stays red.", fail: "The glass's own colours come back.",
        setup: [AT_WINDOW, open, field("tint", "#ff0000")]
      },
      {
        title: "The rows follow the Source", conditions: "The wall's window is open, and Source reads Image file.", you: "Scroll to the Image rows of the Mural section. Press Change Source to Pattern.",
        expect: "With Source at Pattern, the Image row goes, and rows for Pattern, Size and Gap take its place.",
        pass: "The rows change at each press.", fail: "The Image row stays, or no pattern rows appear.",
        setup: [AT_WINDOW, open], press: flip("Change Source to Pattern", field("source", "pattern"), "Change it to Image file", field("source", "image"))
      }
    ]
  };

  return guided.api.build({
    test, scenes: [pictures, glass, placement, heights, lights, sight, fog, doorLight, doorSight, motion, windowScene],
    report: {
      modules: [...NEEDS, "lib-wrapper"],
      settings: ["eyeShadow", "frostHides", "floorLampHeight", "defaultHeight"].map(key => `${ID}.${key}`).concat("penumbra.general.quality"),
      calls: [`${ID}:quality`, `${ID}:debug.diagnose`]
    }
  });
})();
