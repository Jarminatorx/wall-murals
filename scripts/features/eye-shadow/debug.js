import { zoom } from "../../host/canvas.js";
import { alive } from "../../host/gpu.js";
import { drawing, forgetDrawing } from "./drawing.js";
import { visionMask } from "./eyes.js";
import { stats, switches } from "./instruments.js";
import { outlineBlur } from "./paint.js";

const READERS = { outline: v => Math.max(0, Number(v) || 0), pink: v => v === true };
const isOn = v => v !== false;

export function eyeDebug(options = {}) {
  for (const key of Object.keys(switches)) if (key in options) switches[key] = (READERS[key] ?? isOn)(options[key]);
  forgetDrawing();
  canvas.perception.update({ refreshVision: true, initializeVision: true });
  const size = t => (t ? { w: t.width, h: t.height, res: t.resolution ?? t.baseTexture?.resolution } : null);
  const { layout, softDone } = drawing, mask = visionMask(), { enabled, strength, passes, kernels } = canvas.blur, { screen, resolution } = canvas.app.renderer;
  return {
    flags: { ...switches },
    blur: { enabled, strength, passes, kernels },
    visionMask: mask ? { rt: size(mask.renderTexture), resolution: mask.resolution, filters: (mask.filters ?? []).map(filter => filter?.constructor?.name) } : null,
    screen: { w: screen.width, h: screen.height, res: resolution },
    zoom: zoom(),
    ours: layout ? { rect: layout.rect.map(Math.round), tw: layout.tw, th: layout.th, texel: layout.texel, softDone, sigma: Math.round(outlineBlur(layout) * 100) / 100 } : null,
    fog: size(canvas.fog.sprite?.texture), stats: { ...stats }
  };
}

/** Downloads the mask, with the overlay under it, as eye-mask.png. */
export async function saveEyeMask() {
  if (!alive(drawing.rt)) return "No eye shadow drawn now (select a token that sees a mural).";
  const { extract } = canvas.app.renderer, mask = extract.canvas(drawing.rt), overlay = extract.canvas(drawing.ort);
  const both = document.createElement("canvas");
  both.width = mask.width;
  both.height = mask.height + overlay.height;
  const g = both.getContext("2d");
  g.fillStyle = "#f0f";
  g.fillRect(0, 0, both.width, both.height);
  g.drawImage(mask, 0, 0);
  g.drawImage(overlay, 0, mask.height);
  const blob = await new Promise(resolve => both.toBlob(resolve, "image/png"));
  const url = URL.createObjectURL(blob), link = document.createElement("a");
  link.href = url;
  link.download = "eye-mask.png";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  return `Saved eye-mask.png (${mask.width} x ${mask.height}).`;
}
