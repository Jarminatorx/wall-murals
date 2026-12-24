import { compareAll } from "./comparisons.js";
import { checkEye } from "./eye.js";
import { checks } from "./lab.js";
import { checkLight } from "./light.js";
import { checkPattern } from "./pattern.js";
import { checkScaledPicture } from "./scaled-picture.js";
import { checkWarmUp } from "./warm-up.js";

export default async function () {
  await checkWarmUp();
  checkScaledPicture();
  checkLight();
  checkPattern();
  checkEye();
  compareAll();
  return checks;
}
