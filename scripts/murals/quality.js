import { qualityLevel } from "../host/penumbra.js";

/*
 * What each of Penumbra's quality levels costs here.
 * minTexel: fewest world px a mask texel covers. maxSide, viewSide: most texels a side, for a lamp's and a directional light's mask.
 * image: longest side of the image copy, px. lightSamples: points of the light's bulb averaged into a soft edge.
 */
export const QUALITY_LEVELS = {
  1: { minTexel: 4, maxSide: 512, viewSide: 1024, maxSteps: 6, image: 256, motionMs: 100, lightSamples: 4 },
  2: { minTexel: 3, maxSide: 768, viewSide: 1536, maxSteps: 8, image: 256, motionMs: 66, lightSamples: 6 },
  3: { minTexel: 2, maxSide: 1024, viewSide: 2048, maxSteps: 12, image: 512, motionMs: 50, lightSamples: 8 },
  4: { minTexel: 2, maxSide: 1536, viewSide: 2560, maxSteps: 16, image: 512, motionMs: 33, lightSamples: 12 },
  5: { minTexel: 1, maxSide: 2048, viewSide: 3072, maxSteps: 24, image: 1024, motionMs: 16, lightSamples: 16 }
};
export const quality = () => QUALITY_LEVELS[qualityLevel()];
