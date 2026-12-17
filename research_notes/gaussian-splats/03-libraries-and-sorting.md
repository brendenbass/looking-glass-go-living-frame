# Splat libraries for three.js, and sorting for many views

Written 03 Dec 2026, 14:52 EST. Repository facts read with `gh api` (public GitHub) at that time.

**Read in sources (GitHub, 3 Dec 2026):**
- **Spark** (sparkjsdev/spark, World Labs, MIT): v2.4.0 released 20 Oct 2026 (v2.3.1 1 Oct, v2.2.0 11 Sep, v2.1.0 18 May). Last push 3 Dec 2026. `package.json`: peer dependency `three >= 0.180.0`, so r184 qualifies. WebGL2 (works with WebGLRenderer, which the page uses). Docs `docs/docs/system-design.md`, `docs/docs/new-spark-renderer.md`:
  - one instanced draw call for all splats; merges with ordinary three.js geometry through the depth buffer;
  - sort: the GPU computes a distance per splat, it is read back to the CPU and bucket-sorted in a worker; **"The sort order lags the render by at least one frame"**;
  - level of detail (LoD) in Spark 2: a fixed splat budget, **default 1.5 M splats on desktop, 500 K on mobile** (`lodSplatCount`);
  - skeletal animation (`SplatSkinning`, dual quaternions), colour edits, and per-splat GPU programs (`dyno`) for procedural motion;
  - multi-viewport: each extra `SparkRenderer` is an independent viewpoint with its own sort.
- **Spark source, `src/SparkRenderer.ts`** (v2.4 line numbers): in a WebXR session Spark sorts once per frame from `renderer.xr.getCamera()` (the combined XR camera) and draws every view with that one order (L780-782). `sortRadial` defaults to true (distance from the eye); `false` sorts by depth along the view direction (L152-159). In XR, the synchronous "preUpdate" is turned off (`spark.preUpdate && !renderer.xr.isPresenting`), so the sort runs a frame late.
- **three.js r186** (24 Sep 2026) added its own splat renderer and loader (`GaussianSplatMesh`, `GaussianSplatPLYLoader`) "using TSL for WebGPU/WebGL" (release notes, #33950). TSL objects need the newer WebGPURenderer, not the WebGLRenderer the Looking Glass WebXR path uses; and the page is r184. Not a drop-in.
- **GaussianSplats3D** (mkkellogg): last release v0.4.7, 25 Jan 2025; last push Oct 2025. Effectively unmaintained.
- **gsplat.js** (Hugging Face): repo pushed Sep 2026, but no sign of active feature work found (not checked further).
- **PlayCanvas** engine and **SuperSplat** editor: very active (SuperSplat v3.10.1, 2 Dec 2026; `splat-transform` pushed 2 Dec 2026). PlayCanvas is its own engine, not three.js.
- **Spark Radix** (radiancefields.com, 29 Oct 2026): experimental WebGPU Spark renderer, 0.0.1. Not relevant to WebGL2 or the Go.

**My reasoning on "can neighbouring views share one sort?":**
- A Looking Glass draws its views with cameras slid sideways along a line, all facing the same way, each with a sheared (off-axis) frustum. Depth along the shared viewing direction is then the same in every view (sliding sideways does not change it). So **a depth sort (`sortRadial: false`) done once is exactly right for all 45 to 66 views.** A distance sort from the middle camera is very nearly right. Spark already does one sort per frame in a WebXR session.
- So sorting is not the cost that multiplies by 66. The drawing is: every splat is drawn, and blended, in every view.
- For filming frame by frame, the one-frame sort lag matters only when the camera or the splats move; a still splat set (a room, a prop) is unaffected. A trial would need to force the sort before each filmed frame.
