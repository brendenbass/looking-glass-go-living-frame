# Clip-based animated 3D characters for three.js r184 on the Looking Glass Go: services, seamless blending, pipeline and verdict

Research date: 2026-11-26. This file extends `character_creation_and_animation.md` (Approach B). It does not repeat that file's Meshy model list, plan prices, rig-limit summary or library keyword counts. "Meshy library query" means a free, read-only `meshy_list_animations` call through the owner's Meshy MCP server on 2026-11-26. "MCP tool schema" means the parameter definitions that the connected Meshy MCP server publishes for `meshy_rig`, `meshy_animate` and `meshy_text_to_motion`, read the same day. "three r184 source" means files fetched from the `r184` tag of mrdoob/three.js on GitHub. npm versions and dates were read from the npm registry, and GitHub activity from the GitHub API, both on 2026-11-26. No Meshy credits were spent: the only calls made were library listing and a balance check.

## 1. Why clip libraries seam, and what Meshy actually provides for looping, root motion, frame rate, multi-clip files, text-to-motion control, child proportions, quadrupeds and outside meshes

### Takeaway
Meshy's API has **no loop, in-place, root-motion, start-pose or end-pose controls** for library clips or for text-to-motion. The only post-processing is a frame-rate change, a USDZ conversion or an armature extraction, and those outputs come back as FBX or USDZ, not GLB. What Meshy does provide is up to 10 library clips merged into one GLB against one rig, plus 90 library entries whose keys end in `_inplace` (mostly locomotion) and about 20 explicit transition clips (stand↔sit, stand→side-lying, walk→sit). So seamlessness has to be built on the agent's side: an in-place and loop-fixing preprocessing step, a hub-pose state graph and a better blend than three.js's linear crossfade. One important constraint: the **Meshy MCP's `meshy_rig` tool exposes only `input_task_id`/`model_url`/`height_meters`**. Quadruped rigs, other skeleton templates (Mixamo and others) and finger bones are available only by calling the REST API directly.

### Cited Findings
**What makes clips seam (general)**
- Looping a clip that still contains root motion makes the character "snap back" to its start position each loop. The usual fix is an in-place clip plus forward movement applied in code, or reading the root's per-loop displacement. — [three.js forum: root motion snap-back](https://discourse.threejs.org/t/root-motion-walk-animation-snap-back-issue/88379); [three.js forum: looping with root motion](https://discourse.threejs.org/t/looping-skinned-mesh-animation-with-root-motion/5116)
- When the next clip starts at the model's origin, a crossfade "will teleport/slide the model back to the starting location". Stripping root translation from clips is the common workaround. — [three.js forum: not resetting position when crossfading](https://discourse.threejs.org/t/how-to-not-reset-model-position-when-crossfading-animations/27490)
- Golaem's transition guidance: when animations "don't match perfectly", lengthen the transition. Mismatched start and end poses are the main cause of visible blends. — [Autodesk/Golaem: custom animation transitions](https://help.autodesk.com/cloudhelp/ENU/GOLAEM-Maya/files/tutorials/animation-0/playing-motions-sequence/glm_custom-animation-transitions.html)
- Uthana's stitching page says big changes in pose or momentum between two clips "may need manual adjustment" even with generated transitions. Physically compatible clip pairs stitch best. — [Uthana: Stitching](https://uthana.com/product/stitching)

