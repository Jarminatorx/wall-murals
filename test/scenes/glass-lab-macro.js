// Wall Murals glass lab. Paste into a Script macro and run it as GM.
// One Penumbra light and three short walls across the room. The middle one carries the glass lab's window
// (assets/test/glass-lab.webp): black lead at alpha 1 (solid), multicoloured panes at light-grey alphas (glass), one
// clear hole, one white pane.
// What to look for:
// - the floor south of the window: the pattern in the panes' colours, black at the lead, plain light through the hole;
// - a token south of it (Eye shadow on): the lead blocks the view, each pane dims and tints it (its colour,
//   whatever the scene's darkness); raise the token (eyes above 6 ft) to see the floor through the clear hole;
// - in the wall's sheet: Alpha's Invert (bars are glass), Lift (the hole fills in), Gain (lead and panes thin out),
//   Gamma (under 1 the panes thin towards clear, lead and the hole stay).
// Run it again for a fresh copy.
(async () => {
  const MOD = "wall-murals";
  if (!game.user.isGM) return ui.notifications.warn("Glass lab: GM only.");
  if (!game.modules.get(MOD)?.active) return ui.notifications.error("Glass lab: turn on Wall Murals first.");
  const g = 100, ft = 5, cols = 15, rows = 12;
  const scene = await Scene.create({
    name: "Murals – Glass lab", width: cols * g, height: rows * g, padding: 0,
    grid: { size: g, distance: ft, units: "ft" },
    backgroundColor: "#8a8478",
    environment: { darknessLevel: 0.85 },
    tokenVision: true
  });
  await scene.view();

  const S = CONST.EDGE_SENSE_TYPES ?? CONST.WALL_SENSE_TYPES, M = CONST.WALL_MOVEMENT_TYPES ?? S;
  const px = v => v * g;
  const heights = (bottom, top) => ({ "wall-profile": { bottom, top } });
  // Two plain walls either side (they stop light and sight), the window between them: visual only (light and sight
  // pass for the mural to shade them; the eye shadow hides what the lead and panes hide).
  const plain = (a, b) => ({ c: [a, 5, b, 5].map(px), move: M.NORMAL, sight: S.NORMAL, light: S.NORMAL, sound: S.NORMAL, flags: heights(0, 12) });
  const windowWall = {
    c: [5.5, 5, 9.5, 5].map(px), move: M.NORMAL, sight: S.NONE, light: S.NONE, sound: S.NONE,
    flags: { ...heights(1, 11), [MOD]: { mural: { enabled: true, image: `modules/${MOD}/assets/test/glass-lab.webp`, sight: "image" } } }
  };
  await scene.createEmbeddedDocuments("Wall", [plain(2, 5.5), windowWall, plain(9.5, 13)]);

  // The light: north of the window, above its top, a small bulb (Penumbra).
  await scene.createEmbeddedDocuments("AmbientLight", [{
    x: px(7.5), y: px(2.5), elevation: 14,
    config: { dim: 40, bright: 25, color: "#fff1d6", alpha: 0.25 },
    flags: { penumbra: { shadows: { bulb: 0.3 } } }
  }]);

  try {
    await scene.createEmbeddedDocuments("Drawing", [{
      x: px(1), y: px(10.2), shape: { type: "r", width: px(13), height: px(1.4) },
      text: "Glass lab: lead solid, panes glass (their alpha), one clear hole.\nDrop a token south of the window to look through it.",
      fontSize: 26, textColor: "#ffffff", strokeWidth: 0, fillType: 0, textAlpha: 0.9
    }]);
  } catch (err) { console.warn("Glass lab: label not made", err); }

  ui.notifications.info("Glass lab made: one light, three walls, the window in the middle.", { permanent: true });
})();
