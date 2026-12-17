import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["test/**/*.test.ts"],
    setupFiles: ["test/setup.ts"],
    testTimeout: 15_000,
    // Tests share director/.tmp-test; keep files sequential for simple, deterministic I/O.
    fileParallelism: false,
  },
  server: {
    // The contract lives one folder up, in ../shared.
    fs: { allow: [".."] },
  },
});
