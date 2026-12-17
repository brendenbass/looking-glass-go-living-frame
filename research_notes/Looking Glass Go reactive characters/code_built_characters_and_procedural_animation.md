# Code-built stylized characters and procedural animation in three.js (r184), as of November 2026

Research date: 2026-11-26. This file extends `character_creation_and_animation.md`, which already covers Spine/Rive/Live2D, Meshy and other AI 3D generators, auto-riggers, AI video and sprites, toon shading, `OutlineEffect`, troika text and the Guilty Gear Xrd "on twos" reference. Those are not repeated here. Package versions and dates were read live from the npm registry and the GitHub API on 2026-11-26. "r184 source" means files read from the `r184` tag of mrdoob/three.js on GitHub on the same day. Clip-based routes (AI meshes, auto-rigging, motion libraries) belong to another researcher and are only touched where they meet code-built characters.

## 1. Building characters in code: techniques, limits and realistic quality

### Takeaway
Everything needed to build a toon character in code ships with three r184 or a maintained library: capsules, lathes, tubes, extrusions, mesh merging, crease-aware normals, a robust WASM kernel that turns signed-distance functions into meshes, and a CSG kernel. The cleanest result for toon shading with inverted-hull ink is a set of smooth, closed parts (capsules, lathed shapes, SDF-blended blobs), each a watertight surface with smooth normals, merged into one geometry and rigidly skinned. The 2025–2026 showcase pieces (a 20-species procedural farm, a 60-species insect atlas, a procedural cat) show that code-built creatures read as charming "vinyl toy" figures, not as sculpted characters. The reliable failure mode is not geometry quality but identity: a model that passes every numeric check can still fail to read as the intended creature until a human or agent looks at renders.

