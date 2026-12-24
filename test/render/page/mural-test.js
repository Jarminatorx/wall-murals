export default async function (L) {
  const G = await import("/test/support/core.js");
  const { mural } = await import("/test/support/shapes.js");
  const R = await import("/scripts/murals/painter/index.js");
  const renderer = new PIXI.Renderer({ width: 64, height: 64 });
  const painter = new R.MuralPainter(renderer);
  const g = L.grid.size, pxPerFt = g / L.grid.distance;
  // Images as murals.js loads them: the stacked thickened copies and the blurred copies.
  const load = src => new Promise((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => bad(src); i.src = "http://t/" + src; });
  const textures = new Map();
  const textureOf = async src => {
    if (textures.has(src)) return textures.get(src);
    const im = await load(src), w = im.width, h = im.height;
    const c = document.createElement("canvas"); c.width = w; c.height = h; const cg = c.getContext("2d"); cg.drawImage(im, 0, 0);
    const data = cg.getImageData(0, 0, w, h).data;
    const lv = G.dilate(data, w, h), atlas = document.createElement("canvas"); atlas.width = w; atlas.height = h * lv.length;
    lv.forEach((l, k) => atlas.getContext("2d").putImageData(new ImageData(new Uint8ClampedArray(l.data), w, h), 0, k * h));
    const t = PIXI.Texture.from(atlas, { scaleMode: PIXI.SCALE_MODES.LINEAR, mipmap: PIXI.MIPMAP_MODES.OFF });
    t.penumbraLevels = lv.length;
    const pyr = G.blurPyramid(data, w, h), lay = G.pyramidLayout(pyr), bc = document.createElement("canvas"); bc.width = lay.W; bc.height = lay.H;
    pyr.forEach((l, k) => bc.getContext("2d").putImageData(new ImageData(new Uint8ClampedArray(l.data), l.w, l.h), lay.rects[k][0], lay.rects[k][1]));
    t.penumbraBlur = { texture: PIXI.Texture.from(bc, { scaleMode: PIXI.SCALE_MODES.LINEAR, mipmap: PIXI.MIPMAP_MODES.OFF }), ...lay };
    textures.set(src, { t, aspect: w / h });
    return textures.get(src);
  };
  // The murals, as murals.js makes them from these flags (closed doors: core's leaves at rest).
  const murals = [];
  for (const w of [...L.stations.map(s => s.wall), L.stone.wall]) {
    const src = w.mural.image === "@door" ? w.door.texture : w.mural.image;
    const { t, aspect } = await textureOf(src);
    const [ax, ay, bx, by] = w.c.map(v => v * g), len = Math.hypot(bx - ax, by - ay);
    // Height from the image (0.8.0), as murals.js: as tall as the image is for the wall's length.
    const top = w.mural.fit === "height" && !w.door ? w.bottom + len / pxPerFt / aspect : w.top;
    const look = G.placeLook(G.lookFrom(w.mural), len / ((top - w.bottom) * pxPerFt), aspect);
    const pieces = w.door ? G.coreDoorLeaves({ c: [ax, ay, bx, by], ds: 0, animation: w.door }, 1) : [{ segment: [ax, ay, bx, by], u: [0, 1] }];
    for (const p of pieces) {
      const m = mural({ ...look, ax: p.segment[0], ay: p.segment[1], bx: p.segment[2], by: p.segment[3], bottom: w.bottom * pxPerFt, top: top * pxPerFt, thickness: (w.mural.thickness ?? 0) * pxPerFt, u0: p.u[0], u1: p.u[1] });
      if (m) murals.push({ m, t, face: !!w.mural.face && !w.door });
    }
  }
  // The floor, lit by every lamp through its murals (a quarter scale).
  const Q = 4, W = L.squares[0] * g / Q, H = L.squares[1] * g / Q;
  const light = new Float32Array(W * H * 3);
  const lamps = [...L.stations.map(s => s.lamp), ...L.stone.lamps];
  const report = [];
  for (const l of lamps) {
    const r = l.dim * pxPerFt;
    let rig = G.pointRig({ x: l.x * g, y: l.y * g, z: l.elevation * pxPerFt, floor: 0, radius: r });
    if (l.bulb) rig = { ...rig, bulb: Math.min(l.bulb / 2 * g, 0.95 * r) };   // as murals.js reads Penumbra's Bulb size
    // Turned to face this lamp (0.8.0), as murals.js does per light.
    const items = murals.map(x => ({ m: x.face ? G.faceLight(x.m, rig) : x.m, t: x.t })).filter(x => G.relevant(x.m, rig)).map(x => ({ mural: x.m, texture: x.t, footprint: G.footprint(x.m, rig) }));
    const rect = [rig.x - r, rig.y - r, 2 * r, 2 * r], tw = Math.ceil(2 * r / Q), th = tw;
    const rt = PIXI.RenderTexture.create({ width: tw, height: th });
    painter.paint(rt, { layout: { rect, tw, th, texel: 2 * r / tw }, rig, items, lightSamples: 12, maxSteps: 16 });
    const px = renderer.extract.pixels(rt); rt.destroy(true);
    let shaded = 0;
    for (let j = 0; j < th; j++) for (let i = 0; i < tw; i++) {
      const x = rect[0] + (i + 0.5) * Q, y = rect[1] + (j + 0.5) * Q, d = Math.hypot(x - rig.x, y - rig.y) / r;
      if (d >= 1) continue;
      const X = Math.floor(x / Q), Y = Math.floor(y / Q);
      if (X < 0 || Y < 0 || X >= W || Y >= H) continue;
      const k = d < l.bright / l.dim ? 1 : 1 - (d - l.bright / l.dim) / (1 - l.bright / l.dim), o = (j * tw + i) * 4;
      // 0.18.0: any channel changed (Vivid glass passes bright colour, not a dark shadow).
      if (Math.min(px[o], px[o + 1], px[o + 2]) < 128) shaded++;
      for (let c = 0; c < 3; c++) light[(Y * W + X) * 3 + c] += k * px[o + c] / 255;
    }
    report.push({ lamp: [l.x, l.y], murals: items.length, shaded });
  }
  const cv = document.createElement("canvas"); cv.width = W; cv.height = H;
  const cg = cv.getContext("2d"), img = cg.createImageData(W, H);
  const bg = [0x7a, 0x72, 0x68].map(v => v / 255);
  for (let Y = 0; Y < H; Y++) for (let X = 0; X < W; X++) {
    const grid = ((X * Q) % g < 3 || (Y * Q) % g < 3) ? 0.85 : 1, o = (Y * W + X) * 4;
    for (let c = 0; c < 3; c++) img.data[o + c] = Math.round(255 * Math.min(1, bg[c] * grid * (1 - L.darkness + 1.1 * light[(Y * W + X) * 3 + c])));
    img.data[o + 3] = 255;
  }
  cg.putImageData(img, 0, 0);
  // Walls, lamps (bulbs dotted), labels.
  cg.lineWidth = 3; cg.strokeStyle = "#fff";
  for (const w of [...L.stations.map(s => s.wall), L.stone.wall]) { cg.beginPath(); cg.moveTo(w.c[0] * g / Q, w.c[1] * g / Q); cg.lineTo(w.c[2] * g / Q, w.c[3] * g / Q); cg.stroke(); }
  for (const l of lamps) {
    cg.fillStyle = "#ffd84a"; cg.beginPath(); cg.arc(l.x * g / Q, l.y * g / Q, 5, 0, 6.283); cg.fill();
    if (l.bulb) { cg.strokeStyle = "rgba(255,216,74,0.8)"; cg.lineWidth = 1.5; cg.setLineDash([4, 4]); cg.beginPath(); cg.arc(l.x * g / Q, l.y * g / Q, l.bulb / 2 * g / Q, 0, 6.283); cg.stroke(); cg.setLineDash([]); }
  }
  cg.fillStyle = "#fff"; cg.font = "bold 13px sans-serif";
  for (const s of [...L.stations, L.stone]) cg.fillText(s.title, s.label[0] * g / Q, s.label[1] * g / Q + 14);
  return { url: cv.toDataURL("image/png"), report };
}
