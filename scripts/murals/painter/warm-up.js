import { errorOnce } from "../../core/report.js";
import { DRAW_VERT, DRAW_FRAG, GROUP_FRAG } from "../../core/shader/mask.js";

export const warm = { started: false, how: null, ms: null, error: null };

function failed(err) {
  warm.error = String(err);
  errorOnce("warm-up", "the mural shaders compile at the first draw, which may freeze the page for a moment", err);
}

function compile(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  return shader;
}

function link(gl, shaders, bindsPosition) {
  const program = gl.createProgram();
  for (const shader of shaders) gl.attachShader(program, shader);
  if (bindsPosition) gl.bindAttribLocation(program, 0, "aPos");
  gl.linkProgram(program);
  return program;
}

/** PIXI links twice, without and with the attribute bound, so both links are warmed. */
function startJob(gl, fragment) {
  const { vertexSrc, fragmentSrc } = PIXI.Program.from(DRAW_VERT, fragment);
  const shaders = [compile(gl, gl.VERTEX_SHADER, vertexSrc), compile(gl, gl.FRAGMENT_SHADER, fragmentSrc)];
  return { shaders, programs: [link(gl, shaders, false), link(gl, shaders, true)] };
}

function finishWhenDone(gl, { COMPLETION_STATUS_KHR }, jobs) {
  const start = performance.now(), programs = jobs.flatMap(job => job.programs), shaders = jobs.flatMap(job => job.shaders);
  const settle = () => {
    if (gl.isContextLost()) return;
    if (!programs.every(program => gl.getProgramParameter(program, COMPLETION_STATUS_KHR))) {
      requestAnimationFrame(poll);
      return;
    }
    for (const program of programs) gl.deleteProgram(program);
    for (const shader of shaders) gl.deleteShader(shader);
    warm.ms = Math.round(performance.now() - start);
  };
  const poll = () => {
    try { settle(); }
    catch (err) { failed(err); }
  };
  requestAnimationFrame(poll);
}

/**
 * Compiles both mural programs ahead of the first draw, which would otherwise freeze the page (Direct3D is slowest).
 * The browser caches programs by source, so PIXI's own compile then finds them done. Without the parallel extension a
 * compile here would freeze too.
 */
export function warmUp({ gl }) {
  if (warm.started || !gl) return warm;
  warm.started = true;
  try {
    const parallel = gl.getExtension("KHR_parallel_shader_compile");
    warm.how = parallel ? "parallel" : "no parallel compile";
    if (parallel) finishWhenDone(gl, parallel, [startJob(gl, DRAW_FRAG), startJob(gl, GROUP_FRAG)]);
  } catch (err) { failed(err); }
  return warm;
}