### Cited Findings
**Geometry toolkit in three r184 (core)**
- Core geometries include `CapsuleGeometry(radius, height, capSegments=4, radialSegments=8, heightSegments=1)`, `LatheGeometry(points, segments=12, phiStart, phiLength)`, `TubeGeometry(path, tubularSegments=64, radius=1, radialSegments=8, closed=false)` and `ExtrudeGeometry` (options `curveSegments=12`, `bevelEnabled=true`, `bevelSegments=3`, `extrudePath`). — [r184 Geometries.js](https://github.com/mrdoob/three.js/blob/r184/src/geometries/Geometries.js); [CapsuleGeometry.js](https://github.com/mrdoob/three.js/blob/r184/src/geometries/CapsuleGeometry.js); [TubeGeometry.js](https://github.com/mrdoob/three.js/blob/r184/src/geometries/TubeGeometry.js); [LatheGeometry.js](https://github.com/mrdoob/three.js/blob/r184/src/geometries/LatheGeometry.js); [ExtrudeGeometry.js](https://github.com/mrdoob/three.js/blob/r184/src/geometries/ExtrudeGeometry.js)
- `TubeGeometry` takes a single `radius` (no built-in taper) and orients its rings with `path.computeFrenetFrames()`. r184 fixed "Geometry corruption on 2-point curves" in `CatmullRomCurve3` (#33270). — [TubeGeometry.js](https://github.com/mrdoob/three.js/blob/r184/src/geometries/TubeGeometry.js); [r184 release notes](https://github.com/mrdoob/three.js/releases/tag/r184)
- `BufferGeometryUtils` (addon) in r184 exports `mergeGeometries(geometries, useGroups=false)`, `mergeVertices(geometry, tolerance=1e-4)`, `toCreasedNormals(geometry, creaseAngle=π/3)`, `mergeGroups`, `computeMikkTSpaceTangents` and others. — [r184 BufferGeometryUtils.js](https://github.com/mrdoob/three.js/blob/r184/examples/jsm/utils/BufferGeometryUtils.js)
- The `MarchingCubes` addon is a `Mesh` subclass ported from the webglsamples "blob" demo: `new MarchingCubes(resolution, material, enableUvs=false, enableColors=false, maxPolyCount=10000)` with `addBall(x, y, z, strength, subtract, colors)`. It warns when the buffers are too small. It is built for live metaballs (r184 renamed the XR sculpt demo to `webxr_xr_marchingcubes`). — [r184 MarchingCubes.js](https://github.com/mrdoob/three.js/blob/r184/examples/jsm/objects/MarchingCubes.js); [r184 release notes](https://github.com/mrdoob/three.js/releases/tag/r184)

**Meshing, smoothing and CSG libraries**
- `manifold-3d` 3.5.5 (npm, 2026-11-13; repo pushed 2026-11-26, ~2.4k stars) is a WASM geometry kernel. Its API includes:
  - `Manifold.levelSet(sdf, bounds, edgeLength, level?, tolerance?)`: builds a mesh from any JavaScript signed-distance function using marching tetrahedra on a body-centred cubic grid, "better for manifoldness". If the SDF's interior exceeds the bounds you get an "egg-crate" closure. `edgeLength` "has a strong effect on performance".
  - `Manifold.smooth(mesh, sharpenedEdges)`, `smoothOut()`, `refine(n)`, `refineToLength()`, `refineToTolerance()`, `calculateNormals(normalIdx, minSharpAngle)`.
  - `hull()` (convex hull of points or several manifolds), `minkowskiSum`, and boolean operations.

  — [npm manifold-3d](https://www.npmjs.com/package/manifold-3d); [GitHub elalish/manifold](https://github.com/elalish/manifold) (API read from the package's `manifold-encapsulated-types.d.ts`)
- `three-bvh-csg` 0.0.19 (npm, 2026-11-24; repo pushed 2026-11-24, ~965 stars): "All brush geometry must be two-manifold – or water tight with no triangle interpenetration". "Due to numerical precision and corner cases resulting geometry may not be correctly completely two-manifold." It points to Manifold "for CAD operations with more robust numerical solutions". It transfers `position`, `uv` and `normal` by default and supports `useGroups`. — [npm](https://www.npmjs.com/package/three-bvh-csg); [GitHub](https://github.com/gkjohnson/three-bvh-csg)
- `three-subdivide` 1.1.5 (npm, 2023-08-03; repo last pushed 2023-08-03, so effectively unmaintained). It does Loop subdivision for BufferGeometry, with options `split` (default true), `uvSmooth` (false), `preserveEdges` (false) and `flatOnly` (false). It exists because three.js removed its own subdivision modifier in r125. Loop "doesn't always provide uniform results" on boxes, hence the coplanar split pass. — [npm](https://www.npmjs.com/package/three-subdivide); [GitHub](https://github.com/stevinz/three-subdivide)
- Older JavaScript SDF mesher packages are stale: `isosurface` 1.0.0 dates from 2014 and `surface-nets` 1.0.2 from 2014. A GPL `sdfjs` project offers SDF booleans plus Surface Nets meshing to STL. — npm registry ([isosurface](https://www.npmjs.com/package/isosurface), [surface-nets](https://www.npmjs.com/package/surface-nets)); [codegonite/SignedDistanceFieldJS](https://github.com/codegonite/SignedDistanceFieldJS)

**Outline compatibility (inverted hull)**
- Inverted hulls leave gaps at hard edges and cannot draw interior lines. This was established in the earlier notes, with sources there ([Babylon forum](https://forum.babylonjs.com/t/a-great-outline-thread-problem/58082?page=2); [Unreal forum](https://forums.unrealengine.com/t/best-way-to-fix-gaps-in-toon-outlines-when-using-inverted-hull-method/1319625)).
- Guilty Gear Xrd hand-edited vertex normals so faces shade flat and lines are controlled through vertex data. — [Motomura slides](https://www.ggxrd.com/Motomura_Junya_GuiltyGearXrd.pdf)
- Insect World found a winding bug: its `loft()` emitted triangles whose order disagreed with their normals, so `FrontSide` culling showed the background through overlapping shells. The author caught it by diffing single-sided and double-sided white silhouettes, which exposed six bad models. — [three.js forum, 2026-08-15](https://discourse.threejs.org/t/insect-world-63-insects-every-mesh-generated-in-code-at-runtime-no-model-files/93516)

**Notable code-only characters and creatures (best evidence of realistic quality)**
- **"ALIVE: a night farm, fully procedural, no assets"** (three.js forum, 2026-09-26). It has 20 species "built from primitives in code: rigs, gaits, grazing, blinking, and little catch-steps so idle animals don't skate. No models or authored animations." "The whole herd draws in a few draw calls, and nothing gets allocated per frame." Shadows are flattened copies of the animals. About a third of the file is species classes that share one pattern. The post does not mention AI tools. — [forum post](https://discourse.threejs.org/t/alive-a-night-farm-fully-procedural-no-assets/94679); [live demo](https://red-reddington.github.io/web-demos/alive/); [source](https://github.com/red-reddington/web-demos/blob/main/alive/index.html)
- **Insect World** (2026-08-15, MIT, TypeScript):
  - 60–63 species, "every mesh generated in code at runtime", built with `loft()` over elliptical cross-sections, segmented-abdomen envelopes and tapered limb chains;
  - 13k–36k triangles per species, each built in 30–90 ms;
  - about 4,300 assertions passed, yet "ten of the models simply did not read as insects". Only rendering from four cameras and looking caught this.

  — [forum](https://discourse.threejs.org/t/insect-world-63-insects-every-mesh-generated-in-code-at-runtime-no-model-files/93516); [GitHub](https://github.com/xr843/insect-world)
- **Miso 3D Cat** (2026-06-26): a "procedural cat model built from simple Three.js geometry" on r128, with buttons for meow, pounce, eat, drink milk and spin. The author asks for help making it "feel more lively". — [forum](https://discourse.threejs.org/t/miso-3d-cat-a-tiny-family-friendly-three-js-toy/92447); [demo](https://echoscarrie-lab.github.io/miso-3d-cat/)
- **Shaderism (80 Level, 2025-01-24):** a balloon-like creature with "automated rigging, skinning, animation, and lighting, all generated through code" in three.js. The method is not described. — [80 Level](https://80.lv/articles/funny-algorithmic-rigging-skinning-test-on-balloon-like-creature-in-three-js)
- **Inigo Quilez, "Happy Jumping" (2019):** a raymarched SDF character described as "a one-day effort to animate a character". Code that implements an artwork on his site is copyrighted, not MIT. — [iquilezles.org (via search summary)](https://iquilezles.org/articles/raymarchingdf)
- **Classic tutorials:** Codrops "Creating 3D Characters in Three.js" (2021-10-04, a figure class built from primitives with simple animation and a generative palette) and "The Making of The Aviator" (2016). I could not fetch either full text (HTTP 403). — [Codrops 2021](https://tympanus.net/codrops/2021/10/04/creating-3d-characters-in-three-js/); [author summary](https://css-irl.info/creating-3d-characters-in-threejs/); [Codrops 2016](https://tympanus.net/codrops/2016/04/26/the-aviator-animating-basic-3d-scene-threejs)
- **Other procedural creatures:** a "Hiss Highness" snake that rebuilds tube geometry every frame (its author built it in code because no suitable rigged model existed), and an 80 Level piece on a mesh-less alien made with shader math. — [forum](https://discourse.threejs.org/t/hiss-highness-procedural-snake-game-with-terrain-accurate-slithering-no-raycasts/88844); [80 Level](https://80.lv/articles/this-alien-has-no-mesh-is-built-in-three-js-with-shader-math/)

**AI-agent-authored examples, 2025–2026**
- The three.js maintainer now co-authors many core changes with Claude. Examples from r183–r185: "Add BezierInterpolant (#32829, @mrdoob, @claude)" in r183; new DevTools and USDLoader primitives and skinning fixes in r184. — [r183 notes](https://github.com/mrdoob/three.js/releases/tag/r183); [r184 notes](https://github.com/mrdoob/three.js/releases/tag/r184); [r185 notes](https://github.com/mrdoob/three.js/releases/tag/r185)
- **Agent skills:**
  - The `claude-animation-skills` set makes "3D cartoon explainer" videos whose "cartoon people, props, and effects are built in three.js" by Claude in code. It drives Playwright and headless Chrome, and "Claude checks still frames before rendering", with quick skills producing a contact sheet (`.sheet.jpg`). — [GitHub README](https://github.com/artemnovitckii/claude-animation-skills)
  - An agent skill `threejs-procedural-creatures` (first seen 2026-07-09, targets r185 WebGPURenderer and TSL) frames a creature as a "compiler" from a dimensioned spec to "stable body, rig, pose, and population identities". It treats "imported skinned animation assets" as a separate pipeline. — [skills.sh listing](https://www.skills.sh/linegel/threejs-complete-set-of-skill/threejs-procedural-creatures)
- **Games and vendor material:**
  - The 2026 Vibe Jam winner (Capybara Delivery) was a three.js game made with Claude Code using PS1-style visuals. Character animation details were not given. — [Medium write-up](https://leocoout.medium.com/how-i-made-25k-in-15-days-with-a-game-built-entirely-by-claude-code-94b3b817f0ce)
  - Tripo's vendor "vibe gaming" playbook (seen only as a search snippet, page returned 403) describes a Claude Code game where walking or swinging parts "are moved in code at their hinges, not rigged". — [Tripo](https://www.tripo3d.ai/tutorials/vibe-gaming)

### Inferences
**Which techniques give clean, toon- and hull-friendly meshes:**

| Technique | Normals and outline behaviour | Best use for these two characters | Limits |
|---|---|---|---|
| Capsules, spheres, lathed profiles as separate closed parts | Smooth everywhere. Each part's hull draws a contour where it overlaps another part, which looks like comic "overlap lines" for free. | Child: head, torso, arms, legs. Cat: torso, limbs, muzzle. | Joins look like "toy" parts; the neck, shoulders and hips need overlap or a collar shape. |
| SDF smooth-union baked to a mesh (`manifold-3d` `levelSet`, Quilez-style `smin`) | One organic surface with smooth normals; no seam lines | Cat torso into head and belly, the child's head with cheeks, mitten hands, paws | Bake time; one surface loses internal outlines; skin weights must be computed (nearest bone, or which primitive dominates); triangle count depends on `edgeLength` |
| `TubeGeometry` and custom tapered tubes along curves | Smooth; Frenet frames can twist; no taper (and, as far as I know, no end caps) | "Rubber-hose" arms, the tail | Rebuilding every frame costs CPU once per frame (not per view). Writing into a preallocated buffer avoids garbage, or the tube can be skinned to a bone chain. |
| `ExtrudeGeometry` from 2D outlines (SVG paths the agent writes) | Hard edge between caps and sides, so the hull gaps there unless you add bevel segments or separate smoothed "outline normals" | Ears, spiky hair tufts, flat-ish hands, the cat's whisker pads, props | Reads as a cookie-cutter from the side; keep it shallow and bevelled |
| CSG (`three-bvh-csg`, Manifold booleans) | Sharp seams at cuts | Cutting a mouth recess, eye sockets, a shirt collar | Hard creases break hull outlines; inputs must be watertight |
| Loop subdivision (`three-subdivide`) or Manifold `refine`/`smooth` of a low-poly cage | Smooth | Rounding a box-modelled cage | `three-subdivide` is unmaintained since 2023; prefer Manifold |

- **Recommended recipe:**
  1. Write each part as a parametric function (part name, bone name, dimensions in body-relative units).
  2. Generate closed smooth meshes from those functions, with SDF-blended parts where an organic join matters.
  3. Paint flat colours as vertex colours (or a tiny palette texture).
  4. Merge into one `BufferGeometry` with a `skinIndex` per part (rigid weights of 1.0) and soft weights only at the few bendy joints.
  5. Bind to a ~20–25-bone skeleton.
  6. Store a smoothed normal per vertex for hull extrusion, keeping creased normals for shading.
- **Quality you can expect:** good "designer toy / Animal-Crossing-like" bodies that match the flat colour fields and simple silhouettes of a newspaper comic. The hard parts are a specific hair silhouette, the cat's muzzle and cheek ruff, and expressive hands. There, a code-built shape looks generic unless you trace 2D outlines from reference drawings into extrusions or lathe profiles.
- **Compared with a sculpted or AI mesh:** less organic detail and fewer secondary forms (cloth folds, fur clumps). But you get exact part boundaries, known pivots, perfect UVs on the face, no retopology, and no auto-rig misplacement. On a 6" light field, where per-view resolution is low (see the earlier notes), fine surface detail is largely invisible while silhouette and colour dominate, which favours the code-built approach.
- **Raymarched SDF characters such as Quilez's** set the quality ceiling for code-only characters. Per-pixel raymarching over the whole quilt would be far too expensive on a fanless Air. Bake the same SDF into a mesh instead.

### Gaps
- I found no side-by-side comparison of code-built and AI-generated or sculpted versions of the same character, and no study of how code-built characters are perceived.
- I could not read the Codrops character tutorials or the Tripo playbook (403), or find a public write-up of an AI coding agent building a *bipedal cartoon character* (as opposed to creatures or props) with process notes.
- Whether `TubeGeometry` generates end caps was not checked in source.
- Whether the ALIVE or Insect World authors used AI coding tools is not stated.

## 2. Procedural animation that is seamless by construction

### Takeaway
The robust pattern from games is to drive every joint toward a target pose through a critically damped spring (or exact exponential damper). Behaviours then only change *targets*, so position and velocity can never jump. On top of that, add additive layers (breathing, weight shift), damped look-at, analytic two-bone IK for planted feet and reaching hands, and spring bones for the tail and ears. Where clips are used, offset-decay "inertialization" removes the pop at clip switches. All of this exists as small, mostly maintained JavaScript libraries or as a few dozen lines of documented math. The well-known pitfalls (mushy motion, foot sliding, limbs through the body, robotic regularity) have well-known fixes.

### Cited Findings
**Springs and dampers (the core of "no pops")**
- Daniel Holden, "Spring-It-On: The Game Developer's Spring-Roll-Call" (dated 04/03/2021):
  - **Frame-rate independence:** the naive lerp depends on frame rate, so use an exact exponential decay parameterised by half-life (`damper_exact`, `fast_negexp`).
  - **Spring dampers:** `spring_damper_exact` with under, critical and over damping; `critical_spring_damper_exact(x, v, x_goal, v_goal, halflife, dt)`; `simple_spring_damper_exact_quat` for quaternions.
  - **Inertialization:** `inertialize_transition` and `inertialize_update` record the position and velocity offset at a switch and decay it with `decay_spring_damper_exact`. A spring "does not provide a fixed blend time and can easily overshoot".
  - **Other variants:** a timed spring (reach a goal at a given time), a velocity spring and a double spring (S-shaped response).

  — [theorangeduck.com](https://theorangeduck.com/page/spring-roll-call)
- t3ssel8r's "second-order dynamics" (from the video "Giving Personality to Procedural Animations using Math"):
  - three parameters: frequency `f`, damping `ζ`, and `r`, which shifts the zero of the transfer function. `r>1` overshoots for anticipation-like "snap", and `ζ=0` never settles;
  - it is integrated with semi-implicit Euler;
  - widely ported to Unity, Godot and Roblox.

  — [Patreon notes](https://www.patreon.com/posts/procedural-video-82487305); [Godot port gist](https://gist.github.com/Andicraft/ab605dda924a0321e755abf8f573ebd7); [Roblox write-up](https://devforum.roblox.com/t/calculon%E2%84%A2-episode-4-dynamics-beyond-interpolation-using-post-grad-mathematics-free-open-source/4618297)
- `maath` 0.10.8 (pmndrs; npm 2024-07-07, package metadata modified 2026-08-17) ships `damp`, `damp2`, `damp3`, `damp4`, `dampE` (Euler), `dampQ` (quaternion), `dampC` (colour), `dampS`, `dampM`, `dampAngle` and `dampLookAt(object, target, smoothTime, delta, maxSpeed)`. The defaults are `smoothTime=0.25` with an exponential easing. They store velocity per property. The source says it is "based on Game Programming Gems 4 Chapter 1.10", which is the critically damped smoothing that Unity's SmoothDamp uses. — [npm maath](https://www.npmjs.com/package/maath) (declarations and source read from the package)

**Inertialization and blending (for when clips are mixed in)**
- David Bollo (Microsoft), GDC 2018, "Inertialization: High-Performance Animation Transitions in Gears of War": transitions are handled as a post-process that decays the source-to-target difference. The SIGGRAPH 2017 talk reports it is 60% cheaper than traditional blending. — [GDC Vault](https://gdcvault.com/play/1025165/Inertialization-High-Performance-Animation-Transitions); [SIGGRAPH 2017 talk PDF](https://history.siggraph.org/wp-content/uploads/2022/09/2017-Talks-Bollo_High-Performance-Animation-in-Gears-of-War-4.pdf)
- Holden's "Dead Blending" Unreal node is a later, simpler alternative to inertialization. — [theorangeduck.com](https://theorangeduck.com/page/dead-blending-node-unreal-engine)
- "Half Pound Filter" (arXiv 2602.21702, 2026-02-25) modifies the 1 Euro filter to hide clip-switch discontinuities in bone trajectories. It can trigger automatically "based on motion derivative boundary checks" and is evaluated on LaFAN1 with MSE and NPSS. — [arXiv](https://arxiv.org/abs/2602.21702)
- three.js `AnimationAction` has `fadeIn`, `fadeOut`, `crossFadeFrom/To(action, duration, warp=false)` and `setEffectiveWeight`. r184 fixed a "`timeScale` reversal jump" (#33035). A long-standing cross-fade **time-warping bug** (#11147, which appears when warped and unwarped cross-fades are mixed) was fixed only in **r185** (#33617, merged 2026-05-21), so it is still present in r184. — [r184 AnimationAction.js](https://github.com/mrdoob/three.js/blob/r184/src/animation/AnimationAction.js); [r184 notes](https://github.com/mrdoob/three.js/releases/tag/r184); [PR #33617](https://github.com/mrdoob/three.js/pull/33617)

**Procedural-animation practice**
- David Rosen (Wolfire), GDC 2014 Animation Bootcamp, "An Indie Approach to Procedural Animation": simple procedural techniques with very few keyframes (Overgrowth, Receiver). Overgrowth's motion is driven by a few keyed poses with procedural layers on top. — [GDC Vault](https://gdcvault.com/play/1020049/Animation-Bootcamp-An-Indie-Approach); [Polycount discussion](https://polycount.com/discussion/comment/2093086)
- ALIVE (2026) uses "little catch-steps so idle animals don't skate". This is the standard fix for foot sliding in procedural idles: take a small step when the foot drifts too far from its planted target. — [three.js forum](https://discourse.threejs.org/t/alive-a-night-farm-fully-procedural-no-assets/94679)
- A procedural gait is typically driven by a master phase (0–1) per walk cycle. Each foot's target is placed along a stride curve, raycast onto the ground and solved with two-bone IK. ozz-animation's foot-IK sample applies two-bone IK per leg. — [three.js forum IK walk thread](https://discourse.threejs.org/t/help-with-walk-animation-using-ik-solver/17753); [ozz foot IK](https://guillaumeblanc.github.io/ozz-animation/samples/foot_ik)

**IK in three.js today**
- **`CCDIKSolver` (three addon, r184):**
  - constructor `(mesh, iks)`; per-chain options `target`, `effector`, `links`, `iteration` (default 1), `minAngle`, `maxAngle` and `blendFactor`;
  - per-link `limitation` (a hinge axis), `rotationMin` and `rotationMax` (Euler clamps);
  - a `CCDIKHelper` for debugging;
  - r184 fixed "limitation handling" (#33386);
  - example `webgl_animation_skinning_ik`.

  — [r184 CCDIKSolver.js](https://github.com/mrdoob/three.js/blob/r184/examples/jsm/animation/CCDIKSolver.js); [r184 notes](https://github.com/mrdoob/three.js/releases/tag/r184)
- **`closed-chain-ik`** (gkjohnson): a general solver that also handles closed chains. npm 0.0.3 is from 2023-05-04, but the repo was pushed 2026-10-22. — [GitHub](https://github.com/gkjohnson/closed-chain-ik-js); [npm](https://www.npmjs.com/package/closed-chain-ik)
- **`three-ik`** (FABRIK, jsantell): npm 0.1.0 from 2018, repo last pushed 2023-03-15, so it is stale. Forks exist (`three-skeletor`, w-okada). — [npm](https://www.npmjs.com/package/three-ik); [GitHub](https://github.com/jsantell/THREE.IK)
- **`fullik`** (lo-th): repo pushed 2025-05-17; no npm package found. — [GitHub](https://github.com/lo-th/fullik)
- **Analytic two-bone IK:** Holden's two-joint IK article is the usual reference (it credits the idea to the Overgrowth GDC talk). The closed form uses the law of cosines. — [three.js forum thread](https://discourse.threejs.org/t/help-with-walk-animation-using-ik-solver/17753)

**Secondary motion (tail, ears, hair)**
- `@pixiv/three-vrm-springbone` 3.6.0 (npm 2026-11-24, repo pushed 2026-11-24, actively maintained):
  - `new VRMSpringBoneJoint(bone, child, settings, colliderGroups)` works on any `Object3D` bones;
  - settings are `hitRadius`, `stiffness`, `gravityPower`, `gravityDir` and `dragForce`;
  - colliders are spheres, capsules and planes, plus angle limits (`VRMSpringBoneLimit`, cone);
  - `VRMSpringBoneManager.update(delta)`, `setInitState()` and `reset()`.

  — [npm](https://www.npmjs.com/package/@pixiv/three-vrm-springbone); [GitHub](https://github.com/pixiv/three-vrm) (types read from the package)
- `wiggle` 0.0.17 (npm 2024-07-08): `WiggleBone(bone, {velocity})` (default velocity 0.1), `WiggleRig` driven by bone `userData` (`wiggleVelocity`, `wiggleStiffness`, `wiggleDamping`), and `WiggleSpring` (defaults stiffness 500, damping 17), plus `WiggleRigHelper`. Docs are at wiggle.three.tools. No release since July 2024. — [npm wiggle](https://www.npmjs.com/package/wiggle); [docs](https://wiggle.three.tools/)

**Layering, stepped playback and squash**
- three r184 supports additive clips: `AnimationUtils.makeClipAdditive(targetClip, referenceFrame=0, referenceClip, fps=30)` and `AdditiveAnimationBlendMode` (example `webgl_animation_skinning_additive_blending`). `InterpolateDiscrete` gives stepped keys. — [r184 AnimationUtils.js](https://github.com/mrdoob/three.js/blob/r184/src/animation/AnimationUtils.js); [r184 constants.js](https://github.com/mrdoob/three.js/blob/r184/src/constants.js); [examples list](https://github.com/mrdoob/three.js/blob/r184/examples/files.json)
- Spine 4.3 added "volume-preserving squash and stretch" in physics and IK, which shows that volume-preserving scale is now standard practice in 2D rigs (already cited in the earlier notes). — [Spine 4.3 released](https://en.esotericsoftware.com/blog/Spine-4.3-released)

### Inferences
- **A seamless architecture for this project:**
  1. **Pose library.** Each behaviour is a short list of `{time, pose, ease or spring settings}` keys. A pose is a table of named joint angles (degrees, in fixed anatomical axes) plus root offset, gaze target and face state.
  2. **Pose controller.** Each joint quaternion chases its current target through a critically damped spring, with a per-joint half-life (e.g. 60–120 ms for hands and head, 150–300 ms for spine and hips). Because state is (value, velocity), switching behaviour mid-motion only changes the goal, so output is C1-continuous by construction. There is no "transition" code to get wrong.
  3. **Additive layer.** Breathing (spine and shoulder sine at about 0.25 Hz), idle weight shifts on a random schedule, and blink and micro-saccade timers.
  4. **Gaze layer.** `dampLookAt`-style aim split across eyes (fast), head (medium) and chest (slow), with clamps. Eyes lead the head by a few frames.
  5. **IK layer.** Two-bone analytic IK for planted feet (sitting on the shelf edge, standing) and for pointing or waving hands, with a pole vector so knees and elbows bend the cartoon-correct way.
  6. **Secondary layer.** VRM spring joints for the tail (6–10 segments), ears and the child's hair tufts, with capsule colliders on torso and legs so the tail cannot pass through the body.
  7. **Output stage.** Optional squash and stretch on chosen bones, preserving volume by scaling one axis by `s` and the other two by `1/√s`. Optional stepped sampling of the *final* pose at 12 or 8 fps ("on twos/threes") while the springs keep simulating at full rate.
- **Anticipation and overshoot** come free from spring parameters: an underdamped spring (`ζ≈0.5`) or t3ssel8r's `r>1` gives overshoot and settle. Explicit anticipation is a short key in the opposite direction before the main key (for example, the arm dips 10° before a wave).
- **Procedural walk across a shelf:** use a phase-driven gait. The hips bob twice per cycle; each foot is planted at its world target until phase hand-off, then swings along an arc to the next target, which is placed from the root velocity times half a stride. Turning in place uses the same stepper with yaw targets. For short shuffles this is reliable; for long, expressive walks it looks "robotic" unless you add hip sway, shoulder counter-rotation, arm swing driven by phase, and 5–10% random variation in timing and amplitude.

**Pitfalls and their usual fixes:**

| Pitfall | Fix |
|---|---|
| Mushy, floaty motion (everything springs) | Shorter half-lives on the joints that lead the action, holds (keep the target fixed for 0.3–1 s), and snappy keys with overshoot. Do not run every joint at one half-life. |
| Foot sliding | IK-planted feet plus catch-steps when the drift exceeds a threshold. Root motion derived from the feet rather than the reverse. |
| Limbs through the body | Capsule proxies per limb segment and torso. Joint-limit clamps (`rotationMin/Max`). A distance check in tests. Elbow pole vectors pushed outward. |
| Robotic regularity | Noise-driven variation, offset timing between joints (overlapping action: the head lags the chest, the hand lags the forearm), asymmetry. |
| Quaternion sign flips and long-way slerps | Keep targets in one hemisphere (`dot<0 → negate`). Clamp per-joint swing and twist. |
| Mixer cross-fade bugs in r184 | Avoid mixing warped and unwarped cross-fades (#33617 was fixed only in r185), or upgrade three. |

- **Stepped playback on a light field:** stepping applies to the whole figure at once, so every view updates together. There is no inter-view inconsistency. Whether 12 fps stepping reads as "drawn" or as judder on this display is an open perceptual question (see Gaps).

### Gaps
- I found no maintained three.js library that packages the full pose-spring-IK-layer stack for characters. Every example found is bespoke code (ALIVE, Overgrowth-style), so the agent would write it, which is a few hundred lines.
- No source measured how stepped ("on twos") motion is perceived on a lenticular or light-field display.
- I did not verify the date of t3ssel8r's video, or fetch Holden's two-joint IK article directly (it was cited via forum).
- `maath` has had no release since July 2024. It works but is not actively developed.

## 3. Can a language model author good animation directly, and how does an agent check its work?

### Takeaway
2024–2026 research shows LLMs are good at *writing animation code and structured keyframes* when there is a verifier in the loop: a renderer plus checks of bounding boxes, predicates or consistency. They are poor at *judging timing and motion from appearance*: video-to-code models "struggle to maintain temporal consistency" even when frames look right, and fine joint angles are a known weak spot. The practical recipe for an agent that sees only stills is:
- semantic pose tables (named joints, degrees) rather than raw quaternions;
- numeric continuity and collision tests as the source of truth for "seamless";
- contact sheets or onion-skin strips from several camera angles for "does it read";
- a human glance on the real device for taste.

three.js accepts hand-authored clips as plain keyframe tracks or JSON in the same `AnimationMixer` as library clips.

### Cited Findings
**LLM-authored animation, research evidence**
- **Keyframer** (Apple): LLM code generation for animating SVG illustrations, studied with 13 users of mixed experience. The Apple page lists it as published at IEEE VL/HCC (February 2025). — [Apple ML Research](https://machinelearning.apple.com/research/keyframer)
- **LogoMotion** (Adobe Research and Columbia, CHI 2025): an LLM writes anime.js animation code, then a *visual feedback loop* renders it, checks bounding boxes layer by layer against the layout, and lets the model debug itself. It was judged more content-aware than an industry tool across 276 animations, with a 16-user study. — [arXiv 2405.07065](https://arxiv.org/abs/2405.07065v2); [Adobe Research](https://research.adobe.com/publication/logomotion-visually-grounded-code-synthesis-for-creating-and-editing-animation)
- **MoVer** (Stanford, SIGGRAPH 2025 / TOG): the LLM writes both an SVG motion program and a first-order-logic *verification program* (spatio-temporal predicates). Failing predicates are fed back for revision. Reported success figures differ by version: 58.8% correct without correction (paper PDF) versus pass@0 of 60.0% on a 5,600-prompt benchmark (project page). — [arXiv 2502.13372](https://arxiv.org/abs/2502.13372); [project page](https://mover-dsl.github.io)
- **Self-consistency for LLM motion trajectories** (CVPR 2026, arXiv 2603.29301): sampling many trajectories and keeping the consensus cluster (equivalent under rigid, similarity or affine warps) raised generation accuracy by 4–6% and verification precision by 11% over VLM baselines. — [arXiv](https://arxiv.org/abs/2603.29301)
- **Animation2Code** (arXiv 2606.28593, v2 2026-11-08): 1,069 videos paired with HTML/CSS/JS. State-of-the-art VLMs "struggle to maintain temporal consistency in reconstruction" even when appearance similarity is high, and this "persists under finetuning and iterative refinement". — [arXiv](https://arxiv.org/abs/2606.28593)
- **Artifact-aware video evaluation** (arXiv 2601.20297): current multimodal LLMs struggle to spot video artifacts such as flicker and motion discontinuities, because pretraining "largely relies on natural, artifact-free imagery". — [arXiv](https://arxiv.org/html/2601.20297)
- **Pose generation:** ChatPose/PoseGPT (CVPR 2024) needed a *trained* projection to output SMPL poses. PoseLLaVA notes "subtle changes in joint angles or limb orientations are difficult". KeyframeFace (Dec 2025) uses LLM priors to produce sparse facial keyframes in ARKit blendshape space. — [ChatPose](https://openaccess.thecvf.com/content/CVPR2024/papers/Feng_ChatPose_Chatting_about_3D_Human_Pose_CVPR_2024_paper.pdf); [PoseLLaVA](https://ojs.aaai.org/index.php/AAAI/article/view/32302/34457); [KeyframeFace](https://arxiv.org/abs/2512.11321)
- **LL3M** (U Chicago, arXiv 2508.08228, Aug 2025): planner, retrieval, coder and *critic* agents write Blender Python to build assets. The authors note that a plain LLM writing Blender scripts "often produces code that produces low-quality outputs or fails to execute". — [arXiv](https://arxiv.org/abs/2508.08228); [project](https://threedle.github.io/ll3m)
- **Practitioner evidence:**
  - Insect World passed about 4,300 assertions while 10 models "did not read as insects". Only four-camera renders and a visual check caught it. [forum](https://discourse.threejs.org/t/insect-world-63-insects-every-mesh-generated-in-code-at-runtime-no-model-files/93516)
  - The `claude-animation-skills` set checks still frames and contact sheets before rendering video. [GitHub](https://github.com/artemnovitckii/claude-animation-skills)

**Creating `AnimationClip`s from code or JSON in three r184**
- `new AnimationClip(name, duration=-1, tracks, blendMode)`, where `blendMode` is `NormalAnimationBlendMode` (2500) or `AdditiveAnimationBlendMode` (2501). `AnimationClip.toJSON(clip)` and `AnimationClip.parse(json)` serialise and restore a clip. — [r184 AnimationClip.js](https://github.com/mrdoob/three.js/blob/r184/src/animation/AnimationClip.js); [constants.js](https://github.com/mrdoob/three.js/blob/r184/src/constants.js)
- Interpolation modes are `InterpolateDiscrete` (2300), `InterpolateLinear` (2301), `InterpolateSmooth` (2302) and `InterpolateBezier` (2303). `BezierInterpolant` was added in r183 (#32829) and takes per-key `settings.inTangents` and `settings.outTangents` as (time, value) pairs. **`QuaternionKeyframeTrack` supports only linear (slerp) and discrete**: its smooth factory is `undefined` and it has no Bezier factory. — [r184 KeyframeTrack.js](https://github.com/mrdoob/three.js/blob/r184/src/animation/KeyframeTrack.js); [QuaternionKeyframeTrack.js](https://github.com/mrdoob/three.js/blob/r184/src/animation/tracks/QuaternionKeyframeTrack.js); [BezierInterpolant.js](https://github.com/mrdoob/three.js/blob/r184/src/math/interpolants/BezierInterpolant.js); [r183 notes](https://github.com/mrdoob/three.js/releases/tag/r183)
- `AnimationUtils.subclip(clip, name, startFrame, endFrame, fps=30)` and `makeClipAdditive(...)` exist in r184. — [AnimationUtils.js](https://github.com/mrdoob/three.js/blob/r184/src/animation/AnimationUtils.js)
- three-vrm's official example shows the standard per-key retarget formula for library clips (parent-rest-world × key × rest-world⁻¹, plus hips-height scaling), producing ordinary `QuaternionKeyframeTrack`s on another skeleton. — [three-vrm loadMixamoAnimation.js](https://github.com/pixiv/three-vrm/blob/dev/packages/three-vrm/examples/humanoidAnimation/loadMixamoAnimation.js)

### Inferences
- **What works for an LLM author:**
  - Describe poses in an animator's vocabulary (`"spine.bend": 12, "shoulder.L.raise": 70, "elbow.L.bend": 95, "head.turn": -20`) with documented sign conventions and limits, and let code convert them to quaternions.
  - Keep behaviours short: 3–6 keys plus spring settings.
  - Reuse a few "hub" poses (stand, sit on shelf edge, lie down) so most behaviours are offsets from a hub.

  LLMs reason well about named intent ("the hand goes above the head, the palm faces the viewer") and badly about raw rotation numbers, which is consistent with the PoseLLaVA and Animation2Code findings.
- **What fails:** timing and feel (spacing, holds, weight) judged from stills; left/right and axis-sign confusions; poses that look fine from the front but break from the side; elbows bending backwards; hands intersecting the head. Every one of these can be caught mechanically (below) except "feel".
- **Workflow for an agent that sees only stills:**
  1. **Deterministic clock.** Step time with fixed `dt` and seeded randomness. `THREE.Timer` replaced `Clock` (deprecated in r183) and takes `update(timestamp)`, so a test harness can feed exact times.
  2. **Frame strips.** Render N frames from the front and two oblique cameras (the light field spans only about ±17–30°, so also include one clearly side-on camera to catch depth errors). Tile them into a contact sheet (e.g. 8×3) with frame numbers.
  3. **Onion skin.** Overlay 5–8 frames with fading alpha into one image. Arcs, spacing and pops become visible in a single still.
  4. **Numeric continuity test.** Record each joint's world position and local rotation per step. Fail if angular velocity or acceleration jumps above a threshold at any behaviour switch. Fuzz by switching behaviours at random times, including mid-transition.
  5. **Collision and limit test.** Capsule-to-capsule distances between limbs and the torso or head must stay above a margin. Joint angles must stay within limits. Planted-foot world drift must stay under a few millimetres per second while planted.
  6. **Self-consistency.** For a new behaviour, generate 2–4 variants and keep the one that passes the tests and reads best on the sheet.
  7. **Human pass.** The owner watches on the Looking Glass and gives plain-language notes ("laugh is too small", "wave is too fast").
- **One mixer for hand-authored and library clips:** author pose keys as `QuaternionKeyframeTrack`s on the same bone names, bake easing by sampling at 30 fps (because quaternion tracks cannot use Bezier), and store them as JSON via `toJSON`/`parse`. Use `AdditiveAnimationBlendMode` for gestures layered on idles. Better still, use the mixer only as a *pose source*: sample clips into the spring controller's targets rather than letting the mixer write bones directly. Seamlessness is then guaranteed by the springs, not by cross-fade timing.

### Gaps
- I found no study of LLMs writing joint-angle keyframes for *stylized* 3D characters and judging them visually. The evidence is from 2D motion graphics (Keyframer, LogoMotion, MoVer), trajectories, and pose models that needed fine-tuning.
- I found no published thresholds for "pop" detection (angular acceleration limits) for cartoon characters. Thresholds would have to be tuned empirically.

## 4. Faces and expression without a face rig

### Takeaway
The standard stylized-game technique is a drawn expression atlas: eyes, brows and mouth as cells in one texture, chosen by UV offset, either on the head surface or on separate eye and mouth layers. It costs no extra draw calls if it lives in the body's material. It is easy for an agent to drive (blink timer, state → cell), and it suits comic-strip faces. On a light field, the features must lie *on* (or a hair above) the curved head surface so that every view sees them at the right depth. Mouth flaps can be timed from speech-bubble text with a 6–9-shape cartoon mouth chart.

### Cited Findings
- **Atlas and UV offset:**
  - A PlayCanvas reply suggests a sheet of expressions selected by material offset and tiling (on a 5×5 sheet each face is 20% across). [PlayCanvas forum](https://forum.playcanvas.com/t/2d-facial-animations-on-a-3d-character/22284)
  - A Godot Global Game Jam project offsets the UVs sprite-sheet style and mirrors eyes and mouth to save space. [Godot forum](https://forum.godotengine.org/t/bubble-ranch-for-global-game-jam-2025/99859/2)
- **Layered eyes:** a Godot answer layers a pupil texture over a base with a mask and a UV offset for the pupil, or uses transparent eye planes rigged to bones. It suggests shape keys for the mouth. — [Godot forum](https://forum.godotengine.org/t/managing-3d-characters-facial-expressions-from-blender-to-godot/130242)
- **Production notes:**
  - A separate face material whose UVs are moved around an expression atlas (Polycount).
  - A PS2-era write-up warns that texture-swapped expressions "can look abrupt or fake if overused".

  — [Polycount](https://polycount.com/discussion/comment/2737176); [StudyRaid summary](https://app.studyraid.com/en/read/99125/4452033/managing-facial-animation-through-texture-swapping)
- **Mouth charts:** Toon Boom's lip-sync chart is A (m, b, p), B (s, d, k, t…), C (e, a), D (A, E), E (o), F (u, oo), G (f, ph), X (silence), with the note that the letters are identifiers, not sounds. Rhubarb Lip Sync outputs Hanna-Barbera-style A–H and X (or Preston Blair names). — [Toon Boom docs](https://docs.toonboom.com/help/harmony-12-2/advanced/sound/lip-sync.html); [Lost Marble forum](https://www.lostmarble.com/forum/viewtopic.php?p=214698)
- **Morph-target faces:** three r184 ships `webgl_morphtargets_face`, an example of the alternative route. — [examples list](https://github.com/mrdoob/three.js/blob/r184/examples/files.json)
- **Looking Glass cameras** are horizontally shifted rather than rotated, and content near the zero-parallax plane is sharpest (earlier notes). — [LG Virtual Camera](https://lfdocs.lookingglassfactory.com/keyconcepts/camera); [LG Scene Composition](https://lfdocs.lookingglassfactory.com/keyconcepts/3d-design-guidelines/scene-composition)

### Inferences
**Recommended face setup (cheapest to richest):**
1. **Face in the body texture.** Give the head a dedicated UV island that covers the front hemisphere. A small atlas (e.g. 1024² holding 4×4 eye cells, 4×4 mouth cells, 4×2 brow cells) is composited into the face region by a tiny shader that reads three cell indices from uniforms (eyes, brows, mouth). This adds zero draw calls and stays exact from every view, because it is the surface itself.
2. **Separate thin "shell" meshes for eyes and mouth.** Offset them 0.5–1% of head radius above the surface with `polygonOffset`, part of the same merged skinned geometry and texture. This lets eyes slide (pupils follow a gaze target) and lets brows move above the head silhouette, which is very comic. Avoid flat face planes floating in front of the head: across 45–66 shifted views the face would visibly swim against the head.
3. **Pupils as UV offsets** inside the eye cell, driven by the same gaze target as the head look-at. That gives "looks at the viewer" from every view, because the pupil is a surface feature, not a billboard.
- **Blinks:** a 3-cell sequence (open, half, closed) at about 50–80 ms per cell, random interval 2–6 s, a double-blink 15% of the time, and a forced blink on large head turns.
- **Mouth flaps from bubble text:** reveal bubble text at a typing rate (e.g. 14 characters per second). Map each revealed letter to a mouth class:
  - m/b/p → closed (A);
  - vowels a/e/i → open (C/D);
  - o → round (E);
  - u/w → small round (F);
  - f/v → lip-under-teeth;
  - spaces and punctuation → rest (X), with a held "rest" at commas.

  Hold each cell for at least 2 frames at 12 fps so it reads.
- **Expression states:** each behaviour sets (eyes, brows, mouth) with a 1-frame "in-between" cell to avoid a hard swap, which addresses the "abrupt" complaint. Laughing uses an alternating 2-cell mouth plus body bounce; arguing uses an angry-brow set plus a fast mouth.
- **Who draws the cells:** an image model can generate an on-model expression sheet (as the earlier notes discuss for the Meshy MCP image tools), or the agent can draw simple cells procedurally in canvas or SVG: ellipses, arcs and filled shapes are enough for a newspaper-strip face. Canvas-drawn cells are fully agent-authorable and editable in code. They look less hand-inked unless line wobble is added.

### Gaps
- I found no Looking Glass guidance or tests on face decals versus geometry for stylized characters, and no measurement of how far above the surface a face shell can sit before the parallax mismatch is noticeable on the Go.
- No source evaluated automatically generated cartoon expression atlases for consistency.

## 5. Performance on a 45–66-view display: structures and costs in three r184

### Takeaway
In three r184's `WebGLRenderer`, an `ArrayCamera` (which the WebXR and Looking Glass path uses) builds the render list once and then calls `renderScene` once *per sub-camera*. Every mesh is therefore one draw per view, while bone matrices update only once per frame. Build each character as one merged, rigidly skinned `SkinnedMesh` (plus its outline hull, and the face inside the same texture). Two characters then cost roughly 4–6 draws per view, about 260–400 per frame at 66 views. 30 loose parts each with a hull would cost about 4,000 per character. `BatchedMesh` cannot skin, `InstancedMesh` skinning is WebGPU-only in the examples, and WebGPURenderer is still slower on CPU for many-draw scenes, so stay on WebGLRenderer. Skinning's GPU cost is small next to draw-call overhead.

### Cited Findings
- **r184 `WebGLRenderer.render()`:** when `camera.isArrayCamera`, it loops `for (i < cameras.length) renderScene(currentRenderList, scene, camera2, camera2.viewport)`, after one shared `setupLights()` and background render. Transmissive objects get an extra transmission pass per camera. — [r184 WebGLRenderer.js](https://github.com/mrdoob/three.js/blob/r184/src/renderers/WebGLRenderer.js)
- **Per-frame caching:** `WebGLObjects.update()` caches geometry and instance-attribute uploads per render frame ("Update once per frame") and calls `skeleton.update()` there, so bone matrices and the bone texture are not recomputed per view. — [r184 WebGLObjects.js](https://github.com/mrdoob/three.js/blob/r184/src/renderers/webgl/WebGLObjects.js)
- **Looking Glass WebXR library:** `@lookingglass/webxr` latest is 0.6.0 (npm, 2024-07-08). Its bundled default config has `numViews: 48` and `tileHeight: 512`, with configurable `quiltResolution` and `columns`. The library draws a grid of views into the XR layer and then runs a subpixel shader. — [npm](https://www.npmjs.com/package/@lookingglass/webxr) (bundle inspected); [WebXR docs](https://lfdocs.lookingglassfactory.com/software/creator-tools/webxr)
- **No skinning in `BatchedMesh`:** the r184 `BatchedMesh` source has no skinning or bone support. It uses `WEBGL_multi_draw` with per-instance matrices, and for an `ArrayCamera` it uses a frustum array. The `@three.ez/batched-mesh-extensions` add-on (0.0.12, 2026-06-23) adds BVH culling and LOD but not skinning. — [r184 BatchedMesh.js](https://github.com/mrdoob/three.js/blob/r184/src/objects/BatchedMesh.js); [npm](https://www.npmjs.com/package/@three.ez/batched-mesh-extensions)
- **Skinned instancing is a WebGPU example:** `webgpu_skinning_instancing` patches a skinned child into an instanced mesh, with 30 instances sharing one animation. — [r184 example](https://github.com/mrdoob/three.js/blob/r184/examples/webgpu_skinning_instancing.html)
- **Multi-draw on macOS (ANGLE issue 8566, 2024-03-01):** on an M1 Max with ANGLE's Metal backend, "if the number of multi-draw calls exceeds a certain limit (about 110), we see a massive performance degradation". A developer tied it to flat shading and provoking-vertex emulation and suggested `WEBGL_provoking_vertex`. Its status after March 2024 is unknown. — [angleproject-review](https://groups.google.com/g/angleproject-review/c/9vgdh_Vv5Kg)
- **WebGL vs WebGPU, anecdotal data point:** on an M1 Pro in Chrome with r173, 20,000 non-instanced cube meshes ran at about 60 fps with WebGLRenderer and about 15 fps with WebGPURenderer (forum, February 2025). The maintainer diagnosis was per-object UBO and bind-group overhead. A May 2026 thread title reports WebGPURenderer still "2x slower CPU" on many-mesh scenes at r183. — [three.js forum](https://discourse.threejs.org/t/why-webgpurenderer-performance-significantly-lower-than-webglrenderer/77629); [r183 thread](https://discourse.threejs.org/t/webgpurenderer-2x-slower-cpu-and-5-10x-slower-first-frame-than-webglrenderer-on-many-mesh-scenes-r183-same-on-both-backends/91904)
- **Multiview:** WebXR multiview cuts CPU draw overhead, by roughly 25–50% per Meta's guidance. I found no evidence that the Looking Glass library uses it. r184 only fixed "Preserve multiview in copy()" for render targets. — [Meta web multiview](https://developers.meta.com/horizon/documentation/web/web-multiview/); [r184 notes](https://github.com/mrdoob/three.js/releases/tag/r184)
- **"A few draw calls" for 20 code-built species:** the ALIVE farm draws its whole herd in a few draw calls with zero per-frame allocation. — [three.js forum](https://discourse.threejs.org/t/alive-a-night-farm-fully-procedural-no-assets/94679)

### Inferences
**Draw-call arithmetic for two characters at 66 views:**

| Structure | Draws per view (2 characters) | Draws per frame (×66) |
|---|---|---|
| 30 loose parts each + one hull per part + face plane | ~2 × (30 + 30 + 1) = 122 | ~8,000 |
| One merged rigid-skinned body + one hull mesh + face in body texture | 2 × 2 = 4 | ~264 |
| Same, plus separate eye/mouth shell material | 2 × 3 = 6 | ~396 |
| Hull baked into the body geometry as a flipped, normal-extruded shell (one material, `vertex flag → black, push along smooth normal`) | 2 × 1 = 2 | ~132 |

- **The 20,000-draw anecdote** at 60 fps on an M1 Pro suggests the merged options are far below any ceiling. Loose parts at about 8,000 draws per frame *for the characters alone*, before the bookshelf and props are multiplied by 66, would consume most of the CPU budget on a fanless Air and would likely throttle.
- **Skinning cost:** with a child of about 6k vertices and a cat of about 8k, doubled for hulls, that is about 28k vertices × 66 views ≈ 1.8M skinned vertex-shader invocations per frame. That is trivial on Apple GPUs. Rigid (one bone, weight 1) skinning is the cheapest form. Bone updates happen once per frame. The cost is dominated by per-draw CPU overhead, not by skinning (estimate, not measured).
- **Shared materials:** one `MeshToonMaterial` (vertex colours plus the face atlas) per character, or even one for both characters with a per-vertex palette index. That avoids state changes between views. Do not use per-view post-process outlines.
- **Avoid `BatchedMesh` for characters.** It cannot skin, and on Metal-backed ANGLE many multi-draws have shown pathologies. Keep it for static props if needed, and test.
- **Rubber-hose tubes regenerated in JavaScript** are a per-frame (not per-view) CPU cost. Fine for 2–6 tubes of a few hundred vertices if written into preallocated buffers. Remember `computeBoundingBox`/`computeBoundingSphere` or turn off frustum culling for skinned and deforming meshes. `SkinnedMesh.computeBoundingBox` must be called manually for animated meshes ([SkinnedMesh docs](https://threejs.org/docs/pages/SkinnedMesh.html)).

### Gaps
- I found no measurement of three.js draw-call ceilings on an M5 MacBook Air, and none of `@lookingglass/webxr` frame cost per view. The polyfill's last release is from 2024, and whether it uses multiview was not determined.
- Whether ANGLE issue 8566 was fixed, and whether it affects three's `BatchedMesh` with smooth shading, is unknown.
- Thermal throttling behaviour of a fanless M5 Air under sustained WebGL load was not found.

## 6. Hybrid options: code-built bodies plus library clips, exported meshes, or AI meshes driven by code

### Takeaway
The strongest hybrid is a code-built character whose skeleton follows a standard humanoid naming with *identity rest rotations in a T-pose* (the VRM "normalized" convention). Library clips can then be retargeted with three-vrm's simple per-key formula and used as pose sources, while procedural layers stay in charge. three's built-in `SkeletonUtils.retargetClip` works but is fiddly, and forum users report poor results across different proportions and bone rolls. Exporting a code-built mesh with `GLTFExporter` to an auto-rigger is possible but pointless if the code already knows the bones. Driving an AI-generated, auto-rigged mesh with the same procedural stack is fully viable, because the procedural layer only needs bone names and rest pose.

### Cited Findings
- **`SkeletonUtils` (r184):**
  - `retarget(target, source, options)` and `retargetClip(target, source, clip, options)`;
  - `RetargetOptions` are `names` (target→source map), `getBoneName`, `useFirstFramePosition=false`, `fps`, `trim`, `preserveBoneMatrix=true`, `preserveBonePositions=true`, `useTargetMatrix=false`, `hip='hip'`, `hipInfluence=(1,1,1)`, `hipPosition`, `scale=1` and `localOffsets` (per-bone `Matrix4`);
  - r184 only improved the JSDoc.

  The `webgpu_animation_retargeting` example sets `hip: 'mixamorigHips'`, `scale: 1/targetModel.scene.scale.y`, `localOffsets` and `names`. — [SkeletonUtils docs](https://threejs.org/docs/pages/module-SkeletonUtils.html); [r184 SkeletonUtils.js](https://github.com/mrdoob/three.js/blob/r184/examples/jsm/utils/SkeletonUtils.js); [r184 example](https://github.com/mrdoob/three.js/blob/r184/examples/webgpu_animation_retargeting.html)
- **Forum experience:**
  - users "not able to get good results retargeting between two different models";
  - "rotations are applied relatively", so differing bone roll or orientation breaks it;
  - a BVH retarget "squeezed the glTF skin together";
  - one reply recommends the separate `ossos` library.

  — [Fixing SkeletonUtils thread](https://discourse.threejs.org/t/fixing-skeletonutils-retarget-and-retargetclip-functions/65149); [differing height thread](https://discourse.threejs.org/t/applying-animations-to-character-models-of-differing-height/39801); [bone orientation thread](https://discourse.threejs.org/t/how-to-solve-the-problem-of-skin-distortion-caused-by-different-orientations-of-model-bones-during-animation-migration/62883)
- **three-vrm's Mixamo-to-VRM example:**
  - maps Mixamo bone names to VRM humanoid names;
  - converts each quaternion key as `parentRestWorldRotation × key × restWorldRotation⁻¹` onto *normalized* bones (identity rest);
  - scales hips position by `vrmHipsHeight / motionHipsHeight`.

  `@pixiv/three-vrm` 3.6.0 was released 2026-11-24. — [loadMixamoAnimation.js](https://github.com/pixiv/three-vrm/blob/dev/packages/three-vrm/examples/humanoidAnimation/loadMixamoAnimation.js); [npm](https://www.npmjs.com/package/@pixiv/three-vrm)
- **`GLTFExporter` (r184)** exports "textures, skins, skeletons, morph targets, animations, lights, and/or cameras". r184 added `EXT_texture_webp` and made attribute prefixes more robust. — [r184 GLTFExporter.js](https://github.com/mrdoob/three.js/blob/r184/examples/jsm/exporters/GLTFExporter.js); [r184 notes](https://github.com/mrdoob/three.js/releases/tag/r184)
- **Meshy's rigging API** (earlier notes) needs textured models facing +Z, rigs bipeds or quadrupeds, and outputs a 24-bone skeleton by default (or Mixamo, UE5, Unity or Rigify templates). — [Meshy rigging docs](https://docs.meshy.ai/api/rigging)

### Inferences
- **Code-built body with a library-compatible skeleton:** build the skeleton in code in a T-pose with every bone's local rotation set to identity and bones aligned to world axes. Name bones with VRM humanoid names (hips, spine, chest, neck, head, leftUpperArm…). Optionally add `tail1..N`, `earL`, `earR` and hair tufts. Then:
  - any Mixamo, Meshy-template or BVH clip is retargeted with the three-vrm formula plus a hips-height scale;
  - clips feed the pose controller as targets, so seams are still impossible;
  - the procedural layers (look-at, IK, tail springs, face) apply on top.

  This gives "best of both" for complex actions a pose table does poorly (a big laugh, a stretch, a tantrum).
- **Non-human proportions:**
  - **The child** (big head, short limbs): rotations transfer well, but hand contacts (hands to face, hands on hips) miss because arms are short. Fix with IK targets relative to the head or hips, and scale hip translation.
  - **The upright cat:** the humanoid upper body transfers; the legs need a choice. Comic cats usually stand plantigrade-like, so humanoid leg rotations work if the cat's leg bones are humanoid-shaped. A digitigrade leg (extra segment) will not map one-to-one and should be driven by IK from the humanoid foot target. The tail is always procedural.
- **Exporting to an auto-rigger:** `GLTFExporter` can hand a code-built mesh to Meshy or Tripo. That only makes sense to get *library animation* through a vendor's pipeline (Meshy's animation API requires its own rig). The vendor then imposes its skeleton and weights, discarding the advantage of code-known parts. Low value unless the vendor's clip library is the main goal; the other researcher covers that route.
- **An AI mesh driven by code:** the same pose-spring-IK-face stack works on a Meshy or Tripo rig if you first measure its rest pose (bone directions) and build a mapping from "anatomical degrees" to bone-local axes. The face atlas needs a UV island or an added face shell, because AI-textured heads have baked faces. Typical work: paint out the baked face, add shells for eyes and mouth. This hybrid is a good fallback if code-built shapes look too generic.

### Gaps
- I did not test `ossos` or verify its maintenance status. I found no 2025–2026 retargeting library for three.js that handles proportion differences better than SkeletonUtils or the three-vrm formula.
- I found no source on retargeting humanoid clips onto digitigrade or tailed cartoon bipeds in three.js.

## 7. Tools that help an agent iterate

### Takeaway
GUI-centric tools are stale or unnecessary. Theatre.js has had no public release since May 2024. The useful kit is three's own helpers (`CCDIKHelper`, `SkeletonHelper`, the spring-bone helpers), the deterministic `THREE.Timer`, headless capture through Playwright or Chrome, and tests the agent writes itself: continuity, collision and silhouette diffs. Successful code-built projects in 2026 explicitly credit multi-camera visual checks and image diffs, not unit assertions, for catching shape and readability errors.

### Cited Findings
- **Theatre.js:** `@theatre/core` and `@theatre/studio` latest are 0.7.2 (2024-05-19). The public repo was last pushed 2024-08-14. Its README says development moved to a private repo "temporarily", and 1.0 is still promised. — [npm](https://www.npmjs.com/package/@theatre/core); [GitHub](https://github.com/theatre-js/theatre); [ecosyste.ms snapshot](https://awesome.ecosyste.ms/projects/github.com%2Ftheatre-js%2Ftheatre)
- **Timing in three r184:** `Clock` is deprecated since r183 and warns "Please use THREE.Timer instead". `Timer.update(timestamp)` lets `getDelta()` and `getElapsed()` be read many times per step consistently. It supports `setTimescale` and optional Page Visibility via `connect(document)`. — [r184 Timer.js](https://github.com/mrdoob/three.js/blob/r184/src/core/Timer.js); [r184 Clock.js](https://github.com/mrdoob/three.js/blob/r184/src/core/Clock.js); [r183 notes](https://github.com/mrdoob/three.js/releases/tag/r183)
- **Developer tooling:** r184 "Added new DevTools" (#30870) and improved the Inspector's animation panel (#33110). — [r184 notes](https://github.com/mrdoob/three.js/releases/tag/r184)
- **Debug helpers:** `CCDIKHelper(mesh, iks, sphereSize=0.25)` in the IK addon; `WiggleRigHelper` in `wiggle`; limit helpers in three-vrm-springbone. — [CCDIKSolver.js](https://github.com/mrdoob/three.js/blob/r184/examples/jsm/animation/CCDIKSolver.js); [npm wiggle](https://www.npmjs.com/package/wiggle); [three-vrm](https://github.com/pixiv/three-vrm)
- **Agent capture pipelines:** Playwright with headless Chrome and ffmpeg, plus contact sheets, in Claude animation skills. — [claude-animation-skills](https://github.com/artemnovitckii/claude-animation-skills)
- **Visual checks beat assertions:**
  - Insect World used silhouette diffs (single- versus double-sided) to find winding errors and four-camera renders to find unreadable models. [forum](https://discourse.threejs.org/t/insect-world-63-insects-every-mesh-generated-in-code-at-runtime-no-model-files/93516)
  - MoVer's predicate verification ([arXiv](https://arxiv.org/abs/2502.13372)) and the Half Pound Filter's "motion derivative boundary checks" ([arXiv](https://arxiv.org/abs/2602.21702)) are models for automated motion checks.

### Inferences
**Suggested agent harness (all code, no GUI):**
- **URL flags:** `?seed=…&t0=…&dt=1/60&behaviour=wave&frames=48&cams=front,left,right,side`. A single `stepTo(t)` drives a `Timer` manually. `preserveDrawingBuffer` (or `renderer.readRenderTargetPixels`) captures frames into a contact sheet canvas, saved through Playwright.
- **Continuity test:** angular velocity and acceleration per joint from finite differences, a threshold check at each behaviour switch, and a random-schedule fuzz test (100 random switches). Report the worst offender with its joint name and time.
- **Interpenetration test:** capsule proxies per segment, minimum pairwise distance, and the list of violations.
- **Readability test:** a silhouette render (flat black on white) from front and three-quarter views, compared with a stored "approved" silhouette using an image diff. Flags regressions after the agent edits geometry.
- **Light-field preview without the device:** render a 3×3 or 5×1 strip of the actual shifted-frustum views at the Go's view-cone extremes, to catch faces floating, outlines tearing and depth errors.
- **Optional tuning UI:** `lil-gui` (shipped with three's examples) on spring half-lives and pose angles is the lightest "GUI", for the owner to nudge values if wanted. It is not needed in the main loop.

### Gaps
- I found no maintained three.js-specific animation-testing library. All of the above would be bespoke.
- I did not verify current Theatre.js private development or any 2026 release plans.

## 8. Honest verdict: is code-built plus procedural good enough to be the main route?

### Takeaway
Yes, for this project's look and priorities, with caveats. Comic-strip characters are simple shapes with flat colour and ink, the display is small and soft, and "seamless" is the top priority. Code-built bodies with a spring-driven pose controller are arguably the *best* route for seamlessness and for agent autonomy. They give no pops by construction, total control of the face, and a tiny draw-call budget. The weak spots are acting-heavy behaviours (laugh, argue, an expressive walk) and the risk of a generic "toy" look. Those are mitigated by library clips used as pose sources (section 6), by drawn faces, and by a human taste pass. Code-built is the wrong choice when the goal is faithful, organic likeness, realistic human motion, or dozens of choreographed acting beats.

### Cited Findings
- Code-only creature showcases in 2026 (ALIVE, 20 species with rigs, gaits, blinking and catch-steps; Insect World, 60+ species) show the approach scales and stays cheap. Insect World also shows that readability needs visual review. — [ALIVE](https://discourse.threejs.org/t/alive-a-night-farm-fully-procedural-no-assets/94679); [Insect World](https://discourse.threejs.org/t/insect-world-63-insects-every-mesh-generated-in-code-at-runtime-no-model-files/93516)
- Few keyed poses plus procedural layers is a proven production approach (Overgrowth, GDC 2014). — [GDC Vault](https://gdcvault.com/play/1020049/Animation-Bootcamp-An-Indie-Approach)
- LLMs do well with a verifier loop and poorly at judging temporal quality on their own. — [MoVer](https://arxiv.org/abs/2502.13372); [LogoMotion](https://arxiv.org/abs/2405.07065v2); [Animation2Code](https://arxiv.org/abs/2606.28593)
- The engine layer is mature and maintained: three r184 animation system with additive and Bezier support, CCD IK, `manifold-3d`, three-vrm spring bones. — see sections 1–3 for sources.

### Inferences
**Effort estimate for a child and an upright cat with about 15 behaviours each.** These are judgment calls, not measured; "agent hours" means active Claude Code session time.

| Work item | Agent hours | Human hours |
|---|---|---|
| Geometry and skeleton for both characters (parametric parts, SDF blends, rigid skinning, toon and hull, face UV) with screenshot iterations | 6–12 | 1–2 (approve silhouettes and colours) |
| Animation core: spring pose controller, additive layer, gaze, two-bone IK, tail and ear springs with colliders, face atlas system, behaviour state machine | 8–15 | 0 |
| Test harness: deterministic stepping, contact sheets, onion skins, continuity and collision tests, LG strip preview | 4–8 | 0 |
| 30 behaviours (15 × 2) as pose keys plus timing, iterated with sheets and tests | 15–40 (about 0.5–1.5 h each; walks, laughs and arguments take longest) | 4–10 (watch on device, give notes) |
| Expression atlas: drawn by an image model plus cleanup, or procedurally drawn | 2–4 | 1–3 (pick or approve cells) |
| **Total** | **~35–80** | **~6–15** |

- **What it will look like:**
  - Rounded vinyl-toy bodies with clean ink outlines, flat two- or three-band toon shading and drawn comic faces.
  - Motion that is smooth, springy and never pops, at its best in idles, glances, blinks, breathing, sitting, napping, waves, points and reactions. With stepped output it can feel "drawn".
  - Weaker in long walks (they risk looking mechanical), full-body laughs and arguments (they need rhythm and exaggeration that pose tables get only with many iterations), and any hand detail.
  - The cat's tail will be a highlight, because spring chains look alive almost for free.
- **Where it beats the clip route:** seamlessness (springs and targets versus cross-fades between mocap clips), consistent cartoon timing (no "adult mocap on a child" look), face control, a smaller draw and vertex budget across 66 views, and no dependence on paid generators or rig quality.
- **Where it is the wrong choice:**
  - The owner wants a close likeness of specific drawn characters from all angles (complex hair silhouettes, a recognisable muzzle) and will not accept a "toy" interpretation. Use an AI or sculpted mesh driven by the same procedural stack (section 6).
  - The behaviours need many contact-rich interactions (carrying, hugging, tumbling together) or realistic human acting.
  - The behaviour list grows past about 50 choreographed beats, where clip libraries or text-to-motion become cheaper per behaviour.
  - Nobody is available for even a few hours of taste review. Agents cannot reliably judge timing from stills.
- **Recommended plan:** use code-built bodies with a VRM-style normalized skeleton, a spring pose controller as the single source of truth for every bone, drawn face atlases, and procedural secondary motion. Add retargeted library clips only as pose sources for the 3–5 hardest acting beats.

### Gaps
- No published project combines all of these (code-built cartoon biped, spring pose controller, agent-authored behaviours) with an effort log, so the hour estimates are extrapolations.
- There is no perceptual comparison on a Looking Glass between code-built and AI-mesh characters, or between continuous and stepped motion.
