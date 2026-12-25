import { pointRig, directionalRig } from "../../core/shadow/rig.js";
import { pxPerUnit } from "../../host/canvas.js";
import { readLight } from "../../host/penumbra.js";
import { floorLampHeight } from "../../host/settings.js";

/** The light as murals see it, in world px, or null for a light that ignores them. */
export function rigFor(source) {
  const d = source?.data;
  if (!d || d.walls === false || d.disabled) return null;
  const light = readLight(source);
  if (!light) return null;
  const k = pxPerUnit(), floor = light.floor * k;
  if (light.direction) {
    const { toLight, altitude } = light.direction;
    return { ...directionalRig({ toLight, altitude, floor }), bulb: light.bulb ? Math.tan(light.bulb.deg * Math.PI / 180) : 0 };
  }
  if (!(light.radius > 0)) return null;
  // Penumbra gives no height to a lamp on the floor. From there every ray would cross the picture's lowest row alone.
  const z = light.z ?? light.floor + floorLampHeight();
  return { ...pointRig({ x: light.x, y: light.y, z: z * k, floor, radius: light.radius }), bulb: light.bulb?.px ?? 0 };
}
