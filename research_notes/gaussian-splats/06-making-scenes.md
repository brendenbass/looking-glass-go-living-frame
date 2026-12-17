# Making scenes faster: capture, generation, cleaning (question D)

Written 03 Dec 2026, 14:57 EST. Nothing installed, no accounts, no paid calls.

**Read in sources:**
- **Capture on a phone, free:**
  - **Scaniverse** (Niantic Spatial), App Store listing read 3 Dec 2026 (version 5.2.10): free; "unlimited on-device Gaussian splat capture and processing" in the classic mode; cloud mode exports SPZ, PLY, GLB, FBX; needs an A12 iPhone or later; LiDAR not required. Paid plans add cloud processing and teams.
  - **Scantic** (radiancefields.com platform page, via search, 3 Dec 2026, not opened): free, trains on the iPhone, "a couple of minutes", exports PLY and SPZ.
  - Luma AI (the source of the Go's stock splats) and Polycam: not checked further.
- **Training on the Mac from photos or video, free:** **Brush** (ArthurBrussee/brush, Apache-2.0): last release v0.3.0, 14 Sep 2025, pushed 30 Nov 2026; builds for Apple Silicon. Others listed by radiancefields.com (LuluSplat, RadianceKit, ANNX Studio, msplat): not checked.
- **Generation:**
  - **Apple SHARP** (apple/ml-sharp, paper arXiv 2512.10685, Dec 2025): one photo to a splat "in less than a second on a standard GPU"; prediction runs on CPU, CUDA or Apple's MPS; output PLY. The splat is good for "nearby views", which suits a Looking Glass (its views span about 35 to 58 degrees; lfdocs keyconcepts/camera). **Model licence is research-only** ("Apple Machine Learning Research Model", `LICENSE_MODEL`). It needs a Python install and a model download, so it was not run.
  - **World Labs Marble** (docs.worldlabs.ai, search summary 3 Dec 2026): the free plan makes worlds but **cannot export them**; splat export (SPZ, PLY) from the  a month plan; commercial rights from about  a month. Paid, so out of bounds for a trial without the owner's yes.
  - **Microsoft TRELLIS.2** (MIT, pushed Jul 2026): image to 3D asset; not checked further (needs an NVIDIA GPU in its usual setup; not verified).
  - Meshy: paid, meshes not splats; not used.
- **Cleaning:** **SuperSplat** (playcanvas/supersplat, MIT), free, runs in the browser, v3.10.1 on 2 Dec 2026: inspect, crop, delete floaters, optimise, export. The README gives no figure for hand work.
- **Looking Glass's own advice** (blog "Capturing Real World Holograms for Looking Glass Displays", 19 Sep 2024): splats from Luma or Polycam with a phone; "might not always be as detailed" as NeRFs; higher-quality captures "can take quite a lot of processing power". No times or costs.

**My reasoning:**
- Capture and single-photo generation are now free and fast for **one still object**: minutes on a phone, or about a second per photo on the Mac. Cleaning a capture (crop to the object, remove floaters) is typically minutes of hand work in SuperSplat; I found no measured figure.
- What comes out is a still object with the light of the moment it was captured baked into its colours. This project's rule is that "light must make sense physically: from one direction, cast on surfaces" (LESSONS.md), and the weather changes the light every day. A captured object will not take the scene's sun, storm or night light, and splats do not cast or receive three.js shadows. Spark can tint splats (`SplatEdit`), which is not relighting.
- So capture or generation saves hand-modelling time for a still prop or a backdrop. It does nothing for animation, the cat, the weather effects, or the daily 19 minutes.
