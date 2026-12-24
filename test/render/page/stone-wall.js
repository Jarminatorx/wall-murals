export default async function ([steps, thicken]) {
  const G = await import("/test/support/core.js");
  const { mural } = await import("/test/support/shapes.js");
  const R = await import("/scripts/murals/painter/index.js");
  const img = new Image(); img.src = "http://t/assets/broken-stone-wall.webp"; await img.decode();
  // As the module does: a copy at Quality 3's size (512 px), no mipmaps.
  const c = document.createElement("canvas"); c.width = 512; c.height = 64;
  const g = c.getContext("2d", { willReadFrequently: true }); g.drawImage(img, 0, 0, 512, 64);
  // As murals.js: the image and its thickened copies, stacked (unless THICKEN=0, to compare).
  const levels = thicken ? G.dilate(g.getImageData(0, 0, 512, 64).data, 512, 64) : [{ data: g.getImageData(0, 0, 512, 64).data }];
  const atlas = document.createElement("canvas"); atlas.width = 512; atlas.height = 64 * levels.length;
  levels.forEach((l, k) => atlas.getContext("2d").putImageData(new ImageData(new Uint8ClampedArray(l.data), 512, 64), 0, k * 64));
  const tex = PIXI.Texture.from(atlas, { scaleMode: PIXI.SCALE_MODES.LINEAR, mipmap: PIXI.MIPMAP_MODES.OFF });
  tex.penumbraLevels = levels.length;
  const renderer = new PIXI.Renderer({ width: 8, height: 8 }), painter = new R.MuralPainter(renderer);
  const ft = 20, W = 1600, H = 760, S = 2, PW = W / S, PH = H / S;
  const wall = { ax: 160, ay: 330, bx: 160 + 64 * ft, by: 330, bottom: 0, top: 8 * ft, thickness: 2 * ft };
  const cases = [
    { title: "Low directional light, 25° from the north-west", dir: { toLight: 235, altitude: 25 } },
    { title: "Lamp 12 ft up, 10 ft in front, by the deep breach", lamp: { x: 160 + 25 * ft, y: 330 - 10 * ft, z: 12 * ft, r: 70 * ft } },
    { title: "Torch at the floor (5 ft), 6 ft in front of the middle", lamp: { x: 160 + 34 * ft, y: 330 - 6 * ft, z: 5 * ft, r: 45 * ft } }
  ];
  const sheet = document.createElement("canvas");
  sheet.width = PW; sheet.height = cases.length * (PH + 26);
  const sg = sheet.getContext("2d");
  sg.fillStyle = "#1b1b1b"; sg.fillRect(0, 0, sheet.width, sheet.height);
  for (const [k, cs] of cases.entries()) {
    const m = mural(wall);   // stone: solid (alpha 1), so it casts a plain shadow
    const rig = cs.lamp ? G.pointRig({ x: cs.lamp.x, y: cs.lamp.y, z: cs.lamp.z, floor: 0, radius: cs.lamp.r }) : G.directionalRig({ ...cs.dir, floor: 0 });
    const rt = PIXI.RenderTexture.create({ width: PW, height: PH });
    painter.paint(rt, { layout: { rect: [0, 0, W, H], tw: PW, th: PH, texel: S }, rig, items: [{ mural: m, texture: tex, footprint: G.footprint(m, rig) }], maxSteps: steps });
    const T = renderer.extract.pixels(rt);
    rt.destroy(true);
    const id = sg.createImageData(PW, PH);
    for (let j = 0; j < PH; j++) for (let i = 0; i < PW; i++) {
      const x = (i + 0.5) * S, y = (j + 0.5) * S, o = (j * PW + i) * 4;
      const grid = (x % 100 < 2 || y % 100 < 2) ? 0.82 : 1, n = 0.92 + 0.08 * Math.sin(x * 0.05) * Math.cos(y * 0.07);
      let k0 = 1;
      if (cs.lamp) { const d = Math.hypot(x - cs.lamp.x, y - cs.lamp.y) / cs.lamp.r; k0 = d >= 1 ? 0 : d < 0.35 ? 1 : 1 - (d - 0.35) / 0.65; }
      const fl = [0.62 * grid * n, 0.6 * grid * n, 0.52 * grid * n];
      for (let ch = 0; ch < 3; ch++) id.data[o + ch] = 255 * Math.min(1, fl[ch] * (0.14 + 1.0 * k0 * T[o + ch] / 255));
      id.data[o + 3] = 255;
    }
    const py = k * (PH + 26) + 26;
    sg.putImageData(id, 0, py);
    // The wall's footprint (its thickness) and the image along it, as seen from above; the light.
    sg.save(); sg.translate(0, py); sg.scale(1 / S, 1 / S);
    sg.strokeStyle = "rgba(255,255,255,0.85)"; sg.lineWidth = 3;
    sg.strokeRect(wall.ax, wall.ay - wall.thickness / 2, wall.bx - wall.ax, wall.thickness);
    if (cs.lamp) { sg.fillStyle = "#ffd84a"; sg.beginPath(); sg.arc(cs.lamp.x, cs.lamp.y, 12, 0, 6.3); sg.fill(); }
    else {
      const t = cs.dir.toLight * Math.PI / 180, cx = 1450, cy = 110, L = 70;
      sg.strokeStyle = "#ffd84a"; sg.lineWidth = 8; sg.beginPath(); sg.moveTo(cx + Math.cos(t) * L, cy + Math.sin(t) * L); sg.lineTo(cx - Math.cos(t) * L, cy - Math.sin(t) * L); sg.stroke();
      sg.fillStyle = "#ffd84a"; sg.beginPath(); sg.arc(cx + Math.cos(t) * L, cy + Math.sin(t) * L, 12, 0, 6.3); sg.fill();
    }
    sg.restore();
    sg.drawImage(img, 8, py + PH - 40, 256, 32);
    sg.fillStyle = "#eee"; sg.font = "14px sans-serif"; sg.fillText(cs.title, 8, py - 8);
  }
  return sheet.toDataURL("image/png");
}
