import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Each render file holds a Chromium of its own, and some checks time the page: more at once would slow them all.
    maxWorkers: process.env.CI ? 1 : 4,
    projects: [
      { extends: true, test: { name: "unit", include: ["test/unit/**/*.test.js"], sequence: { groupOrder: 1 } } },
      { extends: true, test: { name: "render", include: ["test/render/**/*.test.js"], sequence: { groupOrder: 2 }, testTimeout: 400_000, hookTimeout: 400_000 } }
    ]
  }
});
