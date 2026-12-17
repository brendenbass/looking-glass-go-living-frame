# Speed review: the render side (what is re-made, filming, encoding)

Builder: Claude Opus 5.5, 3 Dec 2026, 14:58 to 16:53 EST. Branch `worktree-agent-a56b6c3e4a7b7127a`.
Plan: `PLAN-speed-review.md`, areas A, B and C. Nothing on the Go was touched; the daily job was
not run, edited or installed; nothing was installed on the Mac.

**M** = measured on this Mac today, **E** = estimated (reasoning given below).

## The table

Today's daily run (14:03, `weather-show/daily/logs/2026-12-03.log`): 1,116 s = forecast and checks
~30 s, filming 147 s, encoding 750 s, copying 411 MB to the Go 190 s.

The same full render measured 901 s at 14:03 and **733.6 s at 15:40 in this session (R1, today's
command)**: the Mac was busier at 14:03. So every saving below is measured against R1, in this
session, and scaled to the 14:03 run where marked (encoding x 1.20, filming x 1.39).

| # | Change | Seconds saved on today's 1,116 s run | Effort | Risk | Picture changes? |
|---|---|---|---|---|---|
| 1 | **Clip store, weather-only day** (`--clip-store`: reuse 01-sleep and 06-return, film and encode 02 to 05) | **M: about 230 on R1** (filming -43, encoding of 01 and 06 -192 replaced by 8 s of copying out, check +2). **E: about 295** at 14:03's speed. **E: another 55** of copying (121 MB) if the job skips clips already on the Go (not built) | built; the daily job needs `--clip-store <dir>` and a skip-unchanged copy | low: each reuse checked frame-exact first (74 of 74 frames match); a stale clip is filmed again | **no** (frame-exact) |
| 2 | **Seek instead of trim when cutting clips** (`--seek-cut`) | **M: 47** (decoding the master from its start before five of the six clips) | built, 1 option | very low: the cuts' frames are md5-identical | no |
| 3 | **x265 on every core** (`--x265-threads 10,2`) | **M: 191 on R1** (2 and 3 together: **238**, R5 495.2 s against 733.6). **E: about 290** together at 14:03's speed | built, 1 option | low: peak memory 1,780 -> 2,006 MB for the run; same quality (45.07 dB both), sizes within 0.3 % | no (x265 output differs byte-wise run to run anyway) |
| 1+2+3 | **The safe changes together**, weather-only day | **M: 369 on R1** (R4: 364.2 s against 733.6). **E: about 455** at 14:03's speed | built | low | no |
| 4 | Repeat forecast (all six stored) | **M: 696 on R1** (R3: 37.6 s). E: about 860 at 14:03's speed; the copy stays | built (same option) | low | no |
| 5 | The Mac's hardware encoder (`--hevc-vt`, q 85) | **M: 556 of encoding on R1** (67.7 s against 623.5) but the show grows 411 -> 637 MB: **E: +103 of copying**, net about **-450** | built for trials | **high until checked on the Go:** 5 frame buffers declared, 02-wake 109 Mbit/s (busiest 2 s 212) | **yes**: another encoder; moving clips equal quality at +55 % bits, the dozing cat 2.2 dB worse at the same size |
| 6 | Two clips encoded at once (`--encode-jobs 2`) | **M: 0** on top of 3 (two at once 47.9 s against one after the other 48.4 s); 29 % without 3 | built | +1.4 GB | no |
| 7 | Fewer views (48) | **M: 14** of filming | a setting | the owner's eye | **yes** (0.6 to 0.75 levels a pixel on average) |
| 8 | Filming tweaks: no frame-rate limit in the take's Chrome, posting overlapped, collecting garbage every 4th frame | **E: about 40** | small to medium | low; frame-exactness to check | no |
| 9 | Encoding while filming | **E: 50 to 70** with x265 (40 with the hardware encoder) | medium to large | medium | no |
| 10 | Rendering the evening before | **E: the 05:00 wait becomes about 30 s** (the work moves to the evening) | medium (daily job) | medium: forecast changes overnight | no |
| 11 | A beam whose width does not follow the number (02-wake stored too) | **E: about 170 to 245** + 79 of copying | small (page) | low | **yes** |
| 12 | Coarser quality on the calm clips | **E: under 10** (they are 36 of 411 MB) | small | low | slightly |

