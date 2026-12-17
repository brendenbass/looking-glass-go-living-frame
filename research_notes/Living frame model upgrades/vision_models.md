# Vision models for real-time person understanding on an Apple silicon MacBook (state as of 28 Nov 2026)

Labels used on numbers: **[maker-measured]** = measured and published by the model's maker or vendor; **[independent]** = measured by a third party (blog, forum, GitHub; lower confidence); **[claim]** = a statement with no method given; **[estimate]** = my own calculation or judgement; **[unverified]** = could not confirm in a primary source in this session. No M5 figures were found for any model; M4 is the closest Apple chip with published numbers.

## Q1. Current state of Google MediaPipe Tasks (version, newer models, WebGPU, limits on small people)

### Takeaway
1.2.3 is the current stable release (GitHub "Latest", npm `latest` tag). Nightly builds of 1.2.4 and 1.3.0 exist, with no published notes. No newer pose, hand, gesture, face or holistic models have been released since the "version 1" files. The 1.x releases are mostly GenAI and text work, C APIs and internal plumbing. Google's own BlazePose model card says people beyond 4 m are out of scope, and so are scenes with more than one person. Its detector also finds people through their faces. That puts the project's 2 to 4 m setup at the edge of what the model was built for. Google's new WebGPU route for the browser is LiteRT.js (July 2026), not MediaPipe Tasks.

