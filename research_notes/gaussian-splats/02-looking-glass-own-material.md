# What Looking Glass itself says about splats

Written 03 Dec 2026, 14:50 EST. Sources read through the Looking Glass documentation tool (lfdocs.lookingglassfactory.com) and the web.

**Read in sources:**
- **The Go's stock playlist contains three splats:** "Sashimi GSplat", "Hotpot GSplat" (Luma AI captures) and "Mona the Cat GSplat". https://lfdocs.lookingglassfactory.com/getting-started/looking-glass-go/demo-holograms (images dated Aug 2024). They are items in the standalone playlist, which plays quilts, RGBD and photosets (Studio 2.0 page: Studio "prepares" video/RGBD/photoset media and syncs it). So on the stock Go, splats arrive as pre-rendered holograms, not drawn live. The page does not say the format; this is my reading from what the standalone mode plays.
- **Help article "How do I upload Gaussian Splats to my Looking Glass?"** (last updated 4 Jun 2025), https://looking-glass.helpscoutdocs.com/article/264-gaussian-splats: simplest route is the WebXR Viewer, where you preview the splat and then "save a hologram" for offline and online viewing; other routes: PLY or SPZ files in the offline Model Viewer, or the Unity, Unreal and Blender plug-ins. No size or quality limits stated.
- **Model Viewer** (lfdocs, software/looking-glass-model-viewer): needs a connected Looking Glass and Bridge; formats glTF, GLB, FBX, OBJ, STL, PLY, STEP; **recommends an RTX 3070 or better, or a Mac with M2 Pro or better.** Has a "depth of field" slider that blurs content off the focal plane. This is LG's own statement of the computer needed to draw 3D live for its displays.
- **Blog "the era of spatial photography is here and it splats"** (Shawn Frayne, no date on page; text points to late 2023 / early 2024): the dandelion scan "is running in my Looking Glass Go thanks to a prototype splat viewer for the web" made with Luma AI. General praise only, no figures.
- **radiancefields.com "Looking Glass Go: Holograms X Radiance Fields"** (5 Dec 2023): Luma partnership, "any Luma capture will be compatible with Looking Glass Go". No figures, no word on how it is drawn.

**Not found:** any Looking Glass statement that the Go (stock firmware) draws splats itself, any stated splat count, frame rate or quality limit for the Go. No owners' measurements.

**My reasoning:** every Looking Glass route draws the splat on a computer and the Go plays the result as a hologram file. That is use 1 (Mac draws, Go plays video), which is what this project already does with three.js.
