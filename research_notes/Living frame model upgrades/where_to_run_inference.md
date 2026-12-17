# Where on-device ML inference should run on an Apple silicon Mac while a web page renders heavy real-time graphics (state as of 28 Nov 2026)

How the numbers are labelled: **[measured-by-source]**, **[vendor claim]**, **[estimate]** (mine), **[unverified]** (I could not confirm it against a primary source), **[local check]** (I read the project's own installed files read-only; nothing was built or run). Chip and date are given wherever a figure is not from an M5 or is older than 2026.

Project baseline, from `living-frame/PLAN-framerate.md` (the project's own measurements, 27 Nov 2026): with nobody in view the hologram holds 60 fps, frames are usually 16.7 ms, 1 in 20 is 23 ms or more, the slowest are 25 to 28 ms; pose runs 12 times a second at about 19.5 ms per run on the GPU, about 230 ms of every second. Per the brief, with a person in view the models take 440 to 915 ms of every second and the hologram drops to 43 to 50 fps. The scheduler in `perception/src/browser/perception.ts` runs at most one synchronous model per animation frame, with `setTimeout(0)` after the frame.

---

## 1. MediaPipe Tasks Vision in a Web Worker in Chrome on macOS: support, stability, gains, CPU vs GPU delegate

### Takeaway
Running MediaPipe Tasks Vision in a dedicated (module) Worker is supported in the installed 1.2.3 package, and the GPU delegate can work inside a worker through an OffscreenCanvas WebGL2 context. The one published side-by-side test (Android Chrome, CPU delegate, Nov 2026) shows the expected pattern: the model costs the same, the main thread is freed, and display fps roughly doubles. There are no published numbers for Chrome on an Apple silicon Mac. A worker does not remove GPU contention when the GPU delegate is used, because the worker's WebGL context still shares Chrome's GPU process and the one integrated GPU.

### Cited Findings
- **Module workers.** Loading tasks-vision from a module worker used to fail with "importScripts is not supported". The issue was closed on 27 Apr 2026 when a maintainer wrote that version 0.10.35 should work "without any polyfills or hacks". Nobody in the thread confirmed that by testing; the older workaround was to eval `wasmLoaderPath` so that `globalThis.ModuleFactory` is set — [mediapipe #5257](https://github.com/google-ai-edge/mediapipe/issues/5257)
- **[local check] What the installed 1.2.3 ships.** Version 1.2.3 is installed in `perception/node_modules/@mediapipe/tasks-vision`. It ships `wasm/vision_wasm_module_internal.js` alongside the classic loader, and `FilesetResolver.for*Tasks(basePath, useModule)` has a `useModule` flag. So the module-worker path is present in the version the project uses (1.2.3 is later than 0.10.35) — local file: `/Users/you/holographic-frame/perception/node_modules/@mediapipe/tasks-vision/vision.d.ts`
- **[local check] Canvas and input types.** `VisionTaskOptions.canvas` accepts `HTMLCanvasElement | OffscreenCanvas` ("This has to be set for GPU processing"). `ImageSource` is declared as `TexImageSource`, which covers `VideoFrame`, `ImageBitmap` and `OffscreenCanvas`, so a worker can pass a transferred `VideoFrame` straight to `detectForVideo` — same local file, lines around 1862 and 2898.
- **[local check] Delegate options and threading.** The public `delegate` option is only `"CPU" | "GPU"`. The 1.2.3 WASM loader (`vision_wasm_internal.js`) contains no `SharedArrayBuffer`, `pthread` or `crossOriginIsolated` strings. This suggests the shipped vision WASM is a single-threaded build, so cross-origin isolation would not add XNNPACK threads [local check, inferred from strings; unverified against Google docs].
- **[local check] Inference backends in the binary.** The WASM binary contains `InferenceCalculatorXnnpack`, `InferenceCalculatorCpu`, `InferenceCalculatorLiteRt` and `InferenceCalculatorMlDriftWebGl`. It also contains WebGPU symbols (`MlDriftWebGpu`, `preinitializedWebGPUDevice`). That points to the "GPU" delegate in 1.2.3 being Google's ML Drift engine on WebGL2, with WebGPU code compiled in but not exposed as a public delegate [local check; inference from symbol names].
- **WebGL is needed even with the CPU delegate.** Vision tasks use WebGL for image pre- and post-processing even with `delegate: "CPU"`; without a WebGL context the task fails with "kGpuService ... was not provided". If no canvas is passed, the GraphRunner creates an `OffscreenCanvas` itself. The PR author runs PoseLandmarker in a Web Worker for a browser game, with a GPU-to-CPU fallback. The PR was opened 24 Nov 2026 and is not merged, so this is a docs proposal attributed to a maintainer's comment in #5970 — [mediapipe PR #6422](https://github.com/google-ai-edge/mediapipe/pull/6422)
- **Worker vs main thread, the only published side-by-side.** Redmi Note 11S, Android Chrome, CPU delegate, FaceLandmarker, 21 Nov 2026 **[measured-by-source]** — [open-ar-filter/ouaf #6](https://github.com/open-ar-filter/ouaf/issues/6):
  - Display fps went from 12.0 on the main thread to 29.0 in a worker with VideoFrame transfer, and 28.6 with ImageBitmap transfer.
  - Main-thread tracking time went from 75 ms (p50) to 0.0 ms.
  - Inference time was unchanged (about 75 ms vs 76.8 ms p50). Results per second fell from about 12 to 9.5.
  - Drawn landmarks were 141 ms old at p50 and 236 ms at p95. 67% of frames were dropped while the worker was busy.
  - On a busy host page, event-loop lag p95 fell from about 330 ms to 10–17 ms.
  - VideoFrame transfer was slightly better than ImageBitmap. The decision was a dedicated worker with VideoFrame transfer and a main-thread fallback.
  - Not a Mac and not the GPU delegate; desktop runs were not reported.
- **Frames into a worker in Chrome (MediaStreamTrackProcessor).** In the spec, MediaStreamTrackProcessor is exposed only in dedicated workers. Chrome's shipped version (since Chrome 94) is exposed on Window, and per Mozilla it is main-thread only. Transferring a MediaStreamTrack to a worker was not implemented in Chrome when Mozilla wrote this (post undated in my notes) — [Mozilla WebRTC blog](https://blog.mozilla.org/webrtc/unbundling-mediastreamtrackprocessor-and-videotrackgenerator/); [MDN MediaStreamTrackProcessor](https://developer.mozilla.org/en-US/docs/Web/API/MediaStreamTrackProcessor). MDN says browsers differ on whether it is exposed on window or in workers, which makes the two incompatible.
- **VideoFrame in workers.** VideoFrame is available in dedicated workers — [MDN VideoFrame](https://developer.mozilla.org/docs/Web/API/VideoFrame)
- **iOS and Safari, side note only.** On iOS 17+, tasks-vision fell back to `document.createElement("canvas")` inside workers and threw. The workaround is to pass `new OffscreenCanvas(1,1)` explicitly — [mediapipe #5292](https://github.com/google/mediapipe/issues/5292); [virtual-try-on PR #163](https://github.com/ElevenSpectacles/virtual-try-on/pull/163)
- **Official CPU vs GPU numbers exist only for Android.** HandLandmarker Full on a Pixel 6: 17.12 ms on CPU vs 12.27 ms on GPU **[vendor claim; Android, not Mac]**. The Pose Landmarker page gives no latency table — [Hand Landmarker docs](https://developers.google.com/edge/mediapipe/solutions/vision/hand_landmarker); [Pose Landmarker docs](https://developers.google.com/edge/mediapipe/solutions/vision/pose_landmarker)
- **Pose model input sizes.** The pose detector takes 224x224x3 and the landmarker 256x256x3, both float16, for lite, full and heavy — [Pose Landmarker docs](https://developers.google.com/edge/mediapipe/solutions/vision/pose_landmarker)

### Inferences
- **What a worker gains.** On this page, a worker turns 440–915 ms per second of main-thread blocking into close to 0 ms. The hologram's main thread then only waits on its own work. The gain is largest in the CPU-delegate case: there the model's cost moves entirely onto another core (M5: 4 performance and 6 efficiency cores), and the GPU only sees MediaPipe's small WebGL preprocessing [estimate, by analogy with ouaf's 12 → 29 fps; no Mac measurement exists].
- **Worker with the GPU delegate.** The main thread stops blocking, but the worker's WebGL2 context submits to the same Chrome GPU process and GPU. If the hologram leaves the GPU little idle time, model work can still push hologram frames late. The project's figure of 19.5 ms per pose run is likely dominated by waiting for queued hologram drawing at the result readback, rather than by the model itself (see section 3) [estimate].
- **CPU vs GPU delegate for small models on Apple silicon.** No Mac measurement was found. Lite-class 224–256 px models are tiny. Single-threaded WASM XNNPACK on an M5 performance core plausibly runs them in the high single-digit to low tens of milliseconds [estimate, unverified]. That cost lives entirely on the worker's core and never queues behind hologram draws. For this page, CPU in a worker is the variant most likely to protect 60 fps. GPU in a worker is the variant most likely to give lower model latency when the GPU is idle. Measure both: the project's `senseDelegate` setting in Step 1c makes the comparison one setting change.
- **Cost of a worker.** Results arrive one hop later (ouaf measured about 80 ms from frame to result on a slow phone). The cat reacting to people does not need sub-100 ms latency. Gestures may feel slightly slower [estimate].
- **Effort.** Moderate. `perception/src/browser/tasks.ts` already describes the path: re-implement the wrappers in a module worker using `useModule=true`, and post `VideoFrame`s. In Chrome, get frames on the main thread with `requestVideoFrameCallback` and `new VideoFrame(video)`, then transfer them, or create MediaStreamTrackProcessor on the main thread and transfer its `readable` stream. Transferable ReadableStream support in Chrome is from my prior knowledge and was not re-verified this session.
- **Risks.**
  - MediaPipe worker support was declared fixed without a test in the thread (#5257).
  - GPU-delegate init in a worker may fail on some setups. Keep the CPU fallback that `tasks.ts` already has.
  - Each worker loads its own about 14.7 MB WASM [local check: file size].

### Gaps
- No published measurement of MediaPipe Tasks Vision (any version) in a Worker vs on the main thread in Chrome on any Apple silicon Mac, with either delegate.
- No published CPU vs GPU delegate comparison for Pose, Gesture or Face on Apple silicon in Chrome.
- Not confirmed from Google docs whether a multi-threaded (pthreads) vision WASM build exists for 1.2.3. The local strings suggest it does not.
- Not confirmed whether Chrome stable in Nov 2026 exposes MediaStreamTrackProcessor in workers, or supports transferring a MediaStreamTrack to a worker.

---

## 2. WebGPU and WebNN in Chrome on macOS, late 2026

### Takeaway
WebGPU has shipped in Chrome on macOS since Chrome 113. MediaPipe Tasks Vision's public GPU delegate still appears to be WebGL-based. LiteRT.js (July 2026) is Google's WebGPU (ML Drift) runtime for .tflite models. WebNN is not shipped in stable Chrome: the M147–149 origin trial was switched off in March 2026 and expired on 11 Aug 2026, and the feature flag defaults to off on the M155 branch. On Apple silicon (macOS ≥14.4), Chromium's WebNN backend is Core ML, and it can request the Neural Engine. In a kiosk you control, it is reachable only behind a flag, as an experiment.

### Cited Findings
- **WebGPU shipped.** WebGPU shipped by default in Chrome 113 on ChromeOS, macOS and Windows — [Chrome blog](https://developer.chrome.com/blog/webgpu-release)
- **MediaPipe and WebGPU.** On 16 Jan 2025 a maintainer said "Our Vision tasks do use WebGL at the moment", with WebGPU work focused on the LLM Inference API. The issue was still open, with no WebGPU vision delegate, as of the latest comments on 6 Feb and 11 Aug 2026 — [mediapipe #5826](https://github.com/google-ai-edge/mediapipe/issues/5826). The installed 1.2.3 binary's inference calculator is `InferenceCalculatorMlDriftWebGl` [local check].
- **LiteRT.js.** Announced 9 Jul 2026 (`@litertjs/core`) — [Google Developers Blog](https://developers.googleblog.com/en/litertjs-googles-high-performance-web-ai-inference/):
  - Backends: CPU via XNNPACK (multi-thread, relaxed SIMD); GPU via ML Drift on WebGPU; NPU via WebNN, described as "currently experimental in Chrome and Edge".
  - "Up to 3x" faster than other web runtimes **[vendor claim]**; GPU or NPU 5–60x faster than CPU for demanding workloads **[vendor claim]**.
  - Benchmarks ran on a 2024 MacBook Pro M4 in an unnamed browser. One chart is labelled "WebNN (via Apple CoreML)".
  - Per-model values could not be read from the charts. One secondary analysis reports LiteRT.js vs ONNX Runtime Web on WebGPU at 3.15x (EfficientNet) and 1.11x (Inception v3) **[unverified secondary]** — [Better Stack guide](https://betterstack.com/community/guides/ai/litert-js-browser-ai/)
  - In environments without JSPI, the whole model falls back to WASM on CPU if any op is unsupported — [Better Stack guide](https://betterstack.com/community/guides/ai/litert-js-browser-ai/)
- **Pose on LiteRT.js WebGPU.** One package reports BlazePose heavy at about 25 ms per call with LiteRT.js WebGPU, vs 446 ms with its legacy tflite-js path **[measured-by-source; hardware not stated; low confidence]** — [pose_detection on pub.dev](https://pub.dev/packages/pose_detection). A browser mocap demo runs BlazePose on LiteRT.js WebGPU but publishes no numbers — [LiteRT.js-Mocap](https://github.com/JasonWilder117/LiteRT.js-Mocap)
- **WebNN status in Chrome** — [webnn #964](https://github.com/webmachinelearning/webnn/issues/964):
  - Chrome Platform Status lists WebNN as "Proposed", with flag `web-machine-learning-neural-network`.
  - The Chrome origin trial (Chrome 147–149) is "Closed — Complete" and ended 11 Aug 2026. It was re-enabled for M147 on 10 Mar 2026 and disabled again on 27 Mar 2026 for "release blocking issues".
  - `kWebMachineLearningNeuralNetwork` is `default_state = false` on the M155 branch and main.
  - webnn.io lists a future trial for "Chrome: 160 (TBD) to 164 (TBD)" (updated 9 Oct 2026), and its install page points to Canary plus the flag.
  - The issue was closed 16 Nov 2026 as answered by docs PRs.
  - The blink-dev threads agree on the trial timeline: [Intent to Experiment: WebNN](https://groups.google.com/a/chromium.org/g/blink-dev/c/5CWKSChYo98); [mail-archive msg15933](https://go.mail-archive.com/blink-dev@chromium.org/msg15933.html)
- **WebNN's macOS backend.** On macOS ≥14.4 on Apple silicon, Chromium uses Core ML (`kWebNNCoreML` enabled by default inside the WebNN implementation) — [webnn-docs PR #34, merged 6 Nov 2025](https://github.com/webmachinelearning/webnn-docs/pull/34/files):
  - device "cpu" maps to `MLComputeUnitsCPUOnly`; "gpu" to `CPUAndGPU` or `All`; "npu" to `MLComputeUnitsCPUAndNeuralEngine` or `All`.
  - Without the `kWebNNCoreMLExplicitGPUOrNPU` flag, both "gpu" and "npu" default to `MLComputeUnitsAll`.
  - On Intel Macs or macOS <14.4, it falls back to TFLite with XNNPACK.
- **Neural Engine observed.** A Chromium WebNN commit notes: "when data is fp16, it gets executed on ANE" — [Chromium commit 5a3727be](https://chromium.googlesource.com/chromium/src/+/5a3727be66e065dc27dc77ae8e49d134421610ba)
- **ONNX Runtime Web.** It has a WebNN execution provider, documented as needing the "Enables WebNN API" flag in Chrome or Edge, and it recommends the `onnxruntime-web@dev` nightly — [ONNX Runtime WebNN EP docs](https://onnxruntime.ai/docs/tutorials/web/ep-webnn.html)
- **Transformers.js.** An Oct 2026 talk deck describes Transformers.js 4.3.1 with WebNN, WebGPU and WASM backends, and says WebNN is flag-only in Chrome and Edge and uses Core ML on macOS 14.4+ on Apple silicon **[secondary]** — [ultimate-guide-browser-ai](https://github.com/vibeprogrammer/ultimate-guide-browser-ai)

### Inferences
- **WebGPU does not end contention.** WebGPU does not remove GPU contention, because it is the same GPU. Its gains would be faster kernels and naturally asynchronous readback (`mapAsync`), not freeing the GPU. Moving to LiteRT.js means dropping MediaPipe Tasks and re-implementing what the tasks do: pose detector plus ROI tracking, landmark smoothing, hand-gesture classifier, face mesh and blendshapes. That is high effort [estimate].
- **WebNN with "npu" is the only browser route to the Neural Engine,** and it would take model work off the GPU. On a kiosk Chrome started by the project's own launcher, the flag could be turned on. The risks are that the feature has been pulled twice for release-blocking bugs, could change or break with any Chrome update, is not used by MediaPipe Tasks, and needs fp16 models converted to TFLite (LiteRT.js) or ONNX with hand-written pre- and post-processing. Without `kWebNNCoreMLExplicitGPUOrNPU`, "npu" maps to `MLComputeUnitsAll`, so Core ML may still place parts of the model on the GPU. High effort, high risk; not a near-term choice [estimate].

### Gaps
- No measured speeds found for pose, hand or face models via WebNN or Core ML in Chrome on any M-series Mac.
- No per-model LiteRT.js WebGPU latencies on Apple silicon (Google's chart values were not readable).
- Not confirmed whether any MediaPipe Tasks release in 2026 exposes a WebGPU or WebNN delegate publicly. The local binary has WebGPU symbols, but the API offers only CPU and GPU.
- Exact Chrome command-line feature name for enabling WebNN in a kiosk not verified beyond the flag and feature names above.

---

## 3. GPU contention: what makes a WebGL page drop frames when ML shares the integrated GPU, and how to keep 60 fps

### Takeaway
The documented mechanisms are these: synchronous GPU-to-CPU readbacks (`readPixels` to the CPU, `getError` and the like), which flush the whole queue and wait for it; DOM video texture uploads, which add an internal shader pass and pipeline flush; and main-thread blocking while waiting on results. No primary Chromium document describes how WebGL contexts from a page and from a worker are prioritised against each other in the GPU process. Chromium's scheduler has per-sequence priorities internally, but pages cannot set them. Documented ways to hold 60 fps are: async readback with fences, uploads before draws, running models only on new frames (`requestVideoFrameCallback`), moving work to a worker, and fixed budgets.

### Cited Findings
- **Stalling calls.** `getError`, `getParameter` and similar calls "cause synchronous stalls on the calling thread… if they need to wait for all graphics work to be completed (with an effect similar to glFinish())". `readPixels()` to the CPU with no PIXEL_PACK buffer is "a finish and round-trip" — [MDN WebGL best practices](https://developer.mozilla.org/en-US/docs/Web/API/WebGL_API/WebGL_best_practices)
- **Async readback.** MDN's pattern is `readPixels` into a PIXEL_PACK_BUFFER, then `fenceSync`, `flush`, polling `clientWaitSync` with timeout 0, then `getBufferSubData` — [MDN WebGL best practices](https://developer.mozilla.org/en-US/docs/Web/API/WebGL_API/WebGL_best_practices)
- **Video uploads.** "Most texture uploads from DOM elements will incur a processing pass that will temporarily switch GL Programs internally, causing a pipeline flush". The recommendation is to upload before drawing — [MDN WebGL best practices](https://developer.mozilla.org/en-US/docs/Web/API/WebGL_API/WebGL_best_practices)
- **How much sync readback costs in practice.** One WebGL project measured a blocking `readPixels` costing about 346 ms at 512² up to about 3.9 s at 1920² (because it flushed every queued pass), and under 1 ms with a pixel-pack buffer **[measured-by-source; different app]** — [Chromashift PR #202](https://github.com/ford442/Chromashift/pull/202). gpu.js reports async PBO-plus-fence readback cut main-thread blocking from about 96% to about 1.4% **[measured-by-source]** — [gpu.js 2.20.0 release](https://newreleases.io/project/github/gpujs/gpu.js/release/2.20.0). A Chromium graphics-dev thread explains that ReadPixels time is the GPU-side flush, which shows up as main-thread wall time — [Chromium graphics-dev](https://groups.google.com/a/chromium.org/g/graphics-dev/c/Q_29VVa-Vfc)
- **MediaPipe and readback.** Keeping MediaPipe outputs as WebGL textures on a shared context recorded zero readbacks per frame and about 1.2 ms of main-thread time at p50 (headless Chrome, integrated GPU; the author calls it non-representative) — [ouaf PR #82](https://github.com/open-ar-filter/ouaf/pull/82). GPU-to-CPU transfer dominated segmentation cost; commenters suggested `getAsWebGLTexture()` rather than array getters — [mediapipe #4630](https://github.com/google-ai-edge/mediapipe/issues/4630)
- **Chromium's scheduler.** The GPU scheduler has sequences with priorities and raises a sequence's priority while a client waits on it (WaitForGetOffset/TokenInRange) — [Chromium scheduler.h](https://chromium.googlesource.com/chromium/src/+/HEAD/gpu/command_buffer/service/scheduler.h). There is no web-exposed priority control (my reading; no source says otherwise).
- **Watchdog.** Chrome's GPU watchdog kills the GPU process if the driver takes too long. Because the process is shared, this loses every WebGPU and WebGL device in it — [toji.dev device-loss best practices](https://toji.dev/webgpu-best-practices/device-loss.html)
- **requestVideoFrameCallback.** It fires when a new video frame is sent to the compositor, at the video's rate capped by refresh rate (a 20 fps camera gives about 20 callbacks a second). It runs on the main thread and can be one vsync late. For WebRTC it gives `captureTime`, `receiveTime`, `rtpTimestamp` and `processingDuration`. Supported since Chrome 83 — [web.dev rVFC article](https://web.dev/articles/requestvideoframecallback-rvfc)

### Inferences
- **Most likely cause on this page.** When MediaPipe's GPU delegate finishes a run on the main thread, it has to bring landmarks back to the CPU. In WebGL that is a synchronous readback, which waits for all queued GPU work, including the 66-view hologram frame already submitted. So each run costs "model time + time to drain the hologram's queue". That fits about 19.5 ms per pose run even with nobody in view, for a model that is tiny at 256x256 [estimate; MediaPipe's internal readback method is not documented — see Gaps]. With a person in view, more runs mean more drains, and the main thread loses whole frames, hence 43–50 fps.
- **Fix 1: take the wait off the main thread.** A worker does this. With the GPU delegate the stall moves into the worker. With the CPU delegate there is almost no GPU drain to wait on.
- **Fix 2: give the GPU less model work.** Use the CPU delegate, the Neural Engine via a native helper, or fewer runs.
- **Fix 3: budget.** Cap model milliseconds per second (for example, refuse to start a run if more than about 150 ms have been used in the last second, or if the last frame took over 18 ms). Schedule runs right after `requestAnimationFrame` hands off a frame, not just before one is due [estimate; this is a design suggestion].
- **Video uploads are probably a small cost.** The 720p camera texture enters MediaPipe's WebGL context about 20 times a second. Switching to the 360p `ch3` stream cuts decode and upload bytes by about 4x; models resize to 224/256 anyway [estimate].

### Gaps
- MediaPipe Tasks Web does not document whether the GPU delegate uses a synchronous `readPixels` or an async fence path for landmark outputs; no MediaPipe-specific report was found.
- No primary Chromium design doc found on how WebGL contexts from a main thread and from a worker (OffscreenCanvas) of the same page are scheduled against each other on macOS (ANGLE on Metal).
- No measurement of GPU busy time for the 66-view hologram on the M5. That number decides whether a GPU-delegate worker can coexist at 60 fps.

---

## 4. A native macOS helper (Vision, Core ML, SoundAnalysis): Neural Engine use, timings, video input, link to the page, permissions, signing

### Takeaway
A small Swift command-line helper can run Apple Vision body, hand and face requests (or converted Core ML models) on the Neural Engine with almost no GPU use: it can pin request stages to a device with `VNRequest.setComputeDevice(_:for:)` (macOS 14+). It can read the MediaMTX relay on 127.0.0.1 through FFmpeg demuxing, decode with VideoToolbox, and serve results to the page over a localhost WebSocket. Run from Terminal, as a launchd daemon, or talking only to loopback, it needs no camera, microphone or local-network prompt. It can be built and ad-hoc signed without a paid account. The trade-offs are different landmark sets (Apple body pose has 19 joints vs MediaPipe's 33), rewriting the gesture and face logic, and a second process to look after.

### Cited Findings
- **Pinning Vision to a device.** `VNRequest.setComputeDevice(_ computeDevice: MLComputeDevice?, for computeStage: VNComputeStage)` and `supportedComputeStageDevices` are available from macOS 14.0. They let a Vision request's stages be pinned to a compute device; `nil` lets the framework choose — [Apple docs: setComputeDevice(_:for:)](https://developer.apple.com/documentation/vision/vnrequest/setcomputedevice(_:for:))
- **Apple's body pose.** `VNHumanBodyPoseObservation.JointName` has 19 joints (6 head, 6 arm, root, 6 leg), on macOS 11+ — [Apple docs: JointName](https://developer.apple.com/documentation/vision/vnhumanbodyposeobservation/jointname). MediaPipe's pose landmarker gives "the full 33-point mapping" — [Pose Landmarker docs](https://developers.google.com/edge/mediapipe/solutions/vision/pose_landmarker). A 3D body pose request (17 joints) dates from WWDC23 — [WWDC23 session 111241](https://developer.apple.com/videos/play/wwdc2023/111241/)
- **Vision updates.** WWDC25's Vision session added document reading, lens smudge detection and an updated hand pose model — [WWDC25 session 272](https://developer.apple.com/videos/play/wwdc2025/272/). A WWDC26 Vision session exists (tap-to-segment and others), not reviewed in detail — [WWDC26 237](https://developer.apple.com/wwdc26/237/)
- **Vision body pose timings: low confidence, no Apple figures.**
  - About 6–13 ms per frame on the Neural Engine, Mac model not stated **[measured-by-source? unverified]** — [blakecrosley.com](https://blakecrosley.com/blog/vision-framework-built-in)
  - 8–12 ms on iPhone 13+; about 2–3 ms on A17 Pro; CPU fallback about 30–40 ms when the ANE is busy **[single-author claims, unverified]** — [dev.to post](https://dev.to/benjamin_pires_59127eddff/on-device-pose-estimation-on-ios-what-actually-works-in-production-not-just-research-papers-48ma)
  - A 2026 comparison notes that Apple publishes no per-stage timings for VNDetectHumanBodyPoseRequest — [lionvaplus](https://lionvaplus.com/blog/blazepose-vs-apple-vision-2026-27-fps-is-37-ms-per-frame.php)
- **Core ML detector timings.** YOLOv3 on the ANE: 5.4 ms on M1, 3.2 ms on M4 Pro **[measured-by-source per search summary; I could not read the PDF to confirm]** — [arXiv 2511.13450](https://arxiv.org/pdf/2511.13450). yolo11n on MPS (GPU, not ANE) on an M3 MacBook Air: 9.2 ms **[measured-by-source]** — [yolo hexdocs, MacBook Air M3](https://hexdocs.pm/yolo/macbook_air_m3.html)
- **Compute units.** They are chosen at load time and not stored in the .mlpackage. `CPU_AND_NE` excludes the GPU. An fp32 model never reaches the ANE — [RF-DETR Core ML export docs](https://rfdetr.roboflow.com/latest/exports/coreml/). Converted ML programs default to float16 — [coremltools typed execution](https://coremltools.readme.io/docs/typed-execution)
- **Getting video in.**
  - SwiftRTSPPlayer uses FFmpeg (as a linked xcframework) to demux RTSP, then VideoToolbox `VTDecompressionSession` to produce NV12 CVPixelBuffers — [SwiftRTSPPlayer](https://github.com/jasminlapalme/SwiftRTSPPlayer)
  - FFmpeg's VideoToolbox hwaccel puts a CVPixelBufferRef in `frame->data[3]` (2018 thread) — [ffmpeg-user](https://ffmpeg.org/pipermail/ffmpeg-user/2018-October/041554.html)
  - MediaMTX serves LL-HLS on macOS — [MediaMTX (fork mirror of README)](https://github.com/jsbohnert/mediamtx). HLS, even LL-HLS, adds "a second or more" of latency per an Apple forum developer — [Apple forums 810542](https://developer.apple.com/forums/thread/810542)
- **Local network privacy** — [Apple TN3179](https://developer.apple.com/documentation/technotes/tn3179-understanding-local-network-privacy):
  - The local network is IP networks on broadcast-capable interfaces (Wi-Fi, Ethernet), plus multicast and broadcast addresses.
  - Outgoing connections need the privilege. Listening for incoming TCP does not.
  - Automatically allowed: launchd daemons, anything running as root, and "command-line tools run from Terminal or over SSH, including any child processes".
  - Not exempt: launchd agents (they need `AssociatedBundleIdentifiers` or SMAppService).
  - A helper spawned by an app is attributed to that app.
  - Standalone executables that need a usage string embed an Info.plist ("Create Info.plist Section in Binary").
- **Signing.** Apple's linker ad-hoc signs arm64 binaries at link time, which satisfies Apple silicon's code-signing requirement. Gatekeeper intervenes only on quarantined (downloaded) files — [Apple forums 740680](https://developer.apple.com/forums/thread/740680); [Eclectic Light, 11 Aug 2026](https://eclecticlight.co/2026/08/11/how-can-you-run-code-that-hasnt-been-notarised/)

### Inferences
- **Video path.** Have the helper read `rtsp://127.0.0.1:<mediamtx port>/<path>` (MediaMTX already relays the G100, which allows only one client). Demux with libavformat, decode with VideoToolbox (hardware, cheap), and hand each `CVPixelBuffer` to a `VNImageRequestHandler`, with the requests pinned to the Neural Engine where `supportedComputeStageDevices` allows [estimate/design].
  - Simplest prototype: `ffmpeg -i rtsp://127.0.0.1/... -f rawvideo -pix_fmt bgra -s 640x360 -r 12 pipe:1` read by Swift from stdin. It costs CPU for software scaling, but it is trivial to build [estimate; I found no source for this exact pipe].
  - Avoid HLS: it adds 1–2 s of lag.
- **Permissions.** Loopback is not a broadcast-capable interface, so reading from 127.0.0.1 and serving a WebSocket on 127.0.0.1 should never trigger local-network privacy [inference from TN3179's definition; TN3179 does not mention loopback explicitly]. Connecting directly to the G100 would count as local network: fine if started from Terminal or as a launchd daemon, prompted if started by a launchd agent or an app (such as the planned Dock launcher app), which becomes the responsible process. No camera or microphone permission should be needed, because no capture device is opened [inference; no Apple source fetched that states it].
- **Link to the page.** A localhost WebSocket (for example ws://127.0.0.1:PORT) sending JSON landmarks at 12–20 Hz is a few KB/s. The page parses it in microseconds. Chrome allows a `ws://` connection to localhost from a localhost page [estimate]. If the helper does all vision, the page no longer needs the camera WebRTC stream for perception, which removes Chrome's video decode and upload [estimate; check whether the page displays the camera].
- **Expected gains.** Close to 0 ms of main thread and close to 0 GPU for vision. The hologram gets the whole GPU and should hold 60 with people in view, provided the hologram alone fits in about 16.7 ms [estimate].
- **Effort.** High.
  - A new Swift target (about 500–1500 lines with FFmpeg bindings; less with an `ffmpeg` subprocess).
  - Rewrite the gesture logic: Apple's hand pose gives joints, not MediaPipe's gesture categories, so you need your own classifier or Create ML.
  - Rewrite the face logic: Apple face landmarks vs MediaPipe's face mesh and blendshapes.
  - Map 19 joints instead of 33.
  - Supervise the helper from the launcher (start, restart, health in `./frame status`).
- **Alternative to rewriting the logic.** Run the same BlazePose, hand and face models natively through ONNX Runtime with the CoreML EP, or convert them to Core ML. That keeps the landmark formats but adds model-conversion work, and you must check that the converted ops land on the ANE (fp16, static shapes) [estimate]. CoreML EP docs: [ONNX Runtime CoreML EP](https://onnxruntime.ai/docs/execution-providers/CoreML-ExecutionProvider.html)
- **Risks.**
  - Core ML may silently place parts of a model on the GPU or CPU (see section 5).
  - The helper is a second failure point.
  - Apple's pose model differs in quality and joint set, which may change how the cat behaves.
- **SoundAnalysis.** YAMNet already runs in a worker; moving it to SoundAnalysis would gain little for the hologram [estimate].

### Gaps
- No Apple-published or credible independent timing for VNDetectHumanBodyPoseRequest, VNDetectHumanHandPoseRequest or face landmarks on any M-series Mac, let alone an M5.
- No measurement of how much GPU (if any) Vision's pose requests use on macOS 26 when the ANE is available.
- No source fetched confirming that TCC camera or microphone permission is not needed for decoding a network stream (expected, not verified).
- No source for SoundAnalysis compute-unit placement or power.
- Not verified whether `swiftc` from the free Command Line Tools is enough (expected yes) or whether full Xcode is needed for a helper using Vision.

---

## 5. What the M5's Neural Engine offers, and which workloads can and cannot use it

### Takeaway
Apple says only "a faster 16-core Neural Engine" for M5, with no TOPS figure. Apple's M5 AI headline is instead the new Neural Accelerators in each GPU core. One independent (single-author, non-peer-reviewed) 2026 study measured the M5 ANE at about 18.8 TFLOP/s on convolutions and about 13x the GPU's energy efficiency on conv stacks. The ANE suits fixed-shape fp16 convolutional vision models, which is exactly the pose, hand and face class. It cannot run fp32, data-dependent control flow, symbolic shapes or certain ops. Core ML may split a model across units without telling the caller.

### Cited Findings
- **Apple's M5 claims** — [Apple Newsroom, Oct 2025](https://www.apple.com/newsroom/2025/10/apple-unleashes-m5-the-next-big-leap-in-ai-performance-for-apple-silicon/):
  - 16-core Neural Engine, described as faster, with no number.
  - A 10-core GPU with a Neural Accelerator in each core: "over 4x the peak GPU compute performance [for AI] compared to M4".
  - 153 GB/s unified memory bandwidth (about 30% over M4).
  - Up to 4 performance and 6 efficiency cores.
  - Core ML, MPS and Metal 4 apps gain automatically; Tensor APIs in Metal 4 program the Neural Accelerators.
  - All **[vendor claim]**, from tests on a 14-inch MacBook Pro.
- **TOPS figures.** The Register notes Apple gave no TOPS for M5 — [The Register](https://www.theregister.com/2025/10/15/apple_goes_all_in_on/). A figure of about 133 TOPS circulates via TechRadar with no stated basis **[unverified]** — [TechRadar](https://www.techradar.com/pro/the-ai-tsunami-apples-m5-chip-delivers-a-12x-performance-leap-heres-what-the-neural-accelerators-mean-for-your-mac). For context, Apple quoted 38 TOPS for the M4 ANE in 2024 **[vendor claim; from prior knowledge, not re-fetched this session]**.
- **Independent study** — Bryngelson, "Apple Neural Engine", arXiv 2606.22283, June 2026, single author, not peer reviewed; measurements on M1 and M5 plus static analysis A11 to M5 — [arXiv 2606.22283](https://arxiv.org/html/2606.22283v1):
  - **Measured on M5:**
    - ANE compute roof about 10.2 TFLOP/s on matmul and 18.8 TFLOP/s on conv; 24.1 GB/s standalone bandwidth, effective stream about 57 GB/s; working-set limit about 4.72 MB.
    - For comparison, the M5 GPU measured 30.9 TFLOP/s and 229.7 GB/s; the CPU 1.9 TFLOP/s and 130.4 GB/s.
    - On a 16-deep 3x3 conv stack, the ANE ran about 4.2x faster than the GPU, at 2289 vs 175 GFLOP/s/W (13x).
  - **Architecture:**
    - The compiler's architectural core count is 4 on base M1 and 16 on M5 (decompile-derived; Apple advertises "16-core" for both).
    - M5 tensor limits are 4x M1 (decoded from compiler tables, not measured).
    - All compressed weight forms (int8, int4 LUT, sparsity, blockwise) stream on M5 at 1.6–1.8x fp16 on bandwidth-bound layers.
  - **Limits:**
    - fp16 datapath end to end (max 65504).
    - Static control flow only; loops need fixed trip counts; symbolic shapes are unreachable on the direct path.
    - About a 2 MB working-set design threshold on M1.
    - 3D convolution never lowers to the ANE; reduce_prod, scatter and recurrent cells have no ANE path on M1–M5.
    - One submission in flight at a time.
    - Core ML's planner can split a model across CPU, GPU and ANE "and the caller is not told where each segment ran", though `MLComputePlan` reports the device per op.
  - **Per-call cost:** a tiny conv graph takes about 190 µs per call on M1, about 98% of it dispatch overhead; the M1 per-dispatch floor is about 0.23 ms **[measured-by-source, M1]**.
  - **Which unit suits which work:** conv and vision stacks and short-sequence attention favour the ANE. Large square matmul, long-sequence attention and bandwidth-bound decode favour the GPU. Trivial ops below the dispatch floor favour the CPU.
- **Precision.** The ANE has no fp32 path, so fp32 bundles run as if CPU-only — [RF-DETR Core ML docs](https://rfdetr.roboflow.com/latest/exports/coreml/). A Chromium WebNN commit observed fp16 graphs executing on the ANE — [Chromium commit](https://chromium.googlesource.com/chromium/src/+/5a3727be66e065dc27dc77ae8e49d134421610ba)
- **Model coverage.** MediaPipe pose models are float16 at 224/256 px inputs — [Pose Landmarker docs](https://developers.google.com/edge/mediapipe/solutions/vision/pose_landmarker)

### Inferences
- **Fit.** MediaPipe-class models (small fp16 CNNs, fixed 224–256 px input, no data-dependent control flow inside the network) are the ANE's best case. The data-dependent parts (detector-to-landmarker ROI tracking, NMS, smoothing) belong on the CPU around the model. Apple's Vision requests already do this split internally [estimate].
- **Dispatch overhead is negligible here.** At 12–23 runs per second, about 0.2 ms per dispatch is irrelevant [estimate, M1-based floor].
- **GPU Neural Accelerators do not help.** The M5's new per-core GPU Neural Accelerators would not help this project: they live on the GPU the hologram needs [inference].

### Gaps
- No Apple TOPS figure for the M5 ANE; no independent M5 ANE latency for any pose, hand or face model.
- The Bryngelson figures come from a CoreML-free direct path, so Core ML and Vision may add overhead. They are single-author and not peer reviewed.
- Not confirmed which Vision requests run wholly on the ANE on macOS 26.

---

## 6. Energy and heat on a fanless MacBook Air: GPU vs Neural Engine vs CPU, and sustained-load throttling

### Takeaway
Independent measurements consistently find the ANE draws a few watts where the GPU draws tens, and is several to tens of times more energy-efficient on conv-style work. The fanless M5 Air sustains only about 7–9 W of SoC power under long combined loads and loses about 18% of GPU performance in a sustained 3DMark loop. The project's reported 23 W total draw suggests the machine is near its sustained limit. Removing inference from the GPU should reduce both the frame budget pressure and the heat.

### Cited Findings
- **MacBook Air 13 M5 entry (8-core GPU, 16 GB), Notebookcheck review dated 7 Mar 2026** **[measured-by-source]** — [Notebookcheck](https://www.notebookcheck.net/Insane-performance-and-efficiency-without-fans-Apple-MacBook-Air-13-M5-Entry-Review.1242707.0.html):
  - CPU limits: 24 W short burst, 9 W sustained.
  - Combined CPU and GPU stress peaks around 26 W, then levels off near 8 W SoC. Games draw 7–8 W SoC.
  - Steel Nomad Light stress loop loses about 18% of GPU performance. Cyberpunk at 1080p Ultra held steady for 1 h.
  - Wall consumption under stress settles near 24 W. Surfaces peak at 44.1 °C on top.
  - Battery is 53.8 Wh for the 13-inch. The brief's "about 64 Wh" may indicate the 15-inch, which has a different GPU configuration — worth checking.
- **Other Air M5 reviews.** Tom's Hardware (13-inch, 10-core GPU) saw a Cinebench 2026 loop fall from 3,415 to the low 2,300s and says the GPU throttles similarly — [Tom's Hardware](https://www.tomshardware.com/laptops/macbooks/apple-macbook-air-13-inch-m5-review). Notebookcheck saw the Air 13 M5 trail the MacBook Pro 14 M5 by about 40% in Cyberpunk — [Notebookcheck](https://www.notebookcheck.net/Apple-MacBook-Air-13-M5-gasps-for-air-as-MacBook-Pro-14-M5-shows-40-higher-gaming-performance-in-Cyberpunk-2077.1264788.0.html)
- **ANE vs GPU power** **[measured-by-source; per-engine power from powermetrics-style estimates]** — [arXiv 2606.22283](https://arxiv.org/html/2606.22283v1):
  - M1: large GEMM, ANE 4.4 W vs GPU 32.5 W. Sustained 3x3 conv (256 channels) on the ANE: 1.78 W, settling near 1.66 W over 176 s. A 210 s compute-bound loop at about 5.5 W did not throttle. The ANE idles at about 0 W (rail off).
  - M2: the ANE never exceeded about 6 W on the measured classes, while the GPU drew 13–21 W on the same classes. ResNet-18 forward: 2.6 mJ on the ANE vs 22.3 mJ on the GPU (8.5x). ViT-B/16: 67.9 vs 714.3 mJ (10.5x).
  - M5: conv-stack efficiency 13x the GPU.
- **Power-tool caveats.** powermetrics reports Neural Engine power as an estimate and warns against cross-device comparisons. A GreenBench paper notes powermetrics excludes DRAM and memory-controller power — [GreenBench, arXiv 2608.28667](https://arxiv.org/pdf/2608.28667); [insiderllm guide](https://insiderllm.com/guides/apple-neural-engine-llm-inference/)
- **System level.** On an M4 Pro, an ANE LLM setup drew 21 W at system level vs 48 W for GPU 8-bit **[measured-by-source, different workload]** — [MacPaw Research](https://research.macpaw.com/projects/neural-engine)

### Inferences
- **Raw model energy is small; the overhead around it is the real cost.** Scaling the M2 ResNet-18 energy figures (pose lite is likely smaller than ResNet-18), 12 runs a second would cost about 0.03 W on the ANE vs about 0.27 W on the GPU in pure model compute. Both are small next to 23 W. The larger costs on the browser path are the overheads around the model: WebGL pre- and post-processing, readback stalls, Chrome's GPU-process work, video decode and upload. These keep the GPU clocked up, and the GPU is what the hologram needs [estimate].
- **Battery.** At about 23 W, a 64 Wh battery lasts about 2.8 h; at 53.8 Wh, about 2.3 h [estimate, simple division].
- **Heat.** Every watt moved off the GPU leaves more of the roughly 8 W sustained SoC envelope for the hologram. That matters more than the watts themselves on a fanless Air with the lid shut, which may shed heat less well than open-lid review conditions [estimate; no lid-shut thermal measurement found].
- **CPU delegate.** The CPU delegate also costs power: one performance core busy for 300+ ms a second. The CPU and GPU share the SoC thermal budget, so moving work from GPU to CPU is not free on a fanless machine. Only the ANE route is clearly cheaper [estimate].

### Gaps
- No lid-shut (clamshell) thermal or throttling measurements for the M5 Air with an external display.
- No published power measurement for browser ML (MediaPipe WebGL or WASM) on Apple silicon.
- No M5-specific ANE watt figures for small vision models; the M1 and M2 numbers are the closest.

---

## 7. Cheaper changes that keep the current architecture

### Takeaway
Gating heavy models on cheap signals is the standard pattern in camera systems: Frigate runs object detection only where motion detection says to, and cites motion tuning as the first lever on CPU cost. For this page that means:
- run pose much less often when nobody is present;
- wake it on frame-difference motion, or on a mmWave presence sensor through HomeKit;
- run gestures and faces only when pose says someone is near and facing;
- cap inference milliseconds per second.

These are cheap and compatible with any later move to a worker or a native helper. They reduce, but do not remove, the long frames that happen when a model does run.

### Cited Findings
- **Frigate.** "Motion detection is just used to determine when object detection should be used". Overly sensitive motion leads to "higher CPU loads" from more detections. Tuning motion detection is the first recommendation for reducing detections, and CPU cost scales with detections per second and per-detection preparation — [Frigate motion docs](https://docs.frigate.video/configuration/motion_detection); [Frigate CPU troubleshooting](https://docs.frigate.video/troubleshooting/cpu)
- **Caveats from Frigate.** Tracked objects keep costing detector work even without motion. Since 0.10.0, detection on an object that has been stationary for 10 frames is throttled to a lower rate. Motion detection itself runs on the CPU, and hardware video decode is a major saving — [Frigate 0.10.0 beta 1 notes](https://github.com/blakeblackshear/frigate/releases/tag/v0.10.0-beta1); [Home Assistant forum thread](https://community.home-assistant.io/t/local-realtime-person-detection-for-rtsp-cameras/103107/4885)
- **Model inputs.** The pose detector and landmarker take 224x224 and 256x256 inputs, so the camera picture is scaled down regardless of stream resolution — [Pose Landmarker docs](https://developers.google.com/edge/mediapipe/solutions/vision/pose_landmarker)
- **requestVideoFrameCallback.** It lets work run only on new camera frames, about 20 a second for this camera — [web.dev rVFC](https://web.dev/articles/requestvideoframecallback-rvfc)
- **Aqara FP2 (mmWave).** Zones configured in the Aqara app can sync into Apple Home as multiple occupancy sensors. Local updates over HAP are claimed to arrive in under 1 s **[unverified blog claim]**. Users report fragile HomeKit pairing and that zones added later may not appear — [privatehomelab](https://privatehomelab.com/aqara-fp2-home-assistant-local/); [Home Assistant community](https://community.home-assistant.io/t/aqara-fp2-presence-sensor/564481?page=4); [MacRumors review](https://www.macrumors.com/review/aqara-presence-sensor-fp2)
- **The project's own figures** — [PLAN-framerate.md](/Users/you/holographic-frame/living-frame/PLAN-framerate.md), local file:
  - About 230 ms of every second goes to pose at 12 Hz with nobody present.
  - Step 1c adds `poseHz`, `gestureHz`, `faceHz` (0 = off) and `senseDelegate` page settings.
  - Step 2 candidates: lower rates, CPU delegate, Worker, 360p `ch3` stream.

### Inferences

**Estimated savings (linear scaling from the project's own 19.5 ms per pose run; all [estimate]):**
- Pose at 2 Hz when nobody is present: about 40 ms per second instead of 230, a saving of about 190 ms/s.
- With a frame-difference motion gate (a 64x36 grayscale diff costs well under 1 ms per frame on the CPU), pose could go to 0–1 Hz until motion appears, then jump to 12 Hz.
- With a person present, run gestures only while the pose wrist keypoints are above the elbows or near the face, and faces only when pose shows the person is near and facing. That could take the person-present load from 440–915 ms/s down to roughly 250–400 ms/s.
- Even so, each model run still produces one long frame on the main thread. So 60 fps with someone in view probably also needs a worker, the CPU delegate, or the native helper.

**Other cheap changes:**
- **360p stream (`ch3`).** Less decode and upload work; model cost unchanged, since the models scale to 224/256 anyway [estimate].
- **Fixed budget.** Skip a scheduled run if the last drawn frame was over 18 ms or if more than about 150 ms of model time has been used in the last second. That trades sensing rate for frame rate automatically [estimate; design suggestion].
- **mmWave sensor.** It would let the camera models sleep entirely when the room is empty. Its value depends on the HomeKit bridge the project already has (homekit/), and adds a device to buy and configure [estimate].

#### Options side by side (all gains, effort and risk ratings are [estimate] unless marked)

| Option | Main-thread time freed | GPU load freed | Expected hologram with a person in view | Effort | Main risks |
|---|---|---|---|---|---|
| A. Lower rates plus gating (motion diff, pose-gated gesture and face, budget) | Partial (about 40–70%) | Partial | Better (perhaps 52–58 fps); long frames remain when models run | Low (settings exist after Step 1c, gating is about 100–200 lines) | Slower reactions; motion false triggers |
| B. CPU delegate, main thread | None (still blocks; may block less if the GPU wait was the bulk) | Most of the model's GPU work | Unknown; measure first | Trivial (one setting) | Single-threaded WASM may be slower than GPU per run |
| C. Worker plus CPU delegate (VideoFrame transfer) | About 100% | Most | Likely 60 if the hologram alone fits 16.7 ms | Moderate | Worker-loading quirks (#5257); about 80–140 ms result lag; CPU heat on a fanless Air |
| D. Worker plus GPU delegate | About 100% | None | Better than now; may still lose frames under GPU contention | Moderate | Same GPU; readback stalls move to the worker |
| E. WebNN or LiteRT.js (WebGPU/NPU) | Depends on threading | WebNN "npu": most; WebGPU: none | Unknown | High (drop MediaPipe Tasks, rewrite pipelines) | WebNN not shipped, flag only, pulled twice in 2026 |
| F. Native Swift helper (Vision or Core ML on the ANE, WebSocket) | About 100% | About 100% (plus no camera decode in Chrome if the page drops the video) | Most likely to reach 60; best for heat and battery | High (new process, video ingest, landmark-format and gesture/face rewrite) | Different landmark sets; helper supervision; Core ML may silently use the GPU |

A reasonable order, given these findings: A (cheap, keeps everything), then B vs C measured on the real camera with someone in view, then F only if C does not hold 60 or heat and battery matter more. E is not ready for a kiosk that should run unattended.

### Gaps
- No published measurements of savings from motion-gating pose estimation in a browser project comparable to this one; the Frigate evidence is qualitative.
- No measured latency for the FP2 over HomeKit to a Mac process.
- The estimates above have not been checked on the M5; the project's Step 2 measurement plan (try `senseDelegate=cpu` and lower rates with someone in view) is what would confirm or refute them.
