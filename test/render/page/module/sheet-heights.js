import { start } from "./start.js";

export default async function () {
  const { M, out, check, image, mural, at } = await start();
  // ---- 0.32.0 (the user: an open Ascend / Descend / Slide door said "No light casts it yet") ----
  {
    const was = mods["slow-doors"];
    const d = { id: "od1", door: 1, ds: 1, c: [0, 0, 200, 0], flags: {} };
    mods["slow-doors"] = { active: true, api: { doorPieces: () => ({ state: "open", open: true, pieces: [] }) } };
    check("0.32 status: an open door is 'open', not 'no light' (when nothing casts)", M._test.doorOpenClear(d) === true);
    delete mods["slow-doors"];
    check("0.33 status: a core open door (Ascend, Descend, Slide) too", M._test.doorOpenClear(d) === true);
    mods["slow-doors"] = { active: true, api: { doorPieces: () => ({ state: "moving", live: true, pieces: [] }) } };
    check("0.34 status: a moving door (Slow Doors says so) is between answers", M._test.doorMoving({ ...d, ds: 0 }) === true);
    delete mods["slow-doors"];
    check("0.34 status: a shut door that hasn't moved lately: not moving", M._test.doorMoving({ ...d, id: "od2", ds: 0 }) === false);
    Hooks.callAll("updateWall", { ...d, id: "od3", ds: 0 }, { ds: 0 });
    check("0.34 status: a core door just shut: moving for a moment", M._test.doorMoving({ ...d, id: "od3", ds: 0 }) === true);
    check("0.32 status: a shut door or a plain wall: as before", M._test.doorOpenClear({ ...d, ds: 0 }) === false && M._test.doorOpenClear({ ...d, door: 0 }) === false);
    if (was) mods["slow-doors"] = was; else delete mods["slow-doors"];
  }

  // ---- 0.26.0 (the user): Fit "Wall height from image" sets Wall Top (greyed, with a note), kept as the wall changes ----
  {
    const fh = document.createElement("form");
    fh.innerHTML = `<div class="form-group"><input type="number" name="flags.wall-height.top" value="5"></div><div class="form-group"><input type="number" name="flags.wall-height.bottom" value="2"></div><footer class="form-footer"></footer>`;
    document.body.append(fh);
    // A 400 px (20 ft) wall, the 64 × 32 image: 10 ft tall, so Wall Top 2 + 10.
    const hdoc = { id: "hfi", c: [0, 0, 400, 0], flags: { "penumbra-wall-murals": { mural: { image, blend: 3, fit: "height" } }, "wall-height": { bottom: 2, top: 5 } } };
    const happ = { document: hdoc };
    Hooks.callAll("renderWallConfig", happ, fh);
    await new Promise(r => setTimeout(r, 80)); await new Promise(r => requestAnimationFrame(r));
    const top = fh.querySelector('[name="flags.wall-height.top"]'), grp = top.closest(".form-group");
    // 0.30.0 (the user: writing Wall Top live made Wall Height's sliders chunky and stuck): the row disabled, its value left.
    check("0.30 sheet: Wall height from image leaves Wall Top's value alone", top.value === "5", top.value);
    check("0.30 sheet: Wall Top disabled and greyed, with a warning under it", top.disabled && grp.classList.contains("pwm-top-locked") && fh.querySelectorAll(".pwm-top-note").length === 1 && fh.querySelector(".pwm-top-note").textContent.includes("TopLocked"), grp.outerHTML.slice(0, 200));
    const bot = fh.querySelector('[name="flags.wall-height.bottom"]');
    bot.value = "-4"; bot.dispatchEvent(new Event("input", { bubbles: true }));
    check("0.30 sheet: Wall Bottom moves freely (below zero too), Wall Top untouched", top.value === "5" && !bot.disabled && bot.value === "-4", `${top.value} ${bot.value}`);
    const fitSel = fh.querySelector('[name="flags.penumbra-wall-murals.mural.fit"]');
    fitSel.value = "stretch"; fitSel.dispatchEvent(new Event("change", { bubbles: true }));
    check("0.30 sheet: another Fit, Wall Top the user's again", !top.disabled && !grp.classList.contains("pwm-top-locked") && !fh.querySelector(".pwm-top-note"));
    fitSel.value = "height"; fitSel.dispatchEvent(new Event("change", { bubbles: true }));
    top.disabled = false;   // a disabled field Wall Height had of its own stays so
    fitSel.value = "stretch"; fitSel.dispatchEvent(new Event("change", { bubbles: true }));
    check("0.30 sheet: on and off again, as it was", !top.disabled);
    Hooks.callAll("closeWallConfig", happ);
    fh.remove();
    // The canvas: the GM's client writes Wall Height's flag, and again when the wall is dragged longer.
    const ups = [];
    hdoc.update = u => { ups.push(u); hdoc.flags["wall-height"].top = u["flags.wall-height.top"]; return Promise.resolve(hdoc); };
    mods["wall-height"] = { active: true };
    M._test.syncImageTop(hdoc);
    check("0.26 canvas: Wall Top written from the image", ups.length === 1 && ups[0]["flags.wall-height.top"] === 12, JSON.stringify(ups));
    hdoc.c = [0, 0, 600, 0];
    Hooks.callAll("updateWall", hdoc, { c: hdoc.c });
    check("0.26 canvas: the wall made longer, Wall Top follows", ups.length === 2 && ups[1]["flags.wall-height.top"] === 17, JSON.stringify(ups));
    Hooks.callAll("updateWall", hdoc, { flags: { "wall-height": { top: 17 } } });
    check("0.26 canvas: its own write comes back as no change (no loop)", ups.length === 2, ups.length);
    game.user.isGM = false; hdoc.c = [0, 0, 800, 0]; Hooks.callAll("updateWall", hdoc, { c: hdoc.c });
    check("0.26 canvas: a player's client writes nothing", ups.length === 2, ups.length);
    game.user.isGM = true;
    hdoc.flags["penumbra-wall-murals"].mural.fit = "stretch"; M._test.syncImageTop(hdoc);
    check("0.26 canvas: another Fit leaves Wall Top alone", ups.length === 2, ups.length);
    delete mods["wall-height"];
  }

  // ---- 0.10.0: the card follows the wall's heights at once; a warning for a wall with no top; glassOf ----
  {
    const fw = document.createElement("form");
    fw.innerHTML = `<input type="number" name="flags.wall-height.top" value="10"><footer class="form-footer"></footer>`;
    document.body.append(fw);
    const wapp = { document: { id: "hw", c: [0, 0, 400, 0], flags: { "penumbra-wall-murals": { mural: { image, blend: 3 } }, "wall-height": { top: 10 } } } };
    Hooks.callAll("renderWallConfig", wapp, fw);
    await new Promise(r => setTimeout(r, 50)); await new Promise(r => requestAnimationFrame(r));
    const cv = fw.querySelector(".pwm-pv-card-canvas"), h10 = cv.height;
    check("card: a 10 ft wall leaves the box's top empty", [...cv.getContext("2d").getImageData(20, 60, 1, 1).data.slice(0, 3)].every(v => v < 5));
    const topField = fw.querySelector('[name="flags.wall-height.top"]');
    topField.value = "20"; topField.dispatchEvent(new Event("input", { bubbles: true }));
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    // 0.10.2: the box stays put; the wall in it grows (a point above the 10 ft top is now on the wall).
    const px2 = (x, y) => [...cv.getContext("2d").getImageData(x, y, 1, 1).data.slice(0, 3)];
    check("card: a Wall Height change shows at once (the box fixed, the wall taller in it)", cv.height === h10 && px2(20, 60).some(v => v > 30) && fw.querySelector(".pwm-pv-card-size").textContent.startsWith("20 × 20"), `${h10} → ${cv.height} ${px2(20, 60)} ${fw.querySelector(".pwm-pv-card-size").textContent}`);
    check("card: no warning while the wall has a top", fw.querySelector(".pwm-pv-card-note").hidden === true);
    topField.value = ""; topField.dispatchEvent(new Event("input", { bubbles: true }));
    wapp.document.flags["wall-height"] = {};
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    check("card: a wall with no top is warned about", fw.querySelector(".pwm-pv-card-note").hidden === false && /no top|WallEndless/.test(fw.querySelector(".pwm-pv-card-note").textContent), fw.querySelector(".pwm-pv-card-note").textContent);
    Hooks.callAll("closeWallConfig", wapp);
    // 0.10.1: a field that hasn't changed since the sheet opened is a stand-in; the saved heights win (the user saw
    // the card stay at 9 ft with the wall saved at 30 ft). A save shows at once (updateWall).
    {
      const fs = document.createElement("form");
      fs.innerHTML = `<input type="hidden" name="flags.wall-height.top" value="9"><footer class="form-footer"></footer>`;
      document.body.append(fs);
      const sdoc = { id: "st", c: [0, 0, 200, 0], flags: { "penumbra-wall-murals": { mural: { image, blend: 3 } }, "wall-height": { top: 9 } } };
      Hooks.callAll("renderWallConfig", { document: sdoc }, fs);
      await new Promise(r => setTimeout(r, 30));
      sdoc.flags["wall-height"].top = 30;
      Hooks.callAll("updateWall", sdoc, { flags: sdoc.flags });
      await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
      check("card: the saved height wins over an unchanged field (10 × 30 ft)", fs.querySelector(".pwm-pv-card-size").textContent.startsWith("10 × 30"), fs.querySelector(".pwm-pv-card-size").textContent);
      // The card as a handle: drag moves Offset, scroll scales both, Shift + scroll turns; Reset puts them back.
      const cv = fs.querySelector(".pwm-pv-card-canvas"), r = cv.getBoundingClientRect();
      const fv = k => fs.querySelector(`[name="flags.penumbra-wall-murals.mural.${k}"]`).value;
      cv.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0, clientX: r.left + 50, clientY: r.top + 50, pointerId: 1 }));
      cv.dispatchEvent(new PointerEvent("pointermove", { bubbles: true, clientX: r.left + 80, clientY: r.top + 50, pointerId: 1 }));
      cv.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, pointerId: 1 }));
      check("card: dragging moves the image (Offset X)", Number(fv("offsetX")) > 0.05 && Math.abs(Number(fv("offsetY"))) < 1e-9, `${fv("offsetX")} ${fv("offsetY")}`);
      cv.dispatchEvent(new WheelEvent("wheel", { bubbles: true, cancelable: true, deltaY: -100 }));
      check("card: scrolling scales both ways", Math.abs(Number(fv("scaleX")) - 1.05) < 1e-6 && Math.abs(Number(fv("scaleY")) - 1.05) < 1e-6, `${fv("scaleX")} ${fv("scaleY")}`);
      cv.dispatchEvent(new WheelEvent("wheel", { bubbles: true, cancelable: true, deltaY: -100, shiftKey: true }));
      check("card: Shift + scroll turns it 5°", Number(fv("rotation")) === 5, fv("rotation"));
      window.confirm = () => true;   // Reset asks first (0.10.2)
      fs.querySelector('[data-pwm-pv="reset"]').click();
      await new Promise(r => setTimeout(r, 20));
      check("Reset: Offset, Scale and Rotation back", fv("offsetX") === "" && fv("scaleX") === "" && Number(fv("rotation")) === 0);
      Hooks.callAll("closeWallConfig", { document: sdoc });
    }
    const near = (a, b, t = 1e-3) => Math.abs(a - b) <= t;
    // glassOf: the light through the mural as one glass. The mock image: its left quarter clear, the rest #402010.
    const gdoc = (c, img = image) => ({ id: "g", flags: { "penumbra-wall-murals": { mural: { image: img, ...c } } } });
    const shade = M.glassOf(gdoc({}));
    check("glassOf: a solid picture with a clear quarter: grey, a quarter through", shade && near(shade.transmission, 0.25, 0.03) && shade.strength < 0.02 && shade.color === "#ffffff" && shade.glass === true, JSON.stringify(shade));
    // 0.19.0: stained glass is a part-alpha picture: an amber pane at alpha 0.5.
    const pc = document.createElement("canvas"); pc.width = 8; pc.height = 8;
    { const g = pc.getContext("2d"); g.fillStyle = "rgba(255,128,32,0.5)"; g.fillRect(0, 0, 8, 8); }
    const paneImg = pc.toDataURL("image/png");
    M.glassOf(gdoc({}, paneImg));
    await new Promise(r => setTimeout(r, 300));
    const amber = M.glassOf(gdoc({}, paneImg));
    check("glassOf 0.76: stained glass: its colour, warm, half through", amber && amber.mean[0] > amber.mean[2] && amber.strength > 0.3 && amber.color.startsWith("#ff") && near(amber.transmission, 0.5, 0.03), JSON.stringify(amber));
    check("glassOf: Gain 0: clear, uncoloured where solid", (g => g && g.strength < 1e-6 && near(g.transmission, 1))(M.glassOf(gdoc({ alphaGain: 0 }))));
    check("glassOf: Tint: tintStrength 1, the colour given", (g => g && g.tint === "#80c0ff" && g.tintStrength === 1)(M.glassOf(gdoc({ tint: "#80c0ff" }, paneImg))) && M.glassOf(gdoc({}, paneImg)).tintStrength === 0);
    check("glassOf: no mural, null", M.glassOf({ id: "n", flags: {} }) === null);
  }
  return out;
}
