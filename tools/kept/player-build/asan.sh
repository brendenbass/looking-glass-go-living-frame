#!/bin/bash
# Runs hevc_check_test once under AddressSanitizer and UBSan in the build container.
set -euo pipefail
GP=/Users/you/holographic-frame/.claude/worktrees/agent-ae055a4fa6a7f15c4/go-player
COPYFILE_DISABLE=1 tar --no-xattrs --no-mac-metadata -cf - -C "$GP/out" src/lkg-player/src/hevc_check.h -C "$GP" test/hevc_check_test.c test/hevc_check_vectors.h |
  docker run -i --rm --platform linux/arm64 --network none --user "$(id -u):$(id -g)" lkg-player-build:trixie sh -c '
    set -e; mkdir /tmp/t; tar -x -C /tmp/t
    cc -std=c11 -Wall -Wextra -Wpedantic -Werror -O1 -g -fno-omit-frame-pointer \
      -fsanitize=address,undefined -fno-sanitize-recover=all -D_POSIX_C_SOURCE=200809L \
      -I/tmp/t/src/lkg-player/src -o /tmp/h /tmp/t/test/hevc_check_test.c
    /tmp/h'
