# Living Frame

A three.js page that shows one small glowing ghost cat standing inside the bookcase cavity
behind a Looking Glass Go, rendered through Looking Glass's stock WebXR library
(`@lookingglass/webxr` 0.6.0 with three r184, the same pair Liteforms uses). The cat is
code-built and comes from the character bench (`../character-lab`) through its entry contract
(contract 3: the cat walks; contract 2 cats, which stay on one spot, still work); the page talks
to the local director over message contract version 4 (`../shared/protocol.ts`).

## Run

```sh
npm install
npm run dev        # http://localhost:5173 (strict port)
npm run typecheck  # tsc --noEmit
npm test           # vitest unit tests
npm run build      # typecheck + production build into dist/
```

The page imports TypeScript source from three sibling folders: the perception library
(`../perception`, with MediaPipe from `../perception/node_modules`, so run `npm install` there
too), the shared contract (`../shared`) and the character bench (`../character-lab`: its
contract `src/api.ts`, entry context, light clamp, protocol constants, stage lighting, and the
entries themselves). `vite.config.ts` allows serving exactly those folders, forces one copy of
three (`resolve.dedupe`, since entries import `three` from the bench folder) and builds Workers
as ES modules (the microphone's sound classifier). Restart the dev server after changing
`vite.config.ts`.

Looking Glass Bridge normally supplies the Go's calibration. Without it the
page still runs and says so in the status line.

## Calibration sources

The status line and overlay say which one is in use:

- `bridge`: live, from Bridge (it reads the Go's USB volume).
- `saved`: `src/calibration/saved-calibration.json`, the exact values Bridge
  returned for LKG-E00000 on 26 Nov 2026. Used whenever Bridge reports no
  device or is not running, so the lenticular alignment stays exact.
- `simulated`: approximate Go-shaped values, only if the saved file is missing.

`?calibration=saved` forces the saved file even when Bridge has a device
(`?calibration=simulated` forces the approximation). The saved serial does not
change the quilt: the library only uses the serial to pick a default quilt
when `columns`, `rows` and `quiltResolution` are unset, and this page always
sets all three from its preset table. If the Go is ever recalibrated, replace
the JSON file with Bridge's new answer.

## Three ways to run

1. **Plain page** (no session): the canvas shows the library's centre camera,
   at the Go's 9:16 aspect.
2. **Session without a Go**: press **L** (or the Enter button). The library
   renders the full quilt; the page canvas shows its inline view (centre view,
   quilt or the raw lenticular image; **I** cycles them).
3. **Session with the Go attached** (Chrome, Bridge running, Go in Desktop
   Mode as an extended 1440x2560 portrait display):
   - The first Enter may show Chrome's **window-management** prompt. Allow it:
     the library uses it to find the screen labelled `LKG-…` and open the
     hologram window there at full size. The overlay shows the permission
     state; the **Allow display access (G)** button asks for it ahead of time.
   - If a **small flat window** titled "Looking Glass Window (fullscreen me on
     Looking Glass!)" appears, it opened without that permission: click Enter
     again, or drag it onto the Go and double-click it.
   - If the permission is **denied**, the library opens no window at all
     (its `getScreenDetails()` call rejects and it does not fall back). Reset it
     in Chrome's site settings for localhost:5173.
   - On macOS keep "Displays have separate Spaces" on, and prefer not to make
     the hologram window a macOS fullscreen Space: when the main page is hidden
     Chrome stops its animation frames and the hologram freezes (library issue
     #52; Liteforms ships no workaround either). The overlay counts stalls and
     says when the page is hidden.
   - Keyboard shortcuts also work while the hologram window has focus.

## With the lid shut: kiosk mode and the network camera

With the laptop shut and only the Go connected, nobody can press a key and the Mac's own camera
and microphone are off. Two things in this page make that work; the launcher in `../kiosk`
(built separately) starts everything.

**Kiosk mode** (`?kiosk=1`). The launcher opens Chrome full screen on the Go at
`http://localhost:5180/?kiosk=1`, serving this page's build (`dist/`). In kiosk mode:

- The page itself is the hologram. The Looking Glass library already draws the interlaced
  (lenticular) picture into the page's own canvas; kiosk mode forces the inline view to
  "lenticular" and puts the canvas at the top-left corner at exactly the Go's size (1440 x 2560
  screen pixels), with no panel, no cursor and a black page.
- The hologram starts by itself when the page loads, with no click (checked: the page had never
  been clicked and the session started). If the session ends or fails to start, it tries again
  every few seconds.
- No extra window ever opens. Normally the library opens its own hologram window; in kiosk mode
  the page switches off the browser's ability to open windows before the library loads (the
  library copes with that), and hides the screen-placement feature so Chrome never asks for the
  "manage windows" permission.
