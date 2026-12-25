// Wall window – Live editing guided test: Wall Murals, Slow Doors and Wall Profile in one window.
(async () => {
  const test = "Wall window – Live editing", ID = "wall-murals", NEEDS = [ID, "slow-doors", "wall-profile", "penumbra"];
  if (!game.user.isGM) return ui.notifications.warn(`${test}: GM only.`);
  const guided = game.modules.get("guided-test"), missing = NEEDS.filter(id => !game.modules.get(id));
  if (!guided?.active || missing.length) return ui.notifications.error(`${test}: needs ${["guided-test", ...missing].join(", ")}.`);
  const off = NEEDS.filter(id => !game.modules.get(id).active);
  if (off.length) {
    await game.settings.set("core", "moduleConfiguration", { ...game.settings.get("core", "moduleConfiguration"), ...Object.fromEntries(off.map(id => [id, true])) });
    return { reload: true };
  }

  const mural = key => `flags.${ID}.mural.${key}`, door = key => `flags.slow-doors.${key}`, TOP = "sd-height-wallTop";
  // The light falls on the map below the short window.
  const windowAt = position => ({ do: "sheet", type: "Wall", id: "wall", position });
  const open = windowAt({ left: 700, top: 40, height: 380 }), openTall = windowAt({ left: 700, top: 40 }), close = { do: "close" };
  const field = (name, value) => ({ do: "field", name, value });
  const data = {
    width: 2000, height: 1400, padding: 0, grid: { size: 100, distance: 5, units: "ft" }, tokenVision: false, fog: { mode: CONST.FOG_EXPLORATION_MODES.DISABLED },
    environment: { darknessLevel: 1, globalLight: { enabled: false } }
  };
  const base = { "guided-test": { id: "wall" }, "wall-profile": { bottom: 0, top: 15 } };
  const lamp = { x: 700, y: 900, elevation: 20, config: { dim: 80, bright: 50, color: "#ffffff", alpha: 0.3 } };

  const window = {
    key: "mural", title: "A mural in the wall's window", data,
    make: async scene => {
      await scene.createEmbeddedDocuments("Wall", [{ c: [400, 600, 1000, 600], light: 0, flags: { ...base, [ID]: { mural: { enabled: true, image: `modules/${ID}/assets/stained-glass.webp` } } } }]);
      await scene.createEmbeddedDocuments("AmbientLight", [lamp]);
    },
    baseline: [close, { do: "update", type: "Wall", id: "wall", changes: { [mural("offsetX")]: null, [mural("tint")]: "", "flags.wall-profile.top": 15 } }, { do: "pan", x: 140, y: 100, scale: 0.5 }],
    steps: [
      {
        title: "The shadow follows a drag", conditions: "The wall's window is open. The stained glass throws coloured light above the wall.", you: "In Mural, find Placement. Drag the Offset X slider from side to side.",
        expect: "The coloured light slides along the wall while the slider moves.", pass: "It moves with the slider.", fail: "It stalls, or moves only on release.",
        setup: [open]
      },
      {
        title: "A height moves the shadow at once", conditions: "The wall is 15 ft tall and the lamp hangs at 20 ft.", you: "Under Heights, click Wall Top and hold the down arrow until it reads 5.",
        expect: "The coloured light shortens as the number falls, and open light takes its place.", pass: "The light changes with each number.", fail: "The light changes only after you leave the box, or never.",
        setup: [open]
      },
      {
        title: "Escape restores the wall", conditions: "Tint was set to red in the open window, so the light above the wall is red.", you: "Click the window's title bar, then press Escape.",
        expect: "The window closes and the light takes back the glass's own colours.", pass: "The colours are back.", fail: "The light stays red.",
        setup: [open, field(mural("tint"), "#ff0000")]
      },
      {
        title: "Update keeps the wall", conditions: "Tint was set to red in the open window, so the light above the wall is red.", you: "Click Update Wall at the foot of the window.",
        expect: "The window closes and the light stays red.", pass: "The light stays red.", fail: "The colours come back, or the window stays open.",
        setup: [open, field(mural("tint"), "#ff0000")]
      }
    ]
  };

  const doorway = {
    key: "door", title: "A door in the wall's window", data: { ...data, environment: { darknessLevel: 0, globalLight: { enabled: true } } },
    make: async scene => {
      await scene.createEmbeddedDocuments("Wall", [{ c: [400, 600, 1000, 600], door: 1, animation: { type: "swing", texture: "modules/slow-doors/assets/door.webp" }, flags: { ...base, "slow-doors": { name: "Mill door" } } }]);
    },
    baseline: [close, { do: "update", type: "Wall", id: "wall", changes: { [door("bars")]: 3 } }, { do: "pan", x: 850, y: 600, scale: 0.8 }],
    steps: [
      {
        title: "The sections stand in order", conditions: "The door's window is open.", you: "Scroll the window from top to bottom.",
        expect: "Under Door Configuration stand Heights, Door Animation, Slow Doors and Mural, in that order and each once.", pass: "The order is right.", fail: "A section is missing, doubled or out of place.",
        setup: [openTall]
      },
      {
        title: "The close button restores the door", conditions: "The door is saved with 3 bars. Bars was set to 8 in the open window.", you: "Press Close the window, then Open the window, and look at Bars in the Slow Doors section.",
        expect: "Bars reads 3.", pass: "Bars reads 3.", fail: "Bars still reads 8.",
        setup: [openTall, field(door("bars"), 8)], press: [{ label: "Close the window", actions: [close], back: { label: "Open the window", actions: [openTall] } }]
      }
    ]
  };

  return guided.api.build({ test, report: { modules: NEEDS, settings: [], calls: [] }, scenes: [window, doorway] });
})();
