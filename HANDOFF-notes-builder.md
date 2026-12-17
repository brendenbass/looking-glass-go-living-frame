# Handoff: the "notes" builder (stopped early)

**Update, 04 Dec 2026, 10:50 EST: resumed and finished.** `main` merged in at 10:47. The index `tools/kept/README.md` is written (commit `c4726ca`). The short `NEXT-SESSION.md` is written and the old page is in `notes/archive/NEXT-SESSION-until-2026-12-04.md` (commit `c26c597`); the two standing sections were checked identical with `diff`. The sections "Not done" and "Exact next steps" below are history now; the table and the contradictions still hold.

Written 04 Dec 2026, 09:51 EST, by the Opus 5.5 "notes" builder, stopped by the coordinator: the owner allowed at most three builders at once, and this job can wait. Plan: `PLAN-speed-leftovers.md`, rows "Short state now page" and "Builders' tools kept in the project".

## Done and committed (this branch)

- `tools/kept/`: 56 scripts copied from the scratch folders, in 8 folders. Each one was compared byte for byte against its source after copying (`cmp`, no differences). Nothing was run.
  - Every kept file was scanned for passwords, keys, tokens, setup codes, email addresses, Wi-Fi names and the home's coordinates. The only hit is a comment in `home/logcheck.sh` giving the *shape* of a setup code (`123-45-678`); no real code.
  - Many scripts carry absolute paths of this Mac (`/Users/<account>/holographic-frame/...`), of scratch folders that a restart clears, and of builder worktrees that are gone. They are kept exactly as written: **edit the paths before using any of them.**
- `HANDOFF-notes-builder.md`: this file.

## Not done

1. **`tools/kept/README.md`, the index** (one line per script: what it does, where it came from, whether it changes anything). The facts for it are in the table below; it only needs writing.
2. **Job 1, the short `NEXT-SESSION.md`: not started.** `NEXT-SESSION.md` is unchanged. No archive file was made.

## Where each kept script came from, and what it changes