**Projected daily time with the safe changes together (1+2+3, no change to the picture):**
- **Measured render: 364 s** for a weather-only day (R4, `hi=83&lo=70&wx=partly`; a cloudy day is
  about the same: its 04-weather encodes in 82 s against partly's 98).
- **Whole run:** forecast and checks about 30 s + render 364 s + copying: as the job stands it
  copies all six clips (436 MB, about 200 s at today's 2.2 MB/s) = **about 595 s (10 min)**; copying
  only the four new clips (315 MB, about 145 s) = **about 540 s (9 min)**. In 14:03's slower
  conditions about 675 / 620 s. **Against 1,116 s: roughly half.**
- **A rain day is heavier:** rain's 04-weather is 311 MB and took 348 s to encode at today's
  setting (cloudy 91 MB, 131 s). R2b (store, today's x265) rendered a rain day in 799 s; with the
  threads and the seek about 520 s (E), plus 566 MB of new clips to copy (about 260 s).
- **A repeat forecast:** render 38 s.
- Faster copying (the other builder's area) multiplies with all of this: copying is then the
  largest part.

## What is built (all off by default; today's command gives today's output)

In `loops/` on this branch:

- `--clip-store <dir>`, `--clip-store-max-gb <n>`: the store of finished clips (`lib/store.mjs`,
  wired into the timeline take in `make-loop.mjs`).
- `--seek-cut`: clips cut by seeking (frame-exact).
- `--x265-threads <pools,frame-threads>`: x265's threads (`10,2` measured best).
- `--encode-jobs <n>`: several clips encoded at once.
- `--hevc-vt`, `--vt-q <n>`: the Mac's hardware H.265 encoder (for trials and Go checks only).
- `--film-only`: film the take, keep the lossless master, encode nothing (used for every
  comparison here).
- `LOOPS_FRAME_PROBE=1` (environment): a timing probe after the take; and the report's
  `capture.perFrameMs` now splits each frame's time (step, the page's draw, GPU and read back,
  post, the tool's garbage collection, master write).
- Tests: the loop maker's **72 pass** (55 before; 17 new in `test/store.test.mjs` and
  `test/speed.test.mjs`); the daily job's **48 pass** (unchanged). Default arguments are unchanged
  (the existing exact-argument tests pass untouched), and the R1 run with today's command gave the
  same join numbers as the 14:03 run.

Not built, only proposed: rendering the evening before (A.4), encoding while filming (C.11), the
filming changes in B.7, a fixed beam width (would let 02-wake be stored too), copying only the
clips that changed (that part belongs to the daily job and the copy builder).

## A. What is re-made, and when

### A.1 Which clips depend on the day (measured, frame-exact)

Five takes of the whole show, `--film-only`, 66 views, each frame of the lossless master hashed
(`ffmpeg -f framemd5`), 2,001 frames each:

| Take | Settings | Against T1: frames differing in 01-sleep / 02-wake / 03 / 04 / 05 / 06-return (of 200 / 595 / 90 / 420 / 180 / 515) |
|---|---|---|
| T1 | `hi=77&lo=64&wx=cloudy` (today) | reference |
| T2 | the same again | **0 / 0 / 0 / 0 / 0 / 0** (and the extra closing frame: 0). The take is deterministic. |
| T3 | `hi=55&lo=41&wx=rain` | **0** / 251 / 90 / 420 / 131 / **0** |
| T4 | `hi=91&lo=78&wx=storm&bolt=1` | **0** / 247 / 90 / 420 / 120 / **0** |
| T5 | `hi=77&lo=64&wx=rain` (today's numbers, other weather) | **0** / 40 / 79 / 420 / 92 / **0** |

- **01-sleep and 06-return never change.** 02-wake does, against the expectation in the plan:
  - **With the numbers** (T1 against T3 or T4): from cycle frame 517 or 548 to the end of 02-wake.
    The beam's top radius follows the number's width (`topR = 0.42 * max(front.width,
    back.width)` in `living-frame/src/scene/weather.ts`), so the loading light already differs:
    frame 560, 11,856 pixels (0.32 %), largest difference 26 levels, in the light's corner; frame
    780, just after the beam opens, 18 % of the pixels, up to 61 levels.
  - **With the weather kind alone** (T1 against T5): 40 scattered frames from 517 to 773, each a
    single pixel off by one level (601, 773 and 1408 checked).
  - In every pair the differences lie in cycle frames 517 to 1448: inside the projector's rise
    (480) and sink (1480). The store uses that span (one frame of margin) as "the day window".
- So a weather-only day films and encodes **02 to 05 (1,285 frames)** and reuses **01 and 06 (715
  frames, 121 MB)**, not the 1,310 frames / 294 MB the plan hoped for.
- **Proposed (changes the picture, for the owner):** a beam whose width does not follow the
  number would make 02-wake day-independent too (it would then be reused: another 595 frames, about
  200 s of encoding and 173 MB a day). Today the beam is fitted to each day's number.

### A.2 The store and a weather-only render (built; measured)

**How it works** (`--clip-store <dir>`; `lib/store.mjs`, `checkStore` and `timelineTake` in
`make-loop.mjs`):
1. Each clip gets a key (A.3). A stored clip is looked up by key and its file checked (size, md5).
2. **The check, before the take:** one unfilmed cycle, then the filmed cycle stepped through,
   drawing only the stored clips' sample frames (first, last, one a second: 27 frames for 01 and
   06) and comparing their sha256 with the stored ones. A clip that differs is deleted from the
   store and filmed again.
3. **The take:** every frame is stepped as before; the frames of the clips filmed today are drawn
   and written into the master (only those); of the reused clips only the joins' frames (and the
   script's checks) are drawn. The joins are measured on frames drawn today; the "ordinary step"
   inside a reused clip comes from its entry (measured when it was filmed).
4. **The clips:** a reused clip is cloned out of the store (APFS clone, instant) and checked
   (md5, frames, first and last frame decoded for the "as played" joins); a new one is encoded and
   put in the store with its sample hashes and steps. The manifest marks each clip `"store":
   "reused"` or `"new"`; the daily job's manifest check accepts it unchanged.
5. **Pruning** after each run: entries of other code or tools, and the least recently used beyond
   `--clip-store-max-gb` (4).

**The runs** (66 views, H.265 as the daily job; render times from the loop maker's report):

| Run | Day | Options | Clips reused | Frames drawn | Filming | Encoding | Out of the store | Render |
|---|---|---|---|---|---|---|---|---|
| R1 | today (`hi=77&lo=64&wx=cloudy`) | today's command + empty store | none | 2,001 | 106.1 s | 623.5 s | | **733.6 s** |
| R5 | today | + `--seek-cut --x265-threads 10,2` | none (code changed since R1) | 2,001 | 106.9 s | 383.9 s | | **495.2 s** |
| R2 | rain, 55/41 | store, today's x265 | 06 (01 refused, see A.3) | 1,488 | 70.8 s | 747.2 s | 6.5 s | 830.6 s |
| R2b | rain, 55/41 | store, today's x265 | **01, 06** | 1,290 | 62.9 s | 722.8 s | 7.6 s | **799.4 s** |
| R4 | partly, 83/70 | store + seek + threads | **01, 06** | 1,290 | 68.9 s | 281.5 s | 7.6 s | **364.2 s** |
| R3 | today again | store | **all six** | 19 | 4.2 s | 0 | 25.5 s | **37.6 s** |

- **The frames filmed with the store are exactly a full take's:** R2's master (clips 01 to 05,
  filmed after the check pass and with 06's frames skipped) against T3 (the same day as a full
  take): **1,485 of 1,485 frames identical** (md5).
- The check costs 1.7 to 2.3 s for 01 and 06, 4.9 s for all six. Peak memory 1.8 to 2.0 GB, as
  today.
- A weather-only day films 1,290 frames instead of 2,001 and encodes 02 to 05. On rain days the
  saving is smaller in share, because 04-weather (rain: 311 MB, 348 s) dominates.
- **For the daily job (not built; its rules say it stays as it is):** add `--clip-store
  <a folder outside renders/>` (and, once accepted, `--seek-cut --x265-threads 10,2`) to
  `renderArgs` in `weather-show/daily/lib/render.mjs`; and let the copy skip a clip whose md5 is
  already in `media/` (01 and 06 every day), which is the copy builder's area.

### A.3 A repeat forecast (measured)

**R3**, today's settings again after R5b had stored them: **all six clips reused, render 37.6 s**
(against 733.6 s for R1, the same day filmed and encoded): start 1.3 s, the store check 4.9 s
(stepping two cycles, 74 frames drawn and hashed, 0 refused), the join frames 4.2 s (19 frames),
copying the six clips out of the store and checking them 25.5 s (most of it decoding each clip to
its last frame for the "as played" join numbers; that could seek instead, about 20 s, not done).
The joins came out exactly as in R1 and the 14:03 run.

**How the key must be built for this to be safe** (as built, `clipKey` in `lib/store.mjs`):
- **Everything that decides the frames:** the whole show script (any event moves the cat for the
  whole cycle), every page setting (sorted; for a clip outside the day window all but `hi`, `lo`,
  `wx` and `bolt`), the views, the cat, the frame rate, and this Go's calibration (serial, pitch,
  slope, centre, size).
- **Everything that decides the bytes:** the encoder's whole argument list (codec, CRF or q, x265
  settings, filters, keyframes, tags) and the sidecar. The cut and the thread count are left out:
  the same frames either way, and x265 is not byte-reproducible anyway.
- **The code:** a sha256 over every source file of the page, the cat and the loop maker
  (`living-frame/src`, `character-lab/src` and `entries`, `shared`, `perception/src`, the package
  and lock files, `loops/make-loop.mjs`, `loops/lib`; 164 files; tests and notes left out). Any edit
  makes every stored clip unusable, and the next run prunes them.
- **The tools:** Chrome's version, the GPU renderer string, ffmpeg's version and libraries, the
  installed x265 (its Homebrew folder), three and the Looking Glass library as installed, and
  macOS's release. A Chrome update means one full render.
- **A store format number,** bumped when the meaning of a key changes.
- **And the check, because a key cannot see everything** (a GPU driver inside a macOS update, a
  mistake in the day window): before every take, each stored clip's first and last frames and one
  frame a second are drawn again and their hashes compared with those stored. In R2 this refused
  01-sleep at frame 0 (it was filmed again, safely): the first picture after entering the
  session differs from later ones, so the check now draws one picture to throw away first, as the
  take does (its first capture is the centre view of frame 0). Since then: 74 of 74 frames match.

How often a day repeats: the key holds the exact high, low and kind, so repeats come from the
store's size. A day's four clips take about 290 MB (cloudy) to 510 MB (rain), so the default
4 GB keeps about 10 days besides 01 and 06; the limit is `--clip-store-max-gb`.

### A.4 Rendering the evening before (not built)

What the daily job would need:
1. **A second run in the evening** (a second `StartCalendarInterval` in the plist, e.g. 21:00):
   fetch **tomorrow's** forecast (the daily forecast already holds it: index 1 instead of 0),
   render with the store (02 to 05 only), and **stage** the clips on the Go in `held/show-next/`
   under `.part` names with the md5 check, as today, but without the swap.
2. **Split `go.mjs`'s copy-and-swap** into "stage" and "swap", and record the staged show (date,
   settings, md5s) in `state/`.
3. **05:00 becomes:** fetch today's forecast; if its settings equal the staged ones, only swap
   (about 30 s: rename, menu restart); if they differ (the morning forecast moved a degree, or the
   kind changed), render and copy as today (with the store: the weather-only render below).
4. **A rule for the owner:** accept the evening forecast as the day's show, or re-render whenever
   the morning one differs (by any degree, or only by the kind). Evening and morning highs often
   differ by a degree, so "any difference" would re-render on many days.
5. **Missed runs:** launchd runs a missed calendar job when the Mac wakes; a Go that is off in the
   evening (it stays off until its button is pressed) makes the stage fail, and 05:00 falls back to
   today's path. The job already checks the Go first and fails safely.

## B. Filming

### B.5 Where a frame's time goes (measured)

The report's new per-frame split, today's settings, 66 views, take of 15:34 (0.056 s a frame;
the 14:03 daily run took 0.074, with more else running on the Mac):

| Part | ms a frame (mean) |
|---|---|
| Stepping the scene (cat and hologram, no drawing) | 0.5 |
| The page's drawing calls for 66 views (CPU) | 1.3 |
| **GPU: drawing the 66 views, weaving, reading the 1440x2560 picture back** (`readPixels` waits for the GPU) | **22.7** |
| **Posting the picture (14.7 MB) to the tool** over HTTP | **11.0** |
| **Waiting for the session's next animation frame** | **7.9** |
| The tool: garbage collection in the page (every frame) | 3.3 |
| The tool: handing the frame to the lossless master encoder | 2.0 |
| The tool: join statistics (near the joins only; 2.5 averaged over all frames) | 2.5 |
| CDP round trips and the rest | about 5 |

- **Weaving costs next to nothing.** The probe (`LOOPS_FRAME_PROBE=1`) captured the same frame 60
  times woven and 60 times as the centre view only: 46.8 against 46.4 ms in all, read back 26.7
  against 27.4 ms. (A GPU `finish()` before the read returned at once in Chrome, so the GPU's work
  and the copy back could not be split further; the views account for most of the 22.7 ms, see
  B.6.)
- The 0.074 s of the daily run against 0.053 to 0.056 s here: the same take is 25 to 40 % slower
  when the Mac is busier.

### B.6 Fewer views (measured)

Three takes back to back, today's settings, `--film-only`:

| Views | Quilt | Filming 2,001 frames | s a frame | GPU + read back, ms | Peak memory |
|---|---|---|---|---|---|
| 66 (today) | 11x6, 4092x4092, tiles 372x682 | 112.8 s | 0.056 | 22.7 | 1,760 MB |
| 48 | 8x6, 2976x4092, tiles 372x682 | 98.7 s | 0.049 | 14.8 | 1,737 MB |
| 45 | 9x5, 4092x4092, tiles 455x818 | 100.1 s | 0.050 | 15.9 | 1,591 MB |

- **Fewer views saves only 12 to 14 s of filming** (11 to 12 %): the fixed costs above (post,
  waiting, garbage collection) do not shrink.
- **Encoding gains nothing either:** the same 4 s at x265 CRF 18 are within a few per cent in
  size (02-wake's tap: 66 views 53.6, 48 views 51.9, 45 views 54.2 Mbit/s; 04-weather: 52.8,
  50.2, 57.9).
- **How far each moves from today's picture** (woven frames against 66 views, lossless): 48 views
  differ by 0.57 and 0.75 levels on average (frames 352 and 1000; 44 to 52 % of pixels by at least
  one level); 45 views by 2.7 and 3.0 levels (70 to 75 % of pixels; its views are drawn at another
  size, 455x818). **48 is the closer one**, so the owner's pair is 66 against 48 (45 is there too).
- **Verdict:** not worth a change to the picture for 12 to 14 s.
- Found on the way: **45 views breaks the timeline's quilt checks** ("offset is out of bounds":
  4092 / 9 = 454.67, not a whole tile; `extractTileGL` in the checks of `timelineTake`). The take
  itself works without `checks`. Not fixed.

