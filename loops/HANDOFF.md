# loops/: handoff

## 2026-11-30 19:53 EST: the loop maker, built and run (builder, Opus 5.5)

Work A of `PLAN-standalone-loops.md`. Nothing committed. Owner's guide: `README.md`. Every number
below comes from `out/cat-calm/cat-calm-66v-report.json` and `cat-calm-48v-report.json` (the
reports hold all of it, with ffprobe output per file).

### What was built

- `make-loop.mjs`: the command. Starts its own vite (port 5191, `--strictPort`, living-frame's own
  config) and its own headless Chrome (new headless, ANGLE Metal on the M5, throwaway profile
  under `--work-dir`, DevTools on a pipe so no debugging port is opened), opens
  `?offline=1&cat=ember&views=<66|48>&inline=lenticular`, and stops both by process number (their
  own process groups) at the end, on failure and on Ctrl-C. No npm dependencies.
- The page side is `living-frame/src/offline.ts` (see `living-frame/HANDOFF.md`, 30 Nov). The page
  draws nothing until asked; the tool steps the scene clock (`step`: the living layer at the
  frame's scene time, then the action if it starts on that frame, then the cat in 1/60 s steps, two
  per frame at 30 fps) and asks for a frame (`capture`), which the page draws through the library's
  session, reads with `readPixels` (quilt framebuffer and, with `--interlaced`, the canvas after the
  library's interlace pass) and posts raw to the tool's collector on 127.0.0.1.
- **Per-view cameras: the library's own path**, not re-derived. Each frame is drawn inside the Looking
  Glass session exactly as live: three's WebXR array camera with each view's projection and view
  matrix from `LookingGlassXRDevice.onFrameStart` (0.6.0), into the library's quilt framebuffer
  (view 0 bottom left). How it was checked: (1) the page's own "center" inline view (the library
  stretches tile `round(views / 2)` over the canvas) sampled at the tile grid matches quilt tile 33
  with a mean difference of 0.18 (largest 43, at edges, from the stretch's interpolation), against
  2.3 for tiles 32 and 34; (2) the cat's position in each of the 66 views (centroid of the pixels
  the cat changes, against the same frame with the cat hidden) follows the library's per-view
  offset `tan(viewCone * ((v + 0.5) / 66 - 0.5))` with r^2 0.99926; (3) the same frame drawn twice
  gives identical quilts.
