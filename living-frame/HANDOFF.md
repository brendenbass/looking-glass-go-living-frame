# living-frame: handoff

## 2026-11-30, 19:53 EST: offline mode for the loop maker (`?offline=1`)

For work A of `PLAN-standalone-loops.md` (Opus 5.5). The loop maker (`../loops/make-loop.mjs`,
see `../loops/HANDOFF.md`) renders the scene off the screen in its own headless Chrome; this is
the page's side of it. **Without `?offline=1` nothing changes**: the configuration is exactly the
default (tested, also for the kiosk address), and every new branch in `main.ts` is behind
`config.offline`. **`dist/` was NOT rebuilt** (the owner's frame serves it, and it does not need
this hook); the loop maker uses its own dev server.

- **`src/offline.ts`** (new): `OfflineController`, exposed as `window.__frame.offline` only in
  offline mode. The animation loop draws nothing by itself; the tool calls `step({ frameMs,
  toStep, play })` (the living layer's update at the frame's scene time, then an action if one
  starts, then the cat in SIM_DT steps up to `toStep`), `capture({ url, tag, quilt, canvas })`
  (draws on the next frame of the Looking Glass session through the page's one renderer, lets the
  library interlace, then in a microtask of the same task reads the library's quilt framebuffer and
  the canvas with `readPixels` and posts the raw bytes to the tool's collector), `preview()`
  (before the session: the library's centre view, small, for the loop search), `resetCat()`,
  `enter()`, `exit()`, `setInline()`, `setCatShown()` (for a cat-less background picture) and
  `info()`. Pure helpers, tested: `stepsForFrame`, `hashNumbers` (a fingerprint of the cat's
  state, returned by `step` so runs can be compared), `blockBridgeSocket` / `BlockedSocket`.
- **`src/config.ts`**: `FrameConfig.offline` (default false); `?offline=1` applies
  `applyOfflineDefaults` before other parameters: no camera, microphone, director, simulation,
  panel or library panel, kiosk off, and `calibration=saved` (this Go's saved file). `kiosk`,
  `camera`, `mic`, `director`, `simulate`, `debug`, `lgpanel` and `calibration` are then ignored
  with a warning. `offline=0|1` added to the help list.
- **`src/main.ts`**: `drawStill(roomTimeS)` is the drawing half of `frame()` with no time passing
  (the cat and living layer are stepped by the tool) and the room's slow drifts (key light sway
  73 s, interior drift 97 s and 41 s) at `roomTimeS`, which offline mode holds at 0 so they cannot
  jump at a loop's seam. In offline mode: the loop callback is the controller's, `layout()` and
  `flash()` do nothing (the tool owns the canvas size; no label may enter a frame), the kiosk
  popup guards are installed and the library's socket to Looking Glass Bridge (`:11222`) is
  replaced by one that fails at once, before the library loads; no panel or keys.
  `frame()` itself is unchanged (one comment added).
- **`src/debug.ts`**: `__frame.offline` is added only in offline mode.
- **Memory** (after the first full run used about 11 GB): the page reads into one reused buffer per
  purpose and has one frame in flight (a capture resolves only after its posts complete); the
  browser's copies of each posted frame are collected by the loop maker after every frame
  (DevTools `HeapProfiler.collectGarbage`), which keeps this renderer at about 0.4 GB (it grew past
  4 GB before); `exit()` frees the buffers. Figures for the whole run: `../loops/HANDOFF.md`.
- **Checked in the browser** (headless Chrome 158, ANGLE Metal on the M5): calibration "saved"
  LKG-E00000, Bridge "unreachable", no popup, quilt framebuffer 4092x4092 or 2976x4092 read whole,
  canvas drawing buffer exactly 1440x2560 at every read, the cat's fingerprint identical across
  runs and Chrome launches, the same frame drawn twice gives identical quilts.
- **Tests**: 165 -> 179 (`test/offline.test.ts`: the address with and without offline mode, the
  kiosk address unchanged, ignored parameters, the step maths, the fingerprint, the Bridge blocker
  alone and under the page's own Bridge observer). Type-check clean.
- **Not verified**: anything on the Go. The headless Chrome's colours are the WebGL buffer's bytes;
  what the Go shows through Chrome's colour management (the live path) was not compared.

## 2026-11-28, about 12:00 (revised 12:08 and 12:45): an open hand is a hello, a wave is held while the cat is busy, wave counts, and the wave's thresholds as settings (builder W)

From `PLAN-activity.md`, part 3 and review points 3, 4 and 6 (Opus 5.5), then two follow-ups from
the orchestrator: the wave's pixel floor set for 2 px of jitter (16 px) and made a page setting
(12:08); after the owner's first real numbers (the build went live at 12:33), the shoulder-width
threshold made a setting too and the record taught to report jitter (12:45). The detector itself
changed in `perception/` (see `perception/HANDOFF.md`). **`dist/` was NOT rebuilt** (the owner's
frame was running and serves it): none of this is live until `./frame stop`, `./frame build`
and a start, on the owner's word. Nothing sent to the director changed.

- **Open hand** (`src/viewer/reflexes.ts`): an `open_palm` gesture (the library's, held still
  0.7 s) plays `paw_wave` like a `wave`, under the same 4 s gap shared by both. The panel's
  reflex line reads "open palm: played". Other hand gestures still do nothing locally.
- **Held wave** (`src/behaviour/conductor.ts`): `wave(kind, personId)` returns "held: beat
  playing" or "held: walking" instead of "suppressed: ..." and keeps one pending wave-back (a
  newer one replaces it). Each frame it is played as soon as the cat is free (no beat, not
  walking or leaving, not away, not asleep), or dropped after `WAVE_HOLD_MS` = 6 s, or when the
  person who waved leaves (or everyone has). Departures come from the reflexes only while the
  camera is "ok". Asleep and away still suppress at once, unchanged. When a held wave plays, the
  settle-to-rest wait restarts, so the 10 s one-shot cap cannot cut it short after a long walk.
  Arrivals (`acknowledge`) are unchanged.
- **Wave threshold settings** (`src/config.ts`, `src/viewer/senses.ts`): `?waveMinPx=<whole
  number 4..80>` and `?waveMinSW=<0.08..0.60>` become perception's `core.wave.minSwingPx` and
  `core.wave.minSwingSW` (passed by `perceptionTaskOptions` as `core: { wave: { ... } }` with only
  the ones set, again at every rebuild). Unset passes nothing (the library's 16 px and 0.28 SW).
  Out of range, not a number (for `waveMinPx` also not whole) or empty: ignored with a warning,
  never clamped. The panel's Settings line shows them when set. In kiosk mode they come from the
  launcher (`./frame start --page "waveMinPx=10&waveMinSW=0.15"`, or `"page": { ... }` in
  `kiosk/frame.config.json`): a restart, no rebuild. **Tuning**: (1) hold a raised hand still
  for a few seconds at the usual distance and read the last record's `jitterPx` in `./frame
  status`; `waveMinPx` about 6.5 × that, rounded up. (2) `waveMinSW` a little below the
  `swingSW` of near misses with `swingsAtHalf` of 2 or more. (3) At that distance the larger of
  `waveMinSW` and `waveMinPx / shoulderPx` decides.
- **Heartbeat** (`src/kiosk.ts`, new `src/viewer/waveTally.ts`): `senses.wave = { arms, waves,
  palms, held, last: { agoMs, swingSW, swings, shoulderPx, counted, why, jitterPx, swingsAtHalf }
  | null, minPx, minSW, jitterPx }`, present whenever `senses` is (not when it is null). The agreed
  fields come first; the rest are additions from the follow-ups: `minPx` / `minSW` (the
  thresholds the running detector uses, read from the live perception instance's
  `core.cfg.wave`), `last.jitterPx` (one decimal, null when the raise was too short to tell),
  `last.swingsAtHalf`, and the top-level `jitterPx`, the median of the episodes' finite jitter
  figures since the page loaded (over the latest 1000 episodes, so it cannot grow without bound;
  one decimal, null before any). Every episode with a jitter figure counts, waving ones too, so
  it reads above the camera's jitter when most raises were waves; the clean reading is a held-
  still hand's `last.jitterPx`. `arms`/`waves` count perception's raised-arm
  episodes since the page loaded (across perception rebuilds); `palms` the open hands answered;
  `held` the waves (or palms) answered late. `swingSW` is rounded to 0.01, `shoulderPx` and
  `agoMs` whole. Builder C's `./frame status` reads exactly this shape (`kiosk/lib/activity.mjs`,
  `waveLine`). Episodes reach the page by `Senses` -> `SensesSinks.onArmEpisode` (only from the
  live perception instance) -> `LivingFrame.waveTally`; wave-backs by the conductor's new
  `onWaveAnswered(kind, heldMs)` hook.
- **Tests**: 137 -> 165. `test/options.test.ts` (8: `waveMinPx` and `waveMinSW` each absent,
  good values, bad values ignored with the warning, listed in the help),
  `test/networkSenses.test.ts` (each reaches createPerception, alone and together, and survives a
  rebuild; unset passes no `core`), `test/waveTally.test.ts` (3, with the jitter median: odd and
  even counts, unmeasurable raises skipped, the 1000 cap), `test/stage.test.ts` (8: played at once, held through a walk and a
  beat, the paw wave plays its full length, dropped after 6 s, one at most, the person leaving,
  asleep and away unchanged, a beat that ends with the cat away), `test/reflexes.test.ts` (5,
  wired as in `living.ts`: open hand, the shared gap, held during a walk and counted, dropped
  when the person leaves, not dropped by a stall), `test/kiosk.test.ts` (the `senses.wave` shape
  with every addition and the key order, null and absent cases; perception's `ArmEpisode` fits the
  tally), `test/networkSenses.test.ts` (episodes from the live instance only). Two expectations changed on purpose: a wave during a beat or a walk is now "held",
  not "suppressed". README: reflexes, heartbeat (with the tuning recipe), the `waveMinPx` row,
  `gestureHz` wording, checklist step 4.
- **Not verified**: anything on the Go, with a person or with a camera. How the late paw wave
  looks right after a hop or a walk ends needs the owner's eyes.

## 2026-11-27, about 23:30: the heartbeat says what reading the camera costs; camera-model options (framerate plan, step 1)

From `PLAN-framerate.md` step 1 (Opus 5.5). No change to what the page does by default: every new
option is unset unless given, and an unset option passes nothing to the perception library.
`perception/` untouched.

- **Heartbeat** (`src/kiosk.ts`): two optional fields, still `v: 1`. `senses` (or `null` when the
  page is not reading the camera, i.e. no perception instance with a video) is built by
  `heartbeatSenses()` from perception's own live `stats`: `people`, `sourceFps`,
  `inferenceMsPerSecond`, `deferredRuns` (a running total), `delegate` (the first loaded model's,
  in the order pose, gestures, faces; "" before any has loaded), and `tasks.{pose,gestures,faces}`
  = `{ status, targetHz, rateHz, avgMs, maxMs }` exactly as perception keeps them (`avgMs` is
  perception's running average, `maxMs` and `rateHz` its last full second). `frame` =
  `{ avgMs, p95Ms, worstMs }` over the last 5 s (`HEARTBEAT_FRAME_WINDOW_MS`), by
  `heartbeatFrame()` from `app.frameStats.summarize()` (src/stats.ts, the same percentile code the
  benchmark uses; `null` when no frame was drawn). Numbers rounded to 0.1 (counts and
  `inferenceMsPerSecond` whole); anything not finite reads 0. `heartbeatBody()` adds a field only
  when its input is given, so the old shape is unchanged for callers that do not pass them.
- **Options** (`src/config.ts`, `src/viewer/senses.ts`): `gestureHz`, `faceHz` (0 switches the model
  off; otherwise clamped 1..30; an empty value is ignored with a warning rather than read as 0)
  and `senseDelegate=gpu|cpu` (any case; others ignored with a warning) beside `poseHz`.
  `perceptionTaskOptions()` maps them to createPerception's `pose`, `gestures` / `faces`
  (`{ hz }` or `{ enabled: false }`) and `delegate` ("GPU" / "CPU"); `Senses.rebuild()` uses it.
  The panel's Settings line shows them. README "URL parameters" documents them.
- **Tests**: 118 -> 132. `test/kiosk.test.ts` (body with and without the fields, null cases,
  rounding and delegate choice, frame times from a real `FrameStats`, and a type check that
  `PerceptionStats` fits what the heartbeat reads), `test/options.test.ts` (defaults, ranges, 0 =
  off, bad values, kiosk mode, help list), `test/networkSenses.test.ts` (unset passes nothing; set
  values reach createPerception and survive a rebuild; `perceptionTaskOptions`). Type-check clean.
- **Not done**: `dist/` was NOT rebuilt (the owner's frame serves it; a build check went to a
  scratch folder and was removed). The running kiosk page sends none of this until `./frame build`
  and a reload. Not checked on the Go or with a real camera.

## 2026-11-27, about 17:45: the director label reads "AI on" / "AI off" (builder C, HomeKit plan)

The director's status may now carry two optional fields, `aiMode` and `aiAvailable`
(`shared/protocol.ts`, no version change; see `homekit/PLAN.md`). The page:

- `src/director/validate.ts`: `validateStatus` keeps `aiMode` and `aiAvailable` when they are
  booleans (and rejects the status if either is present and not a boolean); new
  `directorModeLabel(status)` returns "AI on" / "AI off" from `aiMode`, or the mode ("mock",
  "live") when the field is absent (an older director).
- `src/ui/panel.ts`: the Director chip and the Director section's "Connection" line use that
  label. Nothing else in the page changed (the heartbeat still sends the connection state).
- `test/validate.test.ts`: one new test. 118 tests pass, type-check clean, `npm run build` done at
  17:42 (so `dist/` was rebuilt; the running kiosk page picks it up at its next reload, and the
  label is only in the panel, which kiosk mode hides).

## 2026-11-27, about 16:45: lid shut (kiosk mode) and the G100 over the network (builder B)

Worker task: the page side of "work with the laptop shut, relying on the G100 for camera and
microphone". **Done and checked in the browser pane and against a local test relay; not checked
on the Go or with the lid shut** (see "Not verified"). Only `living-frame/**` and
`perception/README.md` were edited; no npm package added; `shared/protocol.ts` untouched.
Backup of `living-frame` and `perception` from before this work (no node_modules, no dist):
`/tmp/scratchpad/builder-b/living-frame-perception-before-kiosk-2026-11-27.tar.gz`
(scratch space: copy it to `backups/` if it should be kept).

Tests: living-frame 72 -> 117 passing (45 new), types clean, build ok (`dist/` rebuilt at the end);
perception 150 passing (README only).

### What was built

- **Kiosk mode, `?kiosk=1`** (`src/kiosk.ts`, `main.ts`, `style.css`, `config.ts`).
  - Options: `applyKioskDefaults` runs before any other parameter: no panel, inline view forced
    to lenticular, library panel off, camera and microphone auto-start from the network camera.
    `camera=0`, `mic=0`, `cameraSource=`, `micSource=`, `cameraUrl=` and everything else still
    apply; `inline`, `debug`, `lgpanel`, `simulate` are ignored with a warning.
  - **Popup prevention** (`installKioskGuards`, installed in `boot()` before the library is
    imported): `window.open` is redefined on `window` as a non-writable, non-configurable function
    that opens nothing, returns null and counts the attempt; `getScreenDetails` is deleted from
    `window` (and its prototype chain) so the library takes its no-placement path and Chrome is
    never asked for Window Management (if it ever cannot be deleted, it is shadowed by a function
    that rejects with NotAllowedError, which `lookingGlass.ts` already handles). The library
    checks `popup` for null before every use, so the session runs with no popup. `alert`,
    `confirm`, `prompt` are swallowed and logged.
  - Layout (`FrameApp.layoutKiosk`): `#stage` and the canvas `position: fixed` at (0, 0),
    `screenW x screenH` CSS pixels from the calibration, no margin, border, transform, filter or
    zoom; pixel ratio 1 and a `screenW x screenH` drawing buffer before the session (the library
    keeps it at that size during the session). Black page, `cursor: none` everywhere, panel and
    toast `display: none`. No keyboard shortcuts and no panel are installed (`app.ui` is null).
  - `KioskController` (1 s tick): enters the session at once and whenever it is not presenting
    (3 s after an end, then 3, 6, 9 ... up to 15 s apart after failures); library unavailable ->
    reload after 30 s; WebGL context lost -> reload after 3 s; frame loop wrapped in try/catch
    (kiosk only) with errors counted, 30 in 10 s -> reload; no frame for 10 s while visible ->
    restart the animation loop; reloads spaced to at least a minute after three in five minutes
    (sessionStorage); screen wake lock taken on start, on becoming visible and retried every 10 s;
    sensors that should be on and are not are started again every 30 s; uncaught errors and
    rejections logged once per distinct message; `boot()` failure in kiosk -> reload after 30 s.
  - Pixel exact (`isPixelExact`): `innerWidth === screenW && innerHeight === screenH &&
    devicePixelRatio === 1`, canvas buffer `screenW x screenH`, canvas rectangle exactly
    (0, 0, screenW, screenH). Logged on every change; in the heartbeat.
  - Heartbeat (`HeartbeatSender`): `POST /kiosk/heartbeat` every 5 s, exactly the agreed body;
    a non-2xx answer or network error backs off 10, 20, 40, then 60 s, with one console line per
    change between reachable and not.
  - Live status: `window.__frame.kiosk` (guards, sessions started, enter failures, wake lock,
    pixel exact, frame errors, uncaught errors, reload scheduled, heartbeat counters and last body).
- **Network camera** (`src/viewer/whep.ts`, `senses.ts`, `living.ts`, `ui/panel.ts`).
  - `NetworkFeed`: one connection at a time, shared by camera and microphone
    (`acquire`/`release`, closes when both release). Receive-only video + audio transceivers,
    `iceServers: []`, `bundlePolicy: "max-bundle"`, the offer sent after ICE gathering (2 s cap,
    no trickle), `jitterBufferTarget = 0` and `playoutDelayHint = 0` on both receivers. 201/200
    -> answer applied, `Location` resolved against the endpoint and remembered; streams offered
    only once the peer connection is "connected". The audio stream is held in a muted, playing,
    detached `<audio>` (`volume 0`) for Chrome's remote-audio quirk.
  - Reconnects on: failed / closed connection, "disconnected" for 5 s, an ended track, no
    "connected" 15 s after the answer, no answer in 10 s, network error, any non-201/200 (503's
    JSON `error` sentence becomes the error text), an answer with neither picture nor sound, and
    `reconnect(reason)` from Senses. Waits 2, 5, 10, then 30 s forever; a connection that lasted
    10 s starts the waits over. Teardown closes the peer, stops the tracks, drops the audio
    holder and sends `DELETE` to the `Location`; a session answered after a close is DELETEd too.
  - `Senses`: `config.camera.source` / `config.microphone.source` (`device` | `network`); new
    states `connecting` and `retrying`; `setCameraSource` / `setMicSource` restart a running
    sensor on the new source. A new connection rebuilds the perception instance with its tracks
    (video-only stream as `source`, audio-only stream as `audio.source`,
    `releaseMicrophoneOnStop: false`); the network FOV (`networkFovDeg`, 120) is used for network
    frames. Perception reporting the camera `stalled` for 5 s (page visible) -> `feed.reconnect`;
    the microphone's stall does the same only when the camera is not on the connection, and never
    for "paused by the browser".
  - **Behaviour change for both sources:** `rebuild()` now reports `{state: "off"}` to the sinks
    whenever no perception instance is left. Before, turning the camera off (or anything that left
    no instance) left the last "ok" with the reflexes, because the disposed instance's own "off"
    is filtered out; presence now goes to "unknown" at once.
  - Panel: Camera source / Microphone source choices, a "Network camera" status row, the source in
    the pills ("ok · network", "retrying · network"), a banner while the feed is retrying, the FOV
    line marked as an estimate.
- **Options** (`config.ts`): `kiosk`, `cameraSource`, `micSource`, `cameraUrl` (path on this
  origin or http(s) address; `//host` refused), `camFov` now applied after all other parameters to
  the camera source chosen in the address. Constants: `DEFAULT_NETWORK_CAMERA_URL`,
  `DEVICE_CAMERA_FOV_DEG` (70), `NETWORK_CAMERA_FOV_DEG` (120, with the reasoning).
- **Dev relay** (`vite.config.ts`): a small middleware forwards `/camera*` and `/kiosk/*` from
  5173 to `http://127.0.0.1:5180`; when nothing answers it returns 503 JSON
  `{"error": "the launcher's camera relay is not running (nothing answers on 127.0.0.1:5180)"}`
  (or "the launcher is not running") and logs nothing. Not `server.proxy`, which logs a stack per
  refused request. Note: saving `vite.config.ts` made the running 5173 server restart itself (Vite
  watches its config); the owner's tab reloaded and showed no errors afterwards.

### Interface with the launcher (builder A)

- Serve `living-frame/dist/` at the root of `http://localhost:5180` (assets are referenced as
  `/assets/...`); open `http://localhost:5180/?kiosk=1` (plus any options below).
- `POST /camera/whep`, body = SDP offer, `Content-Type: application/sdp`. The offer is
  recvonly video + audio, bundled, with all candidates included (host candidates may be
  `.local` mDNS names; MediaMTX copes by learning the peer-reflexive address). Success: `201`
  (200 also accepted) with the SDP answer as the body; `Location` optional, best relative and on
  the same origin. Not ready: `503` with `{"error": "<plain sentence>"}` (shown as the camera's
  error; retried 2, 5, 10, then every 30 s). Anything else is also retried and shown as "the
  camera relay answered <status> <text>" unless its body is JSON with `error`.
- `DELETE <Location>` when the page closes the connection or replaces it. It often reaches the
  relay after the closed peer connection, so MediaMTX answers 404 ("session not found"); that is
  harmless.
- `POST /kiosk/heartbeat`, `Content-Type: application/json`, every 5 s, any 2xx counts. Body,
  exactly: `{ v: 1, at, kiosk: true, fps (one decimal), views, hologram:
  "active"|"starting"|"idle"|"error"|"unavailable", hologramError (string|null; "WebGL context
  lost; reloading" after a context loss), window: { innerWidth, innerHeight, devicePixelRatio,
  canvasWidth, canvasHeight, pixelExact }, camera, cameraError, mic, micError, director, cat: {
  entry, action, drawn }, visible }`. Values: `camera` is off | requesting | connecting | loading
  | running | stalled (running but no frames) | retrying | denied | no camera | failed; `mic` is
  off | requesting | connecting | starting | running | stalled | retrying | denied | no
  microphone | failed; `director` is off | connecting | open | waiting | "switched off".
- Address options: `kiosk=0|1`; `camera=0|1`, `mic=0|1` (auto-start; both default 1 in kiosk);
  `cameraSource=device|network`, `micSource=device|network` (network in kiosk); `cameraUrl=<path
  or http(s) URL>` (default `/camera/whep`); `camFov=<deg>` (field of view of the chosen camera;
  network default 120, an estimate); `camYaw`, `camPitch`, `camMirror`, `poseHz`; `director=0|1`,
  `directorPort=<n>` (default 8787); `cat`, `views`, `lights`, `catSize`, `wallGlow` and the other
  scene options as listed in README.md. Ignored in kiosk: `inline`, `debug`, `lgpanel`, `simulate`.
- Chrome needs, for the unattended page: `--autoplay-policy=no-user-gesture-required` (without it
  a fresh profile's AudioContext starts suspended and the microphone shows "stalled: audio paused
  by the browser"; the pane happened to allow audio); a window exactly covering the Go at 1x
  (kiosk or app window full screen on the Go, zoom 100 %, e.g. `--force-device-scale-factor=1`);
  `--disable-background-timer-throttling --disable-renderer-backgrounding
  --disable-backgrounding-occluded-windows` so frames never pause; `--enable-logging=stderr` if the
  launcher wants the page's `[kiosk]` console lines (reloads, errors, pixel-exact changes) in its
  log. No camera, microphone or Window Management permission is needed with the network source.
- Stray traffic from my tests: builder A's server came up on 5180 while I tested. Around 16:31 my
  pane tab on 5173 (kiosk, not pixel exact) sent two heartbeats through the dev relay to it before
  I stopped them, and I sent one `curl` POST with body `{}` to `/kiosk/heartbeat` (it answered 204).
  Ignore those if they show up in its log.

### Verified, and how

All in the Claude app's browser pane (Chrome 156), tabs I opened and closed; `?director=0` so the
owner's director and tab were not touched. Test relay in scratch space: MediaMTX 1.21.3 on
127.0.0.1 (RTSP 28554 TCP only, WebRTC HTTP 28889, ICE UDP 28189, CORS `*`) fed by ffmpeg
(720p30 H.264 baseline, no B-frames, keyframe every second; Opus 48 kHz, 880 Hz tone 1 s on / 1 s
off). Page: `?cameraSource=network&micSource=network&cameraUrl=http://127.0.0.1:28889/test/whep&camera=1&mic=1&director=0`.

- Connection: offer to connected 164 ms on page load, 146 ms on a fresh start; first decoded
  frame 496 ms; perception camera "ok" 887 ms (models cached); microphone joining the open
  connection: running 42 ms after being asked. Source 1280x720 at about 30 fps.
- Sound: the level meter's dB followed the tone: about -12 dB during each 1 s tone, -88 to
  -114 dB in each 1 s gap. The classifier ran (2/s in the Worker).
- Chrome's quirk, measured in a clean tab: a remote audio track into an AnalyserNode peaked at
  0.000 without a media element and 0.365 once a muted `<audio>` held it. So the holder is needed.
- Nothing audible: the only media elements are the perception `<video>` (muted) and the holder
  (muted, volume 0, not in the page); perception's audio graph ends in a zero-gain node. (No one
  listened to the speakers; this is by construction.)
- Relay and publisher both killed: camera "stalled" after 2.4 s; "retrying" after 10.8 s with "the
  network camera stopped sending pictures for 5 s"; then "could not reach the camera relay at
  http://127.0.0.1:28889/test/whep (Failed to fetch)" at waits of 2, 5, 10, 30 s; MediaMTX's
  "no stream is available on path 'test'" shown as the reason when it answered 404 before the
  publisher was back; recovered by itself on the next 30 s attempt (31 s after the restart).
- Publisher killed for 5 s (after a connection of more than 10 s): stalled +2.4 s, fresh
  connection +7.6 s, retried 2 s later, microphone running +9.7 s, camera "ok" +10.0 s, i.e.
  5.0 s after the publisher was back. (This run is what led to the 10 s "healthy" rule: with
  30 s, a connection that had lasted 19 s kept the 30 s wait.)
- No leaks after three connections: one open peer connection (`peersCreated - peersClosed = 1`),
  one `<video>` in the page, no `<audio>` in the page; the relay showed each old session closed.
- Panel: Source rows, "ok · network" pills, the Network camera row, the FOV estimate note.
- Kiosk (`?kiosk=1&cameraUrl=...&director=0`): session "active" with
  `navigator.userActivation.hasBeenActive === false`; the library's `window.open` refused twice
  per session start, `popup: "none"`, `"getScreenDetails" in window === false`; canvas buffer and
  CSS size 1440x2560, rectangle (0, 0, 1440, 2560), no transform/margin/border/filter; panel and
  toast hidden, cursor none, black page; inline lenticular; camera and microphone running from the
  test relay; 60 fps with 66 views; `pixelExact: false` (pane window 745x930 at 2x), as expected.
- The canvas holds the interlaced picture: copied right after the library's blit, the green
  channel's autocorrelation along rows peaks at lags 6, 12 and 18 px, the lens period (491 dpi /
  80.73 lenses per inch = 6.08 px).
- Heartbeat body captured in the page: exactly the agreed shape (above).
- Session ended on purpose: back to "active" 4.8 s later, still no popup.
- Frame errors injected for 0.25 s (15 errors): the loop kept running (60 cat updates a second
  afterwards), no reload.
- Built page (`vite build` into scratch, served by `vite preview` on 127.0.0.1:28180, no relay):
  kiosk worked the same; the heartbeat got 404 and backed off with one console line; WebGL
  context loss (`WEBGL_lose_context`) -> "reloading in 3 s" -> reloaded -> session active, camera
  and microphone running again. The library throws once during the loss (`f is not iterable` in
  its blit); kiosk logged it once.
- Outside kiosk mode: `window.open` and `getScreenDetails` are the browser's own; Enter goes
  through the library's popup route exactly as before (in the pane it is refused by the denied
  Window Management permission, as before). The 72 earlier tests pass unchanged.
- Everything I started is stopped (MediaMTX, ffmpeg, the preview server); my tabs are closed and
  the owner's tab-1 is back in front, without errors.

### Not verified

- Anything on the Go, with the lid shut, or in a Chrome window that really is 1440x2560 at 1x:
  pixel exactness, the hologram's look through the lens, the frame rate there.
- The real G100: its stream through builder A's relay, its sound format, its keyframe interval
  (time to first frame depends on it), its field of view (120 is an estimate), and how it behaves
  on Wi-Fi drop-outs.
- Screen wake lock: refused in the pane ("Wake Lock permission request denied"); expected to work
  in the launcher's Chrome, not checked.
- Autoplay without a gesture in the launcher's Chrome profile (see the flag above).
- The frame-loop restart watchdog (no frame for 10 s while visible) was not triggered live.
- The dev relay against builder A's real relay (only the "not running" 503 and a forwarded
  heartbeat were seen).

### Weak points

- Perception's cost on the network camera's 720p frames in the pane: pose 27 ms a run at 12/s,
  about 35 % of the main thread (the pane kept 60 fps with the hologram on, but the Go is the
  real test). `?poseHz=` lowers it.
- The FOV of a 140-degree lens through a pinhole model: angles near the picture's edges will be
  off even after measuring.
- A long outage can mean up to 30 s before the next attempt (the agreed back-off).
- The stall-to-reconnect path is about 7 s (2 s perception watchdog + 5 s), and a brief "ok"
  in between restarts the 5 s (seen once: 8.4 s instead of 5 s).
- Every reconnect rebuilds the perception instance (models stay cached but are re-initialised,
  about 0.5 to 1 s).
- If the relay sends a picture but its sound track carries no packets, the microphone stays
  "stalled" while the camera works (by design: the picture is not dropped for the sound).
- The library still copies the 1440x2560 picture into its detached popup canvas every frame
  (`drawImage`), wasted work in kiosk mode; not removed (it would mean patching the library's
  canvas creation).

### What the orchestrator should check when the launcher is ready

1. Lid open, launcher running: open `http://localhost:5180/?kiosk=1` on the Go. The heartbeat
   says `hologram: "active"`, `pixelExact: true`, `window` 1440x2560 at 1, camera and mic
   `running`. Look at the Go: a sharp hologram, no extra window, no cursor, no prompt.
2. `window.__frame.kiosk` (DevTools on the kiosk window, or the heartbeat): `guards.popupsBlocked`
   is 2 per session start, `wakeLock: "held"`, `uncaughtErrors: 0`.
3. Clap near the G100: `living.sound.level` jumps; nothing is heard from the Mac.
4. Unplug the G100 for a minute and plug it back: camera `stalled` -> `retrying` with a plain
   reason -> `running` again within about 30 s, without touching anything.
5. Close the lid: the heartbeat keeps coming with `visible: true` and fps near 60; the hologram
   stays on.
6. Kill Chrome's GPU process or the page (or wait for the launcher's own tests): the page comes
   back in kiosk mode by itself.
7. Measure the G100's field of view in place and add `camFov=` to the launcher's address.

---

## 2026-11-27, about 00:40: the cat walks (messages, director, scene)

Worker task: make `shared/protocol.ts`, `director/` and this page work
with a contract 3 cat that walks, leaves through the walls and comes back. **All three parts are
done**; waiting for the orchestrator's review. The bench (`character-lab/`) was not edited;
`character-lab/entries/ember/` was not touched.

Backup taken before any edit (no git): `backups/living-frame-shared-director-perception-before-walking-2026-11-26.tar.gz`
(living-frame, shared, director, perception; no node_modules, no dist, no `.env*` files).

Tests: living-frame 55 (2 failing, 4 type errors) -> 72 passing, types clean, build ok;
director 155 -> 182; perception 150 -> 150 (one assertion changed to version 4).

## Done

- **A. Messages.** `shared/protocol.ts` is version 4: the bench's 22 actions in the bench's order,
  plus `V3_ACTIONS`, `TRAVEL_ACTIONS`, `EXIT_ACTIONS`. Why 4: every part validates beats
  strictly, so a version 3 page would silently drop each beat with a new action; with 4 the
  mismatch is refused once at hello (the director refuses hello 1-3 with `unsupported_protocol`).
  Until the 8787 director is restarted on the new code, pages on 8787 are refused at hello (they
  keep the stage they got on connect, and get no beats).
- **B. Director.** `director/src/roam.ts` (where the cat is believed to be; unprompted moves:
  wander, leave, float, come back, go home to sleep; every number exported and listed in
  `director/README.md`, "Walking, leaving and coming back"). `rules.ts` shapes every beat by
  place, adds fright exits and float accents. Gap 1 (arrivals inside the repeat gates) and gap 2
  (re-sleep sends nothing) fixed. Validation, prompt, schema and playback know the new actions.
  Env: `ROAM`, `ROAM_QUIET_S`, `ROAM_GAP_SCALE`, `ROAM_AWAY_SCALE` (not added to `.env.example`,
  which was left untouched). No paid call made.
- **C. Scene page.** `cat/host.ts` (contract 3: holder at the stage origin, `cat.setback` a z
  nudge clamped -3..+2, stage from `config.box`, sitting height `cat.height` / `?catSize=` /
  Tuning slider with rebuild, no reach sweep; shadow on the root bone, hidden while nothing is
  drawn, fading with lift, clipped at the walls; `where()`, `crossingTarget()`; contract 2 cats
  unchanged and ignore walking actions), `behaviour/beatPlayer.ts` (travels, exits, `away`;
  TRAVEL_CAP_MS 14 s), `behaviour/conductor.ts` (away is a rest the stage leaves alone; page's
  own return: `peek` 3 s after an arrival with no beat, `enter_*` after 8 min away; reflexes
  suppressed while walking or away), `behaviour/gaze.ts` (no reflex gaze while away),
  `scene/shelf.ts` (shadow control; wall glow inside the cover shader, no extra draw call,
  `?wallGlow=0` / panel switch), `main.ts` (local clipping set explicitly, `state.localClipping`,
  `setCatSize`, `setWallGlow`), panel (walk and ghost buttons, Where, Crossing, Wall glow, Cat
  size). README updated.
- **Browser checks** (own tab, `?directorPort=8788`, the `director-v3-test` mock director):
  `_example` walks, leaves, enters, floats; clipping in the plain view (backdrop none) and in
  all 66 quilt views (local clipping on vs off compared per view at 4092 x 4092); wall glow on,
  off, lights off, black backdrop; shadow fade and hide; size 5 and 4.5 cm; `entry-b` placement
  and reach unchanged (curl_sleep 1.63, lean_in 1.22 cm); director beat (wake + peek +
  acknowledge) played and `beat_done` sent; `sim` tool works on protocol 4.

## Next (for the orchestrator)

- Restart the 8787 director on the new code.
- On the Go: the size, the wall glow strength (`WALL_GLOW` in `scene/shelf.ts`), the roaming
  pace (`ROAM_GAP_SCALE`), and the hologram with a contract 3 cat.

## Decisions

- Version 4 (above).
- Contract 2 cats stay 7 cm and ignore the size setting (contract 2 never promised to scale).
- Away is a resting state the stage never undoes; the page's safety net returns the cat (peek 3 s
  after an arrival without a beat; enter after 8 minutes).
- Roam beats and summon beats do not restart the global cooldown; arrivals always reach a
  sleeping, away or far-off cat.
- A `curl_sleep` beat under an awake stage still holds 3 s and then idles (the stage decides the
  rest); the director never sends one under an awake stage.
