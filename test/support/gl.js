// SwiftShader loses the WebGL context under these shaders on a Mac and takes minutes. On GitHub's Linux runner, which has no GPU, it kills the machine.
const GL = process.env.MURALS_GL ?? (process.platform === "darwin" ? "gpu" : "swiftshader");

export const GL_ARGS = {
  gpu: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"],
  swiftshader: ["--use-gl=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"]
}[GL];
