# Moving splats (question C)

Written 03 Dec 2026, 14:55 EST.

**Read in sources:**
- **Spark** can move splats: rigid transforms per object, colour and displacement edits, **skeletal animation** (`SplatSkinning`, dual quaternions) and arbitrary per-splat GPU code (`dyno`). `sparkjsdev/spark` docs/docs/system-design.md (v2.4.0, Oct 2026). So a still splat (a prop, a room) can be moved, bent or tinted from code each frame, like a three.js mesh.
- **Captured moving splats ("4D", "dynamic", "volumetric video")** need many synchronised cameras: 4DV.ai and OBSBOT used about **60 cameras** (NAB, Apr 2026; cined.com "step inside the video: 4dv.ai and obsbot build a 60-camera hologram rig"); a 2026 Springer dataset rig used **81 cameras** at 3840x2160, 30 fps (link.springer.com/article/10.1007/s44267-026-00111-7). Processing happens on a server.
- **Size:** about 236 MB for one uncompressed frame of 1 M splats (arXiv 2606.05650, Jun 2026). Research compression gets to about **170 KB a frame** (StreamSTGS, AAAI-26), i.e. about 40 Mbit/s at 30 fps by my arithmetic; D-FCGS (arXiv 2507.05859) and OMG4 (arXiv 2510.03857) report smaller models on lab scenes. All research code, no ready tool for three.js found.
- Drawing a moving splat costs the same per frame as a still one of the same size, plus updating the splats each frame and re-sorting (still splats only re-sort when the eye moves).

**My reasoning for this project:**
- The show's motion (the cat, rain, snow, the number) is written as code. Splats give no new way to make that motion. At best a captured or generated still prop could be moved with code, as a mesh is today.
- Captured 4D splats need a camera rig the owner does not have, and a paid service. Not a fit.
- **The cat as a splat:** the live cat ("ember", `character-lab/entries/ember/`) is built from 12 custom shaders, 4 of them additive (glow adds light, so order does not matter). A splat is the opposite trade: many small soft blobs that must be sorted and blended over each other, made from photos with their light baked in. To get the cat as a splat one would need a captured or generated cat, then a skeleton and skinning (Spark has it), and would lose the code-driven glow, the colour shifts and the "acting". It would cost more to draw and look less like the chosen design. **Splats would hurt the cat, not help it.**
