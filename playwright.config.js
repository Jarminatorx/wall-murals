import { defineFoundryConfig } from "foundry-test";
import { GL_ARGS } from "./test/support/gl.js";

export default defineFoundryConfig({ use: { launchOptions: { args: GL_ARGS } } });
