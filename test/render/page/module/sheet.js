import { start } from "./start.js";

const FLAG = "flags.penumbra-wall-murals.mural.";

// What the wall window's card and the preview window draw. test/e2e/sheet.spec.js covers what the fields do.
export default async function () {
  const { M, out, check, mural } = await start();
  const { kit } = await import("/scripts/ui/panel.js"), { preview } = await import("/scripts/ui/preview-window/index.js");
  const frames = async (n = 3) => { for (let i = 0; i < n; i++) await new Promise(r => requestAnimationFrame(r)); };
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const form = document.createElement("form");
  form.innerHTML = `<div class="form-group"><select name="light"><option value="0">None</option><option value="20" selected>Normal</option></select></div><footer class="form-footer"><button type="submit">Save</button></footer>`;
  document.body.append(form);
  mural.flags["penumbra-wall-murals"].mural.sight = "image";
  const app = { document: mural, setPosition() {} };
  Hooks.callAll("renderWallConfig", app, form);
  const field = key => form.querySelector(`[name="${FLAG}${key}"]`);
  const set = async values => {
    for (const [key, value] of Object.entries(values)) {
      field(key).value = value;
      field(key).dispatchEvent(new Event("input", { bubbles: true }));
    }
    await frames();
  };
  kit.setFieldValue(form.querySelector('[name="light"]'), "0");
  await wait(400);

  const pixel = (canvas, x, y) => [...canvas.getContext("2d").getImageData(x, y, 1, 1).data.slice(0, 3)];
  const isChecker = ([r, g, b]) => r === g && g === b && [229, 230, 183, 184].includes(r);
  const isBlack = rgb => rgb.every(v => v < 4);

  // The image's left quarter is clear and the rest solid. The wall is 20 × 10 ft, in a box 20 ft high.
  const card = form.querySelector(".pwm-pv-card-canvas");
  check("card: a fixed box, a 20 ft wall's size", card.width === 260 && card.height === 260, `${card.width}x${card.height}`);
  check("card: its size", form.querySelector(".pwm-pv-card-size").textContent === "20 × 10 ft", form.querySelector(".pwm-pv-card-size").textContent);
  check("card: the clear quarter shows the checkerboard", isChecker(pixel(card, 20, 190)), pixel(card, 20, 190));
  check("card: the solid part stops the light, and nothing stands above the wall", isBlack(pixel(card, 150, 190)) && isBlack(pixel(card, 150, 60)), pixel(card, 150, 190));

  form.querySelector('[data-pwm-pv="popout"]').click();
  await wait(30);
  await frames();
  const shown = preview.window(), win = document.querySelector(".pwm-preview-app"), canvas = win.querySelector(".pwm-pv-canvas");
  const { stage } = shown;
  const redraw = async () => { await frames(); stage.draw(); };
  await redraw();
  const { axis, inner } = preview.control(app).card.last;
  check("card: the turning point is the image's middle", Math.abs(axis.x - (inner.x + inner.w / 2)) < 1 && Math.abs(axis.y - (inner.y + inner.h / 2)) < 1, JSON.stringify(axis));
  check("window: Colour starts folded", win.querySelector('[data-pwm-key="pwm:pv:colour"]').classList.contains("pwm-collapsed"));

  // Without Foundry's theme and language file, labels show as their keys.
  win.style.visibility = "hidden";
  form.querySelector('[data-pwm-key="pwm:placement"]').scrollIntoView();
  await window.shootElement('[data-pwm-key="pwm:placement"]', "sheet-placement");
  win.style.visibility = "";
  form.style.visibility = "hidden";
  await frames();
  await window.shootElement(".pwm-preview-app", "preview-window");
  form.style.visibility = "";

  const onWall = (u, v) => { const { x, y, w, h } = stage.last.inner; return pixel(canvas, Math.floor(x + u * w), Math.floor(y + v * h)); };
  check("window: a bigger card, with room round the wall for its marks", stage.last.inner.w > 200 && stage.last.inner.x * canvas.clientWidth / canvas.width >= 39, JSON.stringify(stage.last.inner));
  check("window: the clear quarter shows the checkerboard, the rest stops the light", isChecker(onWall(0.1, 0.5)) && isBlack(onWall(0.6, 0.5)));
  await set({ scaleX: "-1" });
  check("card and window: mirrored, the clear quarter moves right", isChecker(pixel(card, 230, 190)) && !isChecker(pixel(card, 20, 190)) && isChecker(onWall(0.9, 0.5)) && !isChecker(onWall(0.1, 0.5)));
  await set({ scaleX: "" });

  const press = id => win.querySelector(`[data-pwm-pv="${id}"]`).click();
  press("view:mode:image");
  await redraw();
  check("window: Image colours shows the picture's own colour", onWall(0.6, 0.5).every((v, i) => Math.abs(v - [64, 32, 16][i]) <= 3), onWall(0.6, 0.5));
  await set({ scaleX: "2", scaleY: "2" });
  await redraw();
  const pastTop = () => pixel(canvas, Math.floor(stage.last.inner.x + 0.6 * stage.last.inner.w), stage.last.inner.y - 4);
  check("window: Outside shows the image faintly past the wall", pastTop()[0] > 14 && pastTop()[0] < 30, pastTop());
  out.shots["preview-outside"] = canvas.toDataURL();
  press("view:outside");
  await redraw();
  check("window: with Outside off, the frame is black", pastTop().every(v => v === 0), pastTop());
  press("view:outside");
  press("view:mode:lit");
  await set({ scaleX: "", scaleY: "" });
  await redraw();

  const box = canvas.getBoundingClientRect(), drafts = stage.draws.draft;
  const pointer = (type, more = {}) => canvas.dispatchEvent(new PointerEvent(type, { bubbles: true, button: 0, pointerId: 1, clientX: box.left + box.width / 2, clientY: box.top + box.height / 2, ...more }));
  const moved = 3, share = moved * canvas.width / box.width / stage.last.inner.w;
  pointer("pointerdown");
  pointer("pointermove", { clientX: box.left + box.width / 2 + moved });
  check("snap: a small drag lands Offset on the middle, and says so", Number(field("offsetX").value) === 0 && stage.guides[0].axis === "x" && stage.snapText.includes("SnapMiddle"), `${field("offsetX").value} ${stage.snapText}`);
  stage.draw(null, true);
  out.shots["preview-snap"] = canvas.toDataURL();
  pointer("pointermove", { clientX: box.left + box.width / 2 + moved, altKey: true });
  check("snap: Alt drags freely", Math.abs(Number(field("offsetX").value) - share) < 1e-3 && !stage.guides, `${field("offsetX").value} want ${share}`);
  await frames();
  check("drag: draws at a low resolution", stage.draws.draft > drafts && canvas.width <= kit.preview.DRAFT_MAX + 1, canvas.width);
  pointer("pointerup");
  await wait(220);
  await frames();
  check("drag: the full card once it ends", !stage.dragging && canvas.width > kit.preview.DRAFT_MAX && !stage.guides, canvas.width);

  const svg = win.querySelector(".pwm-pv-dims"), words = [...svg.querySelectorAll("text")].map(el => el.textContent);
  check("marks: the length, the height and the eye line, each labelled", words.length === 3 && words[0] === "20 ft" && words[1] === "10 ft" && words[2].startsWith("PENUMBRA_MURALS.Sheet.EyeLine"), words.join("|"));
  const marked = document.createElement("canvas");
  marked.width = Math.round(canvas.clientWidth);
  marked.height = Math.round(canvas.clientHeight);
  const g = marked.getContext("2d"), overlay = new Image();
  g.drawImage(canvas, 0, 0, marked.width, marked.height);
  const xml = new XMLSerializer().serializeToString(svg).replace("<svg", '<svg font-family="sans-serif" font-size="14" text-anchor="middle" dominant-baseline="central"');
  overlay.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(xml)}`;
  await overlay.decode();
  g.drawImage(overlay, 0, 0);
  out.shots["preview-marks"] = marked.toDataURL();

  // The wall is 20 ft long and a grid square is 5 ft.
  await set({ offsetX: "" });
  const key = (name, shiftKey = false) => canvas.dispatchEvent(new KeyboardEvent("keydown", { key: name, shiftKey, bubbles: true, cancelable: true }));
  key("ArrowRight");
  check("keys: Right moves the image half a unit", Number(field("offsetX").value) === 0.025, field("offsetX").value);
  key("ArrowRight", true);
  check("keys: Shift + Right moves it a grid square", Number(field("offsetX").value) === 0.275, field("offsetX").value);

  Hooks.callAll("closeWallConfig", app);
  await shown.close();
  form.remove();
  M.flush();
  return out;
}