**Meshy Animation API (docs.meshy.ai, checked 2026-11-26)**
- Request: `rig_task_id`, plus exactly one of `action_id`, `action_ids` (1–10 unique) or `motion_task_id`. Optional `post_process.operation_type` is one of `change_fps`, `fbx2usdz` or `extract_armature`. `fps` is one of 24/25/30/60, default 30, and applies only to `change_fps`. — [Meshy Animation API](https://docs.meshy.ai/api/animation)
- `action_ids` returns "one merged file, with one clip per action". Clip order follows the array, and a duplicate clip name gets the `action_id` appended. Post-processing applies to the merged file. — [Meshy Animation API](https://docs.meshy.ai/api/animation)
- Outputs are `animation_glb_url` and `animation_fbx_url`. The processed outputs are `processed_usdz_url`, `processed_armature_fbx_url` and `processed_animation_fps_fbx_url`, so the frame-rate-changed file is **FBX only**. — [Meshy Animation API](https://docs.meshy.ai/api/animation)
- The docs do **not** say whether clips loop, whether they are in place, or whether root motion is included or can be stripped. — [Meshy Animation API](https://docs.meshy.ai/api/animation); the web app guide is silent on these points too — [Meshy Animate guide](https://docs.meshy.ai/en/webapp/guides/animate)
- A text-to-motion clip applied to a rig is named `retarget_clip`. The retarget "can produce a GLB-only result", and sending `post_process` when no FBX exists fails and refunds. — [Meshy Animation API](https://docs.meshy.ai/api/animation)
- Result files have an `expires_at` timestamp: "After it, rig files are gone and you must rig again" (error 404 once expired). — [Meshy Animation API](https://docs.meshy.ai/api/animation)
- Rig-type matching: a quadruped animation works on any quadruped rig, whatever animal its category names. A mismatch returns 400. — [Meshy Animation API](https://docs.meshy.ai/api/animation)

**Meshy library query (2026-11-26)**
- `search: "inplace"` returns **90 clips** with keys ending `_inplace`. They are mainly walks, runs and strafes, such as `Casual_Walk_inplace` (613), `walking_2_inplace` (692), `Sneaky_Walk_inplace` (671), `Skip_Forward_inplace` (668), `Walk_Backward_inplace` (679), `Crawl_Backward_inplace` (622) and `Jazz_Hands_inplace` (639). Non-`_inplace` twins of several of them also exist, for example `Crawl_Backward` (549) and `Run_to_Walk_Transition` (116) beside `_inplace` (667). — [Meshy animation library](https://www.meshy.ai/animation-library) (via MCP)
- Explicit transition clips (`search: "to "`): Sit to Stand F/M (52, 53, 360), Stand to Sit M (57), Step to Sit (58), Walk to Sit (60), Stand to Side Lying (370), Angry to Tantrum Sit (368), Idle to Push Up / Push Up to Idle (324/328). Related clips: Kneel on One Knee and Stand (365), Look Back and Sit (359), Stand Clap and Sit Down (299), Sitting Clap (354), Wake Up and Look Up (271). — [Meshy animation library](https://www.meshy.ai/animation-library) (via MCP)
- Idles: 63 matches for "idle", including Idle and Idle 1–15 (0, 11, 12, 243–254, 599), Chair Sit Idle F/M (32/33) and Idle Turn Left/Right (576/586). Quadruped idles include Cat-Idle (1055), Cat-Get Up from Lying on Side (1056) and Leopard-Idle01 (1182). — [Meshy animation library](https://www.meshy.ai/animation-library) (via MCP)
- Only 5 clips have "Loop" in the name (Ladder Climb Loop, Leopard/Wolf Jump-Loop, Leopard Roar-Loop variants). The library listing carries **no loop or in-place metadata fields**: only `action_id, name, key, category, sub_category, preview_url, rig_type`. — [Meshy animation library](https://www.meshy.ai/animation-library) (via MCP)
- "Look" clips are all look-around or look-back actions; none is "look at camera". — Meshy library query (via MCP)

**Meshy Rigging API (outside meshes, child proportions, quadrupeds)**
- `model_url` accepts **GLB only** ("Only `.glb` is supported"): up to 400 MB by URL or 100 MB as a data URI. The model must be textured, a humanoid or four-legged animal with "a clearly defined limb and body structure", at most 380,000 triangles, facing **+Z**. — [Meshy Rigging API](https://docs.meshy.ai/api/rigging)
- `animation_type` is `biped` (default) or `quadruped`. `height_meters` defaults to 1.7 for bipeds; for quadrupeds, 0 or omitted keeps the model's own size. `skeleton_template` (biped only) is one of `meshyrig` (24 bones, centimetres), `mixamo`, `ue5_mannequin`, `max_biped`, `unity_humanoid`, `maya_human_ik`, `blender_rigify_basic_human`, `cc5_hd_neutral_base` or `daz_genesis9`. `include_fingers` is biped only. — [Meshy Rigging API](https://docs.meshy.ai/api/rigging)
- The docs never mention child or big-head proportions. A failed pose estimation returns 422 (no charge). The web guide says a T-pose or A-pose rigs best. — [Meshy Rigging API](https://docs.meshy.ai/api/rigging); [Meshy Animate guide](https://docs.meshy.ai/en/webapp/guides/animate)
- Quadruped rigs may return empty walking and running URLs, and the task still succeeds. — [Meshy Rigging API](https://docs.meshy.ai/api/rigging)
- **MCP gap:** the `meshy_rig` tool schema accepts only `input_task_id`, `model_url`, `height_meters` and the deprecated `texture_image_url`. Its description says "≤300,000 faces" (the REST docs say 380,000 triangles). It has **no `animation_type`, `skeleton_template` or `include_fingers`**. `meshy_animate` exposes `action_id`/`action_ids`/`motion_task_id` and `post_process`. — MCP tool schema (Meshy MCP server, read 2026-11-26)
- The web app guide says quadrupeds "come with a walking animation" and that the preset library and text-to-motion are humanoid-only. This conflicts with the API, which serves quadruped library clips (leopard, cat, dog and others) for quadruped rigs. — [Meshy Animate guide](https://docs.meshy.ai/en/webapp/guides/animate); [Meshy Animation API](https://docs.meshy.ai/api/animation)

**Meshy Text-to-Motion**
- Parameters are only `prompt` (≤400 chars), `mode` (`prime` FBX / `swift` BVH) and `duration` (2–10 s in 0.5 s steps). There is **no loop, in-place, start-pose, end-pose, fps or seed** parameter, and nothing is said about skeleton naming or quadrupeds. — [Meshy Text-to-Motion API](https://docs.meshy.ai/api/text-to-motion)
- A text-to-motion clip only applies to biped rigs (`motion_task_id`). Meshy copies the clip when the animation task is created, so later expiry of the motion task does not matter. — [Meshy Animation API](https://docs.meshy.ai/api/animation)

**Account context:** the connected Meshy account showed its credits [private] on 2026-11-26 — `meshy_check_balance` (free).

### Inferences
- **Root motion in Meshy clips:** the library keeps parallel `_inplace` and non-`_inplace` versions of locomotion clips, which strongly suggests that ordinary clips *do* carry hips translation. Expect walks, sit-downs and turns to move the hips in X/Z. Use the `_inplace` twin where one exists. For everything else, strip hips X/Z at import (§5) and keep Y. This needs one test download to confirm (see Gaps).
- **Looping:** the "Idle N" clips are probably authored as cycles, but nothing guarantees first frame = last frame. Treat every clip as "maybe loopable" and measure it (§5 has a pose-distance check). Fix seams with a short wrap-around blend at preprocessing time, or with Uthana's `create_looped_motion` (§2).
- **Pacing:** the frame rate is fixed per file (30 fps by default). Pacing differences between clips (a fast mocap idle beside a slow one) are a timing problem, not a frame-rate problem. `AnimationAction.timeScale`/`setDuration` and `warp` handle them at runtime.
- **Multi-clip files:** request clips for one character in batches of ≤10 per `meshy_animate` call (3 credits per clip). All clips from the same `rig_task_id` share an identical skeleton, so they can sit in one mixer even when they arrive in several GLBs.
- **Rig expiry is a pipeline hazard.** New clips need the original `rig_task_id`. Once its files expire, a re-rig (5 credits) may produce slightly different bone rest transforms, and clips made against rig A will not exactly match mesh B. Generate every clip you expect to need soon after rigging, archive the rigged GLB and every animation GLB locally, and record the `rig_task_id` with its expiry.
- **Child proportions:** set `height_meters` to the character's intended height (for example 1.0–1.2 for the small child) so hips translation in retargeted clips scales with the leg length. Mocap timing will still read as adult. Big heads should rig if the limbs are clear, but this is unverified.
- **Quadruped through the agent:** quadruped rigs, Mixamo-template rigs and finger bones need a direct `curl` to `POST /openapi/v1/rigging` with `animation_type`, `skeleton_template` or `include_fingers`, using the same API key the MCP uses. The MCP alone cannot do it.
- **Outside meshes:** an agent can rig a mesh made elsewhere (Tripo, Hunyuan, hand-modelled) by passing a GLB as a base64 data URI (≤100 MB) or a public URL. It must be textured, ≤380k triangles, face +Z and preferably be in a T-pose or A-pose.

### Gaps
- Not verified without spending credits: whether non-`_inplace` Meshy clips contain hips X/Z translation, whether "Idle N" clips close (first frame = last frame), the exact GLB frame rate and keyframe density, and the bone names of the 24-bone `meshyrig`. A single 3-credit animation of an existing rig, or a free re-download of an earlier animation task (download needs the owner's go-ahead), would settle all four.
- How long Meshy rig and animation files live before `expires_at` was not stated in the docs fetched.
- No source tested Meshy rigging on child or big-head proportions or on an upright cat.

## 2. Alternatives and complements (late 2026): status, price, agent access, formats, looping and transitions, retargeting to arbitrary skeletons

### Takeaway
For **seamless transitions with an agent and no GUI**, the standout complement is **Uthana**. Its GraphQL API and hosted MCP (`https://mcp.uthana.com/mcp`, OAuth, `claude mcp add`) offer:
- generated **stitch transitions** between two clips (0.1–3 s);
- **closed-loop generation** (`create_looped_motion`);
- `in_place=true` and `fps=24/30/60` on download;
- automatic retargeting onto an uploaded rigged biped (for example the Meshy-rigged GLB).

Prices are $0.10/s for text-to-motion, $0.01/s for stitching or looping, and $0.15 per auto-rig, with $5 of free credit. It is biped-only.

Kimodo (NVIDIA, open) is the only generator found that takes **full-body keyframe constraints**, so it could produce hub-to-hub in-betweens and loops. But it needs a CUDA GPU, outputs a SOMA 77-joint skeleton, and is not practical on a fanless Mac.

The other services fall short:
- Mixamo, AccuRig and Cascadeur are GUI-only for this purpose; AccuRig is also Windows-only.
- SayMotion has good loop tools, but its API is partner-only.
- HY-Motion explicitly does not support loops, in-place output or animals.
- Tripo's API has `animate_in_place`, but its current-rig presets are few (11 biped, and only a walk for quadrupeds).
- Anything World is the only agent-callable service with cat-specific animal clips (lie down, get up, lying idle), but its API is "experimental".

### Cited Findings
**Uthana (checked 2026-11-26)**
- Prices:
  - Text-to-Motion 3.0 and 3.0 Lite: $0.10/s; 3.0 Mini: $0.075/s
  - Video-to-Motion 3.0: $0.06/s
  - Locomotion: $0.02/s
  - Auto-rigging: $0.15 per rig
  - Stitching and looping: $0.01/s of output
  - "New accounts start with $5 of free credit". Purchased credits don't expire.

  — [Uthana llms.txt](https://uthana.com/llms.txt)
- Stitch & loop API is marked "Preview, unstable".
  - `stitch(input)` takes `character_id` and exactly two `steps`, each with `motion_id` and optional trims in frames or seconds.
  - Transition fields: `transition_duration_seconds` (default 1.0, range 0.1–3, rounded to 20 Hz), `transition_forward_meters`/`transition_right_meters` and `transition_facing_degrees`. Omitting placement gives "automatic continuation".
  - `create_looped_motion` takes `loop_mode` `closed` (cyclical) or `open` (progressive), plus `trim_start_pct`/`trim_end_pct`, `zone_duration` (default 2.0 s) and `zone_mode` `modify`|`extend`.
  - Stitching is synchronous; allow ≥420 s in an MCP host.

  — [Uthana: Stitch & loop motions](https://uthana.com/docs/api/capabilities/stitch-loop-motions)
- The stitch transition is "generated skeletal motion rather than a simple cross-fade between two playbacks". Output is FBX or GLB with editable keyframes. — [Uthana: Stitching](https://uthana.com/product/stitching)
- Download query parameters: `fps` 24/30/60; `in_place` (removes horizontal root motion; FBX, GLB and BVH); `no_mesh` (`true`/`false`/`minimal`); `torso_only`; `speed_multiplier` (>0, ≤2.0). Retargeting happens automatically when downloading with a `characterId`. There is a motion-only GLB endpoint, `/motion/animation/motion_viewer/{characterId}/{motionId}/glb/...`. — [Uthana: Downloading a motion](https://uthana.com/docs/api/capabilities/downloading-motion); [Uthana: Retargeting](https://uthana.com/docs/api/capabilities/retargeting)
- Character upload: `.fbx`/`.glb` under 30 MB.
  - If the character already has a skeleton, auto-rig is skipped (`auto_rig: false` is available). Retargeting needs pelvis, hips and shoulders.
  - Auto-rig requires "a recognizable bipedal humanoid structure". Heads "so oversized they would interfere with standard humanoid skeletal mapping" are a problem, though "slight stylization, such as cartoon characters" is fine.
  - Large tails or wings are problematic; "Small appendages are OK, such as cat ears."

  — [Uthana: Auto-rig and add character](https://uthana.com/docs/api/capabilities/auto-rig-and-add-character)
- Hosted MCP: `https://mcp.uthana.com/mcp`, with OAuth (`mcp:read`, `mcp:write`). The Claude Code setup is `claude mcp add --transport http uthana https://mcp.uthana.com/mcp`, then `/mcp` to sign in. Hosted sign-in for Claude Code is marked "Not yet verified". The service does not enforce per-request budgets. Download links expire after 15 minutes. — [Uthana: Hosted MCP](https://uthana.com/docs/api/capabilities/hosted-mcp)

**DeepMotion SayMotion**
- SayMotion v2.4 (2024-10-08) added "AI Loop", which matches start and end with a transition period up to 8 s. Root Fix modes are Locked (idles), Blend Horizontal (walks), Blend Altitude and Blend Orientation. It also added a Loop Repetitions Generator and AI Merge/Inpainting. — [DeepMotion blog](https://deepmotion.com/post/saymotion-v2-4-loop-refine-rerun)
- "SayMotion API access is currently limited to verified partners." It lists text-to-animation, inpainting and custom character upload; loop, merge and retarget are not listed for the API. — [SayMotion API](https://deepmotion.com/saymotion-api)

**Tripo (official API v3)**
- `POST https://openapi.tripo3d.com/v3/animations/retarget` takes `input` (the rigged task), `animation` or `animations` (≤5), `out_format` `glb`|`fbx`, `export_with_geometry` and **`animate_in_place` (default false)**.
- Presets by rig version:
  - Rig v3.0-20260909 biped: idle, walk, run, dive, climb, jump, slash, shoot, hurt, fall, turn.
  - Quadruped (v2.5/v3.0): only `preset:quadruped:walk`.
  - The legacy rig v1.0-20240301 has 90+ biped presets, including `laugh_01/02`, `sit`, `wave_goodbye_01/02`, `look_around`, `clap`, `angry_01–03`, `scratch` and `standing_relax`.
- The page shows a sample of 10 credits per animation and says nothing about looping. — [Tripo docs: Animation Retarget](https://developers.tripo3d.com/en/docs/animations-retarget)
- Rig types include biped, quadruped and hexapod (Aliyun reference), plus octopod, avian, serpentine and aquatic (resellers). The docs recommend running "Rig Check" first. — [Aliyun Tripo auto-rig reference](https://help.aliyun.com/en/model-studio/tripo-auto-rig-api-reference); [WaveSpeed Tripo rig](https://wavespeed.ai/models/tripo3d/rig)
- A reseller lists about $0.30 per rig plus $0.12 per animation (reseller price, not official). — [WaveSpeed Tripo animate](https://wavespeed.ai/models/tripo3d/animate) (via search snippet)

**Anything World**
- The processing API is "currently **experimental**". `POST /rig` takes about 3 min and `POST /animate` about 10 min; `/animate-processed` adds extra animations.
- Inputs: OBJ/GLB/GLTF/FBX/DAE plus textures. Parameters: `model_type` (for example "cat", recommended over auto-classify "especially for best results in animal animation"), `symmetry` and `auto_classify`.
- Animated output: FBX and GLB.
- Extra cat animations: `lie_down`, `lying_down_idle`, `get_up_from_lying_down`, `bite_attack`, `paw_attack`. Dogs and horses have their own sets.
- A free monthly credit allowance applies; more credits can be bought.

  — [Anything World REST API reference](https://anything-world.gitbook.io/anything-world/api/rest-api-references)

**Mixamo**
- There is still no official API: "only available on the web". Community batch-download scripts that set "in place" and "mirrored" are reported as outdated after site changes. — [Adobe community: Mixamo API](https://community.adobe.com/questions-696/is-there-a-way-to-download-mixamo-anims-via-an-api-589735); [Unreal forum: in-place batch script](https://forums.unrealengine.com/t/retargeting-mixamo-in-place-animation-to-epic-skeleton/81321)
- An aggregator showed no outages in the last 30 days (undated page). The June 2025 and September 2025 breakages are documented. — [IncidentHub](https://incidenthub.cloud/status/adobe/creative-cloud-mixamo); [Adobe community](https://community.adobe.com/questions-696/mixamo-is-down-24-september-2025-589891)

**Reallusion AccuRig / ActorCore**
- AccuRig 2.0 (July 2025) is free and **Windows 8+** only. Export needs a free ActorCore account. It gives in-app access to 4,500+ ActorCore motions, but Reallusion said those motions can only be used inside AccuRig. — [CG Channel](https://www.cgchannel.com/2025/07/rig-and-animate-3d-characters-for-free-with-accurig-2-0/)
- A user request for a headless or server API was "passed to the ActorCore team" with no follow-up. — [Reallusion forum](https://forum.reallusion.com/Topic541987.aspx)

**Cascadeur**
- Python scripting (the `csc` module) runs inside the app; sample scripts ship in the install folder. — [Cascadeur help](https://cascadeur.com/help/tools/animation_tools/python_scripting_in_cascadeur)
- Cascadeur 2026.2 (August 2026) previews additive animation layers, easing controls and "Python workflow updates". I found no headless or batch mode. — [Digital Production](https://digitalproduction.com/2026/08/03/cascadeur-2026-2-adds-animation-layers/)

**Kimodo (NVIDIA)**
- Apache-2.0 code (repo pushed 2026-10-15). Models SOMA-RP v1.2 (2026-10-15) and v1.1/v1 are under the NVIDIA Open Model licence; SMPL-X is R&D-only.
- Controls: text plus "full-body pose keyframes, end-effector positions/rotations, 2D paths, and 2D waypoints".
- CLI: `kimodo_gen` with `--constraints`, `--duration`, `--seed`, and `--no-postprocess` to disable foot-skate cleanup.
- Output: NPZ with local and global rotations and `foot_contacts` (AMASS NPZ for SMPL-X, MuJoCo CSV for G1). Inputs and outputs use the SOMA 77-joint skeleton (breaking change 2026-03-19).
- Needs about 17 GB VRAM, or under 3 GB with `TEXT_ENCODER_DEVICE=cpu`. Tested on RTX 3090/4090/A100 and developed on Linux.

  — [Kimodo README](https://github.com/nv-tlabs/kimodo); [Kimodo constraints docs](https://research.nvidia.com/labs/sil/projects/kimodo/docs/key_concepts/constraints.html)
- The same README points to NVIDIA "MotionBricks", a real-time framework specialising in "fast and robust motion in-betweening". — [Kimodo README](https://github.com/nv-tlabs/kimodo)

**Tencent HY-Motion 1.0**
- The README lists as **not supported**: "Non-humanoid Characters", "Multi-person Interactions" and "Special Modes: Seamless loop or in-place animations". VRAM is 26 GB (1.0B) or 24 GB (Lite). A video-to-motion offshoot, FlowHMR, was added 2026-10-30. — [HY-Motion README](https://github.com/Tencent-Hunyuan/HY-Motion-1.0)
- Licence: the "Tencent HY-Motion 1.0 Community License" (release date 2025-12-30) "does not apply in the European Union, United Kingdom and South Korea"; a separate licence is needed above 1M MAU. — [HY-Motion License.txt](https://github.com/Tencent-Hunyuan/HY-Motion-1.0/blob/master/License.txt)

### Inferences
Comparison for this project, as of 2026-11-26. "Agent" means drivable from a script or MCP with no GUI.

| Service | Agent | Loop control | Transitions | In-place | Retarget target | Quadruped/cat | Cost signal |
|---|---|---|---|---|---|---|---|
| Meshy (MCP + REST) | Yes | None | Library transition clips only | `_inplace` clip variants | Its own rig per mesh (biped templates incl. Mixamo; quadruped via REST) | Quadruped library on a separate rig; text-to-motion biped-only | 3 cr/clip, 10+3 per text-to-motion clip |
| **Uthana** (GraphQL + hosted MCP) | Yes | `create_looped_motion` closed/open | **Generated stitch 0.1–3 s** | `in_place=true` | Any uploaded biped with pelvis/hips/shoulders | No | $0.10/s generation, $0.01/s stitch/loop, $5 free |
| Tripo v3 | Yes (REST) | None | None | `animate_in_place` | Its own rig | Quadruped walk only | ~10 credits/clip (official sample) |
| Anything World | Yes (experimental REST) | Not documented | None | Not documented | Its own rig | **Cat lie/get-up/idle** | Free monthly credits, then paid |
| Mixamo | No (GUI) | Library clips | None | Checkbox | Mixamo skeleton | No | Free |
| AccuRig/ActorCore | No (Windows GUI) | — | — | — | — | No | Free; motions in-app only |
| Cascadeur | No (GUI, in-app Python) | Manual | Manual/AI-assisted | — | — | Manual | Paid tiers (not checked) |
| SayMotion | Partner-only API | **AI Loop** (root lock modes) | Merge/inpainting | Root lock | Its own characters | No | Credit-based |
| Kimodo | CLI, CUDA only | Pin start = end keyframe | **Keyframe in-betweening** | Root trajectory constraints | SOMA-77 → needs retarget | No | Free, needs a GPU (cloud) |
| HY-Motion | CLI, 24 GB GPU | Not supported | No | Not supported | SMPL-based → needs retarget | Not supported | Free, licence territory limits |

- **Best seamless-transition complement:** upload the Meshy-rigged GLB to Uthana as a character (no auto-rig needed, since it already has a skeleton), so Uthana retargets everything onto that exact skeleton. Then:
  - use `create_looped_motion(loop_mode: closed)` on idles;
  - use `stitch` to *generate* hub-to-behaviour transitions where a crossfade would look wrong, such as stand→sit-on-shelf-edge or sit→lie;
  - download with `in_place=true&fps=24`.

  At $0.01/s, stitching all transitions for both characters costs cents. The risk is that a Meshy `meshyrig` skeleton may not map cleanly (Uthana needs pelvis, hips and shoulders, which a 24-bone humanoid should have). Test with the $5 free credit first.
- **Cat on all fours:** no service retargets biped clips onto a quadruped skeleton. The realistic options are:
  - two rigs and two meshes, swapped at a matched pose: a Meshy quadruped rig through REST, or Anything World's cat rig with cat-specific lie-down, get-up and lying-idle clips;
  - keeping the biped rig and using biped "crawl" clips (Meshy 340, 549, 622) for brief four-legged moments.

  The biped-crawl route keeps one skeleton (blendable) but looks like a person crawling, not a cat.
- Kimodo's full-body keyframe constraints are the right *technology* for "transition from hub pose A to hub pose B in N seconds" and "loop that starts and ends at the hub pose". Running it means a rented NVIDIA GPU plus a SOMA→Meshy retarget step, which is more work than Uthana's stitch for the same result.

### Gaps
- I did not verify Uthana stitch quality on stylized or child-proportioned rigs, or whether a Meshy `meshyrig` GLB uploads without auto-rig. Uthana's MCP tool names were not listed on the docs page.
- Not verified: Tripo official per-credit dollar pricing; Anything World's numeric free allowance and paid rates; Cascadeur 2026 prices and whether its Python can run headless.
- Kimodo on Apple Silicon (MPS) and Kimodo BVH/FBX export for SOMA were not verified.
- I found no service that guarantees loopable output from text-to-motion in one call; Uthana's loop is a second, post-generation step.

## 3. Runtime blending in three.js r184: crossfades, warping, synchronised locomotion, additive layers, loop fixes, hub-pose graph, pose matching, inertialization, root motion, 12 fps stepping, crossfade lengths, state-machine helpers

### Takeaway
three.js r184's mixer gives:
- **linear** weight crossfades (`crossFadeTo`, optionally with `warp`);
- loop events for phase-synchronised switches;
- additive clips (`makeClipAdditive`, which works in place);
- `subclip` for trimming.

It has no inertialization, no easing, no layers or masks, and no root-motion extraction.

One sharp edge: whenever the summed weight of the actions driving a bone is below 1, the mixer fills the remainder with the **bind (rest) pose**. Overlapping fades, fade-outs without a matching fade-in, and clips missing some bone tracks all make the character sag toward T-pose.

The most reliable design is a hub-pose graph where every behaviour starts and ends in a shared pose, plus a small custom **dead-blending** pass layered over the mixer's output: snapshot the outgoing pose and velocity, extrapolate with decay, then smoothstep into the new clip over about 0.15–0.25 s. Run the mixer on a 12 Hz tick for a drawn look. The only maintained state-machine helper found (animouse) is a one-star, single-author package.

### Cited Findings
- `crossFadeTo(fadeInAction, duration, warp = false)` delegates to `fadeInAction.crossFadeFrom(this, …)`. Fades write two weight keyframes at `now` and `now + duration`.
- With `warp`, the time scales of both actions ramp so their loop durations match: the outgoing action goes from 1 toward `clipOut/clipIn`, and the incoming one from `clipIn/clipOut` to 1.
- When a fade ends at 0, the action is disabled. `syncWith(action)` copies `time` and `timeScale`. `halt(d)` warps to 0. `setDuration` and `setEffectiveTimeScale` cancel warping.

  — [three r184 AnimationAction.js](https://github.com/mrdoob/three.js/blob/r184/src/animation/AnimationAction.js)
- Fade and warp ramps use a **`LinearInterpolant`** (the mixer's control interpolants). — [three r184 AnimationMixer.js](https://github.com/mrdoob/three.js/blob/r184/src/animation/AnimationMixer.js). A forum user reports the linear blending looks abrupt at the edges; the suggested fix is to "animate the animation weights" yourself. — [three.js forum: smooth fading](https://discourse.threejs.org/t/smooth-fading-between-animation-clips/10189)
- `PropertyMixer.apply`: `if ( weight < 1 ) { // accuN := accuN + original * ( 1 - cumulativeWeight ) … }`. In other words, a deficit in total weight is filled with the property's **original (bind) value**. Quaternions are mixed by successive `slerpFlat`, and additive actions are applied on top. — [three r184 PropertyMixer.js](https://github.com/mrdoob/three.js/blob/r184/src/animation/PropertyMixer.js)
- `LoopOnce` uses zero-slope endings at the clip ends and stops, and `clampWhenFinished` holds the last frame. `LoopRepeat` uses `WrapAroundEnding` at internal loop seams, so interpolation wraps from the last keyframe to the first. The mixer emits `'loop'` (with `loopDelta`) and `'finished'` events. — [three r184 AnimationAction.js](https://github.com/mrdoob/three.js/blob/r184/src/animation/AnimationAction.js)
- `AnimationUtils.subclip(clip, name, startFrame, endFrame, fps = 30)` clones the clip, keeps keys in `[start, end)` and shifts times to 0.
- `makeClipAdditive(targetClip, referenceFrame = 0, referenceClip = targetClip, fps = 30)` subtracts the reference pose (multiplying quaternions by the conjugate) **in place**, sets `blendMode = AdditiveAnimationBlendMode` and returns the same clip.

  — [three r184 AnimationUtils.js](https://github.com/mrdoob/three.js/blob/r184/src/animation/AnimationUtils.js)
- The official blending example's `synchronizeCrossFade` waits for the outgoing action's `'loop'` event before crossfading. `executeCrossFade` sets the incoming weight to 1, sets `time = 0`, then calls `crossFadeTo(end, duration, true)`. The additive example calls `makeClipAdditive(clip)` and `subclip(clip, name, 2, 3, 30)` for pose clips. — [webgl_animation_skinning_blending (r184)](https://github.com/mrdoob/three.js/blob/r184/examples/webgl_animation_skinning_blending.html); [webgl_animation_skinning_additive_blending (r184)](https://github.com/mrdoob/three.js/blob/r184/examples/webgl_animation_skinning_additive_blending.html)
- The built-in engine has no animation layers; "you can kinda fake it by stripping out tracks for some bones". — [three.js forum: Animation Layers](https://discourse.threejs.org/t/animation-layers/89851)
- Step interpolation exists via `track.setInterpolation(THREE.InterpolateDiscrete)`. — [three.js KeyframeTrack docs](https://threejs.org/docs/pages/KeyframeTrack.html)
- **Dead blending** (Daniel Holden, 2023-02-25):
  - At transition, store the source pose and velocity (`ext_x = src_x; ext_v = src_v; ext_t = 0`).
  - Each frame, decay the velocity with an exact damper, integrate, and blend with `alpha = smoothstep(ext_t / blendtime)`. Rotations use a slerp that tracks a stored direction to avoid side-switching pops.
  - It needs only the current pose and its velocity (finite differences work), not the destination's velocity.
  - The article calls 0.2 s a "normal blend time"; long blends make the extrapolation produce "crazy poses".

  — [Holden: Dead Blending](https://theorangeduck.com/page/dead-blending)
- Unreal ships an experimental Dead Blending node as a drop-in for Inertialization. Holden finds it "generally produces better-looking blends", especially between very different poses. Epic describes it as extrapolating the outgoing animation and cross-fading. — [Holden: Dead Blending node in UE](https://theorangeduck.com/page/dead-blending-node-unreal-engine); [Epic: FAnimNode_DeadBlending](https://dev.epicgames.com/documentation/unreal-engine/API/Runtime/Engine/FAnimNode_DeadBlending)
- **Half Pound Filter** (Sumo Digital, arXiv 2026-02-25) is a filter-based blend with no overshoot and a "no tuning" default of fc 1–5 Hz.

  | Method | MSE (fixed) | MSE (auto-trigger) |
  |---|---|---|
  | Crossfade | 0.0259 | 0.0215 |
  | Dead blending | 0.0054 | 0.0035 |
  | Inertialization (Bollo) | 0.0017 | 0.0005 |
  | HPF | 0.0032 | 0.0006 |

  Only pseudocode is published, with no repository. — [arXiv 2602.21702](https://arxiv.org/html/2602.21702)
- I found **no three.js inertialization or dead-blending implementation** in searches; the answers point to implementing it yourself. — [search: three.js forum results](https://discourse.threejs.org/t/how-to-transition-between-animations-smoothly/16004)
- Blend-length references:
  - Holden: 0.2 s is normal ([Dead Blending](https://theorangeduck.com/page/dead-blending)).
  - Unreal's default transition is about 0.2 s ([UE forum](https://forums.unrealengine.com/t/animation-transition-blend-duration-question/128328)).
  - "0.2–0.4 are usually reasonable" ([modding reference](https://wazabears-salami-factory.readthedocs.io/en/docs_themes/_sources/reference/modding/animation-blending.rst.txt)).
  - A fade is "usually short—a quarter of a second or less" ([Packt chapter](https://subscription.packtpub.com/book/business-and-other/9781800208087/12)).
  - I found no cartoon-specific source.
- **animouse** is an MIT "Lightweight animation state machine for Three.js". Latest 0.10.0 was published 2026-11-16, with peer dependency `three >=0.157.0 <0.188.0`. It has clip states, 1D/polar/freeform blend trees, event, automatic and data-driven transitions, and normalized-time events. Its README does not cover root motion, inertialization, locomotion sync or easing. The GitHub repo had **1 star** (pushed 2026-11-24). — [npm registry](https://www.npmjs.com/package/animouse); [README 0.8.0](https://unpkg.com/animouse@0.8.0/README.md); [GitHub](https://github.com/jango-git/animouse)
- Version context: three r184 was published 2026-04-16; the latest is r187 (2026-10-30). The project pins `three@0.184.0` and `@lookingglass/webxr@0.6.0`. — npm registry; `living-frame/package.json`

### Inferences
**Recommended runtime design (agent-implementable, about 300–500 lines of TypeScript)**
1. **Hub-pose graph per character.** Hubs are:
   - **Stand** (idle loop)
   - **Sit** (sit-idle loop)
   - **Lie** (nap loop)
   - **Fours** (cat only, on its quadruped model)

   Each behaviour is one of three kinds:
   - a *loop at a hub*: idle variants, nap, argue-gesture loop;
   - a *one-shot hub→hub* clip: wave, point, laugh, react, look-at-viewer, each starting and ending at its hub pose;
   - a *transition clip* between hubs: Meshy 57 Stand→Sit, 53/52 Sit→Stand, 370 Stand→Side-Lying, Cat-Get-Up 1056, Leopard get-up 1183; or Uthana-stitched.

   The scheduler only switches at hubs. A one-shot is queued and starts when the current loop passes a hub-compatible frame, using the `'loop'` event as `synchronizeCrossFade` does, or a nearest pose-matched frame.
2. **Pose-matched entry points (offline).** For each loop clip, compute a pose-distance curve against the hub pose and store the best 2–4 "exit frames". At runtime, wait until `action.time` crosses the next exit frame, then transition. For one-shots, trim start and end to the frames closest to the hub with `subclip`, so blends start from nearly identical poses and can be short (0.1–0.2 s).
3. **Never let weights sum below 1.**
   - Use one base "layer": at most two actions with non-zero weight, always crossfaded (never a bare `fadeOut`).
   - Give every clip the *same track set*: an offline step adds constant tracks for bones a clip lacks (fingers, tail, extra hair bones), using the hub pose's values. Otherwise those bones sag to bind pose during and after blends (PropertyMixer behaviour).
   - Stop an action only after its fade ends.
4. **Dead blending over the mixer (replaces three's linear fade).** Keep the mixer for clip sampling, but do transitions as instant switches (`prev.stop(); next.reset().play()`) and hide them with a post-mixer pass:
   - **On switch:** for each bone, snapshot the local quaternion `q0` and angular velocity `ω`, from the last two rendered frames: `ω ≈ 2·log(q_t · q_{t-1}⁻¹)/dt`. Do the same for the hips position and velocity.
   - **Each frame while `t < T`:** decay `ω` (half-life about 0.05–0.1 s) and integrate `q_ext`. Compute `α = smoothstep(t/T)`, set `bone.quaternion = slerp(q_ext, bone.quaternion_from_mixer, α)`, and do the same for hips position.
   - Use `T ≈ 0.15–0.25 s`.

   This gives eased, velocity-continuous transitions without both clips needing to be active. It works identically for clip→clip, clip→procedural and procedural→clip switches, which matters for the hybrid. It is O(bones) per frame (24–65 bones), so the cost is negligible.
5. **Locomotion.**
   - Use in-place walk clips. Drive the character's `Object3D` position along the shelf at `stride_length / cycle_duration`; measure both offline from the non-in-place twin's hips displacement per loop, which prevents foot sliding.
   - Walk↔idle: crossfade at the foot-plant frame (from the offline contact detection, §5), or use Meshy "Walk to Sit" (60) for walk→sit.
   - If two walk speeds are ever blended, use `crossFadeTo(…, warp = true)` or set both actions' normalized phase equal, as in the official example.
6. **Additive layers on top of the base layer.**
   - A breathing or head-bob additive (`makeClipAdditive` on a *clone*, since it mutates the clip) at weight 0.3–1.
   - A "laugh shake" additive on the torso, made from a 1 s subclip.
   - Procedural, post-mixer bone tweaks are better than clips for look-at-viewer (clamped head and neck yaw/pitch toward the camera or the tracked viewer), tail spring, and blink or face changes. Apply them after `mixer.update()` and before render. Masks are faked by removing tracks from the additive clip.
7. **Root-motion locking.**
   - Strip hips X/Z from all clips offline and keep Y (needed for sit-down and lie-down).
   - For transition clips that genuinely move the body (stand→sit backward onto the shelf edge), extract the hips X/Z delta per frame into a separate "root curve", zero it in the clip, and apply the curve to the character object while the clip plays.
   - Rotation about the vertical axis (turns) is handled the same way, with hips yaw split into the object.
8. **Making a non-looping clip loop.**
   - Offline: duplicate the first frame at `t = duration + 1/fps`, then replace the last *k* frames (k ≈ 6–10 at 30 fps) with a smoothstep slerp toward the first frame's pose. This is a "wrap blend", and it removes position and rotation pops.
   - Or use Uthana `create_looped_motion` (closed).
   - Runtime alternative: ping-pong (`LoopPingPong`) suits symmetric idles only, because the motion reverses visibly.
9. **12 fps stepping without breaking blends.** Run all *clip sampling and mixing* on a 12 Hz tick (accumulate `dt`; call `mixer.update(1/12)` and the dead-blend update only on ticks). Run *procedural* layers either on the same tick (the fully "on twos" look, preferred for consistency) or continuously for secondary motion such as tail sway.
   - Blend lengths become multiples of 1/12 s: **2–3 ticks (0.17–0.25 s)** for hub-matched switches, 1 tick for snappy cartoon accents, and 4–6 ticks only for mismatched poses.
   - Because the dead-blend `α` advances on ticks too, the transition reads as drawn in-betweens rather than a mushy dissolve.
   - On the light field, stepping also means the skeleton (bone matrices) changes only 12 times a second. That is visually cleaner across 66 views, where any per-frame jitter shows as shimmer.
10. **Crossfade lengths for cartoon motion (judgment, based on the sources above):**
    - 0.1–0.17 s between hub-matched poses;
    - about 0.2 s as the default;
    - 0.3–0.4 s only where a transition clip is missing.

    Long linear fades are the main source of the "floaty" look; dead blending with smoothstep at 0.2 s looks snappier than a 0.4 s linear fade.
11. **State-machine helper:** write a small bespoke scheduler (hubs, queue, exit frames, dead blend). It is more transparent to an agent than animouse, whose blend trees solve locomotion problems this scene does not have and whose adoption is minimal. If a library is wanted, animouse 0.10.0 supports three up to r187.

### Gaps
- I found no published three.js implementation of inertialization or dead blending to reuse, and no benchmark of perceived quality versus crossfades for stylized characters.
- I found no source on blend lengths specific to cartoon or limited-animation styles.

## 4. Retargeting in three r184: SkeletonUtils.retarget/retargetClip limits, other libraries, and whether one clip library can serve both characters

### Takeaway
`SkeletonUtils.retargetClip` bakes rotation-only tracks plus a hips position track by sampling a source mixer. It maps bones by name and keeps target bone lengths. Forum reports say it mishandles glTF bind matrices and distorts results even between identical rigs, and it is not used in official examples. For this project, **avoid runtime retargeting**: have Meshy, or Uthana, retarget server-side by requesting the same `action_id`s or `motion_task_id` against each character's own rig, at 3 credits per clip per character. Clips can be shared directly between the two Meshy biped rigs only if bone names match *and* rest poses are similar. Even then, the hips height must be rescaled, and the big-head and tail differences are not handled.

### Cited Findings
- `retarget(target, source, options)` options:
  - `names`/`getBoneName` (target→source name map)
  - `hip` (default `'hip'`)
  - `hipInfluence` (default `Vector3(1,1,1)`)
  - `scale` (default 1)
  - `hipPosition`
  - `localOffsets` (per-bone `Matrix4`)
  - `preserveBoneMatrix` (true)
  - `preserveBonePositions` (true, which keeps target bone lengths)
  - `useTargetMatrix` (false)

  `retargetClip(target, source, clip, options)` adds `useFirstFramePosition` (false), `fps` (default: densest track's key count / duration) and `trim`. It outputs **only** a hips `VectorKeyframeTrack` and a `QuaternionKeyframeTrack` for each mapped bone, with no scale tracks, and wraps a Skeleton source in a `SkeletonHelper`. — [three r184 SkeletonUtils.js](https://github.com/mrdoob/three.js/blob/r184/examples/jsm/utils/SkeletonUtils.js)
- Forum thread (May 2024): retargeting a model onto a copy of itself gave a wrong result. sunag: the function is "not being able to deal with the bind matrices of glTF". The `SkeletonHelper` trick was called "definitely a hack". A proposed fix computes offsets from bind (T-pose) matrices; merge status was unconfirmed. An alternative uses rest-pose-relative rotation, "World rotation when resting of parent * Track rotation * Inverse of world rotation when resting", with hips scaled by the hip-height ratio. — [three.js forum: Fixing SkeletonUtils retarget](https://discourse.threejs.org/t/fixing-skeletonutils-retarget-and-retargetclip-functions/65149)
- Other reports:
  - inverted feet and backward hands with `mixamorig` skeletons ([forum](https://discourse.threejs.org/t/skeletonutils-retarget-doesnt-work-with-mixamorig-skeleton-inverted-feet-backward-hands/54892));
  - foot sliding when a clip is shared between models of different height, improved by choosing closer proportions; identical bone sets need no retargeting at all ([forum](https://discourse.threejs.org/t/applying-animations-to-character-models-of-differing-height/39801)).
- `@pixiv/three-vrm` and `@pixiv/three-vrm-animation` 3.6.0 (2026-11-24, MIT) remain the most active three.js humanoid-normalisation stack (VRM normalized humanoid bones plus VRMA clips). Using them would require converting the characters to VRM. — npm registry; [GitHub three-vrm](https://github.com/pixiv/three-vrm)
- Meshy and Uthana both retarget server-side onto the specific rig: Meshy because every animation is requested against a `rig_task_id`, Uthana because retargeting happens on download with a `characterId`. — [Meshy Animation API](https://docs.meshy.ai/api/animation); [Uthana: Retargeting](https://uthana.com/docs/api/capabilities/retargeting)

### Inferences
- **One library, two characters:** the cheapest robust route is to request the same library `action_ids` for each character's rig: 3 credits × 2. For a text-to-motion clip, generate once (10 credits prime) and apply the `motion_task_id` to both rigs (3 credits each) within 3 days. Each character then gets clips solved for its own proportions on Meshy's side.
- **Sharing clips across Meshy rigs in the browser:** two `meshyrig` skeletons probably share bone names (unverified). Local-rotation tracks will then play on both. Expect two problems:
  - wrong ground contact, because hips Y and X/Z are in the source character's scale; fix by scaling the hips track by the hip-height ratio;
  - twisted limbs if the rest orientations differ; fix with the rest-relative formula above.

  An agent can implement this rest-relative transfer in about 60 lines, but server-side retargeting avoids it.
- **The cat's tail and four-legged mode** are outside any humanoid retargeter. Tail bones (added in Blender, §5) should be procedural (spring chain) on both the biped and quadruped models. The quadruped model's clips come only from quadruped libraries (Meshy leopard/cat via REST, Anything World cat).

### Gaps
- Whether `meshyrig` bone names and rest orientations are identical across two differently proportioned Meshy rigs was not verified.
- I found no maintained, general-purpose three.js retargeting library besides SkeletonUtils and the VRM-specific path.

## 5. Agent-driven asset pipeline between download and browser: glTF Transform, headless Blender or MCP, and automated GLB checks

### Takeaway
glTF Transform 4.5.1 (CLI and library, MIT, 2026-09-28) covers inspection, keyframe resampling, pruning, simplification and texture compression. Its `merge` command combines *files*, not animations onto one skeleton, so clip merging needs a short script. Alternatively, skip merging and load several GLBs into one mixer, since tracks bind by bone name. **Do not run `gltf-transform optimize` blindly on characters**: it defaults to `--simplify true`, `--join true`, `--flatten true` and `--texture-size 2048`. Headless Blender (`blender -b --python script.py`) is the reliable route for adding tail bones and cleaning weights. Community Blender MCP servers exist, including headless-capable ones, but none is official in a primary source. Automated checks (counts, clip list, loop seam error, root drift, foot sliding) are easy to script in Node with three.js or glTF Transform.

### Cited Findings
- The glTF Transform CLI (docs show 4.5.0; npm latest `@gltf-transform/cli` 4.5.1, published 2026-09-28) has these commands: `inspect`, `merge`, `resample` ("removes duplicate keyframes without loss"), `prune`, `dedup`, `weld`, `simplify`, `sparse`, `quantize`, `meshopt`, `draco`, `resize`, `etc1s`/`uastc` (KTX2), `webp`/`avif`/`png`/`jpeg`, `optimize`, `partition`, `join`, `flatten`. The page documents no command that renames or drops animations. — [glTF Transform CLI](https://gltf-transform.dev/cli); npm registry
- Flags from the CLI source:
  - `merge --partition false --merge-scenes false`
  - `resample --tolerance 1e-4`
  - `simplify --ratio --error --lock-border`
  - `optimize` defaults: `--simplify true`, `--resample true`, `--prune true`, `--join true`, `--flatten true`, `--weld true`, `--instance true`, `--palette true`, `--compress meshopt`, `--texture-compress auto`, `--texture-size 2048`
  - `inspect --format pretty|csv|md`

  — [glTF Transform cli.ts](https://github.com/donmccurdy/glTF-Transform/blob/main/packages/cli/src/cli.ts)
- The glTF-Transform repo is MIT and was pushed 2026-10-20. meshoptimizer and gltfpack 1.3.0 were released 2026-09-25. — GitHub API; npm registry
- Blender MCP: the most popular project (ahujasid) is a live-GUI bridge, a socket server inside Blender (`claude mcp add blender uvx mcp-for-blender`). The djeada and sandraschi community servers support a headless transport or spawn headless Blender. Plain headless use is `blender -b --python your_script.py`. A Meshy tutorial claims Blender MCP became "official" in 2026; I could not confirm that from Blender or Anthropic. — [ahujasid README](https://cdn.jsdelivr.net/gh/ahujasid/blender-mcp@main/README.md); [djeada/blender-mcp-server](https://github.com/djeada/blender-mcp-server); [sandraschi/blender-mcp](https://github.com/sandraschi/blender-mcp); [Meshy tutorial (vendor claim)](https://www.meshy.ai/tutorials/blender-mcp-guide)
- Meshy's own guide says custom motion or facial expressions need Blender or Maya, for example keyframing in Blender's Action Editor. — [Meshy Animate guide](https://docs.meshy.ai/en/webapp/guides/animate)
- Kimodo's output includes per-frame `foot_contacts` (heel and toe labels) and applies foot-skate cleanup by default. This is the pattern for a foot-contact check. — [Kimodo README](https://github.com/nv-tlabs/kimodo)

### Inferences
**Pipeline an agent can run end to end (no GUI)**
1. **Fetch:** use `meshy_animate` with ≤10 `action_ids` per call per character (prefer `_inplace` keys). Download GLBs immediately because of expiry, and archive the originals under `assets/raw/`.
2. **Inspect:** run `npx @gltf-transform/cli inspect in.glb --format md` for triangles, joints, animations, durations and texture sizes.
3. **Clip preprocessing** (Node script with three.js `GLTFLoader` in jsdom, or `@gltf-transform/core` reading animation samplers directly):
   - (a) rename clips to behaviour names;
   - (b) strip hips X/Z, keep Y, and save the root curve separately for moving clips;
   - (c) fill missing tracks with hub-pose constants;
   - (d) trim one-shots to hub-matched frames;
   - (e) wrap-blend loops;
   - (f) optionally reduce to 12 fps keys with `InterpolateDiscrete` when baking the drawn look into the file instead of doing it at runtime;
   - (g) run `resample --tolerance 1e-4` to remove duplicate keys losslessly.
4. **Merge** (optional): a glTF Transform script loads the base rigged GLB, copies each clip file's `Animation` with its channel targets remapped to the base document's nodes *by name*, then runs `prune()`. The CLI `merge` would duplicate skeletons. In three.js the simpler path is to load clip GLBs separately and `mixer.clipAction(clip)` on the base model; the bindings resolve by bone name.
5. **Mesh and texture:**
   - Run `simplify` only on non-skinned props, or with a conservative `--ratio`, and check skin weights afterwards.
   - Resize textures to 1024² (face atlas 512²–1024²), then compress with `webp`, or with `etc1s`/`uastc` for GPU-compressed KTX2.
   - Use `quantize`/`meshopt` for download size only; it doesn't matter locally.
6. **Headless Blender fixes** (`blender -b --python fix.py -- in.glb out.glb`):
   - add a 4–6-bone tail chain parented to the hips or pelvis;
   - assign tail vertices by proximity, or use `parent_set(type='ARMATURE_AUTO')` limited to the tail vertex group;
   - normalise and limit weights to 4 per vertex;
   - add an empty "face anchor" bone;
   - re-export GLB with `export_animations` covering all actions.

   An agent can write and run these scripts. A live Blender MCP is not needed.

**Automated checks (a script emitting JSON per GLB; fail the build on thresholds)**
- **Counts:** triangles (target ≤20–25k per character), joints (24–65), skins (1), materials (≤3), max texture size (≤1024 for body).
- **Clip list:** names, durations, key count / duration (fps), and the track set compared with the canonical bone list (all clips should share it).
- **Loop seam error:** per bone, the angle between first- and last-frame quaternions, `2·acos(|q0·qN|)`. Report the max and a weighted mean (weight by subtree size or mass). Also compare the frame-to-frame velocity at the seam with the median velocity. Rough thresholds: max angle under 2–3°, hips position under 5 mm at character scale.
- **Hub match:** the same metric between a clip's first or last frame and the hub pose.
- **Root drift:** hips X/Z displacement over the clip (should be 0 for in-place).
- **Foot sliding:** run forward kinematics per frame for the foot or toe bones. A frame counts as contact when the foot height is under about 2 cm above the clip's minimum and its vertical speed is near 0. Sum the horizontal travel during contact frames; values over about 1 cm per contact indicate skating, after accounting for the object motion applied at runtime.
- **Visual regression:** render contact sheets (first, middle and last frame per clip, plus the transition midpoints) in headless Chrome with Playwright so a human or the agent can review the motion at a glance.

### Gaps
- I did not verify whether glTF Transform's `flatten` or `join` preserve skinned hierarchies safely on Meshy exports, or whether Blender's automatic weights run reliably in background mode on these meshes.
- No single off-the-shelf "GLB animation linter" with loop-seam and foot-slide metrics was found. These checks must be written.

## 6. Performance of skinned meshes on a 45–66-view display (Apple M5 integrated GPU)

### Takeaway
In three r184, the bone matrices are computed on the CPU **once per frame** and uploaded once as a float `DataTexture`, but **vertex skinning runs in the vertex shader for every view**. With the WebXR ArrayCamera path, every object is drawn once per view. So skinned-vertex work and draw calls scale with views: 2 characters × (body + outline hull + face) × 66 views ≈ 400 draws per frame. That is fine for an M5 if each character is about 20k triangles. It is not fine at the earlier 197k triangles: about 26M skinned triangles per frame with an inverted-hull outline. Bone count and bone-texture size are negligible costs.

### Cited Findings
- `WebGLObjects.update` calls `skeleton.update()` only when `updateMap.get(skeleton) !== frame`, where `frame = info.render.frame`, which increments once per `render()` call. That means once per frame even with many views. `Skeleton.update()` flattens `bone.matrixWorld × boneInverse` into `boneMatrices` and sets `boneTexture.needsUpdate = true`. The bone texture is a float RGBA `DataTexture`. — [three r184 WebGLObjects.js](https://github.com/mrdoob/three.js/blob/r184/src/renderers/webgl/WebGLObjects.js); [three r184 Skeleton.js](https://github.com/mrdoob/three.js/blob/r184/src/objects/Skeleton.js)
- In `WebGLRenderer.render`, `if ( camera.isArrayCamera ) { … for ( let i = 0 … cameras.length … ) renderScene( currentRenderList, scene, camera2, camera2.viewport ); }`, so every object is drawn once per view. There is no OVR_multiview path in the WebGL renderer. — [three r184 WebGLRenderer.js](https://github.com/mrdoob/three.js/blob/r184/src/renderers/WebGLRenderer.js)
- `WebXRManager` builds one `ArrayCamera` with one sub-camera per XR view. — [three r184 WebXRManager.js](https://github.com/mrdoob/three.js/blob/r184/src/renderers/webxr/WebXRManager.js)
- The skinning shader does 4 `texelFetch` calls per bone matrix (`getBoneMatrix`) and blends 4 influences per vertex (`boneMatX…W * skinVertex * skinWeight`), so 16 texel fetches plus 4 mat4×vec4 per vertex per draw. — [three r184 skinning_pars_vertex](https://github.com/mrdoob/three.js/blob/r184/src/renderers/shaders/ShaderChunk/skinning_pars_vertex.glsl.js); [skinning_vertex](https://github.com/mrdoob/three.js/blob/r184/src/renderers/shaders/ShaderChunk/skinning_vertex.glsl.js)
- Looking Glass guidance (Unity, 45 views): keep frame rates above 30 fps; the upper limit is "about 200k to 300k polys" on a high-end gaming PC; keep draw-call batches low and disable unnecessary elements. — [LG docs: Performance](https://lfdocs.lookingglassfactory.com/keyconcepts/3d-design-guidelines/performance)
- The Go's default quilt in `@lookingglass/webxr` 0.6.0 is 11×6 = 66 views. — earlier notes, `browser_rendering_on_looking_glass_go.md`, citing [LookingGlassConfig.ts](https://github.com/Looking-Glass/looking-glass-webxr/blob/main/src/LookingGlassConfig.ts)

### Inferences
- **Correction to the earlier rendering notes.** `browser_rendering_on_looking_glass_go.md` says "Skinning is computed once per frame, not once per view". That is true only for the CPU bone-matrix update and the bone-texture upload. The per-vertex skinning in the vertex shader repeats for every view and every pass, including the inverted-hull outline pass.
- **Budget:**

  | Setup | Triangles per character | Views | Passes | Skinned triangles per frame |
  |---|---|---|---|---|
  | Two characters | 20k | 66 | 2 (body + hull) | ≈ 5.3M |
  | Earlier Meshy model | 197k | 66 | 2 | ≈ 26M per character |

  The first is comfortable on an Apple M-series GPU (estimate, not measured). The second is roughly 10× LG's guidance per character. Keep characters at **15–25k triangles**, a single body material, and the outline as one extra draw.
- **Draw calls:** about 3 per character per view (body, hull, face plane) × 66 ≈ 200 per character, roughly 400 for both. Merge the face into the body material if draw calls ever dominate (CPU-side WebGL overhead on a fanless machine is the more likely limit than GPU skinning).
- **Bones:** 24 (meshyrig) to about 65 (with fingers) bones is trivial: 64 bones = 256 texels, re-uploaded once per frame. Finger bones add little cost, but they add many tracks to blend and check. Skip them unless pointing and waving need finger poses; procedural "point" can curl a mitten hand.
- **Textures:** one 1024² base colour per character (toon shading needs no normal or roughness maps) plus a 512²–1024² face atlas. Use KTX2/ETC1S or WebP to cut memory. Sampling cost per view is small.
- **Measure, don't guess:** extend `living-frame/src/benchmark.ts` with a "two skinned 20k-triangle characters + hull" scene at 48 and 66 views. Report fps, p95 and GPU ms, plus `renderer.info.render.calls` and `.triangles` per frame.

### Gaps
- I found no published measurement of three.js skinned-mesh cost per view on Apple Silicon or through the Looking Glass WebXR library. The numbers above are arithmetic estimates.
- Whether WebGPURenderer (r184) skins once via compute and reuses the result across views was not checked.

## 7. Faces on auto-rigged, clip-based characters

### Takeaway
No auto-rigger or clip service found produces face rigs. Meshy rigs add no face bones, Uthana and Tripo are body-only, and SayMotion lists hand and face animation as "coming soon". The practical, agent-friendly options, best first:
1. a separate **face mesh (curved shell or decal) skinned 100% to the head bone**, carrying a drawn-expression atlas switched by UV offset;
2. a texture swap on a dedicated face material region;
3. morph targets added in headless Blender, which are hard to make look hand-drawn.

### Cited Findings
- The Meshy rig docs mention extra bones for hair or clothing but no face bones. The web guide says facial expressions need Maya or Blender. — [Meshy Rigging API](https://docs.meshy.ai/api/rigging); [Meshy Animate guide](https://docs.meshy.ai/en/webapp/guides/animate)
- SayMotion's API page lists "hand and face support" as coming soon. — [SayMotion API](https://deepmotion.com/saymotion-api)
- The earlier notes already recommend a 6–10 expression face atlas with UV-offset switching and 2–3 mouth sprites. — `character_creation_and_animation.md`

### Inferences
- **Light-field specific:** a flat face decal floating in front of a round head shows depth separation in off-axis views. Build the face as a thin shell that follows the head's front surface. An agent can do this by ray-casting a grid from the head bone's forward axis onto the head mesh and offsetting about 1 mm, in code or in Blender. Skin it entirely to the head bone, and render it with `polygonOffset` and no outline. It then moves with every clip, at no cost to blending.
- **Expression control is separate from body clips.** Each behaviour sets a face state (laugh → laugh face plus mouth cycle on 12 fps ticks). Blinks are random, and look-at-viewer shifts the pupils within the atlas. Face changes are instant swaps, which is idiomatic for comics and needs no blending.
- Morph targets would let mouths blend smoothly, but sculpting them requires GUI work or fragile procedural shape keys. They are not worth it for a comic-strip look.

### Gaps
- I did not find a tested example of a skinned face shell on an AI-generated head mesh, or a measure of its parallax quality on a Looking Glass.

## 8. Verdict for these two characters: effort, credits, real-world seamlessness, mocap-versus-comic clash, and the best clip-based configuration

### Takeaway
A clip-based pipeline **can** deliver pop-free behaviour switching cheaply, but not out of the box. Meshy supplies the clips. Seamlessness comes from about four agent-built pieces:
1. offline in-place, loop and hub trimming with checks;
2. a hub-pose scheduler;
3. a dead-blend post-pass;
4. 12 fps stepping.

Credits are not the constraint: roughly 6 credits per library behaviour for both characters, and about 16 per text-to-motion behaviour. A full set of 15 behaviours each, with retries, comes to about 300–500 credits, well within the 3,484 credits available. Uthana stitching or looping adds cents.

The real costs are three:
- **The mocap feel.** Library and text-to-motion clips are adult, realistic, continuous motion that clashes with a comic strip's held poses.
- **The cat's two-skeleton problem.**
- **Choosing and judging clips**, which takes human review time.

The best configuration is a **hybrid**: clips only for weight-bearing "hard" motions (walk, sit down and stand up, lie down and get up, the cat's drop to all fours and get-up), and procedural code for everything gestural (idle breathing, look at viewer, wave, point, laugh, argue, react, tail and face).

### Cited Findings
- Meshy credit costs: animate 3 per action; text-to-motion 10 (prime) or 3 (swift); rig 5. — MCP server guide, matching [Meshy pricing docs](https://docs.meshy.ai/en/api/pricing) as of 2026-10-12
- Meshy library contents relevant to the behaviour list: 63 idle clips, explicit stand↔sit and stand→side-lying transitions, look-around clips (no look-at-camera), clap variants (35, 299, 354), and cat and leopard quadruped idle, sit, lie and get-up clips. — Meshy library query (via MCP) and earlier notes
- Uthana: $0.01/s for stitch and loop, $0.10/s for text-to-motion, $5 free credit. — [Uthana llms.txt](https://uthana.com/llms.txt)
- Rokoko argues generative motion does not yet replace editable mocap (vendor opinion), and Guilty Gear Xrd's 3D-as-2D look relies on limited, held-pose keyframe animation rather than continuous mocap. — earlier notes citing [Rokoko](https://www.rokoko.com/insights/will-generative-ai-replace-motion-capture-in-2026) and [Motomura slides](https://www.ggxrd.com/Motomura_Junya_GuiltyGearXrd.pdf)

### Inferences
**Effort and credits per behaviour (estimates)**

| Behaviour type | Source | Credits (both characters) | Agent effort | Human effort | Seamlessness after pipeline |
|---|---|---|---|---|---|
| Idle loop | Meshy Idle N (3 cr) ×2, wrap-blend or Uthana loop | 6 (+$0.05) | Low | Pick from GIF previews | Very high |
| Walk | `_inplace` walk ×2 plus code translation | 6 | Medium (stride calibration) | Low | High (foot-plant switching) |
| Sit / stand | Meshy 57 + 53 (or a Uthana stitch) | 12 | Medium (root curve, hub trim) | Low | High |
| Nap (lie / get up / sleep loop) | Meshy 370 plus "Sleep" clips, or cat quadruped clips | 9–18 | Medium | Medium | Medium-high |
| Wave, clap | Meshy library | 6 | Low | Low | High at hubs |
| Point, laugh, argue, look at viewer, react | Library is thin (no point or laugh clip; "look" clips are look-around) → text-to-motion (16 for both) or **procedural** | 16–40 with retries, or 0 | Medium | Medium (judging text-to-motion output) | Medium for text-to-motion (no start/end control), high for procedural |
| Cat to all fours | Two rigs plus a swap at a matched crouch, or biped crawl clips | 5 (second rig) + 3–9 per clip | High | Medium | Medium (the swap frame is the risk) |

Totals for about 15 behaviours each:
- Meshy: about 150–250 credits without retries, about 300–500 with them. At Pro pricing ($20 for 1,000 credits) that is about $3–10.
- Uthana extras: under $5, inside the free credit.
- Agent work: about 1–3 focused sessions to build the preprocessing, checks, scheduler and dead blend.
- Human work: about 1–3 hours picking and rejecting clips from previews.

**How seamless it is in practice**
- With hub-matched entry and exit, in-place clips, a uniform track set and a 0.15–0.25 s dead blend, there should be no pops or visible jumps.
- Two things remain visible: brief foot sliding during blends that happen while a foot is planted (mitigate by switching at foot-plant frames, or by adding simple two-bone foot IK later), and occasional "mush" when two very different poses blend (mitigate with transition clips or stitched transitions instead of longer fades).
- Text-to-motion clips are the least predictable, because nothing pins their start and end poses. Trim them to hub-matched frames or stitch them through Uthana.

**Mocap feel versus comic style**
- The clash is real. Realistic weight shifts, micro-fidgets and adult proportions play awkwardly on a big-headed child and on an upright cat.
- Mitigations, all agent-doable:
  - **(a) 12 fps stepping.**
  - **(b) Pose-to-pose reduction:** pick 3–6 extreme frames from a clip, hold each for 2–4 ticks, and snap between them with 1–2-tick dead blends. The clip becomes a source of *key poses*, not continuous motion, which reads strongly as drawn and is automatically seamless.
  - **(c) Exaggeration:** scale rotation deltas from the hub pose by 1.1–1.3× on spine, neck and arms, and add squash or stretch on the root at contacts.
  - **(d) Timing remap:** ease-in/ease-out time warps so actions anticipate, snap and settle.
- Option (b) is the most important lever for the comic look, and it costs nothing in credits.

**Best clip-based configuration**
- **Meshy** for meshes (t2.5, about 20k triangles), the biped rig (MCP) and, for the cat's all-fours mode, a quadruped rig via REST.
- **Meshy library** clips for idle, walk, sit and stand, lie and get up, wave and clap, and cat sit, lie and get-up.
- **Uthana**, optionally, uploading the Meshy-rigged GLBs for closed loops and generated transitions where Meshy lacks a transition clip.
- **Procedural** for the head, eyes and face, tail, breathing, point, laugh, argue and react gestures.
- **Runtime:** a hub-pose scheduler, a uniform track set, a dead-blend post-pass, a 12 Hz tick, and pose-to-pose reduction for gestures.
- **Hybrid boundary:** clips are worth their cost only where weight transfer and ground contact matter (walk, sit, lie, getting up, dropping to all fours). These are exactly the motions that are hardest to fake in code and easiest to get from a library. Everything else is cheaper and more on-model in code, and the other researcher's code-animation notes should supply that layer. The dead-blend pass then makes clip↔procedural switches as smooth as clip↔clip ones.

**Is Meshy truly the best option?**
- For *mesh + rig + library through an MCP the agent already has*, yes. No alternative found combines all three with an agent interface and published per-call prices.
- For *seamless transitions and loops*, no. Uthana is better (generated stitches, closed loops, `in_place`, `fps`, hosted MCP), and it can sit on top of Meshy's rig.
- For *the cat's four-legged behaviour*, nothing is great. Meshy quadruped via REST and Anything World's cat clips are the only automated options, and both mean a second skeleton.

### Gaps
- No hands-on test was possible without spending credits. Seamlessness and the mocap-versus-comic judgement are reasoned from documentation and technique, not observed on these characters.
- The quality of Meshy rigging on a big-head child and an upright cat, and the visual quality of the two-skeleton swap for the cat, are unverified and are the main risks to test first. A suggested first test, about 30 credits: rig one existing mesh, request about 8 clips including `_inplace` and transition clips, then run the §5 checks.
