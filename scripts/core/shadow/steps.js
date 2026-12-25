/** The shader's loop bound for a ray through a thick mural. */
export const MAX_SAMPLES = 24;

/** Above 1, so a ray steps on every thin feature. */
export const STEPS_PER_TEXEL = 1.5;

/** Many bulb points need fewer steps each: the blur hides the gaps. Shader twin: `cap` in throughRay. */
export const stepsPerSample = (maxSteps, n) => (n > 1 ? Math.min(maxSteps, Math.max(3, Math.floor(4 * maxSteps / n))) : maxSteps);

/** Steps for a ray through a thick mural, by the texels it crosses. Quality sets maxSteps. Shader twin: `ns` in throughRay. */
export function steps(m, look, span, ve, vz, texW, texH, maxSteps = MAX_SAMPLES) {
  return Math.min(Math.min(MAX_SAMPLES, maxSteps), Math.max(2, Math.ceil(texelsCrossed(m, look, span, ve, vz, texW, texH) * STEPS_PER_TEXEL) + 1));
}

/** The image texels a path crosses: the greater of along the wall and up it. */
export function texelsCrossed(m, look, span, ve, vz, texW, texH) {
  const du = Math.abs(span * ve) / m.len * Math.abs((m.u1 ?? 1) - (m.u0 ?? 0)) * texW / Math.abs(look.scaleX);
  const dv = Math.abs(span * vz) / (m.top - m.bottom) * texH / Math.abs(look.scaleY);
  return Math.max(du, dv);
}

/** The widened copy for a step that covers `spacing` texels. Shader twin: `level` in throughRay. */
export const levelFor = (spacing, levels) => (levels > 1 ? Math.min(levels - 1, Math.max(0, Math.ceil(Math.log2(Math.max(1, spacing)) - 1e-9))) : 0);

/** The blurred copy that fills `gap`: log2 of the gap in image texels. Shader twin: throughRay. */
export function gapLod(m, look, gap, texW, texH) {
  if (!(gap > 0)) return 0;
  const su = gap / m.len * Math.abs((m.u1 ?? 1) - (m.u0 ?? 0)) * texW / Math.abs(look.scaleX);
  const sv = gap / (m.top - m.bottom) * texH / Math.abs(look.scaleY);
  return Math.log2(Math.max(1, su, sv));
}
