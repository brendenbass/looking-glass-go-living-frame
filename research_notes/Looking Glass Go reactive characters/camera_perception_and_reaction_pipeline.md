# Camera-to-reaction pipeline for a "living frame" (camera, perception, vision-language model, director, animated characters)

All pages were checked on 2026-11-26 unless a different date is stated. Versions come from the npm registry and GitHub "latest release" API, queried the same day. Some findings rest only on search-result summaries; these are marked "(search summary)". Treat those as less reliable than pages that were fetched in full.

**Revision note (2026-11-26, same day):** at the owner's request, model selection is now **speed-first and provider-neutral**. Sections 4 (image-capable options ranked by speed), 5 (Cerebras in depth), the model-choice and cost parts of 7, the retention findings in 9, and 11 (per-role picks) replace the earlier Claude-centred recommendation. Sections 1–3, 6, 8 and 10 are unchanged apart from two wording fixes in 6. Latency figures from Artificial Analysis (AA) are text-prompt benchmarks. No source measured requests with an image attached, so every "total time with one image" figure below is an estimate.

Framing, following the owner's corrections: **the camera watches wherever the audience is.** There are two equal placements.
- **Placement A:** the Looking Glass Go sits on an indoor bookshelf, with a camera beside it facing the room.
- **Placement B:** the display sits in a window by the front door and faces outward toward visitors. The camera watches the approach to the door, either from outside or from behind the glass.

The Aqara G100 is a free-standing, USB-powered camera and can serve either placement. It is used at the door today, but it is not fixed there.

---

## 1. Video ingest: getting the G100's RTSP/H.264 stream into Chrome, and grabbing still frames on a Mac

### Takeaway
Run **go2rtc** (single binary, `mac_arm64`, v1.9.15) on the Mac. It pulls **one** G100 substream, gives Chrome a WebRTC or MSE `<video>` for in-browser perception, and serves JPEG snapshots for the vision-language-model tier. Prefer the 720p (ch2) or 360p (ch3) substream. Do not run all three G100 channels at once: in 2026 there are widespread reports of broken keyframes on the G100's RTSP streams, especially ch1 (1080p).

