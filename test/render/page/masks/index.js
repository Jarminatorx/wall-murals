import { compareAll } from "./comparisons.js";
import { checkEye } from "./eye.js";
import { checks } from "./lab.js";
import { checkLight } from "./light.js";
import { checkOutline } from "./outline.js";
import { checkPattern } from "./pattern.js";
import { checkScaledPicture } from "./scaled-picture.js";
import { checkWarmUp } from "./warm-up.js";

export default async function () {
  await checkWarmUp();
  checkScaledPicture();
  checkLight();
  checkPattern();
  checkEye();
  checkOutline();
  compareAll();
  return checks;
}
