// Penumbra – Wall Murals: eye shadow timing (0.15.1), for Slow Doors' image bars.
// Paste into a Script macro. Before running it:
//   - a wall with a mural and Sight from the image (a window, a grille) on screen, Eye shadows on;
//   - a token with vision selected (it's the viewer), and a few other tokens on screen;
//   - your usual window size and frame cap (Settings → Core → Maximum Framerate).
// Run it, then walk the selected token past the mural with the keyboard for the whole ~20 s.
// Four 5 s phases: asNow (redrawn only when something changes), everyFrame (redrawn every frame, as a moving
// door would ask), paced (30 a second, as slowDoors.edgesChanged), gpu (every frame, timed with the GPU: its fps
// is lowered by the timing itself, read its paintMs). Then a bench of testVisibility per token.
// The report goes to the console (F12) and to a whisper to you: copy the JSON from either.
(async () => {
  const api = game.modules.get("penumbra-wall-murals")?.api;
  if (!api?.debug?.timeEyeShadow) return ui.notifications.error("Eye shadow timing: needs Penumbra – Wall Murals 2.0.0 or later, turned on.");
  const seconds = 5;
  ui.notifications.info(`Eye shadow timing: ${seconds * 4} s. Walk your token past the mural now.`);
  const r = await api.debug.timeEyeShadow({ seconds, onPhase: n => ui.notifications.info(`Eye shadow timing: ${n}…`) });
  if (!r) return ui.notifications.error("Eye shadow timing: the canvas isn't ready.");
  if (!r.active || !r.mask) ui.notifications.warn("Eye shadow timing: the eye shadow wasn't drawing (no viewer, no mural with Sight from the image on screen, or Eye shadows off). The numbers are of nothing.");
  const ms = s => (s ? `${s.mean} / ${s.p95} / ${s.max}` : "–");
  const rows = r.phases.map(p => `<tr><td>${p.name}</td><td>${p.fps}</td><td>${p.redraws}</td><td>${ms(p.paintMs)}</td><td>${ms(p.updateMs)}</td><td>${p.testVisibility.perFrame}</td><td>${p.testVisibility.foundryMsPerFrame} + ${p.testVisibility.oursMsPerFrame}</td></tr>`).join("");
  const content = `<h3>Eye shadow timing</h3>
<p>${r.screen.width}×${r.screen.height} @${r.screen.resolution}, cap ${r.settings.maxFPS}, mask ${r.mask ? r.mask.texels.join("×") + `, ${r.mask.murals} mural(s)` : "none"}, ${r.tokensOnScreen} token(s) on screen</p>
<table><tr><th>phase</th><th>fps</th><th>redraws</th><th>paint ms (mean / p95 / max)</th><th>update ms</th><th>testVisibility / frame</th><th>its ms / frame (Foundry + ours)</th></tr>${rows}</table>
<p>Bench, per token: testVisibility ${ms(r.bench.testVisibilityMsPerToken)} ms, hidesToken ${ms(r.bench.hidesTokenMsPerToken)} ms</p>
<pre style="white-space:pre-wrap;font-size:10px">${JSON.stringify(r)}</pre>`;
  ChatMessage.create({ content, whisper: [game.user.id], speaker: { alias: "Wall Murals" } });
})();
