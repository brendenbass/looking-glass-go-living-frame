# Loop maker

Makes short looping videos of the cat for the Looking Glass Go to play on its own, without the
Mac. The Mac draws the same scene the living frame shows, one picture at a time, and saves it as
video files the Go can take.

It does not touch the running frame: it starts its own copy of the page in an invisible Chrome,
and stops it again when it is done.

## Make a loop

From the project folder, in Terminal:

```sh
node loops/make-loop.mjs --name cat-calm --seconds 10 --fps 30 --views 66 --interlaced
node loops/make-loop.mjs --name cat-calm --seconds 10 --fps 30 --views 48
```

A run takes about seven minutes with `--interlaced` at 66 views and four minutes at 48 views. It
keeps its memory to about 2.5 GB at most (all its processes together; measured, and written into
the report each time). The Mac's fan and the hologram (if it is on the Go at the time) will
notice: let it finish before judging the hologram's smoothness.

What it does, in order:

1. Starts its own page server and an invisible Chrome (both stopped at the end, even after an error).
2. Finds where the loop closes best: the cat sits still for a couple of seconds, waves a paw, and
   settles again. The cat breathes about every 4.2 seconds and does small things of its own
   (blinks, ear flicks), so the loop's length is chosen near what you asked for, where the last
   picture leads back into the first most naturally. For `--seconds 10` it allows 8 to 12.5
   seconds, and today's cat closes best at 8.3 seconds (two breaths). Add `--exact` for exactly
   the length you ask (the end then fades into the start).
3. Draws every frame, all 66 (or 48) views, and with `--interlaced` also the picture exactly as the
   Go's screen shows it.
4. Measures the jump from the last frame back to the first. If it would show, the last half second
   fades into the start (`--crossfade off` never fades, `on` always does).
5. Makes the files below and a report with every number.

Everything goes into `loops/out/<name>/` (not kept in git).

## What you get

For `--name cat-calm --views 66`:

| File | What it is |
|---|---|
| `cat-calm-h264_qs11x6a0.5625.mp4` | The loop as a quilt video (all 66 views in an 11 x 6 grid), H.264. |
| `cat-calm-h265_qs11x6a0.5625.mp4` | The same, H.265 (smaller; the Go decodes it in software). |
| `….mp4.json` beside each | The note the Go's player needs to know it is a quilt video: `"movie": true` and the grid (`viewX` 11, `viewY` 6, `viewTotal` 66, `aspect` 0.5625). Keep it next to its video, with the same name plus `.json`. |
| `cat-calm-frame0_qs11x6a0.5625.png` (+ `.png.json`) | The loop's first frame as a quilt picture. |
| `cat-calm-66v-contact-sheet.png` | For you to look at: the middle view, one picture a second, labelled. |
| `cat-calm-66v-report.json`, `cat-calm-66v-run.log` | The numbers and the run's log. |