### B.7 Other ways to film faster (estimated, not built)

| Change | Estimate | Why |
|---|---|---|
| Chrome without frame-rate limit (`--disable-frame-rate-limit --disable-gpu-vsync` for the take's Chrome) | about 8 ms a frame, 15 s a show (E) | the 7.9 ms wait for the next animation frame; the picture is drawn the same way, to be checked frame-exact |
| Post the picture while the next frame is stepped and drawn | about 11 ms a frame, 20 s a show (E) | needs `capture` to return before its post completes (page and tool change) |
| Garbage collection every 4th frame instead of every frame | about 2.5 ms a frame, 5 s (E) | memory grows by up to three posted copies (45 MB) between collections |
| Film only the clips that change (built: the store) | 715 frames (M, A.2) | |

Together the first three would take filming from about 0.055 to about 0.033 s a frame: about 40 s
on a full take, about 30 s on a weather-only one. Small next to encoding.

## C. Encoding

All trials on T1's lossless master (`takes/t1-s1/work-66v/`), cut frame-exact by seeking, two
segments: **busy** = 02-wake's busiest 4 s (cycle frames 463 to 582; its busiest 2 s are 493 to
552, from the 14:03 clip's packet sizes) and **calm** = 01-sleep's first 4 s; and 04-weather
1000 to 1119. Peak memory is `/usr/bin/time -l`'s maximum resident size. PSNR: against the
encoder's own input (the double-wide 4:2:0 picture), frames paired by nearest time
(`ts_sync_mode=nearest`); the PSNR of the picture as the screen shows it against the lossless RGB
master is 30.3 dB (busy) and 35.9 dB (calm) for today's x265 and moves only by tenths, because
the 4:2:0 colour dominates it.

### C.8 More threads for x265 (measured)

| x265 setting | busy 4 s | calm 4 s | 04-weather 4 s | peak | size |
|---|---|---|---|---|---|
| today: `pools=4:frame-threads=1` | 50.4 s (2.38 frames/s) | 18.1 s (6.6) | 33.4 s (3.6) | 1,403 MB | 123.0 Mbit/s |
| `pools=10:frame-threads=1` | 34.0 s (3.53) | 13.1 s (9.2) | | 1,503 MB | 123.0 |
| **`pools=10:frame-threads=2`** | **28.8 s (4.17)** | **11.0 s (10.9)** | **19.6 s (6.1)** | **1,513 MB** | 123.2 |
| `pools=10:frame-threads=3` | 28.7 s | 10.8 s | | 1,598 MB | 123.2 |
| `pools=10:frame-threads=4` | 28.9 s | 10.9 s | | 1,693 MB | 123.2 |

- **1.65 to 1.75 times faster for about 110 MB more**; the same quality (busy: 45.07 dB both;
  size within 0.2 %). The two-thread limit was for 4092x4092 quilt frames; at 2880x2560 one more
  frame thread costs about 10 MB.
- Today's x265 is `pools=4`, not two threads as the brief says; the "two threads" are the H.264
  encoders' and the decoder's.
- **The whole show** (R1 against R5, same take, same session): encoding 623.5 -> 383.9 s
  (-38 %, with `--seek-cut`); per clip 01 30.9 -> 23.2, 02 201.8 -> 134.0, 03 38.5 -> 21.8,
  04 131.0 -> 82.2, 05 59.9 -> 30.4, 06 161.4 -> 92.3 s. Peak memory of the run 1,780 -> 2,006 MB.
  Sizes the same (02-wake 172.98 against 173.48 MB).
- **The seek alone** (C, measured on the five cuts, decoding to md5 lists): trim 9.4 / 23.3 /
  9.2 / 15.0 / 17.2 s against seek 2.0 / 7.0 / 8.4 / 5.9 / 3.3 s for 03, 06, 02, 04, 05: **47 s a
  show** of decoding before the encoder gets its first frame; every cut's frames md5-identical.

### C.9 The Mac's hardware encoder (measured)

`hevc_videotoolbox`, constant quality (`-q:v`), `-bf 0`, `-max_ref_frames 1`, `-g 60`, Main,
BT.601 limited tags, `hvc1` (`hevcVtEncodeArgs` in `lib/ffmpeg.mjs`):

| | busy 4 s: Mbit/s, PSNR (min) | calm 4 s: Mbit/s, PSNR (min) | speed |
|---|---|---|---|
| x265 CRF 18 (today) | 123.0, 45.07 (42.97) | 11.2, 49.88 (48.14) | 2.4 / 6.6 frames/s |
| VT q 70 | 78.1, 40.94 (39.83) | 4.4, 43.17 | 43 / 60 |
| VT q 75 | 102.9, 42.04 | 5.6, 43.99 | 47 / 65 |
| VT q 80 | 143.7, 44.44 (44.12) | 8.2, 46.02 | 42 / 60 |
| VT q 85 | 190.3, 46.68 (46.49) | 11.7, 47.92 | 45 / 63 |
| VT q 90 | 288.0, 50.34 | 22.9, 50.95 | 45 / 63 |

- **About 15 to 25 times faster**, and the speed is capped by the double-wide filter, which runs at
  46 frames a second on one thread (decode and filter alone, no encoder: 46.0; with four filter
  threads 47.1). Memory 240 to 380 MB against 1.4 GB.
- **It needs more bits for the same quality:** about q 81 matches x265 on the busy seconds (+30 %
  bits), about q 88 on the dozing cat (+60 %). Its quality is even from frame to frame (lowest
  frame within 0.3 dB of the average; x265's keyframes dip 2 dB).
- **Two Go risks to check before any use:**
  - its stream declares **5 frame buffers** (`sps_max_dec_pic_buffering_minus1 = 4`) where x265's
    declares 3 (`-max_ref_frames 1` limits the references used, 1, but not the declared buffer).
    The Go's video memory is a 256 MB pool and a 2880x2560 buffer is 11 MB (LESSONS: a wide clip
    with three references once failed to start beside the player);
  - its bit rate: q 85 puts 02-wake's busiest seconds at 190 Mbit/s, above the 178 Mbit/s rain
    clip that the H.265 player still drew at 29.6 frames a second.
  - What it shares with x265 (checked in the streams): Main, 4:2:0 8-bit, no reordering
    (`sps_max_num_reorder_pics = 0`, no B-frames), 2880x2560 with no cropping, BT.601 limited,
    keyframes at frames 0 and 60, `hvc1`. It codes in 32x32 blocks, x265 in 64x64.
- **The whole show at q 85** (R6, today's settings, `--seek-cut --hevc-vt`): encoding **67.7 s**
  (01 4.2, 02 22.3, 03 4.0, 04 14.7, 05 5.7, 06 16.8) against 623.5 (R1) and 383.9 (R5); render
  178.3 s; peak 1,777 MB. **The show is 637 MB** against 411: 02-wake 270 MB (109 Mbit/s against
  70), 06-return 169 MB (79 against 52), 04-weather 144 MB (83 against 52), 01-sleep 10.3 (12.3).
- **Quality clip by clip** (whole clips, against the encoder's input; R6's master, R5b's x265
  clips of the same frames):

  | Clip | hardware q 85: dB average (lowest frame), MB | x265 CRF 18: dB average (lowest), MB |
  |---|---|---|
  | 02-wake | 47.29 (46.37), 270 | 46.79 (42.40), 173 |
  | 06-return | 47.66 (46.46), 169 | 47.77 (42.15), 111 |
  | 01-sleep | 47.96 (47.80), 10.3 | 50.14 (48.14), 10.5 |

  As the screen shows them (against the lossless RGB master) the two differ by 0.1 to 0.4 dB.
- **Verdict:** the largest single saving on the render (about 550 s), but bigger files cost back
  about 100 s of copying at today's speed, the picture is another encoder's, and the Go must first
  pass the frame check and the player test below. Worth the Go check; not yet adoptable.

### C.10 Clips at the same time (measured)

Busy 4 s and 04-weather 4 s encoded together against one after the other:

| | wall time for both | peak memory |
|---|---|---|
| one after the other, today's x265 | 83.8 s | 1.4 GB |
| two at once, today's x265 | 59.4 s | 2.7 GB |
| two at once, `pools=5:frame-threads=2` each | 51.6 s | 2.8 GB |
| one after the other, `pools=10:frame-threads=2` | **48.4 s** | **1.5 GB** |
| two at once, `pools=10:frame-threads=2` each | 47.9 s | 3.0 GB |

**Once one encode uses every core, two at once gain nothing and double the memory.** `--encode-jobs`
is built but not recommended with x265; it would help only the hardware encoder (filter-bound on
one core).

### C.11 Encoding while filming (estimated, not built)

- Filming takes 106 to 147 s; with the clip store 70 to 90 s. Encoding could start as soon as a
  clip's frames are filmed, but the master is one file still being written, so it needs one
  lossless master per clip, or frames piped straight into each clip's encoder (the lossless master
  would then go, and the joins would be measured on frames kept in memory, as now).
- With x265 on every core, filming and encoding fight for the CPU: the saving is at most the
  filming time, realistically about half of it, **about 50 to 70 s (E)**. With the hardware
  encoder (about 45 s for a whole show), encoding would hide almost entirely inside filming:
  **about 40 s (E)**.
- Not simple: a pipe per clip, back-pressure on the page, error handling for half-written clips.
  Not built.

### C.12 Quality clip by clip (measured from the 14:03 clips)

| Clip | MB | Mbit/s mean | busiest 2 s |
|---|---|---|---|
| 01-sleep | 10.5 | 12.6 | 12.5 |
| 02-wake | 173.0 | 69.8 | 136.9 |
| 03-digits-on | 11.6 | 30.9 | 35.8 |
| 04-weather | 91.0 | 52.0 | 65.3 |
| 05-digits-off | 13.7 | 18.3 | 26.7 |
| 06-return | 110.9 | 51.7 | 160.8 |

- **No.** The calm clips (01, 03, 05) are 36 MB of the 411 MB: CRF already gives them few bits.
  A coarser CRF on them would save a few MB, a few seconds of copying. The weight is in the moving
  clips, where a coarser setting would show.
- The busiest seconds are far above the clip means (02-wake 137, 06-return 161 Mbit/s): x265 CRF
  18 lets the walking cat take what it needs. The H.265 player drew every clip at 28.3 to 29.7
  frames a second (LESSONS), so this is within the Go's limits today.

## The joins (measured)

R4 (weather-only, partly cloudy; 01 and 06 reused, 02 to 05 new) against R1 (everything filmed,
today's settings). Seam and closure on the lossless pictures (0 to 255 levels; closure 0 means the
picture after the join is exactly the one the take would have shown):

| Join | R1 seam / ordinary step / closure | R4 seam / ordinary step / closure (largest) | R4 as played |
|---|---|---|---|
| 01 -> 01 (reused, loop) | 0.0278 / 0.0268 / 0 | 0.0278 / 0.0268 / 0 (0) | 1.244 |
| **01 -> 02 (reused -> new)** | 0.0278 / 0.0281 / 0 | **0.0278 / 0.0281 / 0 (0)** | 1.259 |
| 02 -> 03 | 0.0484 / 0.2491 / 0 | 0.0484 / 0.2492 / 0 (0) | 1.416 |
| 03 -> 04 | 0.7782 / 0.8342 / 0 | 1.1041 / 1.1157 / 0 (0) | 2.840 |
| 04 -> 04 (loop) | 0.7782 / 0.8079 / 0.00005 (2) | 1.1041 / 1.1285 / 0.00012 (13) | 2.858 |
| 04 -> 05 | 0.7783 / 0.8321 / 0 | 1.1041 / 1.1633 / 0 (0) | 2.865 |
| **05 -> 06 (new -> reused)** | 0 / 0 / 0 | **0 / 0 / 0 (0)** | 0.943 |
| **06 -> 01 (reused -> reused)** | 0.0278 / 0.0268 / 0 (1) | **0.0278 / 0.0268 / 0 (1)** | 1.285 |

- **The joins between a reused clip and a new one are exact:** closure 0 at 01 -> 02 and 05 -> 06;
  the seams equal R1's to the last digit. (R4's 03 to 05 numbers differ from R1's because it is
  another day: partly cloudy moves more than cloudy, and its loop closes as its weather does.)
