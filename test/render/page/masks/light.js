import { blurredTexture, paneTexture, stencil } from "./pictures.js";
import { check, farPoint, muralAlong, paintOne, rowOf, wholeLayout } from "./lab.js";

const WALL = [0, 200, 640, 200];
const lamp = farPoint(320, 0, 150), bulb = { ...lamp, bulb: 40 };

function checkBars() {
  const bars = stencil(64, 32, x => x % 8 < 4), { texture } = paneTexture(bars, [bars], blurredTexture(bars).penumbraBlur), layout = wholeLayout([0, 200, 640, 400]);
  const row = (look, rig, lightSamples) => rowOf(paintOne(layout, rig, { mural: muralAlong(WALL, { top: 100, ...look }), texture }, { lightSamples }), 400, [100, 540]);
  const clear = Math.min(...row({ alphaGain: 0 }, bulb, 8));
  check("light: at Gain 0, bars and holes under a bulb, no dark rims (lit all along)", clear > 240, clear);
  const solid = [row({ alphaLift: 1 }, bulb, 8), row({ alphaLift: 1 }, lamp, 1)].map(values => Math.max(...values));
  check("light: at Alpha Lift 1, nothing passes (bulb and point)", Math.max(...solid) < 12, solid);
  const striped = row({}, bulb, 8), low = Math.min(...striped), high = Math.max(...striped);
  check("light: at Gain 1, still stripes (the bars' shadows)", high - low > 60, `${low} ${high}`);
}

/** A door's Fill is solid by default, and its picture covers the whole wall. */
function checkClearDoor() {
  const mural = muralAlong(WALL, { top: 100, fillColor: "#000000", fillTransparency: 0 }), texture = blurredTexture(stencil(32, 16, () => false));
  const at = paintOne(wholeLayout([-700, 200, 2040, 400]), bulb, { mural, texture }, { lightSamples: 8 });
  const [light, alpha] = [0, 3].map(channel => Math.min(...rowOf(at, 400, [-650, 1290], channel)));
  check("light: a clear image over the wall with solid Fill: no dark line at its ends", light > 240 && alpha > 245, `rgb ${light}, alpha ${alpha}`);
}

export function checkLight() {
  checkBars();
  checkClearDoor();
}
