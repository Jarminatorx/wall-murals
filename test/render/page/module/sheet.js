import { start } from "./start.js";

export default async function () {
  const { M, out, check, image, mural, lights, lamp, at } = await start();
  // ---- The wall sheet ----
  const form = document.createElement("form");
  form.innerHTML = `<div class="form-group"><select name="light"><option value="0">None</option><option value="20" selected>Normal</option></select></div><footer class="form-footer"><button type="submit">Save</button></footer>`;
  document.body.append(form);
  let refit = 0;
  const sheetApp = { document: mural, setPosition: () => refit++ };
  Hooks.callAll("renderWallConfig", sheetApp, form);
  const fs = form.querySelector("fieldset.pwm-mural");
  // 0.11.0: one kit section, its four sub-heads in order, after the restrictions (here their row), before the footer.
  const subs = [...fs.querySelectorAll(".pwm-sub")].map(d => d.dataset.pwmKey);
  check("sheet: one kit section with Image, Wall (0.37.0), Colour, Alpha, Placement, Motion", form.querySelectorAll("fieldset").length === 1 && fs.classList.contains("pwm-section") && subs.join() === "pwm:image,pwm:wall,pwm:colour,pwm:alpha,pwm:placement,pwm:motion", subs.join());
  check("sheet: after the restrictions (the last wall section here), before the footer", !!fs.previousElementSibling?.querySelector('[name="light"]') && fs.nextElementSibling?.classList.contains("form-footer"));
  check("sheet: the sub-heads collapse (kit chevrons)", fs.querySelectorAll(".pwm-sub-head > .pwm-chev").length === 6 && !!fs.querySelector(":scope > legend > .pwm-chev"));
  check("sheet: sway's fields in the motion flag", ["amount", "speed", "gust"].every(k => form.querySelector(`[name="flags.penumbra-wall-murals.motion.sway.${k}"]`)));
  const names = [...form.querySelectorAll("fieldset [name]")].map(e => e.getAttribute("name"));
  const keys = ["enabled", "image", "blend", "thickness", "colourGain", "colourGamma", "colourLift", "saturation", "tint", "colourInvert", "alphaInvert", "alphaLift", "alphaGain", "frost", "ripple", "rippleSize", "rippleSpeed", "rippleAngle", "rippleTint", "fit", "tile", "scaleX", "scaleY", "offsetX", "offsetY", "rotation", "fillColor", "fillOpacity", "spin", "drift", "driftAngle", "pulse", "pulseSpeed", "pulseShape", "swirl", "swirlRadius", "swirlSpeed"];
  check("sheet: fields named after the flags", keys.every(k => names.includes(`flags.penumbra-wall-murals.mural.${k}`)), names.join(","));
  check("sheet: one field per name (kit sliders: the number box saves)", new Set(names).size === names.length);
  // 0.25.0 (the user: Glass's three settings looked the same): every mural field reaches the live preview (Glass didn't).
  { const SK = (await import("/scripts/wall-sheet.js"))._test.KEYS, pre = "flags.penumbra-wall-murals.mural.";
    const missed = names.filter(n => n.startsWith(pre)).map(n => n.slice(pre.length)).filter(k => !SK.includes(k));
    check("0.25: every mural field is in the live preview's values", missed.length === 0, missed.join(","));
    const v = (await import("/scripts/wall-sheet.js"))._test.readValues(form);
    check("0.46: no Glass row (dropped for now)", !form.querySelector('[name$=".glassParts"]')); }
  // ---- 0.36.0: patterns; 0.37.0: Image's Source picks the image or a pattern; the Wall group holds what both use. ----
  {
    const srcSel = form.querySelector('[name="flags.penumbra-wall-murals.mural.source"]');
    const sel = form.querySelector('[name="flags.penumbra-wall-murals.mural.pattern"]');
    const imgRow = form.querySelector(".pwm-image-row"), patRows = [...form.querySelectorAll(".pwm-src-pattern")], seedRow = form.querySelector(".pwm-pattern-seed");
    const fitRow = form.querySelector('[name="flags.penumbra-wall-murals.mural.fit"]').closest(".pwm-locked-by-pattern, .pwm-row, .pwm-place-row, .form-group");
    const tileRow = form.querySelector('[name="flags.penumbra-wall-murals.mural.tile"]').closest(".pwm-locked-by-pattern, .pwm-row, .pwm-place-row, .form-group");
    const wallSub = form.querySelector('.pwm-sub[data-pwm-key="pwm:wall"]');
    check("0.37 sheet: a Source in the Image group; Thickness, Face, Sight, Glass, Frost in Wall", !!srcSel?.closest('.pwm-sub[data-pwm-key="pwm:image"]') && ["thickness", "face", "sight", "frost"].every(k => wallSub?.querySelector(`[name="flags.penumbra-wall-murals.mural.${k}"]`)));
    check("0.37 sheet: no Angle, no box", !form.querySelector('[name$=".patternAngle"]') && !form.querySelector('[name$=".patternOn"]'));
    const off = r => r.classList.contains("pwm-locked-by-pattern") && !r.hidden;
    const driftOff = () => form.querySelector('[name="flags.penumbra-wall-murals.mural.drift"]').closest(".pwm-row").classList.contains("pwm-na");
    check("0.38 sheet: Image source: the Image row live, the pattern rows greyed in place (not hidden), Fit and Tile live", srcSel.value === "image" && !off(imgRow) && patRows.every(off) && !fitRow.classList.contains("pwm-locked-by-pattern") && !tileRow.classList.contains("pwm-locked-by-pattern"));
    srcSel.value = "pattern"; srcSel.dispatchEvent(new Event("change", { bubbles: true }));
    check("0.39 sheet: Pattern source: its rows live (Seed and Gap Y greyed for bars), the Image row greyed in place", off(imgRow) && patRows.filter(r => r !== seedRow && !r.classList.contains("pwm-pattern-gapy")).every(r => !off(r) && !r.hidden) && off(seedRow) && off(form.querySelector(".pwm-pattern-gapy")));
    check("0.38 sheet: a pattern tiles: Drift live though Tile says off", form.querySelector('[name="flags.penumbra-wall-murals.mural.tile"]').value === "off" && !driftOff());
    check("0.37 sheet: Pattern greys out Fit and Tile", fitRow.classList.contains("pwm-locked-by-pattern") && tileRow.classList.contains("pwm-locked-by-pattern"));
    sel.value = "splatter"; sel.dispatchEvent(new Event("change", { bubbles: true }));
    check("0.37 sheet: splatter: Seed live", !off(seedRow));
    sel.value = "grid"; sel.dispatchEvent(new Event("change", { bubbles: true }));
    const v = (await import("/scripts/wall-sheet.js"))._test.readValues(form);
    check("0.36 sheet: the live preview reads the pattern", v.source === "pattern" && v.pattern === "grid" && "patternSize" in v && "patternSeed" in v, JSON.stringify(v).slice(0, 200));
    const src = M.imageSrc(mural, { ...v, enabled: true });
    check("0.37: the mural's picture is the pattern's tile (no wall size)", /^pattern:grid;size=1;gap=1$/.test(String(src)), src);
    await new Promise(r => setTimeout(r, 150)); await new Promise(r => requestAnimationFrame(r));
    const status = form.querySelector(".pwm-status")?.textContent ?? "";
    check("0.36 sheet: no 'no image' warning with a pattern", !status.includes("StatusNoImage"), status);
    M.flush();
    await Promise.all([...M._test.images.values()].map(e => e.promise));
    const pe = [...M._test.images.values()].find(e => String(e.src).startsWith("pattern:grid"));
    check("0.36: the pattern's picture loads as an image does (texture, blurred and opened copies)", !!pe?.texture && !!pe.texture.penumbraBlur && !!pe.texture.penumbraOpen && !pe.error, pe?.error);
    sel.value = "bars"; sel.dispatchEvent(new Event("change", { bubbles: true }));
    srcSel.value = "image"; srcSel.dispatchEvent(new Event("change", { bubbles: true }));
    check("0.37 sheet: back to Image: its row back, Fit and Tile live; Drift greyed again (Tile off)", !off(imgRow) && !fitRow.classList.contains("pwm-locked-by-pattern") && driftOff());
  }
  check("sheet: image value", fs.querySelector('[name="flags.penumbra-wall-murals.mural.image"]').value === image);
  const enable = fs.querySelector(":scope > legend .pwm-legend-toggle");
  check("sheet: the legend's box is on for a mural saved before 0.11.0", enable?.checked === true);
  const status = fs.querySelector(".pwm-status");
  check("status: says the wall still blocks light", !status.hidden && status.textContent.includes("LightNote") && status.classList.contains("pwm-warn"), status.textContent);
  const lightSel = form.querySelector('[name="light"]');
  lightSel.value = "0"; lightSel.dispatchEvent(new Event("change", { bubbles: true }));
  await new Promise(r => setTimeout(r, 350));
  check("status: no light note at Light None", !status.textContent.includes("LightNote"), status.textContent);
  // Off: a plain wall again, Light back to Normal; on: Light None again.
  enable.checked = false; enable.dispatchEvent(new Event("change", { bubbles: true }));
  await new Promise(r => requestAnimationFrame(r)); await new Promise(r => requestAnimationFrame(r));
  check("off: Light back to Normal, the section dimmed", lightSel.value === "20" && fs.classList.contains("pwm-off"), lightSel.value);
  check("off: no mural on the wall (live)", !M._test.currentMurals().some(e => e.id === "w1"));
  await new Promise(r => setTimeout(r, 350));
  check("status: off said so", status.textContent.includes("StatusOff"), status.textContent);
  enable.checked = true; enable.dispatchEvent(new Event("change", { bubbles: true }));
  await new Promise(r => requestAnimationFrame(r)); await new Promise(r => requestAnimationFrame(r));
  check("on: Light to None, the mural back", lightSel.value === "0" && !fs.classList.contains("pwm-off") && M._test.currentMurals().some(e => e.id === "w1"), lightSel.value);
  M.flush();
  await new Promise(r => setTimeout(r, 350));
  check("status: casting for its lights", status.textContent.includes("StatusCasting") && !status.classList.contains("pwm-warn"), status.textContent);
  // 0.13.1: the status catches up when a light's mask is drawn later (a new image loading): no light yet, then a
  // light's mask redrawn, and the line says so without another edit.
  const srcs = [...canvas.effects.lightSources.values()].filter(x => M._test.stateOf(x)?.on);
  srcs.forEach(x => { M._test.stateOf(x).on = false; });
  lightSel.dispatchEvent(new Event("change", { bubbles: true }));
  await new Promise(r => setTimeout(r, 350));
  check("status: no light casts it (yet)", status.textContent.includes("StatusNoLight"), status.textContent);
  srcs.forEach(x => { M._test.stateOf(x).on = true; });
  Hooks.callAll("penumbraWallMurals.maskChanged", srcs[0]);
  await new Promise(r => setTimeout(r, 350));
  check("status: a mask drawn later, the line catches up", srcs.length > 0 && status.textContent.includes("StatusCasting"), status.textContent);
  Hooks.callAll("renderWallConfig", sheetApp, form);
  check("sheet: saves as 0.22.0's look (blend 5: Ripple's size in squares)", form.querySelector('[name="flags.penumbra-wall-murals.mural.blend"]')?.value === "5");
  check("sheet: Tint in Colour, Lift / Gain / Invert in Alpha, no Opacity or Glass", !!form.querySelector('[data-pwm-key="pwm:colour"] [name="flags.penumbra-wall-murals.mural.tint"]') && ["alphaLift", "alphaGain", "alphaInvert"].every(k => form.querySelector(`[data-pwm-key="pwm:alpha"] [name="flags.penumbra-wall-murals.mural.${k}"]`)) && !form.querySelector('[name="flags.penumbra-wall-murals.mural.opacity"]') && !form.querySelector('[name="flags.penumbra-wall-murals.mural.glassOn"]'));
  check("sheet: Fit, Fill in Placement", ["fit", "fillColor", "fillOpacity"].every(k => form.querySelector(`[data-pwm-key="pwm:placement"] [name="flags.penumbra-wall-murals.mural.${k}"]`)));
  check("sheet: added once (and fitted)", form.querySelectorAll("fieldset.pwm-mural").length === 1 && refit >= 1);

  // The card: the wall's shape (20 ft × 10 ft), the image on it once loaded (its left quarter is clear).
  const card = form.querySelector(".pwm-pv-card-canvas");
  // 0.22.0: the kit's card draws on the next frame.
  await new Promise(r => requestAnimationFrame(r)); await new Promise(r => requestAnimationFrame(r));
  // 0.10.2: a fixed box (a 20 ft wall of this length: square here), the 20 × 10 ft wall drawn in it to scale, on its foot.
  check("card: a fixed box, a 20 ft wall's size", card.width === 260 && card.height === 260, `${card.width}x${card.height}`);
  check("card: its size", form.querySelector(".pwm-pv-card-size").textContent === "20 × 10 ft", form.querySelector(".pwm-pv-card-size").textContent);
  await new Promise(r => setTimeout(r, 50)); await new Promise(r => requestAnimationFrame(r));
  const round3 = v => Math.round(v * 1000) / 1000;
  const cpx = (cv, x, y) => [...cv.getContext("2d").getImageData(x, y, 1, 1).data.slice(0, 3)];
  // 0.6.0: the card is the wall lit from behind, a light checkerboard (0.9 / 0.72) seen through it.
  const isChecker = p => p[0] === p[1] && p[1] === p[2] && [229, 230, 183, 184].includes(p[0]);
  check("card: clear quarter shows the checkerboard", isChecker(cpx(card, 20, 190)), cpx(card, 20, 190));
  check("card: the opaque image (Colour 0) stops the light on the rest", cpx(card, 150, 190).every(v => v < 4) && cpx(card, 150, 60).every(v => v < 4), cpx(card, 150, 190));
  // ---- 0.17.0: the preview window ----
  const PW = await import("/scripts/preview-window.js");
  const CC = { _test: { controls: PW.pv._test.controls } };
  const frames = async (n = 2) => { for (let i = 0; i < n; i++) await new Promise(r => requestAnimationFrame(r)); };
  form.querySelector('[data-pwm-pv="popout"]').click();
  await new Promise(r => setTimeout(r, 30)); await frames(3);
  const pv = PW.previewWindow();
  const winEl = document.querySelector(".pwm-preview-app");
  check("window: the pop-out opens a Foundry window (ApplicationV2) on this wall", !!pv?.rendered && !!winEl && pv.ctl === CC._test.controls.get(sheetApp) && !document.querySelector(".pwm-card-window"));
  check("window: its title names the wall", winEl?.querySelector(".window-title")?.textContent.includes("PreviewTitle"), winEl?.querySelector(".window-title")?.textContent);
  check("window: Image, Placement, Colour and Alpha, named as the sheet's fields", ["image", "fit", "tile", "scaleX", "scaleY", "offsetX", "offsetY", "rotation", "fillColor", "fillOpacity", "colourGain", "colourGamma", "colourLift", "saturation", "tint", "colourInvert", "alphaInvert", "alphaLift", "alphaGain"].every(k => winEl.querySelector(`.pwm-pv-panel [name="flags.penumbra-wall-murals.mural.${k}"]`)));
  check("window: Colour starts folded", winEl.querySelector('[data-pwm-key="pwm:pv:colour"]')?.classList.contains("pwm-collapsed"));
  // ---- 0.23.0: kit 1.9.0's items ----
  {
    const PL = ["fit", "tile", "scale", "offset", "rotation", "fill", "opacity"];
    check("1.9 sheet: Placement is the kit's rows beside the card, in a kit grid; none of Murals' own", PL.every(k => form.querySelector(`[data-pwm-key="pwm:placement"] .pwm-pv-side.pwm-grid > .pwm-place-${k}`)) && !form.querySelector(".pwm-pgrid, .pwm-prow"));
    check("1.9 sheet: Fit keeps Wall height from image; Tile has Mirror", !!form.querySelector('[data-pwm-key="pwm:placement"] [name="flags.penumbra-wall-murals.mural.fit"] option[value="height"]') && !!form.querySelector('[data-pwm-key="pwm:placement"] [name="flags.penumbra-wall-murals.mural.tile"] option[value="mirror"]'));
    check("1.9 sheet: Sway's Speed and Gust sit in under Sway", ["speed", "gust"].every(k => form.querySelector(`[name="flags.penumbra-wall-murals.motion.sway.${k}"]`)?.closest(".pwm-row")?.classList.contains("pwm-row-sub")));
    check("1.9 window: Placement is the kit's rows", PL.every(k => winEl.querySelector(`[data-pwm-key="pwm:pv:placement"] .pwm-place-${k}`)));
    const mot = winEl.querySelector('[data-pwm-key="pwm:pv:motion"]');
    check("1.9 window: a Motion sub-group with Sway and the kit's motion rows", !!mot && ["spin", "drift", "driftAngle", "pulse", "swirl", "swirlSpeed", "ripple"].every(k => mot.querySelector(`[name="flags.penumbra-wall-murals.mural.${k}"]`)) && !!mot.querySelector('[name="flags.penumbra-wall-murals.motion.sway.amount"]'));
    const wSpin = mot?.querySelector('[name="flags.penumbra-wall-murals.mural.spin"]');
    wSpin.value = "30"; wSpin.dispatchEvent(new Event("change", { bubbles: true }));
    await frames(2);
    check("1.9 window: Spin set in the window lands in the sheet", form.querySelector('[name="flags.penumbra-wall-murals.mural.spin"]').value === "30");
    const sSpin = form.querySelector('[name="flags.penumbra-wall-murals.mural.spin"]');
    sSpin.value = ""; sSpin.dispatchEvent(new Event("change", { bubbles: true }));
    check("1.9: no container-type override, no kit pv- class styled by Murals", !PW.PREVIEW_CSS.includes("container-type") && !/\.pwm-pv-(?!panel\b)/.test(PW.PREVIEW_CSS), PW.PREVIEW_CSS);
    await frames(3); pv.stage.draw();
    const cl = CC._test.controls.get(sheetApp)?.card?.last;
    check("1.9 card: the turning point is the image's middle, inside the card", !!cl?.axis && Math.abs(cl.axis.x - (cl.inner.x + cl.inner.w / 2)) < 1 && Math.abs(cl.axis.y - (cl.inner.y + cl.inner.h / 2)) < 1, JSON.stringify(cl?.axis));
    check("1.9 window: the turning point marked", !!winEl.querySelector(".pwm-pv-dims .pwm-pv-axis") && Number.isFinite(pv.stage.last.axis?.x));
    const wc = winEl.querySelector(".pwm-pv-canvas");
    // Pictures to look at: the sheet's Placement (card beside the kit's rows) and the window with its new Motion group.
    // (A mock: no Foundry theme, no language file, so labels show as their keys.)
    winEl.style.visibility = "hidden";
    form.querySelector('[data-pwm-key="pwm:placement"]')?.scrollIntoView();
    await window.shootElement('[data-pwm-key="pwm:placement"]', "sheet-placement");
    winEl.style.visibility = "";
    const formVis = form.style.visibility; form.style.visibility = "hidden";
    mot.classList.remove("pwm-collapsed");
    await frames(2);
    await window.shootElement(".pwm-preview-app", "preview-window");
    form.style.visibility = formVis;
    check("1.9 window: laid out from the kit's frame (40 display px or more round the wall)", pv.stage.last.inner.x * wc.clientWidth / wc.width >= 39 && pv.stage.last.inner.y * wc.clientHeight / wc.height >= 39, `${pv.stage.last.inner.x} ${wc.width} ${wc.clientWidth}`);
  }
  const wcv = winEl.querySelector(".pwm-pv-canvas");
  const at2 = (fu, fv) => { const d = pv.stage.last; return cpx(wcv, Math.floor(d.inner.x + fu * d.inner.w), Math.floor(d.inner.y + fv * d.inner.h)); };
  check("window: a bigger card, the wall fitted with a frame round it (40 px at least, 0.21.0: room for the marks)", pv.stage.last && pv.stage.last.inner.w > 200 && pv.stage.last.inner.x >= 24, JSON.stringify(pv.stage.last?.inner));
  check("window: the clear quarter shows the checkerboard, the rest stops the light", isChecker(at2(0.1, 0.5)) && at2(0.6, 0.5).every(v => v < 4), `${at2(0.1, 0.5)} ${at2(0.6, 0.5)}`);
  const sx = form.querySelector('[name="flags.penumbra-wall-murals.mural.scaleX"]');
  sx.value = "-1"; sx.dispatchEvent(new Event("input", { bubbles: true }));
  await frames(3);
  check("card: follows the sheet (mirrored: the clear quarter moves right)", isChecker(cpx(card, 230, 190)) && !isChecker(cpx(card, 20, 190)), `${cpx(card, 230, 190)} ${cpx(card, 20, 190)}`);
  check("window: follows the sheet's card too", isChecker(at2(0.9, 0.5)) && !isChecker(at2(0.1, 0.5)), `${at2(0.9, 0.5)} ${at2(0.1, 0.5)}`);
  check("window: its Scale X box follows the sheet", winEl.querySelector('.pwm-pv-panel [name="flags.penumbra-wall-murals.mural.scaleX"]').value === "-1");
  sx.value = ""; sx.dispatchEvent(new Event("input", { bubbles: true }));
  await frames(3);
  // The window's controls write the sheet's fields (the sheet stays the one source of truth).
  const wOx = winEl.querySelector('.pwm-pv-panel [name="flags.penumbra-wall-murals.mural.offsetX"]');
  wOx.value = "0.2"; wOx.dispatchEvent(new Event("input", { bubbles: true }));
  await frames(3);
  const sOx = form.querySelector('[name="flags.penumbra-wall-murals.mural.offsetX"]');
  check("window → sheet: Offset X set in the sheet's own field", sOx.value === "0.2");
  M.flush();
  check("window → sheet: the live preview has it", M._test.currentMurals().find(e => e.id === "w1")?.mural.look.offsetX === 0.2);
  check("window: nothing saved", mural.flags["penumbra-wall-murals"].mural.offsetX === undefined);
  // Scale's link from the window.
  const link = form.querySelector(".pwm-link");
  link.setAttribute("aria-pressed", "true");
  // 0.23.0 (kit 1.9.0): the link is the kit's ui.pair button, in the sheet and the window's panel alike; the window's
  // works the sheet's. (It follows the user's own typing only, so a scripted event here sets X alone.)
  await frames(2);
  const wLink = winEl.querySelector('.pwm-pv-panel [data-pwm-link]');
  check("window: Scale's link is the kit's, pressed as the sheet's", !!wLink && link.matches("[data-pwm-link]") && wLink.getAttribute("aria-pressed") === "true", wLink?.outerHTML);
  wLink.click(); await frames(1);
  check("window: its link button works the sheet's", link.getAttribute("aria-pressed") === "false");
  wLink.click(); await frames(1);
  const wSx = winEl.querySelector('.pwm-pv-panel [name="flags.penumbra-wall-murals.mural.scaleX"]');
  wSx.value = "0.5"; wSx.dispatchEvent(new Event("input", { bubbles: true }));
  const wSy = winEl.querySelector('.pwm-pv-panel [name="flags.penumbra-wall-murals.mural.scaleY"]');
  wSy.value = "0.5"; wSy.dispatchEvent(new Event("input", { bubbles: true }));
  await frames(2);
  check("window: Scale typed in the window lands in the sheet", sx.value === "0.5" && form.querySelector('[name="flags.penumbra-wall-murals.mural.scaleY"]').value === "0.5" && link.getAttribute("aria-pressed") === "true");
  // Image colours: the picture's own colour (#402010) where the lit view is black.
  winEl.querySelector('[data-pwm-pv="view:mode:image"]').click();
  sOx.value = ""; sOx.dispatchEvent(new Event("input", { bubbles: true }));
  for (const k of ["scaleX", "scaleY"]) { const e = form.querySelector(`[name="flags.penumbra-wall-murals.mural.${k}"]`); e.value = ""; e.dispatchEvent(new Event("input", { bubbles: true })); }
  await frames(3); pv.stage.draw();
  const ic = at2(0.6, 0.5);
  // 0.39.0: graded (Vivid gone): the picture's own colour, #402010.
  check("window: Image colours shows the picture's colour (graded)", Math.abs(ic[0] - 64) <= 3 && Math.abs(ic[1] - 32) <= 3 && Math.abs(ic[2] - 16) <= 3, ic);
  check("window: the view is remembered per client", JSON.parse(localStorage.getItem("penumbra-wall-murals.preview.view")).mode === "image");
  // Outside: Scale 2 runs the image past the wall; the frame shows it faintly, or not at all with Outside off.
  for (const k of ["scaleX", "scaleY"]) { const e = form.querySelector(`[name="flags.penumbra-wall-murals.mural.${k}"]`); e.value = "2"; e.dispatchEvent(new Event("input", { bubbles: true })); }
  await frames(3); pv.stage.draw();
  const pastTop = () => { const d = pv.stage.last; return cpx(wcv, Math.floor(d.inner.x + 0.6 * d.inner.w), d.inner.y - 4); };
  const faint = pastTop();
  check("window: Outside shows the image faintly past the wall (about a third)", faint[0] > 14 && faint[0] < 30, faint);
  out.shots = { "preview-outside": wcv.toDataURL() };
  winEl.querySelector('[data-pwm-pv="view:outside"]').click(); pv.stage.draw();
  check("window: Outside off, the frame is black", pastTop().every(v => v === 0), pastTop());
  winEl.querySelector('[data-pwm-pv="view:outside"]').click();
  winEl.querySelector('[data-pwm-pv="view:mode:lit"]').click();
  for (const k of ["scaleX", "scaleY"]) { const e = form.querySelector(`[name="flags.penumbra-wall-murals.mural.${k}"]`); e.value = ""; e.dispatchEvent(new Event("input", { bubbles: true })); }
  await frames(3); pv.stage.draw();
  // The handle: a short drag snaps Offset onto the middle (and says so), Alt drags freely; the drag draws drafts.
  {
    const r = wcv.getBoundingClientRect();
    const k = wcv.width / r.width, w = pv.stage.last.inner.w;
    const drafts = pv.stage.draws.draft;
    const down = { bubbles: true, button: 0, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, pointerId: 1 };
    wcv.dispatchEvent(new PointerEvent("pointerdown", down));
    wcv.dispatchEvent(new PointerEvent("pointermove", { ...down, clientX: down.clientX + 3 }));
    check("snap: a small drag lands Offset on the middle", Number(sOx.value) === 0 && pv.stage.guides?.[0]?.axis === "x" && pv.stage.snapText.includes("SnapMiddle"), `${sOx.value} ${pv.stage.snapText}`);
    pv.stage.draw(null, true); out.shots["preview-snap"] = wcv.toDataURL();
    // 0.21.0: the snap chip and the length / height marks are the window's own (crisp), not in the canvas.
    {
      const chip = winEl.querySelector(".pwm-pv-chip"), svg = winEl.querySelector(".pwm-pv-dims");
      check("window 0.21: the snap chip is HTML over the card", !!chip && !chip.hidden && chip.textContent.includes("SnapMiddle"), chip?.outerHTML);
      const texts = [...(svg?.querySelectorAll("text") ?? [])].map(t => t.textContent);
      check("window 0.21: the wall's length as a wall (two handles) and its height dotted, both labelled", svg?.querySelectorAll(":scope > circle").length === 2 && !!svg.querySelector("line[stroke-dasharray]") && texts.some(t => t.startsWith("20")) && texts.length >= 2, JSON.stringify(texts));
    }
    // 0.25.0 (the user: no eye line in the preview with its box on): Sight from the image draws it and its label.
    {
      const ss = form.querySelector('[name="flags.penumbra-wall-murals.mural.sight"]'), was = ss.value;
      ss.value = "wall"; ss.dispatchEvent(new Event("change", { bubbles: true }));
      await new Promise(r => setTimeout(r, 120)); await frames(2); pv.stage.draw();
      const t0 = [...(winEl.querySelector(".pwm-pv-dims")?.querySelectorAll("text") ?? [])].map(t => t.textContent);
      check("0.25 window: Sight as the wall, the eye's height still drawn and labelled", Number.isFinite(pv.stage.last?.eyeY) && t0.some(t => t.includes("EyeLine")), JSON.stringify([pv.stage.last?.eyeY, t0]));
      // 0.30.0 (the user: the eye line vanished with Door on): the same with the wall a door.
      {
        const dsel = form.querySelector('select[name="door"]'), dwas = dsel?.value, docWas = sheetApp.document.door;
        if (dsel) { dsel.value = "1"; } sheetApp.document.door = 1;
        (dsel ?? ss).dispatchEvent(new Event("change", { bubbles: true }));
        await new Promise(r => setTimeout(r, 120)); await frames(2); pv.stage.draw();
        const td = [...(winEl.querySelector(".pwm-pv-dims")?.querySelectorAll("text") ?? [])].map(t => t.textContent);
        check("0.30 window: on a door, the eye's height still drawn and labelled", Number.isFinite(pv.stage.last?.eyeY) && td.some(t => t.includes("EyeLine")), JSON.stringify([pv.stage.last?.eyeY, td, !!dsel]));
        CC._test.controls.get(sheetApp)?.card?.draw?.();
        const cd = CC._test.controls.get(sheetApp)?.card?.last;
        check("0.31 card: on a door, the sheet's card draws the eye line too", Number.isFinite(cd?.eyeY), JSON.stringify(cd ? Object.keys(cd) : null));
        // 0.36.0: with Sight from the image, the window's line on a door is sight's own (green / amber / red runs).
        ss.value = "image"; ss.dispatchEvent(new Event("change", { bubbles: true }));
        await new Promise(r => setTimeout(r, 120)); await frames(2);
        const ctlD = CC._test.controls.get(sheetApp);
        let ds = null;
        for (let i = 0; i < 20 && !(ds?.runs?.length); i++) { ds = ctlD?.pwm?.opts?.()?.opts?.sight; if (!(ds?.runs?.length)) await new Promise(r => setTimeout(r, 50)); }
        check("0.36 window: on a door with Sight from the image, the eye line is sight's runs", !!ds && !ds.eyeOnly && ds.runs?.length > 0, JSON.stringify([ds, form.querySelector(`[name="flags.penumbra-wall-murals.mural.sight"]`)?.value, form.querySelector(`[name="flags.penumbra-wall-murals.mural.source"]`)?.value]).slice(0, 300));
        ss.value = "wall"; ss.dispatchEvent(new Event("change", { bubbles: true }));
        await new Promise(r => setTimeout(r, 120)); await frames(2);
        if (dsel) dsel.value = dwas; sheetApp.document.door = docWas;
        (dsel ?? ss).dispatchEvent(new Event("change", { bubbles: true }));
        await new Promise(r => setTimeout(r, 120)); await frames(2);
      }
      const cl0 = CC._test.controls.get(sheetApp)?.card?.last;
      check("0.31 card: the sheet's card draws the eye's height too (Sight as the wall)", Number.isFinite(cl0?.eyeY), cl0?.eyeY);
      ss.value = "image"; ss.dispatchEvent(new Event("change", { bubbles: true }));
      await new Promise(r => setTimeout(r, 120)); await frames(2); pv.stage.draw();
      const texts = [...(winEl.querySelector(".pwm-pv-dims")?.querySelectorAll("text") ?? [])].map(t => t.textContent);
      check("0.25 window: Sight from the image, the eye line drawn and labelled", Number.isFinite(pv.stage.last?.eyeY) && texts.some(t => t.includes("EyeLine")), JSON.stringify([pv.stage.last?.eyeY, texts, pv.view?.eye ?? null]));
      ss.value = was; ss.dispatchEvent(new Event("change", { bubbles: true }));
      await new Promise(r => setTimeout(r, 120)); await frames(2);
    }
    wcv.dispatchEvent(new PointerEvent("pointermove", { ...down, clientX: down.clientX + 3, altKey: true }));
    check("snap: Alt drags freely", Math.abs(Number(sOx.value) - round3(3 * k / w)) < 1e-3 && !pv.stage.guides, `${sOx.value} want ${round3(3 * k / w)} k ${k} w ${w}`);
    await frames(2);
    check("snap: dragging draws drafts", pv.stage.draws.draft > drafts && wcv.width <= PW.DRAFT_MAX + 1, `${pv.stage.draws.draft} ${wcv.width}`);
    wcv.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, pointerId: 1 }));
    await new Promise(r => setTimeout(r, 220)); await frames(2);
    check("snap: the full card once the drag ends", !pv.stage.dragging && wcv.width > PW.DRAFT_MAX && !pv.stage.guides, wcv.width);
    // 0.21.0: a picture of the window's card with its marks (test/out/preview-marks.png), to look at.
    {
      const svg = winEl.querySelector(".pwm-pv-dims"), W = Math.round(wcv.clientWidth), H = Math.round(wcv.clientHeight);
      const comp = document.createElement("canvas"); comp.width = W; comp.height = H;
      const g2 = comp.getContext("2d"); g2.drawImage(wcv, 0, 0, W, H);
      const xml = new XMLSerializer().serializeToString(svg).replace("<svg", '<svg xmlns="http://www.w3.org/2000/svg" style="font-family:sans-serif"');
      const im = new Image(); im.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(xml);
      try { await im.decode(); g2.drawImage(im, 0, 0); } catch { /* the card alone */ }
      out.shots["preview-marks"] = comp.toDataURL();
    }
    // Keys: Right nudges 0.5 ft along the 20 ft wall; Shift a square (5 ft); ] turns 1°, Shift 15°.
    sOx.value = ""; sOx.dispatchEvent(new Event("input", { bubbles: true }));
    wcv.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true }));
    check("keys: Right nudges Offset 0.5 ft", Number(sOx.value) === 0.025, sOx.value);
    wcv.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", shiftKey: true, bubbles: true, cancelable: true }));
    check("keys: Shift + Right a grid square", Number(sOx.value) === 0.275, sOx.value);
    const rot = form.querySelector('[name="flags.penumbra-wall-murals.mural.rotation"]');
    wcv.dispatchEvent(new KeyboardEvent("keydown", { key: "]", bubbles: true, cancelable: true }));
    wcv.dispatchEvent(new KeyboardEvent("keydown", { key: "}", shiftKey: true, bubbles: true, cancelable: true }));
    check("keys: ] turns 1°, Shift 15° (onto the next 15)", Number(rot.value) === 15, rot.value);
    // Scroll with Snap lands on 1 as Scale passes it.
    const sy = form.querySelector('[name="flags.penumbra-wall-murals.mural.scaleY"]');
    sx.value = "0.97"; sy.value = "0.97"; sx.dispatchEvent(new Event("input", { bubbles: true }));
    wcv.dispatchEvent(new WheelEvent("wheel", { bubbles: true, cancelable: true, deltaY: -100 }));
    check("snap: scrolling past Scale 1 lands on it", sx.value === "1" && sy.value === "1", `${sx.value} ${sy.value}`);
    wcv.dispatchEvent(new WheelEvent("wheel", { bubbles: true, cancelable: true, deltaY: -100, shiftKey: true }));
    check("snap: Shift + scroll turns onto the next 15°", Number(rot.value) === 30, rot.value);
    check("snap: the pure helpers", PW._test.snapAxis(0.31, 0.2, false, 0.02, ["m", "s", "e"])?.label === "e" && PW._test.snapAxis(0.1, 0.2, false, 0.02, ["m", "s", "e"]) === null && PW._test.snapAxis(-0.29, 0.2, true, 0.02, ["m", "s", "e"]) === null && PW._test.turn(178, 5, false) === -177);
    for (const k of ["offsetX", "rotation", "scaleX", "scaleY"]) { const e = form.querySelector(`[name="flags.penumbra-wall-murals.mural.${k}"]`); e.value = ""; e.dispatchEvent(new Event("input", { bubbles: true })); }
    await frames(2);
  }
  // Following: another wall's sheet takes the window; pinned, it stays; the pinned sheet closing moves it on.
  {
    const other = { id: "w9", c: [0, 0, 200, 0], light: 0, flags: { "penumbra-wall-murals": { mural: { image, enabled: true } } } };
    const f9 = document.createElement("form"); f9.innerHTML = `<footer class="form-footer"></footer>`; document.body.append(f9);
    const app9 = { document: other, setPosition() {} };
    Hooks.callAll("renderWallConfig", app9, f9);
    await frames(2);
    check("follow: another wall's sheet opened, the window shows it", pv.ctl === CC._test.controls.get(app9) && winEl.querySelector(".pwm-pv-follow").textContent.includes("PreviewFollowing"));
    form.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
    await frames(1);
    check("follow: clicking into the first sheet takes it back", pv.ctl === CC._test.controls.get(sheetApp));
    winEl.querySelector('[data-pwm-pv="pin"]').click();
    await frames(1);
    f9.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
    await frames(1);
    check("follow: pinned, it stays on its wall", pv.pinned && pv.ctl === CC._test.controls.get(sheetApp) && winEl.querySelector(".pwm-pv-follow").textContent.includes("PreviewPinned"));
    check("follow: the sheet's card doesn't play while the window shows its wall", PW.previewTarget() === CC._test.controls.get(sheetApp));
    // A re-render (v14 replaces the form's content; the form stays): the same controller, each edit handled once.
    const ctl1 = CC._test.controls.get(sheetApp);
    form.querySelector("fieldset.pwm-mural").remove();
    Hooks.callAll("renderWallConfig", sheetApp, form);
    await frames(2);
    const e0 = ctl1.edits;
    const op1 = form.querySelector('[name="flags.penumbra-wall-murals.mural.alphaGain"]');
    op1.value = "0.8"; op1.dispatchEvent(new Event("input", { bubbles: true }));
    check("re-render: the same controller, the window still on it, an edit handled once", CC._test.controls.get(sheetApp) === ctl1 && pv.ctl === ctl1 && ctl1.edits === e0 + 1, `${ctl1.edits - e0}`);
    await frames(2);
    check("re-render: the window's fields bound to the new section", winEl.querySelector('.pwm-pv-panel [name="flags.penumbra-wall-murals.mural.alphaGain"]').value === "0.8");
    op1.value = ""; op1.dispatchEvent(new Event("input", { bubbles: true }));
    await frames(2);
    Hooks.callAll("closeWallConfig", app9); f9.remove();
    await frames(1);
    check("follow: another sheet closing leaves the pinned window be", pv.pinned && pv.ctl === ctl1);
  }

  // Live preview: a change shows on the canvas before saving; closing puts the wall's own values back.
  const frame = () => new Promise(r => requestAnimationFrame(() => r()));
  const before = M._test.stats.draws;
  const op = form.querySelector('[name="flags.penumbra-wall-murals.mural.alphaGain"]');
  op.value = "0.5"; op.dispatchEvent(new Event("input", { bubbles: true }));
  const sc = form.querySelector('[name="flags.penumbra-wall-murals.mural.scaleX"]');
  sc.value = "-0.5"; sc.dispatchEvent(new Event("input", { bubbles: true }));
  // (0.6.0: Scale is about the middle; this Offset puts the tiles where they were before.)
  const ox = form.querySelector('[name="flags.penumbra-wall-murals.mural.offsetX"]');
  ox.value = "-0.25"; ox.dispatchEvent(new Event("input", { bubbles: true }));
  form.querySelector('[name="flags.penumbra-wall-murals.mural.tile"]').value = "repeat";
  form.querySelector('[name="flags.penumbra-wall-murals.mural.tile"]').dispatchEvent(new Event("change", { bubbles: true }));
  await frame(); await frame();
  M.flush();
  const live = M._test.currentMurals().find(e => e.id === "w1")?.mural.look;
  check("live: the sheet's values used", live?.alphaGain === 0.5 && live?.scaleX === -0.5 && live?.tile === "repeat", JSON.stringify(live));
  check("live: masks redrawn", M._test.stats.draws > before);
  check("live: Gain 0.5 lets half through", Math.abs(at(lamp, 560, 540)[0] - 128) <= 6, at(lamp, 560, 540));
  check("live: nothing saved", mural.flags["penumbra-wall-murals"].mural.alphaGain === undefined);
  Hooks.callAll("closeWallConfig", sheetApp);
  M.flush();
  await new Promise(r => requestAnimationFrame(r));
  // 0.75.0 (the user: a wait the first time a wall becomes a mural): a sheet opened on a wall with no mural gets the
  // default image ready at both sizes, in idle time; diagnose reports the first draw and each image's times.
  {
    const plainDoc = { id: "plain75", c: [0, 0, 100, 0], flags: {} }, f75 = document.createElement("form");
    const ids = () => [...M._test.images.keys()].filter(k => k.startsWith("modules/penumbra-wall-murals/assets/stained-glass.webp|"));
    const had = ids().length;
    Hooks.callAll("renderWallConfig", { document: plainDoc, setPosition: () => {} }, f75);
    for (let i = 0; i < 40 && ids().length < 2; i++) await new Promise(r => setTimeout(r, 50));
    check("0.75 sheet on a plain wall: the default image readied at both sizes", ids().length >= Math.min(2, had + 2) && ids().some(k => k.endsWith("|1024")), JSON.stringify(ids()));
    Hooks.callAll("closeWallConfig", { document: plainDoc }); f75.remove();
    const dg = game.modules.get("penumbra-wall-murals").api.diagnose();
    check("0.75 diagnose: first draw and image times", dg.firstDraw && "warm" in dg.firstDraw && "firstPaintMs" in dg.firstDraw && dg.images.every(i => "loadMs" in i && "prepMs" in i), JSON.stringify(dg.firstDraw));
  }
  check("closed: the window stays, with no wall (and unpinned)", PW.previewWindow()?.rendered && !PW.previewWindow().ctl && !PW.previewWindow().pinned && !!document.querySelector(".pwm-preview-app .pwm-pv-empty"));
  await PW.previewWindow().close();
  check("closed: the window's place and size remembered", !!localStorage.getItem("penumbra-wall-murals.preview.position") && !PW.previewWindow());
  check("closed: the wall's own values again", M._test.currentMurals().find(e => e.id === "w1")?.mural.look.alphaGain === 1 && at(lamp, 560, 540)[0] < 10);
  return out;
}