### Cited Findings
**Versions**
- The GitHub release list shows v1.2.3 as "Latest" (11 Nov). Before it: v1.2.2 (3 Nov), v1.2.0 (28 Oct), v1.1.1 (14 Oct), v1.1.0 (7 Oct), v1.0.0 (28 Jul), v0.10.35 (28 Apr), v0.10.33 (23 Mar) and v0.10.32 (30 Jan). The page shows day and month only. — [MediaPipe GitHub releases](https://github.com/google-ai-edge/mediapipe/releases)
- npm metadata for `@mediapipe/tasks-vision`: dist-tag `latest` = **1.2.3**; `nightly` = 1.3.0-rc.20261122. Builds 1.2.4-rc.20261115 and 1.2.4-rc.20261116 are also published. The date stamps place the 1.x line in 2026. — [jsDelivr npm metadata](https://data.jsdelivr.com/v1/package/npm/@mediapipe/tasks-vision)
- Vision- and web-relevant release notes:
  - v1.1.0 exposed per-landmark presence scores on the Web Tasks API and fixed a HolisticLandmarker crash.
  - v1.2.0 runs face blendshapes on the CPU when the GPU delegate is used.
  - v1.2.2 removed non-SIMD WASM builds from the Tasks Web SDK.
  - v1.2.3 updated the web WASM files.
  - v0.10.33 added a FULL_RANGE face detection task and a Holistic Landmarker C API.
  - No new pose, hand, gesture, face or holistic model is announced in any of these releases. — [MediaPipe GitHub releases](https://github.com/google-ai-edge/mediapipe/releases)
- v1.0.0 (28 Jul) added models only for text (TextSummarizer, TextProofreader, EmbeddingGemma). It removed the macOS prebuilts and added WebGPU instance handling inside WebGpuService. — [v1.0.0 release notes](https://github.com/google-ai-edge/mediapipe/releases/tag/v1.0.0)

**Models**
- Pose Landmarker guide:
  - Three models (Lite, Full, Heavy). Each has a **224×224 detector input** and a **256×256 landmark input**, all float16.
  - 33 landmarks plus world coordinates.
  - `num_poses` defaults to 1.
  - Only one ("Latest") version of each model is listed.
  - Only the generic GPU delegate is mentioned, not WebGPU. — [Pose landmarker guide](https://developers.google.com/edge/mediapipe/solutions/vision/pose_landmarker)
- Holistic Landmarker is available on the web (`@mediapipe/tasks-vision`). It gives 553 landmarks: 33 pose, 478 face and 21 per hand. The page does not say how many people it handles. — [Holistic landmarker guide](https://developers.google.com/edge/mediapipe/solutions/vision/holistic_landmarker)
- Gesture Recognizer:
  - 7 built-in gestures plus "None": Closed_Fist, **Open_Palm**, Pointing_Up, Thumb_Down, Thumb_Up, Victory, ILoveYou.
  - The bundle input is 192×192 or 224×224, and `numHands` defaults to 1.
  - Whole-pipeline latency on a Pixel 6 is 16.76 ms on CPU and 20.87 ms on GPU [maker-measured].
  - In video mode it reuses hand boxes from the previous frame. — [Gesture recognizer guide](https://developers.google.com/edge/mediapipe/solutions/vision/gesture_recognizer)
- Face detector: the web examples load BlazeFace **short-range at 128×128**, which is "optimized for front-facing phone camera images at short range". Full-range and sparse full-range models (192×192) exist, but the page does not say whether they work on the web. No distances in metres are given. — [Face detector guide](https://developers.google.com/edge/mediapipe/solutions/vision/face_detector)

**BlazePose model card (dated 22 June 2021)**
- Sizes: Lite 3 MB, Full 6 MB, Heavy 26 MB.
- Speed on a Pixel 3 [maker-measured, 2021]: Lite about 44 FPS on CPU and 49 on GPU; Full about 18 and 40; Heavy about 4 and 19.
- Out-of-scope uses: "Multiple people in an image", "People too far away from the camera (e.g. further than 14 feet/4 meters)" and "Head is not visible".
- It "Tracks only one person on scene if multiple present" and is "sensitive to face position, scale and orientation in the input image".
- Accuracy on Google's own 1,400-image set, measured as PDJ (also called PCK@0.2): Lite 93.8, Full 96.6, Heavy 98.3 [maker-measured]. Two human annotators agreed at 97.5.
- Licence: Apache 2.0.
- Source: [BlazePose GHUM 3D model card (PDF)](https://developers.google.cn/static/ml-kit/images/vision/pose-detection/pose_model_card.pdf)

**How the BlazePose detector works**
- BlazePose's person detector is adapted from BlazeFace and uses the face as a stand-in for the whole person, on the assumption that "the head should be visible for our single-person use case".
- It predicts the mid-hip point, the radius of a circle around the body and a tilt angle.
- In video, the detector runs on the first frame only. Later regions come from the previous frame's landmarks. — [Google Research blog: BlazePose](https://research.google/blog/on-device-real-time-body-pose-tracking-with-mediapipe-blazepose/)

**WebGPU in the browser: LiteRT.js**
- LiteRT.js was announced on 9 July 2026. It offers WebGPU (through Google's ML Drift layer), WebNN (through Core ML on Apple) and XNNPACK on CPU.
- Google benchmarked it on a 2024 MacBook Pro with M4. Claims: "5-60x speedup" from GPU or NPU over CPU, and up to 3× faster than other web runtimes [claim].
- The post does not mention MediaPipe Tasks. — [Google Developers Blog: LiteRT.js](https://developers.googleblog.com/en/litertjs-googles-high-performance-web-ai-inference/); also [Virtualization Review, 16 Jul 2026](https://virtualizationreview.com/articles/2026/07/16/google-pushes-ai-inference-out-of-the-cloud-and-into-the-browser.aspx)
- A third-party write-up of a LiteRT.js BlazePose demo (`pose_landmark_full.tflite`) reports "about 8 ms" per run on WebGPU against "roughly 23 ms" on CPU (Wasm). The hardware is not named [independent, low confidence]. — [Better Stack guide](https://betterstack.com/community/guides/ai/litert-js-browser-ai/)

### Inferences
**Camera geometry [estimate]**
- A 120° horizontal field of view on 1280 px gives a focal length of about 640 / tan 60° ≈ 370 px. If the 120° is diagonal, it is about 425 px.
- A 1.7 m person is about 314 px tall at 2 m and 157 px at 4 m, which matches the project brief.
- A face (about 0.15 m) is about 28 px wide at 2 m and 14 px at 4 m.
- A palm (about 0.085 m) is about 16 px at 2 m and 8 px at 4 m. A whole hand (about 0.19 m) is about 35 px and 18 px.

**What each MediaPipe detector actually sees [estimate]**
- **Pose detector:** the whole 1280×720 frame is squeezed into 224×224 (scale 0.175). A person becomes about 27 to 55 px tall, and the face the detector keys on becomes about 2.5 to 5 px.
- **Face Landmarker:** its short-range detector works at 128×128 (scale 0.1), so faces become about 1.4 to 3 px. That is effectively undetectable at 2 to 4 m. The project's `onlyWhenNear` setting is consistent with this.
- **Gesture Recognizer:** its palm detector works at 192×192 (scale 0.15), so palms become about 1.2 to 2.4 px. Hands at 2 to 4 m will rarely be found on the full frame.
- **Landmark stages:** these run on crops taken at full resolution, so the 256×256 pose crop of a 150 to 300 px person is fine once the person is found. The detectors, not the landmark models, are the weak link at distance. This fits the model card's 4 m limit and the missed small waves.

**Consequences [estimate]**
- Switching Lite to Full or Heavy improves the landmark network (PDJ 93.8 → 96.6 → 98.3) but keeps the same 224×224 detector. It is unlikely to fix finding people at 3 to 4 m.
- Within MediaPipe, the main fix is to feed tasks a crop instead of the whole frame: a person box from another detector, or a box around the wrist for the hand tasks.
- On models, there is nothing newer from Google to move to. Staying on 1.2.3 costs nothing. The real choice is whether to add or swap in a different person-detection and pose stage.

### Gaps
- No public notes for the 1.2.4-rc or 1.3.0-rc nightlies, so it is unknown whether 1.3.0 brings new vision models.
- Google publishes no COCO AP, or AP by person size, for BlazePose. It reports PDJ on its own single-person dataset, so there is no like-for-like accuracy comparison with COCO-trained models.
- No official MediaPipe latency figures for Apple silicon or for Chrome on a Mac. The project's own 20 to 40 ms per Lite run on the M5 is the only M5 number.
- Not confirmed which face detector `face_landmarker.task` bundles. I assumed short-range [unverified].
- Google has not said whether Tasks Vision on the web will move to WebGPU or LiteRT.js.
- No GitHub issue specifically about small or far-away people was found.

## Q2. Newer open body-pose models: accuracy on small or distant people, multi-person, size and Apple silicon speed

### Takeaway
Current open models handle several people at once and score well on COCO. Examples: RTMO-l reaches 74.8 AP in one stage; RTMPose-m reaches 75.8 AP using a separate person detector; YOLO26-pose ranges from 57.2 AP (nano) to 71.6 AP (x).

COCO has no "small person" keypoint score. The relevant column for people 3 to 4 m away is AP-medium, and every model with a published breakdown loses 13 to 15 points there compared with large people (for example, RTMO-s scores 61.1 on medium people against 75.7 on large).

The only published Apple silicon speeds are from Ultralytics for its own YOLO26: on M4 with Core ML, nano detection takes about 1.8 to 6 ms, and YOLO26n detection takes 9.3 to 14 ms in Chrome with WebGPU. I found no Apple silicon figures for RTMPose, RTMO, RTMW, DWPose, ViTPose, DETRPose or Sapiens.

### Cited Findings
**How COCO measures size**
- COCO keypoint evaluation reports only "all", "medium" (mask area 32² to 96² px) and "large" (over 96² px). There is no small-person keypoint score. — [pycocotools cocoeval.py](https://raw.githubusercontent.com/cocodataset/cocoapi/master/PythonAPI/pycocotools/cocoeval.py)

**RTMO (one-stage, many people in one pass; arXiv Dec 2023, CVPR 2024)**

COCO test-dev results. Speed is measured on an NVIDIA V100; there are no Apple figures [maker-measured]. Source: [RTMO paper](https://arxiv.org/html/2312.07526v2)

| Model | Params | AP | AP medium | AP large | V100 ms |
|---|---|---|---|---|---|
| YOLO-Pose-s (2022) | 10.8M | 63.2 | 57.6 | 72.6 | 7.9 |
| YOLO-Pose-m | 29.3M | 68.6 | 63.4 | 77.1 | 12.5 |
| YOLO-Pose-l | 61.3M | 70.2 | 65.3 | 78.2 | 20.5 |
| RTMO-s | 9.9M | 66.9 | 61.1 | 75.7 | 8.9 |
| RTMO-m | 22.6M | 70.1 | 65.1 | 78.1 | 12.4 |
| RTMO-l | 44.8M | 71.6 | 66.8 | 79.1 | 19.1 |
| RTMO-l† (extra training data) | 44.8M | 73.3 | 68.3 | 81.1 | 19.1 |
| ED-Pose Swin-L | 218M | 72.7 | 67.6 | 80.0 | 265.6 |

- Also from the RTMO paper:
  - RTMO-l reaches 74.8 AP on COCO val2017, at 141 FPS on a V100.
  - Inference images are resized to 640.
  - ONNX Runtime on an Intel Xeon Gold CPU, using the faster two-scale head: RTMO-s 48.7 ms, RTMO-m 80.2 ms, RTMO-l 125.4 ms [maker-measured, Intel CPU]. — [RTMO paper](https://arxiv.org/html/2312.07526v2)
- A third-party Hugging Face repackaging lists COCO val AP for RTMO-t 57.4, RTMO-s 68.6, RTMO-m 72.6 and RTMO-l 74.8 (lower confidence). — [fastforks/rtmo on Hugging Face](https://huggingface.co/fastforks/rtmo)

**RTMPose (top-down: a person detector first, then pose on each person's crop; 2023)**

COCO, 256×192 input. Speeds are on non-Apple hardware [maker-measured]. Source: [MMPose RTMPose project](https://github.com/open-mmlab/mmpose/tree/main/projects/rtmpose)

| Model | AP | Params | GFLOPs | ONNX Runtime, Intel i7-11700 (ms) | Snapdragon 865 (ms) |
|---|---|---|---|---|---|
| RTMPose-t | 68.5 | 3.34M | 0.36 | 3.20 | 9.02 |
| RTMPose-s | 72.2 | 5.47M | 0.68 | 4.48 | 13.89 |
| RTMPose-m | 75.8 | 13.59M | 1.93 | 11.06 | 26.44 |
| RTMPose-l | 76.5 | 27.66M | 4.16 | 18.85 | 45.37 |

- At 384×288 input, RTMPose-m reaches 77.0 AP and RTMPose-l 77.3 AP.
- The paired RTMDet-nano person detector (320×320) scores 40.3 AP with 0.99M params and 0.31 GFLOPs, at 12.4 ms on the i7 with ONNX Runtime.
- ONNX downloads are provided. An MMDeploy Core ML export config exists, but there are no ready-made Core ML files.
- The latest dated entry on the page is December 2023. — [MMPose RTMPose project](https://github.com/open-mmlab/mmpose/tree/main/projects/rtmpose)

**RTMW and DWPose (whole body: 133 keypoints covering body, feet, face and hands)**
- RTMW, COCO-WholeBody AP by part (whole / body / face / hand):

  | Model | Input | Whole | Body | Face | Hand |
  |---|---|---|---|---|---|
  | RTMW-m | 256×192 | 58.0 | 67.6 | 78.3 | 49.1 |
  | RTMW-l | 256×192 | 66.2 | 74.3 | 83.4 | 59.8 |
  | RTMW-l | 384×288 | 70.1 | 76.1 | 88.4 | 66.3 |
  | RTMW-x | 384×288 | 70.2 | 76.3 | 88.4 | 66.4 |

  RTMW-l takes 35.3 ms on CPU (ONNX Runtime, CPU model not stated) at 256×192 and 47.6 ms at 384×288; it needs 7.9 and 17.7 GFLOPs. — [RTMW paper](https://arxiv.org/html/2407.08634v1)
- DWPose, COCO-WholeBody whole / hand AP: DWPose-t 48.5 / 35.7 (0.5 GFLOPs); DWPose-m 60.6 / 52.7 (2.2 GFLOPs); DWPose-l 63.1 / 56.6 (4.5 GFLOPs); DWPose-l at 384×288 66.5 / 62.1 (10.1 GFLOPs). Licence is Apache-2.0, and an ONNX branch is provided. — [DWPose GitHub](https://github.com/IDEA-Research/DWPose)

**YOLO26-pose (Ultralytics)**

COCO val2017, 640 input, end-to-end. The CPU timing uses ONNX on an unnamed CPU [maker-measured]. Source: [Ultralytics pose docs](https://docs.ultralytics.com/tasks/pose)

| Model | AP 50-95 | Params | GFLOPs | CPU ONNX (ms) | NVIDIA T4 TensorRT (ms) |
|---|---|---|---|---|---|
| YOLO26n-pose | 57.2 | 2.9M | 7.6 | 40.3 | 1.8 |
| YOLO26s-pose | 63.0 | 10.4M | 24.1 | 85.3 | 2.7 |
| YOLO26m-pose | 68.8 | 21.5M | 73.3 | 218.0 | 5.0 |
| YOLO26l-pose | 70.4 | 25.9M | 91.7 | 275.4 | 6.5 |
| YOLO26x-pose | 71.6 | 57.6M | 202.3 | 565.4 | 12.2 |

- Ultralytics claims up to +7.2 AP over YOLO11 on COCO pose, from a new RLE keypoint loss [claim].
- STAL label assignment "improves positive label coverage for small objects" (this applies to detection).
- A YAML for an extra small-object head (P2) is shipped, but no trained weights.
- The licence is AGPL-3.0 or a paid Enterprise licence.
- The docs link an "unreleased YOLO27 preview". — [Ultralytics YOLO26 docs](https://docs.ultralytics.com/models/yolo26/)
- No AP-medium breakdown for YOLO26-pose was found. — [YOLO26 paper search result](https://arxiv.org/abs/2606.03748)

**Apple silicon speeds, YOLO26 (all from Ultralytics) [maker-measured]**
- Apple M4, macOS 27.2, Core ML, 640 input, full Ultralytics pipeline, detection models (FP32 / FP16 / INT8):

  | Model | FP32 (ms) | FP16 (ms) | INT8 (ms) |
  |---|---|---|---|
  | YOLO26n | 21.0 | 6.0 | 6.0 |
  | YOLO26s | 50.0 | 7.9 | 7.6 |
  | YOLO26m | 127.6 | 14.3 | 11.3 |
  | YOLO26l | 187.7 | 17.2 | 13.5 |

- Apple M4, coremltools alone, YOLO26n, FP16: CPU only 9.6 ms; **CPU + Neural Engine 1.8 ms**; CPU + GPU 7.7 ms. FP32 gains nothing on the Neural Engine. A semantic-segmentation model was slower on the Neural Engine than on the CPU. — [Ultralytics Core ML docs](https://docs.ultralytics.com/integrations/coreml)
- iPhone 17 Pro, Core ML, INT8, 640 input: **YOLO26n-pose takes 11.9 ms on CPU and 5.4 ms with CPU + Neural Engine**. This is the only published Apple pose-model timing found, and it is on a phone chip, not M-series. — [Ultralytics Core ML docs](https://docs.ultralytics.com/integrations/coreml)
- In the browser: the `@ultralytics/yolo` package (v0.0.48) on Apple M4 with Chrome 153, FP32, 640 input. YOLO26n detection takes 9.3 ms on WebGPU with LiteRT.js and 14.0 ms with ONNX Runtime Web; on CPU, 24.2 ms and 38.5 ms. YOLO26x takes 151 ms and 176 ms on WebGPU. The package supports pose (no pose timing given), and its licence is AGPL-3.0 or Enterprise. — [Ultralytics web inference README](https://raw.githubusercontent.com/ultralytics/inference/main/web/README.md)

**Other newer models**
- **DETRPose (arXiv June 2025):** a transformer model with no post-processing step. DETRPose-S scores 67.0 COCO AP with 11.5M params, against 67.3 for YOLOv8-Pose-X and 67.2 for YOLO11-Pose-X. It runs in 2.39 ms on hardware the abstract does not name. DETRPose-X scores 75.1 on CrowdPose. Code: github.com/SebastianJanampa/DETRPose. The arXiv page shows CC BY 4.0, which may cover the paper rather than the code. — [DETRPose arXiv](https://arxiv.org/abs/2506.13027)
- **ER-Pose (arXiv March 2026):** a YOLO-style model with no bounding boxes. ER-Pose-n is +3.2 AP on COCO and +6.7 on CrowdPose over a YOLO-Pose baseline without pretraining, and +7.4 / +4.9 with pretraining. — [ER-Pose arXiv](https://arxiv.org/abs/2603.08681)
- **ViTPose:** ViTPose-S scores 73.8 AP and ViTPose-B 75.8 AP (256×192, MAE pretraining). ViTPose-B has 86M parameters. The ViTPose++ family spans about 20M to 1B parameters. — [ViTPose GitHub (mirror)](https://github.com/camenduru/ViTPose); [ViTPose++ paper](https://arxiv.org/html/2212.04246v3)
- **Sapiens (Meta, 2024):**
  - The smallest pose model (0.3B) predicts 308 keypoints from a 1024×768 input, with 0.336B parameters and **1.242 TFLOPs** per image.
  - The larger versions have 0.664B and 1.169B parameters.
  - The licence on Hugging Face is CC BY-NC 4.0 (non-commercial).
  - No speed figures were found. — [facebook/sapiens-pose-0.3b on Hugging Face](https://huggingface.co/facebook/sapiens-pose-0.3b-bfloat16); [Sapiens paper](https://www.arxiv.org/pdf/2408.12569)
- **Independent comparison:** a Croatian study (August 2026) compares OpenPose, YOLO, RTMO, RTMPose, Sapiens and MoveNet on video for accuracy, speed and hardware use under occlusion and crowding. Its results were not retrieved. — [hrcak.srce.hr](https://hrcak.srce.hr/en/350091)

**Core ML pitfalls (Apple Developer Forums, Feb to Mar 2026) [independent]**
- A poster measured a small Core ML model at 1.34 ms offline but 15.96 ms when run beside a live AVFoundation camera, on an M2 Max (cpuAndNeuralEngine), and said RTMPose and RTMW were affected too.
- An Apple engineer replied that the Neural Engine is a single shared resource, that AVCapture runs its own ML models on it, and that low use keeps it in a low-power state. — [Apple Developer Forums thread 817111](https://developer.apple.com/forums/thread/817111)
- ONNX Runtime's Core ML provider recommends devices with a Neural Engine but "does not guarantee the entire model to be executed using ANE only". — [ONNX Runtime Core ML provider docs](https://onnxruntime.ai/docs/execution-providers/CoreML-ExecutionProvider.html)

### Inferences
- **Mapping the project's people to COCO sizes [estimate].** At 3 to 4 m, a standing person (about 157 × 46 px box, mask roughly 4,000 to 7,000 px²) falls in COCO "medium". At 2 m (about 314 × 92 px) they fall in "large". AP-medium is therefore the best published proxy for the far half of the room. The 13 to 15 point medium-versus-large gap in the RTMO table shows how much accuracy every current model loses at distance.
- **Top-down versus one-stage at this distance [estimate].** No published head-to-head exists at this pixel size.
  - A detector plus RTMPose-s or -m on a crop keeps native pixels: a 157 to 314 px person maps into a 256×192 crop at roughly 1:1 or with slight upscaling.
  - One-stage models (RTMO, YOLO-pose) at the default 640 input halve the 1280-wide frame, so people become 78 to 157 px tall.
  - Running one-stage models at 960 or 1280 input avoids the halving, at roughly 2.3× to 4× the compute.
  - RTMDet-nano at 320 input sees people 39 to 78 px tall; YOLO26n detection at 640 sees 78 to 157 px. Both should be detectable sizes.
- **Expected speed on the M5 [estimate, unverified].**
  - YOLO26n-pose has 7.6 GFLOPs, against about 0.2 to 0.4 GFLOPs for a typical lite single-person landmark model. Ultralytics measured YOLO26n detection at about 6 ms through its full pipeline (1.8 ms raw) with FP16 Core ML on an M4, and YOLO26n-pose at 5.4 ms on an iPhone 17 Pro's Neural Engine. YOLO26n-pose on the M5's Neural Engine is therefore plausibly under 10 ms.
  - In Chrome with WebGPU, YOLO26n-pose plausibly takes 10 to 20 ms, given 9.3 to 14 ms for detection on M4.
  - Both are at or below the current 20 to 40 ms for MediaPipe Lite.
  - RTMPose-s on a crop is only 0.68 GFLOPs; with a detector, a few milliseconds per person on the Neural Engine is plausible, but no Apple measurement exists.
- **Fanless MacBook Air [estimate].** The project already runs a 60 FPS, 66-view render on the same GPU. Moving pose work to the Neural Engine, through Core ML in a native helper or WebNN, would keep the GPU free. WebGPU options in Chrome compete with the hologram for the GPU. Sustained throttling under combined load is a real risk that only a test on the machine can settle.
- **Sapiens** is not a real-time option on this machine. Its smallest model needs about 160× the per-frame compute of YOLO26n-pose (1,242 against 7.6 GFLOPs), and its licence is non-commercial.
- **ViTPose-B** gives similar AP to RTMPose-m at many more parameters (86M against 13.6M). Its main appeal is a ready Transformers.js port (see Q6).
- **Ultralytics AGPL-3.0 [estimate, not legal advice].** For a private home project not offered to others, AGPL obligations rarely bite. Publishing the project's code, or serving it to others over a network, would bring the copyleft terms into play.

### Gaps
- No AP-medium figures were found for YOLO26-pose, YOLO11-pose, top-down RTMPose, DETRPose or ER-Pose. Small-person keypoint AP does not exist on COCO.
- No M-series latency was found for any pose model. Ultralytics' M4 figures are for detection, and its pose figure is for an iPhone. No M5 figures exist for anything.
- The Croatian August 2026 comparison's numbers were not retrieved.
- The licences of RTMPose, RTMO and RTMW (MMPose, believed Apache-2.0) and of ViTPose were not verified in this session. The DETRPose code licence is unclear.
- The hardware behind Ultralytics' "CPU ONNX" column and behind DETRPose's 2.39 ms is not stated.

## Q3. Apple's Vision framework on macOS 26 (body, hand, face, person, attention)

### Takeaway
Vision is free with macOS and covers 2D body pose for several people (up to 19 points), 3D body pose (17 joints, one person), hand pose (21 points), face boxes with yaw, pitch and roll, face landmarks (65 or 76 points), and person segmentation (up to 4 separate people).

Apple's own guidance says a subject should ideally be at least a third of the image height. On a 720 px frame that is about 240 px, which people at roughly 2.6 m and beyond do not meet unless the image is cropped first.

WWDC25 announced a smaller, more accurate hand pose model, but the documentation still lists only "revision1". No published speed figures exist for M-series chips, and Apple does not document whether these requests run on the Neural Engine. Vision cannot run inside Chrome.

### Cited Findings
**2D body pose**
- Vision detects "up to 19 unique body points" and returns one observation per detected person. It has been available since iOS 14 and macOS 11.
- Setting a region of interest "generally results in more accurate pose estimation".
- Apple's accuracy advice: "The subject's height should ideally be at least a third of the overall image height". Flowing or robe-like clothing reduces accuracy, and dense crowds are "likely to produce inaccurate results". — [Apple: Detecting Human Body Poses in Images](https://developer.apple.com/tutorials/data/documentation/vision/detecting-human-body-poses-in-images.md)
- From WWDC20:
  - Body pose can "analyze many people at once".
  - People who are "bent over or upside down" do worse, as do people partly hidden behind one another and subjects near the image edges.
  - For action classifiers, running inference "only a few times per second should be OK".
  - Source: [WWDC20 session 10653](https://developer.apple.com/videos/play/wwdc2020/10653/)

**Hand pose**
- 21 landmarks per hand. `maximumHandCount` defaults to 2, and raising it adds latency.
- Hands near the image edges, hands pointing along the camera's line of sight and gloved hands are hard. The model "will sometimes detect feet as hands". — [WWDC20 session 10653](https://developer.apple.com/videos/play/wwdc2020/10653/)
- WWDC25: "Vision is replacing our model for hand pose detection with a smaller, modernized model… still detect 21 joints, but with improved accuracy, less memory usage, and less latency" [claim]. Joint positions differ from the old model, so trained classifiers should be retrained. — [WWDC25 session 272](https://developer.apple.com/videos/play/wwdc2025/272/)
- However, the Swift `DetectHumanHandPoseRequest.Revision` documentation lists only `revision1`. A developer forum thread from October 2025 asking where the new revision is has no answer. — [Apple docs: hand pose revisions](https://developer.apple.com/documentation/vision/detecthumanhandposerequest/revision-swift.enum.md); [Apple Developer Forums thread 803595](https://developer.apple.com/forums/thread/803595)

**3D body pose and person segmentation**
- 3D body pose (WWDC23):
  - 17 joints.
  - The first revision returns **one skeleton** for "the most prominent person", meaning the closest to the camera.
  - Positions are in metres relative to the centre of the hips.
  - `bodyHeight` uses a reference height of 1.8 m when no depth data is available, and depth data (`AVDepthData`) is used if present.
- Person instance segmentation gives **up to four** separate person masks plus a background mask. With more than four people, people "may" be missed or merged. — [WWDC23 session 111241](https://developer.apple.com/videos/play/wwdc2023/111241/)
- The Swift `DetectHumanBodyPose3DRequest` is available on macOS 15 and later, and uses `AVDepthData` "if the system allows it". — [Apple docs: DetectHumanBodyPose3DRequest](https://developer.apple.com/documentation/vision/detecthumanbodypose3drequest.md)

**Faces**
- Swift `FaceObservation` exposes `pitch`, `roll` and `yaw` angles, 2D landmarks and `captureQuality`. It is available on macOS 15 and later, and on watchOS 27. — [Apple docs: FaceObservation](https://developer.apple.com/documentation/vision/faceobservation.md)
- Face landmarks come as a 65-point or a 76-point set. — [Apple docs: VNRequestFaceLandmarksConstellation](https://developer.apple.com/documentation/vision/vnrequestfacelandmarksconstellation.md)

**New in 2025 and 2026**
- WWDC25 added document reading (`RecognizeDocumentsRequest`) and lens smudge detection. No body pose changes were announced. — [WWDC25 session 272](https://developer.apple.com/videos/play/wwdc2025/272/)
- WWDC26 (macOS 27):
  - A new tap-to-segment request and Vision on watchOS.
  - Foundation Models can call Vision as a tool.
  - A new **Core AI** framework "to run on-device models in your apps", alongside Core ML.
  - No new pose request was found. — [WWDC26 machine learning guide (via search summary)](https://developer.apple.com/wwdc26/guides/machine-learning/); [WWDC26 session 122 recap](https://developer.apple.com/videos/play/wwdc2026/122/)

**Speed and memory (anecdotes only)**
- About 40 ms per body pose request on an iPhone 11, which capped one developer at about 45 FPS [independent, about 2020-21]. The search summary did not say which of two threads this came from, so both are cited. — [Apple Developer Forums thread 679909](https://developer.apple.com/forums/thread/679909) or [thread 697585](https://developer.apple.com/forums/thread/697585)
- Memory rose by about 84 MB after using the hand pose request in a macOS app [independent]. — [Apple Developer Forums thread 665430](https://developer.apple.com/forums/thread/665430)

### Inferences
- **The one-third rule [estimate].** One third of 720 px is 240 px, so people at about 2.6 m or farther fall below Apple's ideal size. The documented workaround is the region of interest. Find people first, for example with a person-box request or a YOLO or RTMDet detector, then run body pose on each box. For hands at 8 to 35 px, a region of interest around the wrist would be needed, and nothing documents accuracy at that size.
- **Strengths for this project [estimate].** Several people at once, free, no model files to manage, likely Neural Engine use (Apple does not say), and 3D height and joint positions in metres for the nearest person.
- **Weaknesses [estimate].**
  - Only 19 body points, against BlazePose's 33, which include hand knuckle points.
  - 3D pose for one person only.
  - Apple publishes no benchmark (no COCO AP, no speed).
  - It is native-only. The Chrome page would need a small Swift helper that decodes the G100 stream, runs Vision and sends JSON to the page, for example over a localhost WebSocket. That is a real architecture change.
- **WWDC25 hand model [unverified].** On macOS 26.6 the improved hand model may already be used under the "revision1" label, but no documentation confirms it.

### Gaps
- No published speed for any Vision person request on any M-series chip, and no M5 data.
- Apple does not document which compute unit (Neural Engine, GPU or CPU) Vision's pose requests use.
- No documented minimum face, hand or body size beyond the one-third guideline.
- No documented limit on the number of people for 2D body pose or for face detection.
- I found no gaze or "looking at the camera" request in the Vision documentation I retrieved. Vision's attention-based saliency is, from general knowledge, about where a viewer would look in an image, not where the subject is looking [unverified].

## Q4. Hand tracking and wave or "hello" detection when hands are 10 to 25 px wide

### Takeaway
No retrieved source shows reliable finger-level hand landmarks at 10 to 25 px. Every hand detector found is built for close range (MediaPipe's palm detector at 192 px on the full frame; Apple's hand pose), and whole-body models score worst on hands: RTMW-l reaches 59.8 hand AP at 256×192 against 74.3 for the body.

Published approaches that suit waving at a distance:
- (a) Pose features using the wrist relative to the elbow and shoulder.
- (b) A pixel-motion signal in a small crop around the hand. One published robot system uses this for "only the fingertip moves while the wrist stays still".
- (c) Small skeleton-sequence classifiers that fuse body and hand streams, such as SocioGesture (about 1.3M parameters, code public).

### Cited Findings
**Hand accuracy in whole-body and hand models**
- Whole-body hand AP on COCO-WholeBody: RTMW-m 49.1, RTMW-l 59.8 and RTMW-x 61.0 at 256×192; RTMW-l 66.3 at 384×288. Hands are the weakest body part at both resolutions. — [RTMW paper](https://arxiv.org/html/2407.08634v1)
- DWPose hand AP runs from 35.7 (t) to 62.1 (l at 384×288). — [DWPose GitHub](https://github.com/IDEA-Research/DWPose)
- Hand-only RTMPose-m (alpha, 256×256) scores 81.5 PCK@0.2 on COCO-WholeBody-Hand. An RTMDet-nano hand detector scores 76.0 AP on OneHand10K. — [MMPose RTMPose project](https://github.com/open-mmlab/mmpose/tree/main/projects/rtmpose)
- MediaPipe's hand pipeline runs palm detection on the input image, then landmarks on the crop. The palm detector is published in 192×192 and 128×128 variants. No minimum hand size is documented. — [Hand landmarker guide](https://developers.google.com/edge/mediapipe/solutions/vision/hand_landmarker); [Luxonis palm detection model](https://models.luxonis.com/luxonis/mediapipe-palm-detection/9531aba9-ef45-4ad3-ae03-808387d61bf3)

**Published wave and gesture detectors**
- **World Robot Challenge 2020 Partner Robot:** to detect a person waving for an object, it uses the wrist and elbow keypoints, assuming the waving person raises the wrist above the elbow. — [arXiv 2207.10106](https://arxiv.org/pdf/2207.10106)
- **Hibikino-Musashi@Home 2025:**
  - A low-power, low-latency hand-waving detector built on MediaPipe skeleton points, normalised so that position does not matter.
  - It adds a **cropped fingertip region whose summed pixel values are an input**, which helps "when only the fingertip moves while the wrist stays still".
  - Classification is done by an echo state network.
  - It claims accuracy equivalent to deep-learning action recognition while cutting CPU time by about 15 s [claim]. No absolute accuracy, latency or distance figures are given. — [arXiv 2511.20180](https://arxiv.org/html/2511.20180v1)
- **SocioGesture (arXiv, September 2026):**
  - Pipeline: YOLO person detection, BoT-SORT tracking, then RTMW pose.
  - Each joint gets a 9-channel feature: position, confidence, velocity, bone vector and how it changes.
  - Body and hand streams are merged with cross-attention.
  - Results: 94.6% on NTU RGB+D with about 1.3M parameters. With hands fully masked it keeps 84.9%, against 31.8% for a standard model. In live trials gestures were recognised in over 97% of trials [maker-measured].
  - It runs at about 24 to 30 FPS on a robot; the hardware is not confirmed.
  - Waving is cited as a target social cue.
  - Code: github.com/openmind-org/sociogesture. — [SocioGesture on alphaXiv](https://www.alphaxiv.org/abs/2609.04545)
- **Other examples:** a calling-gesture method for crowded scenes finds candidate people with OpenPose, then zooms into their hands. — [NII repository thesis](https://sucra.repo.nii.ac.jp/record/19053/files/GD0001147.pdf). A University of Tartu thesis (SemuBot) detects waving from spatio-temporal relations among 17 body keypoints. — [Tartu thesis](https://dspace.ut.ee/bitstreams/3dd21a93-9fea-4123-a3d6-756214a17bde/download)
- **Apple:** Vision's hand pose plus `VNTrackObjectRequest` can follow hand location cheaply once a hand is found. — [WWDC20 session 10653](https://developer.apple.com/videos/play/wwdc2020/10653/)

### Inferences
- **Why the current method misses waves [estimate].** A wrist zig-zag test misses (1) small waves, where the wrist moves only a few pixels at 4 m (a 10 cm wrist movement is about 9 px), close to the landmark's jitter, and (2) hand-only waves, where the wrist barely moves at all.
- **Pose features that should be more robust (no published benchmark for this exact set) [estimate]:**
  - The angle of the forearm (elbow to wrist) and its rate of change, which is larger and steadier than the wrist's x position alone.
  - A "hand raised" gate: wrist above the elbow, or near or above the shoulder.
  - Normalising by shoulder width (35 to 70 px) so thresholds work at any distance.
  - An oscillation test over a 1 to 2 s window, counting zero crossings or using a small FFT.
  - At the current 12 runs a second, oscillations up to 6 Hz can be seen, and typical waves are believed to be slower (wave frequency not sourced).
- **Motion cue for hand-only waves [estimate].** In a box about one shoulder-width wide around the wrist, compute frame-difference energy or dense optical flow (Farneback or DIS in OpenCV, or a small WebGL shader) and look for left-right oscillation. This is the same idea as Hibikino's fingertip-pixel signal and works even when no hand landmarks are found.
- **Upscaling crops for the hand model [estimate].** Cropping around the pose wrist and upscaling to 192 or 224 px before running the MediaPipe Hand Landmarker or Gesture Recognizer removes the 0.15× downscale problem. With 10 to 25 px of real detail, an open palm versus a fist is plausible near 25 px and unreliable near 10 px.
- **Whole-body top-down model [estimate].** RTMW or DWPose on each person crop gives rough hand keypoints for everyone in one pass. Hand AP is weak, but it is good enough for hand position and orientation to feed a SocioGesture-style classifier.

### Gaps
- No published accuracy figures for hand landmarks against hand size in pixels, and none for Apple hand pose at distance.
- No published wave-detection benchmark at 2 to 4 m, and no source for typical human wave frequency.
- SocioGesture's held-out-subject accuracy and its edge hardware are not stated. Its licence was not checked.
- Hibikino-Musashi's detector has no released numbers and no confirmed code release.

## Q5. Head pose and gaze ("is this person facing or looking at the display") at distance

### Takeaway
At 2 to 4 m, faces are about 14 to 32 px wide in this camera, so the eyes are only a few pixels. Eye-based gaze models (L2CS-Net and similar) are trained on close, well-resolved faces and are not realistic here. What can be answered is whether the head or body is turned toward the display, using:
- head pose from upscaled face crops (6DRepNet, Apple `FaceObservation` yaw and pitch, MediaPipe face transform), or
- body keypoints (nose, eyes, ears, shoulders) from any COCO-17 pose model.

Gaze360 is the one gaze dataset that explicitly covers distance and heads seen from many angles.

### Cited Findings
- **L2CS-Net (ResNet-50):** 3.92° mean angular error on MPIIGaze; 10.41° on Gaze360 over the front 180°, and 9.02° on front-facing samples. — [L2CS-Net paper](https://arxiv.org/pdf/2203.03339)
- **Gaze360 (ICCV 2019):**
  - 238 subjects, indoors and outdoors, "a range of head poses and distances".
  - Captured with a 30-megapixel 360° camera, so faces have many pixels even at distance.
  - Covers gaze yaw up to about ±140°.
  - Its model uses several frames and outputs an uncertainty.
  - The paper licence is CC BY-NC-SA 4.0. — [Gaze360 paper](https://arxiv.org/pdf/1910.10088)
- **6DRepNet:**
  - Trained on 300W-LP: AFLW2000 mean error 3.97°, BIWI 3.47°.
  - It can be converted to a VGG-like network for faster inference.
  - Community variants on other backbones: ResNet-18, 43 MB, error 4.85°; ResNet-50, 91.3 MB, error 4.02° [independent].
  - Another paper reports 6.68° under a different protocol. — [6DRepNet on PyPI](https://pypi.org/project/sixdrepnet/); [6DRepNet paper](https://arxiv.org/pdf/2202.12555); [yakhyo head-pose blog](https://yakhyo.github.io/blog/2024/09/head-pose-estimation/); [MDPI Sensors 2026](https://www.mdpi.com/1424-8220/26/10/3266/htm)
- **Low-resolution mutual gaze:** a robotics paper estimates eye contact from low-resolution VGA video at 30 FPS without calibration, with 96% accuracy at 8° tolerance at **one metre**. — [core.ac.uk paper](https://core.ac.uk/download/211815065.pdf)
- **Apple Vision:** face observations include yaw, pitch and roll. — [Apple docs: FaceObservation](https://developer.apple.com/documentation/vision/faceobservation.md)
- **MediaPipe:** the face detector used by the web examples is short-range at 128×128. — [Face detector guide](https://developers.google.com/edge/mediapipe/solutions/vision/face_detector)

### Inferences
- **Feasibility at this distance [estimate].** At 14 to 32 px across the face, an eye is about 3 to 6 px wide, so eye-based gaze cannot be resolved. Even the 1 m low-resolution eye-contact result is well short of 2 to 4 m.
- **Facing from body keypoints [estimate].** Every candidate pose model outputs nose, eyes and ears with confidences. Both eyes and the nose visible, with ears at similar confidence, suggests the face is toward the camera; one ear missing suggests the head is turned. Combined with how square the shoulders are (shoulder width against hip width), this gives a usable facing signal at no extra cost. The camera's offset from the display can then be corrected with the existing yaw and pitch offset settings.
- **Head-pose models on crops [estimate].** 6DRepNet or Apple face yaw and pitch could run on face crops upscaled from about 20 px. All published accuracy figures are for well-resolved faces, so expect larger errors. As a check, these suit only people within about 2 m.
- **MediaPipe Face Landmarker [estimate].** On the full frame it effectively cannot find faces at this distance (see Q1). On an upscaled head crop taken from the pose keypoints it may give a usable head transform near 2 m.

### Gaps
- No published minimum face size, or accuracy against face pixel size, for 6DRepNet, L2CS-Net, MediaPipe face landmarks or Apple face pose.
- No Apple silicon speed figures for 6DRepNet or L2CS-Net.
- Licences of the L2CS-Net, 6DRepNet and Gaze360 model weights were not verified.
- I did not retrieve MediaPipe's documentation of the face landmarker's transformation-matrix output [unverified].

## Q6. Practical availability: licence, ready files, browser support

### Takeaway
For in-browser use, the realistic options are:
- MediaPipe (Apache-2.0, the current set-up).
- RTMPose, RTMO and DWPose ONNX files through ONNX Runtime Web or LiteRT.js (Apache-2.0 per DWPose; MMPose licence not re-verified).
- Ultralytics YOLO26-pose through its own browser package (AGPL-3.0 or paid).
- ViTPose through Transformers.js.

Apple Vision is free but native-only. Sapiens is non-commercial and far too heavy. Ready-made Core ML files exist mainly for Ultralytics models (exported by its tooling); for MMPose models there are only export configs.

### Cited Findings
| Candidate | Licence | Ready files | Runs in a browser? | Native Apple route |
|---|---|---|---|---|
| MediaPipe Tasks Vision 1.2.3 | Apache 2.0 for the BlazePose model card ([model card](https://developers.google.cn/static/ml-kit/images/vision/pose-detection/pose_model_card.pdf)) | `.task` bundles, "version 1" ([pose guide](https://developers.google.com/edge/mediapipe/solutions/vision/pose_landmarker)) | Yes; GPU delegate plus WASM. Non-SIMD WASM dropped in 1.2.2 ([releases](https://github.com/google-ai-edge/mediapipe/releases)) | macOS prebuilts removed in 1.0.0 ([v1.0.0](https://github.com/google-ai-edge/mediapipe/releases/tag/v1.0.0)) |
| RTMPose / RTMDet-nano / RTMW | Not verified in this session | ONNX downloads; Core ML export config but no files ([RTMPose project](https://github.com/open-mmlab/mmpose/tree/main/projects/rtmpose)) | Yes: a Harvard tool runs RTMPose-s + RTMDet-nano in ONNX Runtime Web (WASM) ([MMLA tool](https://mmla.gse.harvard.edu/tools/rtmpose/)) | ONNX Runtime with Core ML provider; Neural Engine use not guaranteed ([ORT docs](https://onnxruntime.ai/docs/execution-providers/CoreML-ExecutionProvider.html)); Core ML latency spike beside a live camera reported ([forum](https://developer.apple.com/forums/thread/817111)) |
| RTMO | Not verified in this session | Third-party ONNX repackaging on Hugging Face ([fastforks/rtmo](https://huggingface.co/fastforks/rtmo)) | Plausible via ONNX Runtime Web [estimate] | ONNX Runtime with Core ML provider [estimate] |
| DWPose | Apache-2.0 | ONNX branch ([DWPose](https://github.com/IDEA-Research/DWPose)); RTMW-x + YOLOX ONNX bundle for Core ML / CUDA providers ([SceneWorks/dwpose-onnx](https://huggingface.co/SceneWorks/dwpose-onnx)) | Plausible [estimate] | ONNX Runtime with Core ML provider |
| YOLO26-pose (also YOLOv8, YOLO11) | AGPL-3.0 or Enterprise ([YOLO26 docs](https://docs.ultralytics.com/models/yolo26/)) | Exports to Core ML, ONNX, LiteRT, Core AI ([pose docs](https://docs.ultralytics.com/tasks/pose)) | Yes: `@ultralytics/yolo` on WebGPU, falling back to WASM, with pose support ([web README](https://raw.githubusercontent.com/ultralytics/inference/main/web/README.md)); community YOLO26 WebGPU demo ([HF Space](https://huggingface.co/spaces/ipepe/YOLO26-WebGPU/blob/main/main.js)) | Core ML, with M4 and iPhone 17 Pro timings published ([Core ML docs](https://docs.ultralytics.com/integrations/coreml)) |
| ViTPose-B | Not verified | `onnx-community/vitpose-base-simple` ([HF](https://huggingface.co/onnx-community/vitpose-base-simple)) | Yes: Transformers.js v3.1+ with WebGPU ([HF post](https://huggingface.co/posts/Xenova/648607043613090)) | Not found |
| DETRPose | Arxiv page shows CC BY 4.0 (code licence unclear) ([arXiv](https://arxiv.org/abs/2506.13027)) | Code on GitHub | Not found | Not found |
| Sapiens | CC BY-NC 4.0 ([HF card](https://huggingface.co/facebook/sapiens-pose-0.3b-bfloat16)) | TorchScript, bfloat16 ([HF](https://huggingface.co/facebook/sapiens-pose-0.3b-torchscript)) | Impractical (1.24 TFLOPs) [estimate] | Impractical [estimate] |
| Apple Vision | Free with the OS; Apple platforms only | Built in | No | Swift/Obj-C; 3D body pose macOS 15+ ([docs](https://developer.apple.com/documentation/vision/detecthumanbodypose3drequest.md)) |
| L2CS-Net, 6DRepNet | Not verified | `sixdrepnet` on PyPI ([PyPI](https://pypi.org/project/sixdrepnet/)); L2CS-Net packaged by Luxonis ([Luxonis](https://models.luxonis.com/luxonis/l2cs-net/7051c9d2-78a4-420b-91a8-2d40ecf958dd)) | Plausible via ONNX [estimate] | Plausible via Core ML conversion [estimate] |
| SocioGesture (wave classifier) | Not verified | Code on GitHub ([alphaXiv](https://www.alphaxiv.org/abs/2609.04545)) | Small (about 1.3M params), so plausible [estimate] | Plausible [estimate] |

- LiteRT.js runs any `.tflite` model on WebGPU, WebNN or WASM, and can share tensors with TensorFlow.js. — [Google Developers Blog](https://developers.googleblog.com/en/litertjs-googles-high-performance-web-ai-inference/)
- Ultralytics' browser package can use LiteRT.js for `.tflite` exports. On M4 Chrome it measured LiteRT.js at 1.2 to 1.5× faster than ONNX Runtime Web on WebGPU [maker-measured]. — [Ultralytics web README](https://raw.githubusercontent.com/ultralytics/inference/main/web/README.md)
- Transformers.js documentation notes uneven WebGPU support across browsers (about 70% global in October 2024). Chrome on macOS supports it. — [Transformers.js WebGPU guide](https://huggingface.co/docs/transformers.js/guides/webgpu)

### Inferences
- **Three routes [estimate].**
  - **(A) Keep MediaPipe and add a crop stage.** Run a small person detector (RTMDet-nano or YOLO26n) in the page, and feed crops to MediaPipe Pose, Hand and Face, or add the wrist-crop motion cue for waves. This is the least disruptive option and keeps Apache-2.0 code.
  - **(B) Replace the pose stage in the browser.** Use RTMO-s/m or detector + RTMPose-s/m (ONNX through ONNX Runtime Web or LiteRT.js on WebGPU), or YOLO26n/s-pose. This gives several people at once and better medium-size accuracy. It costs some GPU time against the 60 FPS hologram and needs a test on the M5.
  - **(C) Add a native helper.** Run Core ML (YOLO26-pose, RTMPose) and/or Apple Vision on the Neural Engine, sending keypoints to the page. This frees the GPU and is likely fastest, but adds a process and a WebSocket link. It also needs care with the Neural Engine power state and sharing it with other models (see the forum thread).
- **Licensing [estimate].** For a private home project, AGPL (Ultralytics) is workable. If the project might ever be published or shared, the MMPose family (RTMPose, RTMO, RTMW, DWPose) and MediaPipe avoid copyleft questions. Sapiens' non-commercial licence and its compute cost both rule it out.

### Gaps
- No published browser timings were found for RTMPose, RTMO or DWPose on any Apple chip, and no Chrome pose-model timing on M5.
- MMPose and ViTPose licences were not re-verified in this session.
- Whether ONNX Runtime's Core ML provider runs RTMO or RTMPose fully on the Neural Engine, as opposed to falling back to CPU for some operations, is not documented.
- No ready-made Core ML file for RTMPose or RTMO was found on Hugging Face.