- `lib/`: `cdp.mjs` (DevTools over the pipe), `procs.mjs` (vite, Chrome, stop by process group),
  `collector.mjs`, `plan.mjs` (scene clock, loop search, cross-fade rule), `pixels.mjs` (differences,
  quilt tiles, centroids, fits, contact sheet and its bitmap font), `naming.mjs`, `sidecar.mjs`,
  `ffmpeg.mjs` (capped recipes, decode, probe, PSNR), `memory.mjs` (the run's memory sampler).
- Tests: `cd loops && node --test` (33 pass): naming, sidecar, pixel maths, the scene clock, the
  loop search on a synthetic periodic signal, the cross-fade rule, every ffmpeg recipe (BT.601 tags,
  caps, trim and cross-fade frame maths), Chrome's flags, the command line, the memory parsers.

### The loop (`cat-calm`)

- **Length: 250 frames, 8.333 s, not 10 s.** The cat breathes at 0.24 Hz (4.17 s) and pulses its
  heart glow with each breath, so a 10 s loop (2.4 breaths) cannot close. The tool searches action
  times 4 to 16 s and lengths 8 to 12.5 s (`--length-range 0.8,1.25` of `--seconds`) on small
  renders of the centre view; the best closure is two breaths. Search cost (mean squared difference
  around the seam) 2.26 at 8.33 s against 11.24 for the best exactly-10-s loop; the score
  `cost x (1 + |n - 300| / 300)` picks 8.33 s. `--exact` forces 10 s (then the cross-fade will be
  needed). Chosen: loop from scene frame 201 (6.7 s after the cat is created), paw_wave at frame 255
  (1.8 s into the loop), still again from about 5.8 s. The 48-view run's search chose the same plan.
- **Seam, measured on the full 4092 x 4092 quilt (0..255 scale, R,G,B):** last frame back to the
  first: mean 0.143, largest 221, 99.9th percentile 25. Ordinary frame-to-frame changes in the still
  parts of the loop: mean of means 0.092, 95th percentile 0.505, largest 0.728; their largest pixel
  difference is 222 typically (single pixels on the cat's thin bright rim flicker as it breathes:
  the quilt has no anti-aliasing), so the "largest" number says little. Closure (the frame that
  would follow the last, against the first): mean 0.122. **No cross-fade was needed** (the rule:
  fade if the seam's mean exceeds 1.5 x the still steps' 95th percentile, 0.758, or its 99.9th
  percentile exceeds theirs, 198). Interlaced seam: mean 0.125. The cross-fade path (`--crossfade
  on`, or automatic when needed) was exercised on the 5 s trial: seam mean 4.13 before, 0.33 after.
- **Determinism:** the cat's state fingerprint (`step()`'s hash of every bone's transform, the light
  and the materials' uniforms) matched between the search pass and the capture pass at all 452
  frames; the fresh cat's fingerprint was the same (`560f2b3d`) in every Chrome launch today; the
  66-view run before and after the memory change produced identical seam numbers.

### Outputs (66 views, `--interlaced`; final run 19:41 to 19:48)

| File | MB | ffprobe |
|---|---|---|
| `cat-calm-h264_qs11x6a0.5625.mp4` (+ `.json`) | 25.1 | h264 High L6.0, yuv420p, 4092x4092, 250 frames, 8.333 s, 30/1, 24.1 Mbit/s, smpte170m/tv; PSNR 37.2 dB |
| `cat-calm-h265_qs11x6a0.5625.mp4` (+ `.json`) | 22.3 | hevc Main L6.0, yuv420p, 4092x4092, 250 frames, 8.333 s, 21.4 Mbit/s; PSNR 37.1 dB |
| `cat-calm-interlaced-66v-1440x2560.mp4` (no sidecar) | 22.0 | h264 High L5.0, yuv420p, 1440x2560, 250 frames, 21.2 Mbit/s, CRF 14; PSNR 27.4 dB |
| `cat-calm-interlaced-66v-1440x2560-hq.mp4` (no sidecar) | 56.0 | same, CRF 4, 53.8 Mbit/s; PSNR 27.5 dB |
| `cat-calm-interlaced-66v-1440x2560-444-reference.mp4` | 29.0 | h264 High 4:4:4, yuv444p, CRF 14, 27.9 Mbit/s; PSNR 36.9 dB |
| `cat-calm-interlaced-66v-1440x2560-frame0.png` | 5.0 | 1440x2560 RGB, full colour |
| `cat-calm-frame0_qs11x6a0.5625.png` (+ `.json`) | 8.7 | the quilt's first frame |
| `cat-calm-66v-contact-sheet.png` | 0.9 | view 33, one frame a second, labelled |

48 views (19:49 to 19:53, the same plan): `cat-calm-h264_qs8x6a0.5625.mp4` 18.3 MB (h264 High
L6.0, yuv420p, 2976x4092, 250 frames, 8.333 s, 17.6 Mbit/s, PSNR 37.2 dB),
`cat-calm-h265_qs8x6a0.5625.mp4` 16.3 MB (hevc Main L6.0, 15.6 Mbit/s, PSNR 37.1 dB), sidecars
with viewX 8, viewY 6, viewTotal 48; `cat-calm-frame0_qs8x6a0.5625.png` 6.6 MB,
`cat-calm-48v-contact-sheet.png` 0.9 MB. Seam mean 0.142 (no cross-fade), centre view 24 matches
(0.19 against 3.0 for 23 and 25), parallax r^2 0.99925 over 48 views.
PSNR is each file decoded as a BT.601 limited-range player does, against the lossless loop.
The sidecar (quilt videos): `{"movie": true, "quilt_settings": {"viewX": 11, "viewY": 6,
"viewTotal": 66, "aspect": 0.5625}}`, the form the code read of OpenGlass's `lkg-player`
(`config.c`) confirmed; the PNG's sidecar has no `movie`. One function, `lib/sidecar.mjs`.

### The interlaced picture: exactly 1440 x 2560, and what 4:2:0 costs

- **Exact size, no scaling:** the bytes are the WebGL drawing buffer of the page's canvas read with
  `readPixels(0, 0, drawingBufferWidth, drawingBufferHeight)` in a microtask right after the
  library's interlace pass (`onFrameEnd`), before the browser composites anything. The library sets
  the canvas to the calibration's `screenW x screenH` before that pass and draws its full-screen
  quad over `viewport(0, 0, drawingBufferWidth, drawingBufferHeight)`; at every one of the 266
  frames the tool checked that the canvas and its drawing buffer were both 1440 x 2560
  (`canvasExactEveryFrame: true`). No CSS size, device pixel ratio or screenshot is involved. The
  calibration is the saved file (LKG-E00000; pitch 80.7297, slope -6.6240, center 0.56438), forced
  by offline mode; Bridge is never contacted.
- **4:2:0 round trip** (first frame of each file decoded BT.601 limited, against the PNG; mean and
  largest difference per channel R, G, B): CRF 14 4:2:0: mean 5.49 / 2.89 / 6.43, largest
  151 / 78 / 181. CRF 4 4:2:0: 5.35 / 2.71 / 6.28, largest 150 / 79 / 180. 4:4:4 CRF 14: 1.79 /
  1.21 / 2.07, largest 50 / 37 / 47. **Raising the quality barely helps (2.5 times the bit rate for
  3 % less error): the loss is the halved colour resolution itself**, as the code read predicted
  (each sub-pixel carries a different view). Green suffers least (it carries most of the luma).
  Not measured: the Go's own chroma upsampling (the display engine's, or nearest-neighbour in its
  cache path); ffmpeg's default was used here.

### Memory (after the coordinator's request, 19:35)

The first full run used about 11 GB and pushed the Mac into swap. Measured causes and fixes:

