# Builders' tools, kept from the scratch folders

Copied on 4 Dec 2026 from builders' scratch folders, which a restart of the Mac clears. Each file is a byte-for-byte copy of the builder's script; none was run while copying, and none holds a password, key, token, setup code or personal detail (scanned; the only match is a comment in `home/logcheck.sh` showing the *shape* of a setup code).

**Before using any of them:**
- **Edit the paths first.** Most still point at scratch folders that no longer exist, at builder worktrees that are gone, or at this Mac's home folder.
- **Read the script.** They were written for one job on one day; the header says what it did then.
- **On the Go,** only the two actions the Go allows without the owner, and nothing during the 05:00 job or a render (`LESSONS.md`, `NEXT-SESSION.md`).
- A proper toolbox is being built beside this folder, in `tools/` (`PLAN-speed-leftovers.md`). Prefer it where it covers the same job.

**Where they came from** (under `/tmp/`): **A** = `session-…/scratchpad`, the orchestrator's session, 30 Nov to 4 Dec; **B** = `session-…/scratchpad`, 1 to 3 Dec.

**"Changes" column:** *nothing*; *Go: reads* (only reads on the Go); *Go: /tmp* (writes only in the Go's `/tmp`); **Go: writes** (puts files on the Go); *Mac: writes* (files on the Mac, usually beside its input or in a folder named on the command line).

## go-watch: what the Go is playing

| Script | What it does | From | Changes |
|---|---|---|---|
| `go` | ssh to the Go with strict host-key checking: `go <command>` | A `player/go` | as the command does |
| `measure-go.sh` | runs on the Go (`ssh … 'bash -s 300' < measure-go.sh`): clip index, open file, rewinds, GPU shared memory, every 50 ms | B `measure-go.sh` (two identical copies in A) | Go: reads |
| `watch-go.sh` | runs on the Go: per clip, seconds open, frames drawn a second, decoder interrupts | B `wx5/` | Go: reads |
| `watch-plays.sh` | runs on the Go: a line at each change of clip and each rewind | A `player/` | Go: reads |
| `sample-f5.sh` | runs on the Go, once a second: index, decoder and GPU interrupts, CmaFree, memory, player count | B `f5/` (identical in `f5b/`) | Go: reads |
| `fpsmap.mjs` | on the Mac: maps a test player's fps log onto clips, using the sampler's log | B `f5b/` | nothing |
| `samplesum.js` | on the Mac: decoded and drawn rates per clip and round lengths, from the sampler's log | B `f5b/` | nothing |
| `drawn-per-second.sh` | runs on the Go: frames drawn a second (panfrost-job interrupts / 2), processor busy, memory, over 30 s | A `go-frame-on-go/measure.sh` | Go: reads |
| `check-go.sh` | reachable with the trusted key; uptime, player checksums, host-key fingerprint, read-only layer, list of `media/` | A `player/` | Go: reads |
| `watch-restart.sh` | waits for the Go to go down and come back (the owner restarts it), then reports what survived | A `player/` | Go: reads |

## go-copy-check: copying to the Go and checking frames

| Script | What it does | From | Changes |
|---|---|---|---|
| `push.sh` | copies files to a folder on the Go as hidden `.part` files, md5-checked; renames nothing | B `f5b/` | **Go: writes** |
| `copy-to-go.sh` | copies files to `held/h265-*/` only, `.part` then renamed, md5-checked | B `h265b/` | **Go: writes** |
| `gocheck.mjs` | after a daily run: md5 of the 12 show files on the Go against the render's manifest, then watches one round | A `speed/render/g1/` | Go: reads |
| `hwcheck2.sh` | a 2 s cut decoded by the Go's hardware while the show plays, frame md5s against the Mac's decode. A second decoder can fail for lack of video memory (`LESSONS.md`) | B `f5b/` | Go: /tmp |
| `decode-speed-on-go.sh` | runs on the Go: times hardware decoding of test clips in `held/h265-test/`, hashes 60 frames | B `h265/go-test.sh` | Go: /tmp |
| `decode-variant.sh` | re-encodes a clip with extra ffmpeg options, decodes it on the Go, counts wrong frames (how the B-frame fault was proved) | B `decode/variant.sh` | **Go: writes** `/tmp` and `held/tmp-decode-check/` |
| `busiest.sh` | on the Mac: the 2 s keyframe group of a clip with the most bytes | B `f5b/` (identical in `f5/`) | nothing |

## render: making and measuring clips on the Mac

| Script | What it does | From | Changes |
|---|---|---|---|
| `exp.sh` | a 2 s test take to measure a new effect's bit rate before filming | B `wx5/` | Mac: renders |
| `stills.sh` | stills one at a time, then views 0, 33 and 65 side by side | B `wx5/` | Mac: renders |
| `numbers.mjs` | ink widths and sizes of the weather number over a range of temperatures | B `wx5/` | nothing |
| `bright.sh` | mean brightness of every frame of a clip, with a summary | B `wx5/` | Mac: writes `<clip>.yavg` |
| `reencode.mjs` | re-encodes H.265 finished clips (one, or a show and its manifest) from a lossless master | B `h265b/` | Mac: writes |
| `sweep.mjs` | CRF sweep, H.264 against x265, from a master | B `h265b/` | Mac: writes |
| `perframe.mjs` | per-frame PSNR of an encode against its reference; lists the worst frames | B `h265b/` | nothing |
| `psnr2.mjs` | encoder PSNR of each clip against its own input | A `speed/render/` | nothing |
| `framediff.mjs` | how two lossless masters differ, frame by frame | A `speed/render/` | nothing |
| `enc-trial.mjs` | one encoder trial (x265, x265 options, or the Mac's hardware encoder `vt:`) on frames of a master: time, memory, size, PSNR | A `speed/render/` | Mac: writes |
| `goclips.mjs` | made the encoder-check test clips (`loops/out/speed-review/go-test-clips/`) with their frame md5s | A `speed/render/` | Mac: writes |
| `busiest.py` | the window of frames with the most bytes | A `speed/render/` | nothing |
| `stages.py` | stage times of one daily-job run, from the job's log | A `speed/render/g1/` | nothing |
| `topsample.sh` | memory of Chrome, ffmpeg and the loop maker every 3 s during a render | A `loops/` | Mac: writes a text file |

## sheets: contact sheets and views

| Script | What it does | From | Changes |
|---|---|---|---|
| `video-sheet.mjs` | contact sheet from a video: crop, view, grid, labels | A `cat-tap/sheet.mjs` | Mac: writes a png |
| `quilt-png-sheet.mjs` | one view of several quilt pictures on one sheet | A `weather/sheet.mjs` | Mac: writes a png |
| `check-sheet.mjs` | views 0, 33 and 65 of chosen frames of a quilt video | B `wx5/sheet.mjs` | Mac: writes a png |
| `views-66.sh` | views 0, 33 and 65 side by side from a 66-view quilt | B `wx5/views.sh` | Mac: writes a png |
| `views-48.sh` | views 24, 0 and 47, lower half, from a 48-view quilt | A `cat-tap/views.sh` | Mac: writes pngs |
| `unweave.mjs` | un-weaves an interlaced picture into what one view sees; for colour comparisons only (`reports/speed-review/workflow-and-scenes.md`) | B `ghost/` | Mac: writes |

## cat: the rasteriser that proved the shoulder repair (1 Dec)

All from A `cat-tap/dev/`. Run one with `run.sh <name>` (through vitest and `vitest.dev.config.mts`); all write pictures or text only.

| Script | What it does |
|---|---|
| `raster.ts` | a small software rasteriser for the skinned body, seen from any yaw |
| `snap.dev.ts` | pictures of an action at chosen times and angles |
| `diag.dev.ts` | replays an action and lists its worst frame |
| `field.dev.ts` | samples the cat's shape field |
| `weights.dev.ts` | checks the front legs' weights on the body |
| `vitest.dev.config.mts`, `run.sh` | the test-runner setup for the five above |

## show-sim: the old show's cat timeline in Node

All from A `show/node/`; nothing changed.

| Script | What it does |
|---|---|
| `sim.test.ts` | the cat's timeline: timings, clearance to the projector and its beam, loop closure |
| `measure.test.ts` | where the cat reaches at the side spots (sit, lie, tap) |
| `vitest.scratch.mjs` | the test-runner setup for both |

## player-build: building and testing the Go's player

| Script | What it does | From | Changes |
|---|---|---|---|
| `relabel.py` | turns a plain diff of two source trees into a patch with a/ b/ paths | B `h265b/` | nothing |
| `asan.sh` | runs `hevc_check_test` under AddressSanitizer and UBSan in the build container | B `h265b/` | nothing |
| `vec-make.sh`, `hvcc2c.py` | small H.265 clips of each kind, and their hvcC boxes as C arrays (the test vectors for `go-player/test/hevc_check_test.c`) | B `h265b/vec/` | Mac: writes |
| `ctest-run.sh` | inside the build container: sidecar variants fed to `--prerender-item` | A `player4/ctest/run.sh` | nothing |
| `test-repeat-parse.sh` | runs on the Go: `"repeat"` values fed to the installed player's parser; nothing is prepared | A `player/` | Go: /tmp |

## home: the Apple Home helper on the Go

| Script | What it does | From | Changes |
|---|---|---|---|
| `logcheck.sh` | counts warnings and setup-code-shaped strings in the helper's log without showing them. **Its path is the trial's (deleted).** The installed log is `/var/lib/lkg/config/go-frame-home/helper.log` | A `go-frame-on-go/` | Go: reads |
| `loaded.mjs` | lists the packages the helper loads (for the kit's module list) | A `go-frame-on-go/` | nothing |
| `watch-install.sh` | after a restart of the Go: service, helper's memory and folder, log tail, show and screen state | A `go-frame-on-go/` | Go: reads |

## Already in the project, left where they are

- `go-player/tools/framecheck-on-go.sh` and `framecheck-first-version.sh`: the H.265 frame check (identical to B `h265b/togo/framecheck.sh` and `h265b/framecheck.sh`).
- `reports/speed-review/go-transfer-tools/`: `bench.py`, `gox.py`, `nl80211.py`, `overhead.py`, `swapmon.py`, `tx.py`, the copy-speed measurements (`reports/speed-review/go-transfer.md`).
- `weather-show/daily/lib/capped-socket.py`: the daily job's limited copy (identical to A `speed/check/capped-socket.py`).

## Left out

- `A speed/render/g1/run-standin.mjs`: holds the home's coordinates.
- `A player/restart-go.sh`: restarts the Go; a restart is the owner's.
- Copies of other code: the Go's upstream sources and kernel files, and copies of project files.
- One-off source edits already in git, one-off runs and swaps of finished days, and older twins of the scripts above. The full list, with reasons, is in `HANDOFF-notes-builder.md` (the notes builder's handoff, 4 Dec).