### Cited Findings
- **go2rtc status:** latest release **v1.9.15, published 2026-10-25** (GitHub API, checked 2026-11-26). v1.9.14 was released 2026-01-19. The project is actively maintained under the MIT licence. — [go2rtc releases](https://github.com/AlexxIT/go2rtc/releases); [pkg.go.dev](https://pkg.go.dev/github.com/AlexxIT/go2rtc)
- go2rtc outputs WebRTC, MSE, HLS, MJPEG, MP4, RTSP, HomeKit and JPEG snapshots. Its README rates latency as **WebRTC "best", MSE "medium", HTTP progressive and HLS "bad"**, and calls HLS "the worst technology for live streaming". — [go2rtc README](https://github.com/AlexxIT/go2rtc)
- macOS install: download `go2rtc_mac_arm64.zip`, unzip, `chmod +x`. A Docker image `alexxit/go2rtc` (with FFmpeg) also exists. The README does not mention Homebrew. — [go2rtc README](https://github.com/AlexxIT/go2rtc)
- Snapshot endpoint: the README shows `/api/frame.jpeg` (in its API-security example). It also shows `/api/stream.m3u8?src=camera1&mp4`, `/api/stream.mp4?src=…` and `rtsp://<host>:8554/camera1`. It links a JavaScript API (`www/README.md`) for embedding the player with automatic codec negotiation. — [go2rtc README](https://github.com/AlexxIT/go2rtc)
- Browser codecs (go2rtc table): H.264 works everywhere. Desktop Chrome 136+ also plays H.265 over WebRTC, MSE and HTTP. — [go2rtc README](https://github.com/AlexxIT/go2rtc)
- A secondary guide describes go2rtc as connecting to the camera once and restreaming it. It quotes WebRTC as sub-second and MSE as about 0.5 s (approximate, not a controlled test). — [hometechops go2rtc guide](https://hometechops.com/cameras/go2rtc-low-latency-live-view)
- **MediaMTX** (alternative relay): latest release **v1.21.4, 2026-11-15**. — [MediaMTX releases](https://github.com/bluenviron/mediamtx/releases). In one hobbyist Raspberry Pi test with MediaMTX, RTSP viewed in VLC lagged about 1.3–1.4 s, while MediaMTX's WebRTC output lagged about 200 ms (search summary). — [Instructables Pi 5 comparison](https://instructables.com/Comparing-Raspberry-Pi-5-Camera-Module-V3-Video-St)
- Where latency comes from: a robotics analysis of USB-camera WebRTC streaming put total latency at **150–180 ms**. About **100 ms** of that came from the camera and USB bus, about 10 ms each from H.264 encode and decode, and about 10 ms from WebRTC itself (search summary). — [Open Robotics discourse](https://discourse.openrobotics.org/t/where-does-latency-in-webrtc-video-streaming-come-from-an-analysis/54566)
- **G100 RTSP reliability (Aqara forum thread, 6 Jul to 1 Oct 2026):**
  - On some units, ch1 (around 1080p) stops sending usable keyframes and SPS/PPS. ffmpeg then logs "non-existing PPS 0 referenced" and decodes 0–9 frames in 15 s; healthy units decode about 300.
  - ch2 (720p) was clean on the same units. One G100 1080p ch1 sample showed non-monotonic DTS and "CSeq expected" errors.
  - With **all three G100 streams running at once, at least one failed on each of three units**, on firmware 4.5.45_0004.
  - Frigate flapped between recording and unavailable, and Blue Iris kept dropping and reconnecting.
  - Reboot, toggling RTSP, factory reset and larger ffmpeg probesize did not fix it. No firmware fix had appeared by October.
  - An Aqara staff member said on 7 Jul 2026 that the issue was forwarded to the team.
  - HomeKit Secure Video and the Aqara app kept working with RTSP enabled. No post said that enabling RTSP disables other features.
  - The thread cites go2rtc issue #1775 (G100, same PPS errors).
  - — [Aqara forum: G100 RTSP over Frigate not reliable](https://forum.aqara.com/t/g100-rtsp-over-frigate-fregatta-not-reliable-and-homekit/310883)
- Other G100 RTSP reports: a Home Assistant user found setup easy but saw occasional distorted images (search summary). — [HA community: Aqara G100](https://community.home-assistant.io/t/aqara-new-release-g100-camera/909645); go2rtc issue on Aqara: [go2rtc #1675](https://github.com/AlexxIT/go2rtc/issues/1675)
- A reviewer ran G100 RTSP into Home Assistant and called its latency "low", with minimal delay even at full resolution. No figure was given. — [Mighty Gadget G100 review](https://mightygadget.com/aqara-security-camera-g100-review/)

### Inferences
- Simplest robust ingest:
  1. go2rtc runs as a launchd service on the Mac. Its source is the G100's **ch2 (720p)** substream (fallback: ch3, 360p).
  2. The three.js page opens go2rtc's WebRTC stream in a hidden `<video>` (or uses go2rtc's `video-stream` JS element) and runs MediaPipe on it.
  3. A small Node or Python "director" process fetches `http://localhost:1984/api/frame.jpeg?src=g100` only when the cheap tier fires.

  The camera sees one RTSP client, which matters given the concurrency failures above.
- ffmpeg to HLS adds several seconds and is not suitable for reactions. ffmpeg to MJPEG works but costs CPU and bandwidth for no gain over go2rtc. MediaMTX is a fine alternative; go2rtc is preferred mainly for its built-in snapshot endpoint and browser player.
- Build a watchdog: if the `<video>` stalls, or decoded frames stop advancing for about 5 s, reconnect. If ch2 also degrades, fall back to ch3. With a USB webcam this layer disappears.

### Gaps
- No measured glass-to-glass latency figure exists for the G100's RTSP stream. Measure it yourself by filming a millisecond timer and comparing it with the browser display.
- I could not confirm the G100's maximum number of concurrent RTSP clients from Aqara documentation. Aqara's official G100 page returned HTTP 429 twice.
- Whether go2rtc's `/api/frame.jpeg` needs FFmpeg installed to transcode an H.264 keyframe to JPEG is not stated on the fetched README. It probably does; install FFmpeg via Homebrew to be safe (unverified).
- No firmware fix for the G100 keyframe problem was found as of the thread's last page (1 Oct 2026).

---

## 2. Camera placement: "the camera watches wherever the audience is" (Placement A bookshelf, Placement B front-door window), G100 suitability, and alternatives

### Takeaway
One pipeline serves both placements; only the detector settings, trigger distances and event vocabulary change.
- **Placement A (bookshelf, viewer at about 0.5–3 m):** enables presence, eye contact or look-at from head position, waves and other gestures, people walking past, and "what are you holding".
- **Placement B (window facing out, visitor approaching from about 3–10 m):** enables early "someone's coming" reflexes, then commentary at the door.

The G100's 140° f/1.8 lens, 940 nm infrared, USB-C mains power and local person detection suit both. Its wide angle makes faces small, so use 720p or 1080p crops for face and head work. A plain USB webcam at the bookshelf gives the lowest latency and avoids RTSP fragility. The G100 is more flexible and IP65-rated for outdoors.

### Cited Findings
- **G100 specs (Mighty Gadget review, published 25 Aug 2025, updated 21 Oct 2026):**
  - 2304×1296 (about 3 MP) sensor, **140° diagonal field of view, f/1.8 wide-angle lens**.
  - Two night modes: 940 nm infrared (covert, no red glow) and a spotlight colour mode. Faces and outlines are visible to about **7–8 m** in infrared.
  - Power is **5 V/1 A over USB-C, mains only**: short cable plus weatherproof extension, no battery mentioned, adapter not included.
  - IP65, -10 °C to 40 °C. 2.4 GHz Wi-Fi 6. microSD up to 512 GB.
  - **Local on-device motion and person detection**. Pets, vehicles, packages and faces need the HomeGuardian cloud subscription. Gesture detection is not mentioned.
  - Facial recognition is reliable within about 10 ft (3 m).
  - HomeKit caps the stream at 1080p. **If the camera is in both Apple Home and Aqara Home, Aqara also drops to 1080p.**
  - — [Mighty Gadget G100 review](https://mightygadget.com/aqara-security-camera-g100-review/)
- Retailer and Aqara listings give a 140° diagonal field of view and 940 nm infrared plus spotlight. Both night modes must be enabled manually in the app. Power input is 5 V 1 A (search summary). — [Aqara US G100 page](https://us.aqara.com/products/camera-g100); [Galaxus listing](https://www.galaxus.ch/en/s1/product/aqara-g100-2304-x-1296-pixels-network-camera-59940587)
- Through window glass, a camera's own infrared bounces off the pane into the lens. Fixes:
  - Turn infrared night vision off and light the outside (visible or separate infrared lamp).
  - Press the lens flush to the glass to remove the air gap.
  - Keep the room darker than outside and the glass clean.
  - Mount the camera outside (most reliable).

  Swann support says no setting fixes infrared bounce and suggests moving the camera. Cameras that rely on PIR motion sensors detect nothing through glass (search summary). — [How-To Geek](https://www.howtogeek.com/407363/how-to-make-a-security-cameras-night-vision-work-through-a-window/); [Reolink](https://reolink.com/blog/security-cameras-through-behind-window-glass/); [Swann support](https://support.swann.com/hc/en-us/articles/32878904055321); [Evetech](https://evezone.evetech.co.za/build-lab/how-to-mount-a-camera-behind-glass-without-ir-wash-ruining-night-footage)
- Frigate's camera guidance:
  - Its object detector sees **320×320** crops, and "higher resolutions do not improve detection accuracy" except that larger resolutions help when "objects are very small in the frame".
  - Its example uses a **1280×720 detect substream at 5 fps**, with detect fps ≈ 10 ÷ seconds-in-view.
  - Aim cameras so subjects **move toward the camera** rather than across it.
  - — [Frigate camera setup docs](https://docs.frigate.video/frigate/camera_setup)
- MediaPipe face detector models:
  - **BlazeFace short-range** (128×128 input) is "optimized for front-facing phone camera images at short range", 2.94 ms CPU on Pixel 6.
  - **Full-range and Sparse full-range** (192×192) are "optimized for … back-facing phone camera" images. No distance in metres is given.
  - — [MediaPipe face detector](https://developers.google.com/edge/mediapipe/solutions/vision/face_detector)
- A USB/MIPI camera path is about 100 ms from the camera and USB bus, about 150–180 ms total over WebRTC (search summary). — [Open Robotics discourse](https://discourse.openrobotics.org/t/where-does-latency-in-webrtc-video-streaming-come-from-an-analysis/54566)

### Inferences
- **Pixel budget, a worked estimate.** Assume the G100's horizontal field of view is about 120° for a 140° diagonal; this is my assumption, and the lens may be partly fisheye. The scene is then about 3.5 m wide at 1 m distance.

  | Distance and target | 360p | 720p | 1080p |
  |---|---|---|---|
  | 1 m, 15 cm face | ~28 px | ~55 px | ~83 px |
  | 3 m, 15 cm face | – | ~18 px | ~28 px |
  | 6 m, 1.7 m standing person | ~50 px tall | ~105 px tall | – |

  - Placement A head tracking and eye contact therefore need 720p (ch2), and ideally a crop of the face region from 1080p. Use the full-range face model or pose landmarks for distant viewers.
  - Placement B "person approaching" detection works at 360p–720p because bodies are large. Face-level detail (expression, "is that the courier's uniform") needs a 1080p snapshot crop sent to the vision-language model.
- **Placement A enables:**
  - presence (pose or person detection)
  - who is there: family versus guest, via face recognition (privacy-sensitive) or by asking the vision-language model for coarse attributes
  - look-at: map the nose or eye landmarks' x/y to the characters' head yaw/pitch so they appear to watch the viewer, which works well on a light-field display
  - waves, thumbs-up, pointing (MediaPipe gesture recognizer and hand landmarks)
  - walk-by (pose track entering and leaving the frame)
  - "what are you holding / doing" (the vision-language model on demand)

  A camera mounted directly above or below the display makes look-at feel like eye contact. The G100's minimum focus distance is unknown (see Gaps), but a viewer at the bookshelf is usually 0.5 m or more away.
- **Placement B enables:**
  - an early reflex at first detection about 6–10 m out. At a typical walking pace of about 1.2–1.4 m/s (assumed, not sourced), a visitor reaches the door in about 4–8 s.
  - a person-detected trigger within about 0.5–1 s (cheap tier) so the characters turn and look while the visitor is still several metres away.
  - a vision-language model snapshot about 2–3 s later, once the person is larger in frame, for commentary that lands as they arrive. Aim the camera along the path so the visitor walks toward it, as Frigate advises.
  - typical events: delivery driver (uniform, parcel, van), package left on the step (object persists after the person leaves), children, neighbours or a dog walker passing (pass-by, not an approach), household members leaving or returning (direction of travel), the doorbell press.
- **Placement B camera choice:** keep the IP65 G100 **outside** (as today), aimed down the approach. Behind the glass, infrared must be turned off and an external light added. A USB webcam behind glass works in the day but has the same night problem. Outdoor light swings (sun, backlight, headlights, night) make brightness-based motion triggers noisy, so prefer person detection over pixel-difference motion.
- **Power and continuity:** the G100 is mains-powered over USB-C with no battery, so continuous RTSP is feasible wherever a USB power supply reaches. For Placement A that means a 5 V/1 A adapter at the bookshelf.
- **G100 versus USB webcam for Placement A:**
  - A USB webcam (or the Mac's own camera via `getUserMedia`) has no relay, no RTSP keyframe risk and about 100–180 ms latency. That is better for gesture-speed reflexes, and many webcams focus closer.
  - The G100 can be moved between Placements A and B, has infrared night vision, and its RTSP adds an unknown but reportedly "low" delay.
  - Simplest plan: design the page to accept either a `MediaStream` from `getUserMedia` or a go2rtc WebRTC `MediaStream`. The rest of the pipeline is identical.
- **Second camera (aside):** a door camera feeding only events (Placement B vocabulary) while a bookshelf webcam handles interaction (Placement A) gives both experiences at once. The director simply receives events tagged by source.

### Gaps
- G100 minimum focus distance, horizontal versus diagonal field of view, and the lens projection (fisheye or rectilinear) are not published in any source I could read. Aqara's product page was rate-limited (HTTP 429).
- No measured G100 RTSP latency figure was found.
- I did not research specific inexpensive RTSP or USB cameras available in November 2026. Please verify current models and whether they expose RTSP and ONVIF before buying.
- I found no data on Looking Glass Go visibility in a sunny window facing outward (brightness and glare); this is outside this note's scope.

---

## 3. Cheap always-on perception in the browser (MediaPipe, TF.js, Transformers.js/WebGPU, Chrome Prompt API)

### Takeaway
Use **MediaPipe Tasks Vision** (npm `@mediapipe/tasks-vision` **1.2.3**, published 2026-11-11), running in Chrome on the `<video>` element.
- Pose Landmarker with `numPoses` of 2–4 for presence, walk-by and approach.
- Gesture Recognizer and Hand Landmarker for waves.
- Face Landmarker for head pose.
- Object Detector for "person, package-like object".

Transformers.js 4.x with WebGPU is the upgrade path for in-browser detectors (RF-DETR) and tiny captioners (LFM2-VL). Chrome's Prompt API now documents image input, but it needs about 22 GB free disk space. Treat it as an experiment, not a dependency.

### Cited Findings
- `@mediapipe/tasks-vision` latest on npm is **1.2.3, published 2026-11-11** (npm registry, queried 2026-11-26). A 2025 GitHub issue had complained that npm releases had stalled at 0.10.21. That is now stale. — [npm @mediapipe/tasks-vision](https://www.npmjs.com/package/@mediapipe/tasks-vision); [GitHub issue #6098](https://github.com/google-ai-edge/mediapipe/issues/6098)
- Pose Landmarker:
  - Lite, Full and Heavy bundles; detector input 224×224, landmarker input 256×256.
  - `num_poses` sets the maximum number of poses (default 1).
  - On the Web, running modes are IMAGE and VIDEO; live camera use pairs VIDEO with `requestAnimationFrame`.
  - The page states no designed camera distance and gives no description of identity tracking across frames.
  - — [MediaPipe Pose Landmarker](https://developers.google.com/edge/mediapipe/solutions/vision/pose_landmarker)
- Face detector: the short-range BlazeFace pipeline runs at 2.94 ms CPU / 7.41 ms GPU on a Pixel 6. Full-range models are for back-camera (farther) shots. — [MediaPipe face detector](https://developers.google.com/edge/mediapipe/solutions/vision/face_detector)
- TensorFlow.js: `@tensorflow-models/pose-detection` (MoveNet/BlazePose) was last published **2.1.3 on 2023-08-29**, and `@tensorflow/tfjs` **4.22.0 on 2024-10-21**. Neither has had a release in over a year. — [npm pose-detection](https://www.npmjs.com/package/@tensorflow-models/pose-detection); [npm tfjs](https://www.npmjs.com/package/@tensorflow/tfjs)
- Transformers.js: `@huggingface/transformers` latest **4.3.2, published 2026-10-27**. Enable WebGPU with `device: 'webgpu'`. — [npm @huggingface/transformers](https://www.npmjs.com/package/@huggingface/transformers); [Transformers.js WebGPU guide](https://huggingface.co/docs/transformers.js/guides/webgpu)
- In-browser demos on Transformers.js/WebGPU:
  - LiquidAI **LFM2-VL WebGPU**: "real-time video captioning in your browser" from a 1280×720 webcam stream.
  - **LFM2-VL-450M WebGPU**: webcam captions with a quantization selector.
  - **RF-DETR WebGPU** and Xenova's **WebGPU video object detection**.
  - All search summary; source not opened. — [LFM2-VL-WebGPU](https://huggingface.co/spaces/LiquidAI/LFM2-VL-WebGPU); [RF-DETR-WebGPU](https://huggingface.co/spaces/webml-community/RF-DETR-WebGPU); [Xenova video object detection](https://huggingface.co/spaces/Xenova/webgpu-video-object-detection)
- SmolVLM runs in-browser via Transformers.js and WebGPU (tutorial, Oct 2025, image upload rather than webcam). — [PyImageSearch SmolVLM in browser](https://pyimagesearch.com/2025/10/20/running-smolvlm-locally-in-your-browser-with-transformers-js/)
- **Chrome Prompt API** (page last updated 21 Oct 2026):
  - Web availability is listed at **Chrome 148** with an "Intent to Ship" link; extensions have had it since Chrome 138.
  - **Image input is supported** via `expectedInputs: [{type: "image"}]`, accepting `HTMLCanvasElement`, `ImageBitmap`, `VideoFrame`, `Blob` and others.
  - It runs Gemini Nano on-device: "no data is sent to Google or any third party".
  - Requirements: macOS 13+, **at least 22 GB free** (the model is removed if free space drops below 10 GB), and a GPU with more than 4 GB VRAM or 16 GB RAM plus 4 cores.
  - Multimodal prompts "may take some time". It is not available in Web Workers.
  - — [Chrome Prompt API docs](https://developer.chrome.com/docs/ai/prompt-api)
  - MDN says multimodal input was first released in Chrome 148. An earlier origin trial ran from Chrome 139 to 144. — [MDN Prompt API multimodal](https://developer.mozilla.org/en-US/docs/Web/API/Prompt_API/Multimodal); [Chrome blog: multimodal origin trial](https://developer.chrome.com/blog/prompt-multimodal-origin-trial)

### Inferences
- Recommended perception set, all in the page, on the same `<video>`:
  - **Pose Landmarker Lite**, `numPoses` 3, VIDEO mode, GPU delegate, run every 2nd–3rd frame (about 10–15 Hz). Yields presence, count, position and approach (bounding-box growth over time).
  - **Gesture Recognizer**: built-in "Open_Palm", "Thumb_Up" and similar, plus a wave heuristic from wrist x-oscillation.
  - **Face Landmarker** only when a person is within about 2.5 m (Placement A), for head yaw/pitch to drive look-at.
  - **Object Detector** at about 1–2 Hz for "a package-like object remains after the person leaves" (Placement B).

  On an M5 these are millisecond-scale models. The cost is mostly GPU contention with the three.js light-field render (many views per frame), so throttle perception and run it off the render path where possible.
- Multi-person: MediaPipe gives per-frame poses but no persistent IDs. Add simple nearest-centroid tracking in JavaScript to tell "same person still here" from "new person".
- Transformers.js is the escape hatch if MediaPipe's object classes are too coarse: RF-DETR detection in WebGPU, or a 450M–1.6B LFM2-VL captioner at about 1 frame every few seconds for a fully local caption. It competes with the three.js renderer for the GPU.
- Chrome Prompt API with images is attractive for privacy (fully local, free), but it would make the hobby build depend on a 22 GB model download, an unclear latency and a recently shipped API. Keep it optional.

### Gaps
- No published MediaPipe Tasks Web benchmarks on Apple Silicon or M5 in Chrome were found. Measure frames per second in the actual page alongside the light-field render.
- I did not check what changed in `@mediapipe/tasks-vision` 1.x versus 0.10.x (API compatibility). Check the release notes before copying old Unity-era code patterns.
- No speed figures for Gemini Nano image prompts on a Mac were found.

---

## 4. Image-capable models for semantic understanding, ranked by speed (provider-neutral)

### Takeaway
Options ranked by expected time to a short structured reply (~60–120 output tokens) about one image. **No source measured image requests**, so the totals are estimates built from text-prompt benchmarks plus decode speed.

1. **Cerebras `qwen-3.8-27b`** with `reasoning_effort: "none"`. The fastest-decoding hosted image-capable model found: about 1,850 tokens/s (vendor figure), so 100 tokens take about 0.05 s. Its time to first token has not been independently measured, and image input is Public Preview. Estimated **0.5–1.3 s** in total.
2. **Groq `qwen/qwen3.8-27b`** (a preview model). 450 tokens/s, and every image is billed as 2,048 tokens. No time-to-first-token measurement. Estimated 0.8–1.5 s.
3. **Moondream 3.1** (Moondream Cloud or Cloudflare Workers AI). Cloudflare states first tokens in about 20–30 ms and captions or queries in under 1 s. It has no tool calling or structured outputs, so it is a fast captioner, not a beat writer.
4. **Gemini 3.5 Flash-Lite / 3.1 Flash-Lite.** About 300–490 tokens/s.
   - AA's time to first answer token is 4–6 s in its own benchmark configuration, which includes thinking.
   - A router (Requesty) reports a 0.71 s median time to first token for 3.5 Flash-Lite in its production traffic.
   - With minimal thinking, estimated 1–2 s.
5. **Llama 4 Scout** (open weights). AA time to first answer token 1.12 s; output speed was not captured. Estimated 1.5–2.5 s.
6. **GPT-6 Luna (non-reasoning).** AA: 1.27 s time to first answer token and 98 tokens/s, so about 2.3 s for 100 tokens before any image overhead.
7. **Local on a 16 GB Apple Silicon Mac** (Qwen3-VL-4B). About 2.6 s time to first token at 1k context on an M4 with 32 GB, but 10.9 s at 4k context on a 16 GB M4, at about 30–33 tokens/s. Roughly 5–14 s in total.
8. **Claude Haiku 5.5** at its lowest benchmarked effort ("low"). AA: 7.51 s time to first answer token and 221 tokens/s, so about **8 s**. No configuration with thinking switched off is benchmarked.
9. **Claude Sonnet 5.5.** No low-effort latency measurement was found. Its thinking cannot be fully switched off, so expect several seconds (unmeasured).

The cheapest per call are open-weight **Gemma 4 26B A4B** hosts and **gpt-5-nano**, at about $0.0001–0.0002 per 720p beat. Neither is among the fastest. **Claude Haiku 5.5 is neither the fastest nor the cheapest image option.** Its price ($0.10 in / $0.50 out per million tokens) is confirmed on the official page.

### Cited Findings
- **How AA measures speed:**
  - Speed and latency average each endpoint's runs over the past 5 days, with a benchmark run every 6 hours.
  - The headline figures average single-request and multi-turn agentic workloads.
  - "Time to first answer token" includes any reasoning time.
  - Output speed counts reasoning tokens.
  - AA does not state that images are part of the speed benchmark.
  - — [AA Qwen3.8 27B (non-reasoning) providers](https://artificialanalysis.ai/models/qwen3-8-27b-non-reasoning/providers); [AA Claude Haiku 5.5](https://artificialanalysis.ai/models/claude-haiku-5-5)
- **Cerebras `qwen-3.8-27b`:**
  - **~1,850 tokens/s** (Cerebras catalogue); launch coverage said about 1,500 tokens/s (search summary).
  - $0.99 in / $1.49 out per million tokens. Images are base64 PNG/JPEG.
  - `reasoning_effort: "none"` switches reasoning off.
  - Tool calling and strict structured outputs are supported.
  - Image inputs are **Public Preview**: 2 images per request on Free Trial and 10 on Pay-as-you-go, a 10 MiB payload limit, and a 32×32 token grid (max 2,304 tokens per image).
  - — [Cerebras models overview](https://inference-docs.cerebras.ai/models/overview); [Cerebras Qwen 3.8 27B](https://inference-docs.cerebras.ai/models/qwen-3.8-27b); [Cerebras image inputs](https://inference-docs.cerebras.ai/capabilities/image-inputs); [byteiota launch report](https://byteiota.com/qwen-3-8-27b-on-cerebras-1500-tokens-per-second/)
- **Cerebras is not among AA's benchmarked providers for Qwen3.8 27B.** The 10 providers listed are Nebius, Wafer, Crusoe, Multiverse, Modular, DeepInfra, Parasail, CoreWeave, Alibaba Cloud and SiliconFlow; Groq is not listed either. For the variant benchmarked there, AA's fastest time to first answer token was **15.08 s (Nebius)**. Another snapshot of the non-reasoning variant showed Alibaba Cloud at 64.8 tokens/s and 3.03 s time to first token (search summary). — [AA Qwen3.8 27B providers](https://artificialanalysis.ai/models/qwen3-8-27b-non-reasoning/providers)
- **Cerebras on images (vendor demos, Gemma 4 31B on Cerebras, 8 Jul 2026):**
  - Three-image batches averaged **300 ms**.
  - A figure-explanation task returned "from upload to output" in **1.79 s**, against "almost 25 seconds" on GPU providers.
  - Image sizes were not stated, and Shared versus Dedicated was not stated; Gemma 4 images are Dedicated-only today.
  - — [Cerebras blog: Gemma 4 multimodal apps](https://www.cerebras.ai/blog/first-look-gemma-4-on-cerebras-3-fast-multimodal-apps-we-built); [Cerebras image inputs](https://inference-docs.cerebras.ai/capabilities/image-inputs)
- **Groq:**
  - Models page: **`qwen/qwen3.8-27b` is a Preview model at 450 tokens/s, $0.80 in / $4.00 out**. `meta-models/muse-spark-open` is Preview at 350 tokens/s with pricing by contacting sales. `openai/gpt-oss-120b` is a Production model at 500 tokens/s, $0.15 / $0.60, and `openai/gpt-oss-20b` runs at 1,000 tokens/s, $0.075 / $0.30.
  - Vision docs: each image on qwen3.8-27b counts as **2,048 input tokens**, with at most 3 images per request.
  - — [Groq models](https://console.groq.com/docs/models); [Groq vision](https://console.groq.com/docs/vision)
- **Gemini (official pricing, per million tokens):** 3.5 Flash-Lite $0.30 / $2.50; 3.1 Flash-Lite $0.25 / $1.50; 2.5 Flash-Lite $0.10 / $0.40; 3.8 Flash $0.75 / $3.75, rising to $1.50 / $7.50 from 1 Jan 2027. — [Gemini API pricing](https://aistudio.google.com/docs/pricing)
- **Gemini image tokens:** Gemini 3 `media_resolution` low 280, medium 560, high 1,120 (default) (search summary). — [Gemini media resolution](https://ai.google.dev/gemini-api/docs/media-resolution)
- **Gemini 3.5 Flash-Lite speed:**
  - AA (Google AI Studio only): **4.75 s** time to first answer token; the thinking configuration is not stated. Output speed snapshots range 344–490 tokens/s, and the model page says 406 tokens/s (search summary).
  - Requesty reports a **712 ms** median time to first token from its own production traffic (search summary; different method).
  - — [AA Gemini 3.5 Flash-Lite providers](https://artificialanalysis.ai/models/gemini-3-5-flash-lite/providers); [Requesty](https://www.requesty.ai/model-new/google/gemini-3.5-flash-lite)
- **Gemini 3.1 Flash-Lite speed** (AA): about 308–333 tokens/s and 4.08–6.14 s time to first answer token (search summary). — [AA Gemini 3.1 Flash-Lite](https://artificialanalysis.ai/models/gemini-3-1-flash-lite-preview/providers)
- **OpenAI:**
  - Pricing: gpt-5-nano $0.05 / $0.40; GPT-6 Luna $0.10 / $0.50; gpt-5-mini $0.25 / $2.00.
  - Images are tokenized as 32 px patches; per-model multipliers were not confirmed.
  - AA, GPT-6 Luna: **non-reasoning 98 tokens/s and 1.27 s** time to first answer token; low effort 100 tokens/s and 2.23 s. A search snippet quoted 0.74 s for non-reasoning, which conflicts with the fetched page.
  - — [OpenAI pricing](https://developers.openai.com/api/docs/pricing); [OpenAI images and vision](https://developers.openai.com/api/docs/guides/images-vision); [AA GPT-6 Luna (non-reasoning)](https://artificialanalysis.ai/models/gpt-6-luna-non-reasoning)
- **Anthropic: Haiku 5.5 price re-checked.**
  - The official pricing page (fetched 2026-11-26) lists **Claude Haiku 5.5 at $0.10 input / $0.50 output per million tokens for prompts up to 100,000 tokens**, and $0.50 / $2.50 above that. Sonnet 5.5 is $2 / $10.
  - The price is corroborated by OpenRouter (all five Haiku 5.5 endpoints: Anthropic, Google Vertex, Azure, Bedrock and Claude Platform on AWS at $0.10 / $0.50) and by AA ($0.10 / $0.50).
  - The claude.com/pricing page truncated before the API table, so it did not confirm the price either way.
  - — [Anthropic pricing](https://platform.claude.com/docs/en/about-claude/pricing); [OpenRouter endpoints API](https://openrouter.ai/api/v1/models/anthropic/claude-haiku-5.5/endpoints); [AA Claude Haiku 5.5](https://artificialanalysis.ai/models/claude-haiku-5-5)
- **Claude image tokens:** `⌈w/28⌉ × ⌈h/28⌉`, so 640×360 is 299 tokens and 1280×720 is 1,196. Vision is "stable" on all current Claude models. — [Anthropic vision docs](https://platform.claude.com/docs/en/build-with-claude/vision)
- **AA, Claude Haiku 5.5 by effort (Anthropic is the only provider measured):**

  | Effort | Output speed | Time to first answer token |
  |---|---|---|
  | Low | 221 tokens/s | **7.51 s** |
  | Medium | 221 tokens/s | 10.49 s |
  | High | 230 tokens/s | 20.97 s |
  | Xhigh | 237 tokens/s | 52.03 s |
  | Max | 256 tokens/s | 162.31 s |

  No non-reasoning variant is benchmarked. **Claude Sonnet 5.5** appears on AA's leaderboard only as "Max" (270.32 s time to first answer token); no low-effort figure was found. — [AA Claude Haiku 5.5](https://artificialanalysis.ai/models/claude-haiku-5-5); [AA leaderboard](https://artificialanalysis.ai/leaderboards/models)
- **Claude thinking controls:** Haiku 5.5 can switch thinking off only at effort `high` or below. Sonnet 5.5 cannot switch thinking off; its nearest option is `between_tools`. (From Anthropic's claude-api reference, cached 2026-11-03.) — [Anthropic structured outputs docs](https://platform.claude.com/docs/en/build-with-claude/structured-outputs)
- **Open-weight vision models on cheap hosts** (OpenRouter endpoints API, 2026-11-26), in / out per million tokens:
  - **Gemma 4 26B A4B:** PrimeIntellect $0.05 / $0.18, Darkbloom $0.05 / $0.19, DeepInfra $0.07 / $0.34, Cloudflare $0.10 / $0.30.
  - **Gemma 4 31B:** KT and CoreWeave $0.10 / $0.34; DeepInfra $0.135–0.30; SambaNova $0.38 / $1.15.
  - **Llama 4 Scout:** DeepInfra $0.08–0.15 / $0.24–0.45.
  - **Mistral Small 3.2 24B:** DeepInfra $0.06 / $0.16.
  - **Qwen3-VL-30B-A3B:** DeepInfra $0.15 / $0.60.
  - **Qwen3-VL-8B:** Parasail $0.25 / $0.75.
  - **Qwen3.8-27B:** Chutes $0.039 / $1.25, DeepInfra $0.15 / $1.875, Cerebras $0.99 / $1.49.
  - Most of these endpoints advertise tool calling and structured outputs.
  - OpenRouter's public API returned null for per-provider latency and throughput, so it yields no speed data.
  - Together and Novita did not appear as providers for these vision models.
  - — [OpenRouter models API](https://openrouter.ai/api/v1/models); [OpenRouter Qwen3.8 27B providers](https://openrouter.ai/qwen/qwen3.8-27b/providers)
- **Fireworks** lists Qwen3 VL 30B A3B at $0.15 / $0.60, with batch at 50% (search summary of official docs). **Together:** only an aggregator figure was found (Qwen 2.5 VL 72B at $1.95 / $8.00); unverified. — [Fireworks serverless pricing](https://docs.fireworks.ai/serverless/pricing); [ComputePrices: Together Qwen 2.5 VL 72B](https://computeprices.com/providers/together-ai/models/qwen-2-5-vl-72b)
- **AA open-weight latency** (leaderboard, time to first answer token): Llama 4 Scout **1.12 s**; Gemma 4 31B (reasoning variant) 33.24 s; Gemma 4 26B A4B (reasoning) 24.67 s. No non-reasoning Gemma 4 figure was found. — [AA leaderboard](https://artificialanalysis.ai/leaderboards/models)
- **Moondream:**
  - Moondream 3.1 cloud costs $0.30 / $1.00 per million tokens (batch half), with $5 a month of free credits.
  - Cloudflare Workers AI hosts 3.1 at $0.30 / $1.00. Cloudflare reports first tokens in "roughly 20–30 ms", point and detect in "tens-to-low-hundreds of milliseconds", and captions and queries "under a second" (secondary article quoting Cloudflare, July 2026).
  - OpenRouter lists Moondream 3.1 with no tool or structured-output support.
  - — [Moondream pricing](https://moondream.ai/pricing); [Flavio Copes on Moondream 3.1 on Workers AI](https://flaviocopes.com/moondream-workers-ai.md); [OpenRouter models API](https://openrouter.ai/api/v1/models)
- **Images add latency.** Reports about other providers' Qwen-VL models find time to first token "significantly higher" with image input, because the image is encoded before generation starts (search summary). — [vLLM forum: Qwen2.5-VL slow with images](https://discuss.vllm.ai/t/why-is-inference-for-qwen-2-5-vl-so-slow-when-we-send-an-image/1438)
- **Local on Apple Silicon:**
  - Qwen3-VL-4B on an M4 (10-core GPU): 2.6 s time to first token and ~33 tokens/s at 1k context with 32 GB; 10.9 s and ~30 tokens/s at 4k context with 16 GB.
  - FastVLM is "85× faster" time to first token than LLaVA-OneVision-0.5B and 5.2× faster than SmolVLM (~0.5B). The page gives no absolute milliseconds.
  - — [oMLX benchmark](https://omlx.ai/benchmarks/xwbhcddm); [oMLX benchmark 2](https://omlx.ai/benchmarks/rv5oytkd); [Apple FastVLM](https://machinelearning.apple.com/research/fast-vision-language-models)
- **Gemini Live:** audio+video sessions are limited to 2 min without compression, and video input costs $0.002 per minute. — [Gemini Live session management](https://aistudio.google.com/docs/live-api/session-management); [Gemini API pricing](https://aistudio.google.com/docs/pricing)

### Inferences
- **Neutral comparison, one image plus a ~100-token structured reply.**
  - Cost assumptions: 1,500 text input tokens (character bible, schema, recent context), the image, and 100 output tokens; no caching and no thinking tokens.
  - Image-token assumptions:
    - Claude: 299 / 1,196 (official formula).
    - Qwen family: about 230 / 920 (Cerebras's 32 px grid; an estimate on other hosts).
    - Groq: 2,048 flat.
    - Gemini Flash-Lite: 280 at low resolution, 1,120 at the default.
    - Gemma 4: about 280 (Cerebras's stated budget; an estimate elsewhere).
    - OpenAI: about 240 / 920 patches, multiplier unknown (marked \*).
  - "Est. total" = measured or estimated time to first token, plus 100 tokens ÷ output speed, plus about 0.1–0.3 s for image upload and encoding (my estimate).

  | Option | Image input status | Measured TTFT or time to first answer token (text prompts) | Output tok/s | Est. total, 1 image + ~100 tok | $/call 360p | $/call 720p | Strict JSON / tools | Rate limits found |
  |---|---|---|---|---|---|---|---|---|
  | Cerebras `qwen-3.8-27b` (reasoning none) | Public Preview | not measured | ~1,850 (vendor) | **est. 0.5–1.3 s** | $0.0019 | $0.0025 | yes / yes | 300 RPM, 150K uncached TPM |
  | Groq `qwen/qwen3.8-27b` | Preview model | not measured | 450 | est. 0.8–1.5 s | $0.0032 | $0.0032 | not checked / yes (vision docs) | not checked |
  | Moondream 3.1 (Cloud or Workers AI) | not stated | first tokens ~20–30 ms (Cloudflare, secondary) | not stated | <1 s caption (Cloudflare) | unknown (image tokens unknown) | unknown | no / no | not stated; $5/month free credit |
  | Gemini 3.5 Flash-Lite (minimal thinking) | GA (no preview label) | 4.75 s (AA, config unstated); 0.71 s median (Requesty) | ~406–490 | est. 1–2 s (about 5 s at AA's config) | $0.0008 | $0.0008 (low) to $0.0010 (default) | yes / yes | not checked |
  | Gemini 3.1 Flash-Lite | GA | 4.1–6.1 s (AA) | ~308–333 | est. 1–2 s minimal thinking | $0.0006 | $0.0008 | yes / yes | not checked |
  | Llama 4 Scout (DeepInfra) | listed in production | 1.12 s (AA, provider unstated) | not captured | est. 1.5–2.5 s | unknown | unknown | yes / yes | not checked |
  | GPT-6 Luna (non-reasoning) | GA (assumed) | 1.27 s (AA; 0.74 s in a conflicting snippet) | 98 | est. ~2.3–2.6 s | $0.0002\* | $0.0003\* | yes / yes | not checked |
  | gpt-5-nano | GA (assumed) | not found | not found | unknown | $0.0001\* | $0.0002\* | yes / yes | not checked |
  | Gemma 4 26B A4B (PrimeIntellect or DeepInfra) | production listing | 24.7 s for the reasoning variant (AA); non-reasoning not found | not captured | unknown | $0.00011–0.00016 | $0.00011–0.00016 | yes / yes | not checked |
  | Claude Haiku 5.5 (low effort) | stable | **7.51 s** (AA) | 221 | **est. ~8 s** | $0.0002 | $0.0003 | yes / yes | not checked |
  | Claude Sonnet 5.5 | stable | not found for low effort | not found | several s (unmeasured) | $0.0046 | $0.0064 | yes / yes | not checked |
  | Local Qwen3-VL-4B, 16 GB Mac | n/a | 2.6 s (M4 32 GB, 1k ctx); 10.9 s (16 GB, 4k ctx) | 30–33 | est. 5–14 s | $0 | $0 | JSON mode in Ollama (not verified here) | none |

- **What "Public Preview" means in practice on Cerebras:**
  - The image feature may change and no service-level guarantee is stated.
  - On Shared Inference, the qwen endpoint takes at most 2 images per request on Free Trial (10 on Pay-as-you-go), base64 only (no URLs), a 10 MiB payload, and no images inside tool results.
  - None of these bind a one-image-per-call design. 300 RPM and 150K uncached tokens per minute allow roughly 60 image calls a minute at about 2,400 tokens each, far above household needs.
- **Reading the speed evidence honestly:** independent measurements exist for Gemini Flash-Lite, GPT-6 Luna, Llama 4 Scout and Claude Haiku 5.5, but only with text prompts and AA's prompt mix. Cerebras's qwen ranks first on decode speed, but its time to first token with an image is the single most important unmeasured number in this design. A one-hour benchmark on 50 captured frames per provider, with reasoning off, settles it.
- **Claude Haiku 5.5 is not a speed pick:** about 8 s at its lowest benchmarked effort. With thinking switched off it may be much faster, but that is unmeasured. It is also not the cheapest per image: Gemma 4 26B A4B hosts and gpt-5-nano cost about half as much per call.
- **Gemini Live** suits a 2-minute "visitor talks to the frame" mode, not ambient watching (about $2.88 a day for 24 h of video input at $0.002 per minute).

### Gaps
- No provider has a published, independent latency measurement for requests with an image attached.
- Cerebras `qwen-3.8-27b` time to first token is unmeasured: AA does not list Cerebras for this model, and Cerebras publishes only decode speed.
- Groq's rate limits and strict-JSON support for `qwen/qwen3.8-27b` were not checked.
- Rate limits for Gemini, OpenAI and Anthropic were not checked.
- OpenAI per-model image-token multipliers are unconfirmed, and GPT-6 Luna's time to first token conflicts between two AA snapshots (0.74 s vs 1.27 s).
- Gemini Flash-Lite with minimal thinking is not separately benchmarked by AA.
- Moondream per-image token counts and hosted rate limits are not published on the pages read.
- No non-reasoning latency figure was found for Gemma 4 on any host.
- Together and Novita current vision-model prices are unverified.
- OpenRouter per-provider latency and throughput stats were not available through its public API.

---

## 5. Cerebras in depth (and how Groq compares)

### Takeaway
Cerebras Shared Inference serves two models (checked 2026-11-26):
- **`gpt-oss-120b`**: text only, ~3,000 tokens/s, $0.35 / $0.75. It is the only Cerebras model with an independent latency figure, and it is the fastest of 15 gpt-oss-120b providers on AA (1.01 s time to first answer token at low reasoning, 1.87 s at high).
- **`qwen-3.8-27b`**: image-capable, ~1,850 tokens/s (vendor), $0.99 / $1.49, reasoning can be switched off.

Both support strict JSON-schema output and tool calling. For a character's speech-bubble lines, writing-quality benchmarks rank Qwen3.8-27B well above gpt-oss-120b, which sits near the bottom. That plus image support makes `qwen-3.8-27b` (reasoning none) the primary Cerebras model for this project, with `gpt-oss-120b` (low) as the measured-latency fallback. Cerebras states it does not retain prompts or responses.

### Cited Findings
- **Catalogue:** `gpt-oss-120b` ~3,000 tokens/s with 65k context free / 131k paid; `qwen-3.8-27b` ~1,850 tokens/s with 64k / 128k. "More model families are available through Dedicated Inference." — [Cerebras models overview](https://inference-docs.cerebras.ai/models/overview)
- **`gpt-oss-120b`:** $0.35 / $0.75. `reasoning_effort` defaults to `medium`. Supports tools, structured outputs, streaming and prompt caching. It "may call tools that weren't specified". — [Cerebras GPT OSS](https://inference-docs.cerebras.ai/models/openai-oss)
- **`qwen-3.8-27b`:** $0.99 / $1.49. Text plus base64 PNG/JPEG input. Reasoning defaults to `high`; `reasoning_effort: "none"` disables it. Parallel tool calling and strict structured outputs. — [Cerebras Qwen 3.8 27B](https://inference-docs.cerebras.ai/models/qwen-3.8-27b)
- **Image inputs (Public Preview):** `qwen-3.8-27b` on Shared and Dedicated; `gemma-4-31b`, `kimi-k2.7-code`, `kimi-k3` and `kimi-k3.1-pro` on Dedicated only. 32×32 grid for Qwen (max 2,304 tokens). Image tokens are reported in `prompt_tokens`. — [Cerebras image inputs](https://inference-docs.cerebras.ai/capabilities/image-inputs)
- **Rate limits:**
  - Free Trial `gpt-oss-120b`: **5 RPM**, 1M tokens per day.
  - Free Trial and Pay-as-you-go `qwen-3.8-27b`: 300 RPM, 150K uncached TPM, 750K total TPM.
  - Pay-as-you-go `gpt-oss-120b`: 1K RPM.
  - — [Cerebras rate limits](https://inference-docs.cerebras.ai/support/rate-limits)
- **Free credit:** a one-time $5 credit that expires after 30 days. — [Cerebras pricing](https://www.cerebras.ai/pricing)
- **Strict mode:** constrained decoding for `json_schema`, and every object needs `additionalProperties: false`. For qwen-3.8-27b strict tool schemas, avoid `pattern`, `minLength` and `maxLength` (search summary of official docs). — [Cerebras structured outputs](https://inference-docs.cerebras.ai/capabilities/structured-outputs); [Cerebras tool use](https://inference-docs.cerebras.ai/capabilities/tool-use)
- **Independent latency, gpt-oss-120b (high), time to first answer token** (AA, 5-day average):

  | Provider | Time to first answer token | Time per task |
  |---|---|---|
  | **Cerebras** | **1.87 s** | **0.9 min** |
  | Groq | 4.49 s | 3.5 min |
  | SambaNova | 4.79 s | 3.0 min |
  | Google Vertex | 7.98 s | – |
  | Together | 17.43 s | – |
  | DeepInfra | 130.96 s | 100.2 min |

  — [AA gpt-oss-120b providers](https://artificialanalysis.ai/models/gpt-oss-120b/providers)
- AA's Cerebras page: gpt-oss-120b **low 1.01 s**, high 1.87 s time to first answer token. — [AA Cerebras](https://artificialanalysis.ai/providers/cerebras)
- Cerebras's August 2025 launch blog quoted AA measuring 280 ms time to first token and 2,700 tokens/s (vendor-cited, older). — [Cerebras blog](https://cerebras.ai/blog/openai-gpt-oss-120b-runs-fastest-on-cerebras)
- **No independent qwen-3.8-27b figure:** AA's provider list for Qwen3.8 27B does not include Cerebras. Launch coverage gave about 1,500 tokens/s against the catalogue's 1,850. — [AA Qwen3.8 27B providers](https://artificialanalysis.ai/models/qwen3-8-27b-non-reasoning/providers); [byteiota](https://byteiota.com/qwen-3-8-27b-on-cerebras-1500-tokens-per-second/)
- **Vendor image demos (Gemma 4 31B):** 300 ms per three-image batch and 1.79 s from upload to output, as reported by Cerebras. — [Cerebras Gemma 4 apps blog](https://www.cerebras.ai/blog/first-look-gemma-4-on-cerebras-3-fast-multimodal-apps-we-built)
- **Writing quality** (relevant to speech-bubble lines):
  - Lech Mazur's short-story benchmark (updated 17 Nov 2026) ranks **Qwen3.8-27B #44 and GPT-OSS-120B #64 of 67**.
  - arena.ai Creative Writing (22 Nov 2026) ranks gpt-oss-120b **#276**.
  - — [lechmazur/writing](https://github.com/lechmazur/writing); [arena.ai creative writing](https://arena.ai/leaderboard/text/creative-writing)
- **Retention:** Cerebras's help centre says "We do not retain any of the following" (prompt text, request and response payloads, inputs and outputs) and "We do retain only what's necessary to operate the service". Images and training are not mentioned explicitly; the page says it was "last updated 1 year ago". — [Cerebras: Does Cerebras retain my data?](https://cerebras-inference.help.usepylon.com/articles/1811589793-does-cerebras-retain-my-data)
- **Groq for comparison:** qwen3.8-27b is a Preview model at 450 tokens/s, $0.80 / $4.00, with 2,048 tokens per image. gpt-oss-120b is Production at 500 tokens/s, $0.15 / $0.60, and gpt-oss-20b runs at 1,000 tokens/s, $0.075 / $0.30. — [Groq models](https://console.groq.com/docs/models); [Groq vision](https://console.groq.com/docs/vision)

### Inferences
- **Which Cerebras model writes the beats:**
  - Prefer **`qwen-3.8-27b` with `reasoning_effort: "none"`**:
    - No reasoning tokens delay the first answer token.
    - Decode is fast enough that 100 tokens take about 50 ms.
    - It is markedly better than gpt-oss-120b on two creative-writing boards.
    - The same model and schema can take an image when needed.
  - Keep **`gpt-oss-120b` (`reasoning_effort: low`)** as the fallback if qwen's measured time to first token on your connection exceeds about 1 s. gpt-oss-120b has the only independent latency number (1.01 s) and is cheaper ($0.0006 against $0.0016 per text beat), but its witty-line quality is the weak point.
- **Groq is not a speed substitute for images:** decode is about 4× slower than Cerebras's qwen (450 against 1,850 tokens/s), each image costs 2,048 tokens ($0.0032 per call), and the model is Preview. Groq's gpt-oss-120b measured 2.4× slower than Cerebras's to first answer token, though it is cheaper.
- **Free Trial versus PayGo:** qwen-3.8-27b already gets 300 RPM on the trial, enough to prototype the whole reaction path. gpt-oss-120b is throttled to 5 RPM on the trial. The $5 credit lasts 30 days, after which PayGo is required.
- **Privacy fit:** Cerebras's no-retention statement makes it a reasonable recipient for the occasional cropped frame. Confirm images are covered, for example by email to Cerebras, before sending visitor images from Placement B.

### Gaps
- Time to first token for `qwen-3.8-27b` (text and image) has no independent measurement. Neither does Cerebras's behaviour under the image Public Preview, such as queueing.
- The Cerebras pricing page's tables did not render; prices come from the model pages. Whether cached input on qwen is discounted is unclear (a third-party listing shows cache reads at the full $0.99).
- Cerebras's retention page does not mention images or training explicitly.
- Organisation-specific limits may differ; check the Cloud Console Limits page.

---

## 6. Local vision-language models on Apple Silicon (Ollama, MLX)

### Takeaway
Qwen3-VL (2B/4B/8B in Ollama) is the mainstream small local vision-language model. Ollama is at v0.40.18 (24 Nov 2026), and Qwen3-VL needs ≥0.12.7. On an M4-class GPU, the 4B model has about a 2.6 s time to first token and about 33 tokens/s. A short caption every ~4–5 s is therefore feasible locally, which makes a "local caption, then cloud only when needed" first pass practical on the M5. Newer small vision models (LFM3-VL 2B and others) appear in Ollama's vision list but are unbenchmarked here.

### Cited Findings
- Ollama latest release **v0.40.18, 2026-11-24** (GitHub API). — [Ollama releases](https://github.com/ollama/ollama/releases)
- `qwen3-vl` tags: `2b` (1.9 GB), `4b` (3.3 GB, updated about a month ago), `8b`/`latest` (6.2 GB), plus 30b/32b/235b. 256K context. Tagged vision, tools and thinking. Requires Ollama 0.12.7+. — [Ollama qwen3-vl](https://ollama.com/library/qwen3-vl)
- Ollama's vision list (Nov 2026) includes many newer small models, such as `lfm3-vl` (2b), `lfm3-omni` (2b), `bonsai-2` (2–27b), `d3` (2–27b) and `mimo-v2.6` (9b). These are unfamiliar and were not independently assessed. — [Ollama vision models](https://ollama.com/search?c=vision)
- 2026 guides name **Qwen3-VL-8B** the best local vision model for most people and Qwen3-VL-4B for 8 GB machines. Gemma 3 4B is the easiest to run but loses to Qwen3-VL-4B on vision benchmarks (third-party blogs, search summary). — [Roboflow: local VLMs](https://blog.roboflow.com/local-vision-language-models/); [InsiderLLM vision models](https://insiderllm.com/guides/vision-models-locally/)
- Community oMLX benchmark (M4, 10-core GPU, 32 GB): **Qwen3-VL-4B-Instruct, about 397 prompt tokens/s, about 33 generated tokens/s, 2.6 s time to first token** at 1k context. At 4k context on 16 GB: about 30 tokens/s and about 10.9 s TTFT. — [oMLX benchmark](https://omlx.ai/benchmarks/xwbhcddm); [oMLX benchmark 2](https://omlx.ai/benchmarks/rv5oytkd)
- vllm-mlx paper (M4 Max): caching repeated image inputs cut multimodal latency from 21.7 s to under 1 s. — [arXiv 2601.19139](https://arxiv.org/html/2601.19139v1)
- Apple **FastVLM**:
  - Up to 85× faster time to first token than LLaVA-OneVision-0.5B (Apple's claim); 3.2× faster in the paper's LLaVA-1.5 setup, benchmarked on an M1 MacBook Pro.
  - MLX and CoreML checkpoints and a macOS/iOS demo app are published. It needs macOS 15.2+ and some conversion and setup.
  - — [Apple ML research: FastVLM](https://machinelearning.apple.com/research/fast-vision-language-models); [FastVLM paper](https://arxiv.org/abs/2412.13303)
- Frigate recommends `minicpm-v:8b` and `qwen2.5vl:3b` for review summaries and `gemma3:4b` for all features via Ollama. It warns that CPU inference is impractical. — [Frigate GenAI config](https://docs.frigate.video/configuration/genai/genai_config)

### Inferences
- On an M5 Mac (likely faster than the base-M4 numbers above; unverified), `qwen3-vl:4b` at 640×360 should give a terse 30–60-token caption in about **3–5 s**. That suits one frame every few seconds while someone is present, not gesture-speed reflexes.
- Quality: 4B–8B models reliably name people, objects, clothing and actions in household scenes. They are weaker on subtle intent and humour, so let the fast text model (section 11) write the witty line from the local caption.
- The local model runs alongside the three.js light-field render and MediaPipe on the same GPU. Expect contention, and schedule the vision model only when the cheap tier says "something new".
- A local caption as the first pass is also the main privacy lever. Send only text to the cloud director unless a richer look is warranted. Note the speed cost: about 5–14 s per local caption against an estimated 0.5–1.3 s for a cloud image call (section 4), so a local caption belongs off the reaction path.

### Gaps
- No M5-specific vision-language-model benchmark was found.
- No head-to-head quality evaluation on "household and doorstep scene description" was found for small models. Run an A/B on your own captured frames.
- I could not open the tinyweights.dev 2026 guide (DNS failure).

---

## 7. Director architecture: two tiers, structured beats, cooldowns, memory, latency, and idle behaviour

### Takeaway
- **Reflexes** (look-at, startle, wave-back) come from local detections in under 100 ms to about 1 s, with no language model involved. That keeps the characters feeling alive.
- **Commentary** (a speech bubble about what is happening) can take 1–4 s, provided a reflex fills the gap.
- Gate language-model calls with event triggers, cooldowns and deduplication, and have the model return a strict JSON "beat" from a fixed animation enum.
- A utility-scored idle scheduler with recency memory and a few scheduled "storylets" (time of day, weather) covers the "nothing happening" state cheaply.
- For the reaction path, **local perception plus a fast text model (route b) is as fast as or faster than one image call (route a)**: an estimated 0.4–1.5 s against 0.6–1.7 s. Route (b) also keeps images at home. So (b) is the default, and (a) runs in parallel only for visually novel events.
- Expected spend with Cerebras `qwen-3.8-27b` for both routes is about $0.4 a day at 200 events and about $2.1 a day at 1,000, with 20% of events also sending an image.

### Cited Findings
- Nielsen's limits (1993): **0.1 s** feels instantaneous; **1 s** keeps the user's flow, though the delay is noticed; **10 s** is the limit of attention, beyond which progress feedback is needed. — [NN/g response-time limits](https://www.nngroup.com/articles/response-times-3-important-limits/)
- Game-AI practice:
  - Finite state machines and behaviour trees are lightweight but "frequently produce repetitive patterns".
  - Utility and planning systems give more varied, natural-seeming behaviour at the cost of tuning and debugging.
  - Ambient "daily life" AI is called "arguably the least developed" part of NPC AI.
  - A 2025 thesis proposes memory-driven selection: favour actions not used recently, for variety without planning.
  - — [Game Developer: from behaviour trees to utility AI](https://gamedeveloper.com/programming/indie-ai-programming-from-behaviour-trees-to-utility-ai); [arXiv 1508.00377](https://arxiv.org/pdf/1508.00377.pdf); [Staffs dissertation on reactive NPCs](https://gradex.staffs.ac.uk/wp-content/uploads/2026/05/5820_Jemina_Banu_DissertationReactiveNPCs.pdf)
- Generative-agent planning: Park et al. (2023) use a memory stream, periodic reflection and daily planning to give agents believable routines. — [Generative Agents, arXiv 2304.03442](https://arxiv.org/abs/2304.03442)
- Frigate's GenAI produces **structured review summaries** shown in notifications and the UI. It can roll up "suspicious" items over a period, and summaries can be toggled per camera over MQTT. Frigate 0.18 added a chat interface to the GenAI provider. Frigate is at **v0.18.3, 2026-11-19**. — [Frigate review summaries](https://docs.frigate.video/configuration/genai/genai_review); [Frigate 0.18.0-rc1 notes](https://newreleases.io/project/github/blakeblackshear/frigate/release/v0.18.0-rc1); [Frigate releases](https://github.com/blakeblackshear/frigate/releases)
- Home Assistant LLM Vision (v1.7.2, 2026-09-03):
  - Keeps a **timeline/memory of analysed camera events** and "remembers people, pets, and objects".
  - Supports Anthropic, OpenAI, Gemini, Groq, Ollama, OpenRouter and others.
  - Ships a notification blueprint.
  - — [LLM Vision repo](https://github.com/valentinfrlch/ha-llmvision)
- Prompt caching: Cerebras lists prompt caching for `gpt-oss-120b`. A third-party listing shows cached reads on `qwen-3.8-27b` priced the same as normal input ($0.99), so caching there is mainly a latency lever, not a cost one (unverified). — [Cerebras GPT OSS](https://inference-docs.cerebras.ai/models/openai-oss); [pi.dev Cerebras Qwen 3.8 27B listing](https://pi.dev/models/cerebras/qwen-3-8-27b)
- Strict JSON-schema output is available on every shortlisted provider: Cerebras (`json_schema` with `strict: true`), Gemini, OpenAI and Anthropic. The OpenRouter endpoint listings mark `structured_outputs` and `tools` for most open-weight hosts too. — [Cerebras structured outputs](https://inference-docs.cerebras.ai/capabilities/structured-outputs); [OpenRouter models API](https://openrouter.ai/api/v1/models)
- Measured speeds behind the latency budget below:
  - Cerebras `gpt-oss-120b`: 1.01 s time to first answer token at low reasoning (AA).
  - Cerebras `qwen-3.8-27b`: ~1,850 tokens/s (vendor).
  - Gemini 3.5 Flash-Lite: 0.71 s median time to first token (Requesty production traffic).
  - Qwen3-VL-4B locally: 2.6–10.9 s to first token.
  - — [AA Cerebras](https://artificialanalysis.ai/providers/cerebras); [Cerebras models overview](https://inference-docs.cerebras.ai/models/overview); [Requesty](https://www.requesty.ai/model-new/google/gemini-3.5-flash-lite); [oMLX benchmark](https://omlx.ai/benchmarks/xwbhcddm)

### Inferences
- **Tier 0, reflexes (in the page, no network):** the animation state machine reacts directly to MediaPipe events within one render frame.
  - `person_entered` → both characters turn to look.
  - `approaching` (Placement B: bounding-box height growing) → one character nudges the other.
  - `wave` → wave back.
  - `left` → small shrug.
  - look-at → continuous head IK toward the nearest face.

  This alone delivers "aware" within Nielsen's 0.1 s band.
- **Tier 1, director (event-gated language model):**
  - Calls are triggered only by *semantic* events: new person track, person dwelling over 3 s, object appears or persists, gesture not handled by reflex, doorbell, hourly or time-of-day tick, weather change.
  - Each call sends structured observations (plus a 720p crop when the event is visual and new).
  - It returns one **beat**: `{character: "A"|"B"|"both", animation: enum[...fixed library...], bubble: string ≤ 80 chars, mood: enum, look_at: "viewer"|"door"|"other_char", cooldown_s: int}`.
  - The page validates the beat against the enum before playing it.
  - Use the provider's strict JSON-schema mode (on Cerebras: `response_format` `json_schema` with `strict: true`, `additionalProperties: false` on every object, and no `pattern`/`minLength`/`maxLength` for qwen).
- **Reaction path: (a) one call to the fastest image-capable model, or (b) cheap local perception feeding text into Cerebras's fastest text model.** Every figure is an estimate unless marked "measured".

  | Step | (a) One image call: Cerebras `qwen-3.8-27b`, reasoning none | (b) Local detections → Cerebras text beat |
  |---|---|---|
  | Event recognised in the page (MediaPipe plus debounce) | 0.1–0.5 s | 0.1–0.5 s |
  | Grab frame (go2rtc `/api/frame.jpeg` or canvas crop) | ~0.05–0.15 s | none |
  | Upload | 720p JPEG ~80–150 KB: ~0.05–0.15 s | ~2 KB JSON: negligible |
  | Time to first token | image encode plus prefill: ~0.3–0.9 s (unmeasured) | qwen reasoning none ~0.2–0.5 s (unmeasured); gpt-oss-120b low **1.01 s measured** (AA, includes reasoning) |
  | Decode ~100 tokens | ~0.05 s | ~0.03–0.05 s |
  | **Event to beat** | **~0.6–1.7 s** | **~0.4–1.5 s** (gpt-oss-120b: ~1.2–1.7 s) |
  | What the line can mention | anything visible | only detector labels, pose, gesture, count, direction, time and weather |

  - Variant of (b) with a **local captioner** (Qwen3-VL-4B, 5–14 s): loses to (a) on speed, so use it only off the reaction path.
  - Variant of (b) with a **cloud captioner** (Moondream 3.1, under 1 s per Cloudflare) followed by a text beat: about 1–2.5 s across two vendors, no better than (a).
  - Fallback for (a) if Cerebras's image time to first token disappoints: Gemini 3.5 Flash-Lite with minimal thinking, an estimated 1–2 s.
  - **Winner for the reaction path: (b)**, because it is equal or faster, sends no image off the Mac, avoids the preview image feature and is deterministic about what it knows.
  - Fire (a) **in parallel** only when the event is visually novel. Its line plays as a follow-up about 0.5–1 s later, or replaces the (b) line if it arrives first. In Placement B, fire (a) at the first confident detection so the image line still lands before the visitor reaches the door.
- **Gating rules:**
  - Global cooldown of about 20–30 s between spoken beats.
  - Per-track cooldown: no second comment on the same person within about 2 min unless something changes.
  - Deduplicate on a hash of `(event type, coarse attributes)` over the last 10–15 min.
  - Daily budget cap (for example 1,000 calls), after which only reflexes play.
  - Night "quiet hours".
  - Placement B: the commentary must land in about 2–4 s, before the visitor reaches the door. Fire the vision-language call at first confident detection and use the reflex to cover the wait.
- **Memory:**
  - A rolling log of the last about 20 beats and observations goes in the prompt (uncached tail).
  - The fixed character bible, animation library and schema go in a cached prefix.
  - A nightly call on the director's own model (or a local model) condenses the day into 5–10 "facts" ("the courier came twice; Sam waved every morning"), stored as text, never images. No evidence was found that a frontier model is needed for this (see section 11).
- **Idle behaviour:**
  - A utility scorer over idle animations, weighted by time since last used (recency penalty), time of day, weather and "boredom" (time since last event).
  - Scheduled storylets: a morning stretch, rain comments when the weather API changes, a bedtime yawn.
  - Every ~20–40 min of no events, an optional text-only call to the director's model to generate a fresh idle banter line between the two characters (Cerebras `qwen-3.8-27b`, about $0.0016 each).

  This avoids behaviour-tree repetitiveness without full generative-agent planning, which is overkill here.
- **Daily cost envelope.** Assumptions: 1,500 text tokens in, 100 out; image calls add a 720p image (~920 tokens). Official Cerebras prices.

  | Configuration | Per call | 200 events a day | 1,000 events a day |
  |---|---|---|---|
  | Route (b) only, Cerebras `qwen-3.8-27b` | ~$0.0016 | ~$0.33 | ~$1.63 |
  | Route (b) only, Cerebras `gpt-oss-120b` | ~$0.0006 | ~$0.12 | ~$0.60 |
  | Route (a), Cerebras qwen with image | ~$0.0025 | – | – |
  | **(b) on every event plus (a) on 20%** | – | **~$0.43** | **~$2.14** |

  - Off-path captions on Gemma 4 26B A4B cost about $0.04–0.05 per 1,000, and local captions are free.
  - An optional weekly long-form storyline is about $0.06–0.12 a run (10k in / 1k out on Claude Opus 5.5 or Fable 5.2).
  - Realistic gated household traffic is probably under 200 events a day, so expect well under $0.50 a day. Speed, not cost, decides the provider.

### Gaps
- No empirical study was found on the latency threshold at which an ambient character's *speech* stops feeling reactive. The 1–4 s figure is an inference from Nielsen plus the "reflex covers the gap" design.
- Every row of the (a) versus (b) budget except gpt-oss-120b's time to first answer token is an estimate. Frame-grab, upload and image-prefill times were not measured on this hardware or connection.
- I did not find a published "storylet" reference in this pass (search returned nothing specific).

---

## 8. Other cheap event sources (HomeKit / Apple Home, Home Assistant, Matter, Frigate, time and weather)

### Takeaway
The G100 does local person detection itself, but getting those events to the Mac is indirect: HomeKit exposes motion, camera and doorbell; Matter occupancy signals are documented for the G410 doorbell; package, face and pet detection need Aqara's cloud subscription. For a single-Mac hobby build it is simpler to **do detection yourself on the RTSP frames** (MediaPipe in the page) and add time of day and a weather API. Frigate is overkill unless you want recording, a proper NVR, or its GenAI summaries.

### Cited Findings
- G100 detection: local motion and person detection run on the camera. Pets, vehicles, packages and faces need **HomeGuardian (cloud subscription)**. HomeKit Secure Video is supported (needs iCloud+ and a home hub). Firmware updates come only via the Aqara app. — [Mighty Gadget G100 review](https://mightygadget.com/aqara-security-camera-g100-review/)
- Aqara forum (G410 doorbell): person detection can be exposed to Home Assistant as a **Matter occupancy sensor** via "Matter signals" created in the Aqara app. Users report the signals pulse rather than hold state. The HomeKit route gives only motion, camera and doorbell, and the HomeKit motion sensor "triggers on everything" (search summary). — [Aqara forum: G410 person notifications to HA](https://forum.aqara.com/t/g410-linger-person-notifications-sent-to-home-assistant/229133); [Aqara forum: Matter signal duration](https://forum.aqara.com/t/matter-signal-duration/322773)
- Aqara released its first Matter *camera* in March 2026 alongside a new Apple-Home doorbell (search summary). The G100's Matter camera status was not confirmed. — [9to5Mac, 17 Mar 2026](https://9to5mac.com/2026/03/17/aqara-releases-its-first-matter-camera-alongside-a-new-apple-home-enabled-wired-doorbell)
- Frigate GenAI: local providers (Ollama, llama.cpp) need no internet. Frigate needs a vision-capable model and you pull it yourself. Frigate is at v0.18.3. — [Frigate GenAI config](https://docs.frigate.video/configuration/genai/genai_config); [Frigate releases](https://github.com/blakeblackshear/frigate/releases)
- LLM Vision for Home Assistant analyses images, video, live feeds and Frigate events, and keeps an event timeline. — [LLM Vision repo](https://github.com/valentinfrlch/ha-llmvision)

### Inferences
- Minimal event bus: the Mac director process (Node) subscribes to its own detections from the page via WebSocket. It adds:
  - a clock (sunrise and sunset computed locally)
  - a weather poll every 15–30 min from any free weather API
  - optionally the doorbell press. If Home Assistant is already running, forward its doorbell or Matter occupancy entity over MQTT or a webhook. Otherwise skip it; the G100 is a camera, not a doorbell.
- Frigate on a Mac would mean Docker plus a detector. It adds recording, which this project explicitly does not want. Its 2026 GenAI features overlap with what the director does. Choose it only if the owner wants an NVR anyway.
- Calendar: a nightly fetch of today's events (via the user's calendar API) gives storylet hooks ("big day today?") with no camera involved.

### Gaps
- No documentation confirms which G100 events (person, motion) are exposed through Matter or HomeKit to third parties, or how quickly.
- Weather and calendar APIs were not researched (outside the core scope).

---

## 9. Privacy and safety: family, visitors, cloud images, and what is specific to Placement B

### Takeaway
Keep video local: no recording; process frames in memory; detection and (optionally) captioning on the Mac. Send at most an occasional cropped, downscaled still to a cloud model, and prefer sending text descriptions. Placement B points a camera beyond the home's boundary at visitors and passers-by. In the UK, data-protection law then applies to a domestic camera: you should tell people, and the ICO recommends a Data Protection Impact Assessment. Rules on recording visitors vary by place.

### Cited Findings
- UK guidance:
  - If domestic CCTV or smart-doorbell recording captures images **beyond your property boundary**, data-protection law applies.
  - The ICO says this "is not a breach of data protection law in itself" but asks users to consider intrusiveness. Users with fixed cameras capturing beyond their boundary should **tell people they are using recording equipment**.
  - The ICO **recommends a Data Protection Impact Assessment**.
  - GOV.UK's guidance was updated 21 May 2026.
  - Some councils state that the domestic exemption applies only if the field of view is limited to one's own property (search summary).
  - — [ICO domestic CCTV guidance](https://ico.org.uk/your-data-matters/domestic-cctv-systems-guidance-for-people-using-cctv/); [GOV.UK domestic CCTV guidance](https://www.gov.uk/government/publications/domestic-cctv-using-cctv-systems-on-your-property/domestic-cctv-using-cctv-systems-on-your-property); [Slough Council CCTV](https://www.slough.gov.uk/crime-safety/cctv/2)
- Chrome's on-device Prompt API states that no data is sent to Google or any third party during use. — [Chrome Prompt API](https://developer.chrome.com/docs/ai/prompt-api)
- Frigate's local GenAI providers (Ollama) need no internet. — [Frigate GenAI config](https://docs.frigate.video/configuration/genai/genai_config)
- G100: cloud recognition (faces, packages, pets) goes through HomeGuardian, which stores encrypted event clips in the cloud. Local person detection does not need it. — [Mighty Gadget G100 review](https://mightygadget.com/aqara-security-camera-g100-review/)
- **Retention at the providers recommended in section 11** (checked 2026-11-26):
  - **Cerebras:** "We do not retain any of the following" (prompt text, request and response payloads, user inputs and model outputs); it keeps "only what's necessary to operate the service". Images and training are not mentioned explicitly.
  - **DeepInfra:** input "is not stored to disk" during inference and exists only in memory. Its terms reference a zero-data-retention commitment, §7(b) (search summary).
  - **Google Gemini API:**
    - Paid tier: Google "doesn't use your prompts or responses to improve our products" but logs them "for a limited period of time, solely for detecting and preventing violations".
    - Free tier: content is used to improve products and human reviewers may read it, so do not send personal images on the free tier. Terms effective 23 Mar 2026.
  - **Anthropic** (only if used for text-only long-form): API inputs and outputs are deleted within 30 days by default, and longer if flagged (search summary).
  - — [Cerebras help centre](https://cerebras-inference.help.usepylon.com/articles/1811589793-does-cerebras-retain-my-data); [DeepInfra data privacy](https://docs.deepinfra.com/account/data-privacy); [Gemini API terms](https://aistudio.google.com/docs/terms); [Anthropic privacy centre](https://privacy.claude.com/en/articles/7996866-how-long-do-you-store-commercial-api-data)

### Inferences
- **Practical mitigations:**
  1. Do not enable recording in the pipeline, and set no SD card or HomeGuardian requirement for this use.
  2. Run MediaPipe and an optional local caption first. Send only JSON or text to the cloud director for most beats (route b in section 7). Send images only to a no-retention provider (Cerebras, or DeepInfra for off-path captions), and never through Gemini's free tier.
  3. When an image goes to the cloud, send a single 640×360 or 720p crop of the region of interest, not continuous video. Optionally blur faces in the crop when the question is "what are they carrying" (MediaPipe face boxes, then canvas blur).
  4. Never store frames. Log only beats and short text facts.
  5. Exclude the street and neighbours' property with a crop or mask region before any processing.
  6. Placement B: put up a small visible notice ("this window reacts to you; nothing is recorded"), which also matches the ICO's "tell people" expectation. Consider local-only processing at the door, sending only text to the cloud.
  7. Quiet hours and a physical "privacy" toggle (a cover, or a hotkey that stops the director).
  8. Avoid face *recognition* of visitors altogether; coarse attributes ("courier with a parcel") are enough for comedy.
- Placement A (inside the home, family only) is largely within personal or household use, but family members and guests should know the frame "sees" them.

### Gaps
- Retention terms are now cited above. Still open: Cerebras's page does not explicitly mention images or training; DeepInfra's §7(b) text was not read directly; Anthropic's terms come from a search summary of its privacy centre. Confirm these before sending visitor images.
- Legal position outside the UK (EU, US states) was not researched. "Rules on recording visitors vary by place" is the only safe general statement from this research.
- Whether purely transient, unrecorded processing changes the UK legal analysis was not confirmed from an official source.

---

## 10. Existing open-source projects to borrow from (camera → vision-language model → character reacts)

### Takeaway
No single project matches "RTSP camera → vision-language model → two animated characters in a three.js page". The closest building blocks are:
- **Open-LLM-VTuber**: a webcam feeding a multimodal model drives a Live2D character.
- **LiquidAI's LFM2-VL WebGPU** webcam captioner: an in-browser vision-language model on a live stream.
- **Frigate GenAI** and **Home Assistant LLM Vision**: camera-event summarisation, memory and timelines.
- Several desktop-companion apps with Ollama vision.

### Cited Findings
- **Open-LLM-VTuber**: webcam, screen capture and screenshots feed a multimodal language model so the companion reacts to what it sees. Live2D characters, local FastAPI backend, about 10K+ stars, MIT core licence (sample models licensed separately) (search summary). — [DEV review of Open-LLM-VTuber](https://dev.to/andrew-ooo/open-llm-vtuber-review-offline-ai-companion-with-live2d-327m)
- **Liqu Desktop Companion**: an Electron app with a 3D VRM character that "reacts to your cursor". Optional vision via Ollama (for example llama3.2-vision) (search summary). — [Liqu companion](https://awesome.ecosyste.ms/projects/github.com%2Fcameroncodesstuff%2Fliqu-companion)
- **OpenBlob**: a desktop companion with moods (idle, thinking, love, sleepy) using Ollama text and vision models on screenshots (search summary). — [OpenBlob on DEV](https://dev.to/southy404/im-building-a-local-ai-desktop-companion-that-sees-your-screen-and-you-can-help-shape-it-2ibh)
- **3D AI avatar** using **SmolVLM2-256M-Video-Instruct** for vision, plus Whisper and Kokoro (search summary). — [DEV: 3D AI avatar that sees](https://dev.to/kiranbaby14/i-built-a-3d-ai-avatar-that-actually-sees-and-talks-back-4j1a)
- **Yuki desk robot**: continuously finds a face and follows it with an animated gaze (search summary). — [Devpost: Yuki](https://devpost.com/software/yuki-the-curious-desktop-robot)
- **LiquidAI LFM2-VL WebGPU**: real-time webcam captioning in the browser with Transformers.js. — [Hugging Face Space](https://huggingface.co/spaces/LiquidAI/LFM2-VL-WebGPU)
- **Frigate GenAI** review summaries and **LLM Vision** timeline and memory (see sections 7–8). — [Frigate review summaries](https://docs.frigate.video/configuration/genai/genai_review); [LLM Vision](https://github.com/valentinfrlch/ha-llmvision)

### Inferences
- What to borrow:
  - Yuki's gaze-follow logic, for the look-at reflex.
  - LFM2-VL WebGPU's webcam capture loop, for grabbing frames from `<video>` into a canvas.
  - LLM Vision's timeline and memory concept, for the nightly "facts" log.
  - Frigate's practice of summarising *review items* (an event) rather than frames, which maps directly onto "one beat per event".
  - Open-LLM-VTuber's emotion-to-expression mapping, for the `mood` field.

### Gaps
- None of these repositories was opened; claims rest on search summaries. `tiny-roommate` and `varie-claude-avatar` surfaced in search but were not examined.

---

## 11. Recommended simple architecture and per-role model picks (speed-first, provider-neutral)

### Takeaway
One Mac, one Chrome page, two small processes:
1. **go2rtc** pulls G100 ch2 (720p) once; alternatively the page uses a USB webcam directly.
2. **The three.js page** renders the characters and runs MediaPipe for reflexes.
3. **A small Node "director"** turns local detections into beats through **Cerebras `qwen-3.8-27b` with reasoning off**. In parallel it attaches a frame only when there is something new to look at.

Reflexes take under 100 ms. Text beats are estimated at 0.4–1.5 s and image-aware follow-up lines at 0.6–1.7 s (both unmeasured with images). Running cost is about $0.4–2 a day at 200–1,000 events.

No Claude model is used in the reaction path. A frontier writing model (Claude Fable 5.2 or Opus 5.5, or GPT-6.2 Astra) is justified only for the optional rare long-form role, on creative-writing leaderboard evidence.

### Cited Findings
- go2rtc's WebRTC output has the best latency, and it serves a `/api/frame.jpeg` snapshot. — [go2rtc README](https://github.com/AlexxIT/go2rtc)
- G100: use ch2 or ch3 and avoid running all channels at once. — [Aqara forum thread](https://forum.aqara.com/t/g100-rtsp-over-frigate-fregatta-not-reliable-and-homekit/310883)
- MediaPipe Tasks Vision 1.2.3. BlazeFace short-range takes 2.94 ms on CPU (Pixel 6). — [npm](https://www.npmjs.com/package/@mediapipe/tasks-vision); [MediaPipe face detector](https://developers.google.com/edge/mediapipe/solutions/vision/face_detector)
- Nielsen: 0.1 s feels instantaneous and 1 s keeps the user's flow. — [NN/g](https://www.nngroup.com/articles/response-times-3-important-limits/)
- Cerebras `qwen-3.8-27b`: ~1,850 tokens/s, $0.99 / $1.49, images in Public Preview, `reasoning_effort: "none"`, strict outputs. `gpt-oss-120b`: 1.01 s (low) time to first answer token on AA, fastest of 15 providers at high (1.87 s). — [Cerebras Qwen 3.8 27B](https://inference-docs.cerebras.ai/models/qwen-3.8-27b); [Cerebras image inputs](https://inference-docs.cerebras.ai/capabilities/image-inputs); [AA Cerebras](https://artificialanalysis.ai/providers/cerebras); [AA gpt-oss-120b providers](https://artificialanalysis.ai/models/gpt-oss-120b/providers)
- **Creative-writing evidence for the long-form role:**
  - arena.ai Creative Writing (page dated 22 Nov 2026): **#1 Claude Fable 5.2 (1,525), #2 Gemini 4 Argon (1,521), #3 Claude Opus 5.5 (1,518)**, #10 Gemini 3.8 Flash; gpt-oss-120b #276.
  - Lech Mazur's short-story benchmark (updated 17 Nov 2026): **#1 GPT-6.2 Astra (4.302), #2 Claude Fable 5.2 (3.564)**, #6 Claude Opus 5.5, #34 Gemini 3.8 Flash, #44 Qwen3.8-27B, #64 GPT-OSS-120B of 67.
  - No Sonnet 5.x or Haiku 5.x appears on Mazur's board. On arena their ranks were not readable.
  - An August 2026 analysis found EQ-Bench Creative Writing v3 and arena.ai rank models "in close to opposite order" and recommends testing on your own briefs.
  - — [arena.ai creative writing](https://arena.ai/leaderboard/text/creative-writing); [lechmazur/writing](https://github.com/lechmazur/writing); [Digital Applied: leaderboards disagree](https://www.digitalapplied.com/blog/which-ai-model-writes-best-leaderboards-disagree)
- **Prices for long-form candidates** (OpenRouter, per million tokens): Claude Fable 5.2 $8 / $40; Claude Opus 5.5 $4 / $20; GPT-6.2 Astra $8 / $40; Gemini 4 Argon $2 / $10; Gemini 3.8 Flash $0.825 / $4.125 on OpenRouter ($0.75 / $3.75 direct). — [OpenRouter models API](https://openrouter.ai/api/v1/models); [Gemini API pricing](https://aistudio.google.com/docs/pricing)
- **Cheapest adequate image captioning (off the reaction path):** Gemma 4 26B A4B at $0.05–0.07 in / $0.18–0.34 out (PrimeIntellect, DeepInfra). Local `qwen3-vl:4b`/`8b` in Ollama. — [OpenRouter models API](https://openrouter.ai/api/v1/models); [Ollama qwen3-vl](https://ollama.com/library/qwen3-vl)
- **Retention at the recommended providers:**
  - **Cerebras:** prompts, payloads, inputs and outputs are not retained; only "what's necessary to operate the service" is kept. — [Cerebras help centre](https://cerebras-inference.help.usepylon.com/articles/1811589793-does-cerebras-retain-my-data)
  - **DeepInfra:** inference input "is not stored to disk" and exists only in memory during the request. Its terms reference a zero-data-retention commitment in §7(b) (search summary). — [DeepInfra data privacy](https://docs.deepinfra.com/account/data-privacy); [DeepInfra terms](https://deepinfra.com/terms)
  - **Google Gemini API (fallback):**
    - Paid tier: Google "doesn't use your prompts or responses to improve our products", but logs them "for a limited period of time, solely for detecting and preventing violations".
    - Free tier: content is used to improve products, human reviewers may read it, and Google says not to submit personal information. Terms effective 23 Mar 2026.
    - — [Gemini API terms](https://aistudio.google.com/docs/terms)
  - **Anthropic (long-form role only; text, no images):** API inputs and outputs are deleted within 30 days by default, longer if flagged by trust-and-safety systems (up to 2 years). Some newer models require 30-day retention (search summary of Anthropic privacy centre). — [Anthropic privacy centre: commercial data retention](https://privacy.claude.com/en/articles/7996866-how-long-do-you-store-commercial-api-data); [Anthropic API and data retention](https://platform.claude.com/docs/en/manage-claude/api-and-data-retention)
  - **Local Ollama / MediaPipe:** nothing leaves the Mac.

### Inferences
- **Per-role picks, strictly on merits:**

  | Role | Pick | Why (one line) |
  |---|---|---|
  | Instant reflexes (look-at, turn, wave-back, startle) | **MediaPipe Tasks Vision in the page; no language model** | Millisecond-scale local inference inside Nielsen's 0.1 s band, with no network, cost or privacy exposure. |
  | Fast speech-bubble beats in the reaction path | **Cerebras `qwen-3.8-27b`, `reasoning_effort: "none"`, strict JSON schema, fed by local detections (route b)**; fallback Cerebras `gpt-oss-120b` (low) | Fastest decode of any hosted model with reasoning switched off (~1,850 tokens/s), far better creative-writing rank than gpt-oss-120b (#44 against #64 of 67), and strict schemas. gpt-oss-120b is the fallback because it has the only measured Cerebras latency (1.01 s). |
  | Image understanding inside the reaction path | **Cerebras `qwen-3.8-27b`** (same model and schema, one 720p crop, reasoning none), fired in parallel with the text beat; benchmark against **Gemini 3.5 Flash-Lite with minimal thinking** | Decode is about 4× Gemini Flash-Lite and Groq and about 8–19× GPT-6 Luna and Claude Haiku 5.5. Its image time to first token is unmeasured and the feature is preview, so Gemini 3.5 Flash-Lite (0.71 s median time to first token in production traffic, GA) is the measured fallback. |
  | Image understanding where speed does not matter (overnight tagging, "what was that parcel", memory enrichment) | **Local `qwen3-vl:4b`/`8b` via Ollama**; cloud fallback **Gemma 4 26B A4B on DeepInfra** | Local costs nothing and keeps images at home. Gemma 4 26B A4B costs about $0.00004–0.00005 per 720p caption (estimated 280 image tokens), about 3–4× cheaper than Claude Haiku 5.5 (~$0.00017) and cheaper than the gpt-5-nano and Gemini 2.5 Flash-Lite estimates. DeepInfra documents memory-only inference. Adequacy is to be validated on your own frames. |
  | Rare long-form: weekly storyline, new running gags, character-voice rewrite | **Claude Fable 5.2** (or **Claude Opus 5.5** at half the price), blind-tested against **GPT-6.2 Astra** | Writing-quality evidence only: Fable 5.2 is the only model in the top two of both creative-writing boards checked (#1 arena, #2 Mazur). GPT-6.2 Astra tops Mazur and Gemini 4 Argon is #2 on arena, and the boards often disagree. At a few calls a day the cost is pennies (about $0.12 a run at 10k in / 1k out on Fable 5.2). |
  | Nightly memory digest (condense the day's text log into 5–10 facts) | **The director's own model (Cerebras `qwen-3.8-27b`)**, or local | Factual condensation of short text events. No evidence that a frontier or Claude model is needed, and reusing one model keeps the setup simple. |

- **Is any Claude model warranted?** Only for the optional rare long-form role, and only on writing-quality evidence:
  - Fable 5.2 and Opus 5.5 rank at or near the top of arena.ai Creative Writing and Lech Mazur's short-story benchmark in November 2026, but GPT-6.2 Astra and Gemini 4 Argon are close peers, and an independent analysis notes that writing leaderboards disagree.
  - Structured-output reliability is not a differentiator: Cerebras, Gemini, OpenAI and Anthropic all offer strict JSON-schema modes.
  - I found **no evidence** that Claude is needed for reflexes, reaction-path beats, image understanding or the memory digest.
  - Measured latency rules out Claude Haiku 5.5 for the reaction path (7.5 s to first answer token at its lowest benchmarked effort). It is not the cheapest image option either.
- **Data flow:**
  1. **The camera wherever the audience is.**
     - Placement A: G100 or USB webcam beside the bookshelf at eye level.
     - Placement B: G100 outside (infrared on), or behind the glass (infrared off, lens on the glass, porch light), aimed down the approach.
  2. **go2rtc** relays ch2 720p as WebRTC to the page and serves `/api/frame.jpeg` on demand. With a USB webcam, the page uses `getUserMedia`.
  3. **Page tier 0:**
     - MediaPipe Pose (numPoses 3), Gesture and Face (Placement A) at 10–15 Hz.
     - A centroid tracker and the reflex state machine.
     - A `?placement=A|B` switch for thresholds.
     - Emits semantic events over WebSocket.
  4. **Director:**
     - Applies cooldowns, deduplication and the daily cap.
     - Builds compact observation JSON (detections, gesture, time, weather, last 20 beats).
     - **Route (b):** calls Cerebras qwen (reasoning none) for a text beat.
     - **Route (a), in parallel and only if the event is visually novel** (held object, parcel, uniform, unusual visitor): sends a 720p person crop to the same model with the same schema. Its line plays as a follow-up, or replaces the text beat if it arrives first.
     - Validates beats against the enum and sends them to the page.
  5. **Off-path:**
     - Local Qwen3-VL captions when the Mac is idle.
     - A nightly memory digest on the director's model.
     - An optional weekly long-form storyline on the chosen frontier writing model, text only, no images.
- **Local-only mode:** drop route (a) entirely. Beats then come from detections only, and the local captioner adds "what is it" detail 5–14 s later as an occasional aside. Nothing visual leaves the house.
- **Day-one benchmark (decides the reaction-path picks):**
  - 50 captured frames (720p crops) and 50 detection-JSON prompts.
  - Measure time to first token and total time on Cerebras qwen (with and without image), Cerebras gpt-oss-120b (low), Gemini 3.5 Flash-Lite (minimal thinking) and GPT-6 Luna (non-reasoning), from the home connection.
  - Keep the fastest that writes acceptable lines.
- **Build order:**
  1. USB webcam plus MediaPipe reflexes.
  2. Director with Cerebras text beats (route b).
  3. Image route (a) and the benchmark.
  4. go2rtc plus G100 for Placement B.
  5. Memory digest and idle storylets.

### Gaps
- End-to-end latency of every reaction-path option with an image attached, from a home connection, is unmeasured. This is the deciding number.
- Gemma 4 26B A4B's adequacy for household and doorstep captions has not been evaluated, and its image-token count on DeepInfra is an estimate.
- Whether Cerebras's no-retention statement explicitly covers images is not stated on its help page.
- Creative-writing leaderboards measure fiction quality, not short in-character quips. A blind test on your own character prompts remains the real evidence for the long-form pick.
- GPU contention between the Looking Glass multi-view render, MediaPipe and an optional local vision model on the M5 is untested.