| Process | Before | After | Fix |
|---|---|---|---|
| lossless quilt encoder during capture | 3.0 GB (5.6 GB seen by the coordinator) | 0.55 GB | libx264rgb ultrafast, `-tune zerolatency`, `rc-lookahead=0:sync-lookahead=0`, 2 threads, one queued packet |
| interlaced encoder during capture | 1.1 GB | none | the interlaced frames go to a raw file on disk (3.9 GB, deleted at once); never two encoders at the same time |
| Chrome renderer | 1.5 GB after 40 frames, 4.4 GB in the run | 0.41 GB | each post makes the page copy the frame; those copies are now collected after every frame (DevTools `HeapProfiler.collectGarbage`); no slowdown |
| the tool (node) | 0.5 GB | 0.70 GB peak (0.57 GB in capture) | two reused frame buffers, the seam measured streaming |
| final H.264 / H.265 quilt encodes | 6.5 / 4.6 GB (measured alone) | 1.97 / 2.25 GB | 2 threads, `rc-lookahead=10:ref=2` (H.264), `pools=2:frame-threads=1:rc-lookahead=5:bframes=2` (H.265); they run after Chrome has stopped |

**Peak of all the run's processes together, final 66-view run: 2,545 MB** (during the H.265 encode:
ffmpeg 2,254 + the tool 291). During capture: 2,281 MB (renderer 337, GPU 611, browser and others
77, vite 142, tool 567, lossless encoder 547). Sampled every 2 s by the tool itself (macOS `top`
MEM, i.e. physical footprint, plus `ps` for which process is whose; `report.memory` has the peak per
process kind and per phase) and confirmed by an independent `top` loop (same 2,545 MB peak).
Swap did not grow during the run. The capture also got faster: 0.49 s a frame against 1.09 s.

### Times (66 views with the interlaced canvas, final run)

Search 23 s; capture 131 s for 266 frames (0.49 s a frame: in the page 0.42 s, of which readPixels
of the quilt and canvas 0.36 s, the post 0.05 s, drawing all 66 views 0.8 ms of CPU); loop master
22 s; encodes: H.264 37 s, H.265 62 s, interlaced 17 + 22 + 29 s; PSNR and probes 35 s; total
406 s. 48 views (no interlaced canvas): capture 95 s (0.36 s a frame; readPixels 0.26 s), H.264
27 s, H.265 45 s, total 229 s, peak memory of all its processes together 1,926 MB.

### Weak or unverified

- **Colour tags in today's files:** matrix and range are tagged BT.601 limited (`smpte170m`, `tv`)
  in every video, but primaries and transfer read "unknown": with ffmpeg 8 the `-color_primaries`
  and `-color_trc` options did not reach the stream. Fixed after the runs (19:55) by setting them on
  the frames (`setparams` in `toYuvFilter`); checked on short encodes of all five recipes, which now
  read smpte170m for all four. The files in `out/` were not re-made; the next run tags all four.
  The Go's player sets no colour property and uses BT.601 limited by default (code read), so the
  pixels are unaffected either way.
- Nothing has been shown on the Go. The quilt videos' playability on the Go (4092 x 4092 needs
  `GL_MAX_TEXTURE_SIZE >= 4096` on its Mali-G31) and whether its hardware decoder keeps up with the
  interlaced files (21 and 54 Mbit/s, H.264 High L5.0) are untested.
- The loop is 8.33 s, not 10 s (above). If the owner wants 10 s exactly, `--exact` gives it with a
  cross-fade; not run.
- Colour: the page's bytes are sRGB as WebGL draws them. The live kiosk path goes through Chrome's
  colour management onto the Go; the Go's player shows the files' YUV through the display engine's
  BT.601 limited conversion. They were not compared on the panel.
- The room's slow drifts (key light sway, interior brightness drift) are held at their t = 0 values
  in the loop; live, they move over 41 to 97 s.
- The quilt has no anti-aliasing (as live), so single pixels on the rim flicker frame to frame; this
  is the same as the live page but makes "largest pixel difference" a poor measure.
- The live hologram's frame rate could not be read during the runs: the Go was not connected
  ("Looking Glass Go: NOT FOUND"), and `./frame status`'s page line was a 2-day-old heartbeat
  (58.4 fps) all evening. Each report keeps the status lines from before, during and after.
- The first 66-view run (19:19) put its throwaway Chrome profile in the system temp folder (the
  tool's default); it was deleted at the end. Later runs used `--work-dir` in the scratch folder.

### Beyond the brief

- With the code read's facts (coordinator, 18:58): sidecar in the player's form; the interlaced
  file is the main candidate, so there are two 4:2:0 versions (CRF 14 and CRF 4) and the 4:4:4 one is
  named `-444-reference` (Mac only); BT.601 limited, tagged, for every YUV file; an interlaced
  still PNG; the 4:2:0 round-trip measurement.
- A loop search (the brief's "measure the seam" became "choose where it closes"), PSNR of every file,
  a bit-exact check of the lossless loop masters against the captured frames, and the run's own
  memory sampler.