Session folders under `/tmp/`: **A** = `session-…/scratchpad` (the orchestrator's session, 30 Nov to 4 Dec), **B** = `session-…/scratchpad` (1 to 3 Dec). "Go: reads" means it only reads on the Go; "Go: /tmp" means it writes only in the Go's `/tmp`.

| Kept as | From | What it does | Changes |
|---|---|---|---|
| `go-watch/go` | A `player/go` | ssh to the Go with strict host-key checking (`go <command>`) | as the command does |
| `go-watch/measure-go.sh` | B `measure-go.sh` (same as A `show/` and A `player4/phaseB/` copies) | runs on the Go via `bash -s`: index, open clip, rewinds, GPU shared memory every 50 ms | Go: reads |
| `go-watch/watch-go.sh` | B `wx5/` | per clip: seconds open, frames drawn a second, decoder interrupts | Go: reads |
| `go-watch/watch-plays.sh` | A `player/` | prints clip switches and rewinds | Go: reads |
| `go-watch/sample-f5.sh` | B `f5/` (same as `f5b/`) | once a second: index, decoder and GPU interrupts, CmaFree, memory, player count | Go: reads |
| `go-watch/fpsmap.mjs` | B `f5b/` | Mac: maps a test build's fps log to clips using the sampler's log | nothing |
| `go-watch/samplesum.js` | B `f5b/` | Mac: per-clip decoded and drawn rates, round lengths, from the sampler's log | nothing |
| `go-watch/drawn-per-second.sh` | A `go-frame-on-go/measure.sh` | frames drawn a second (panfrost-job interrupts / 2), processor busy, memory, over 30 s | Go: reads |
| `go-watch/check-go.sh` | A `player/` | reachable with the trusted key; uptime, player checksums, host-key fingerprint, read-only layer, media list | Go: reads |
| `go-watch/watch-restart.sh` | A `player/` | waits for the Go to go down and come back (the owner restarts it), then reports what survived | Go: reads |
| `go-copy-check/push.sh` | B `f5b/` | copies files to a Go folder as hidden `.part` files, md5-checked, no rename | **Go: writes files** |
| `go-copy-check/copy-to-go.sh` | B `h265b/` | copies to `held/h265-*/` only, `.part` then rename, md5-checked | **Go: writes files** |
| `go-copy-check/gocheck.mjs` | A `speed/render/g1/` | after a daily run: md5 of the 12 show files on the Go against the render's manifest, then watches one round | Go: reads |
| `go-copy-check/hwcheck2.sh` | B `f5b/` | 2 s cut decoded by the Go's hardware while the show plays, frame md5s against the Mac's decode (a second decoder can fail for lack of video memory: `LESSONS.md`) | Go: /tmp |
| `go-copy-check/decode-speed-on-go.sh` | B `h265/go-test.sh` | times hardware decoding of test clips in `held/h265-test`, hashes 60 frames | Go: /tmp |
| `go-copy-check/decode-variant.sh` | B `decode/variant.sh` | re-encodes a clip with extra ffmpeg options, decodes on the Go, counts wrong frames (the B-frame proof) | **Go: writes `/tmp` and `held/tmp-decode-check/`** |
| `go-copy-check/busiest.sh` | B `f5b/` (same as `f5/`) | Mac: the 2 s keyframe group with the most bytes | nothing |
| `render/exp.sh` | B `wx5/` | 2 s test take to measure a new effect's bit rate before filming | Mac: renders |
| `render/stills.sh` | B `wx5/` | stills one at a time, then views 0, 33, 65 | Mac: renders |
| `render/numbers.mjs` | B `wx5/` | ink widths and sizes of the weather number for a range of temperatures | nothing |
| `render/bright.sh` | B `wx5/` | mean brightness of every frame, with a summary | writes `<clip>.yavg` |
| `render/reencode.mjs` | B `h265b/` | re-encodes H.265 finished clips (one, or a whole show with its manifest) from a lossless master | Mac: writes clips |
| `render/sweep.mjs` | B `h265b/` | CRF sweep, H.264 against x265, from a master | Mac: writes clips |
| `render/perframe.mjs` | B `h265b/` | per-frame PSNR of an encode against its reference; worst frames | nothing |
| `render/psnr2.mjs` | A `speed/render/` | encoder PSNR of each clip against its own input | nothing |
| `render/framediff.mjs` | A `speed/render/` (a `.py` twin was left) | how two lossless masters differ, per frame | nothing |
| `render/enc-trial.mjs` | A `speed/render/` | one encoder trial (x265, x265 options, Mac hardware encoder `vt:`) on frames of a master: time, memory, size, PSNR | Mac: writes clips |
| `render/goclips.mjs` | A `speed/render/` | made the encoder-check test clips for the Go (`loops/out/speed-review/go-test-clips/`) with frame md5s | Mac: writes clips |
| `render/busiest.py` | A `speed/render/` | the window of frames with the most bytes | nothing |
| `render/stages.py` | A `speed/render/g1/` | stage times of one daily-job run, from its log | nothing |
| `render/topsample.sh` | A `loops/` | memory of Chrome, ffmpeg and the loop maker every 3 s during a render | writes a text file |
| `sheets/video-sheet.mjs` | A `cat-tap/sheet.mjs` | contact sheet from a video: crop, view, grid, labels | writes a png |
| `sheets/quilt-png-sheet.mjs` | A `weather/sheet.mjs` | one view of several quilt pngs on one sheet | writes a png |
| `sheets/check-sheet.mjs` | B `wx5/sheet.mjs` | views 0, 33, 65 of chosen frames of a quilt video | writes a png |
| `sheets/views-66.sh` | B `wx5/views.sh` | views 0, 33, 65 side by side from a 66-view quilt | writes a png |
| `sheets/views-48.sh` | A `cat-tap/views.sh` | views 24, 0, 47, lower half, from a 48-view quilt | writes pngs |
| `sheets/unweave.mjs` | B `ghost/` | un-weaves an interlaced picture into what one view sees (colour comparisons only; `reports/speed-review/workflow-and-scenes.md`) | writes pngs |
| `cat/raster.ts`, `snap.dev.ts`, `diag.dev.ts`, `field.dev.ts`, `weights.dev.ts`, `vitest.dev.config.mts`, `run.sh` | A `cat-tap/dev/` | the cat's software rasteriser and diagnostics that proved the shoulder repair (1 Dec); `run.sh <name>` runs one through vitest | writes pngs |
| `show-sim/sim.test.ts`, `measure.test.ts`, `vitest.scratch.mjs` | A `show/node/` | the show's cat timeline in Node (timings, clearance to the projector and beam, loop closure) and the cat's reach at the side spots | nothing |
| `player-build/relabel.py` | B `h265b/` | turns a plain diff of two source trees into a patch with a/ b/ paths | nothing |
| `player-build/asan.sh` | B `h265b/` | runs `hevc_check_test` under AddressSanitizer and UBSan in the build container | nothing (container) |
| `player-build/vec-make.sh`, `hvcc2c.py` | B `h265b/vec/` | small H.265 clips and their hvcC boxes as C arrays (test vectors for `go-player/test/hevc_check_test.c`) | writes test files |
| `player-build/ctest-run.sh` | A `player4/ctest/run.sh` | inside the container: sidecar variants fed to `--prerender-item` | nothing (container) |
| `player-build/test-repeat-parse.sh` | A `player/` | on the Go: `"repeat"` values fed to the installed player's parser, nothing prepared | Go: /tmp |
| `home/logcheck.sh` | A `go-frame-on-go/` | counts warnings and setup-code-shaped strings in the helper's log without showing them. **Its path is the trial's** (`/home/lkg/data/go-frame-home/`, deleted); the installed log is `/var/lib/lkg/config/go-frame-home/helper.log` | Go: reads |
| `home/loaded.mjs` | A `go-frame-on-go/` | lists the packages the Go Frame helper loads (for the kit's module list) | nothing |
| `home/watch-install.sh` | A `go-frame-on-go/` | after a Go restart: service active, helper's memory and folder, log tail, show and screen state | Go: reads |

**Already in the project, left where they are:** `go-player/tools/framecheck-on-go.sh` and `framecheck-first-version.sh` (identical to B `h265b/togo/framecheck.sh` and `h265b/framecheck.sh`); `reports/speed-review/go-transfer-tools/` (`bench.py`, `gox.py`, `nl80211.py`, `overhead.py`, `swapmon.py`, `tx.py`); `weather-show/daily/lib/capped-socket.py` (identical to A `speed/check/capped-socket.py`).

**Left out, and why:**
- `A speed/render/g1/run-standin.mjs`: holds the home's coordinates (personal detail), and was a one-off.
- `A player/restart-go.sh`: restarts the Go with `systemctl reboot`; a restart is the owner's (`LESSONS.md`).
- Copies of other code: upstream Go sources (B `f5/src*`, B `h265b/ptest`, scratch `3475997d…/base`, `work`, `kernel-v6.18`, A `player4/tree`, A `og`, `og-src`), copies of project files (A `cat-tap/*.orig.ts`, `*.e2.ts`, B `bench/now/`, A `go-frame-on-go/stage1/`, A `spark-docs/`).
- One-off source edits already in git: A `speed/render/edit1-9.py`, `g1-edit-*.py`, B `h265b/edit_*.py`.
- One-off runs and swaps tied to a finished day: B `f5/swap*.sh`, `f5b/go-final.sh`, `go-interim.sh`, `go-measure.sh`, `go-hwcheck.sh`, `enc-crf.mjs`, `wx5/films*.sh`, `copy-go.sh` (covered by `push.sh`), A `speed/render/runs*.sh`, `trials1.sh`, `par.sh`, `views.sh`, `viewclips.mjs`, `seekcheck.sh`, summaries (`summ.py`, `runs.py`, `probe-summ.py`, `cmp.py`), A `speed/render/g1/run-job.sh`, `run-b.sh`, `quality.sh`, `sizes.sh`, A `speed/check/*`, A `loops/*.mjs` and `memtest*.sh` (early loop-maker probes), A `renders/run.sh`, A `weather/stills.sh` (older twin), A `show/kf.mjs`, A `player/check`-era helpers `worker-check.sh`, `prerender-c.sh` (writes the Go's real cache), A `stage0/watch-switches.sh` (older twin of `watch-plays.sh`), A `player4/phaseB/sample-ab.sh`, `snap-dmabuf.sh`, B `f5/waitquiet.mjs`, `chk.mjs`, `grabcmp.mjs`, `simgrab.mjs` (need the debug player build), B `f5b/cmp.js`, B `wx5-probe.mjs`, B `h265b/kf.mjs`, `kfw.sh`, `exp.sh`, `pairing.mjs`, `h265b/vec` outputs, A `go-frame-on-go/measure2.sh` and `survey.sh` (trial paths), A `inner.sh` (superseded by `homekit/go-frame/on-go/push.sh`), scratch `3475997d…/m.ts`, `sub.ts`.
- The other scratch folders (A `activity`, `passA-D`, `wave`, B `run1-3` and others) hold no scripts.

## What the next builder needs for Job 1 (checked this session)

- **Copy these two sections word for word** from today's `NEXT-SESSION.md`: "How the owner wants the work done" is lines 299 to 305, "Rules that must not be broken" lines 307 to 314. Check with `diff` against the original lines.
- **Facts confirmed for the new page:**
  - Last push to the Go: 4 Dec 08:24:39 EST, `hi=81 lo=69 cloudy` (`weather-show/daily/state/last-pushed.json` in the main checkout). The 05:00 run pushed `hi=82 lo=69 partly` in 643 s (before Group 1: 1,116 s). The "tools" builder may change what the Go plays today, so write "last pushed", not "the Go shows".
  - `ENABLED_WX` is clear, partly, cloudy, rain, storm; snow shows as cloudy (`weather-show/daily/lib/config.mjs`).
  - Group 1's four switches are in `SPEED` in the same file. The store key ignores Chrome's patch number since 4 Dec 08:15 (`loops/lib/store.mjs`).
  - Home tile: "Go Frame Direct", served by the Go (`go-frame-home.service`, `/var/lib/lkg/config/go-frame-home/`); the Mac's helper was uninstalled by the owner 4 Dec 09:34 (commits `8002c9b`, `268cab1`, `c774e79`).
  - Player 0005 (`6235bd95…`) permanent since 3 Dec about 13:17 (commit `2039b75`).
  - The live frame on the Mac: stopped since 30 Nov, according to the notes; **not checked today** (`./frame status` would tell, and no builder may run it).
  - The Go as the Mac's display under OpenGlass: still unproven (`PLAN-speed-leftovers.md`, last row; `PLAN-standalone-loops.md` test 10 never recorded as done).
- **Contradictions and stale text found:**
  - `go-player/README.md` still says 0005 is "not yet tried on the Go" and that the permanent player lacks 0005; the notes (3 Dec 13:18) say 0005 is permanent. The README is stale.
  - The 3 Dec 18:16 block says the scheduler halves the speed and proposes the `ProcessType` fix; the 4 Dec block and `LESSONS.md` correct it (only filming was slow; fix not prepared).
  - `reports/speed-review/proposed-STATE.md` gives "about 19 min" for the daily run (H.265 before Group 1) and archive name `notes/ARCHIVE-to-2026-12-03.md`; the brief wants `notes/archive/NEXT-SESSION-until-2026-12-04.md`.
  - Several old blocks are headed "Newest" (1 Dec 12:33, 1 Dec 11:46, 30 Nov, 28 Nov); only the 4 Dec block is.
  - The 30 Nov "DO NOT FORGET" faults: the shoulder tear was repaired and approved (1 Dec 11:46 block); whether the second fault ("artifacting in front of the cat") was the B-frame fault fixed on 1 Dec 14:25 is **not stated anywhere**. Mark it unconfirmed.
  - "What is running right now", "Confirmed by the owner tonight", "Open problems" describe 27 to 28 Nov; `held/show-1472-nobf/` and other `held/` folders named in 1 Dec blocks were deleted 3 Dec 14:35.
  - Waiting on the owner per the 3 Dec 18:16 block: the "small splat look trial" is not mentioned in `PLAN-speed-leftovers.md`; its status is unknown. The player's log (needs the owner's password) was still unread on 3 Dec 13:18; nothing newer.
- **A lesson for `LESSONS.md` (not added; builders may not edit it):** in a worktree-isolated builder, a long shell command that touches another worktree with `git -C`, or a long heredoc command, can be refused as "names git". Writing the file with the editor and running a script file works (4 Dec, this session; matches the 3 Dec entry on words containing "git").

## Exact next steps

1. Write `tools/kept/README.md` from the table above (one line per script; say "edit the paths first").
2. Job 1: create `notes/archive/NEXT-SESSION-until-2026-12-04.md` = one header line + today's `NEXT-SESSION.md` unchanged; rewrite `NEXT-SESSION.md` to about 5 KB (keep-it-short rule at the top; what works now; today's four plans; what waits on the owner; where to read more; the two sections copied word for word); `diff` the two sections; leave `CLAUDE.md` and `AGENTS.md` alone unless a pointer becomes wrong (they point to `NEXT-SESSION.md` and `LESSONS.md`, which keep their names).
3. Commit on this branch; never on `main`.