- If the graphics context is lost, the page reloads itself after 3 seconds. If the drawing loop
  stops while the page is visible, it is restarted; if it keeps failing, the page reloads.
- It keeps the screen awake while it is showing (a screen wake lock) and swallows any pop-up
  dialog.
- Every 5 seconds it tells the launcher how it is doing (`POST /kiosk/heartbeat`): frame rate,
  hologram state, whether the window really is the Go's exact size ("pixel exact"), camera,
  microphone, director and what the cat is doing. Where nothing answers, it tries quietly once a
  minute. It also says what reading the camera costs (`senses`: people tracked, camera frames a
  second, each model's status, rate and milliseconds per run, the milliseconds of every second
  spent in models, and whether they run on the GPU or the CPU; `null` while the camera is not
  being read) and how long frames take to draw over the last 5 seconds (`frame`: usual, 1 in 20,
  slowest). `./frame status` shows both as its "Camera reading" line. `senses.wave` counts raised
  arms and wave-backs since the page loaded, numbers only: `{ arms, waves, palms, held, last:
  { agoMs, swingSW, swings, shoulderPx, counted, why, jitterPx, swingsAtHalf } | null, minPx,
  minSW, jitterPx }`. `last` is the latest raised arm: its largest swing in shoulder widths (this
  includes the arm going up and coming down), the reversals counted, the person's size, whether
  it counted as a wave and, if not, why (for example "swing 0.21 of 0.28"), the wrist's jitter in
  pixels while it was up (`jitterPx`, one decimal, the first and last 0.3 s left out; null for a
  raise too short to tell; `perception/README.md` gives the exact formula) and the reversals there
  would have been at half the threshold (`swingsAtHalf`: several means a real back-and-forth that
  was too small, 0 or 1 a single movement). `minPx` and `minSW` are the thresholds the detector is
  using (16 and 0.28, or `waveMinPx` and `waveMinSW`); the top-level `jitterPx` is the median of
  the episodes' jitter figures since the page loaded (the latest 1000).
  **Tuning the wave**: (1) hold a raised hand still for a few seconds at the usual distance and
  read the last record's `jitterPx`; set `waveMinPx` to about 6.5 × that, rounded up. (2) Set
  `waveMinSW` a little below the `swingSW` of the near misses that show a real back-and-forth
  (`swingsAtHalf` 2 or more). (3) At that distance the larger of `waveMinSW` and
  `waveMinPx / shoulderPx` decides. Start the frame with, for example,
  `--page "waveMinPx=10&waveMinSW=0.15"` (no rebuild needed).
- The camera and the microphone come from the network camera by default. `?camera=0` or
  `?mic=0` switches either off; `?cameraSource=device` / `?micSource=device` uses the Mac's own.
- Keys do nothing in kiosk mode, and `inline`, `debug`, `lgpanel` and `simulate` in the address
  are ignored.

"Pixel exact" means the Chrome window is exactly 1440 x 2560 at one screen pixel per page pixel
and the canvas fills it from the top-left corner. If it is not, the picture on the Go is not a
correct hologram (blurred or doubled); the page keeps running and the heartbeat says
`"pixelExact": false`.

**The network camera** (the Aqara G100). The camera streams to this Mac over the home network;
the launcher's relay turns that stream into WebRTC, and the page receives it from
`/camera/whep` on its own address. One connection carries both the picture and the sound.
From then on the picture and sound stay on this Mac, inside the page, exactly as the Mac's own
camera and microphone do: nothing is stored and nothing is sent anywhere else.

- If the connection drops, the relay says the camera is not ready, or the picture freezes for
  about 5 seconds, the page connects again by itself: after 2 s, 5 s, 10 s, then every 30 s,
  for as long as it takes. While the picture is missing the cat treats it as "don't know who is
  here", never as "everybody left".
- The camera's sound is never played out loud.
- The camera's lens is very wide (Aqara says 140 degrees, probably measured corner to corner).
  The page assumes 120 degrees across until you measure it: put two objects at the left and right
  edges of the camera's picture (check in Aqara Home's live view), measure the distance between
  them and from the camera, and use the field-of-view helper on the perception demo page
  (`cd ../perception && npm run dev`). Then add `?camFov=<degrees>` to the address.

**Trying the network camera with the lid open.** In the Camera and microphone section of the
panel, set Camera source and Microphone source to "Network camera" and switch them on. While
the launcher runs, the dev page on 5173 reaches its relay (the dev server forwards `/camera` and
`/kiosk` to port 5180; when the launcher is off it answers "not running" and the page keeps
retrying). The status pills then read, for example, "ok · network".

## Spatial contract (true scale)

Defined and commented at the top of `src/config.ts`:

