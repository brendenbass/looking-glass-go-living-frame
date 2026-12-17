# Creating and animating two comic-strip characters (boy and tiger) for a three.js scene on a Looking Glass Go

Research date: 2026-11-26. Versions and dates are given where found. Package versions and repository activity dates were read live from the npm registry and the GitHub API on 2026-11-26. "Meshy library query" means a live query of Meshy's preset animation list through the owner's Meshy MCP server (`meshy_list_animations`, a free call) on 2026-11-26. Most of the comparison and review pages on AI 3D, rigging and video tools are run by vendors or resellers and are flagged as such.

## Approach A: flat 2D puppets on planes in 3D space (paper-diorama look)

### Takeaway
Of the 2D skeletal tools, only Spine ships an official runtime that draws its skeletons as real three.js meshes inside the scene (`spine-threejs`, current 4.3.13). It is actively maintained, but a human has to rig the character in the Spine Editor, a GUI app that needs a licence. Rive, Live2D, Lottie, DragonBones and video all reach three.js as a 2D canvas or video uploaded once per frame as a texture on a plane. That is cheap for the light field because the texture is shared by every view. On a Looking Glass, a flat character parallel to the screen does not "turn edge-on", because the view cameras are shifted sideways rather than rotated. It reads as a flat sheet sliding as one piece, with no volume inside it. The fixes are to split each character into several depth layers or to push the plane into low relief using a depth map.

