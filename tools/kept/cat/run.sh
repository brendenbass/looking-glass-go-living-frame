#!/bin/sh
cd /Users/you/holographic-frame/character-lab && DEV="$1" VITE_CONFIG_NATIVE_IGNORE_WARNING=true node node_modules/vitest/vitest.mjs run --config /tmp/scratchpad/cat-tap/dev/vitest.dev.config.mts --disable-console-intercept 2>&1 | grep -v "^$" | grep -v "RUN\|Test Files\|Start at\|Duration\|✓\|Tests "
