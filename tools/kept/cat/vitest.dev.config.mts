import { defineConfig } from "/Users/you/holographic-frame/character-lab/node_modules/vitest/dist/config.js";
export default defineConfig({
  root: "/Users/you/holographic-frame/character-lab",
  server: { fs: { allow: ["/Users/you/holographic-frame/character-lab", "/tmp/scratchpad/cat-tap/dev"] } },
  test: { include: ["/tmp/scratchpad/cat-tap/dev/" + (process.env.DEV ?? "*") + ".dev.ts"], dir: "/tmp/scratchpad/cat-tap/dev", environment: "node", pool: "forks", testTimeout: 600000 },
});
