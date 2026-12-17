# weather-show/: handoff

## 2026-12-01 09:00 EST: step 1, the look (builder, Opus 5.5)

Step 1 of `PLAN-weather-show.md` as the owner changed it on 1 Dec (the reference picture's style,
a turning two-digit temperature). Nothing committed. The cat `ember` and the live frame are not
touched: the hologram exists only in the page's offline mode, and only when asked for.

### What was built

- **`living-frame/src/scene/weather.ts`**: the hologram (three.js), loaded by the page only in
  offline mode with `weather=1` (a separate chunk; the live page never fetches it or the font).
  - **Puck:** a turned metal disc (lathe, 72 sides, 2.6 cm across, 0.5 cm tall) with four lugs and
    a bright lens; it stands on the shelf floor, centred, 1.75 cm behind the glass. A cyan point
    light above it tints the shelf.
  - **Light:** an open cone (additive, soft beams that drift, a slight shimmer) from the lens up
    into the number, leaning 1.45 cm forward; three crossed planes give the bright core; a glow
    sprite on the lens.
  - **Number:** Droid Sans Bold, extruded 0.42 cm plus 0.05 cm bevels, hologram cyan, horizontal
    scan lines every 0.14 cm (about 7 pixels of an 8x6 tile) that drift up, a bright band sweeping
    up twice a turn, brighter edges, and a blurred glow of the digits' outline behind them. A small
    degree mark (0.55 of the digit size), top-aligned.
  - **Front and back:** two back-to-back numbers. The front shows the high; the back shows the low
    when `lo` is given (else the high again), both reading correctly. The face turned toward the
    viewer shows and the other fades out (half and half edge-on), so a full turn shows each face in
    turn and never a mirrored number.
  - **Weather:** `clear` a warm sun glow at the top left of the back wall with three faint slanting
    beams and a warm light; `rain` 110 thin falling streaks; `snow` 85 soft drifting flakes. All
    behind the number (1 to 7.6 cm behind the glass).
  - **Clock:** the loop maker's scene time. Everything that moves repeats exactly once per `turnS`
    (whole numbers of falls, sweeps and beam cycles per turn), so a clip of one turn loops with no seam.
- **`living-frame/src/scene/weatherLayout.ts`**: the pure parts (settings, text, size, turn, face
  fade, periodic speeds, seeded random numbers), tested in `living-frame/test/weather.test.ts`.