With `--interlaced`, also (made from the 66-view picture, for this Go's calibration):

| File | What it is |
|---|---|
| `cat-calm-interlaced-66v-1440x2560.mp4` | The picture exactly as the Go's screen shows it, 1440 x 2560, H.264. **The best candidate**: the Go plays it straight through its video hardware, pixel for pixel, with no preparation step. It must have **no** `.json` beside it. |
| `cat-calm-interlaced-66v-1440x2560-hq.mp4` | The same at a much higher quality setting, to compare on the Go. |
| `cat-calm-interlaced-66v-1440x2560-444-reference.mp4` | Full colour detail (4:4:4). **For the Mac only**: the Go's video hardware cannot play it. |
| `cat-calm-interlaced-66v-1440x2560-frame0.png` | The first frame as a full-colour still, the reference for judging how much the video's colour loses. |

Every file the Go decodes in hardware (these interlaced files, the `-go-1472x2560` file and the show's clips) is encoded without B-frames (`-bf 0`), because the Go's hardware decoder mis-decodes them (square blocks and specks until the next keyframe; measured 1 Dec 2026, `NO_B_FRAMES` in `lib/ffmpeg.mjs`).

The `_qs11x6a0.5625` part of a name is Looking Glass's usual way of saying "11 x 6 quilt, views
0.5625 as wide as tall". The Go's player ignores it and reads the `.json` instead; Looking Glass's
own apps read the name.

## Options

`--name`, `--seconds`, `--fps`, `--views 66|48`, `--interlaced`, `--action paw_wave` (any of the
cat's actions), `--cat ember`, `--exact`, `--length-range 0.8,1.25`, `--still-before 1.5,3.5`,
`--crossfade auto|on|off`, `--fade-seconds 0.5`, `--plan A,s,n` (repeat a loop exactly: the action
frame, first frame and length, from a report), `--port 5191` (the page server's port; 5173, 5174,
5175, 5180 and 8787 are refused), `--out`, `--keep-masters` (keep the large lossless working
files), `--no-psnr`, `--no-live-status`, `--no-wide`, `--wide-crf <n>`, `--hevc` and `--hevc-crf <n>`
(below).
`node loops/make-loop.mjs --help` lists them.

**The tap (weather show, step 2).** `--action tap` plays ember's offline-only gesture: the sitting
cat looks down at a button on the floor beside its right paw, presses it, holds, puts the paw back
and looks up (3.6 s). It is not one of the contract's actions, so the live frame and the director
cannot ask for it. `--page button=1` shows the button (offline only), which glows brighter while the
paw is on it. With `--still`, `--plan A,s,1` may put the action before the frame (A <= s), to show
any moment of it:

```sh
node loops/make-loop.mjs --name cat-tap --views 48 --action tap --seconds 8 --interlaced \
  --codecs h264 --page button=1 --no-psnr --no-live-status
node loops/make-loop.mjs --name tap-press --views 48 --action tap --still --plan 40,94,1 \
  --page button=1 --no-psnr --no-live-status
```

## The weather show (step 3): the whole show as one take

```sh
node loops/make-loop.mjs --name weather-show --views 66 --timeline weather-show/show-timeline.json \
  --no-psnr --no-live-status --work-dir <an existing folder>
```

`--timeline` films the script's show cycle (`weather-show/show-timeline.json`: the cat's plays,
the hologram's windows and the clips, all in frames of one cycle) as one continuous take on one
clock, and cuts it into its clips:

1. **Unfilmed cycles first** (`prerollCycles`): the cat and the hologram are stepped through whole
   cycles without drawing, so the filmed cycle begins with the cat exactly as a cycle ends it (home,
   asleep, the same breath). Then the filmed cycle, and one frame more to measure how it closes.
2. **Only the finished picture** (the page's interlaced canvas for this Go) is captured, into one
   lossless master; about 0.05 s a frame at 48 views. At the joins the centre view is captured too
   (for the contact sheet), and at the script's `checks` the whole quilt once (views 0, centre, last).
3. **The cat** gets its show settings (home, doze rhythm, hop-out depth: ember's offline-only
   `setShow`) and its plays at their frames; a play with `afterIdle` waits until the cat has
   reported `idle` that many frames in a row (it curls up only once it is home).
4. **The hologram** reads the script's `hologram` part itself (`living-frame/src/scene/showTimeline.ts`).
5. **The clips** are cut from the master at the script's frames and encoded as finished double-wide
   H.264 clips (below), each with `{"finished": true, "repeat": N, "wide": 2}`; with `--no-wide`,
   as 1472-wide clips (as `--interlaced`'s `-go-1472x2560` file) with `{"finished": true, "repeat": N}`.

Outputs in `loops/out/<name>/`: `01-sleep.mp4` … `06-return.mp4` with their `.mp4.json`,
`<name>-joins-centre.png` (every join: the last frame, then the frame shown after it, centre view;
labels: clips, filmed frame), `<name>-checks-views.png`, `<name>-manifest.json` (lengths, repeats,
checksums, the joins' numbers) and the report. `--page "hi=80&lo=60&wx=rain"` changes the day's
settings on top of the script's.

## Double-wide clips (the default since 1 Dec 2026; `--no-wide` for 1472)

With `--timeline` or `--interlaced`, the Go's finished clips are **2880 x 2560**: the
woven picture with every column written twice, so the video's halved colour (4:2:0) is still one
colour sample per screen column. That stops most of the colour smearing between views (ghost
copies, coloured fringes); the owner compared the same clip both ways on the Go and chose this one
("73 better", 1 Dec 2026). They are made from the take's lossless master only (a lossy source such
as `-444-reference.mp4` is refused): luma columns doubled, colour at full width with rows averaged
in pairs, H.264 High 4:2:0, no B-frames, **one** reference frame (the Go's video memory), a keyframe
every 2 s, BT.601 limited, sidecar `{"finished": true, "repeat": N, "wide": 2}`. `--wide-crf`
sets the quality (default 17, `WIDE_CRF` in `lib/ffmpeg.mjs`: the best quality whose busiest clip
still showed at least 29.0 frames a second on the Go; CRF 14 showed 28.65). At CRF 17 the show is
434 MB, against 343 MB for the 1472-wide clips (CRF 14); 02-wake runs at 71 Mbit/s.

```sh
node loops/make-loop.mjs --name weather-show --views 66 --timeline weather-show/show-timeline.json \
  --no-psnr --no-live-status
```

**Which to use:** double-wide needs the go-player 0003 build (`go-player/`, `ec0486b9…`), which
the owner installed permanently on the Go on 1 Dec 2026 at 15:44 EST. The owner watched the whole
show double-wide and kept it: "It feels nicer, so I say we stick with that." Use `--no-wide` only
for a Go without 0003 (its 0002 build draws a wide clip wrongly: centre-cropped, black between
clips). `--wide` is still accepted and changes nothing.

## H.265 clips (`--hevc`, off by default; needs go-player 0005)

`--hevc` makes the same double-wide picture in H.265 instead of H.264: with `--timeline` every
clip, with `--interlaced` a `-go-wide-hevc-2880x2560.mp4` file in place of `-go-wide-…` (same
sidecar, `{"finished": true, "repeat": N, "wide": 2}`). The Go's video chip decodes H.265 in
hardware, faster than H.264 (`reports/h265-decode-test-2026-12-03.md`).

```sh
node loops/make-loop.mjs --name weather-show --views 66 --timeline weather-show/show-timeline.json \
  --hevc --no-psnr --no-live-status
```

- **Encoding** (`hevcEncodeArgs` in `lib/ffmpeg.mjs`): x265 preset slow, Main 4:2:0 8-bit, no
  B-frames, one reference frame, closed GOPs with a keyframe every 2 s, tag `hvc1`, BT.601
  limited. **No level is named:** naming one makes x265 cap the bit rate at that level's limit,
  and the cap made 02-wake's keyframes much softer than the frames around them (a soft frame every
  2 s). The stream then says level 5.0 (from its size and frame rate); the Go's decoder is not
  expected to check levels, but has not yet been shown a level 5.0 stream (the 0005 trial).
  Slower to make than H.264 and about 1.5 GB of memory: 02-wake 2.7 frames a second alone
  (H.264 5.5), the rain film 0.7 (H.264 1.0); today's show took 25 minutes against 8 in H.264
  (with another x265 encode running beside it). x265 does not give the same bytes twice.
- **Quality:** `--hevc-crf` (default 18, `HEVC_CRF`): the highest CRF that matches the H.264
  clips' CRF 17 on both 02-wake and the rain film, as the screen shows them (table in
  `go-player/HANDOFF.md`, "Patch 0005"). x265 keeps brightness a little better and colour a
  little worse. Sizes at CRF 18: today's show 416 MB against 431 MB in H.264 (02-wake 173 against
  175 MB); the rain film 312 MB (178 Mbit/s) against 401 MB (229 Mbit/s).
- **Only with the 0005 player.** A Go without it treats an H.265 clip like a phone video and
  prepares it (a transcode lasting minutes) before showing it. Until 0005 is permanent, take H.265
  clips out of `media/` before the Go restarts.

## Speed options (speed review, 3 Dec 2026; all off by default)

None of these changes a frame of the picture, except `--hevc-vt` (another encoder). Numbers and
evidence: `reports/speed-review/render-side.md`.

- `--clip-store <dir>` (with `--timeline`): keeps every finished clip in `<dir>`, keyed by what it
  shows and by the code and tools that made it (`lib/store.mjs`), and reuses stored clips instead of
  filming and encoding them again. Before the take, each stored clip's first and last frames and
  one frame a second are drawn again and must hash the same, or the clip is filmed again and its
  stored copy deleted. With today's script `01-sleep` and `06-return` do not depend on the day
  (they lie outside the projector's rise and sink); the other four do (the beam's width follows the
  number). A day whose settings were rendered before reuses all six. Chrome counts without its
  patch number (`158.0.8127.107` and `.108` are the same tool; the report keeps the full version as
  `store.tools.chromeFull`). `--clip-store-max-gb` (4).
- `--seek-cut`: cuts each clip from the master by seeking instead of decoding the master from its
  start (frame-exact).
- `--x265-threads 10,2` (with `--hevc`): x265 on every core with two frame threads instead of
  `pools=4:frame-threads=1`.
- `--encode-jobs <n>`: encodes n clips at once (no gain on top of `--x265-threads 10,2`).
- `--hevc-vt`, `--vt-q <n>` (with `--hevc`): the Mac's hardware H.265 encoder. Not yet
  frame-checked on the Go; for trials only.
- `--film-only`: films the take and keeps its lossless master; encodes nothing (for trials).
- `LOOPS_FRAME_PROBE=1` in the environment: after the take, times the same frame woven and as the
  centre view only (a measurement; nothing else changes).

## A part of a scene as one finished clip (quick looks, 4 Dec 2026; all off by default)

For `tools/look.mjs`, which puts the clip on the Go:

```sh
node loops/make-loop.mjs --name look-a --views 66 --timeline weather-show/show-timeline.json \
  --at 1000 --repeat 30 --hevc --quick --x265-threads 10,2 --no-psnr --no-live-status
node loops/make-loop.mjs --name look-b --views 66 --timeline weather-show/show-timeline.json \
  --from 480 --to 630 --repeat 12 --hevc --quick --x265-threads 10,2 --no-psnr --no-live-status
```

- `--at <frame>`: one picture. With `--timeline` a frame of the script's cycle, as the show's take
  has it (the unfilmed cycles are stepped first, nothing drawn): measured 4 Dec, a still at frame
  1005 hashed the same as the 05:00 take's frame 1005. With `--action none` a frame of scene time.
  It is written `--hold-seconds` long (default 2) as a clip of that one picture.
- `--from <frame> --to <frame>`: frames from..to-1, counted the same way (at most 1,800).
- Only the woven picture is filmed (one capture thrown away first), into a lossless master; out
  come `<name>.mp4` (double-wide unless `--no-wide`, H.265 with `--hevc`), its sidecar
  `{"finished": true, "repeat": N, "wide": 2}` (`--repeat`, default 1), `<name>-centre.png` (the
  centre view of the first, middle and last frames) and the report (`part`: md5s, sizes, the
  woven picture's sha256 of the first and last frames, as the clip store hashes them).
- `--quick`: the finished clips at x265's or x264's `veryfast` preset instead of `slow`, the same
  CRF and stream limits. On 150 busy frames of 02-wake: 11.2 s against 32.4 s, 128 against 110
  Mbit/s, 43.9 against 45.4 dB (ultrafast 6.0 s, 41.9 dB). For looks, not for the show; not yet
  frame-checked on the Go.
- Measured 4 Dec with ultrafast: a still in 7.4 s (page start 4.6 s, stepping to frame 1000 0.4 s,
  filming 0.7 s, encoding 1.4 s; 2.0 MB), 5 s of 02-wake in 15.8 s (filming 7.9 s, encoding 6.2 s).
- **The empty shelf:** `--no-cat` without the weather hologram now films the shelf alone; the first
  frame's parallax check is skipped (nothing to hide). Before, it stopped with an error.

## Tests

```sh
cd loops && node --test
```

## Needs

Node 26, Google Chrome, and `ffmpeg` / `ffprobe` in `/opt/homebrew/bin`. No npm packages of its
own; it uses `living-frame`'s installed page server.
