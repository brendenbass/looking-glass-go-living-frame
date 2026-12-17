import { defineConfig } from "vitest/config";

export default defineConfig({
  server: {
    port: 5174,
    strictPort: true,
    // The shared contract lives outside this folder; allow serving just that, plus this project.
    fs: { allow: [".", "../shared"] },
  },
  preview: {
    port: 5174,
    strictPort: true,
  },
  build: {
    target: "es2022",
    sourcemap: true,
  },
  // The sound classifier runs in a module Worker (src/browser/classifier.ts); bundle it as ES.
  worker: {
    format: "es",
  },
  test: {
    include: ["test/**/*.test.ts"],
    environment: "node",
  },
});