- **`living-frame/src/scene/fonts/`**: `droid_sans_bold.typeface.json`, copied byte for byte from
  `node_modules/three/examples/fonts/droid/`, with that folder's `NOTICE` (Apache License 2.0,
  "Copyright (c) 2005-2008, The Android Open Source Project") and `README.txt` ("licensed under the
  Apache 2 license") beside it.
- **Page plumbing:** `config.ts` reads the settings (offline only; elsewhere they are reported as
  ignored and change nothing), `main.ts` builds the hologram and draws it in `drawStill` only (the
  live `frame` is unchanged), `offline.ts` gives it the scene time in `step()`, waits for it in
  `ready()`, reports it in `info()`, and adds `setWeatherShown`.
- **Loop maker (`loops/make-loop.mjs`), new options:** `--page <settings>` (extra page settings; any
  setting the page refuses stops the run), `--no-cat`, `--action none` (no action, no search: frames
  0 to seconds x fps), `--still` (one frame: quilt PNG + sidecar + centre view, no videos),
  `--codecs h264|h265|h264,h265`, `--repeat N` (`"repeat": N` in the video sidecars). With
  `--no-cat` the parallax check measures the hologram instead of the cat. Defaults unchanged.

### The settings (offline page only)

`?offline=1&weather=1&hi=72&lo=51&wx=clear&turn=spin&turnS=14`

| Setting | Values | Default |
|---|---|---|
| `weather` | `1` shows the hologram | off |
| `hi` | whole degrees F, -99 to 199 (front) | 72 |
| `lo` | whole degrees F (back); absent: the back shows the high | absent |
| `wx` | `clear`, `rain`, `snow` | `clear` |
| `turn` | `spin` (one full turn per `turnS`), `sway` (+-35 degrees, one back and forth per `turnS`), or a fixed angle in degrees (stills) | `spin` |
| `turnS` | seconds per turn, 4 to 60 | 14 |

Size: two digits are 60 % of the window's width (4.52 cm of 7.45); one digit keeps that size;
three digits (or a minus sign) shrink only as much as needed to keep the whole text, degree mark
included, within 86 % of the width. The number's centre is 8.7 cm above the floor; its face is
about 0.2 cm in front of the glass when facing front, so it sits at the zero-parallax plane.

### How to render

From the project folder (one render at a time):

```sh
# a still (one frame, quilt PNG + sidecar), e.g. turned 30 degrees, clear
node loops/make-loop.mjs --name wx-02-turn30-clear --views 48 --action none --no-cat --still \
  --page "weather=1&hi=72&lo=51&wx=clear&turn=30" --no-psnr --no-live-status --out loops/out/weather-step1

# the spin film: one full turn, 14 s, H.264 only, repeat 3 in its sidecar
node loops/make-loop.mjs --name wx-06-spin --views 48 --action none --no-cat --seconds 14 \
  --crossfade off --codecs h264 --repeat 3 --no-psnr --no-live-status \
  --page "weather=1&hi=72&lo=51&wx=clear&turn=spin&turnS=14" --out loops/out/weather-step1
```

The five stills used `turn=0` (clear), `turn=30` (clear), `turn=0` (rain), `turn=0` (snow) and
`turn=180` (clear, showing the low). Add `--work-dir <folder>` to keep Chrome's throwaway profile
out of the system temp folder.

The sway film is the same with `--name wx-07-sway --seconds 12` and `turn=sway&turnS=12`. The
contact sheet of the stills was made with a throwaway script (the centre tile, view 24, of each
quilt PNG, scaled 1.25 times, numbered 1 to 5 because the loop maker's label font has digits only).

### Outputs (`loops/out/weather-step1/`, git-ignored)

| # | File | Size | What |
|---|---|---|---|
| 1 | `wx-01-front-clear/…-frame0_qs8x6a0.5625.png` (+ `.json`) | 8.02 MB | facing front, clear |
| 2 | `wx-02-turn30-clear/…` | 8.18 MB | turned 30 degrees, clear |
| 3 | `wx-03-front-rain/…` | 7.28 MB | facing front, rain |
| 4 | `wx-04-front-snow/…` | 7.07 MB | facing front, snow |
| 5 | `wx-05-back-low-clear/…` | 7.99 MB | turned 180 degrees: the back, showing the low (51) |
| 6 | `wx-06-spin/wx-06-spin-h264_qs8x6a0.5625.mp4` (+ `.json`, `"repeat": 3`) | 62.2 MB | one full turn, 14 s, 420 frames, H.264 High L6.0, 2976x4092, 35.5 Mbit/s |
| 7 | `wx-07-sway/wx-07-sway-h264_qs8x6a0.5625.mp4` (+ `.json`, `"repeat": 3`) | 54.9 MB | +-35 degrees, 12 s, 360 frames, 36.6 Mbit/s |
| | `weather-step1-contact-sheet.png` | 1.1 MB | centre views of 1 to 5 |

Each folder also has the loop maker's report (`…-48v-report.json`, every number), run log and its
own contact sheet (the films': the centre view once a second).

**Render times and memory (M5 Mac, one run at a time).** A still: about 5.5 s per run, peak 1.0 to
1.07 GB for all its processes. Spin: capture 155 s (0.37 s a frame), loop master 27 s, H.264 70 s,
total 280 s, peak 1,940 MB (during the H.264 encode). Sway: capture 133 s, master 24 s, H.264 62 s,
total 244 s, peak 1,880 MB (during capture). H.265 and PSNR were not made (`--codecs h264 --no-psnr`).

**Seams (from the reports).** Closure (the frame after the last against the first, whole quilt):
**0.0000 for both films**; the last-to-first step is an ordinary step (spin 0.95, sway 0.87 mean,
against up to 1.67 and 1.36 for the steps inside). The first spin render had a closure of 0.78: the
scan lines' per-line brightness did not repeat after one turn. Fixed (it now repeats every
`uScroll` lines) and the spin film rendered again. **The five stills were rendered before that fix**:
re-rendered now they would differ only in which scan lines are a little brighter.

### On the Go (1 Dec, Go clock UTC)

- `media/` was three test clips; they are now in `/home/lkg/data/held/stage0/` (moved, with their
  sidecars). The menu settings were copied first to `held/lkg-menu.conf.before-weather1`.
- `media/` now holds, in this order: `01-wx-front-clear`, `02-wx-turn30-clear`, `03-wx-front-rain`,
  `04-wx-front-snow`, `05-wx-back-low` (`…_qs8x6a0.5625.png` + `.png.json`), `06-wx-spin` and
  `07-wx-sway` (`…_qs8x6a0.5625.mp4` + `.mp4.json` with `"repeat": 3`). Each was copied under a
  hidden `.part` name, checked by md5 on the Go, then renamed.
- `slideshow_duration=1` changed to `10` (that line only; `diff` against the backup shows one line),
  then `sudo -n systemctl restart lkg-menu.service` (13:54:11, 14:03:44 and 14:13:23).
- Copy speed: stills 38.5 MB in 34 s, spin 62.2 MB in 57 s, sway 54.9 MB in 37 s (1.1 to 1.5 MB/s).

**Preparing and playing, measured on the Go** (cache files and the slideshow's `.current` index,
polled every 1 to 3 s):

| Item | Preparing | Prepared file | Plays |
|---|---|---|---|
| each still | about 3.5 s [inferred: first pass 13.4 s apart for 10 s on screen] | `.rgb`, 11,059,216 bytes (1440 x 2560 x 3 + 16) | 10 s each, then the next (9.7 to 10.8 s by the poll) |
| spin | **6 min 53 s** (14:04:42 to 14:11:35) | `6d5e6aa88829e664.mp4`, 101.6 MB | about 43 s, i.e. 3 x 14 s; the player has the prepared file open |
| sway | **5 min 55 s** (14:15:00 to 14:20:55) | `8b2d5dd0c842f54e.mp4`, 65.7 MB | about 37 s, i.e. 3 x 12 s |

After a menu restart nothing was prepared again (keys unchanged). One round now: five stills
(50 s), spin (42 s), sway (36 s), about 2 min 8 s, looping. At 14:21:39 the player was running, back
on the first still, 1.6 GB of memory available.

### Verified, and not

- **Verified:** all 200 living-frame tests and 35 loop maker tests pass (179 and 33 before);
  `tsc --noEmit` is clean; with no weather setting the configuration is exactly the default, and on
  the live or kiosk address the weather settings change nothing but a warning (tests); the five
  stills checked by eye on the Mac (centre view: digits complete and legible, nothing clipped, no
  stray objects, the cat and its shadow hidden; outermost views 0 and 47 of the front and turned
  stills: nothing clipped either); both films close exactly (0.0000); the Go has the files
  (checksums match), prepares and plays them in order, the films three times each.
- **Not verified:** how any of it looks on the Go's panel (nobody has looked); whether the scan
  lines shimmer or alias on the lenticular screen; whether the video's halved colour or the earlier
  "in front of the cat" artifact shows on the digits; whether the progress bar showed while
  preparing [inference from the earlier stages' code read]. The live frame was not started or
  rebuilt (`living-frame/dist` is untouched), so "the live frame is unchanged" rests on the code
  path (`frame()` is unchanged; the hologram is built only when `offline` and `weather` are both
  set) and the tests.
- **The font's licence:** the `NOTICE` and `README.txt` in three.js's `fonts/droid/` folder say
  Apache License 2.0 (the Android Open Source Project's release of Droid Sans). The JSON file itself
  carries, under `original_font_information`, the font's original name-table text from Ascender
  Corporation, which reads like a restrictive desktop EULA. That text is metadata from the font
  file the converter read; the Apache 2.0 release is the one three.js distributes. Worth a look by
  whoever commits it [my reading, not a legal opinion].

### What the owner should look for

- From where they stand: are the digits legible and big enough; does the number look like it sits
  at the glass (sharp) with the cone and puck behind it giving depth?
- Stills 1 and 2: the face, then the 3D sides; still 5: the low (51) on the back.
- Rain (3) and snow (4): subtle enough, or too busy, or too faint?
- The films, each three times: **spin** shows the high, turns edge-on (about 3.5 s in), shows the
  low on the back, and comes round again; **sway** keeps the high facing, swinging +-35 degrees.
  Which reads better? Any flicker at the loop point (every 14 s or 12 s)? Any blockiness or colour
  fringes on the digits in the films compared with the stills?

### How to put the Go back (three test clips, `slideshow_duration=1`)

```sh
ssh -i ~/.ssh/living_frame_go lkg@lkg.local '
M=/home/lkg/data/media; H=/home/lkg/data/held; C=/var/lib/lkg/config/menu/lkg-menu.conf
mkdir -p $H/weather1 && mv $M/0[1-7]-wx-* $H/weather1/
mv $H/stage0/0[1-3]-quilt-* $M/
sed "s/^slideshow_duration=10$/slideshow_duration=1/" $C > /tmp/c && cat /tmp/c > $C && rm /tmp/c && cat $C
sudo -n systemctl restart lkg-menu.service'
```

The test clips keep their path, size and time (`mv` on the same card), and their prepared files
were still in the cache at 14:21 UTC, so they should play at once [inference: the menu may delete
unused prepared files when a gallery page opens].

### Next

- The owner looks and chooses: spin or sway, the back showing the low or the high, the weather
  effects' strength, the number's size and height.
- Then step 2 (the cat's tap and shoulder, needs the owner's yes) or straight to the weather piece
  of the show: the daily H clip at the chosen length (`turnS` and `"repeat"`), real New York numbers.
- Files are large (35 Mbit/s for a turning number). If copy or preparing time matters, try 24 fps
  or a higher CRF in `quiltEncodeArgs` and compare on the Go.

## 2026-12-01 11:42 EST: step 3, the whole show as six clips (builder, Opus 5.5)

Brief: `PLAN-weather-show.md`, "Step 3, the whole show as six clips: the plan". Nothing committed.
The live frame was not started, stopped or rebuilt.

### What was built

- **Timeline mode in the loop maker** (`loops/make-loop.mjs --timeline`, pure parts in
  `loops/lib/timeline.mjs`, `clipEncodeArgs` in `loops/lib/ffmpeg.mjs`). The script is
  `weather-show/show-timeline.json`: the cat's plays, the hologram's windows and the six clips, in
  frames of one 2000-frame cycle at 30 fps. The take steps one whole cycle unfilmed, then films the
  next cycle and one frame more (the closing frame). It captures only the interlaced picture, into one
  lossless master; the centre view only at the joins, the whole quilt only at six check frames. The
  clips are cut from the master and encoded like `--interlaced`'s Go file (1472x2560, H.264 CRF 14),
  each with `{"finished": true, "repeat": N}`. How to run it: `loops/README.md`, "The weather show".
- **The hologram** (`living-frame/src/scene/weather.ts`, pure timeline `showTimeline.ts`): with a
  timeline, the projector rises out of the board and sinks back (a soft cyan glow on the board while
  it passes through); its light switches on with a few flickers, the beam shooting up as a narrow
  beam; it opens into the cone; the number scans in bottom-up with a bright scan line and off top-down;
  the weather (clear: the cast sunlight) fades with it; the turn eases in and out on a smooth speed
  curve. New page settings `puckX`, `puckZ` (the puck's own place). Without a timeline nothing changes.
- **The cat** (`character-lab/entries/ember/`: `index.ts` `setShow`, `brain.ts`, `acting.ts`),
  offline only, outside the contract (`CatHost.setShow`, offline API `setShow`): a show home; breathing
  and the tail-tip drift on one fixed 6.67 s rhythm (the doze's 0.15 Hz) awake or asleep, and no dream
  moments while dozing; hop-outs leave from at least z -4.0; paws settle to within 5 micrometres
  instead of 1 mm, so the cat comes home to the very pose it left. The wake, tap, hop-out, hop-in, walk
  home and curl-up are ember's existing actions, played by the script.

### Design choices

- **Cat's home:** the right side spot (x 1.485), sitting front at z -1.92 (1.9 cm behind the glass).
  This is the deepest place where it can curl up without stepping forward, so dozing, waking and the
  tap all happen in one place.
- **Button:** where the tap lands, beside the right front paw: about (0.03, -3.22), placed by the page
  from the cat at the first filmed frame.
- **Projector:** its own place is under the number at (0, -1.3); step 1 had (0, -1.75). It moved
  0.45 cm forward to clear the button, so the cone leans forward 7.5 degrees instead of 10.8. Its rim
  is at the glass. While the cat is there it comes up **parked at (-2.1, -1.3)**, with a vertical
  narrow beam about 1.1 cm left of the sitting cat's head glow in the centre view. Once the cat has
  gone, it glides to its place (1.5 s) and the beam opens. So the weather clip keeps step 1's centred cone.
- **Walls:** the cat leaves by the right wall (its near wall) and comes back by the left. In a
  simulation, leaving by the left brought its head to 0.05 cm of the beam.
- **Periodic doze:** one breath (200 frames, 6.67 s) is the sleep clip. The cycle (2000 frames) is
  ten breaths, so the return ends at the breath the sleep clip starts with.
- **Views: 66.** In the short test take, 66 views cost 0.061 s a frame against 0.054 at 48. In the
  real take it was 0.047 s a frame. The finer parallax costs almost nothing.

### The timeline (frames of the cycle; seconds from the cycle's start)

| Frames | s | What |
|---|---|---|
| 0-200 | 0-6.67 | **01-sleep**: one breath of the doze |
| 216 | 7.2 | wake (sitting by about 9.4 s) |
| 290 | 9.67 | tap; the paw is on the button about 11.3-11.9 s |
| 372-432 | 12.4-14.4 | projector rises (parked on the left) |
| 440-482 | 14.7-16.1 | its light flickers on, narrow beam, steady |
| 500 | 16.67 | `leave_right`; gone (`away`) at 697 (23.2 s) |
| **735** | 24.5 | **cut: 02-wake ends** (no cat, projector up, light steady) |
| 740-785 / 775-815 | 24.7-27.2 | projector glides to its place / the beam opens into the cone |
| 790-840, 795-870 | 26.3-29.0 | number scans in; sunlight fades in; turn eases in from -38.6 degrees |
| **885** | 29.5 | **cut: 03 ends**, number facing front at full speed |
| 885-1305 | 29.5-43.5 | **04-weather**: one turn of 14 s |
| 1310-1370, 1310-1385 | 43.7-46.2 | number scans off (top down); sunlight fades; turn eases out |
| 1365-1400, 1395-1425, 1430-1480 | 45.5-49.3 | beam closes; light out; projector sinks |
| **1485** | 49.5 | **cut: 05 ends** (empty shelf, the button glowing) |
| 1492 | 49.73 | `enter_left`; home and sitting at 1735 (57.8 s) |
| 1750 | 58.33 | `curl_sleep` (15 frames after it reported idle) |
| **2000** | 66.67 | **cut: 06 ends** = the start of 01 |

### Checks (Mac) [verified]

- **Joins**, measured on the lossless interlaced picture: the mean difference (0..255) between the last
  frame and the frame shown after it, beside the median ordinary step near the join. "Closure" is the
  frame that follows the last in the take against the frame shown instead: 0 means a perfect loop.

  | Join | Seam | Ordinary step | Closure (largest pixel) | As played (encoded) |
  |---|---|---|---|---|
  | 01 -> 01 | 0.0258 | 0.0246 | **0** (0) | 1.19 |
  | 01 -> 02 (wake) | 0.0258 | 0.0254 | 0 | 1.19 |
  | 02 -> 03 | 0.0127 | 0.0167 | 0 | 1.05 |
  | 03 -> 04 | 0.846 | 0.881 | 0 | 2.56 |
  | 04 -> 04 | 0.846 | 0.890 | **0.00009** (12) | 2.53 |
  | 04 -> 05 | 0.846 | 0.913 | 0 | 2.53 |
  | 05 -> 06 | 0 | 0 | 0 | 0.78 |
  | 06 -> 01 | 0.0259 | 0.0246 | **0.00023** (50) | 1.23 |

  The "as played" numbers are H.264 keyframe noise: inside `01-sleep` a keyframe changes the picture by
  1.15 (frames 59 to 60), against 0.006 between ordinary frames. In `04-weather` the figure is 2.52.
  The joins are no larger than those keyframes.
- **Contact sheet** of every join (last | first, centre view): `loops/out/weather-show/weather-show-joins-centre.png`.
  Every pair looks the same.
- **Check frames in views 0, 33 and 65**: `loops/out/weather-show/weather-show-checks-views.png`. The
  frames are the press (352), the light coming on (470), walking out (560), the launch (640), the glide (800) and the turn (1000).
- **Placement**, simulated in Node over a whole cycle (`living-frame/test/showCat.test.ts`). While the
  projector is up and the cat is on stage, the cat's surface stays 0.53 cm from the metal and 1.57 cm
  from the narrow beam; its glow is 0.2 cm on the legs and 0.32 cm on the body. The tap lands on the
  button's centre (under 0.05 mm), and the cycle ends in the pose it began with (0.5 micrometres).
- **Tests:** page 207 -> 223 (new: `showTimeline.test.ts` 13, `showCat.test.ts` 3); loop maker 38 -> 47
  (`loops/test/timeline.test.mjs`); cat bench 57 -> 57, every motion figure identical before and after
  (only timings, heap noise and code size differ). `tsc --noEmit` is clean for the page and the
  character lab.
- **Render:** 340 s in all: the unfilmed cycle 0.3 s, filming 93.5 s (0.047 s a frame), the six
  encodes 244 s. Peak 1,794 MB for all the run's processes, during filming.
- **Files** (`loops/out/weather-show/`, git-ignored; 279 MB in all):

  | Clip | Frames | s | Repeat | Plays | MB | Mbit/s |
  |---|---|---|---|---|---|---|
  | `01-sleep.mp4` | 200 | 6.67 | 4 | 26.7 s | 9.1 | 10.9 |
  | `02-wake.mp4` | 535 | 17.83 | 1 | 17.8 s | 94.5 | 42.4 |
  | `03-digits-on.mp4` | 150 | 5.0 | 1 | 5.0 s | 16.5 | 26.4 |
  | `04-weather.mp4` | 420 | 14.0 | 2 | 28.0 s | 70.1 | 40.1 |
  | `05-digits-off.mp4` | 180 | 6.0 | 1 | 6.0 s | 13.5 | 18.0 |
  | `06-return.mp4` | 515 | 17.17 | 1 | 17.2 s | 75.7 | 35.3 |

  All are 1472x2560 H.264 High L5.0 4:2:0, each with its `.mp4.json` sidecar. The manifest is
  `weather-show-manifest.json` and every number is in `weather-show-66v-report.json`. A round of video is 100.67 s.

### On the Go (Go clock UTC = EST + 5 h) [verified]

- `media/` held step 1's stills and films and the tap clip (16 files). They are now in
  `/home/lkg/data/held/step1-show/` (moved, not deleted). The menu settings were copied first to
  `held/lkg-menu.conf.before-step3`.
- The six clips and their sidecars were copied under hidden `.part` names (249 s for 279 MB). All 12
  md5 checksums matched the Mac's; each sidecar was renamed first, then its clip.
- `slideshow_duration=10` was changed to `1`; `diff` against the backup shows only that line.
  The menu was restarted (`sudo -n systemctl restart lkg-menu.service`) at 16:35:24 UTC.
- **Measured** with the read-only watcher (`measure-go.sh`, 50 ms polls, 16:35:32 to 16:39:51 UTC):
  - player build `0e5ee2b9…`; the playlist is the six clips in order;
  - in each round, 01 is opened and rewound three times (4 plays), 04 is rewound once (2 plays), and
    the others play once;
  - times from one clip opening to the next (second round): 01 27.17 s, 02 18.19 s, 03 4.99 s,
    04 28.80 s, 05 5.95 s, 06 17.53 s; the round was 102.63 s (100.67 s of video);
  - one play of 01 takes about 6.8 s from rewind to rewind;
  - there was **one player process** throughout and **nothing was prepared** (`cache/` holds only the
    playlist and its folders). Memory available afterwards: 1.6 GB.
  - The video's graphics memory stayed at about 95 MB shared, as with the earlier finished clips
    (graphics route) [inference].

### What the owner should watch (EST)

Rounds start (01 opens) at about **11:37:09 EST + k x 102.6 s**: 11:38:52, 11:40:35, 11:42:17,
11:44:00, and so on. These times may drift by a few seconds an hour [inference]. Offsets below are
from the start of a round.

- **0-27 s, the doze, four breaths:** any jump or blink every 6.8 s where it repeats?
- **27 s, the wake** (01 -> 02); **30 s** the tap; **33-35 s** the projector comes up on the left;
  **35-37 s** its light flickers on; **37 s** the cat gets up and walks out through the right wall
  (gone by about 44 s). The cat's raised tail passes behind the beam while it turns; check that this
  reads as behind (about 2.5 cm apart in depth).
- **45-50 s:** the projector glides to the middle, the beam opens, and "72°" scans in while turning
  to face you.
- **50-78 s:** two turns. The join at 64 s falls while the number is moving.
- **78-84 s:** the number scans off, the light goes out, the projector sinks.
- **84-101 s:** the cat hops in through the left wall, walks home, and curls up at about 93 s. At
  101 s, 06 -> 01: any jump?
- **Black or flicker** at any change of clip (there should be none).

### Not verified / known

- Nobody has looked at it on the Go's panel yet.
- **In view 0 only, the parked beam passes in front of the sitting cat's tail.** While it walks out,
  its raised tail passes behind the beam in every view. Nothing passes through anything (over 1.5 cm
  apart); this is in front/behind, which the panel should show as depth [inference until seen].
- **The awake cat breathes at the doze's slower rhythm** in the show (0.15 a second instead of 0.24).
- **A faint pulse every 2 s in the still doze is possible:** keyframes every 60 frames change the
  encoded picture by 1.15, against 0.006 between other frames. If it shows, try a longer keyframe
  interval or a lower CRF for the still clips.
- The cat's small idle moments while awake are random, so the leave and return take a slightly
  different time in each render (gone between 697 and 699, home 1690 to 1735 in tests). The cuts leave
  38 frames of margin after it has gone, and 250 after it curls up.

### How to put the Go back to step 1's show

```sh
ssh -i ~/.ssh/living_frame_go lkg@lkg.local '
M=/home/lkg/data/media; H=/home/lkg/data/held; C=/var/lib/lkg/config/menu/lkg-menu.conf
mkdir -p $H/step3-show && mv $M/0[1-6]-* $H/step3-show/ && mv $H/step1-show/* $M/
cat $H/lkg-menu.conf.before-step3 > $C && sudo -n systemctl restart lkg-menu.service'
```

Step 1's stills and films will be prepared again if their prepared files have been cleared [inference].

## 2026-12-01 12:32 EST: step 3 rework, the cat at the glass (builder, Opus 5.5)

Brief: `PLAN-weather-show.md`, "finishing the step 3 rework, the orchestrator's decisions". Nothing
committed. The live frame was not started, stopped or rebuilt.

### What changed

- **The cat's show home is the standard right spot, front at the glass** (x 1.485, z 0), as decided.
  Not moved back at all.
- **Why the projector cannot rise beside the sitting cat.** At the right spot the sitting cat's tail
  lies toward the open side (the middle): along the floor round its right flank, its tip standing up at
  about x -0.9, z -1.5. The sitting cat with its tail spans x -1.25 to 3.2 at floor level. The shelf
  is 7.45 cm wide, so the strip left of the tail is about 2.5 cm, and the puck is 2.6 cm across. At
  z -1.3, even against the left wall (x -2.3), the sitting cat's surface comes to 0.02 cm of the metal
  and its glow 0.12 cm into it (`showCat.test.ts` measures this every run). No depth between -1.3
  and -4.5 helps; only z -5.7 or deeper clears the sitting cat, which is the back of the shelf.
- **So the projector rises as the cat sets off** (my departure from decision 2's "through the sit"):
  the cat taps, the button sinks, the cat gets up and walks round the back to leave by the right
  wall, and the projector comes up beside it, on its left, at its own depth: **parked at (-1.9, -1.3)**,
  rim at the glass. Then only the loading light (flickers on, short ray, gentle pulse) while the cat
  is on stage. Once the cat is through the wall the projector glides to (0, -1.3) and the light
  expands into the full cone; `02-wake` ends there, calm, no cat.
- **The cat leaves round the back:** a new offline-only show setting `leaveZ` (ember `setShow`,
  outside the contract; `brain.ts` `launch`): a hop out launches with the locator at z -5.2 or further
  back. Without it the cat steps left to x 0.3 to fit facing the right wall, and its hind paws would
  pass at x -0.7, z -1.2, through any projector place on the left.
- **The button** now rises out of the board as the cat wakes and sinks after the tap (it stood where
  the projector's own place is, (0, -1.3)). Script: `buttonUp`, `buttonDown`.
- `weather-show/show-timeline.json` rewritten for the new script (`rise`, `loading`, `expand`,
  `park` + `glide`, `buttonUp`/`buttonDown`, `cat.leaveZ`); `loops/lib/timeline.mjs` and
  `make-loop.mjs` pass `leaveZ` to the cat. The number, the cone, the sunlight, 66 views, 30 fps,
  the breath (200 frames, repeat 4) and the weather clip (one turn, repeat 2) are unchanged.

### Placement (simulated over a whole cycle, `living-frame/test/showCat.test.ts`) [verified]

The page's take reported the same cat timings as the simulation (gone at 683, curl at 1734).

- While the projector is up and the cat on stage (the real rise curve): the cat's surface is
  **0.57 cm** from the metal (lugs included), its glow **0.36 cm**; both are over 2 cm from the
  loading light. Nearest moment: frame about 490, the cat walking back past the rising puck.
- More central would mean a later rise: from frame 490, x -1.6 clears (0.52 / 0.28); x -1.9 keeps
  about 0.07 cm to spare against small differences between renders.
- The tap lands on the button's centre (under 0.05 mm); the cycle ends in the pose it began with.
- The sitting cat against a puck at (-2.3, -1.3): 0.02 cm (glow -0.12): the reason above.

### The timeline (frames of the cycle; seconds from the cycle's start)

| Frames | s | What |
|---|---|---|
| 0-200 | 0-6.67 | **01-sleep**: one breath of the doze, at the glass |
| 216 | 7.2 | wake |
| 236-270 | 7.9-9.0 | the button rises beside the right front paw |
| 290 | 9.67 | tap (paw on the button about 11.3-11.9 s) |
| 400 | 13.33 | `leave_right`: gets up, walks round the back (launch at x 0.3, z -5.2) |
| 405-435 | 13.5-14.5 | the button sinks |
| 480-540 | 16.0-18.0 | the projector rises at (-1.9, -1.3), beside the cat |
| 545-585 | 18.2-19.5 | loading light flickers on, short ray; then pulses (1.6 s) |
| about 630-683 | 21-22.8 | the cat hops out through the right wall; gone (`away`) at 683 |
| 695-735 | 23.2-24.5 | the projector glides to (0, -1.3), loading light on |
| 730-775 | 24.3-25.8 | the light expands into the full cone |
| **795** | 26.5 | **cut: 02-wake ends** (cone steady, no cat, no number) |
| 800-850, 805-880 | 26.7-29.3 | number scans in; sunlight fades in; turn eases in from -34 degrees |
| **885** | 29.5 | **cut: 03 ends**, number facing front at full speed |
| 885-1305 | 29.5-43.5 | **04-weather**: one turn of 14 s |
| 1310-1480 | 43.7-49.3 | as before: number off, sunlight off, cone closes, light out, projector sinks |
| **1485** | 49.5 | **cut: 05 ends** (empty shelf, no button) |
| 1492 | 49.73 | `enter_left`; home and sitting at 1719 (57.3 s) |
| 1734 | 57.8 | `curl_sleep` |
| **2000** | 66.67 | **cut: 06 ends** = the start of 01 |

### Checks (Mac) [verified]

- **Joins** (mean difference 0..255 on the lossless interlaced picture; closure 0 = a perfect loop):

  | Join | Seam | Ordinary step | Closure (largest pixel) | As played (encoded) |
  |---|---|---|---|---|
  | 01 -> 01 | 0.0278 | 0.0268 | **0** (0) | 1.14 |
  | 01 -> 02 | 0.0278 | 0.0281 | 0 | 1.14 |
  | 02 -> 03 | 0.0484 | 0.2494 | 0 | 1.30 |
  | 03 -> 04 | 0.846 | 0.896 | 0 | 2.59 |
  | 04 -> 04 | 0.846 | 0.890 | **0.00009** (12) | 2.53 |
  | 04 -> 05 | 0.846 | 0.911 | 0 | 2.53 |
  | 05 -> 06 | 0 | 0 | 0 | 0.73 |
  | 06 -> 01 | 0.0278 | 0.0268 | **0** (1) | 1.16 |

- **Join sheet:** `loops/out/weather-show/weather-show-joins-centre.png`; every pair looks the same.
- **Check sheet, views 0, 33, 65:** `loops/out/weather-show/weather-show-checks-views.png`: 352 the
  press; 515 the cat walking round the back, the projector rising beside it; 600 the cat at the launch
  beside the risen projector with the loading light; 715 no cat, gliding with the loading light;
  782 just after the light has expanded; 1000 the number turning. There is no frame of the cat
  *sitting* beside the risen projector: that place does not exist (above).
- **Tests:** page 225 pass (17 files); loop maker 48 pass; `tsc --noEmit` clean for the page and the
  character lab; cat bench 57 pass, every motion figure identical to the committed cat (only timings,
  heap noise and code size differ).
- **Render:** 351 s; filming 101.5 s (0.051 s a frame); peak 1,769 MB. (A first attempt failed when I
  edited `weather.ts` mid-take and the dev server reloaded the page: never edit the page during a take.)

  | Clip | Frames | s | Repeat | Plays | MB | Mbit/s |
  |---|---|---|---|---|---|---|
  | `01-sleep.mp4` | 200 | 6.67 | 4 | 26.7 s | 8.6 | 10.3 |
  | `02-wake.mp4` | 595 | 19.83 | 1 | 19.8 s | 112.0 | 45.2 |
  | `03-digits-on.mp4` | 90 | 3.0 | 1 | 3.0 s | 10.6 | 28.3 |
  | `04-weather.mp4` | 420 | 14.0 | 2 | 28.0 s | 70.1 | 40.1 |
  | `05-digits-off.mp4` | 180 | 6.0 | 1 | 6.0 s | 13.3 | 17.7 |
  | `06-return.mp4` | 515 | 17.17 | 1 | 17.2 s | 74.0 | 34.5 |

  A round is 100.67 s of video. The first version's local outputs are in
  `loops/out/weather-show-step3-v1/`.

### On the Go (Go clock UTC = EST + 5 h) [verified]

- The six clips and sidecars were copied as hidden `.part` files while the first version played
  (313 s for 289 MB); all 12 md5 checksums matched the Mac's.
- Then, in one command: the first version's 12 files moved to `/home/lkg/data/held/step3-v1/`, each
  new sidecar renamed before its clip, menu restarted (`sudo -n systemctl restart lkg-menu.service`)
  at 17:25:48 UTC. Settings unchanged (`slideshow_duration=1`). Nothing deleted.
- **Measured** with the read-only watcher (17:25:54 to 17:30:30 UTC): player build `0e5ee2b9…`; the
  playlist is the six clips in order; 01 rewound three times (4 plays), 04 once (2 plays), the rest
  once. Second round, clip open to next clip open: 01 26.74 s, 02 20.64 s, 03 2.73 s, 04 28.58 s,
  05 6.48 s, 06 17.51 s; the round 102.68 s (100.67 s of video). One player process throughout,
  nothing new prepared (the cache's prepared files all date from before 15:40 UTC); memory available
  1.6 GB.

### What the owner should watch (EST)

Rounds start (01 opens) at **12:27:34 EST + k x 102.7 s**: 12:29:17, 12:30:59, 12:32:42, 12:34:25,
12:36:07, and so on (may drift a few seconds an hour [inference]). Offsets from a round's start:

- **0-26.7 s** the doze at the glass, four breaths: sharp now? any jump every 6.7 s?
- **27.3 s** wake; **28-29 s** the button rises; **29.7 s** tap; **33.4 s** the cat gets up and walks
  round the back; the button sinks.
- **36-38 s** the projector rises on the left, beside the walking cat; **38.2-39.6 s** the loading
  light flickers on, then pulses; **about 41-43 s** the cat hops out through the right wall.
- **43.2-44.6 s** the projector glides to the middle; **44.4-45.9 s** the light opens into the cone;
  **47.4 s** 02 -> 03; "72°" scans in; **50.1-78.7 s** two turns; **78.7-85.2 s** off and down.
- **85.4 s** the cat hops in by the left wall, home at about 93 s, curls up at 93.5 s; 102.7 s 06 -> 01.

### Not verified / known

- Nobody has looked at it on the panel yet. The first thing to judge: the cat at the glass, and the
  projector rising as the cat walks off (not while it sits; see above).
- **In view 0 (and a little in 33) the risen puck and its loading ray stand in front of the cat's hind
  paws** while the cat waits at the launch (about 38-41 s): the cat is 4 cm further back. That is
  depth, not touching, but it is "something between the cat and the glass" for those seconds.
- The cat walks out deep (launch locator z -5.2), so it is less sharp while it leaves.
- The awake cat still breathes at the doze's rhythm; keyframes every 60 frames (1.14 as played in
  01) may show as a faint pulse in the doze. Both as in the first version.

### How to put the Go back to the first version of step 3

```sh
ssh -i ~/.ssh/living_frame_go lkg@lkg.local '
M=/home/lkg/data/media; H=/home/lkg/data/held
mkdir -p $H/step3-v2 && mv $M/0[1-6]-* $H/step3-v2/ && mv $H/step3-v1/* $M/ && sudo -n systemctl restart lkg-menu.service'
```

## 2026-12-01 14:14 EST: the show re-rendered without B-frames, back on the Go (builder, Opus 5.5)

The Go's hardware decoder mis-decodes B-frames (the blocks and specks the owner filmed as the cat
jumps). `loops/lib/ffmpeg.mjs` now encodes every file the Go decodes in hardware with `-bf 0`. The six
clips were re-rendered with the same script and command (`loops/out/weather-show/`; the previous
outputs are in `loops/out/weather-show-step3-v2-bframes/`): 01 8.7 MB, 02 139.5, 03 13.5, 04 76.1,
05 15.9, 06 89.7 (343 MB; about 20 % larger). Joins and closure as before.

- **Check on the Go** (hardware against software decode, md5 per frame): the hop in 02 (14-18 s)
  0 of 120 frames wrong (the previous 02: 76 of 122); each clip's busiest 2 s: 0 of 60.
- **On the Go since 19:14 UTC:** the new 01-06, then the feature 5 A/B pair 07 (72, today's format)
  and 08 (73, double-wide). The previous show is in `held/show-step3-v2-bframes/`. Timings, the
  player build and the way back: `go-player/HANDOFF.md`, "Feature 5, phase A".

## 2026-12-01 15:35 EST: the show double-wide on the Go (Feature 5, phase B; builder, Opus 5.5)

The owner chose the double-wide format ("73 better"). The loop maker's new `--wide` films the same
take and encodes the clips 2880x2560 (each column twice, colour at full width, CRF 17, no B-frames,
one reference frame, sidecar `"wide": 2`): `loops/out/weather-show-wide/`, 434 MB (01 11.2, 02
175.3, 03 17.3, 04 95.4, 05 21.1, 06 113.4). Same script and lengths; joins and closure on the
lossless picture identical to the 1472 show.

- **On the Go since 20:30 UTC** (player `ec0486b9…`): the wide 01-06. A round takes 102.7 s;
  each clip's busiest 2 s decodes with 0 of 60 wrong frames; drawn 28.8 to 29.9 frames a second.
- **The 1472 show is kept in `held/show-1472-nobf/`** for a restart of the Go (which brings back the
  0002 player until the owner runs `install-permanent.sh`). Swap commands, the quality table and the
  measurements: `go-player/HANDOFF.md`, "Feature 5, phase B".

## 2026-12-01 18:18 EST: step 5 part A, the a warm, wet climate weather looks (builder, Opus 5.5)

Brief: `PLAN-weather-show.md`, "Step 5", part A. Nothing committed. The live frame, the cat and
`loops/` were not touched; `weather-show/daily/` (the other builder's) was not touched.

### What was built (`living-frame/src/scene/weather.ts`, `weatherLayout.ts`)

New `wx` kinds, offline page with `weather=1` only, each lit as light through the shelf's open top:

| `wx` | Look | Draw calls |
|---|---|---|
| `partly` | clear's cast sunlight, with soft cloud shadows (edges about 4 cm) drifting left to right across the board and walls: the sun goes in and out once or twice a turn. The shadow is looked up where each point's way to the sun crosses the open top, so shadows fall only where the sun lands. The warm light on the cat follows the clouds over the middle of the shelf. | 3, as clear (the clouds are in clear's shader, behind a define) |
| `cloudy` | no sun: a soft, even, slightly cool light from the open top (the opening's form factor at each point, so brighter high on the walls, no shadow line), the room light dimmed 16 %, a dim cool light from above on the cat and the puck | 1 |
| `storm` | the box dimmed 42 % and dark; lightning: blue-white light from the open top in a triple flicker (3.0 s into each 14 s turn) and a double one (10.2 s), each about 0.5 s, strokes on whole frames with dark frames between; slanting rain (100 streaks) shown only while a flash lights it; a light on the cat and puck flashes with it | 1 between flashes, 2 during |
| `storm` + `bolt=1` | the same, plus a short branching bolt high at the back (white core, blue glow, crossed ribbons so it is 3D in every view), drawn only while a flash is lit | 3 during a flash |

- **Settings:** `wx=partly|cloudy|storm`; `bolt=1` (or 0) with `wx=storm` only; with another kind
  it is refused with a warning (the loop maker then stops). Clear, rain and snow are unchanged
  (their shader text gained `#ifdef` blocks that are off for them).
- **Timing:** everything repeats once per `turnS`. Flashes: round(turnS / 9) groups a turn (at least
  one), 6 to 15 s apart for any turn of 6 s or more, and no light at all within 1 s of a turn's
  start or end. In the show the turns are counted from the spin's start (frame 885), so the 03 -> 04,
  04 -> 04 and 04 -> 05 changes are at least 1 s from any light (tested frame by frame); the flashes
  also fade with the show's weather. With turnS under 6 s the one flash a turn comes oftener than 6 s.
- **Why the storm's rain shows only in the flashes:** every streak is drawn in all 66 views, so the
  woven picture holds 66 copies of each fast streak, new every frame, and the encoder cannot predict
  them. Double-wide clips at CRF 17, 2 s test takes: clear 47 Mbit/s; **today's `rain` (110 streaks)
  224**; storm with 200 streaks always shown 313 (the first full film: 568 MB, 325 Mbit/s, never put
  on the Go), 60 streaks 178, 60 streaks in a shallow layer 173 (depth hardly matters). The Go's
  decoder holds about 29 frames a second only up to about 70 (`LESSONS.md`).
- **Tests:** `test/weatherKinds.test.ts` (13): the settings, the flash timing (gaps, the 1 s rule
  for every turn length and at the show's cuts, strokes on whole frames, repeat per turn), the cloud
  pattern (repeats, about half cloud, sun in and out over a turn), the GLSL copy.

### Checks [verified]

- Page tests **238 pass** (225 + 13); `tsc --noEmit` clean for the page and the character lab.
- Cat bench (`character-lab`, `npm run check -- ember`): **57 pass**; against the report from
  12:32 the only differences are build time, update time and heap noise (77.0 -> 73.9 ms,
  12.2 -> 12.8 us, -323 -> -322 KB).
- Stills looked at on the Mac in views 0, 33 and 65 before the films (flash too strong at first:
  peak lowered from 0.95 to 0.5 and given a steeper fall-off so it reads as coming from the top; the
  first bolt looked like a white twig: made thinner, jagged, with a blue glow, and moved to the middle
  so every view shows it).

### The films on the Go (Go clock UTC = EST + 5 h) [verified]

One 14 s turn each (the show's weather clip; longer than the brief's "about 10 s" so the storm shows
both flicker patterns and the drift runs at the show's speed), 66 views, no cat, high 72 / low 51,
puck at (0, -1.3), `--interlaced --action none --no-cat --seconds 14 --crossfade off --repeat 1`.
Closure 0 (largest pixel 1) for all four. Render 736 to 809 s each, one at a time; peak 2.4 to
2.9 GB (above the 2.5 GB noted in `loops/README.md`; mostly during the 4092x4092 quilt encode).

| On the Go | MB | Mbit/s | md5 | Drawn a second (two rounds) | Open |
|---|---|---|---|---|---|
| `07-partly.mp4` | 109.6 | 62.6 | `e6c7da6b…` | 28.58, 28.49 | 14.6-14.7 s |
| `08-cloudy.mp4` | 91.3 | 52.2 | `440daf83…` | 28.81, 29.04 | 14.6-14.7 s |
| `09-storm.mp4` | 108.2 | 61.8 | `9b2e7d46…` | 28.39, 28.85 | 14.6-14.8 s |
| `10-storm-bolt.mp4` | 110.5 | 63.1 | `d2d2448e…` | 28.81, 28.91 | 14.5-15.1 s |

- 2880x2560 H.264 High 5.1, no B-frames, 420 frames, sidecars `{"finished":true,"repeat":1,"wide":2}`
  (`ccb7a1cd…`). Copied as hidden `.part` files beside the playing show (104-134 s each, 0.8 to
  1.0 MB/s), md5 matched, each sidecar renamed before its clip, then
  `sudo -n systemctl restart lkg-menu.service` at 23:12:00. 01-06 untouched.
- Watched read-only (`watch-go.sh` in the scratch folder below; GPU jobs / 2 a second as feature 5):
  01-06 as before (01 four plays, 04 two), then 07-10 once each; **a round is 162.2 s**; one player
  `ec0486b9…`, nothing prepared, MemAvailable 1.58 GB.
- In the storm clips a flash's frames are 150 to 330 Mbit/s-equivalent for about 14 frames (the
  2 s keyframes are 420 to 550); the clips' averages are like partly's.

**Rounds start (01 opens) at 18:14:45 EST + k x 162.2 s**: 18:17:28, 18:20:10, 18:22:52 and so on.
In a round: 07 partly at +103.7 s, 08 cloudy at +118.3, 09 storm at +133.0 (flashes 3.0 and 10.2 s
in), 10 storm with bolt at +147.6.

**Files** (scratch folder, cleared by a reboot:
`/tmp/scratchpad/wx5/`):
`films/wx5-0N-…/` (each film's quilt video, interlaced files, report, run log), and the check
sheets in views 0, 33 and 65 (label: frame, view): `films/wx5-07-partly-checks-views.png` (60 sun,
200 and 330 cloud), `wx5-08-cloudy-…` (0, 105, 210), `wx5-09-storm-…` and `wx5-10-storm-bolt-…`
(60 dark, 90 first stroke, 312 the second group). Stills: `stills/`.

### What the number does with other values [verified: font maths, and stills of 5, -5, 101, -12]

- Accepted: whole degrees from -99 to 199 (fractions round). Outside that the page refuses the
  value with a warning and keeps the default 72, and the loop maker stops the run, so the daily job
  must check the range itself (or rely on the stop).
- **One digit** (5°): the two-digit size is kept (font 3.12 cm), so the number is narrower (digits
  27 % of the window, 41 % with the mark), centred; the cone's top narrows with the wider face.
- **Negative** (-5°, -12°): a hyphen (Droid Sans `-`, 1.1 x 0.5 cm at full size) at mid height;
  -5° keeps the full size (60 % of the width); -12° and -99° shrink to 93 %.
- **Three digits** (100° to 199°): shrink to keep the whole text within 86 % of the window: font
  82 % to 88 % of normal (2.56 to 2.74 cm, digits 2.6 to 2.9 cm tall). In views 0 and 65 the degree
  mark of 101° and -12° comes within a few pixels of the window's edge; nothing is clipped.

### Not verified

- **Nobody has looked at 07-10 on the Go's panel.** Whether the cloud drift reads, whether cloudy is
  too grey, whether the flashes are too strong or too weak, whether the bolt reads as lightning.
- Whether the decoder keeps up during a flash: the clip averages hold 28.4 to 28.9, but frames
  skipped inside a 0.5 s flicker were not counted (the player keeps time by skipping).
- The storm in the real show (04 with `wx=storm`, the 1 s rule at the real cuts): tested in the page
  tests only; no show was rendered with the new kinds. The cat lit by a flash or by cloudy's light:
  not filmed (no cat in the weather clip).
- `--interlaced` also writes the 1440 and 1472 files and a 4092x4092 quilt video for each film; only
  the quilt video was used (for the check sheets).

### Taking them out

```sh
ssh -i ~/.ssh/living_frame_go lkg@lkg.local 'M=/home/lkg/data/media; H=/home/lkg/data/held; mkdir -p $H/wx5-looks && mv $M/0[7-9]-* $M/10-* $H/wx5-looks/ && sudo -n systemctl restart lkg-menu.service'
```

## 2026-12-04 10:43 EST: hologram v2 and the programme's clips (builder "hologram", Opus 5.5)

Briefs: `PLAN-hologram-v2.md` (steps 1 and 2), `PLAN-show-structure.md` (the two home pictures), `PLAN-countdown.md` (stills). The old step 3 (the cat's wake clip) was dropped. `show-timeline.json`, the daily job, `loops/` and the cat are untouched; with none of the new settings the page draws what it drew before.

**New page settings** (offline, `weather=1`; `weatherLayout.ts`): `pair=A|B|C` (high and low stacked; needs `lo`), `mark=plain|arrows|tint` (with `pair`), `rain=0..100` and `part=rain` (the rain chance with a few slow drops), `drops=0` (without the drops, to measure them), `beam=fixed` (Home 2 is one picture: the beam keeps today's two-digit shape while nothing is shown and settles to the hologram as it scans in; the weather's lights and surfaces are out of the picture while it is faded out), `count=0..999` with `tree=side|below|front` (the countdown). A bad combination is refused with a warning (the loop maker then stops).

**The programme's scripts** (`hologram.kind: "programme"` in `showTimeline.ts`, read by the page; the loop maker films them with `--timeline … --no-cat`): `programme-projector.json` (01-home1, 02-up, 03-home2, 04-down), `programme-temps.json` and `programme-temps-sway.json` (01-home2, 02-temps-in, 03-temps loops, 04-temps-out), `programme-rain.json` (the same for the rain chance). The hologram's clock is the cycle's frame from `phaseFrame`, wrapped at every 14 s turn, so wherever a clip starts or ends on Home 2 the shimmer and scan lines are at exactly the same point. Each hologram's arriving plus leaving must therefore be a whole turn (210 + 210 frames here).

**Checks:** `weather-show/tools/programme-home-check.mjs` (the page, byte for byte) and frame md5s of the takes' lossless masters: Home 1 and Home 2 identical wherever they appear; numbers in the builder's report of 4 Dec. Outputs: `loops/out/hologram-v2/` (stills, `countdown/`, `clips/`).

## 2026-12-04 11:36 EST: the programme assembled (builder "hologram", Opus 5.5)

The owner chose A1 (high larger, low smaller, plain), the rain chance at 30 % or more, and the countdown T3 (`programme-countdown.json`: the number steady, the tree's lights twinkling slowly). Turning or swaying is still open.

- **`weather-show/programme.json`:** the views in order, each one's stay (its staying clip's repeat), when it applies (`always`, `{ "rainAtLeast": 30 }`, `countdown`) and whether it is on. `temps-sway` is listed but off. The mountainside village is a `scene` view whose finished clips come from `loops/out/snow-globe/mountain-view/` (left out, with a note, while that folder has no `NN-*.mp4`).
- **`weather-show/countdown-dates.json`:** the owner's dates (name, MM-DD, prop); Christmas and its tree first. Read on this Mac only; the page gets only the days and the prop. Nearest date 1 to 30 days ahead; nothing is shown on the day itself yet.
- **`weather-show/programme/assemble.mjs`** (pure parts in `lib.mjs`, tests `node --test weather-show/programme/test/lib.test.mjs`):

  ```sh
  node weather-show/programme/assemble.mjs --hi 81 --lo 69 --wx clear --rain 40 --today 2026-12-04 \
    --out loops/out/programme/<name> --store /Users/you/holographic-frame/loops/out/programme/store \
    --lock <the render lock folder> [--on temps-sway] [--off rain] [--refilm <view>] [--dry-run]
  ```

  It picks the views, films a take only when the store lacks it (key: the script, the day's page settings, the loop maker's options and the code of `living-frame/src`, `loops/make-loop.mjs`, `loops/lib`), hashes each take's home frames on its lossless master and then deletes the master, refuses any join whose two sides are not the same home picture, and writes `NN-<view>-<part>.mp4` with sidecars, `programme-joins.png` (the last and first pictures of every join as the Go plays them, woven) and `programme-manifest.json`. The same day again took 31 s, all from the store.
- **First look:** `loops/out/programme/first-look/` (81 / 69, 40 %, 21 days): projector up, temperatures turning, temperatures swaying, rain chance, countdown, projector down; 14 clips, a round of 182 s.

## 2026-12-04 19:00 EST: the morning programme, part A: the full beam, fades, the tree in the beam (builder A, Opus 5.5)

(The beam's size and light, the tree's colour and depth, the clips and the checks below are superseded by the second pass, the 19:45 entry after this one; the beam, the tree's size and place, the countdown's number, the drops, the clips and the checks again by the third pass, the 21:31 entry. Still standing: the opt-in settings, the fades and their timing, the depth copies, the closing, Home 2 as one picture.)

Brief: `PLAN-morning-programme.md`, part A. Branch `worktree-agent-a4392b3d353a60440` (not merged). The owner: "the full beam should stay ... a fixed width ... the numbers fade away, and then the next thing comes up, just with the beam already fully extended"; of the tree: "I like the Christmas tree itself. I just don't like the position."

**New page settings** (all opt-in; without them the page draws what it drew before, proved below):
- `beam=full`: one beam whenever the projector is up (`FULL_BEAM` in `living-frame/src/scene/weatherLayout.ts`), the same for every hologram and day, never settling. Home 2 is the projector up, this beam, nothing shown. What is shown (the numbers, their glow, the weather round them, the drops, the tree) fades up and away inside it; no scan line travels (the fine lines across the digits and their bright band stay). While a number or the tree fades, a depth-only copy of it is drawn first, so only its front blends over the beam (without it the digits' inner walls showed through: `LESSONS.md`). Closing is the reverse of opening: the beam narrows and sinks back to the short loading ray, then goes out (opening is today's).
- `tree=beam` (with `count`): the countdown's number a little higher (middle at 9.3 cm, today 8.7), the tree (unchanged model and twinkle, 3.3 cm tall, foot at 3.3 cm) under it, standing on the beam's own axis in depth (about z -0.9 cm where it stands), wholly inside the light. `PROPS.tree` in `weather-show/programme/lib.mjs` is now `tree=beam`.
- The rain chance's drops follow the full beam's shape.

**Choices the plan left open, one line each:**
- Beam size: 12.7 cm from the board to its top (the window is 13.24), 3.35 cm radius at the top, 0.2 cm at the lens.
- Beam shape: it opens out quickly over the projector and then rises almost straight (radius along 1 - (1 - h)^2.1), so the widest thing shown (5.96 cm: "100%", "40%", "-12°") is inside it where the numbers hang; a straight cone that wide would pass the walls.
- Beam depth: 0.6 as deep as wide, so its front stays within 2 cm of the number (round, it reached 3 cm in front of the glass).
- Its light: soft top over the top 30 % of its height (it is gone at 12.7 cm, at least 0.8 cm above the top of the high number); up where the numbers hang it is 0.42 of its brightness over the lens.
- Fades: up 1.2 s (frames 429 to 465, from 0.3 s into the arriving clip), away 1.0 s (frames 1209 to 1239, ending 0.7 s before the leaving clip ends), eased; the weather and drops on the same windows. Between two holograms the beam stands empty 1.0 s (plus the Go's hold at the change, on a still picture).
- Numbers: sizes and places unchanged (layout A, high over low), except the countdown's number, raised 0.6 cm to make room for the tree.
- Motion unchanged: the turning pair still eases in from -34° and out to +34°, so it rests about 2.8 s after fading up and 2.6 s before fading away.
- `weather-show/programme.json`: no change was needed (its hologram lines name the same scripts; `temps` on, `temps-sway` off).

**Checks [verified]:**
- Tests: `living-frame` 324 passed (317 + 7 new: settings, the beam's shape and fit, the tree's fit, the scripts' fades); programme tool 11 (`node --test weather-show/programme/test/*.test.mjs`); loop maker 81 (not touched). One line of `weather-show/programme/test/lib.test.mjs` follows the new `PROPS.tree` (`count=21&tree=beam`): the merge with builder B should keep it.
- `weather-show/tools/daily-picture.sh`: frame 500 `038082fae0eb04da390a7f740fc17425`, frame 1000 `f17a69ea54afe85717cbfcfc343ab2e0`, the same before the first change and after the last.
- `weather-show/tools/programme-home-check.mjs` (port 5293): Home 1 nine pictures identical, and identical to the village's Home 1 (`loops/out/snow-globe/home1-check.json`, quilt and woven); Home 2 fourteen pictures identical across the five scripts; the check still sees differences. Copy: `loops/out/programme/morning-A/home-check.json`.
- The assembled programme (`--hi 78 --lo 61 --wx clear --rain 40 --today 2026-12-05 --off mountain`, store `loops/out/programme/store-A`): 11 clips, a round of 140 s, all 5 home joins the same picture (md5 of the lossless masters). Filmed from an empty store in 1,151 s (takes: projector 158, temps 338, rain 316, countdown 317).

| clip | s | Mbit/s | MB |
|---|---|---|---|
| 01-projector-up | 7 | 13.6 | 11.9 |
| 02-temps-in | 7 | 59.2 | 51.8 |
| 03-temps-stay (x2) | 14 | 72.8 | 127.4 |
| 04-temps-out | 7 | 55.2 | 48.3 |
| 05-rain-in | 7 | 35.2 | 30.8 |
| 06-rain-stay (x2) | 14 | 35.2 | 61.6 |
| 07-rain-out | 7 | 34.7 | 30.4 |
| 08-countdown-in | 7 | 35.2 | 30.8 |
| 09-countdown-stay (x2) | 14 | 35.3 | 61.7 |
| 10-countdown-out | 7 | 34.7 | 30.4 |
| 11-projector-down | 7 | 12.1 | 10.6 |
| (projector 03-home2, not played) | 14 | 24.1 | 42.2 |
| temps-sway-in (switched off) | 7 | 50.8 | 44.5 |
| temps-sway-stay (x2, switched off) | 14 | 58.0 | 101.6 |
| temps-sway-out (switched off) | 7 | 47.7 | 41.7 |

The swaying temperatures are switched off in `programme.json` but their script changed too, so they were filmed into the same store as well (`--on temps-sway`, `loops/out/programme/morning-A-with-sway/`: 14 clips, a round of 182 s, all 6 home joins the same picture; that take about 6 minutes). Every clip is under 80 Mbit/s, so the beam's shimmer was left as it is (the turning pair was 77 before, 72.8 now).

**Pictures** (in this worktree, `loops/out/` is not in git): the joins `loops/out/programme/morning-A/programme-joins.png`; woven stills from the finished clips in `loops/out/programme/morning-A/stills/` (`woven-home2.png`, `woven-temps-stay-front.png`, `woven-temps-sway-stay.png`, `woven-rain-stay.png`, `woven-countdown-stay.png`, `woven-projector-up-midway.png`, the fades and the closing).

**Not verified / open:**
- Nothing was played on the Go. The beam is much bigger and brighter than before; how it reads there, and whether the tree (about 0.9 cm behind the glass, on the beam's axis as asked) is as sharp as the number, is for the owner's eye.
- A fading number shows its true sides when it is turned (the pair fades in at -34°): a 3D object, not a flat card.

## 2026-12-04 19:45 EST: part A, second pass: a calmer, narrower beam; the tree reads as a tree (builder A, Opus 5.5)

(Superseded by the third pass, the 21:31 entry after this one: the beam (its size, light, core, bend and depth), the tree's size and place and the light round it, the drops, the clips, the measurements and the checks. Still standing: the tree's plain green, the method of measuring on single views.)

The orchestrator's review of the first pass: the beam was a white pillar (its core near white up to the low number), 6.7 cm wide in a 7.45 cm picture, and the tree was "a faint yellow bar and a few dots" in the woven still. Same branch; commit `ca9c6be` (code and tests), then these notes. Fades, their timing, the one-second empty beam, the clips, the opt-in settings and the depth copies are as before.

**The beam now** (`FULL_BEAM` in `living-frame/src/scene/weatherLayout.ts`):
- 12.7 cm tall (unchanged), radius 2.4 cm at the top (was 3.35), 0.2 at the lens; opens faster (flare 2.6, was 2.1), so two digits (4.47 cm) are inside it where the numbers hang; "40%" and "100%" reach a little past its edge (at most 0.7 cm each side).
- The shell's light at 0.13 (was 0.26), and dimming sooner above the lens (to 0.3 of that by about 2.5 cm up); the soft top unchanged.
- The bright core only over the lens: its planes reach at most 0.9 cm from the axis and their light is gone 1.5 cm above the lens.
- Its axis bends: from the puck (z -1.3) it comes forward to the number's depth (z -0.3) by 5 cm above the floor, then rises straight. The first pass's axis reached the number's depth only at the top, so the tree on it stood at z -0.9 and smeared into bars in the woven picture.

**The tree** (`tree=beam`, `TREE_IN_BEAM`): same model, place and twinkle (under the number, on the beam's axis, inside the cone), now at the number's depth because the axis bends; 3.2 cm tall (was 3.3) to sit inside the narrower beam; plainly green (`0x3cf06e`) with pale green edges instead of the cyan-green of the side and front trees; and the beam's light gives way round its outline (75 % less, a cone a little wider than the tree), rising with the tree's fade (nothing at Home 2).

**Measured on single views** (the centre view of the 66, from one-picture takes of the scripts with the programme's day; `loops/out/programme/morning-A2/single-views/`, measured with `lum.mjs` there). Luminance is Rec. 709 on the pictures' 8-bit values. The digits are the pixels at least 50 brighter than Home 2 at the same place, cyan and at least 135. "Beside" is 4 to 20 px out from them (0.04 to 0.2 cm) where Home 2's beam is lit. The regions measured are drawn in `measured-regions.png`.

| view | digit face | beam alone beside (Home 2, same pixels) | as seen beside (beam + the digits' own glow) |
|---|---|---|---|
| temperatures (78/61, back face, frame 840) | 183.9 (72 %) | 50.3, **27.4 %** of the face | 101.0, 54.9 % |
| rain chance (40 %, frame 700) | 198.6 (78 %) | 54.0, **27.2 %** | 85.0, 42.8 % |
| countdown (20, frame 700) | 197.4 (77 %) | 52.5, **26.6 %** | 82.0, 41.5 % |

- The brightest beam pixel more than 1.5 cm above the lens (Home 2): luminance 108 of 255, **42 %** of full scale (the largest channel 129, 51 %). In the first pass the core was near white up to the low number.
- The tree (countdown): its face 174.7 (69 %); the light round it as seen 30.8, 17.6 % of the tree's (the beam there before giving way: 63.7, 36 %).
- "As seen" beside the pair is over 40 % because of the digits' own glow (the halo behind each number, unchanged from today's look), not the beam; the beam's own share is 27 %.

**Clips** (the same programme: `--hi 78 --lo 61 --wx clear --rain 40 --today 2026-12-05 --off mountain`, `loops/out/programme/morning-A2/`, store `loops/out/programme/store-A2`). There are 11 clips and the round is 140 s. All 5 home joins show the same picture. Filmed from an empty store in 1,009 s (16 min 49 s). Then the swaying temperatures (switched off) went into the same store with `--on temps-sway` (`morning-A2-with-sway/`, 14 clips, a round of 182 s, all 6 home joins the same picture), which took 334 s more.

| clip | s | Mbit/s | MB |
|---|---|---|---|
| 01-projector-up | 7 | 9.3 | 8.1 |
| 02-temps-in | 7 | 54.2 | 47.4 |
| 03-temps-stay (x2) | 14 | 72.2 | 126.3 |
| 04-temps-out | 7 | 49.3 | 43.1 |
| 05-rain-in | 7 | 29.7 | 26.0 |
| 06-rain-stay (x2) | 14 | 30.5 | 53.4 |
| 07-rain-out | 7 | 28.8 | 25.2 |
| 08-countdown-in | 7 | 23.4 | 20.4 |
| 09-countdown-stay (x2) | 14 | 23.4 | 40.9 |
| 10-countdown-out | 7 | 22.8 | 19.9 |
| 11-projector-down | 7 | 8.3 | 7.3 |
| (Home 2 clip, not played) | 14 | 13.3 | 23.2 |
| temps-sway-in (switched off) | 7 | 45.4 | 39.7 |
| temps-sway-stay (x2, switched off) | 14 | 54.9 | 96.2 |
| temps-sway-out (switched off) | 7 | 41.3 | 36.1 |

**Checks [verified]:**
- Tests: `living-frame` tsc clean and 325 passed. One test was rewritten for the narrower beam (it now holds two digits, not the widest text) and one is new (the core only over the lens, the axis at the number's depth by the tree). Programme tool 11 of 11; loop maker 81 of 81.
- `weather-show/tools/daily-picture.sh`: frame 500 `038082fae0eb04da390a7f740fc17425` and frame 1000 `f17a69ea54afe85717cbfcfc343ab2e0`, unchanged.
- `programme-home-check.mjs` (port 5293): Home 1 9 pictures identical, and identical to the village's Home 1 (quilt and woven); Home 2 14 pictures identical; the check still sees differences. Copy: `loops/out/programme/morning-A2/home-check.json`.

**Pictures** (this worktree's `loops/out/programme/`):
- Single views: `morning-A2/single-views/centre-home2.png`, `centre-temps.png`, `centre-rain.png`, `centre-countdown.png` (side by side: `centre-sheet.png`).
- Woven stills from the finished clips: `morning-A2/stills/` (`woven-home2.png`, `woven-temps-stay-front.png`, `woven-temps-sway-stay.png`, `woven-rain-stay.png`, `woven-countdown-stay.png`, `woven-projector-up-midway.png`, the fades and the closing).
- Joins: `morning-A2/programme-joins.png`.

**Not verified / open:**
- Not seen on the Go.
- The rain chance's drops are spread through the beam's depth, so in the woven picture the ones farthest from the glass smear (two or three of the five are crisp).
- Seen from the side, the beam's bend toward the glass shows as a slight lean in the outer views (inference, not checked view by view).

## 2026-12-04 21:31 EST: part A, third pass: this morning's beam, cut short under what is shown (builder A, Opus 5.5)

The owner, on the Go: the second pass's beam was too tall and the tree sat in a shadow; then this morning's beam back, only shorter. Same branch; commits `91ec598` (the beam ends under what is shown, nothing round the tree), `792a137` (the rain chance's number raised), `e9ee8c7` (this morning's beam, cut short), then these notes.

**The beam now** (`beam=full`; `FULL_BEAM` and `shortBeamTop` in `living-frame/src/scene/weatherLayout.ts`):
- This morning's Home 2 beam (`beam=fixed` for a two-digit number), its shaders unchanged: the shell at 0.26, the bright core (three crossed planes, 0.75 of the top radius) at 0.42, the same shimmer, the same fall along its height and soft top, a 0.14 cm lens, a plain straight cone.
- Cut at H = 5.57 cm (`FULL_BEAM.topY`). Its radius there is the old cone's at that height, 1.605 cm (the old top: 8.053 cm, radius 2.319; the lens at 0.48 cm), so it opens at the old angle. The curves along its height are scaled to the short beam: the core runs up the whole beam and its top fades out as the old top did.
- Its axis runs straight from the lens (the puck, z -1.3) to the number's depth (z -0.3) at H. Round, in depth as across. No flare, no bend, no light taken away round the tree. The second pass's brightness limits no longer apply.

**What is shown** (every view's lowest point at H; the fades, their timing, the depth copies and the closing as before):
- The temperatures (layout A, unchanged): the low's bottom at 5.574, the high's top at 11.527.
- The rain chance: with `beam=full` its number is raised, its top level with the high temperature's (11.527; bottom 8.79). The drops fall from just under it to the beam's top, gone as their tips reach it, in a column over the top: radius 1.605, 0.6 as deep as wide (`FULL_BEAM.dropsDepthK`).
- The countdown (`tree=beam`): the tree, 2.65 cm (2.76 with its star; `TREE_IN_BEAM.treeH`), stands on the beam's top on its axis (foot 5.57, star tip about 8.33), at the number's depth, plainly green, with nothing round it. Its number is 0.92 of today's size (`TREE_IN_BEAM.numberShare`), top 11.527, bottom 8.597.

**Clips** (the same programme: `--hi 78 --lo 61 --wx clear --rain 40 --today 2026-12-05 --off mountain`, `loops/out/programme/morning-A4/`, store `loops/out/programme/store-A4`). There are 11 clips and the round is 140 s; all 5 home joins are the same picture. Filmed from an empty store in 832 s (13 min 52 s): projector 114, temps 269, rain 218, countdown 211. The swaying temperatures (switched off in `programme.json`) were not filmed; a day with them on films that take (about 5 to 6 minutes). Every clip is under 80 Mbit/s.

| clip | s | Mbit/s | MB |
|---|---|---|---|
| 01-projector-up | 7 | 8.7 | 7.6 |
| 02-temps-in | 7 | 53.1 | 46.4 |
| 03-temps-stay (x2) | 14 | 74.2 | 129.8 |
| 04-temps-out | 7 | 48.1 | 42.1 |
| 05-rain-in | 7 | 26.2 | 22.9 |
| 06-rain-stay (x2) | 14 | 27.1 | 47.4 |
| 07-rain-out | 7 | 25.3 | 22.1 |
| 08-countdown-in | 7 | 19.6 | 17.2 |
| 09-countdown-stay (x2) | 14 | 19.7 | 34.4 |
| 10-countdown-out | 7 | 18.9 | 16.5 |
| 11-projector-down | 7 | 7.7 | 6.7 |
| (Home 2 clip, not played) | 14 | 8.8 | 15.4 |

The takes in the store: `projector-347eb07eabeb`, `temps-ef538053cc42`, `rain-54fb25bdbed4`, `countdown-d8dc3d484172`. Their keys hold on `main` once this branch is merged (`LESSONS.md`); they replace `store-A2`'s for that.

**Checks [verified]:**
- Tests: `living-frame` tsc clean and 324 passed (the calm beam's three tests removed; one new: the cut beam's lens, opening and radius at H). Programme tool 16 of 16; loop maker 81 of 81.
- `weather-show/tools/daily-picture.sh`: frame 500 `038082fae0eb04da390a7f740fc17425` and frame 1000 `f17a69ea54afe85717cbfcfc343ab2e0`, unchanged.
- `programme-home-check.mjs` (port 5293): Home 1 9 pictures identical, and identical to the village's Home 1 (quilt and woven); Home 2 14 pictures identical; the check still sees differences. Copy: `loops/out/programme/morning-A4/home-check.json`.
- The first run of the home check, straight after the film, found the temperatures' three Home 2 pictures differing from the other eleven by at most 1 level (22,461 bytes of the woven picture). It did not repeat: a run of six captures (the projector, the temperatures with 81/69 and with 78/61, the sway, the temperatures again) and the whole check 5 minutes later were all identical. Cause unknown. That run: `morning-A4/home-check-first-run.log` and `home-check-first-run-temps-max1.json`.

**Pictures** (this worktree's `loops/out/programme/`):
- Single views (centre view of the 66, one-picture takes on the programme's day): `morning-A4/single-views/sheet-centre.png` (Home 2, temperatures, rain chance, countdown), each as `v9-*-centre.png`, and the temperatures woven full size, `v9-temps-840-woven-1440x2560.png`.
- Woven stills from the finished clips: `morning-A4/stills/` (`woven-home2.png`, `woven-temps-stay-front.png`, `woven-rain-stay.png`, `woven-countdown-stay.png`, `woven-projector-up-midway.png`, the fades and the closing).
- Joins: `morning-A4/programme-joins.png`.

**Not verified / open:**
- Not seen on the Go by this builder (the orchestrator put a still of the temperatures on it).
- Two of the rain chance's five drops, the ones farthest from the glass, smear into horizontal bars in the woven picture (`stills/woven-rain-stay.png`). A smaller `FULL_BEAM.dropsDepthK` would bring them to the glass; it changes the rain take only (about 4 minutes to film).


## 2026-12-06, 21:20 EST: three lines above are no longer open (the orchestrator, Fable 5.2)

- **"Turning or swaying is still open"** (4 Dec, 11:36 entry): settled. The temperatures turn, and the owner is not to be asked again (`PLAN-hologram-v2.md`, 6 Dec).
- **The rain chance:** the owner on 6 Dec, of the view as it plays on the Go: "The rain chance is fine." The two smearing drops stay as they are unless the owner mentions them.
- **The countdown:** the owner on 6 Dec: "The countdown to Christmas appears too flat. Doesn't take enough advantage of the holo display." A deeper countdown is proposed in `PLAN-countdown.md` (6 Dec); nothing is started.

## 2026-12-06 22:04 EST: a deeper countdown, stage 1: code, tests and stills; nothing filmed (builder, Opus 5.5)

(Superseded in two points by the stage 2 entry after this one: the star no longer turns, and the script's snow is 0.8 cm deep. "Smears" below is the woven picture's footprint, which is the depth itself, not blur on the Go.)

Brief: `PLAN-countdown.md`, "A deeper countdown" and the owner's take 3 ("Let's do 3"). Branch `worktree-agent-a955606bc5d9c1c40`, commit `8e71598` (not merged). Stage 2 (filming the programme's countdown clips, the home check) waits for the orchestrator's word after the owner has seen a look on the Go.

**What changed (only the countdown; the beam, the tree's place and height, the number's size and fades are as they were):**
- **The number turns as the temperatures do:** `programme-countdown.json` has their spin, eases and fade windows, frame for frame (one turn in 14 s, easing in from -34 degrees after it fades up and out to +34 before it fades away). The staying clip starts and ends facing front (yaw 0 and 360).
- **The tree (`tree=beam`) is fuller and turns the other way:** four tiers instead of three, its foot 0.99 cm in radius (was 0.79), the same star in the same place, so still 2.76 cm tall with the star, foot on the beam's top at 5.57 on the beam's axis (z -0.3). 14 lights (was 8, all at the front) in rings low on each tier, wound round it, gold and red by turns, twinkling as before. It turns at the number's speed the other way (`treeYawDeg`), wrapped into one turn, so it faces front with the number and the staying clip closes. The star turns with it: edge-on at a quarter and three quarters, a thin gold line. The side, below and front trees are unchanged.
- **The snow (`snow=1`, new, with `count`; in the countdown's script):** 8 six-armed flakes in the hologram's pale light (`HOT` toward cyan), one draw call, falling once a turn (about 0.5 cm/s) from 12.55 cm, above the number's top (11.53), to the beam's top, swaying a little, fading in at the top and out at the beam's top; a whole number of falls and sways per turn, so the staying clip repeats exactly. Three layers: 0.1 cm in front of the glass (radius 0.32 cm, full light), at the glass (0.29, 0.85), 0.12 behind it (0.26, 0.7). They fade with the number: nothing at Home 2.
- **Why the snow is so shallow:** on a trial of eight depths (`loops/out/countdown-deeper/ladder/`, its `README.txt`), a flake's footprint in the woven picture grows by about 175 pixels per cm from the glass on a flake about 105 pixels wide: at the glass a clean six-armed star; 0.1 cm off combed but with its arms; 0.2 cm off mostly a combed band; 0.3 cm and more horizontal bars. The brief's "none that smears in the woven picture" therefore binds well inside its "0.8 cm from the number's depth". `snowDepth=<cm>` (0 to 0.8, with `snow=1`) moves the back layer to that depth and the front in proportion, to try more depth on the Go with a look; the script does not use it.

**Measured:**
- The flakes in the woven picture (`weather-show/tools/snow-smear.mjs`, woven footprint width over the flake's own width in the centre view, frames 630, 682, 735, 840, 945, flakes not overlapping anything): in front 1.08 to 1.16 (9 to 18 px wider), at the glass 0.98 to 1.02, behind 1.14 to 1.26 (12 to 22 px). The trial's 0.3 cm: 1.47 to 1.68.
- Cost (2 s takes, the programme's own encoding: double-wide H.265, x265 slow, CRF 18): count 18 at frames 630 to 689 43.9 Mbit/s, 700 to 759 49.9, 900 to 959 50.5; count 9, 700 to 759 32.8. The temperatures' 2 s take at 700 to 759 gave 76.3 against their filmed staying clip's 74.2, so the countdown's staying clip should be about 45 to 50 (limit 77; on `main` it is 19.7).
- Draw calls (the page's own count, all 66 views): the countdown staying 2,178 a frame (33 a view), without the snow 2,112; the temperatures 1,320; Home 2 858. The old countdown, by count of what changed: about 1,716 (26 a view).
- The look's own clip, made on the Mac only (5 s, `--quick`): 57.3 Mbit/s, 35.8 MB.

**Checks [verified]:**
- Tests: `living-frame` tsc clean, vitest 336 passed (324 + 12 new in `test/countdownDeeper.test.ts`; a reversed `treeYawDeg` fails one); programme tool 16, loop maker 81, tools 26, daily job 108 (`node --test <folder>/test/*.test.mjs`).
- Other views unchanged: `weather-show/tools/hologram-stills.mjs --md5-only` on the same 47 pictures before the first change and after the last (Home 1; the projector at 10 frames; the temperatures at 12 frames and on a clear day; the sway at 3; the rain chance at 8; the countdown's Home 2 at 0, 420, 1260; the village by night at 5 frames and by day at 3): 47 of 47 identical, whole quilt and woven picture (`loops/out/countdown-deeper/proof/compare-after.txt`). The daily show's pictures (`daily-picture.sh`'s frames, on port 5212): 500 `038082fae0eb04da390a7f740fc17425`, 1000 `f17a69ea54afe85717cbfcfc343ab2e0`, before and after. `programme-home-check.mjs`: Home 1 9 pictures and Home 2 14 pictures identical (the countdown's with the snow included), Home 1 identical to the village's.

**Pictures** (this worktree's `loops/out/countdown-deeper/`, not in git): `stills/count18-views-sheet.png` (views 0, 33, 65 at frames 445, 500, 630, 682, 735, 840, 945), `stills/count18-woven-sheet.png`, `stills/count9-views-sheet.png`, `stills/count1-views-sheet.png`, every single view and woven picture as `stills/<case>-f<frame>-v<view>.png` and `-woven.png`, `stills/snow-zoom-f630.png` (each flake cut from the woven picture), `stills/centre-before-and-now.png`; the countdown as on `main`: `old/old-countdown-18-views-sheet.png`.

**New tools** (`weather-show/tools/`): `hologram-stills.mjs` (single views, woven stills and md5s of any script's frames, `--draw-calls`; a render: `--lock`), `snow-smear.mjs` and `snow-zoom.mjs` (how far each flake smears in the woven picture).

**Not done / open:**
- Nothing filmed for the programme, nothing on the Go. Stage 2: film the countdown into this worktree's store, assemble, the home check, this handoff.
- Once merged, the next 05:00 run films every take once (the page's code changed).
- The snow's layers are 0.22 cm apart in all, so their depth on the Go may not show; whether more depth (`snowDepth`) reads well on the Go is for the owner's eye.
- The tree's lights pass up to 0.52 cm in front of the glass, so they comb in the woven picture as they pass the front (the old tree's lights, all at its front, were from 0.09 cm behind the glass to 0.49 in front).

## 2026-12-06 22:24 EST: a deeper countdown, stage 2: two corrections, the countdown filmed (builder, Opus 5.5)

The orchestrator's word after the look on the Go (the whole staying clip with `snowDepth=0.8`, on the Go since 22:07, drawing 29.8 frames a second), with two corrections. Same branch; commit `fa0c88d`, then these notes. Not merged.

**The corrections:**
- **The star faces front always, as before** (turning with the tree, it showed edge-on as a thin stick). With `tree=beam` the boughs and their lights are in their own group, which turns; the star stays in the tree's group (`weather.ts` `buildTree`, `treeTurn`). In the centre view at frame 735 (the tree a quarter turn round) the star's gold is 28 x 28 pixels, as at 630 (28 x 27); stage 1 gave 8 x 29 there.
- **The snow 0.8 cm deep:** `snowDepth=0.8` in `programme-countdown.json`'s page: the back layer 0.8 cm behind the glass, the middle at it, the front 0.67 in front. This is exactly what the owner is looking at on the Go. In the plan's terms the back layer is 0.5 cm behind the number's turning axis (z -0.3) and the front 0.97 cm in front of it, which is over the plan's 0.8; `snowDepth=0.6` would put the front at exactly 0.8 from it (one setting, no code). The orchestrator's correction: a wide footprint in the woven picture is the depth itself (each view sees the flake at another place), not blur; on the Go the eye sees a blend of a few neighbouring views. The notes in `weatherLayout.ts` and `snow-smear.mjs`'s header now say so; stage 1's "smears" means that footprint.
- `assemble.mjs` takes `--port` for the loop maker's page server (this builder's ports); it is not part of a take's store key.

**Filmed** (the script's own settings, count 18: `node weather-show/programme/assemble.mjs --hi 80 --lo 68 --wx cloudy --rain 0 --today 2026-12-07 --off temps --off mountain --store <worktree>/loops/out/programme/store --lock /Users/you/holographic-frame/loops/out/.render.lock --port 5212 --out <worktree>/loops/out/countdown-deeper/programme-18`; 22:13:49 to 22:19:39, 350 s: projector 114 s, countdown 226 s). Store takes in this worktree's `loops/out/programme/store/`: `countdown-a568c99e6a80` and `projector-698f2152006a`. Their keys hold on `main` once this branch is merged with `living-frame/src`, `loops/make-loop.mjs` and `loops/lib` as here (`cp -Rc` into `loops/out/programme/store/`, then check with the job's dry run; `LESSONS.md`).

| clip (assembled, `loops/out/countdown-deeper/programme-18/`) | in the store take | s | Mbit/s | bytes |
|---|---|---|---|---|
| 01-projector-up | projector 02-up | 7 | 8.7 | 7,611,767 |
| 02-countdown-in | 02-count-in | 7 | 39.7 | 34,708,869 |
| 03-countdown-stay (x2) | 03-count | 14 | 52.3 | 91,527,048 |
| 04-countdown-out | 04-count-out | 7 | 37.0 | 32,358,804 |
| 05-projector-down | projector 04-down | 7 | 7.7 | 6,695,544 |

Every clip double-wide H.265 (2880 x 2560, yuv420p) with a finished, wide sidecar. The staying clip's 2 s cost takes beforehand gave 52.5 (frames 700 to 759) and 52.7 (900 to 959); filmed 52.3 (limit 77). On `main` the countdown's staying clip is 19.7.

**Checks [verified]:**
- The take: the staying clip closes exactly (the loop maker's join 03-count -> 03-count: closure mean 0, max 0); its Home 2 at frames 420 and 1260 hashes `7cf8c73d333c68edae7c600d8c264db8` on the lossless master, the projector take's Home 2 (240, 660) and the page's Home 2 below. The assembled round (56 s): 5 joins, the 3 home joins the same picture.
- `programme-home-check.mjs` (port 5213, after the last change): Home 1 9 pictures and Home 2 14 pictures identical (the countdown's with the snow 0.8 deep and the turning tree), Home 1 identical to the village's (`loops/out/countdown-deeper/proof/home-check-stage2.json`).
- Other views unchanged after these corrections: the same 47 pictures as stage 1, 47 of 47 identical to the ones taken before the first change, whole quilt and woven picture (`proof/compare-after-stage2.txt`); the daily show's frames 500 and 1000 `038082fae0eb04da390a7f740fc17425` and `f17a69ea54afe85717cbfcfc343ab2e0`, as before.
- Tests: `living-frame` tsc clean, vitest 337 passed (one new: the script's snow depth); programme tool 16, loop maker 81, tools 26, daily job 108.

**Pictures** (`loops/out/countdown-deeper/`): `stage2-stills/s2-count18-views-sheet.png` (views 0, 33, 65 at 445, 630, 682, 735, 840, 945), `stage2-stills/s2-count18-woven-sheet.png`, `stage2-stills/star-before-after-f735-v33.png` (the star at a quarter turn, stage 1 then now), `stage2-stills/s2-count1-views-sheet.png`; the assembled joins `programme-18/programme-joins.png`; the take's own sheets in the store folder (`countdown-a568c99e6a80-joins-centre.png`, `-checks-views.png`).

**Not done / open:**
- Nothing went on the Go from this builder; the programme's countdown is unchanged until this branch is merged and the orchestrator puts it on.
- Once merged, the next 05:00 run films every take not copied into the store (the page's code changed): copying the two takes above saves the projector and the countdown for 7 Dec (count 18); other days' countdowns and the temperatures and rain are filmed as usual.
- The front snow layer is 0.97 cm in front of the number's turning axis (see above).

## 2026-12-17 10:05 EST: the countdown's fourth take: snow in three layers, a tree that changes as it turns, its light on the shelf (builder, Opus 5.5)

Brief: `PLAN-countdown.md` (17 Dec), with the orchestrator's two additions of the same morning (the light on the shelf, L6b; the front snow smaller after the owner's word on the village's). Branch `worktree-agent-a955606bc5d9c1c40` with `main` merged in; commit `93eab07`. Not merged; no programme clips filmed.

**What changed** (`living-frame/src/scene/countdownLayout.ts`, new and pure; drawn in `weather.ts`; only with `count` and `tree=beam`, and `snow=1`):
- **Snow, one draw call, three layers with gaps:** in front 4 small soft flakes at +1.5 to +3.0 (radius 0.2 to 0.23 cm, half as bright as those round the number, at most 3 in view at once): two fall the whole height in the side columns (x ±2.58), two show only low, under the tree's foot and beside the narrow foot of the beam; from views 21 to 44 none crosses the number, the tree or the beam, and none is cut by an edge of the window from any view (tests). Round the number take 3's crystals, 5 of them, at `snowDepth=0.8`. Behind 16 small dark blue-grey flakes without glow at -2.5 to -7.5 over the whole width, about a quarter as bright, falling about 0.5 cm/s: twins half a fall apart, each falling once in two turns, so the staying clip still closes.
- **The tree** (`TREE4`): 32 separate boughs on the four tiers (9, 8, 8, 7) of uneven length, droop and width with gaps, a dark core inside each tier, a leader under the star, the trunk, 7 baubles (red, gold, silver-blue) and one garland winding 1.75 times round it, passing behind; the 14 lights at bough tips; one mesh with its colours on the vertices, lit from the left (fixed while it turns) with its far side shaded, in the hologram's look (scan lines, pale rim). Same place, height and turning; the star faces front.
- **The light on the shelf** (`SHELF_LIGHT`): the number's blue from two points 0.7 cm before and behind its faces (so the face turned to a book lights it more), the tree's green and its lights' warmth (following their twinkle), as PointLights on the books, back wall and board, fading with what is shown and out of the picture at Home 2. Brightest spot beside the number: grey 56 to 80 (red book 56 to 65, green book 68 to 80; Home 2: 19 to 27).
- `snowDepth` no longer warns with `snow=0`, so a still can switch the snow off.

**Measured:**
- The tree at every 30 degrees (`weather-show/tools/tree-turn-check.mjs`, centre view, no snow): 1,952 to 2,772 of about 4,100 to 4,400 tree pixels change outline from one step to the next, the inside 36 to 52 levels of 255 different on average; its left half 1.00 to 1.27 times as bright as its right.
- Cost (2 s takes, the programme's encoding): count 8, frames 700 to 759: 53.3 Mbit/s; count 12, 900 to 959: 69.2 (limit 110).
- The moving look (whole staying loop, count 8, `--quick`, Mac only): 62.7 Mbit/s, 109.8 MB, `loops/out/looks/countdown-take4-count8/countdown-take4-count8.mp4`.
- Draw calls: 2,178 a frame, 33 a view, as take 3 (the tree is still one mesh, the star, 14 lights; the snow one).

**Checks [verified]:**
- Tests: `living-frame` tsc clean, vitest 396 passed (16 new in `test/countdownTake4.test.ts`: the front flakes' bounds, beside and never across from views 21 to 44, at most 3 at once, whole inside the window from every view; the layers and gaps; the loop closing with the twins; the tree's boughs, gaps, outline changing every 30 degrees, lights, baubles, garland; the shelf lights; Home 2 empty); programme tool 16, loop maker 81, tools 34, daily job 108, snow-globe tools 5.
- The loop: frames 630 and 1050 byte-identical on the page (whole quilt and woven picture), count 8 and count 12.
- Other views unchanged: 53 pictures (Home 1, the projector, the temperatures cloudy, clear and rain, the sway, the rain chance, the countdown's Home 2, the village by night and day, the nativity) rendered from this branch's merge of `main` before the take and from the take: 53 of 53 byte-identical (`loops/out/countdown-deeper/proof/compare-take4-final.txt`). The countdown's Home 2 is `7cf8c73d…`, the projector's.
- `programme-home-check.mjs`: the first run after the take found the temperatures' three Home 2 pictures one level off in 22,461 bytes of the woven picture (exactly the 4 Dec flake, `LESSONS.md`); the rerun minutes later: Home 1 9 and Home 2 14 pictures identical.

**Pictures** (`loops/out/countdown-deeper/take4-stills/`): `c8-f682-five-views.png` and `c12-f682-five-views.png` (views 0, 8, 33, 57, 65 at their size; also at 630 and 945), the same `-x3.png` (each view's middle enlarged three times), `tree-every-30-degrees.png`, `shelf-light-home2-and-shown.png`, `shelf-light.txt`, `tree-turn-check.json`.

**Not done / open:**
- No programme clips filmed; the clip above is for the Go, made on the Mac only.
- From the outer views (8 and 57 and beyond) the two near flakes in the side columns cross the number's edges; the window is not wide enough to keep them beside it from every view (the orchestrator's "up to about +3").
- The red book under the number's blue light reads dusky mauve (sRGB about 75, 57, 68); the green book teal.
- The tree's light from one side is modest in the woven picture (left over right 1.0 to 1.27); a stronger shading would make the far side nearly black.

## 2026-12-17 10:33 EST: the countdown's fifth take: the number one solid turning about its middle; the snow behind in depth (builder, Opus 5.5)

The owner, on the fourth take on the Go: "The tree looks a lot better for the countdown" and "it almost feels like the [8] is not spinning, like it has a weird center of axis, because when it fades it doesn't really perfectly fade into itself ... the snow in the background feels oddly flat". Same branch; this entry's code commit is the one before it.

**The number** (count and the temperatures' pair; `weather.ts` buildStack, NUMBER_FRAG's SIDED; the rain chance and the old cat show's number are as before):
- One solid centred on the turning axis (z -0.3): each text fills -0.26 to +0.26 about it (it filled 0 to +0.52 and its mirrored twin 0 to -0.52). It is opaque all the way round; only the arriving and leaving fades change its opacity.
- **A number that is its own mirror is one text, no change at all:** its outline is filled on a raster 240 px tall across its ink box and compared with itself flipped (`textMirrorMismatch`, `mirrorMismatchOf`; at most 5 % of its ink differing). Measured: 8 differs by 1.3 % (one solid), 7 by 40.7 %, 12 by 45.5 %.
- **The others:** both texts fill the same centred space; each view draws the front text while its eye is on the front's side of the number's plane and the back text (reading correctly) from behind, decided in the shader from that view's own camera, so every view changes over at the moment it sees the number edge-on: view 0 at about 63 degrees, view 33 at 90, view 65 at about 117. The halo behind the digits changes over with its text (the same rule), and so do the depth copies used during the fades.
- **Edge-on:** at the change-over both texts are the same block (0.52 cm thick, the number's height). Just before it, the end nearest the eye is one digit's side, just after it the other's: for 12, the 1 with its flag before and the 2 with its foot after (`take5-strips/strip12-sheet.png`, view 33 at 85, 90 and 95 degrees); for 7 the stem before and the flag after. The block's width and height do not change.
- The turn itself is unchanged (one turn in 14 s, the same ease).

**The snow behind** (`countdownLayout.ts` SNOW3.back; the front and round the number unchanged): 24 flakes, each at its own depth spread over -1.5 to -7.5, none in a column (at least 0.18 cm apart across). Radius 0.24 to 0.08 cm and light 0.34 to 0.09 from near to far (by depth, geometric, 10 % jitter), falling 0.9 to 0.45 cm/s (never faster to the eye than the flakes in front); the nearer half (to -4.5) six-armed crystals that tumble (their outline narrows to 0.18 and widens again, once a turn) and turn (one turn a turn, either way), the farther half soft dots. They sway, each in its own time, and catch the number's blue near it (`catchAt`: 0.55 at the number, a third of that 2.2 cm away). Every motion is a whole number of times a turn: the staying loop closes (test, and the page's frames 630 and 1050 identical in stage 4).

**Measured:**
- Strips every 5 degrees from 60 to 120, views 0, 33, 65 (`loops/out/countdown-deeper/take5-strips/strip8-sheet.png`, `strip7-sheet.png`, `strip12-sheet.png`, `stripTemps-sheet.png`).
- Cost (2 s takes, the programme's encoding): count 8 at 700 to 759 60.9 Mbit/s, count 7 at 900 to 959 59.4, the temperatures (78/61 clear) at 700 to 759 78.2 (76.3 before; limit 110).
- The moving looks (whole staying loop, `--quick`, Mac only): count 8 70.9 Mbit/s, 124.0 MB, `loops/out/looks/countdown-take5-count8/countdown-take5-count8.mp4`; count 7 67.5 Mbit/s, 118.0 MB, `loops/out/looks/countdown-take5-count7/countdown-take5-count7.mp4`.

**Checks [verified]:**
- Tests: `living-frame` tsc clean, vitest 398 (the fourth take's file now also holds the solid number's and the snow behind's: the mirror measure, each view's change-over at its own edge-on, the depth in each flake, no column, tumbling, the loop closing).
- Other views: the same 53 pictures against this branch's merge of `main`: 39 identical (Home 1, the projector, the temperatures' Home 2, the rain chance, the countdown's Home 2, the village by night and day, the nativity); the 14 that differ are the temperatures with the pair shown (cloudy at 9 frames, clear, rain day, the sway at 3), as asked (`proof/compare-take5.txt`).
- `programme-home-check.mjs`: the first run again found the temperatures' Home 2 one level off in 22,461 bytes; the rerun minutes later was identical (Home 1 9, Home 2 14 pictures). It has now come three times, each time on the first run after the page's code changed.

**Not done / open:** no programme clips filmed. The temperatures' new turn has not been filmed for the programme; on the next 05:00 run after a merge it would be.

## 2026-12-17 11:02 EST: the rain chance in depth (builder, Opus 5.5)

The orchestrator's brief of 17 Dec (`PLAN-depth.md`, "View by view", 3, and what the owner taught that day). Same branch (with `main` merged at 10:40). Its number, place and beam as they were.

**What changed** (`living-frame/src/scene/rainLayout.ts`, new and pure; drawn in `weather.ts` `buildRainInDepth`; only with `part=rain` and `beam=full`):
- **In front:** 3 small soft drops (0.72 of the beam's drops, two thirds opaque) at +1.3, +2.1 and +2.6, beside the beam and its drops and under the number; the farthest shows only low, beside the narrow foot of the beam. From views 21 to 44 none crosses the beam or its drops, and none is cut by the window's edge from any view (tests).
- **In the beam:** the six drops where and as they fell, now solid teardrops in the hologram's cyan, lit from above and in front, with a bright highlight where the light reflects toward each view's eye, so it moves as the view does; one draw call with the front ones.
- **Behind:** a quiet rain of 34 short streaks, each at its own depth over -1.5 to -7.5, none closer than 0.12 cm across to another: near to far 0.044 to 0.026 cm wide (never under the 0.025 a view shows), 0.64 to 0.24 cm long, light 0.3 to 0.07 of a dim blue-grey, 3, 2 or 1 falls a turn (about 3.1 to 1.0 cm/s); each catches the number's blue near it (as the countdown's snow). One draw call.
- **The number's light on the shelf,** as in the countdown (two PointLights before and behind its face, fading with it, out of the picture at Home 2): the brightest spot on the books grey 52 to 75 (red book 52 to 56, green book 64 to 75; Home 2: 19 to 27).
- **Rings on the board: left out.** The board is seen almost edge-on (its whole 8 cm of depth is about 0.9 cm tall in the picture), so a ring 0.6 cm across would be about 3 pixels tall in a view.

**Measured:** cost (2 s take, the programme's encoding, frames 700 to 759, 82 %): 46.2 Mbit/s (was 27; limit 110). The moving look (whole staying loop, `--quick`, Mac only): 58.1 Mbit/s, 101.7 MB, `loops/out/looks/rain-depth-82/rain-depth-82.mp4`.

**Checks [verified]:** `living-frame` tsc clean, vitest 405 (7 new in `test/rainDepth.test.ts`). The other views, the same 53 pictures against the fifth take: identical but for the rain chance's shown frames, in three of four runs; one run had the rain chance's whole case one level off (its Home 2 the flake's `a5ebcbcb…`) and another the village by night's (`proof/flake-recheck.txt`). The flake hits one whole page load at a time; the rain chance's own new pictures were the same in the three good runs. `programme-home-check.mjs`: Home 1 9 and Home 2 14 pictures identical.

**Pictures** (`loops/out/countdown-deeper/rain-stills-final/`): `r82-f630-five-views.png`, `r82-f700-five-views.png`, `r82-f900-five-views.png` (views 0, 8, 33, 57, 65), the same `-x3.png` (each view's lower part enlarged three times), and each view and woven picture alone.

**Not done:** the temperatures (next); no programme clips filmed.

## 2026-12-17 11:34 EST: the temperatures' weather in layers; the rain chance's rain behind with three sizes (builder, Opus 5.5)

The orchestrator's brief of 17 Dec. Same branch. The numbers, their place, the beam and the beam's six drops as they were; nothing of this at Home 2.

**The rain chance** (`rainLayout.ts`):
- **Behind, three sizes told apart:** the nearest third (-1.5 to -3.0) streaks 0.08 cm wide, 0.8 cm long, light 0.5, falling 3 times a turn; the middle (to -5.0) 0.04 cm, 0.48 cm, 0.2, twice; the far 0.026 cm, 0.26 cm, 0.075, once. The far two thirds stay quiet. Still 34 streaks, one draw call, each catching the number's blue near it.
- **In front, two drops always in view:** two (not three) at +1.3 and +2.1, each falling once a turn through just the part it may show (under the number, down to the window's bottom margin), half a turn apart, fading in and out over 0.7 s at the ends of its fall: one is always whole, both are more than half seen 89 % of the time (test).

**The temperatures** (`pair` with `beam=full`, the programme's; `cloudLayout.ts` new, `weather.ts`):
- **Rain days:** in place of the 110 streaks (190 Mbit/s), every other streak of the rain chance's rain behind (17; all three sizes) and two small drops in front at +1.6 and +2.4, low beside the beam's foot (under 3.6 cm, well under the low number), three falls a turn. With all 34 streaks the take where the pair is edge-on cost 112.1 Mbit/s; with 17, 99.7.
- **Clear, partly cloudy and cloudy days:** one small soft cloud in front at +2.0, at the left above the high number (about 1.5 by 0.7 cm), and two far back at -6.8 and -7.5, high up, larger and dimmer; each drifts across and back once a turn (0.22, 0.4, 0.35 cm), its puffs swelling a little. Grey on cloudy days, whiter on clear and partly cloudy ones. The front cloud is whole inside the window and wholly above the high number from every view all the turn (test). One draw call, drawn with the brighter of cloud and picture so the puffs merge without glare. The sun and the cloudy sky as they were.
- **The pair's light on the shelf** (every weather), as the countdown's: two PointLights before and behind the pair's middle, fading with it, out of the picture at Home 2. Brightest spot on the books from the centre view: rain day grey 52 to 65, cloudy day 79 to 90 (with the cloudy sky's light); Home 2 30.
- Storm and snow otherwise unchanged (the snow's 85 old flakes still cross the numbers; not asked).

**Measured** (2 s cost takes, the programme's encoding; limit 110): rain day 68/45 94.6 Mbit/s at frames 700 to 759, 99.7 at 735 to 794 (edge-on, its worst), 108.5 at 960 with all 34 streaks before thinning; cloudy 50/40 78.9 and 82.8; clear 81/69 82.5 (the fifth take's 78.2); rain chance 82 % 53.4 (was 46.2). The two front drops on a rain day cost 2.8; a slower near third saves nothing; thin near streaks save 5. The moving looks (whole staying loop, Mac only, the look's quicker encoding): `loops/out/looks/rain-depth-82-final/rain-depth-82-final.mp4` 69.1 Mbit/s, 121.0 MB; `loops/out/looks/temps-rain-68-45/temps-rain-68-45.mp4` 105.4 Mbit/s, 184.5 MB; `loops/out/looks/temps-cloudy-50-40/temps-cloudy-50-40.mp4` 83.3 Mbit/s, 145.7 MB.

**Checks [verified]:** `living-frame` tsc clean, vitest 414 (`test/tempsLayers.test.ts` new, 7; `test/rainDepth.test.ts` 9). The other views, the same 53 pictures against the rain chance's run: 31 identical; the 22 that differ are the temperatures' and the rain chance's shown frames, and the rain chance's three Home 2 frames, which that earlier run had in the one-level fault's state (`a5ebcbcb…`) and are now the true Home 2 (`7cf8c73d…`). `programme-home-check.mjs` twice (before and after the thinning): Home 1 9 and Home 2 14 pictures identical. Home 2 of the rain day and the cloudy day in the stills: `7cf8c73d…`.

**Pictures** (`loops/out/countdown-deeper/`): `temps-stills/` (rain day, cloudy day and rain chance at Home 2, faded in, turning and at the back, views 0, 8, 33, 57, 65; clear, partly cloudy, storm and snow at 840), `temps-rain-half/` (the rain day after thinning, with the edge-on frame 735).

**Not done:** nothing put on the Go; no programme clips filmed.

## 2026-12-17 12:14 EST: the one-level fault found and fixed: the shelf's wood was drawn at every load (builder, Opus 5.5)

**Cause [verified]:** the shelf's wood (and its two book covers) were drawn on a 2D canvas at every page load (`living-frame/src/scene/textures.ts`: 160 anti-aliased grain lines). Now and then Chrome's GPU canvas laid a few of those lines down differently: that load's wood texture had other pixels (SHA-256 `64d0444e…` against the usual `8a3a1901…`; all ten other canvases the same), and every picture of that load was one level off on the wood. A bad load is the same picture every time: Home 1 `79179ec4…` and Home 2 `a5ebcbcb…`, as on 4 Dec and twice on 17 Dec.

**Where the pictures differ** (good and bad Home 2 of the same frame, `loops/out/flake/before-plan/projector-f240-*`): only the wood, the back wall's grain lines and the board, in every view (863 to 1,789 pixels a view, most in the middle views), at most one level; 22,461 bytes of the woven picture. Books, projector and beam identical.

**Made to happen** (`weather-show/tools/flake-probe.mjs`, new: one frame or a plan of scenes over many page loads, the lock per run; records md5s, the WebGL renderer, the page's and the dev server's logs and a hash of every 2D canvas, and keeps the picture of every new md5):
- before: 49 loads of the temperatures' Home 2, all good; 33 loads of the proof's 11 scenes (3 runs), 1 bad (the projector, run 2): 1 of 82.
- after: 50 and 33 loads of the same, all good: 0 of 83.
- Keeping the shelf's canvases on the CPU (`willReadFrequently`) does not land on either state: a third picture, 1.1 million bytes off, max 2.
- Drawing the wood 200 times in a quiet page gives the good pixels every time: the other drawing comes with the conditions of a whole page load.

**Fix** (lands on the stored pictures' state; no take or home picture needs making again): the wood and both covers are drawn once and kept as pictures in `living-frame/src/scene/baked/` (`weather-show/tools/bake-shelf-textures.mjs`, new: draws each until its pixels are those every stored picture was made from, writes a plain RGBA PNG and checks it read back through an image). The page loads those instead of drawing (`textures.ts`; three r184 uploads an sRGB picture without colour conversion); the offline page's `ready` waits for them (`offline.ts`). The drawing code stays (`drawWood`, `drawCover`) for the bake. The live page shows the shelf a moment later at start (the three pictures load in a few milliseconds).

**Checks [verified]:** `living-frame` tsc clean, vitest 414. The 53 pictures of the other views: 52 identical to the last run, and the 53rd (the rain day at 700, changed by the thinning after that run) identical to the committed code's. `programme-home-check.mjs`: Home 1 9 pictures `499d12cd…`, Home 2 14 pictures `7cf8c73d…`, all identical.

**Left as they are:** the numbers' halo pictures (two 2D canvases with a blur, drawn at every load) only reach shown frames, not the home pictures the daily job compares; their hashes were the same in every one of the 165 loads.

## 2026-12-17 12:30 EST: the temperatures' snow, clear, partly cloudy and storm days in depth (builder, Opus 5.5)

The orchestrator's three points after the rain and cloudy days. Same branch. Numbers, beam and Home 2 as they were. All of it with `pair` and `beam=full` (the programme's temperatures) only.

- **Snow days** (`countdownLayout.ts` `pairSnow`): in place of the 85 old flakes that crossed the numbers, the countdown's snow in depth without its middle layer (it would cross the pair). Behind: two of every three of the countdown's 24 (16, from -1.5 to -7.5; tumbling crystals nearer than -4.5, soft dots farther; larger, brighter and faster the nearer; catching the pair's blue near it). In front: three small soft flakes at +1.6, +2.3 and +2.9, low beside the beam's foot and well under the low number, each falling twice a turn through just the part where it shows and fading at its ends. The snow fades with the weather.
- **Clear days:** only the small white cloud in front; the sun's warm light on the wood and the books as it was.
- **Partly cloudy days:** the white one in front and the nearer one behind (-6.8), made light (0.3 against the cloudy day's 0.2).
- **Cloudy days:** unchanged.
- **Storm days:** the rain day's rain in depth (17 streaks behind, two low drops in front) in place of the storm's streaks; the storm's dim sky, its flashes and the bolt as they were.

**Measured** (2 s cost takes, the programme's encoding, at 735 where the pair is edge-on, the dearest moment; limit 110): snow 98.5 (95.0 at 700; with all 24 behind 104.3, with 12 96.1), storm 91.0, partly cloudy 91.6, clear 85.0. The moving look of the snow day 34/25 (whole staying loop, Mac only, the look's quicker encoding): `loops/out/looks/temps-snow-34-25/temps-snow-34-25.mp4`, 104.1 Mbit/s, 182.1 MB.

**Checks [verified]:** `living-frame` tsc clean, vitest 418 (`test/tempsLayers.test.ts` 11: the clouds for each kind; the snow day's flakes behind, none in the middle, the front ones inside the window from every view, under the low number, never across the beam from views 21 to 44; the loop closes). The 53 pictures of the other views against the fault's fix: 49 identical; the 4 that differ are the clear day's shown frames (two clouds behind removed), as meant. `programme-home-check.mjs`: Home 1 9 and Home 2 14 pictures identical. Home 2 of the snow and storm days in the stills: `7cf8c73d…`.

**Pictures** (`loops/out/countdown-deeper/`): `weathers-snow16/tSnow-views-sheet.png` (the snow day as kept: Home 2, faded in, edge-on, its back, turning; views 0, 8, 33, 57, 65), `weathers-stills/` (clear, partly cloudy and storm; its snow sheet is the 24-flake version before thinning).

**Flaws seen:** the storm's rain does not brighten with the flashes as the old streaks did (the sky still flashes); partly cloudy's cloud behind reads light grey rather than white where it passes over the dark book; from the outermost views a front flake or drop can pass in front of the beam's narrow foot (only views 21 to 44 are kept clear).

## 2026-12-17 13:31 EST: the owner's two countdown changes: the 8's side one wall; the snow behind no longer flat (builder, Opus 5.5)

The owner looked (via the orchestrator): "The 8 kind of looks like it's doubled ... double stacked"; "the snow in the back still looks really flat ... squashed like a pancake". Same branch.

- **The number's side, one wall** (all the numbers: the countdown, the temperatures, the rain chance): the soft glow round each number is a plane through the middle of the solid. Drawn after the number it lit the half of each side wall that lay behind that plane, with a bright line where it met the wall: two shades back to back, a grey rim and a white rim face-on from the outer views. It is now drawn before the number (`weather.ts` `buildHalo`), so the number's own surfaces cover it: the side is one shade that changes only with the way it faces, and the glow shows round the outline as before. Faces, sizes, places and turning unchanged.
- **The snow behind** (`countdownLayout.ts` `SNOW3.back`; the countdown's and the snow day's): no flake tilts any more (none tumbles; a crystal turns only in its own plane); the deeper the larger and softer and the dimmer: from 0.24 cm across at -1.5 to about 0.5 at -7.5, never under 4.2 times its own shift from one view to the next (`backFlakeRule`), so an eye that sees a few neighbouring views at once sees a round flake, not a low smear; six-armed crystals only nearer than -3; the same soft ring round each as round the flakes in front. Every flake keeps its place, depth and fall.
- **Judged on the eye's view:** views 32, 33 and 34 of a still averaged and enlarged three times (`owner-after/compare/*-avg32-34-x3-before-after.png`): before, each deep flake was three small dots side by side; after, one round soft flake.

**Measured** (2 s cost takes, the programme's encoding): countdown 8 62.4 Mbit/s at 700 (60.9 before), 63.4 at 735; rain day 97.6 at 735 (99.7); snow day 99.0 at 735 (98.5). Limit 110.

**Checks [verified]:** `living-frame` tsc clean, vitest 419: the snow behind no deeper flake smaller than four times its shift per view, larger, softer and dimmer with depth, crystals only nearer than -3, none tumbling; every flake (all layers and the snow day's) drawn as tall as it is wide (0.9 to 1.1) in every frame; the loop closes. The 53 pictures of the other views: 34 identical; the 19 that differ are the temperatures' and the rain chance's shown frames (the numbers' sides), as meant. `programme-home-check.mjs`: Home 1 9 and Home 2 14 pictures identical.

**Pictures** (`loops/out/countdown-deeper/`): `owner-after/strip8-sheet-before.png` and `strip8-sheet-after.png` (every 5 degrees from 60 to 120, views 0, 33, 65); `owner-before/` and `owner-after/` `c8-views-sheet.png`, `tSnow-views-sheet.png`, `r82-views-sheet.png` (views 0, 8, 32, 33, 34, 57, 65); `owner-after/compare/` the averaged pictures before and after (the countdown at 630 and 840, the snow day at 700 and 840).

**Flaw:** a six-armed crystal's own outline is about 15 % taller than wide when an arm points up (its drawn disc is round); the near crystals behind are small (about 0.25 cm across).
