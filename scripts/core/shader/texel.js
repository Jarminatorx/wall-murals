import { HOLE_ALPHA, HUE_FLOOR, SOLID_EDGE, WHITE_AT } from "../look/texel.js";

export const TEXEL = `/** alphaGrade: the density of a texel of alpha a, by sightDens in the eye's pass. */
float densOf(float a) {
  float a0 = uAlpha.z > 0.5 ? 1.0 - a : a;
  float ag = uAlpha.w == 1.0 ? a0 : pow(clamp(a0, 0.0, 1.0), 1.0 / max(uAlpha.w, 1e-3));
  float d = clamp((uAlpha.x + (uAlpha.y - uAlpha.x) * ag) * (uEye > 0.5 ? uSight.x : 1.0), 0.0, 1.0);
  return uFogCut.x > 0.0 && d * uFogCut.x > uFogCut.y ? 1.0 : d;
}
/** densOf at Alpha Gain 1 and Sight density at least 1: colourOf fades that texel towards clear for lower values. */
float densFullOf(float a) {
  float a0 = uAlpha.z > 0.5 ? 1.0 - a : a;
  float ag = uAlpha.w == 1.0 ? a0 : pow(clamp(a0, 0.0, 1.0), 1.0 / max(uAlpha.w, 1e-3));
  float d = clamp((uAlpha.x + (1.0 - uAlpha.x) * ag) * (uEye > 0.5 ? max(uSight.x, 1.0) : 1.0), 0.0, 1.0);
  return uFogCut.x > 0.0 && densOf(a) >= 1.0 ? 1.0 : d;   // solid for the fog
}
/**
 * texelModel after gradeTexel: what a texel (straight rgb, alpha a) lets by. pane: the pane map's weight; paneW: how far colour counts; dens: the texel's density.
 */
vec3 colourOf(vec3 rgb, float a, float pane, float paneW, out float dens) {
  float a0 = uAlpha.z > 0.5 ? 1.0 - a : a;
  dens = densOf(a);
  // Past full, Gain holds the hue at full and mixes towards white, all white at WHITE_AT.
  if (uGrade2.y > 0.5) rgb = vec3(1.0) - rgb;
  float l = dot(rgb, vec3(0.2126, 0.7152, 0.0722));
  rgb = max(l + (rgb - l) * uGrade.y, vec3(0.0));
  rgb = pow(min(rgb, vec3(1.0)), vec3(uGrade.z)) * uGrade.x;
  float hiC = max(rgb.r, max(rgb.g, rgb.b));
  if (hiC > 1.0) { rgb /= hiC; rgb += (vec3(1.0) - rgb) * min(1.0, (1.0 - 1.0 / hiC) / ${(1 - 1 / WHITE_AT).toFixed(6)}); }
  rgb = clamp(rgb + uGrade2.x, 0.0, 1.0);
  // Alpha Gain fades the texel at Gain 1 towards clear by fG. Colour counts on the panes: kc falls to 0 towards clear
  // holes, solids and the rim between them.
  float densF = densFullOf(a), fG = densF > 1e-6 ? clamp(dens / densF, 0.0, 1.0) : 0.0;
  float own = clamp(min(a0 / ${HOLE_ALPHA.toFixed(4)}, (1.0 - a0) / ${SOLID_EDGE.toFixed(4)}), 0.0, 1.0) * clamp(densF / ${HOLE_ALPHA.toFixed(4)}, 0.0, 1.0) * pane * paneW;
  float kc = own * (uEye > 0.5 ? uSight.y : 1.0);
  // hueOf.
  float mC = max(rgb.r, max(rgb.g, rgb.b)), wC = clamp(mC / ${HUE_FLOOR.toFixed(4)}, 0.0, 1.0);
  vec3 hue = mC > 1e-6 ? vec3(1.0 - wC) + wC * rgb / mC : vec3(1.0);
  vec3 img = clamp(vec3(1.0) - fG * (vec3(1.0) - (1.0 - densF) * (vec3(1.0 - kc) + kc * hue * uTint)), 0.0, 1.0);
  // The paint as what it stops (1 − paint), so thick steps and several murals multiply as the light's do.
  if (uPaint > 0.5) img = clamp(vec3(1.0) - fG * densF * kc * rgb * uTint, 0.0, 1.0);
  // The base, behind the texel as far as the texel has no colour of its own.
  if (uBase.w > 0.0) {
    float w = 1.0 - fG * own;
    img = uPaint > 0.5 ? clamp(img - (1.0 - dens) * w * uBase.rgb, 0.0, 1.0) : img * (vec3(1.0) - w * (vec3(1.0) - uBase.rgb));
    if (uFogCut.x > 0.0 && (1.0 - (1.0 - dens) * (1.0 - w * uBase.w)) * uFogCut.x > uFogCut.y) img = vec3(0.0);
  }
  return img;
}`;
