import { describe } from "vitest";
import * as FX from "../../../../node_modules/panel-kit/lib/motion.js";
import { DRAW_FRAG } from "../../../../scripts/core/shader/mask.js";
import { check } from "../../../support/checks.js";

// GLSL inlines every call site (and Windows' Direct3D compiler unrolls the loops): sixteen copies of the ray
// march took minutes to compile in Foundry and crashed a browser. Turns of a loop, never a second call.
describe("the mask shader", () => {
  const own = DRAW_FRAG.replace(FX.FX_WARP_GLSL, "");
  const uses = name => own.split(`${name}(`).length - 1;
  const calls = name => uses(name) - 1;   // minus its definition
  check("shader: throughRay is called from one place (no inlined copies)", calls("throughRay") === 1, calls("throughRay"));
  check("shader: shadeAt is called from one place (the supersamples are a loop)", calls("shadeAt") === 1, calls("shadeAt"));
  check("shader: the fx warp is read in one place (wallT, itself called once)", uses("fxWarp2") === 1 && uses("fxWarp") === 0 && calls("wallT") === 1 && own.length < DRAW_FRAG.length, `${uses("fxWarp2")} ${uses("fxWarp")} ${calls("wallT")}`);
  check("shader: the image read (wallRead) is called from one place (Swirl speed's two readings are a loop)", calls("wallRead") === 1, calls("wallRead"));
});