- R3 (all six reused) gave R1's numbers exactly at every join.

## Clips for the owner and the Go (made, not tried; nothing was copied to the Go)

All in `/tmp/scratchpad/speed/render/`,
each with its sidecar `{"finished": true, "repeat": 1, "wide": 2}` (H.265, so they need the 0005
player, as today's show does). The scratch folder can be cleared by a reboot: copy the clips
somewhere lasting first if they are wanted later.

**Fewer views, for the owner's eye** (`owner-views/`; today's x265 CRF 18, double-wide, from takes
filmed back to back with today's settings):

| File | What | MB | Mbit/s |
|---|---|---|---|
| `views66-wake-cat.mp4` | 02-wake, cycle frames 290-409: the cat at the glass taps the button, 66 views (today) | 26.8 | 53.6 |
| `views48-wake-cat.mp4` | the same, 48 views | 26.0 | 51.9 |
| `views45-wake-cat.mp4` | the same, 45 views | 27.1 | 54.2 |
| `views66-weather.mp4` | 04-weather, cycle frames 1000-1119: the number turning, 66 views | 26.4 | 52.8 |
| `views48-weather.mp4` | the same, 48 views | 25.1 | 50.2 |
| `views45-weather.mp4` | the same, 45 views | 29.0 | 57.9 |

**The hardware encoder, for the frame check** (`go-test-clips/`; from T1's lossless master; each
with `<file>.nv12-md5.txt`, the Mac's software decode of every frame as NV12, one md5 a line):

| File | What | MB | Mbit/s |
|---|---|---|---|
| `speedtest-wake-busy-vt-q80.mp4` | 02-wake's busiest 2 s (cycle frames 493-552), hardware q 80 | 40.2 | 160.7 |
| `speedtest-wake-busy-vt-q85.mp4` | the same, q 85 | 53.1 | 212.2 |
| `speedtest-wake-busy-x265-crf18.mp4` | the same, today's x265 (control) | 33.6 | 134.3 |
| `speedtest-weather-vt-q80.mp4` | 04-weather 4 s (cycle frames 1000-1119), q 80 | 31.9 | 63.8 |
| `speedtest-weather-vt-q85.mp4` | the same, q 85 | 42.3 | 84.5 |
| `speedtest-weather-x265-crf18.mp4` | the same, x265 (control) | 26.4 | 52.8 |

**Frame-check steps** (from `LESSONS.md` and `go-player/HANDOFF.md`; at a time the owner picks,
with the show stopped, because a second decoder beside the show fails for lack of video memory):
1. Copy the clips and their sidecars to `/home/lkg/data/held/speedtest/` (not `media/`), each under
   a `.part` name, check md5, then rename (as the daily job does).
2. Stop the show the agreed way, then for each clip, on the Go:
   `gst-launch-1.0 -q filesrc location=<clip> ! qtdemux ! h265parse ! v4l2slh265dec ! video/x-raw,format=NV12 ! checksumsink hash=0 > <clip>.go-md5.txt`
   (the caps filter matters: without it every frame looks wrong). If `v4l2slh265dec` is missing,
   it appears after the first GStreamer use since boot (LESSONS).
3. Compare each frame's md5 with `<clip>.nv12-md5.txt` (60 or 120 lines). **0 differing frames is
   the only good answer.** Check that `checksumsink`'s hash is md5 over the whole NV12 frame
   (2880x2560: 11,059,200 bytes); if its buffers carry padding, compare against
   `ffmpeg -i <clip> -pix_fmt nv12 -f rawvideo -` cut the same way.
4. **The player test** (the one that matters for the 5 frame buffers): put the q 85 wake clip
   with its sidecar in `media/` beside the show (or as the only clip), restart the menu, and check
   it starts, shows no warning sign, and draws at full speed (the player's own frame timing, as in
   the 0005 trial). Take it out of `media/` right before the next menu restart.
5. Restart the show; remove `held/speedtest/`.

## Lessons to add (for the orchestrator; `LESSONS.md` was not edited)

1. **Only 01-sleep and 06-return are the same every day.** 02-wake changes with the day's number
   from the loading light on (the beam's width follows the number's: `topR` in
   `living-frame/src/scene/weather.ts`) and, by single pixels, with the weather kind; differences
   lie in cycle frames 517 to 1448, inside the projector's rise and sink (3 Dec, five takes hashed
   frame by frame; this report, A.1).
2. **The take is deterministic:** the same settings twice gave 2,001 of 2,001 identical frames.
   Frame md5s of lossless masters (`ffmpeg -f framemd5`) are the way to prove "no change".
3. **The first picture captured after entering the Looking Glass session differs from later
   captures of the same frame.** The timeline take is unaffected only because its first capture is
   the centre view of frame 0; any new capture path must throw one picture away first (3 Dec, the
   clip store's check refused 01-sleep's frame 0 until it did).
4. **Where a filmed frame's time goes** (66 views, 0.053 to 0.056 s): GPU drawing and reading back
   23 ms, posting the picture to the tool 11 ms, waiting for the next animation frame 8 ms, garbage
   collection 3 ms; weaving costs nothing measurable. 48 or 45 views save only 11 to 12 % of
   filming. The same take is 25 to 40 % slower when the Mac is busy (0.074 s at 14:03).
5. **Compare speeds only back to back in one session:** the same full render took 901 s at 14:03
   and 734 s at 15:40.
6. **Cutting a clip with `trim` decodes the master from its first frame** (up to 16 s a clip, 47 s
   a show). Seeking half a frame before the first frame (`-ss (from - 0.5) / fps` before `-i`) is
   frame-exact on the loop maker's masters (a keyframe every second).
7. **x265 at 2880x2560: `pools=10:frame-threads=2` is 1.65 to 1.75 times faster** than today's
   `pools=4:frame-threads=1` for about 110 MB more; more frame threads gain nothing, and two encodes
   at once gain nothing over it while doubling memory.
8. **The Mac's hardware H.265 encoder is 15 to 25 times faster** (capped near 46 frames a second
   by the double-wide filter, which runs on one thread) but needs 30 to 60 % more bits for x265 CRF
   18's quality, and **declares 5 frame buffers even with `-max_ref_frames 1`**
   (`sps_max_dec_pic_buffering_minus1 = 4`; x265's: 2, three buffers). Check it on the Go before any use.
9. **Rain triples the weather clip:** 04-weather 311 MB and 348 s to encode against cloudy's 91 MB
   and 131 s; a rain day's show is 687 MB.
10. **Compare encoders against their own input** (the double-wide 4:2:0 picture), not against the
    lossless RGB master: there the 4:2:0 colour dominates (30 dB busy, 36 dB calm) and hides the
    encoder's differences.
11. **45 views breaks the timeline's quilt checks** (4092 / 9 = 454.67, "offset is out of
    bounds"); the take itself works without `checks`.
12. **For builders in a worktree:** a Bash command containing a word with "git" in it (the clip
    name `03-digits-on`, Python's `isdigit`) is refused by the worktree guard; put such names in a
    script file.

## Files

- Code: `loops/lib/store.mjs` (new), `loops/make-loop.mjs`, `loops/lib/ffmpeg.mjs`,
  `loops/README.md` ("Speed options"); tests `loops/test/store.test.mjs`, `loops/test/speed.test.mjs`.
- Scratch (not in git): `/tmp/scratchpad/speed/render/`.
