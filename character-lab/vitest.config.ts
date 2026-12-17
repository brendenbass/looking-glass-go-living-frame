import { defineConfig } from "vitest/config";

/**
 * Two kinds of tests, both in Node without WebGL:
 * - `checks/entries.check.ts`: the entry checks (`npm run check`, through scripts/check.mjs).
 * - `checks/*.test.ts`: the bench's own tests on fixtures (`npm test`).
 * `--expose-gc` lets the long-run check measure heap growth after a forced collection.
 */
export default defineConfig({
  test: {
    include: ["checks/**/*.test.ts", "checks/**/*.check.ts"],
    environment: "node",
    pool: "forks",
    execArgv: ["--expose-gc"],
    testTimeout: 600_000,
    hookTimeout: 600_000,
  },
});