- 1 world unit = 1 cm. +X right, +Y up, +Z towards the viewer.
- The focal plane is the glass, z = 0. The window there is the Go's active
  area from its calibration, 1440x2560 px at 491 DPI = **7.449 x 13.243 cm**,
  bottom edge at y = 0.
- The library's camera distance is `0.5 * targetDiam / tan(fovy/2)` and its
  frustum is exactly `targetDiam` tall at that distance, so
  **`targetDiam` = 13.243** and the focal target is (0, 6.622, 0).
- `fovy` = 14° (library default): the virtual viewer stands ~54 cm away.
- `depthiness` = **1.0**: the views span the Go's real 54° cone (the library
  default 1.25 exaggerates depth by 25%). Raise it with `]`.
- The set is a box whose opening is exactly the window: shelf-board floor,
  book-cover side walls, bookcase back panel 8 cm behind the glass, open top
  (or a dark shelf underside with `?top=underside`). Its room light is baked:
  bright at the opening, dim at the back, darker in the corners.
- A **contract 3 cat** (it walks): its `root` is the stage origin, so the cat's
  holder sits at x = 0 (the middle), z = 0 (the glass), y = 0 (the board). It is
  given the stage from `box` (side walls at x = +-3.725 cm, floor back to
  z = -8) and its sitting height from `cat.height` (default 7 cm, 4 to 7,
  `?catSize=`, the "Cat size" Tuning slider; changing it rebuilds the cat).
  Keeping its face at the glass at `home` is the entry's job, so there is no
  reach sweep and no push-back; "Cat front" (`?charZ=`) only nudges the holder
  in z, clamped to -3..+2 cm (default 0).
- A **contract 2 cat** (stays on one spot: `entry-a`, `entry-b`) is placed
  exactly as before: true scale (7 cm, whatever the size setting), centred,
  facing the glass, with the front of its body at the glass at rest
  (`?charZ=`, "Cat front": negative is behind the glass, positive in front, up
  to 5 cm). A sweep of its 12 actions checks how far forward it ever reaches;
  only if one would pass the forward limit (5 cm) is the cat moved back just
  enough (the panel says so). It ignores the ten walking actions, as the bench
  does.

## Control panel and keyboard

The panel beside the stage (O hides it; below the stage on windows narrower than 820 px; never
shown in kiosk mode) has status chips (display, hologram, camera, microphone, director, frame
rate; the camera and microphone chips add "· network" when the network camera is the source), plain-language
problem banners, and collapsible sections that remember whether they are open: Hologram,
Scene (cat, lighting, backdrop, animation, test chart, try an action, walk and ghost buttons for
the contract 3 actions, the wall glow switch, speech bubbles, and where the cat is, what
`crossing()` says, its placement, the stage and the beat playing), Tuning (including the cat's
sitting height), Camera and microphone, Director,
Performance and Help. Help lists every key:

| Key | Action |
|---|---|
| O | show / hide the panel |
| L, G | enter / exit the session; ask for display (window management) access |
| V / ⇧V, X, I | next / previous quilt preset; flip A/B; inline view |
| B, /, T, M | backdrop; lights on / off (the bench's presets); test chart; stepped / smooth |
| [ ], - =, ↑ ↓, , . | depth strength; scene size; focus height ±0.2 cm; focal plane ±0.2 cm |
| 9 0, P / ⇧P, F, ; ' | field of view; pitch; view blending mode; blending width |
| R, C | reset tuning; copy the tuned URL |
| K / ⇧K, J | preset sweep / 3-minute soak; copy the last benchmark as JSON |
| E, \\ | camera on / off; microphone on / off (each asks for permission) |
| Q | simulated viewer: the pointer is the person (across = angle, up/down = elevation, wheel or Z / ⇧Z = distance) |
| N / ⇧N, U, H | simulated person 1 / 2 enters or leaves; simulated wave; simulated camera stall |
| 1-8 | fire a test event at the director: person_entered, person_left, person_lingering, person_approaching, gesture, sound, object_seen, ambient (`heard` is never sent from here) |
| Y / ⇧Y | local one-step sample beat for the next / previous action |

W, A, S and D are left alone: the library uses them to pan its camera. Keys are ignored while
a slider or list in the panel has focus.

## URL parameters

`cat=<entry id>` (default `entry-b`; an unknown id falls back with a banner),
`lights=on|off`, `mic=1` (ask for the microphone on load), `wallGlow=0` (no wall glow at
crossings), `catSize=<cm>` (a contract 3 cat's sitting height, 4 to 7), `backdrop=shelf|black|none`,
`views=<preset>`, `inline=lenticular|center|quilt`, `anim=stepped|smooth`,
`top=open|underside`, `calibration=auto|saved|simulated`, `a=<preset>&b=<preset>`, `chart=1`,
`debug=0|1` (panel shown at start), `lgpanel=1`, `camera=1` (ask for the camera on load),
`camMirror=0|1`, `simulate=1`, `director=0|1`, `kiosk=0|1` (kiosk mode, above),
`cameraSource=device|network` and `micSource=device|network` (default `device`; `network` in
kiosk mode), `cameraUrl=<WHEP endpoint>` (default `/camera/whep`; a path on this address or an
`http(s)://` address), `builtIn=1` (require the MacBook's built-in inputs when a source is set to
`device`), `senseDelegate=gpu|cpu` (below), and numbers: `targetX targetY targetZ size
fov pitch yaw depth boxDepth charZ fps sway dpr maxQuilt filter sigma camFov camYaw camPitch poseHz
gestureHz faceHz directorPort viewerDist`.
`camFov` is the field of view of the camera chosen in the address (the Mac's, default 70, or the
network camera's, default 120), whatever its place in the address.

**The camera models** (what reading the camera costs; all optional, and leaving one out keeps the
perception library's own default, so nothing changes unless you set it):

| Option | Default | What it does |
|---|---|---|
| `poseHz=<1..30>` | 12 | Pose model runs a second (who is there and where). It cannot be switched off. |
| `gestureHz=<0..30>` | 6, only while someone is present | Gesture model (hand shapes, such as a raised open hand) runs a second. `0` switches it off. |
| `faceHz=<0..30>` | 5, only while someone is near | Face model (facing the frame) runs a second. `0` switches it off. |
| `senseDelegate=gpu\|cpu` | the GPU (the CPU if the GPU cannot start) | What the models run on. |
| `waveMinPx=<4..80>` | 16 (the library's) | The wave's swing floor in pixels: a side-to-side swing must be at least this many pixels as well as `waveMinSW` shoulder widths (with the defaults it decides beyond about 2.4 m on the network camera). A whole number; out of range or not a whole number is ignored with a warning, never clamped. |
| `waveMinSW=<0.08..0.60>` | 0.28 (the library's) | The wave's swing threshold in shoulder widths (0.28 is about 11 cm for an adult). Out of range or not a number is ignored with a warning, never clamped. |

Rates other than 0 are clamped to 1..30, a value that is not a number is ignored with a warning
(as for every number option), and an empty `gestureHz=` or `faceHz=` is ignored rather than read
as 0. A model switched off is never downloaded or run. They apply in kiosk mode too; the launcher
can add them to the kiosk address (`kiosk/README.md`, "Page settings"). The Settings line in the
panel's Camera and microphone section shows the rates and delegate asked for (and the wave's
thresholds when set); the Pose, Gestures
and Faces lines show what each model really does.

Examples: `?cat=entry-a`, `?lights=off&simulate=1`, `?directorPort=8788` (a test director),
`?camera=1&mic=1&camFov=78&camPitch=-5`, `?cameraSource=network&micSource=network&camera=1&mic=1`
(the network camera with the lid open), `?kiosk=1&camFov=118` (what the launcher opens, with a
measured field of view).

## Quilt presets

One table in `src/config.ts` (`VIEW_PRESETS`): `45`, `48`, `66` (default, as
Bridge recommends: 11x6 on 4092x4092), `45-sharp`, `48-sharp`, `66-sharp`
(higher per-view resolution), `91`, `112`, `144`, `200` (more views, per-view
size held at 372x682), `91-fixed` and `144-8k` (squeezed / enlarged quilts),
and `max` (computed: as many 372x682 tiles as fit). Presets change live,
without restarting the session. A preset whose quilt exceeds
`MAX_TEXTURE_SIZE`, `MAX_RENDERBUFFER_SIZE` or the 8192 px memory cap
(`?maxQuilt=` raises it) is refused with a reason in the overlay. If the WebGL
context is lost, the session ends and the default preset is restored.

## Automation: `window.__frame`

- `config`, `state` (backdrop, views, inline, stepped, test chart, lighting, bubbles, cat,
  A/B, ...), `stats` (fps, p95/worst frame time, CPU and GPU ms, draw calls, triangles,
  quilt and tile sizes), `lookingGlass` (Bridge, device, XR, popup and permission status),
  `presets`, `lastBenchmark`, `living` (senses, simulator, reflexes, director client,
  conductor with its stage, gaze and beat player), `cat` (the CatHost: entry id, instance,
  placement, reach), `bubbles` (null unless switched on).
- `actions`: `setBackdrop`, `setViews`, `setInlineView`, `enter`, `exit`, `flipAB`, `setAB`,
  `setTestChart`, `setStepped`, `setLighting("on"|"off")`, `toggleLighting`, `listCats`,
  `setCat(id)` (disposes the old instance, resolves when the new one is on stage), `reach()`
  (setback, furthest forward point and room behind the glass, per action), `tune({...})` (cm
  and degrees), `setFiltering`, `setCharacterSetback(z)`, `setBubbles(on)`, `say(text?)`
  (80-character test line by default), `setLookTarget(x|null, y, z)` (cm; overrides beats and
  perception), `exportQuery`, `benchmark(options)`, `soak(options)`, `pauseAnimation`,
  `advanceAnimation(seconds)`, `renderNow`, and the living ones: `startCamera`, `stopCamera`,
  `toggleCamera`, `startMicrophone`, `stopMicrophone`, `toggleMicrophone`, `setSimulation`,
  `toggleSimulation`, `simulateViewer({angleDeg, elevationDeg, distanceM})`,
  `simulatePointer(nx, ny)`, `simulateDistance`, `simulatePerson(0|1, present?)`,
  `simulateGesture`, `simulateStall(on)`, `sendEvent(type)`, `playBeat(beat)` and
  `applyStage(stage)` (both validated first, played as if the director had sent them, no
  `beat_done`), `playSampleBeat(action?, mood?)`, `previousSampleBeat`, `playAction(action)`,
  `setMood(mood)`, `lookAt`, `connectDirector`, `disconnectDirector`. `setBackdrop`,
  `setViews`, `setInlineView`, `enter` and `exit` are also on `__frame` directly.

`benchmark({ presets?, warmupMs?, measureMs?, floorFps? })` steps through the
presets in order of quilt pixels with a session running and returns (and
`console.table`s) avg fps, p95 and worst frame time, CPU time in
`renderer.render()` and GPU time per frame (via
`EXT_disjoint_timer_query_webgl2`, including the library's interlace pass).
Frame rate is capped by the display refresh, so GPU time is the headroom
measure. A hidden or background page is throttled by Chrome; measure in a
visible Chrome window with the hologram on the Go. After a sweep the
Performance section shows the highest preset that held 60 and 30 fps; J copies
the full result as JSON (it works from the hologram window too).

## The cat

- **One cat, by entry id** (`src/cat/`). `entries.ts` finds every bench entry with a lazy
  `import.meta.glob` over `../character-lab/entries/*/index.ts`; nothing of an entry loads
  until it is chosen (`?cat=`, the Cat list in the panel, `__frame.actions.setCat`). The
  default is `DEFAULT_CAT_ENTRY` in `src/config.ts`. `host.ts` reads the contract the entry
  declares (`entryContractVersion`), builds the `EntryContext` exactly as the bench does
  (contract 3: `makeEntryContext(SEED, canvas, undefined, { targetHeight, stage })`; contract 2:
  `makeEntryContext(SEED, canvas)`), puts `root` under a holder that is only translated,
  advances the cat (fixed 1/60 s steps like the bench, catching up at most 0.5 s; stepped mode
  calls `update` stepFps times a second with that larger dt, never above 0.5 s), clamps its
  PointLight to the bench's `LIGHT_CAPS` with the bench's own function after every update, and
  moves the contact shadow. Contract 3: the shadow follows the `root` bone (the cat's place on
  the floor), hides while the cat draws nothing (away), fades as the cat lifts off the floor
  (gone by about a quarter of its height: hops, `float`) and is clipped at the side walls.
  Contract 2: it follows `body_1`, as before.
- **Walls and clipping.** A contract 3 cat clips the part of itself beyond a side wall with
  `Material.clippingPlanes`; the page's one renderer has `localClippingEnabled` on, and the
  hologram draws every view through that renderer (three's WebXR ArrayCamera; the planes are
  projected per view camera), so it holds in all views. Checked in the browser with the inline
  Quilt view (66 views, 4092 x 4092): in every view where the part beyond the wall falls inside
  the tile, switching local clipping off reveals it and on hides it. When `crossing()` reports a
  crossing, the book-cover wall glows softly where the cat passes (a soft light with a faint
  widening ring, in the cat's light colour, following the entry's own `glow`): it is added inside
  the walls' existing shader, so it costs no draw call. The panel's Wall glow switch or
  `?wallGlow=0` turns it off; the cat's own wall effect stays.
- **Look** (`src/scene/lighting.ts`, `shelf.ts`). Renderer settings and both lighting presets
  are imported from the bench (`character-lab/src/viewer/stage.ts`): Neutral tone mapping,
  exposure 1, sRGB output; "lights on" is the bench's dim rig (hemisphere 0.6, key 1.6, fill
  0.3, rim 0.8), "lights off" switches it off so the cat's glow is the only light. The key
  light swings ±9° about the bench direction over 73 s (image-retention guard; `?sway=0` keeps
  it fixed). The shelf keeps its baked room light in "lights on" (exactly the earlier look),
  ignores the rig, is not tone mapped, and is lit per fragment by the cat's PointLight, so the
  glow pools on the board and nearby walls in both presets. Labels, the test chart and
  bubbles are not tone mapped either.
- **Draw calls** (each is repeated once per view, 45 to 66 views a frame): 7 per view with
  lights on (shelf 4, the example cat 2, contact shadow 1), 6 with lights off; 8 while the
  example cat crosses a wall (its wall effect), 4 while it is away (nothing of the cat drawn,
  no shadow). The earlier two-puppet page drew 16. Nothing is computed in screen space.

## The living part: perception, reflexes, director, stage, beats

- **Senses** (`src/viewer/senses.ts`): the camera (E, the panel, `?camera=1`) and the
  microphone (backslash, the panel switch, `?mic=1`) through one perception instance, each
  started only on request; `../perception/src` is imported on first use. Camera frames and
  audio never leave the library: only ViewerState (people, and with the microphone the sound
  level and speaking flag, available as `living.sound`), events (including `sound` labels,
  which go to the director) and status come out. On-device speech to text (`heard`) is never
  switched on here. A refused or missing camera or microphone shows a banner and the scene
  carries on. Presence follows the camera side's status only, so a working microphone with
  the camera off means "unknown", not "nobody". Each sensor has a source, this Mac or the
  network camera (Camera source / Microphone source in the panel, `?cameraSource=`,
  `?micSource=`); both network sensors share one WHEP connection (`src/viewer/whep.ts`,
  `NetworkFeed`), and every new connection rebuilds the perception instance with its tracks.
  When the last sensor goes away, or a network connection drops, the page now reports the
  camera side "off" at once (before, turning the camera off left the last "ok" in place until
  something else changed it).
- **Network camera** (`src/viewer/whep.ts`): WHEP client. One receive-only `RTCPeerConnection`
  (video and audio, no STUN or TURN servers), the offer posted with all its candidates (no
  trickle), the lowest playout delay asked for (`jitterBufferTarget = 0`, `playoutDelayHint =
  0`), the audio kept in a muted `<audio>` so Chrome passes its samples to Web Audio (without it
  the level meter reads silence; checked). Reconnects on a failed or closed connection,
  "disconnected" for 5 s, an ended track, no connection 15 s after the answer, a `503`, any other
  error, or a stall reported by perception for 5 s (the microphone's stall only when the camera
  is not using the connection); waits 2 s, 5 s, 10 s, then 30 s, starting over after a
  connection that lasted 10 s. Sends `DELETE` to the `Location` it was given when closing.
- **Reflexes** (`src/viewer/reflexes.ts`, `viewerPoint.ts`), local and instant: each
  ViewerState (about 12 a second) becomes a world point for the focused person,
  `x = d·cos(e)·sin(a)`, `y = 6.62 + d·sin(e)`, `z = d·cos(e)·cos(a)` (cm, from the window
  centre on the glass; `a` = angleDeg, positive = the person's own right = +x; `e` =
  elevationDeg; `d` = distance, 1.5 m when unknown), passed to the cat's `setLookTarget`.
  Arrival plays `acknowledge`, a wave or a raised open hand (held still 0.7 s) plays
  `paw_wave` (at most one every 4 s), and 0.7 s after the last person leaves
  the cat goes back to the stage's rest. A pipeline that is not "ok" is "unknown": the gaze
  is released and departures it reports are not acted on. While the cat is asleep under the
  stage and not woken by a beat, `acknowledge` and `paw_wave` are suppressed and its gaze does
  not follow people. A beat in progress owns the cat; reflex actions do not interrupt it.
  The walking cat: while it walks or leaves, reflex actions are suppressed (they would stop it
  half-way across the floor; the gaze still follows). A wave that arrives during a beat or a
  walk is held instead (one at most) and answered as soon as the cat is free; it is dropped
  after 6 s, or when the person who waved leaves. While it is away, a wave is suppressed
  and its gaze is released; an arrival waits 3 s for the director's return beat, and if none
  has started the page plays `peek` itself. The last person leaving leaves an away or walking
  cat alone.
- **Director client** (`src/director/client.ts`): `ws://127.0.0.1:8787` (`?directorPort=`),
  hello as a protocol 4 page, back-off 0.5 s doubling to 15 s; sends `event`,
  `perception_status` and `beat_done`; validates every `hello`, `beat`, `stage`, `status` and
  `error` (`validate.ts`, no repairs) before using it.
- **Beat player** (`src/behaviour/beatPlayer.ts`): steps in order, each after its `delayMs`;
  a step sets the mood, plays the action and sets the gaze (`viewer`: the focused person, or
  straight out at 1.5 m when nobody is tracked; `away`: `setLookTarget(null)`). A one-shot
  step ends when `currentAction()` leaves the action (10 s cap); a travel (`go_*`, `enter_*`)
  when the cat sits at the spot and an exit (`leave_*`) when it is gone, both by the same rule
  with a 14 s cap (the bench's 10 s plus 4 s), as is any step that starts while the cat is away
  or walking; an `away` step ends once the cat reports `away`; the other resting actions hold
  for idle 2 s, curl_sleep 3 s, hide 1.2 s (the director's own playback estimates). A newer beat
  replaces the one playing at once, as in version 2; the arrival rule is one function
  (`ArrivalPolicy`), so a per-beat `interrupt` flag only needs a new policy. `beat_done` is
  sent for every director beat, including replaced ones.
- **Stage** (`src/behaviour/stage.ts`, `conductor.ts`): asleep rests in `curl_sleep`, drowsy,
  awake and lively rest in `idle`, all in the stage's mood, where the cat is. A beat's `wake`
  step overrides an asleep or drowsy stage (idling as if awake) until a `curl_sleep` step or the
  next stage message. Between beats the cat settles back into the stage's rest, once a walk or
  exit has finished. An away cat stays away whatever the stage says; it comes back by a beat
  (the director's return) or by the page's safety net: `peek` 3 s after an arrival with no
  beat, or `enter_<the wall it left by>` after 8 minutes away. The panel shows energy, mood,
  reason and source.
- **Speech bubbles** (`src/scene/bubbles.ts`, layout in `bubbleLayout.ts`): kept for tests
  only and off by default (not created, not drawn); the Speech bubbles switch and "Test line"
  in the Scene section show one from the cat's head. Version 3 beats carry no text.

## Owner checklist with a real camera and microphone (Chrome)

1. `npm run dev`, and in another terminal `npm --prefix ../director run start` (mock).
   Open `http://localhost:5173/`; the Director chip says "mock" and the Scene section shows
   the stage the director sent.
2. Press E and allow the camera. The Camera chip goes "starting" then "ok"; the Camera and
   microphone section shows pose at about 12/s and its cost in ms per second.
3. Stand in front of the frame: the cat acknowledges you at once and looks at you, then the
   director's beat plays. Walk left and right: its head and eyes follow (to your right is the
   scene's right).
4. Wave, or hold up an open hand for a moment: the cat lifts a paw at once (no director
   involved), or as soon as it has finished walking or a beat.
5. Cover the camera lens or unplug it: the chip says "stalled", a banner explains, the gaze
   is released and the cat does not act as if you left. Uncover it: no second greeting.
6. Leave the room: about two seconds later the cat goes back to its rest; the Director
   section shows the event was sent.
7. Switch the microphone on (backslash or the panel) and allow it; work through the
   microphone checklist in `../perception/README.md` while watching the Sound and Classifier
   rows and the Director section (each `sound` event goes to the director).
8. Measure the camera's horizontal field of view and set `?camFov=`; set `?camPitch=` to the
   camera's tilt.
9. Compare "Frame time" with "before camera", with the hologram on and the window visible.
10. Network camera, lid open, with the launcher running: set both sources to "Network camera"
    and switch them on. The pills say "connecting · network", then "ok · network"; the Network
    camera row says "connected … picture, sound". Clap: the Sound level jumps. Nothing is heard
    from the speakers. Unplug the camera's power for a minute: the pill goes "stalled", then
    "retrying" with a plain reason; plug it back in: it comes back by itself within about 30 s.
    Then measure the G100's field of view (above) and set `?camFov=`.

## What to tune on the Go

Lights on against lights off (`/`), the two bake-off cats (`?cat=entry-a`, `?cat=entry-b`),
depth strength (`[ ]`), box depth (`?boxDepth=`), where the cat stands (`?charZ=`), stepped
against smooth animation (M), presets via A/B (`?a=66&b=66-sharp`, X), the library's view
filter (F, `; '`), and each backdrop mode in room light.
The test chart (T) has line pairs and letters on the glass and depth posts at
+1, 0, −1, −2, −4, −6 and −7.5 cm with a moving bar at −4 cm.

## Library behaviour worth knowing (0.6.0, read from `dist/webxr.js`)

- `numViews` is not an input: it is `columns x rows`, which default from the
  device serial. With no device both are 1, so this page always sets
  `columns`, `rows` and `quiltResolution` explicitly.
- With no device the calibration defaults to 3840x2160 (landscape), so the
  page substitutes Go-like values until Bridge sends the real calibration.
- During a session three hands `camera.near/far` to the library as offsets
  added to `cameraDistance - targetDiam`; the page sets them to
  `depthNear`/`depthFar` in a session and to absolute planes otherwise.
- Every frame after the first session, the library's WASD loop rewrites
  `targetX/Y/Z`, firing three config-change events, each of which reallocates
  the quilt texture and depth buffer. Suppressing those no-op updates made no
  measurable GPU-time difference here, so it is left stock.
- Each session's layer leaves its config listeners behind; the page removes
  them when the session ends.
- `session.end()` restores the canvas size after three does, so the page
  re-lays out once more after exit.
- three culls all views with the first view's frustum; culling is off here.
- The quilt framebuffer has no MSAA, so edges in each view are aliased.
- With Window Management denied, the library's popup placement calls
  `getScreenDetails()` from an un-awaited async function, which rejects with
  `NotAllowedError` twice per session start (once per base-layer update). The
  page marks that rejection handled and shows the overlay message instead.
- `navigator.xr` is the library's polyfill; its `requestSession` asks for no user gesture, so
  kiosk mode starts the session on load (checked with a page that had never been clicked).
- Each session start calls the library's popup placement twice (once per base-layer update):
  `getScreenDetails()` if the browser has it, then `window.open`. Every use of the popup is
  guarded against null, so when `window.open` returns null the session simply runs without one.
  During a session the library sets the page canvas to the calibration's 1440 x 2560 and draws
  the interlaced picture into it; with the inline view on "lenticular" nothing is drawn over it
  (checked by reading the canvas: the picture repeats every 6 pixels, the lens pitch, 491 dpi /
  80.73 lenses per inch = 6.08 px). Kiosk mode relies on both.
- With no subpixel cells in the calibration the library logs a harmless
  `uniform1fv: no array` warning when compiling its shader.
- Filter modes (`F`): 0 picks the nearest view per sub-pixel, 1 linearly
  blends the two nearest views (default), 2 blends three views with a gaussian
  of width `sigma` (in units of the whole cone; one view is `1/numViews`), 3 the
  same over 21 views. Both values recompile the library's shader.

## Files

- `src/main.ts` — bootstrap, scene assembly, render loop, actions.
- `src/config.ts` — every tunable, spatial contract, presets, URL parameters, `DEFAULT_CAT_ENTRY`.
- `src/lookingGlass.ts` — library loading, polyfill, presets, inline view,
  session lifecycle, Bridge/permission status, library workarounds.
- `src/calibration.ts`, `src/calibration/saved-calibration.json` — the Go's
  saved calibration and its loader.
- `src/stats.ts`, `src/benchmark.ts` — frame statistics, GPU timer, sweep/soak.
- `src/debug.ts` — keyboard shortcuts, `window.__frame`, pointer simulation.
- `src/ui/panel.ts`, `widgets.ts`, `panel.css` — the control panel.
- `src/contract.ts` — the page's one import of `../shared/protocol.ts` (version 3), plus the
  resting-action list and compile-time checks that its actions and moods are the bench's.
- `src/cat/` — `entries.ts` (bench entries by id), `host.ts` (the cat on stage: contract 2 or 3,
  size, shadow, where it is, crossings), `bounds.ts` (CPU bounds and the contract 2 reach sweep).
- `src/behaviour/` — `conductor.ts` (who drives the cat), `beatPlayer.ts`, `stage.ts`
  (resting behaviour and the waking rule), `gaze.ts`.
- `src/living.ts` — wires the senses or the simulator to the reflexes, the director and the conductor.
- `src/kiosk.ts` — kiosk mode: popup and dialog guards, session and frame watchdogs, wake lock,
  reloads, the pixel-exact rule and the heartbeat.
- `src/viewer/` — `senses.ts` (camera and microphone on demand, from this Mac or the network
  camera), `whep.ts` (the network camera's WHEP client), `simulator.ts`, `reflexes.ts`, `viewerPoint.ts`.
- `vite.config.ts` — besides the build settings, a small dev-server forwarder for `/camera` and
  `/kiosk` to the launcher on 5180 (quiet 503 when it is not running).
- `src/director/` — `client.ts`, `validate.ts`, `samples.ts`.
- `src/scene/shelf.ts` — the bookcase box (baked room light plus the cat's light), the contact
  shadow and the walls' crossing glow.
- `src/scene/lighting.ts` — the bench's renderer settings and lighting presets.
- `src/scene/bubbles.ts`, `src/scene/bubbleLayout.ts` — speech bubbles (test only).
- `src/scene/textures.ts`, `testChart.ts`, `flashLabel.ts`.
- `src/types/lookingglass-webxr.d.ts` — types for the library (its package
  does not expose its own, upstream issue #54).
- `test/` — vitest unit tests (`npm test`): contract validation, beat player (travels, exits,
  `away`), stage, waking rule and the walking cat's rest and safety net, reflexes, placement of
  contract 2 and contract 3 cats (`reach.test.ts`), viewer point, bubble layout; the WHEP client
  (`whep.test.ts`), senses with the network source (`networkSenses.test.ts`), the kiosk's
  pixel-exact rule and heartbeat (`kiosk.test.ts`), address options (`options.test.ts`).
