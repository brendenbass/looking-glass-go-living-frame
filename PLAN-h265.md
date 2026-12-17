# Plan: H.265 clips on the Go (planned 03 Dec 2026, 10:40 EST, orchestrator, Opus 5.5)

**Why:** the owner, after the decode test: "Add H.265 to player". The Go's chip decodes H.265 in hardware, 1.2 to 1.5 times faster than H.264 and frame-exact (`reports/h265-decode-test-2026-12-03.md`). Today's dense rain plays slow in H.264 (24.5 frames a second); in H.265 it probably plays at full speed, and every clip gets smaller and lighter on the decoder.

**What the owner gets:** rain at full density and full speed, smaller shows (faster copies), more headroom for heavier effects. Not promised: 60 frames a second (55 to 56 decode-only for an ordinary clip, before the player's drawing).

## Work

1. **Player patch 0005** (`go-player/patches/0005-hevc-finished-clips.patch`, on top of 0004):
   - A finished clip in HEVC (Main, 8-bit 4:2:0, no B-frames) takes the same graphics route (mode 4) as H.264: 1440 to 1472 wide, and 2880 wide with `"wide": 2`. Decoded in hardware, never through "preparing" (the transcode). Anything else is unchanged, and a refused clip falls back with a log line.
   - **Find first:** how the player decodes (GStreamer elements, or its own V4L2 code); and why the Go's cached GStreamer registry lacks `v4l2slh265dec` (it appears only after a fresh scan). Then make the player get the hardware decoder reliably after a restart of the Go: where is the registry kept, and on which layer?
   - Tests in the build container where possible. Keep the 0004 binary (`out/lkg-player-0004`) when building.
2. **Loop maker:** `--hevc` for finished Go clips (`--timeline`, `--interlaced`), off by default until the owner approves.
   - Encoding: x265 with no B-frames, 1 reference frame, GOP 60, level 5.1, `hvc1` tag, BT.601, double-wide as today.
   - **CRF matched to today's H.264 CRF 17** by the same round-trip measure as the wide CRF table (02-wake and the rain film), with the numbers reported.
   - Tests, README.
3. **Ready for the trial:**
   - the six-clip show of today and the 14 s rain film, rendered in H.265, on the Mac;
   - a frame-exact check on the Go with GStreamer (as in the report), using `held/` only.

## Rules for the builder

- Opus 5.5. Work in its own git worktree (the screen-switch task's 0004 binary in `go-player/out/` must not be overwritten). Commit on the worktree's branch; the orchestrator reviews and merges.
- **On the Go:**
  - Allowed: reading, and copying test clips to `held/h265-*/`.
  - **Not allowed:** installing or trying the player, menu restarts, or anything in `media/`. The trial is arranged by the orchestrator with the owner and the screen-switch task, one trial at a time.
- The secrets and process rules in `NEXT-SESSION.md` hold. Never push.

## Done means

- 0005 built and its container tests pass;
- the loop maker option and its tests pass;
- CRF matched, with a table;
- the H.265 show and rain film rendered, and the frame check done on the Go;
- a handoff section in `go-player/HANDOFF.md` with what is not verified.

## After the builder (orchestrator)

1. Review the work.
2. Run the trial on the Go after the 0004 trial, with the owner watching: the H.265 show plus rain, measured in the player.
3. If it plays well, the owner does the permanent install (password).
4. Then switch the daily job to H.265 and enable `rain`.