### Cited Findings
**Spine (Esoteric Software)**
- `@esotericsoftware/spine-threejs` latest is 4.3.13 (published 2026-07-24). The spine-runtimes repo was last pushed 2026-11-26 and already has a `5.0` branch. — [npm](https://www.npmjs.com/package/@esotericsoftware/spine-threejs); [GitHub](https://github.com/EsotericSoftware/spine-runtimes)
- A December 2024 runtime update raised the minimum three.js from r141 to r162, was tested up to r171, kept the API free of breaking changes, and let users choose the three.js material used for Spine objects "to integrate skeletons more naturally into three.js scenes". — [Esoteric blog: spine-threejs runtime update](https://eu.esotericsoftware.com/blog/spine-threejs-runtime-update)
- Usage: build a `spine.SkeletonMesh` (a three.js object) from skeleton data and call `skeletonMesh.update(delta)` every frame. The three.js backend does **not** support two-colour tinting. It offers `SkeletonMesh.zOffset` to space attachments in depth and avoid z-fighting. — [spine-ts README](https://cdn.jsdelivr.net/npm/@esotericsoftware/spine-ts@4.2.13/README.md)
- Reported issues: with three.js's logarithmic depth buffer turned on, Spine skeletons render behind everything (reported on 4.1, no confirmed fix). One user on 4.2.58 found three.js lights had no visible effect on a SkeletonMesh. — [forum (log depth)](https://ru.esotericsoftware.com/forum/d/24739-threejs-logarithmicdepthbuffer-makes-animations-to-render-below-everything); [forum (lighting)](https://hi.esotericsoftware.com/forum/d/26699-threejs-において-skeletonmesh-に光と影を適用したい)
- Spine 4.3 (beta announced 2025-04-04; release post undated in the text I fetched) adds sliders, reworked transform constraints, volume-preserving squash and stretch in physics and IK, HTML/Web Components export, and physics inheritance settings in the three.js, Pixi and Phaser runtimes. "All official runtimes have been updated for 4.3." — [Spine 4.3 released](https://en.esotericsoftware.com/blog/Spine-4.3-released); [4.3 beta post](https://esotericsoftware.com/blog/The-4.3-beta-is-now-available)
- Pricing: Essential $69 (was $99) has no meshes or other advanced features and cannot save or export projects that use meshes or IK. Professional $379 (was $449) has everything. Enterprise ($2,499 plus $379 per user per year) is required at $500k+ annual revenue. An Editor licence is what permits integrating the runtimes. A free trial exists for Windows, Mac and Linux. — [Spine purchase page](https://esotericsoftware.com/spine-purchase)

**Rive**
- `@rive-app/webgl2` and `@rive-app/canvas` latest are 2.55.1 (2026-11-23). The rive-wasm repo (MIT) was pushed 2026-11-26. — [npm](https://www.npmjs.com/package/@rive-app/webgl2); [GitHub](https://github.com/rive-app/rive-wasm)
- Plans per seat per month: Free $0, Cadet $9, Voyager $32, Enterprise $120 (for companies above $10M revenue). Free exports play a Rive splash screen. Runtimes are MIT with no royalties or runtime fees. — [Rive pricing](https://rive.app/pricing)
- Rive's "GPU Canvas" (webgl2 2.42.0 and later, opt-in) lets Rive files render 3D and shader content inside Rive. It is the reverse direction from what this project needs, and a file binds to a single canvas. — [Rive GPU Canvas docs](https://rive.app/docs/runtimes/web/gpu-canvas)
- I found no official three.js integration. The usual route is to render Rive into a canvas or OffscreenCanvas, wrap it in a `THREE.CanvasTexture`, and set `needsUpdate` each frame. A proof-of-concept repo shows Rive on an OffscreenCanvas. — [three.js manual: canvas textures](https://threejs.org/manual/en/canvas-textures.html); [rive-offscreen-canvas](https://awesome.ecosyste.ms/projects/github.com%2Ffpapado%2Frive-offscreen-canvas); [Rive React GPU canvas note on useOffscreenRenderer](https://rive.app/docs/runtimes/react/gpu-canvas.md)

**Live2D Cubism and Inochi2D**
- Cubism Web Framework latest release is 5-r.5 (2026-04-02). — [GitHub CubismWebFramework](https://github.com/Live2D/CubismWebFramework)
- Licence: individuals and small-scale businesses are exempt from the SDK release licence and its fees (except for "Expandable Applications"). The licence only applies when content is released, not during development. "Web" counts as one platform. The small-business threshold is annual revenue under 10M JPY. The framework is under the Open Software License; Cubism Core is proprietary. — [Live2D SDK licence](https://www.live2d.com/en/sdk/license/); [framework licence copy](https://cdn.jsdelivr.net/npm/phaser3-rex-plugins@1.80.20/plugins/gameobjects/live2d/framework/LICENSE.md)
- The popular web wrapper `pixi-live2d-display` is stale: npm 0.4.0 dates from 2022-09-04 and the repo was last pushed 2024-08-20. It requires Pixi, not three.js. — [npm](https://www.npmjs.com/package/pixi-live2d-display); [GitHub](https://github.com/guansss/pixi-live2d-display)
- Open-source alternative Inochi2D: the Inochi Creator rigging app (BSD-2) was last pushed 2025-06-16. Its Rust reimplementation `inox2d` was pushed 2026-09-23. — [inochi-creator](https://github.com/Inochi2D/inochi-creator); [inox2d](https://github.com/Inochi2D/inox2d)

**DragonBones, Lottie, video**
- A third-party Pixi v8 port says Egret "seems to have abandoned DragonBones" years ago. The DragonBonesJS repo saw a push in January 2026 but is not actively developed by its owner. An unofficial three.js fork, `@flyskypie/dragonbones-threejs`, supported three 0.148. — [dragonbones-pixijs README](https://unpkg.com/dragonbones-pixijs@1.0.5/README.md); [npm fork](https://npmjs.com/package/@flyskypie/dragonbones-threejs); [GitHub](https://github.com/DragonBones/DragonBonesJS)
- three.js's `LottieLoader` turns Lottie JSON into a canvas texture, which then goes on a plane. It needs lottie-web (bodymovin) loaded alongside. lottie-web latest is 5.13.0 (2025-05-21). `@lottiefiles/dotlottie-web` is at 0.83.2 (2026-11-12). — [three.js LottieLoader docs](https://threejs.org/docs/pages/LottieLoader.html); [forum: loader returns canvas texture](https://discourse.threejs.org/t/how-to-load-a-lottie-json-file-and-play-animation-on-click/31148/2); [forum: needs bodymovin](https://discourse.threejs.org/t/lottieloader-js-error-needs-bodymovin/32807); npm registry
- Transparent video in browsers: VP9 WebM with alpha works in Chrome, Firefox and Edge. Safari needs HEVC-with-alpha (hvc1) and does not support VP9 alpha. Use `transparent: true` on the three.js material. — [Jake Archibald, 2024](https://jakearchibald.com/2024/video-with-transparency/); [three.js forum](https://discourse.threejs.org/t/transparency-for-webm-video-texture/17550)

**How flat content behaves on a Looking Glass**
- Looking Glass renders up to 100 discrete views over a view cone about 58° wide. — [How does Looking Glass work?](https://lfdocs.lookingglassfactory.com/keyconcepts/how-it-works)
- The cameras are offset (shifted frustums), not toed-in. For the Portrait, views run from −17.5° to +17.5° (35° total). Looking Glass's own analogy: a window grill at screen depth should be "drawn flat on the screen from all viewing angles, not rotated from the sides". — [Virtual Camera](https://lfdocs.lookingglassfactory.com/keyconcepts/camera)
- Content on the zero-parallax plane looks sharpest. "Anything drastically distant from the zero parallax plane will have more visual artifacts." Keep content behind the front glass. Use a textured backdrop rather than a black void, which makes subjects "feel disembodied". — [Scene Composition guidelines](https://lfdocs.lookingglassfactory.com/keyconcepts/3d-design-guidelines/scene-composition)
- The Looking Glass WebXR library does not work with orthographic cameras; a perspective camera is required. Its config exposes `depthiness`, `targetDiam` and `fovy`. — [WebXR docs](https://lfdocs.lookingglassfactory.com/software/creator-tools/webxr); [Spline page (ortho note)](https://lfdocs.lookingglassfactory.com/software/creator-tools/webxr/spline)
- Looking Glass's official RGBD format puts the colour image on the left and a grayscale depth map on the right. For video it recommends Owl3D with "temporal smoothing → high if you see wobbling in the depth". — [Convert any image](https://lfdocs.lookingglassfactory.com/community/convert-any-image-into-a-hologram); [Convert any video](https://lfdocs.lookingglassfactory.com/community/convert-any-video-into-a-hologram)
- Meshy "Relief" turns a single image into a one-sided bas-relief (GLB in metres or STL), plus a **16-bit grayscale depth map**. It has Low and High relief styles and is available through the API. Relief models cannot be rigged or animated (the API returns 403). — [Meshy Relief guide](https://docs.meshy.ai/en/webapp/guides/3d-model/relief); [Relief API](https://docs.meshy.ai/api/relief.md); [Meshy rigging API](https://docs.meshy.ai/api/rigging)
- Background from layered-display research (an analogy, not about this product): splitting a scene into depth layers approximates a light field, and "few layers with a large spacing in between the layers yields poor image quality". — [MIT multi-planar displays](https://cdfg.csail.mit.edu/pdf/journal/2013-ranieri-multi-planar-plenoptic-displays.pdf); [UBC Layered 3D supplement](https://www.cs.ubc.ca/labs/imager/tr/2011/Wetzstein_SIG2011_Layered3D/TomographicLightFieldSynthesis-Supplement.pdf)

### Inferences
- **Which tools render inside three.js:** only Spine (`SkeletonMesh`) does so officially. It produces real triangles per attachment, so each view sees true geometry, and `zOffset` or per-slot z placement can give a puppet several internal depth layers (head ahead of the body, near arm ahead of the torso, far arm behind). Live2D, Rive, Lottie, DragonBones and Inochi2D become a texture on a plane through their own canvas or WebGL context. That costs one upload per frame, after which all 40–100 views just sample it, so per-view cost is a single quad. This is cheap, but it forces each character to be one flat card unless you split it into several canvases.
- **The cardboard effect on this display:** because the views shift sideways rather than rotate, a plane parallel to the screen keeps its shape; it only moves sideways relative to the other layers. So per-view billboarding adds nothing for screen-parallel cards. It only matters if a card is turned (for example a character walking along the shelf in depth). What the eye notices is that the whole figure sits at one depth with no roundness. That suits a "paper theatre" aesthetic, but it looks cheap next to fully 3D props on the shelf.
- **Mitigations, from cheapest to richest:**
  1. Put the character near the zero-parallax plane, where it is sharpest and the lack of depth shows least.
  2. Split each puppet into 3–6 parallax layers about 2–10 mm apart in scene scale. Spine slots or separate Rive/Lottie canvases do this easily.
  3. Displace a subdivided plane with a soft "inflation" depth map. The map could come from Meshy Relief's 16-bit depth output, a blurred distance transform of the character's mask, or Depth Anything run on the drawing. The relief must be shallow and smooth, or the ink outlines will visibly tear and stretch at the depth edges in off-axis views.
- **Who does the work:** Spine gives the best hand-drawn quality per behaviour (meshes, IK, physics for the tiger's tail and stripes, squash and stretch). But a person has to cut the art into parts and rig and animate in the Spine Editor GUI. A coding agent can drive the runtime, state machine and crossfades (`AnimationState` mixing), but not the authoring. The same is true of Rive, Live2D, Inochi2D and Moho. Lottie can be generated by code, since it is JSON, but hand-generated Lottie character animation is impractical.
- **Licence cost:** Spine Professional at about $379 one-time is the realistic tier, because meshes and IK are Pro-only. Rive's free tier works, but exports show a splash screen unless you pay $9/month. Live2D is free for this hobby use.

### Gaps
- I could not confirm the exact Spine 4.3 release date (the post text had no date; the beta began 2025-04-04), or whether the Spine trial can export.
- I found no public example or write-up of Spine, Rive or Live2D characters on a Looking Glass specifically, and no Looking Glass guidance on 2D cut-outs or multi-layer parallax.
- I found no data on the true number of views the Looking Glass Go uses in the WebXR library (the docs say "up to 100" for the product line), and no Go-specific view-cone figure (58° is the general and Portrait figure).
- Whether Live2D's Cubism Web Framework can share three.js's WebGL context, rather than needing a separate canvas, was not verified.

## Approach B: 3D toon-shaded models that read as 2D comic art from every view

### Takeaway
This is the most automatable route with the owner's existing Meshy MCP. Smart-topology image-to-3D lands exactly in the 18–25k-triangle budget (`meshy-t2.5`, `target_polycount` 100–30,000). The pipeline is then auto-rig (biped with optional finger bones, or quadruped), Meshy's preset library plus text-to-motion, and up to 10 clips merged per GLB, ready for `AnimationMixer`. The two weak points are style fidelity (an ink-and-watercolour look needs shader work and probably hand-made face textures) and motion feel (library clips are realistic mocap, not cartoon timing). The tiger is awkward because Meshy's rig is biped *or* quadruped, and text-to-motion requires a biped. Facial animation is not covered by any auto-rigger found.

### Cited Findings
**three.js toon rendering and ink lines**
- three.js latest is r187 (0.187.0, 2026-10-30). — [npm](https://www.npmjs.com/package/three)
- `MeshToonMaterial.gradientMap` quantizes lighting into bands. You must set `minFilter` and `magFilter` to `NearestFilter` to keep the bands hard. — [three.js MeshToonMaterial docs](https://threejs.org/docs/pages/MeshToonMaterial.html)
- `OutlineEffect` (an inverted-hull outline addon) is WebGLRenderer-only. On WebGPURenderer, use `ToonOutlinePassNode`. Only objects with MeshToonMaterial or MeshToonNodeMaterial get the outline. A separate TSL `outline()` addon (OutlineNode) exists for post-process outlines. — [three.js OutlineEffect docs](https://threejs.org/docs/pages/OutlineEffect.html); [ToonOutlinePassNode docs](https://threejs.org/docs/pages/ToonOutlinePassNode.html); [OutlineNode docs](https://threejs.org/docs/pages/OutlineNode.html)
- Inverted-hull outlines are "easy and performant" (a solid-colour clone of the mesh rendered back-face out), but they leave gaps at hard edges and cannot draw interior lines. — [Babylon forum](https://forum.babylonjs.com/t/a-great-outline-thread-problem/58082?page=2); [Unreal forum](https://forums.unrealengine.com/t/best-way-to-fix-gaps-in-toon-outlines-when-using-inverted-hull-method/1319625)
- Maxime Heckel's Moebius-style pass (2024) runs a Sobel filter on separate depth and normal buffers (depth weighted about 25×). It wobbles lines by offsetting the Sobel sample UVs with hash, sin and cos noise of the fragment coordinates (frequency about 0.08), and does crosshatching with `mod` stripes on a period of 8 px in stepped luma bands. Cost: two extra scene renders (depth and normals) plus 9 taps per buffer per pixel. — [Maxime Heckel](https://blog.maximeheckel.com/posts/moebius-style-post-processing)
- Line boil and jitter: offset the line position or width with animated Perlin noise. — [Autodesk Maya toon tips](https://download.autodesk.com/us/Maya/2009help/files/Toon_shading_Tips_for_working_with_toon_shading.htm). Object-space watercolour research covers hand tremor, edge darkening, paper distortion and granulation. — [Eurographics paper](https://diglib.eg.org/bitstreams/eaf4ea20-95dc-4d5a-a691-76250a3b5967/download). Codrops published a three.js watercolour case study, "Susurrus" (2026-04-24); I could not fetch its text (HTTP 403). — [Codrops](https://tympanus.net/codrops/2026/04/24/susurrus-crafting-a-cozy-watercolor-world-with-three-js-and-shaders/)
- Guilty Gear Xrd (Arc System Works, GDC 2015), the reference for "3D that reads as 2D":
  - inverted-hull contour lines; interior lines need other techniques;
  - line and shading control stored in vertex normals, vertex colours and UVs rather than textures, with hand-edited normals so faces look flat;
  - no normal maps;
  - keyframe-only, limited ("on twos/threes") animation that imitates cel animation.

  Sources: [Motomura slides](https://www.ggxrd.com/Motomura_Junya_GuiltyGearXrd.pdf); [Famitsu](https://www.famitsu.com/news/201503/08073525.html); [GDC Vault](https://gdcvault.com/play/1022031/GuiltyGearXrd-s-Art-Style-The)

**AI 3D generation, late 2026**
- Meshy geometry models (docs as of 2026-11):

  | Model | Approx. faces | Credits (mesh) |
  |---|---|---|
  | `meshy-7.1` / `latest` | ~890k example | 20 |
  | `meshy-6` | ~679k | 20 |
  | `meshy-6-lite` | 30k (remeshed) | 5 |
  | **`meshy-t2.5` Smart Topology** | `target_polycount` 100–30,000, default 15,000 | 5 |
  | `meshy-t2` | 100–15,000, parts kept separate | 5 |

  Smart Topology outputs triangles only. Texture model `meshy-n1` is "best for stylized and low-poly game assets" (2K base colour only, reference-image driven). `lowpoly` retires 2026-10-30; `meshy-7` retires as a geometry model on 2026-12-31 but stays as a texture model. — [Meshy models docs](https://docs.meshy.ai/en/api/models)
- Meshy's own MCP guidance: for "a game character to rig and animate", use `meshy-t2.5` with `target_polycount` plus `meshy-n1`. A face-count budget means smart topology, "never a meshy-7.1 model remeshed down". Credits: image-to-3D with t2.5 is 5 (mesh only) or 15 (with texture); rig 5; animate 3 per action; text-to-motion 10 (prime) or 3 (swift); text-to-image and image-to-image cost 3–12 depending on model (nano-banana, nano-banana-2, nano-banana-pro, gpt-image-2 variants). Prices as of 2026-10-12. — [Meshy pricing docs](https://docs.meshy.ai/en/api/pricing) (as summarized in the Meshy MCP server's built-in guide)
- Meshy plans:

  | Plan | Price per month | Credits per month |
  |---|---|---|
  | Free | $0 | 100 (outputs CC BY 4.0, no API) |
  | Pro | $20 monthly or $12 yearly | 1,000 (API access starts here) |
  | Premium | $40 monthly or $20 yearly | 3,000 |

  A Black Friday offer runs 2026-11-23 to 2026-12-02. — [Meshy pricing](https://www.meshy.ai/pricing)
- Review roundups disagree, and several are vendor-run:
  - Meshy (7.1, Sept 2026) is called best for stylized characters [supavoxel](https://supavoxel.com/models)
  - Tripo P1 ranked first overall in a July 2026 test, with a low-poly mode [vitalify](https://www.vitalify.asia/en/blog/ai-image-to-3d-generators-comparison)
  - Hunyuan3D gave the "smoothest body" and is the strong open-source option [vitalify](https://www.vitalify.asia/en/blog/ai-image-to-3d-generators-comparison)
  - Rodin has the most geometric detail but weaker textures, and it "carves painted patterns into the surface as real relief" (bad for drawn stripes and ink lines) [imageto3dapp](https://www.imageto3dapp.com/blog/ai-image-to-3d-models-compared)
  - TRELLIS 2 is a base-mesh starting point [vitalify](https://www.vitalify.asia/en/blog/ai-image-to-3d-generators-comparison)
- Tripo P1 (model version P1-20260311) produces a clean low-poly mesh in about 10 s untextured or about 60 s textured. Official API price was not shown. Resellers charge about $0.28–$0.54 per model, and one reseller exposes a `rig` flag with Idle and Walk animations. — [Tripo developers](https://developers.tripo3d.com/en/models/p1); [Summer Engine](https://www.summerengine.com/models/tripo-p1); [PoYo](https://poyo.ai/en/models/tripo-p1-3d)
- Hunyuan3D 3.1: sources conflict on native quad output. Scenario recommends running results through Hunyuan PolyGen 1.5 for retopology. — [Scenario help](https://help.scenario.com/articles/5967392966-hunyuan-3d-models-the-essentials); [3D AI Studio](https://www.3daistudio.com/blog/rodin-2-5-vs-tripo-vs-hunyuan-3d-comparison)
- Open source: TRELLIS.2 (MIT, pushed 2026-07-10); Hunyuan3D-2.1 repo last pushed 2025-10-17. — [GitHub TRELLIS.2](https://github.com/microsoft/TRELLIS.2); [GitHub Hunyuan3D-2.1](https://github.com/Tencent-Hunyuan/Hunyuan3D-2.1)

**Auto-rigging**
- Meshy Rigging API:
  - supports humanoid bipeds and quadrupeds (`animation_type: quadruped`), on textured models only, up to 380k triangles, facing +Z;
  - default `meshyrig` skeleton has **24 bones**; Mixamo, UE5 Mannequin, Unity Humanoid and Rigify templates are also available;
  - `include_fingers` is optional, biped only, and stylized or mitten hands get fewer finger bones;
  - may add extra bones for hair or clothing; no face bones are mentioned;
  - output is FBX and GLB, plus walking and running clips (for quadrupeds these can come back empty).

  — [Meshy rigging docs](https://docs.meshy.ai/api/rigging)
- Meshy Animation API: each animation has a `rig_type` that must match the rig. Quadruped animations work on *any* quadruped rig "whatever animal the animation's category names". **Text-to-motion clips require a biped rig.** `action_ids` takes 1–10 IDs and returns **one GLB or FBX with a separate clip per action**. Frame rate can be set to 24, 25, 30 or 60. — [Meshy animation docs](https://docs.meshy.ai/api/animation)
- Independent-ish test (StraySpark, 2026-05-14, humanoid only, about 30k tris):

  | Tool | Time | Main findings |
  |---|---|---|
  | Tripo | ~3 min | over-smoothed shoulders, no facial joints, best with a stylized robot |
  | Meshy | ~8 min | hip pivots 5–15 cm off, non-standard spine and clavicle names |
  | AccuRig | ~10 min | free, cleanest weights, humanoid only, needs an A-pose |
  | Mixamo | ~12 min | free, dated mocap library |
  | Cascadeur | ~30 min per 2 s clip | not an auto-rigger |

  — [StraySpark](https://www.strayspark.studio/blog/ai-auto-rigging-showdown-2026-tripo-meshy-cascadeur-mixamo)
- Tripo is described as rigging quadrupeds and other body plans (several skeleton types, reportedly since February 2026). These are vendor or aggregator claims, and there was no independent quadruped benchmark. — [Tripo blog](https://www.tripo3d.ai/blog/quadruped-rigging-tools-compared); [Ludo comparison](https://ludo.ai/compare/best-ai-auto-rigging-tools)
- Mixamo is still online and free in 2026 but unmaintained. Login and download broke in June 2025, and there was about an hour's outage on 2026-07-24. Adobe has made no end-of-life statement. — [Adobe community](https://community.adobe.com/t5/mixamo-discussions/mixamo-is-not-end-of-life-it-s-broken-and-fixable/m-p/15379311); [isdown](https://isdown.app/status/adobe/incidents/628181-outage-in-mixamo); [Sorceress guide, May 2026](https://sorceress.games/blog/mixamo-alternative-auto-rig-3d-characters-in-the-browser)
- UniRig (VAST and Tsinghua, April 2025, MIT, repo pushed 2026-06-04) rigs in about 1–5 s, with demos that include animals. It **needs a CUDA GPU with at least 8 GB VRAM**. Puppeteer (August 2025, Apache-2.0, last pushed 2025-09-19) does rigging plus animation. A February 2026 paper notes both are designed for static assets. — [UniRig arXiv](https://arxiv.org/html/2504.12451); [UniRig GitHub](https://github.com/VAST-AI-Research/UniRig); [Puppeteer arXiv](https://arxiv.org/html/2508.10898v1); [arXiv 2602.12740](https://arxiv.org/pdf/2602.12740)

**Animation sources**
- Meshy library size is quoted as 500+ (marketing) and 600+ (web app guide). One Meshy page says quadrupeds "mainly get a walking animation", but this is contradicted by the live library below. — [Meshy animation library](https://www.meshy.ai/animation-library); [Meshy animate guide](https://docs.meshy.ai/en/webapp/guides/animate)
- Live Meshy library query (2026-11-26) against the behaviour list. Biped:

  | Search | Hits | Examples |
  |---|---|---|
  | "sit" | 34 (31 biped) | Chair Sit Idle, Sit Cross-legged on Floor, Sit and Doze Off, Stand Wave and Sit Down, Sit Finger Wag No, Angry to Tantrum Sit |
  | "wave" | 8 | Big Wave Hello, Wave One Hand |
  | "sleep" | 7 | Sleep on Desk, Sleep Normally, Cat-Sleep |
  | "talk" | 6 | Talk Passionately, Stand Talking Angry, Talk with Hands Open |
  | "angry" | 6 | Angry Stomp, Angry to Tantrum Sit |
  | "point" | 1 | a gun pose only |
  | "laugh", "read", "tiger" | 0 | — |

  Quadruped: "leopard" has 29 clips (idle ×2, sit, sit and look up, lie down, get up, walk ×2 plus strafes and backwards, run, jump start/loop/end, pounce ×2, roar start/loop/end, tail whip ×2, cower, death). "cat" has 7 (idle, sniff, run, act cute, sleep, walk, get up). Dog and fox clips also exist. — [Meshy animation library](https://www.meshy.ai/animation-library) (queried via the Meshy MCP `meshy_list_animations`)
- Meshy Text-to-Motion: `prime` (10 credits, FBX) or `swift` (3 credits, BVH); 2–10 s in 0.5 s steps; 400-character prompts; files kept for 3 days; apply to a Meshy-rigged character by passing `motion_task_id` to the Animation API. — [Meshy text-to-motion docs](https://docs.meshy.ai/api/text-to-motion)
- Other text-to-motion and video-to-motion leaders:
  - **Tencent HY-Motion 1.0** (Dec 2025): a billion-parameter flow-matching DiT, open weights, repo pushed 2026-11-13, licence unverified. [arXiv](https://arxiv.org/html/2512.23464); [GitHub](https://github.com/Tencent-Hunyuan/HY-Motion-1.0)
  - **NVIDIA Kimodo** (2026-03-16, v1.1 2026-04-10): open, Apache-2.0 code, checkpoints for SOMA, Unitree G1 and SMPL-X skeletons. [NYU RITS summary](https://rits.shanghai.nyu.edu/ai/nvidia-releases-kimodo-controllable-text-to-motion-for-characters-and-humanoid-robots/)
  - **Uthana** Text to Motion 3.0 and Video to Motion 2.1 (page updated 2026-07-09): automatic retargeting through a GraphQL API, billed per second of motion. [Uthana](https://uthana.com/product/text-to-motion)
  - **DeepMotion** SayMotion (text, REST API) and Animate 3D (video, FBX/BVH, needs cleanup, struggles with occlusion). [SayMotion API](https://deepmotion.com/saymotion-api); [Film Threat roundup](https://filmthreat.com/features/10-best-ai-tools-for-turning-video-into-3d-character-motion/)
  - **GVHMR** (open video-to-human-motion, repo pushed 2026-09-15). [GitHub](https://github.com/zju3dv/GVHMR)
  - Rokoko (a mocap vendor) argues that generative motion tools do not yet replace editable mocap. [Rokoko](https://www.rokoko.com/insights/will-generative-ai-replace-motion-capture-in-2026)

### Inferences
- **Pipeline a coding agent can run end to end with no GUI:**
  1. Generate an on-model turnaround or T-pose reference with Meshy's image-to-image (nano-banana-pro or gpt-image-2).
  2. Run `meshy_image_to_3d` with `meshy-t2.5`, `target_polycount` about 20,000, and `meshy-n1`.
  3. Run `meshy_rig` (biped, with `include_fingers`).
  4. Call `meshy_animate` with up to 10 `action_ids` per call, so two or three GLBs per character, plus `meshy_text_to_motion` (prime) for missing behaviours such as laugh, read, point and peek.
  5. Load all GLBs and pool their clips in one `AnimationMixer`. Clips from several GLBs can drive the same skinned mesh because the bone names match, so merging into one file is optional. Use `@gltf-transform` or headless Blender if a single file is wanted.

  The rough cost for two characters and about 20 behaviours each, with retries, is a few hundred credits, which fits within one Pro month (1,000 credits).
- **Fixing the previous failure:** the earlier 197k-triangle model is exactly what Meshy now warns against (dense 7.x geometry). Smart Topology hits the 18–25k target directly. Expect stylized hands to get fewer finger bones, and no face rig.
- **The tiger:** options are:
  - (a) rig it as a **biped** (to use the humanoid library and text-to-motion) and use "crawl, pounce on all fours" text prompts for four-legged moments;
  - (b) produce **two rigs of the same mesh**: a biped GLB for upright behaviours and a quadruped GLB for leopard and cat clips (idle, sit, lie down, sleep, walk, pounce, tail whip), swapping models during a "drop to all fours" transition hidden by a pose match or a quick dust-puff;
  - (c) use Tripo's multi-skeleton rigging (unverified).

  The tail gets no animation from biped clips; add procedural sine or spring motion on extra tail bones in three.js.
- **Child proportions** (big head, short limbs): auto-riggers trained on adult humanoids tend to misplace hips and shoulders, as the StraySpark hip-pivot finding suggests. Library mocap played on a short, big-headed body will look "adult-moving". Mitigations: scale the clips' root motion, and step the playback at 12 fps (Guilty Gear-style limited animation) so it reads as drawn.
- **Faces:** none of the auto-riggers found produce facial rigs. The most automatable options are:
  - texture-swapped faces (a face atlas of about 6–10 drawn expressions on a separate face material, switched by UV offset, which is simple and very "comic"), or
  - shape keys added by a headless Blender Python script (harder to make look drawn).

  Speech can use 2–3 mouth sprites.
- **Making it read as ink and watercolour on a light field:**
  - Inverted-hull outlines are real geometry, so they stay consistent across all views and add only one draw per mesh.
  - Post-process Sobel outlines are computed separately per view. Any wobble or boil noise keyed to screen coordinates will differ between neighbouring views and shimmer in the light field. Seed the noise in object or world space and in time, not per pixel.
  - Likewise, a screen-space paper texture would appear stuck to the glass, at the zero-parallax plane. A world-space or triplanar paper or watercolour wash on the characters and shelf is more convincing.
  - Avoid three.js's logarithmic depth buffer if you mix in Spine elements.
- **Rendering cost:** about 20k-triangle skinned characters × 2 × 48–100 views is only about 2–4M triangles per frame, which is fine on Apple Silicon. Draw calls and skinning repeat per view, though, so keep materials per character to one or two (one body plus one face, plus the hull), avoid per-view post-process passes where possible, and prefer the inverted hull or a single cheap edge pass on the whole quilt. This is an estimate, not benchmarked.

### Gaps
- No source tested Meshy, Tripo or Hunyuan3D on a newspaper-comic ink-and-watercolour reference (a flat-shaded drawing with heavy contour lines), nor on child proportions or a bipedal tiger.
- I did not verify Tripo's official API or rig pricing, or its quadruped quality independently.
- HY-Motion's licence and Kimodo's export formats (FBX or GLB) and retarget path to a Meshy or Mixamo skeleton were not verified.
- The "500+" versus "600+" Meshy library count could not be reconciled. My keyword queries do not cover the full library ("peek", "look", "idle" and "walk" were not queried).
- I had no three.js performance numbers for skinned meshes rendered through the Looking Glass WebXR polyfill on Apple Silicon.

## Approach C: AI-generated video clips (alpha video planes, or RGBD depth-displaced planes)

### Takeaway
Video models in late 2026 produce the most "hand-drawn-looking" motion for the least human effort per clip. The leaders are Kling 3/4, Seedance 2.x, Veo 3.1, Wan 3.0 and Google's Gemini Omni Flash; OpenAI's Sora app and API were discontinued in March 2026. But each clip is a baked single viewpoint, so the characters stay flat on the light field. Interactive branching only works if every clip starts and ends on a shared "hub" frame, using first/last-frame conditioning, and even then the endpoints are not pixel-identical. Line art tends to flicker or morph. Native RGBA video generation exists in open source (Wan-Alpha). Cost is roughly $0.05–$0.60 per second of video.

### Cited Findings
- **Leaders (rankings conflict):**
  - LLM Stats blind-vote arena (updated 2026-11-25): Kling v3 1934, Happy Horse 1.0 1816, Seedance 2.0 Fast 1747. [LLM Stats](https://llm-stats.com/leaderboards/best-ai-for-video-creation)
  - Artificial Analysis lists Wan 3.0 as the Elo leader (1175), with November 2026 entries for Gemini Omni Flash 1.2 and Seedance 2.5 Flash. [Artificial Analysis](https://artificialanalysis.ai/video/leaderboard/text-to-video)
  - VideoGen.io puts Gemini Omni Flash first, Seedance 2.5 second and Veo 3.1 sixth. [VideoGen.io](https://videogen.io/best-ai-video-models)
  - Kling 4.0 launched globally in October 2026 with native 30 s clips and 4K. [Wikipedia: Kling AI](https://en.wikipedia.org/wiki/Kling_AI)
- OpenAI announced on 2026-03-24 that it is discontinuing the Sora app and API. Disney then dropped its planned $1B investment. — [Axios](https://www.axios.com/2026/03/24/openai-discontinue-sora-video-app); [Neowin](https://www.neowin.net/news/openai-to-shut-down-sora-app-and-apis-as-it-shifts-focus-to-coding-ai/); [PC Gamer](https://www.pcgamer.com/software/ai/openai-discontinues-sora-video-generation-app-disney-pulls-out-of-usd1-billion-investment-deal)
- **Price per second:**
  - Veo 3.1: $0.40 at 720p and 1080p, $0.60 at 4K; Fast tier $0.10, $0.12 and $0.30; Lite tier $0.05 and $0.08 (as of 2026-09-11). [BenchLM](https://benchlm.ai/media-pricing/veo)
  - Kling 3.0: about $0.11/s at 720p officially (¥0.8/s); resellers quote $0.03–$0.14/s. [invideo, Aug 2026](https://invideo.io/blog/ai-video-model-pricing); [Atlas Cloud](https://www.atlascloud.ai/blog/guides/2026-ai-video-api-face-off-comparing-price-fidelity-and-api-documentation); [devtk](https://devtk.ai/en/blog/ai-video-generation-pricing-2026/)
- **Looping and branching:** put the same image in as both the start and end frame and prompt for motion that returns to that pose. Kling 3.0 and O3 (FLF2V), Veo 3.1 and some Wan variants (wan2.2-kf2v) accept first and last frames; `wan-3` is reportedly first-frame only; Luma Ray has a real loop option. Caveats: the endpoints "are not pixel-identical", and actions like leaving the frame do not reset. — [Artlist](https://www.artlist.io/blog/ai-video-transitions); [mer.vin, Sept 2026](https://mer.vin/2026/09/which-ai-video-models-actually-take-a-first-and-last-frame/); [Descript feedback](https://feedback.descript.com/feature-requests/p/issues-with-ai-generated-seamless-looping-video); [Magic Hour](https://magichour.ai/blog/how-to-make-seamless-ai-video-loops)
- **2D-style failure modes:** flicker, warped geometry, limbs that morph, and line weight that changes mid-clip; models "reinterpret line art rather than render it" by adding unintended shading. Mitigations: image conditioning, style LoRAs, explicit line and palette prompts. Kling claims 3.0 can lock appearance from multiple reference images (a vendor claim). — [Aireiter](https://aireiter.com/blog/sketch-to-video-ai-workflow); [LTX](https://ltx.io/blog/how-to-generate-2d-animation-with-ai-video-models); [Kling 2D](https://kling.ai/explore/2d_ai_video)
- **Native transparency:** Wan-Alpha (v1.0 on 2025-09-30, built on Wan2.1-14B, Apache-2.0 per the model card; the GitHub repo says MIT and was pushed 2026-10-20) jointly generates RGB and alpha. It runs in ComfyUI with an alpha VAE plus a LoRA. v2.0 and "Wan-Alpha++" add image-to-RGBA (checkpoints dated 2026-10-19). It is hosted on Replicate and Segmind with WebM or animated WebP output that keeps alpha. TransPixar is earlier work. — [Hugging Face Wan-Alpha](https://huggingface.co/htdong/Wan-Alpha); [arXiv 2509.24979](https://arxiv.org/html/2509.24979v3); [wan-alpha v2.0](https://huggingface.co/htdong/wan-alpha-v2.0); [ComfyUI tutorial](https://docs.comfy.org/tutorials/video/wan/wan-alpha); [GitHub](https://github.com/WeChatCV/Wan-Alpha); [TransPixar](https://arxiv.org/html/2501.03006v1)
- **Video Depth Anything** (CVPR 2025 highlight; Apache-2.0; repo last pushed 2025-10-07): Small, Base and Large models in relative and metric variants; a training-free streaming mode (2025-07-03) extended to metric models (2025-09-12); `run_streaming.py`. ByteDance's separate Depth Anything 3 added DA3-Streaming (2025-11-12). — [GitHub](https://github.com/DepthAnything/Video-Depth-Anything); [DA3 README](https://raw.githubusercontent.com/ByteDance-Seed/Depth-Anything-3/main/README.md)
- Looking Glass's own RGBD advice for converted video: side-by-side colour and depth, and high temporal smoothing if the depth wobbles. — [LG: convert any video](https://lfdocs.lookingglassfactory.com/community/convert-any-video-into-a-hologram)

### Inferences
- **On the display:** an alpha-video plane looks exactly like Approach A's flat card. RGBD displacement adds bas-relief volume, but monocular depth on flat-shaded cartoons is likely to be noisy and blobby. Off-axis views stretch pixels at depth discontinuities into a "rubber sheet" (an arm in front of the body smears into it). Keep the relief shallow, blur the depth map, and stay near the zero-parallax plane.
- **Background choice:** do *not* generate ink-outlined characters on a black background for keying, because the key will eat the black contour lines. Use green or magenta, or native RGBA (Wan-Alpha).
- **Runtime cost is low:** one video decode per clip per frame, shared by all views. Two concurrent VP9-alpha streams at about 512–1024 px should be fine in Chrome on Apple Silicon (not measured). RGBD needs a subdivided plane (for example 128×256 vertices) displaced in the vertex shader, which is cheap.
- **Branching without jumps:**
  1. Design a small state graph with one or two hub poses per character (standing idle, sitting idle).
  2. Generate each behaviour as a first-and-last-frame-equals-hub clip.
  3. Switch clips only at hub frames, which can be detected by frame index.
  4. Hide residual mismatch with a 2–4 frame crossfade or a cut on a fast action.

  Pixel crossfades between unrelated mid-action frames will ghost. Two characters interacting (arguing, pointing at each other) must be generated together in one clip, which multiplies the clip combinations.
- **Effort and cost:** 2 characters × about 20 behaviours × about 3 attempts × 5 s ≈ 600 s of generated video. That is about $66 at Kling's ~$0.11/s or about $240 at Veo 3.1's $0.40/s, plus matting and depth processing. Consistency across 40+ clips is the main risk; using the same reference images and the same hub frame helps. A coding agent can automate API calls, ffmpeg conversion to VP9-alpha, VDA runs and the state machine, but a human must judge and reject clips.

### Gaps
- No source measured how well Video Depth Anything handles flat-coloured, ink-outlined cartoon footage, and I found no Looking Glass guidance on RGBD cartoon content.
- Wan-Alpha VRAM needs and Apple Silicon feasibility (MPS) were not verified; it may need a cloud GPU or a hosted API.
- Official Kling 4.0 and Seedance 2.5 API pricing, and whether they accept first/last-frame inputs, were not verified.

## Approach D: AI sprite sheets and automated 2D rigging (agent-drivable or not)

### Takeaway
Image models (Nano Banana Pro / Nano Banana 2, GPT Image 2, all reachable through Meshy's image endpoints) can make on-model expression sheets and short sprite sequences. Frame-to-frame consistency for walk cycles is still the weak point, and no benchmark exists. The automated 2D riggers are a poor fit:
- Meta's Animated Drawings is open source and runs headless, but it was **archived 2025-09-03** and only outputs MP4 or GIF, not a reusable rig.
- Adobe Character Animator has **no** scripting or API.
- Moho can render from the command line and has Lua scripting, but rigging is GUI work.

Sprites run cheaply on the light field but look as flat as Approach A.

### Cited Findings
- **Animated Drawings** (Meta, MIT, about 12.8k stars):
  - detects, segments, pose-estimates and rigs a drawn human figure, then retargets BVH motion;
  - needs Python 3.8.13 (conda) and TorchServe via Docker (16 GB RAM suggested) or a macOS-only local script;
  - Apple Silicon needs an `osx-arm64` conda setting;
  - runs headless with `USE_MESA: True`;
  - outputs an interactive window, `video.mp4` or a transparent `video.gif`, with no documented rig or mesh export;
  - has four-legged and six-armed examples, but non-human skeletons must be hand-specified in config;
  - archived and read-only since 2025-09-03.

  — [GitHub](https://github.com/facebookresearch/AnimatedDrawings)
- **Adobe Character Animator:** community threads from 2023–2026 say it has no external scripting, ExtendScript or REST API. — [Adobe feature request](https://community.adobe.com/feature-requests-572/i-want-to-create-scripts-to-character-animator-is-it-possible-1428430); [REST API question](https://community.adobe.com/questions-571/does-character-animator-provide-rest-api-254111)
- **Moho:** has a command-line render mode (no built-in network rendering). Its Lua 5.4 API (Moho 14) controls layers, vectors and bones, but scripts only run inside the app. — [Lost Marble forum](https://www.lostmarble.com/forum/viewtopic.php?p=213392); [render-farm thread](https://lostmarble.com/forum/viewtopic.php?p=22890); [mohoscripting.com](https://mohoscripting.com/)
- **Sprite-sheet generation:**
  - the key problem is that every frame must be the same character through one continuous action, and output needs frame prep and a playback check [Geek Vibes Nation](https://geekvibesnation.com/nano-banana-pro-sprite-sheets-make-the-walk-cycle-work/);
  - prompt recipes cover frame count, layout, transparent background and consistent proportions [Rosebud](https://rosebud.ai/blog/how-to-create-a-sprite-sheet-with-ai-using-google-gemini-and-nano-banana-easy-guide);
  - ComfyUI templates use Nano Banana Pro or NB2 for idle, walk and jump sheets [Comfy](https://comfy.org/workflows/use-cases/sprite-sheet-generator/);
  - QA checklist: loop seam, duplicate frames, identity drift [DEV](https://dev.to/grace_lungu_bae72c2681d25/sprite-pipeline-playbook-1-from-one-reference-to-a-usable-character-pack-34p7);
  - an open-source sprite-sheet-creator lets you pick Nano Banana Pro [README](https://raw.githubusercontent.com/blendi-remade/sprite-sheet-creator/master/README.md);
  - no benchmark of frame consistency exists.
- Meshy's MCP exposes text-to-image and image-to-image with nano-banana, nano-banana-2 (and 2-lite, 2-1), nano-banana-pro and gpt-image-2 variants at 3–12 credits per image. — [Meshy pricing docs](https://docs.meshy.ai/en/api/pricing) (as listed in the Meshy MCP guide, 2026-10-12)
- **Sketch-to-3D research:**
  - **Monster Mash** (Google, Apache-2.0, repo pushed 2026-03-11) inflates 2D sketch outlines into 3D and animates them with an as-rigid-as-possible layered deformation (ARAP-L); an older review says export was OBJ frames only. [Google Research blog](https://research.google/blog/monster-mash-a-sketch-based-tool-for-casual-3d-modeling-and-animation/); [GitHub](https://github.com/google/monster-mash); [GameFromScratch](https://gamefromscratch.com/monster-mash-sketch-based-modelling-and-animation/)
  - **DrawingSpinUp** (arXiv, Sept 2024) reconstructs 3D from one character drawing, retargets 3D motion, and handles ink by removing contour lines before reconstruction and re-rendering them afterward. [arXiv 2409.08615](https://arxiv.org/abs/2409.08615)

### Inferences
- **What an agent can drive headlessly:** image-model APIs (sprites and expression sheets), Animated Drawings (Python CLI, but archived, Python 3.8 and Docker TorchServe, so it is brittle on a 2026 Mac), Moho's command-line render of an existing rigged file, ffmpeg and texture-atlas packing. It cannot drive rig authoring in Character Animator, Cartoon Animator, Moho, Spine, Live2D or Rive.
- **Animated Drawings fit:** its BVH retargeting produces the wobbly "kid's drawing come alive" look, not the polished look of a newspaper strip. Its output is pre-rendered video, so in practice it is a variant of Approach C.
- **Best use of sprite sheets:** reserve them for short, limited-animation pieces where a few drawn poses are enough: faces and expressions, a "laugh" with 3–4 frames, the tiger's tail flick, sound-effect lettering. They are poor for walk cycles across the shelf. In three.js a sprite atlas is just a texture with animated UV offsets on a plane, which is the cheapest per-view option of all.

### Gaps
- Cartoon Animator 5 scripting and automation: nothing found.
- I found no 2026 maintained fork of Animated Drawings and no verified install on current macOS or Python.
- Whether Spine's command-line interface can do anything beyond export and texture packing (it cannot author rigs) was not checked.

## Comparison and hybrids: best result per hour, most automatable, best-looking on a small light-field display

### Takeaway
- **Most automatable (no GUI):** Approach B through the Meshy MCP.
- **Best "authentic comic" look per behaviour:** Approach A with Spine, but it needs many hours of human rigging and animation.
- **Least human effort for a few hero moments:** Approach C, but it scales and branches poorly.
- **Best on the light field:** B, because only real geometry gives parallax and volume inside the figure. Its 2D read comes from toon ramps, world-space ink and texture-drawn faces.

Hybrids are well established in games and research: 3D under a 2D veneer (Guilty Gear Xrd), inflated sketches (Monster Mash, DrawingSpinUp) and bas-relief from images (Meshy Relief). I found no example of a hybrid aimed at a lenticular display.

### Cited Findings
- Flat content parallel to the screen does not rotate across Looking Glass views (shifted cameras); depth beyond the zero-parallax plane adds artifacts; a backdrop gives presence. — [LG Virtual Camera](https://lfdocs.lookingglassfactory.com/keyconcepts/camera); [LG Scene Composition](https://lfdocs.lookingglassfactory.com/keyconcepts/3d-design-guidelines/scene-composition)
- Meshy's full automatic chain (smart-topology mesh → rig → up to 10 clips per GLB → text-to-motion), with explicit polycount control and published per-step credit costs. — [Meshy models](https://docs.meshy.ai/en/api/models); [Meshy animation](https://docs.meshy.ai/api/animation); [Meshy rigging](https://docs.meshy.ai/api/rigging)
- 3D-as-2D production technique (hand-tuned normals, vertex-colour line control, limited keyframe animation). — [Guilty Gear Xrd slides](https://www.ggxrd.com/Motomura_Junya_GuiltyGearXrd.pdf); [Famitsu](https://www.famitsu.com/news/201503/08073525.html)
- Inflation and relief hybrids: Monster Mash; DrawingSpinUp's removal-then-restoration of contour lines; Meshy Relief's 16-bit depth map, which cannot be rigged. — [Monster Mash](https://research.google/blog/monster-mash-a-sketch-based-tool-for-casual-3d-modeling-and-animation/); [DrawingSpinUp](https://arxiv.org/abs/2409.08615); [Meshy Relief](https://docs.meshy.ai/en/webapp/guides/3d-model/relief)
- A hand-authored 2D rig requires the GUI. Adobe Character Animator has no scripting; Moho scripts run only inside the app. — [Adobe](https://community.adobe.com/feature-requests-572/i-want-to-create-scripts-to-character-animator-is-it-possible-1428430); [Lost Marble](https://www.lostmarble.com/forum/viewtopic.php?p=213392)

### Inferences
Rough scorecard for two characters and 10–20 behaviours. These are my estimates, not benchmarks.

| Approach | Human hours (non-animator) | Agent automation | Look on a 6" light field | Runtime cost per view | Main risk |
|---|---|---|---|---|---|
| A. Spine puppets in three.js | 30–80+ (cutting art, rigging, 20 animations in the GUI) | Low for authoring, high for runtime and state machine | Crisp paper diorama, no volume; multi-layer z fixes some of it | Very low (2D meshes) | Owner is not an animator |
| A′. Rive / Live2D / Lottie → CanvasTexture | Similar to Spine | Low | Flat card | Lowest (one texture) | Same, plus a texture upload per frame |
| B. Meshy t2.5 toon 3D + library and text-to-motion | 3–10 (picking clips, judging, face art) | **High** (MCP end to end) | **Best depth and parallax**; 2D read depends on shader and faces | Moderate (skinning and draws × views) | Off-model shape from the image-to-3D step; mocap motion feel; tiger biped/quadruped split |
| C. AI video, alpha or RGBD | 5–15 (prompting, rejecting, matting) | Medium-high (API, ffmpeg, VDA) | Flat, or relief with smearing | Very low (one decode) | Inconsistency across clips; hub-pose branching; flicker |
| D. Sprites / Animated Drawings | 5–20 | Medium | Flat | Lowest | Frame consistency; Animated Drawings archived |

- **Recommended hybrid:** B for bodies and motion, plus D for faces and effects, plus world-space "ink" rendering.
  - Generate meshes with `meshy-t2.5` (about 20k tris) and `meshy-n1` from an on-model reference.
  - Flatten the shading to a two- or three-band `gradientMap` with a warm watercolour palette.
  - Add an inverted-hull outline, slightly varied in width via vertex colour or noise in object space.
  - Put drawn expression sprites on a face-plane or face-UV atlas.
  - Play clips stepped at 12 fps.
  - Optionally squash the character's depth (scale z to about 0.4–0.6 relative to x and y). That yields a "low-relief" puppet: it keeps parallax but stays mostly front-facing and drawn-looking. It is the 3D equivalent of "flat ink art on inflated geometry", and it keeps all content close to the zero-parallax plane, which the Looking Glass guidelines favour.
- **Alternative hybrid for the strongest drawn look:** use a Spine puppet with art cut by an image model, place slots at 3–5 depth layers, and add low-relief displacement per part. It looks great, but it depends on hand rigging.
- **Approach C is best kept for a few non-interactive "hero" vignettes** (for example a sledding or wagon-ride gag played on a backdrop panel), not the behaviour library.

### Gaps
- I found no published project showing toon-shaded 3D, Spine or RGBD cartoon characters on a Looking Glass Go with a side-by-side quality comparison.
- The scorecard's hour estimates are judgment calls, with no measured user studies.

## Speech bubbles and hand-lettered text in three.js, and legibility on a small light-field display

### Takeaway
Use `troika-three-text` (SDF text generated at runtime, MIT, version 0.54.0 released 2026-11-25) with a comic-lettering .ttf, .otf or .woff font on a bubble mesh, or bake bubbles into canvas textures. Keep the bubbles on or very near the zero-parallax plane and in front of the characters, because text away from that plane blurs and doubles on a lenticular display.

### Cited Findings
- `troika-three-text` 0.54.0 was published 2026-11-25; the troika repo (MIT) was pushed 2026-11-25. — [npm](https://www.npmjs.com/package/troika-three-text); [GitHub](https://github.com/protectwise/troika)
- Fonts load by URL in .ttf, .otf or .woff format (**not .woff2**). It parses fonts and generates the SDF glyph atlas on the fly. `preloadFont` with a character list avoids a first-display stall. Only one font per Text instance. It "patches" any three.js material (lighting, fog and so on). — [troika README](https://cdn.jsdelivr.net/npm/troika-three-text@0.52.4/README.md); [troika docs](https://protectwise.github.io/troika/troika-3d/text)
- three.js `CanvasTexture` is the alternative: draw text and the bubble with the 2D canvas API and set `needsUpdate`. — [three.js manual](https://threejs.org/manual/en/canvas-textures.html)
- On a Looking Glass, content on the zero-parallax plane is sharpest; content far from it gets more artifacts; content should stay behind the front glass except briefly. — [LG Scene Composition](https://lfdocs.lookingglassfactory.com/keyconcepts/3d-design-guidelines/scene-composition)

### Inferences
- **Bubble construction:** draw the bubble as a white rounded or elliptical `ShapeGeometry` with a black inverted-hull or stroke outline and a tail triangle pointing at the speaker. Size it from troika's `textRenderInfo.blockBounds` after sync. Pop it in with a short scale-and-overshoot tween.
- **Legibility:** the Go's 6" portrait panel spreads 1440×2560 pixels across dozens of views, so effective per-view resolution is far lower than the panel's. Use large, bold, all-caps comic lettering (traditional for newspaper strips), keep messages to a few words per bubble, use high contrast (black on white), and avoid thin strokes and small serifs. SDF text stays sharp at any scale, but the lenticular blur away from the zero-parallax plane does not. Render bubbles at the zero-parallax plane even when the speaker stands deeper; the tail can bridge the depth gap.
- **Font choice:** a hand-lettered comic font (open-licence options exist on Google Fonts; the specific licence must be checked) or a custom font made from scanned lettering. For "SFX" lettering such as onomatopoeia, use a canvas texture or a second troika instance, since troika allows one font per instance.

### Gaps
- I found no Looking Glass guidance on minimum legible text size or on effective resolution per view for the Go.
- I did not verify specific comic-lettering font licences or measure troika's performance cost across many views.

## Asking AI generators for named copyrighted characters, and private fan art

### Takeaway
Major image and video generators increasingly block or water down prompts that name protected characters, especially after rights-holder pressure (Disney's cease-and-desist to Google; Disney and Universal suing Midjourney in June 2025). Results are often refused or deliberately off-model, while filters stay leaky. Purely private, non-commercial, non-distributed fan art is widely tolerated and has a reasonable U.S. fair-use argument, but it is not automatically lawful. The practical route is to describe the characters generically rather than by name and to keep the piece private.

### Cited Findings
- Google's Gemini and Nano Banana now block many Disney-character prompts after a December cease-and-desist from Disney; "few AI prompt blocks are truly airtight". — [TechRadar](https://www.techradar.com/ai-platforms-assistants/disney-just-shut-down-ai-image-prompts-for-its-characters-and-it-might-mark-the-end-of-the-wild-west-era-of-ai-image-creation)
- Disney and Universal sued Midjourney in June 2025 (C.D. Cal.), citing 150+ works and alleging it refused to add measures to stop generating their characters. — [The Batch](https://www.deeplearning.ai/the-batch/disney-and-universal-sue-midjourney-alleging-the-image-generator-violates-their-intellectual-property-rights); [Bloomberg Law](https://news.bloomberglaw.com/ip-law/disneys-output-focus-puts-fresh-spin-on-ai-copyright-litigation)
- Sora (where Disney had a licensing arrangement) was discontinued in March 2026, and Disney withdrew its $1B investment. — [PC Gamer](https://www.pcgamer.com/software/ai/openai-discontinues-sora-video-generation-app-disney-pulls-out-of-usd1-billion-investment-deal)
- Fair use is weighed on four factors (purpose, nature, amount, market effect). Non-commercial use is "particularly favored" but not a guarantee. Fan art is "typically tolerated if not sold", but tolerance is not a legal right. Logos raise trademark issues too. — [Etsy seller handbook](https://www.etsy.com/seller-handbook/article/39402098770); [ABA Journal](https://abajournal.com/magazine/article/wary_copyright_owners_are_cracking_down_on_fan_created_artworks); [Plagiarism Today](https://www.plagiarismtoday.com/?p=6627); [Techdirt primer](https://www.techdirt.com/2012/08/16/where-fan-fiction-stands-copyright-legal-primer/)

### Inferences
- **Expect off-model output** from Meshy, Tripo, Kling and the rest when prompting by name. Prompt with generic descriptions instead ("small spiky-haired boy in a red-and-black striped shirt, ink-and-watercolour newspaper comic style"; "friendly orange tiger with black stripes, upright, cartoon"), or use the owner's own hand-drawn or commissioned reference images as image-to-3D or image-to-video inputs.
- **Free-tier licence:** outputs on Meshy's free tier are CC BY 4.0, but that does not change the rights of the underlying characters ([Meshy pricing](https://www.meshy.ai/pricing)).
- **Keep it private:** the low-risk posture is a private, at-home, never-distributed display, with no publishing of the web page, models or videos.

### Gaps
- I found no specific statements on how Meshy, Tripo, Kling or Veo handle requests naming this particular strip's characters, and no legal analysis outside the U.S. This is not legal advice.
