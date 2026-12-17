# How splats look on a Looking Glass, and the 19 minutes (questions E and F)

Written 03 Dec 2026, 14:57 EST.

**Read in sources:**
- No owner's report with specifics about splats on a Go was found (Reddit gave no hits through the search tool). Looking Glass material is promotional: "the detail on this one is truly next level" (Frayne, LG blog, ~late 2023); "might not always be as detailed" as NeRFs (LG blog, 19 Sep 2024).
- MIXED review of the Go (14 Nov 2024): depth "mostly expands backwards into the depth rather than forwards"; looks best in low light; pixels visible up close. Says the Go can show splats when connected to a computer; nothing on how they look.
- Looking Glass camera model (lfdocs keyconcepts/camera, "View Cone"): views from -17.5 to +17.5 degrees (Portrait), cameras offset sideways, not turned ("toe-in" avoided). LG Model Viewer has a depth-of-field slider that blurs content off the focal plane.
- Spark defaults (`src/SparkRenderer.ts` L500-502, v2.4): splats are drawn `transparent: true`, `depthTest: true`, **`depthWrite: false`**.
- Project facts (LESSONS.md): the Go is sharp only near the glass (the cat moved 1.9 cm back read as blurry); video is 4:2:0, so clips are double-wide; the Go plays at full speed only up to about 70 Mbit/s; fast-changing detail in all 66 views drove rain to 224 to 313 Mbit/s; nothing computed in screen space; draw calls matter more than triangles.

**My reasoning on the three weak points:**
- **Blur away from the glass:** a property of the display, not of splats. A captured room puts most of its detail behind the glass, where the Go blurs it. Splats suit a small object placed at the glass.
- **Dark scenes with glow:** a captured splat carries the light it was captured in. The cat's glow will not light it, and phone captures in dim light are noisy. Additive glow on top of splats works, but **glow behind a splat object will show through it**, because splats do not write depth (Spark default). An invisible depth-only stand-in mesh would fix that (untested).
- **See-through and additive effects:** splats blend "over" each other in sorted order; the project's light effects add. They mix, with the depth caveat above.
- **Bit rate (new point):** photographic splat texture is fine detail in every view. With a still camera most frames predict well, but keyframes grow. Risk for the Go's ~70 Mbit/s ceiling; check with a 2 s take as LESSONS recommends.

**The 19 minutes (from PLAN-speed-review.md: filming 147 s, encoding 750 s, copying 190 s, other ~30 s):**

| Stage | Use 1: the Mac draws splats | Use 2: the Go draws splats | Use 3: capture or generate scenes |
|---|---|---|---|
| Filming, 147 s | longer: every splat drawn in 66 views (estimate 2 to 5 times for a large splat; unmeasured) | would be removed, but not possible at useful size | none |
| Encoding, 750 s | same, or longer if bit rate rises | would be removed | none |
| Copying, 190 s | same, or larger | a few MB instead of 411 MB | none |
| Making a new scene (outside the 19 min) | none by itself | none | shorter, for still props only |

None of the three shortens the daily wait in practice. The speed review's suspects (encoder, re-making unchanged clips, slow copy) are where the minutes are.
