# Rendering interactive, real-time content on a Looking Glass Go without Unity (browser-first), as of 2026-11-26

Scope notes: research done 2026-11-26. "Verified locally" means a read-only probe of the owner's Mac (Bridge 2.6.3 installed, Go not connected at the time of the probe). GitHub and npm dates come from the GitHub API and the npm registry, queried on 2026-11-26.

---

## 1. Looking Glass WebXR library (@lookingglass/webxr): version, maintenance, Go and macOS support, how the window reaches the device, config, known bugs, minimal three.js code

### Takeaway
`@lookingglass/webxr` 0.6.0 (published 2024-07-08) is still the latest npm release, and it still works with the Go in 2026. Looking Glass's own browser app Liteforms (2026) ships on it, using three.js 0.184. The library is effectively in maintenance mode: no npm release for about 2.4 years, and 36 open issues and PRs. A "modernized" renderer exists only on an unmerged branch (Jul–Aug 2026). The hologram reaches the Go through a popup window holding a second canvas. On Chrome the library tries to auto-place that popup on a screen whose label contains "LKG". The user still has to make it fullscreen (double-click). Calibration comes from Bridge over a localhost WebSocket.

### Cited Findings
**Version, dates, maintenance**
- npm `@lookingglass/webxr` dist-tags: latest = **0.6.0 (published 2024-07-08)**; alpha = 0.5.0-alpha.0 (2023-11-20); 0.4.0 was 2023-07-21. No newer npm version exists as of 2026-11-26. — [npm registry](https://registry.npmjs.org/@lookingglass/webxr); [npm page](https://www.npmjs.com/package/@lookingglass/webxr)
- GitHub release 0.6.0 is dated 2024-07-08 ("Release: 0.6.0: spatial display support", PR #51). The last commit on `main` is 2024-07-08. The repo is not archived and has 84 stars and 36 open issues/PRs. — [GitHub repo](https://github.com/Looking-Glass/looking-glass-webxr); [PR #51](https://github.com/Looking-Glass/looking-glass-webxr/pull/51)
- Unreleased work: the branch `feature/modernizing-library` (PR #59, opened 2026-07-02, last commit 2026-08-26 "fix: harden modern lenticular renderer") replaces the composition shader with a "Bridge-aligned WebGL2 shader path". It fixes OLED/subpixel calibration (`CellPatternMode`→`subpixelMode`, raw `subpixelCells`) and adds Bridge-style gaussian filtering, focus, view dimming and edge-fade controls. The PR says "Physical OLED display validation is still recommended". It is still open and unmerged. — [PR #59](https://github.com/Looking-Glass/looking-glass-webxr/pull/59)
- Branch `feat/webxr-updates` (2026-04-16, "updates to webXR package.json") and PR #60 `qol/ai-ops` (2026-10-22: adds AGENTS.md and an opt-in Claude PR review workflow, "No application code changed") show some repo activity in 2026, but none of it has been released. — [PR #60](https://github.com/Looking-Glass/looking-glass-webxr/pull/60); [branch list](https://github.com/Looking-Glass/looking-glass-webxr/branches)
- Official docs still point to 0.6.0 (`https://unpkg.com/@lookingglass/webxr@0.6.0/dist/webxr.js`). They list Three.js v141+, Babylon.js v5.0+ and PlayCanvas as tested, and Chromium and Firefox as supported. "Safari is not currently supported." — [LG docs: WebXR](https://lfdocs.lookingglassfactory.com/software/creator-tools/webxr)
- The three.js docs page uses a different CDN path, `.../webxr@0.6.0/dist/@lookingglass/webxr.js`. The package.json declares `"module": "./dist/webxr.js"`, so the three.js page path is probably wrong. — [LG docs: Three.js](https://lfdocs.lookingglassfactory.com/software/creator-tools/webxr/three.js); [package.json](https://github.com/Looking-Glass/looking-glass-webxr/blob/main/package.json)

**Go support (yes, by serial prefix)**
- `LookingGlassConfig.ts` (0.6.0) has explicit Go defaults keyed on serial prefix `LKG-E`: `quiltResolution` **4092×4092**, **11 columns × 6 rows** (`numViews` = columns×rows = **66**). The same switch covers the Portrait (LKG-P, 3360²), 16"/32" Spatial OLED (LKG-H/J/K/L) and others. — [LookingGlassConfig.ts](https://github.com/Looking-Glass/looking-glass-webxr/blob/main/src/LookingGlassConfig.ts)
- Liteforms web (official, MIT, repo created 2026-04-28, v0.0.1 2026-06-02) depends on `@lookingglass/webxr ^0.6.0`, `@lookingglass/bridge ^0.0.8-alpha.4`, `three ^0.184.0` and `@pixiv/three-vrm ^3.5.2`. LG's Go getting-started guide tells Go owners to use it in a Chromium browser with Bridge running. That is direct evidence that 0.6.0 + modern three.js + Go + macOS/Chrome is a supported path in 2026. — [liteforms-web repo](https://github.com/Looking-Glass/liteforms-web); [LG docs: Get Started with Go](https://lfdocs.lookingglassfactory.com/getting-started/looking-glass-go/get-started-with-looking-glass-go)
- Liteforms ships workarounds for 0.6.0. Its commit log has "Fixing 'e' getting locked by the Looking Glass WebXR plugin" (2026-05-20), "Adding Bridge shim for NPM build error" (2026-05-26) and "Getting non-Go LFDs to work – temporary solution, real fix should live in WebXR" (2026-06-10). Its `lookingGlassCalibrationSync.ts` restores raw `subpixelCells` because "@lookingglass/webxr normalizes these offsets in place when compiling the shader". — [liteforms commits](https://github.com/Looking-Glass/liteforms-web/commits/main); [lookingGlassCalibrationSync.ts](https://github.com/Looking-Glass/liteforms-web/blob/main/lib/avatar/lookingGlassCalibrationSync.ts)

**How the hologram reaches the device (popup, placement, fullscreen, Bridge)**
- `LookingGlassWindow.ts`: when the XR session starts, the library resizes a second canvas to calibration `screenW×screenH`. If `getScreenDetails` exists (Chrome's Window Management API), it calls `window.open("", "new", "left=…,top=…,width=…,height=…,menubar=no,…,fullscreenEnabled=true")` positioned on **the first screen whose `label` includes "LKG"**. Otherwise it opens a 640×360 popup titled "Looking Glass Window (fullscreen me on Looking Glass!)". The popup body is black, and the code blocks Ctrl+/Ctrl- zoom. — [LookingGlassWindow.ts](https://github.com/Looking-Glass/looking-glass-webxr/blob/main/src/LookingGlassWindow.ts)
- Official usage: click "View in XR". A small popup opens. "Drag this over to your Looking Glass display and then double click to have the hologram display properly." On macOS, Chrome/Firefox must be in windowed mode: "Running in full screen will cause the window to open in a new tab instead of a new window." — [LG docs: WebXR](https://lfdocs.lookingglassfactory.com/software/creator-tools/webxr)
- The Liteforms Go instructions also say: "double-click the browser window that opens on your Go device to enter fullscreen mode". — [LG docs: Get Started with Go](https://lfdocs.lookingglassfactory.com/getting-started/looking-glass-go/get-started-with-looking-glass-go)
- For non-Go "HLD" displays, Liteforms wrote its own popup opener that picks the **first non-primary screen** from `getScreenDetails()` rather than matching "LKG". — [hologramWindow.ts](https://github.com/Looking-Glass/liteforms-web/blob/main/lib/avatar/hologramWindow.ts)
- Bridge dependency: the docs say "In order to use Looking Glass WebXR with your Looking Glass you must install Looking Glass Bridge". — [LG docs: WebXR](https://lfdocs.lookingglassfactory.com/software/creator-tools/webxr)
- Under the hood, 0.6.0 calibrates via `holoplay-core` (`HoloPlayCore.Client`). That opens `ws://localhost:11222/driver` with the nanomsg `rep.sp.nanomsg.org` subprotocol and uses `msg.devices[0].calibration`. — [LookingGlassConfig.ts](https://github.com/Looking-Glass/looking-glass-webxr/blob/main/src/LookingGlassConfig.ts); [holoplaycore.js src](https://github.com/Looking-Glass/holoplaycore.js/blob/master/src/HoloPlayCore.js)
- Verified locally 2026-11-26: Bridge **2.6.3** on macOS listens on `127.0.0.1:11222` (HoloPlay-Core-compatible socket used by WebXR), `127.0.0.1:33334` (REST, used by bridge.js) and `127.0.0.1:9724` (event WebSocket). `/bridge_version` returned "2.6.3". — [local Bridge REST endpoint](http://localhost:33334/bridge_version)
- Minimum Bridge version for WebXR is not stated anywhere I found. The Bridge SDK page says a Bridge SDK exists "Starting with Bridge v2.4.10". The 27" display pages require "v2.6.0 or later". — [LG docs: Bridge SDK](https://lfdocs.lookingglassfactory.com/software/looking-glass-bridge-sdk); [LG docs: 27" Portrait](https://lfdocs.lookingglassfactory.com/getting-started/looking-glass-27-light-field-display/looking-glass-27-light-field-display-portrait)
- Contradiction in official docs: the Bridge SDK page says "The Looking Glass WebXR library uses this method" (calibration via BridgeJS). It also says "Looking Glass Core apps will continue to work with Bridge but only on displays sold prior to 2024". Yet the 0.6.0 source actually uses the HoloPlay Core socket (port 11222), and Liteforms uses it with the Go (sold from 2024). — [LG docs: Bridge SDK](https://lfdocs.lookingglassfactory.com/software/looking-glass-bridge-sdk); [LookingGlassConfig.ts](https://github.com/Looking-Glass/looking-glass-webxr/blob/main/src/LookingGlassConfig.ts)

**Configuration options**
- Documented `LookingGlassConfig` properties: `quiltResolution.width/height`, `columns`, `rows`, `targetX/Y/Z`, `trackballX`, `trackballZ` (the code also has `trackballY`), `targetDiam` (scene size without changing focus), `fovy` (radians), `depthiness` (frustum scaling of perceived depth) and `inlineView` (main-page canvas shows subpixel matrix, center view or quilt). — [LG docs: WebXR](https://lfdocs.lookingglassfactory.com/software/creator-tools/webxr)
- Code defaults (0.6.0): `numViews 48`, `tileHeight 512` (deprecated since 0.4.0), `targetY 1.6` (DefaultEyeHeight), `targetZ -0.5`, `targetDiam 2.0`, `fovy 14°`, `depthiness 1.25`, `subpixelMode 1`, `filterMode 1`, `gaussianSigma 0.01`. `viewCone` = calibration viewCone × depthiness. `numViews` is derived as columns×rows. — [LookingGlassConfig.ts](https://github.com/Looking-Glass/looking-glass-webxr/blob/main/src/LookingGlassConfig.ts)
- Values can be changed live (`config.trackballX = …`) or via `polyfill.update({...})`. — [README on modernizing branch](https://github.com/Looking-Glass/looking-glass-webxr/blob/feature/modernizing-library/README.md)
- Liteforms (2026) uses `targetDiam 2.0` and `fovy = 2*atan(1/6)` (≈18.9°) for a framed VRM avatar. It sets `targetY ≈ 0.45 × model height`, never below 0.75. — [lookingGlassIntegration.ts](https://github.com/Looking-Glass/liteforms-web/blob/main/lib/avatar/lookingGlassIntegration.ts)

**Known bugs / open issues relevant to a "living frame"**
- #52 (closed 2024-08): on macOS, fullscreening the popup paused the animation. The maintainer explained that the fullscreen window hides the main window, so the main page stops getting `requestAnimationFrame`, and suggested enabling separate workspaces in macOS display settings. — [issue #52](https://github.com/Looking-Glass/looking-glass-webxr/issues/52)
- #41 (open): no way to persist the last quilt / reduce re-rendering. The WebXR loop always runs and clears the framebuffer each frame. — [issue #41](https://github.com/Looking-Glass/looking-glass-webxr/issues/41)
- #42 (open): no config to hide the on-page LG UI/settings panel. — [issue #42](https://github.com/Looking-Glass/looking-glass-webxr/issues/42)
- #54 (open): TypeScript `.d.ts` not found after npm install. Workaround: patch package.json `exports`. — [issue #54](https://github.com/Looking-Glass/looking-glass-webxr/issues/54)
- #47 (open): gimbal lock in view transforms. #35 (open): scissor-test blit bug. #32 (open): no "esc" handler. #57 (open): browser-extension manifest outdated. — [issues list](https://github.com/Looking-Glass/looking-glass-webxr/issues)
- PR #56 (open, 2024-10-05) adds `setCalibration()` for hard-coded calibration without Bridge. The author said Bridge "was laggy for my Linux system (and non-existent for ARM architecture)". It is not merged. — [PR #56](https://github.com/Looking-Glass/looking-glass-webxr/pull/56)

**Minimal three.js code (from official docs)**
- The docs require `renderer.xr.enabled = true` plus:
  ```js
  import { LookingGlassWebXRPolyfill, LookingGlassConfig } from "@lookingglass/webxr"
  const config = LookingGlassConfig
  config.targetY = 0; config.targetZ = 0; config.targetDiam = 3
  config.fovy = (40 * Math.PI) / 180
  new LookingGlassWebXRPolyfill()
  ```
  — [LG docs: Three.js](https://lfdocs.lookingglassfactory.com/software/creator-tools/webxr/three.js)
- The polyfill overrides `navigator.xr`. It waits up to 5 s for an element with id `VRButton` appended to `document.body` (three.js `VRButton`) and relabels it "ENTER/EXIT LOOKING GLASS". — [LookingGlassWebXRPolyfill.ts](https://github.com/Looking-Glass/looking-glass-webxr/blob/main/src/LookingGlassWebXRPolyfill.ts)

### Inferences
- Minimal working page (not verified on hardware in this session): create the polyfill, enable `renderer.xr`, then `document.body.appendChild(VRButton.createButton(renderer))` and `renderer.setAnimationLoop(() => renderer.render(scene, camera))`. Clicking the button opens the popup. A user gesture is needed both to enter the XR session and to fullscreen the popup.
- For an always-on frame, the WebXR route has three structural weaknesses:
  - It needs two windows (main page plus popup), and the main page must keep getting animation frames.
  - It needs at least one user gesture.
  - The "LKG" screen-label match may not fire on macOS, which falls back to the 640×360 popup. Liteforms' own popup code avoids label matching, which hints the label is unreliable.
- 0.6.0 is "works but frozen". Any fix you need (hide the UI panel, the 'e' key capture) will have to be a local patch or a fork. An agent can do that easily because it is plain TypeScript.

### Gaps
- I could not confirm what `ScreenDetailed.label` Chrome reports for the Go on macOS, so I can't say whether auto-placement fires or the code falls back to the small popup.
- Exact minimum Bridge version for WebXR + Go: not documented.
- No published fps measurements for WebXR + Go on Apple Silicon.
- Release timing of the modernized renderer (PR #59): unknown.

---

## 2. Other JavaScript routes: bridge.js, holoplay-core, react-three-fiber, Babylon, PlayCanvas, A-Frame, Spline, Needle, model-viewer, Blocks; any new web SDK or WebGPU path

### Takeaway
Every real-time web route goes through `@lookingglass/webxr`: three.js, react-three-fiber, Babylon, PlayCanvas, Spline, and Needle with "custom code". There is no newer official real-time web SDK and no WebGPU renderer for live content as of 2026-11. `@lookingglass/bridge` (bridge.js) is for casting **pre-made** quilt/RGBD images and videos to Bridge's media player and for reading calibration. It is not a live frame pipe. LG's own WebGPU use (Media Encoder, Studio 2 AI conversion) is internal tooling.

### Cited Findings
- bridge.js npm: latest **0.0.8-alpha.4 (2024-03-12)**. The repo has later commits: zod update with a version bump to 0.0.8-alpha.6 (2024-12-10), Looking Glass 8.9" parsing fix (2025-01-08), "adds duration" (2025-07-14), and TypeScript definitions in exports (2026-01-08). npm lags the repo. — [npm registry](https://registry.npmjs.org/@lookingglass/bridge); [bridge.js commits](https://github.com/Looking-Glass/bridge.js/commits/main)
- bridge.js requires Bridge 2.2+ and is marked "Under active development, function signatures and API endpoints may be changed abruptly". Its features are casting holograms and playlists, playback control and editing hologram parameters. Hologram types are `QuiltHologram` and `RGBDHologram`, each with a `uri` (web URL or file path). — [bridge.js README](https://github.com/Looking-Glass/bridge.js#readme)
- bridge.js talks to `http://localhost:33334/` (REST) and `ws://localhost:9724/event_source` (events). — [endpoints.ts](https://github.com/Looking-Glass/bridge.js/blob/main/src/library/components/endpoints.ts); [eventsource.ts](https://github.com/Looking-Glass/bridge.js/blob/main/src/library/components/eventsource.ts)
- LG docs: the Bridge media player via REST supports quilt/RGBD JPG/PNG and MP4 (H.264/H.265) or WebM (VP8/VP9) video "on MacOS, Windows, and Linux for every Looking Glass display sold since 2021". Looking Glass Blocks uses this method. — [LG docs: Bridge SDK](https://lfdocs.lookingglassfactory.com/software/looking-glass-bridge-sdk)
- `holoplay-core` (npm) latest 0.0.11 (2024-07-01). The last commit to holoplaycore.js was 2024-07-01, "add: new shader for OLED displays". It connects to `ws://localhost:11222/driver`. — [npm registry](https://registry.npmjs.org/holoplay-core); [holoplaycore.js](https://github.com/Looking-Glass/holoplaycore.js)
- Legacy `holoplay` (HoloPlay.js) npm latest 1.0.3 (2020-04-22). The HoloPlayJS_Issues repo is archived. — [npm registry](https://registry.npmjs.org/holoplay); [Looking-Glass org repos](https://github.com/orgs/Looking-Glass/repositories)
- react-three-fiber: the official page uses the same `@lookingglass/webxr` snippet. — [LG docs: React-Three-Fiber](https://lfdocs.lookingglassfactory.com/software/creator-tools/webxr/react-three-fiber)
- Spline and PlayCanvas have official LG doc pages under WebXR. — [LG docs: Spline](https://lfdocs.lookingglassfactory.com/software/creator-tools/webxr/spline); [LG docs: PlayCanvas](https://lfdocs.lookingglassfactory.com/software/creator-tools/webxr/playcanvas)
- Babylon.js v5.0+ is tested. The repo's devDependencies include `@babylonjs/core ^5.43.2` and there were "Babylon demos" PRs. — [LG docs: WebXR](https://lfdocs.lookingglassfactory.com/software/creator-tools/webxr); [package.json](https://github.com/Looking-Glass/looking-glass-webxr/blob/main/package.json)
- Needle Engine lists Looking Glass as verified on Chrome but says it "requires Looking Glass bridge and custom code, see our sample". — [Needle Engine XR docs](https://engine.needle.tools/docs/xr)
- Blocks.js npm (`@lookingglass/blocks.js`) latest 0.2.0 (2023-06-15). It is a Node library for the Blocks API (hosting holograms), not real-time. — [npm registry](https://registry.npmjs.org/@lookingglass/blocks.js)
- LG's "Powering Holographic Media with the Web" (2025-02-27) describes the early-access Media Encoder:
  - It uses WebGPU (a shader maps quilt views to display subpixels), WebCodecs, the ScreenPlacement API to open a window on the LG ("Full-screen is not yet supported") and the File System Access API.
  - It runs in the latest Chrome on Windows/Mac.
  - The post also says the Portrait is discontinued.
  — [LG blog 2025-02-27](https://blog.lookingglassfactory.com/powering-holographic-media-with-the-web/)
- Studio 2.0 Alpha (2026): "Local AI conversion requires working WebGPU support, and hologram rendering requires WebGL 2 support". — [LG docs: Studio 2.0 Alpha](https://lfdocs.lookingglassfactory.com/software/looking-glass-studio/studio-2)

### Inferences
- A-Frame and Google model-viewer have no LG-specific docs. Any framework that uses three.js's WebXR path (A-Frame does) should in principle work with the polyfill, but I found no confirmation for the Go. model-viewer's WebXR is aimed at AR and probably will not drive the polyfill's immersive-vr session.
- bridge.js can't stream a live canvas. To use it for "reactive" content you would pre-render quilt videos of each reaction and switch playlist items. Expect latency and no smooth blending. Treat it as a fallback, not a real-time path.
- For an AI coding agent, three.js + `@lookingglass/webxr` (or a self-written interlacer, section 3) is the best-documented web option. Liteforms-web is a modern, MIT-licensed reference app showing a rigged VRM character + mic + local ML in the browser on the Go. It is the closest official analogue to this project.

### Gaps
- No evidence found for A-Frame, model-viewer or Spline working specifically with the Go in 2025–2026.
- No official real-time WebGPU interlacer is published. LG's WebGPU subpixel shader in the Media Encoder is not open source as far as I found.

---

## 3. Rolling your own: fetching calibration and interlacing in WebGL/WebGPU without an LG library

### Takeaway
Yes, and it is documented well enough to do. Bridge's REST API (`/available_output_devices`) returns the Go's calibration JSON, the recommended quilt (4092², 11×6) and even the window coordinates of the Go's screen. LG's Bridge SDK doc says web apps "must use these calibration parameters to implement a post-processing shader … in WebGL". The full open-source GLSL interlacer (MIT/Apache) lives in the webxr repo, including the 2026 Bridge-aligned rewrite. A self-written page can run as a single fullscreen window on the Go: render the quilt into a framebuffer, then interlace. That removes the popup and the second window. Calibration is static per device, so it can even be cached to a JSON file and Bridge dropped at runtime.

### Cited Findings
- LG Bridge SDK, "Web App Rendering": "Web applications can query the calibration parameters for 3D rendering in a web application using BridgeJS. The web application must use these calibration parameters to implement a post-processing shader as part of its 3D rendering pipeline in WebGL. This method … is supported on all platforms with any Looking Glass display using Firefox and Chrome." — [LG docs: Bridge SDK](https://lfdocs.lookingglassfactory.com/software/looking-glass-bridge-sdk)
- REST flow (documented): `/bridge_version` → `/enter_orchestration {name}` → `/available_output_devices {orchestration}`. — [LG docs: Web Application Integration](https://lfdocs.lookingglassfactory.com/software/looking-glass-bridge-sdk/web-application-integration)
- The documented example response for a Go (`hardwareVersion "go_p"`, hwid `LKG-E…`) contains:
  - calibration: `{"DPI":491.0,"center":0.2207…,"configVersion":"3.0","flipImageX":0,"flipImageY":0,"flipSubp":0,"fringe":0,"invView":1,"pitch":80.756,"screenH":2560,"screenW":1440,"serial":"LKG-E","slope":-6.6196,"verticalAngle":0,"viewCone":54.0}`
  - defaultQuilt: `{"quiltAspect":0.5625,"quiltX":4092,"quiltY":4092,"tileX":11,"tileY":6}`
  - `windowCoords {x:-1440,y:0}`: where the Go's screen sits in desktop coordinates.
  — [LG docs: Web Application Integration](https://lfdocs.lookingglassfactory.com/software/looking-glass-bridge-sdk/web-application-integration)
- Verified locally 2026-11-26: the REST flow above works on the owner's Mac against Bridge 2.6.3 using HTTP PUT with a JSON body. With no Go attached it returned only the Mac's own display (`hardwareVersion "thirdparty"`, empty calibration). — [local Bridge REST endpoint](http://localhost:33334/available_output_devices)
- Shader math in webxr 0.6.0 `LookingGlassConfig.ts`:
  - `tilt = screenH / (screenW * slope)` (negated if flipImageX)
  - `subp = 1 / (screenW * 3)`
  - `pitch = pitch * screenW / DPI * cos(atan(1/slope))`
  - optional `subpixelCells` offsets normalised by screen size
  — [LookingGlassConfig.ts](https://github.com/Looking-Glass/looking-glass-webxr/blob/main/src/LookingGlassConfig.ts)
- The interlace pass is a full-screen-triangle WebGL2 program (`#version 300 es`). The fragment source is regenerated from config (`Shader(cfg)`) and recompiled when config changes. — [LookingGlassXRWebGLLayer.ts](https://github.com/Looking-Glass/looking-glass-webxr/blob/main/src/LookingGlassXRWebGLLayer.ts)
- The 2026 rewrite `src/LenticularShader.ts` (unmerged branch) bakes `pitch`, `slope`, `center` and `subpixelSize` as constants and uses up to 16 subpixel cells. Per pixel it computes three subpixel view coordinates, `views *= pitch; views -= center`, maps them to quilt tiles with a focus offset, and optionally applies 3-tap gaussian view filtering and edge dimming. — [LenticularShader.ts (branch)](https://github.com/Looking-Glass/looking-glass-webxr/blob/feature/modernizing-library/src/LenticularShader.ts)
- Official camera math for the views: shift the camera horizontally and the frustum the opposite way (off-axis, no toe-in). The C sample is `offsetAngle = (i/(N-1) - 0.5) * viewCone; offset = cameraDistance * tan(offsetAngle); projection[2][0] += offset/(cameraSize*aspect)`. — [LG docs: Virtual Camera](https://lfdocs.lookingglassfactory.com/keyconcepts/camera)
- Liteforms re-implements the polyfill's camera-array pose math in plain three.js (`computeLookingGlassCameraArrayState`): target, orbit distance `0.5*targetDiam/tan(0.5*fovy)`, view offsets `orbitDistance*tan(viewCone*fraction)`. — [lookingGlassIntegration.ts](https://github.com/Looking-Glass/liteforms-web/blob/main/lib/avatar/lookingGlassIntegration.ts)
- Hard-coded calibration without Bridge is demonstrated in PR #56 via `setCalibration({...pitch, slope, center, viewCone, DPI, screenW, screenH, ...})`. — [PR #56](https://github.com/Looking-Glass/looking-glass-webxr/pull/56)
- LG's Media Encoder (2025) does the subpixel mapping in a WebGPU shader, so WebGPU is technically viable. — [LG blog 2025-02-27](https://blog.lookingglassfactory.com/powering-holographic-media-with-the-web/)
- Older background on the lenticular math: the community-documented "How the Looking Glass makes you see 3D" and Paul Bourke's capture notes are linked from LG docs. — [LG docs: Community tools](https://lfdocs.lookingglassfactory.com/software/third-party-apps-and-tools/community-made-tools-and-projects)
- Chrome 142 (shipped 2025) gates requests from public origins to localhost/loopback behind a Local Network Access permission prompt, and this covers WebSockets too. A page served from `http://localhost` does not trigger LNA checks by default. Chrome 145 splits the permission into `local-network` and `loopback-network`. — [Chrome blog: Local Network Access](https://developer.chrome.com/blog/local-network-access); [Chrome guide: LNA](https://developer.chrome.com/docs/modern-web-guidance/guides/security/local-network-access); [blink-dev Intent to Ship](https://groups.google.com/a/chromium.org/g/blink-dev/c/cwu_RUmBpzY)

### Inferences
- Recommended "living frame" architecture: serve the page from `http://localhost` (avoids the LNA prompt) and open it as one window that already lives on the Go's screen. Read calibration once from `:33334`, or from a cached JSON file. Each frame, render N views into one quilt render target (scissor/viewport per tile), then run the interlace shader to the 1440×2560 canvas. With no popup and no second window, the issue #52 animation-pause problem disappears, and fullscreen is a single `requestFullscreen()` (see section 5).
- Porting `LenticularShader.ts` (or the 0.6.0 shader) is a few hundred lines of GLSL/TS. That is small enough for an AI agent to own, and the visual check is easy: render the classic numbered-view test quilt.
- Risk: the Go's calibration may include `subpixelCells`/`CellPatternMode`. The docs' example does not show them, and the 2026 PR exists because that handling was wrong for OLED panels. Copying the newer branch shader is safer than the 0.6.0 one.

### Gaps
- No official doc explains the shader line by line. The source is the specification.
- I could not read a live Go calibration in this session because the Go was not connected. Whether a Go calibration carries `subpixelCells` is unverified.
- Whether Bridge allows CORS from arbitrary origins: bridge.js and Blocks work from https pages, which implies yes, but I did not test it from a non-LG origin.

---

## 4. Correct quilt settings for the Go, how many views are worth it, and expected performance on Apple Silicon Chrome

### Takeaway
LG's own defaults for the Go are a **4092×4092 quilt, 11 columns × 6 rows = 66 views**, each view about **372×682 px**, aspect **0.5625** (9:16). LG says returns diminish above about 45 views, so 48 (e.g., 8×6) is a reasonable performance setting. For a scene of a few textured planes or low-poly toon meshes, 48–66 views is a very light workload for an M-series GPU. The pixel budget is about 17 Mpx of quilt plus one 3.7 Mpx interlace pass per frame. LG's guidance is to stay above 30 fps.

### Cited Findings
- Recommended real-time quilt for the Go: **4092 × 4092**. — [LG docs: Quilts](https://lfdocs.lookingglassfactory.com/keyconcepts/quilts)
- Bridge's `defaultQuilt` for the Go: `quiltAspect 0.5625, quiltX 4092, quiltY 4092, tileX 11, tileY 6`. — [LG docs: Web Application Integration](https://lfdocs.lookingglassfactory.com/software/looking-glass-bridge-sdk/web-application-integration)
- WebXR 0.6.0 uses the same values for serial `LKG-E` (4092², 11×6). — [LookingGlassConfig.ts](https://github.com/Looking-Glass/looking-glass-webxr/blob/main/src/LookingGlassConfig.ts)
- Go quilt aspect for exported media: "Looking Glass Go = 0.56". Naming convention: `filename_qs{cols}x{rows}a{aspect}`. — [LG docs: Exporting Holograms](https://lfdocs.lookingglassfactory.com/software/looking-glass-studio/hop); [LG docs: Quilt Images/Video](https://lfdocs.lookingglassfactory.com/software/looking-glass-studio/quilt-photo-video)
- Panel resolution: 1440×2560 portrait. — [LG docs: Display Settings on macOS](https://lfdocs.lookingglassfactory.com/software/looking-glass-bridge/display-settings-on-macos)
- "In order to produce holograms, Looking Glass provides up to 100 discrete views … over a view cone roughly 58° wide." — [LG docs: How it works](https://lfdocs.lookingglassfactory.com/keyconcepts/how-it-works)
- The calibration example for a Go reports `viewCone 54`. — [LG docs: Web Application Integration](https://lfdocs.lookingglassfactory.com/software/looking-glass-bridge-sdk/web-application-integration)
- "There are diminishing returns above 45 views … For most cases, we'd recommend 45 views." — [LG docs: Light Fields](https://lfdocs.lookingglassfactory.com/keyconcepts/capturing-a-lightfield)
- "Keep frame rates above 30fps … low frame rates ruin the illusion". The ballpark upper limit is "200k to 300k polys" on a high-end gaming PC (Unity, 45 views). Keep draw-call batches low. — [LG docs: Performance](https://lfdocs.lookingglassfactory.com/keyconcepts/3d-design-guidelines/performance)
- Processing2Hologram (community, 2026-08): a Portrait user reported 48 views "ran at full frame rate". — [Processing forum thread](https://discourse.processing.org/t/processing2hologram-a-processing-4-library-for-looking-glass-holographic-displays/49169)
- Studio 2 (LG's own WebGL2 renderer) recommends Apple M1 or newer, 16 GB memory and macOS 15+. — [LG docs: Studio 2.0 Alpha](https://lfdocs.lookingglassfactory.com/software/looking-glass-studio/studio-2)

### Inferences
- Per-view resolution at 11×6 is 4092/11 ≈ 372 px wide × 4092/6 = 682 px tall. Tile aspect ≈ 0.545 versus the panel's 0.5625, and the shader rescales. At 8×6 = 48 views you could use roughly a 3000×4000 quilt; any quilt whose tile aspect ≈ 0.56 works if you control both ends.
- Cost model for the target scene (2 characters as billboards or low-poly toon meshes, a shelf backdrop, a few props):
  - About 10–30 draw calls per view, so 480–2,000 draw calls per frame at 48–66 views.
  - About 17 Mpx of fragment work (mostly overdraw-light alpha-tested planes) plus a 3.7 Mpx interlace pass.
  - An M-series GPU should hold 60 fps. Draw-call overhead in WebGL (CPU side) is the likely limit, not fill rate.
  - Instancing or texture atlases, plus putting all billboards in one draw, keep that low.
  - This is an engineering estimate, not a measurement.
- Rigged skinned meshes are fine (Liteforms renders a VRM avatar this way). Skinning is computed once per frame, not once per view, in three.js, so the per-view cost is mostly raster.
- 60 fps isn't required. A stable 30–60 fps, plus dropping to a lower rate when idle (issue #41 idea), would reduce heat and power for an always-on frame.

### Gaps
- No published benchmark for WebXR/Chrome + Go on Apple Silicon (any chip). Recommend measuring on the M5 with the real scene.
- Whether 11×6 versus 8×6 is visibly different on the Go specifically is not documented. LG's 45-view guidance is generic.

---

## 5. Making it a permanent installation: auto-launch fullscreen, removing the popup/click, always-on concerns, small computers (Pi 5 / mini PC), Standalone mode limits

### Takeaway
On macOS + Chrome, the most robust permanent setup is a **single window placed on the Go's display**, not the WebXR popup flow. Fullscreen-without-click is possible in Chrome through the `AutomaticFullscreenAllowedForUrls` policy (Chrome 126+ desktop, with feature detection from Chrome 128). Alternatively, use an Electron/Tauri-style wrapper that creates a fullscreen window on the second display. Chrome's `--kiosk`/`--window-position` flags are unreliable on secondary displays.

Always-on concerns:
- LG warns against long static images (burn-in/image retention), so keep idle animation moving.
- The Go has no internal battery and draws power over USB-C.
- Studio 2 can set the Go to power on automatically.

Standalone mode is playback-only. It plays synced quilt/RGBD photos and videos, with no interactivity or camera input. Liteforms explicitly cannot run in Standalone. A Raspberry Pi is a poor fit: there is no Bridge for Linux/ARM, and Linux support is limited to "select Ubuntu" on x86-64. An x86 mini PC with Ubuntu and DP Alt Mode/HDMI is the realistic small-computer option.

### Cited Findings
**Fullscreen / placement without clicks**
- Chrome requires a user gesture for `requestFullscreen()`. The `AutomaticFullscreenAllowedForUrls` enterprise policy (or a user site setting) lets listed origins call it without a gesture. The Chrome intent lists DevTrial in 124 and ship on desktop 126. Feature detection from Chrome 128 uses a Permissions query with `allowWithoutGesture: true`. "Combined with Window Management permission and unblocked popups", this enables "opening a fullscreen popup on another display from one gesture". — [blink-dev Intent to Ship: Automatic Fullscreen](https://groups.google.com/a/chromium.org/g/blink-dev/c/WOch5LPq9RY); [ChromeOS.dev: fullscreen without gestures](https://chromeos.dev/en/posts/using-the-fullscreen-api-without-gestures)
- Microsoft's Edge policy docs list the same policy for Windows and macOS from version 132. — [Edge policy docs](https://learn.microsoft.com/pl-pl/deployedge/microsoft-edge-browser-policies/automaticfullscreenallowedforurls)
- "Fullscreen popups" (`window.open(url, '_blank', 'popup,fullscreen')`, requires window-management permission) ran as an origin trial in Chrome 119–122. I found no source confirming it shipped. — [Chrome blog: fullscreen popups origin trial](https://developer.chrome.com/blog/fullscreen-popups-origin-trial)
- Window Management API (`getScreenDetails`) lets a page place windows on a specific screen. — [Chrome docs: Window Management](https://developer.chrome.com/docs/capabilities/web-apis/window-management)
- Community reports say `--kiosk` doesn't respect `--window-position`, or moves windows unexpectedly, with two monitors. I found no macOS-specific fix. — [chromium-discuss: --kiosk vs --window-position](https://groups.google.com/a/chromium.org/g/chromium-discuss/c/iF9_3pY18_E); [chromium-discuss: kiosk with 2 monitors](https://groups.google.com/a/chromium.org/g/chromium-discuss/c/az7Vct41XsM)
- On macOS with the WebXR popup, fullscreening the popup can starve the main window of `requestAnimationFrame`. The maintainer's workaround is the macOS "separate Spaces" setting. — [issue #52](https://github.com/Looking-Glass/looking-glass-webxr/issues/52)
- The LG Media Encoder notes the ScreenPlacement path can open a window on the LG but "Full-screen is not yet supported" (2025-02). — [LG blog 2025-02-27](https://blog.lookingglassfactory.com/powering-holographic-media-with-the-web/)
- Bridge reports the Go's desktop position (`windowCoords`), useful for placing a window precisely. — [LG docs: Web Application Integration](https://lfdocs.lookingglassfactory.com/software/looking-glass-bridge-sdk/web-application-integration)
- macOS gotcha: after "Stop Mirroring/Extending" or disconnects, macOS can hide the Go (black screen, blue LED, Bridge doesn't see it). The fix is deleting the `com.apple.windowserver.displays` plists. Display must be Extended, 1440×2560, portrait. — [LG docs: Go troubleshooting](https://lfdocs.lookingglassfactory.com/getting-started/looking-glass-go/troubleshooting); [LG docs: Display Settings on macOS](https://lfdocs.lookingglassfactory.com/software/looking-glass-bridge/display-settings-on-macos)

**Always-on: power, burn-in, auto power-on**
- "No, we do not recommend prolonged display of static images … can lead to OLED burn-in … Burn-in and image retention are possible on virtually any display". LG recommends not leaving displays connected for hours without moving content, or using dynamic content/screen savers. The article is generic and does not name the Go or its panel type. — [LG Help Center: static images](https://looking-glass.helpscoutdocs.com/article/340-can-i-leave-static-images-on-the-display-for-long-periods)
- The Go has no built-in battery: "must be plugged in using the provided power adapter and USB-C cable or extended battery pack". — [LG Help Center: battery](https://looking-glass.helpscoutdocs.com/article/348-does-the-looking-glass-go-use-a-battery)
- The optional battery pack (12.95 Wh) runs the Go "untethered on Standalone Mode for up to two hours". — [LG docs: Accessories](https://lfdocs.lookingglassfactory.com/getting-started/looking-glass-go/accessories)
- Studio 2 → Help > Configure Device → "**Automatic power-on**: choose whether the display turns on when power is connected, and set an optional delay … useful when you want the display to start without pressing its power button." — [LG docs: Studio 2.0 Alpha](https://lfdocs.lookingglassfactory.com/software/looking-glass-studio/studio-2)
- LED states: solid blue = Desktop Mode, breathing blue = standby ready for Desktop, solid white = Standalone. Blinking yellow = insufficient power to switch to Standalone from Desktop. — [LG docs: Go troubleshooting](https://lfdocs.lookingglassfactory.com/getting-started/looking-glass-go/troubleshooting)

**Standalone mode limits**
- In Standalone the Go "only requires power" and plays holograms loaded from Blocks/the mobile app over Wi-Fi (2.4 GHz only). Desktop Mode is required for Liteforms, Blocks casting, Unity/Unreal/WebXR etc. — [LG docs: Standalone and Desktop Modes](https://lfdocs.lookingglassfactory.com/getting-started/looking-glass-go/standalone-and-desktop-modes); [LG docs: Get Started with Go](https://lfdocs.lookingglassfactory.com/getting-started/looking-glass-go/get-started-with-looking-glass-go)
- "For Looking Glass Go, Liteforms requires Desktop Mode. If the Go is in Standalone Mode, Liteforms cannot display the WebXR avatar view on the device." — [LG docs: Liteforms](https://lfdocs.lookingglassfactory.com/software/liteforms-tm)
- Studio 2 can sync quilts, RGBD, photos/videos (converted), photosets and HOP files to a Go for "playback without your computer". Cloud sync from Blocks replaces the local Studio playlist. — [LG docs: Studio 2.0 Alpha](https://lfdocs.lookingglassfactory.com/software/looking-glass-studio/studio-2)
- Standalone video needs H.265/HEVC-encoded quilt video. — [LG blog 2025-02-27](https://blog.lookingglassfactory.com/powering-holographic-media-with-the-web/)
- LG published buildroot compliance and STM32 relinking kits for the Go (repos pushed 2026-02-23), i.e. the Go runs embedded Linux. I found no official way to run custom interactive apps on it. — [Looking-Glass org repos](https://github.com/orgs/Looking-Glass/repositories)

**Small computers**
- Bridge is available for Windows, macOS (M1/Intel) and Linux, but "only select distributions of Ubuntu have direct support". Native Linux SDK support is "contact us". — [LG docs: Bridge](https://lfdocs.lookingglassfactory.com/software/looking-glass-bridge); [LG docs: Bridge SDK](https://lfdocs.lookingglassfactory.com/software/looking-glass-bridge-sdk)
- The Bridge Python SDK README claims wheels for "manylinux (x86-64/arm64)". The repo's bundled Linux libraries (`bin/ubuntu/…`) are x86-64: I checked the ELF header of `libnng.so.1` (e_machine 62 = x86-64) on 2026-11-26. No arm64 Bridge binaries were found. — [Bridge-Python-SDK README](https://github.com/Looking-Glass/Bridge-Python-SDK); [bin/ubuntu folder](https://github.com/Looking-Glass/Bridge-Python-SDK/tree/main/src/bridge_python_sdk/bin/ubuntu)
- A community PR author said Bridge is "non-existent for ARM architecture" (2024-10). — [PR #56](https://github.com/Looking-Glass/looking-glass-webxr/pull/56)
- Desktop Mode needs a host that can "output a 4K video signal via USB-C" with DP Alt Mode, or an HDMI→USB-C adapter. LG no longer sells its own adapter and recommends a WJESOG cable. — [LG docs: Standalone and Desktop Modes](https://lfdocs.lookingglassfactory.com/getting-started/looking-glass-go/standalone-and-desktop-modes); [LG docs: Accessories](https://lfdocs.lookingglassfactory.com/getting-started/looking-glass-go/accessories)
- The Go can also be driven (screen mirroring) by an iPhone 15/16 Pro or iPad Pro M4 over one 10 Gbps USB-C cable, with firmware ≥ v1.0.59. — [LG docs: iOS devices](https://lfdocs.lookingglassfactory.com/getting-started/running-looking-glass-displays-with-ios-devices)

### Inferences
- Simplest robust Mac recipe (untested here):
  1. A small local static server (or `file://`) for the page.
  2. A LaunchAgent at login that starts Chrome with `--app=http://localhost:PORT --user-data-dir=<dedicated profile>`.
  3. The page uses `getScreenDetails()` (one-time Window Management permission) or Bridge's `windowCoords` to `moveTo/resizeTo` onto the Go.
  4. It calls `requestFullscreen({screen})`, allowed without a gesture via `AutomaticFullscreenAllowedForUrls` for `http://localhost:PORT`.
  How the Chrome policy is deployed on macOS (configuration profile vs `defaults write com.google.Chrome`) needs testing.
- Electron (or Tauri) avoids the browser-policy dance: create a `BrowserWindow` at the Go display's bounds with fullscreen/kiosk and background throttling disabled, and grant camera permission programmatically. The cost is a packaged app (unsigned apps need a Gatekeeper override, similar to the Unity Preview Window pain). I did not verify these options against current Electron docs in this session.
- Keep the Mac awake (e.g., `caffeinate -d` or Energy settings) and keep the main page visible. Chrome throttles `requestAnimationFrame` for hidden/occluded windows, which is the same mechanism as issue #52.
- For "permanent", design idle animation so nothing is static for hours (breathing, blinking, slow camera-free motion). Consider dimming or blacking the scene at night (schedule) to address burn-in and power together.
- Raspberry Pi 5: not recommended.
  - No Bridge exists for ARM, though calibration could be hard-coded per PR #56 or section 3 since it is static.
  - The Pi has no DP Alt Mode USB-C output, so you'd need the HDMI→USB-C adapter route.
  - GPU headroom for 48–66 views at 1440×2560 is uncertain.
  - An x86-64 mini PC with a USB-C DP Alt Mode port running Ubuntu (Bridge supported) or Windows is the practical dedicated box. The current Mac is the easiest option.
- A hybrid is possible: pre-render idle loops as H.265 quilt videos for Standalone mode, and switch to Desktop Mode for the interactive version. Standalone cannot react to a camera.

### Gaps
- No official statement on the Go's panel type (LCD vs OLED), rated hours, or thermal behaviour in 24/7 use.
- Go power draw is not officially specified. Inference: 12.95 Wh lasting "up to two hours" implies roughly ≤6.5 W average in Standalone.
- Whether Chrome's automatic-fullscreen + window-management combination works for a fullscreen window on a *second* macOS display without any gesture: plausible per the intent text, untested.
- Exact current status of Chrome "fullscreen popups" after the origin trial: unverified.

---

## 6. Non-web alternatives lighter than Unity (Godot, Blender, Unreal, TouchDesigner, Processing, Python, native Bridge SDK) and fit for an AI coding agent

### Takeaway
The only officially maintained non-Unity paths are:
- the **Bridge SDK**: Python, C++ and C# OpenGL samples, plus the Metal/OpenGL in-process integration on macOS;
- the **Unreal plugin**: heavier than Unity for this purpose;
- an **outdated Blender add-on**: offline quilt rendering, not interactive.

Godot, TouchDesigner and Processing support are community projects. The Godot plugin is Godot 3.3, Windows-only, from 2021; Processing2Hologram (Aug 2026) is new but only validated on a Portrait. For an AI agent working in text files, the ranking is a self-written web page (section 3) first, then WebXR + three.js, then the Bridge Python SDK (pure text, OpenGL, macOS universal2). Everything else needs a GUI editor.

### Cited Findings
- Bridge SDK: "Take your existing OpenGL, DirectX, or Metal renderer". Samples are Python (OpenGL), C# (OpenGL) and C++ (OpenGL), with "DX and Metal examples coming soon". The native in-process post-processing path "is supported on Windows (using OpenGL and DX12) or MacOS (using OpenGL and Metal)". — [LG docs: Bridge SDK](https://lfdocs.lookingglassfactory.com/software/looking-glass-bridge-sdk)
- The native integration has 5 steps: shared GPU context, `initialize_bridge`, create LKG window, render views into an FBO, trigger the Bridge post-process. — [LG docs: Integrating Native Applications](https://lfdocs.lookingglassfactory.com/software/looking-glass-bridge-sdk/integrating-native-applications)
- Bridge-Python-SDK: repo created 2025-06-01, last commits 2026-06-23 / 2026-07-22 (import fixes). It renders quilts in OpenGL, hands them to Bridge, and has `RotatingCube`, `SolarSystem`, `DisplayQuilt` and `DisplayRGBD` examples. Known issues: video samples not full speed; Linux needs X11. — [Bridge-Python-SDK](https://github.com/Looking-Glass/Bridge-Python-SDK)
- bridge-sdk-samples (C++/C#): last commit 2025-07-08, "updated for bridge 2.6.2". — [bridge-sdk-samples](https://github.com/Looking-Glass/bridge-sdk-samples)
- Unreal plugin: releases 2.1 (2025-04-16), 2.1.1 (2025-09-19), **v2.2.0-rc1 (2026-09-02)**. It supports the Go per the changelog ("full product line as of September 2024"). — [Unreal plugin repo](https://github.com/Looking-Glass/Looking-Glass-Unreal-Plugin); [LG docs: Unreal change log](https://lfdocs.lookingglassfactory.com/software/creator-tools/index/change-log)
- Unity plugin 4.0 Beta was announced 2025-06-12. Known issues include "The Unity 6 Render Graph is not yet supported" and "(Mac) Builds resize and reposition for a few seconds before appearing". — [LG blog list](https://blog.lookingglassfactory.com/); [LG docs: Unity additional support](https://lfdocs.lookingglassfactory.com/software/index/additional-support)
- Blender: the docs still say to install Blender 3.6 and that the add-on talks to "HoloPlay Service". The official AliceLG fork's last commit was 2023-04-23. — [LG docs: Blender](https://lfdocs.lookingglassfactory.com/software/creator-tools/index-1); [AliceLG repo](https://github.com/Looking-Glass/AliceLG)
- Godot: community "HoloPlay" plugin v1.0.1 for Godot 3.3 (2021), "currently only available for Windows". — [Godot Asset Library: HoloPlay](https://godotengine.org/asset-library/asset/1019); [LG docs: Community tools](https://lfdocs.lookingglassfactory.com/software/third-party-apps-and-tools/community-made-tools-and-projects)
- TouchDesigner: community `lookingglassTD` (beside digital / pictures by robots), listed by LG. Its date and Go compatibility are unverified. — [LG docs: Community tools](https://lfdocs.lookingglassfactory.com/software/third-party-apps-and-tools/community-made-tools-and-projects)
- Processing2Hologram (announced 2026-08-15): renders P3D scenes to quilts, sends them to Bridge, and queries Bridge for quilt grid/view cone. Windows x64 + macOS. Validated on Portrait only; the author asked for testers with other models. — [Processing forum](https://discourse.processing.org/t/processing2hologram-a-processing-4-library-for-looking-glass-holographic-displays/49169)
- p5.js community lib (p5-holoplay) sends quilts to HoloPlay Service (legacy). GLSL Viewer can output quilts. — [LG docs: Community tools](https://lfdocs.lookingglassfactory.com/software/third-party-apps-and-tools/community-made-tools-and-projects)

### Inferences
- Agent-suitability ranking for this project:
  1. **Self-written WebGL page + Bridge REST calibration.** All text, instant reload, the agent can screenshot in Chrome, and MediaPipe for Web and webcam access are native.
  2. **three.js + @lookingglass/webxr 0.6.0.** All text, but a popup/gesture flow plus a frozen library.
  3. **Bridge Python SDK + PyOpenGL + MediaPipe Python.** All text, and Bridge handles interlacing natively, but 2D-sprite/animation tooling is weaker than the web's and there is less visual inspection for the agent.
  4. **Processing2Hologram.** Simple, but new and unvalidated on the Go.
  5. **Unreal, TouchDesigner, Blender, Godot 3.** GUI-editor-centric, binary project files, or unmaintained.
- Hand-drawn comic characters are 2D art, so a web canvas stack (textured quads with alpha, sprite-sheet or mesh-deform animation) is a much better match than any 3D DCC tool.

### Gaps
- No public performance numbers for the Python SDK on macOS.
- Whether the Metal in-process path is usable from Swift without samples: not documented ("coming soon").

---

## 7. Official design guidance relevant to two hand-drawn characters on a bookshelf (depth budget, focal plane, backgrounds, billboards at depths, text, shadows, backdrops)

### Takeaway
Put the characters' key features on or near the zero-parallax (focal) plane, where they are sharpest. Keep content behind the front glass, and use depth mostly *behind* the screen. Ground subjects with a textured, preferably lighter backdrop and contact or cast shadows. LG explicitly says a pure black void makes subjects feel "disembodied". Put text on a 2D screen when possible. On-device text works best large and at the focal plane. Layered 2D billboards at a few depths suit the medium. Parallax grows with distance from the focal plane, and so do artifacts.

### Cited Findings
- "Keep the content of the scene inside the front of the physical Looking Glass … drawing content in front of the front glass can induce depth confusion and can cause strain". Short pops forward should be small, non-focal objects. — [LG docs: Scene Composition](https://lfdocs.lookingglassfactory.com/keyconcepts/3d-design-guidelines/scene-composition)
- "Draw for the Zero Parallax Plane … Content that lies on this plane looks most in focus … Anything drastically distant from the zero parallax plane will have more visual artifacts." — [LG docs: Scene Composition](https://lfdocs.lookingglassfactory.com/keyconcepts/3d-design-guidelines/scene-composition)
- "Objects that reside on the zero parallax plane don't move as the viewer moves their head … Objects that are nearer or further … undergo parallax." — [LG docs: How it works](https://lfdocs.lookingglassfactory.com/keyconcepts/how-it-works)
- Backdrops: "placing content in a black void … tends to make the model feel disembodied." Use a textured backdrop ("a single flat color will appear to have an ambiguous depth"), use a light colour (catches shadows), and try angled or room-like backdrops. — [LG docs: Scene Composition](https://lfdocs.lookingglassfactory.com/keyconcepts/3d-design-guidelines/scene-composition)
- Lighting and shadows: shadows are key depth cues. Use separate systems for illumination and shadow, with an invisible shadow-caster dropping shadows onto the backdrop. Prefer point/spot lights from dramatic angles. Moving lights driven by user input help the eye explore. A fisheye webcam can feed ambient lighting or reflections. — [LG docs: Lighting](https://lfdocs.lookingglassfactory.com/keyconcepts/3d-design-guidelines/lighting)
- Materials: flat/toon shading saves time, "but to get things to feel physically present, tricks usually reserved for working towards photorealism tend to work best". Normal maps and subtle highlights add depth. — [LG docs: Materials & Textures](https://lfdocs.lookingglassfactory.com/keyconcepts/3d-design-guidelines/materials-textures)
- Camera: off-axis views (no toe-in). The focal plane equals the physical screen. Keep the near clip close to the real depth of the display. — [LG docs: Virtual Camera](https://lfdocs.lookingglassfactory.com/keyconcepts/camera)
- Depth of field "is very important … applies an aesthetically pleasing blur to content off of the focal plane". — [LG docs: Unity DoF page](https://lfdocs.lookingglassfactory.com/software/index/depth-of-field-and-other-post-processing-effects)
- Text: "In general, it's preferable to put text and other UI elements on a 2D display next to the Looking Glass", though LG improved on-device text in Unity plugin v3.2.0. — [LG docs: Unity Example Scenes](https://lfdocs.lookingglassfactory.com/software/index/example-scenes)
- LG's Model Viewer offers backgrounds Box (default, "framing and depth cues"), Curved, Simple (flat wall with drop shadow) and None (black). — [LG docs: Model Viewer](https://lfdocs.lookingglassfactory.com/software/looking-glass-model-viewer)
- Independent review (2024-11-14): the Go's depth "mostly expands backwards into the depth rather than forwards". — [MIXED review](https://mixed-news.com/en/looking-glass-go-review/)
- Layered 2D in 3D is an established LG-community technique: p5-holoplay creates "3D visuals using 2D layers placed in 3D space". — [LG docs: Community tools](https://lfdocs.lookingglassfactory.com/software/third-party-apps-and-tools/community-made-tools-and-projects)

### Inferences
- Concrete layout for the bookshelf scene:
  - A shelf back panel as a textured, mid-to-light backdrop slightly behind the focal plane. A black or near-black backdrop is acceptable for a high-contrast "night" look, but it loses the grounding cue.
  - Characters standing on the shelf board with feet/contact shadows at or just behind the focal plane, with faces near the focal plane for sharpness.
  - Foreground props (book spines, a plant) only slightly in front of the focal plane and never past the front glass.
  - Background props at 2–3 depth layers behind.
  - "Cardboard theatre" billboards: each character as a few planes (body, head, arms) separated by small depth offsets. That gives parallax without needing 3D art.
- Speech bubbles: keep them on the focal plane (no parallax, so no ghosting), short, bold and large. The effective per-view resolution (≈372×682 tiles) blurs fine strokes away from the focal plane. Treat this as inference; LG gives no Go-specific text size.
- Black backgrounds reduce visible crosstalk/ghosting halos around bright edges and hide the lenticular "flip" at the edges of the view cone. This is a common lenticular rule of thumb, not found stated in LG docs, so mark it unverified. The two goals (hide artifacts vs ground the subject) can be reconciled with a dark but textured backdrop plus a soft contact shadow.

### Gaps
- LG gives no numeric depth budget in centimetres for the Go. The "~4 in of virtual depth" figure in the brief is not confirmed in the official docs pages I read.
- No Go-specific guidance on minimum legible text size.

---

## 8. What is new from Looking Glass Factory in 2025–2026 that changes the picture

### Takeaway
LGF's product focus moved to **Hololuminescent Displays** (HLD, unveiled Sep 2025): the 86" HLD (Dec 2025), the **musubi** 7" consumer HLD frame (Mar 2026), and 43" switchable HLD / Gen2 switchable prototypes (Jun 2026). These are a different optical system, aimed at video signage and photo frames. For Go owners, the 2025–2026 software changes are:
- **Liteforms web**: an official browser app on WebXR 0.6.0.
- **Studio 2.0 alpha**: Apple silicon, local Go sync, Go Wi-Fi config, auto power-on.
- **Bridge 2.6.x**.
- An unreleased WebXR renderer rewrite.
- Unity 4.0 beta and Unreal 2.2 RC.

Nothing deprecates the WebXR route, and no new web SDK has been released. Warning signs:
- The Android Go app is temporarily off Google Play (Aug 2026).
- The Portrait is discontinued.
- The npm web packages have not been republished since 2024.

### Cited Findings
- Blog timeline:
  - 2025-04-17: 27" Light Field Display unveiled
  - 2025-06-12: Unity Plugin 4.0 Beta
  - 2025-07-01: 27" ships, plus software updates
  - 2025-09-16: "a New Category of Display: The Hololuminescent Display"
  - 2025-11-04: HLD FAQ
  - 2025-12-11: 86" HLD pre-orders
  - 2026-01-29: HLD 86" signage
  - 2026-03-11: musubi unveiled
  - 2026-04-29: SID 2026 Display of the Year for HLD
  - 2026-06-17: "Breakthrough in Switchable Holographic Displays"
  — [LG blog](https://blog.lookingglassfactory.com/)
- musubi: 7-inch consumer holographic photo/video frame built on HLD. Kickstarter $99 for the first 24 h, then $149. First production units were planned for June 2026 by the launch post, while the product page says July 2026. Reported to have no Wi-Fi/Bluetooth and up to 3 h on battery. — [LG blog: musubi](https://blog.lookingglassfactory.com/looking-glass-unveils-musubi-the-worlds-first-consumer-holographic-photo-and-video-frame/); [musubi product page](https://checkout.lookingglassfactory.com/products/musubi)
- Switchable HLD Gen2 (2026-06-17): a prototype that electrically switches between full-resolution 2D and holographic modes. It was shown at Vivatech with JCDecaux, with no release date. The post doesn't mention the Go or SDKs. — [LG blog: switchable](https://blog.lookingglassfactory.com/breakthrough-in-switchable-holographic-displays/)
- LG Help Center now lists a "43″ Switchable HLD" that "uses a different optical system" from Light Field Displays. — [LG Help Center: viewing cone](https://looking-glass.helpscoutdocs.com/article/350-what-is-the-looking-glass-viewing-cone)
- Studio 2: "For a 7-inch musubi frame, use the musubi app. To prepare video for a larger Hololuminescent Display, use HLD Author" (separate HLD docs site). — [LG docs: Studio 2.0 Alpha](https://lfdocs.lookingglassfactory.com/software/looking-glass-studio/studio-2)
- HLD-Templates repo (After Effects / Unreal product configurator templates for HLD) is active through 2026-05-28. — [HLD-Templates](https://github.com/Looking-Glass/HLD-Templates)
- Studio 2.0 Alpha (sign-up, rolling access): Windows x64 + macOS Apple silicon only, macOS 15+. It adds local Go sync, Go Wi-Fi/Blocks config over USB and Automatic power-on. — [LG docs: Studio 2.0 Alpha](https://lfdocs.lookingglassfactory.com/software/looking-glass-studio/studio-2)
- Liteforms is back as a web app (repo 2026-04-28; v0.0.1 2026-06-02). The Go getting-started guide now presents "Route A: Use Liteforms" (Desktop Mode + Bridge + Chromium) and "Route B: Mobile App + Blocks" (Standalone). — [liteforms-web](https://github.com/Looking-Glass/liteforms-web); [LG docs: Get Started with Go](https://lfdocs.lookingglassfactory.com/getting-started/looking-glass-go/get-started-with-looking-glass-go)
- "Android availability (August 12, 2026): The Looking Glass Go app is temporarily unavailable on Google Play" (APK 1.5.3 offered instead). — [LG docs: Get Started with Go](https://lfdocs.lookingglassfactory.com/getting-started/looking-glass-go/get-started-with-looking-glass-go)
- LG's own HDMI adapter cable for the Go is no longer sold. — [LG docs: Accessories](https://lfdocs.lookingglassfactory.com/getting-started/looking-glass-go/accessories)
- Unreal plugin v2.2.0-rc1 (2026-09-02). Bridge Python SDK fixes (2026-07). WebXR modernizing branch (2026-07/08, unmerged). — [Unreal plugin releases](https://github.com/Looking-Glass/Looking-Glass-Unreal-Plugin/releases); [Bridge-Python-SDK](https://github.com/Looking-Glass/Bridge-Python-SDK); [PR #59](https://github.com/Looking-Glass/looking-glass-webxr/pull/59)
- Bridge: the owner has 2.6.3 (verified locally). The bridge-sdk-samples were "updated for bridge 2.6.2" on 2025-07-08. The 27" docs require ≥2.6.0. — [local Bridge REST endpoint](http://localhost:33334/bridge_version); [bridge-sdk-samples](https://github.com/Looking-Glass/bridge-sdk-samples); [LG docs: 27" Portrait](https://lfdocs.lookingglassfactory.com/getting-started/looking-glass-27-light-field-display/looking-glass-27-light-field-display-portrait)

### Inferences
- The Go is still supported in docs and tooling, and LG built a new browser app for it in 2026, so the web route is LG's own preferred lightweight path. Product investment is clearly shifting to HLD, so expect slow web-library releases. Owning your interlacer (section 3) reduces the dependency.
- HLD/musubi is not a reason to switch for this project. musubi has no live input (no Wi-Fi; photo/video frame), and HLD content is authored as video.

### Gaps
- Bridge 2.6.3's release date and changelog: not found (no public changelog page located).
- Whether musubi actually shipped on schedule: no post-April-2026 shipping news found.
- I found no official statement on how long Go support will last.

---

## 9. (Added) Putting the Go in a front-door window facing outward: daylight, glass, distance, view cone, content, cabling

### Takeaway
The Go is a weak fit for a sunlit, outward-facing window. LG publishes **no nits figure** for the Go and no sunlight/UV/heat guidance. An independent review found it "looks pale" in daylight and works best "up close and in dimly lit areas". The 6-inch screen gives about 7.5×13 cm of image, so at 1–3 m the characters are small and stereo depth weakens. The 58° optimal cone covers a roughly 1–3 m wide zone straight in front at 1–3 m; approaching from a steep angle sees a flipped or black image. Expect the installation to work at dusk and night (or in a shaded porch), behind clean glass, with big, bold, high-contrast characters and modest depth.

Practical tether: in Desktop Mode, one USB-C (DP Alt Mode) cable carries both video and power from the Mac. A long run is the hard part. Cable length is not specified by LG; use the shortest certified cable, or HDMI to the third-party adapter.

### Cited Findings
- Official Go specs found: 1440×2560 panel; "Looking Glass Go: 58°" optimal horizontal viewing cone; up to 100 views over roughly 58°. — [LG docs: Display Settings on macOS](https://lfdocs.lookingglassfactory.com/software/looking-glass-bridge/display-settings-on-macos); [LG Help Center: viewing cone](https://looking-glass.helpscoutdocs.com/article/350-what-is-the-looking-glass-viewing-cone); [LG docs: How it works](https://lfdocs.lookingglassfactory.com/keyconcepts/how-it-works)
- Brightness: no nits rating for the Go was found in LG docs, help center or search results. The search summary reports that LG's help docs say for specific brightness values "please refer to Looking Glass directly". I did not open that page. — [LG Help Center: resolution article](https://looking-glass.helpscoutdocs.com/article/349-looking-glass-resolution)
- MIXED review (2024-11-14):
  - brightness "disappointing"
  - in daylight or direct sunlight it "looks pale and hardly comes into its own"
  - better in low light
  - "the actual resolution seems much lower" than 1440×2560
  - outside the viewing range "the image will turn black"
  - the 3D effect "only really comes into its own up close and in dimly lit areas", so a shelf or wall mount "doesn't make sense" in the reviewer's opinion
  — [MIXED review](https://mixed-news.com/en/looking-glass-go-review/)
- Cult of Mac review: viewers need to be roughly in front; the image is hard to see from the side (per search summary; page not opened). — [Cult of Mac review](https://www.cultofmac.com/reviews/looking-glass-go)
- Outside the viewing cone the 3D scene "will 'flip'". LG adds a privacy filter as a guardrail. Arm's length is recommended for the full 3D effect when filming. — [LG docs: Filming a Looking Glass](https://lfdocs.lookingglassfactory.com/keyconcepts/filming-a-looking-glass)
- Lighting: all Looking Glasses have edge lighting that illuminates the front and back, and scenes should account for it. Matching virtual lighting to real-world lighting enhances the illusion. — [LG docs: Lighting](https://lfdocs.lookingglassfactory.com/keyconcepts/3d-design-guidelines/lighting)
- Power + video: "With the exception of Looking Glass Go, which uses a single USB-C cable to deliver both power and video signal …". Desktop Mode requires a computer that can "output a 4K video signal via USB-C" (DP Alt Mode), or an HDMI-to-USB-C adapter. USB-A→USB-C cables do not work. — [LG docs: Bridge](https://lfdocs.lookingglassfactory.com/software/looking-glass-bridge); [LG docs: Standalone and Desktop Modes](https://lfdocs.lookingglassfactory.com/getting-started/looking-glass-go/standalone-and-desktop-modes)
- LG "strongly recommend[s] using the included USB-C cable with the Go". — [LG docs: Standalone and Desktop Modes](https://lfdocs.lookingglassfactory.com/getting-started/looking-glass-go/standalone-and-desktop-modes)
- LG no longer sells its HDMI adapter cable and recommends a third-party WJESOG adapter. — [LG docs: Accessories](https://lfdocs.lookingglassfactory.com/getting-started/looking-glass-go/accessories)
- The LG DP Alt Mode help article does not cover cable length, bandwidth or third-party/longer cables. — [LG Help Center: DP Alt Mode](https://looking-glass.helpscoutdocs.com/article/225-go-usb-c-display-port-alt-mode)
- Go Frame accessory: snap-on frame for shelf/desk use or wall-mounting. — [LG docs: Accessories](https://lfdocs.lookingglassfactory.com/getting-started/looking-glass-go/accessories)
- Burn-in caution for long static content applies (see section 5). — [LG Help Center: static images](https://looking-glass.helpscoutdocs.com/article/340-can-i-leave-static-images-on-the-display-for-long-periods)

### Inferences
These are geometry and physics estimates, not official.

**Image size and legibility**
- A 6" 9:16 diagonal is about 7.5 cm × 13.3 cm. A character 5 cm tall subtends ~2.9° at 1 m, ~1.4° at 2 m and ~1° at 3 m. Characters should fill most of the frame height.
- Use thick outlines (several px at 1440 width), flat saturated colours and very large or no text.
- Speech bubbles are unreadable beyond ~1–1.5 m unless they are a few words in huge type. Prefer icons or emoji-like symbols.

**View-cone coverage**
- At ±29°, the usable zone is about 1.1 × distance wide: ~1.1 m wide at 1 m, ~2.2 m at 2 m, ~3.3 m at 3 m, centred on the display normal.
- Someone walking up a path at more than ~30° off-axis sees the flipped/repeated or darkened image until they are roughly in front. Angle the Go toward the approach path.

**Depth at distance**
- 66 views over ~54–58° is ~0.85° per view. Eyes 6.5 cm apart span ~3.7° (≈4 views) at 1 m, ~1.9° (≈2 views) at 2 m and ~1.2° (≈1.4 views) at 3 m.
- So beyond ~2 m, stereo depth largely collapses and depth reads mainly through motion parallax as the visitor walks.
- Use moderate depth: layers close to the focal plane, behind-screen only. This also limits blur, because off-plane content blurs more.

**Daylight and glass**
- With no published nits figure and a review describing a pale image in daylight, an outward-facing window in sun will wash out. Outdoor viewers' eyes are daylight-adapted, and the window will reflect the bright street.
- Expect it to read well only at dusk, at night, or in a deep shaded porch.
- Bright, saturated characters on a dark backdrop survive ambient light better than a light backdrop. This conflicts with LG's "light backdrop" advice, which assumes indoor viewing.

**Extra pane of glass**
- A flat, clear, parallel pane does not change ray angles, so it should not disturb the light field. It only adds ~8% reflections (two surfaces, ~4% each) and any tint or low-E coating effects.
- Reflections of daylight and of the viewer are the real problem.
- Keep the Go close to the glass, consider a dark hood/shroud around it, and avoid a gap that shows reflections of the room behind.

**Heat and UV**
- Direct sun through glass can heat a small enclosed device and its optics, and UV exposure risks yellowing plastics and adhesives. LG gives no rating; avoid direct sun on the device. This is unverified, general electronics practice.

**Tether**
- In Desktop Mode the Go needs one USB-C DP Alt Mode connection that carries video and power. 1440×2560@60 DisplayPort is modest bandwidth, but passive USB-C cables that carry DP Alt Mode are typically ~1–2 m. Longer runs generally need active/optical USB-C cables, which may not carry enough power.
- A likelier long-run setup is a long HDMI cable from the Mac or mini PC to the WJESOG HDMI→USB-C adapter placed near the Go, with that adapter's USB power fed locally (check the adapter's power input).
- Alternatively, place a small dedicated x86 mini PC near the window and control it over the network. Under the Pi/ARM limits in section 5, that box should not be a Raspberry Pi.

### Gaps
- Official brightness (nits), panel type, operating temperature range, UV/sunlight guidance: not found. LG says to contact them.
- No LG guidance on viewing through an extra window pane or on outdoor-facing use.
- Maximum supported cable length for USB-C DP Alt Mode or the WJESOG adapter, and whether that adapter needs its own power: not found in official sources. The adapter's Amazon listing was not checked.
- No measured data on how the Go's hologram reads at 1–3 m. The distance figures above are geometric estimates.
