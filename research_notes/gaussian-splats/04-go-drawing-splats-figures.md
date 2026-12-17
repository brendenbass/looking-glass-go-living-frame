# Could the Go draw splats itself? Figures found

Written 03 Dec 2026, 14:54 EST.

**Read in sources:**
- **No measurement of splats on a Mali-G31 (or any Allwinner H616/H618 board) was found.** Searches for Mali-G31, Orange Pi, H616 and splats returned nothing measured.
- **Raspberry Pi 5** (VideoCore VII, Vulkan, a GPU clearly stronger than the Go's): about **3.6 frames a second** for one view of the "Train" scene, pruned with SpeedySplat. Resolution and splat count not stated. https://github.com/shieldforever/3DGS.RaspberryPi (no dates on the page; read 3 Dec 2026).
- **WebSplatter paper** (arXiv 2602.03207, 3 Feb 2026), median time for one frame, one view, resolution not stated, 1.06 M splats ("bicycle-c"):
  - Oppo Find X2 (Snapdragon 865, Adreno 650, a 2020 flagship): 105 ms (WebGPU, theirs), 113 ms (antimatter15 WebGL), 183 ms (GaussianSplats3D WebGL);
  - Redmi K70 Pro (Snapdragon 8 Gen 3): 34 to 76 ms; iPhone 15 Pro Max: 39 to 51 ms;
  - MacBook Air M4: 5.8 M splats ("garden") 64 to 144 ms; 0.34 M splats 11.7 ms.
- **Older papers, summarised in search results:** the original method runs at "2 to 9 FPS" on "resource-constrained mobile devices" (arXiv 2506.09070 family; not opened). Mobile-GS (ICLR 2026) 116 fps on a Snapdragon 8 Gen 3 with a purpose-built pipeline.
- **How weak the Go's chip is, as far as found:**
  - Mali-G31 is Arm's smallest GPU of its generation: "limited to two cores maximum", two execution engines per core (GSMArena, Mar 2018, on Arm's launch); 1 or 2 pixels per clock (AnandTech 12501, Mar 2018); about 650 MHz (soclabs).
  - Geekbench 5 Vulkan compute, Mali-G31 uploads: 239 to 386 (search-result snippets; the pages themselves refused to load, so the exact devices are unconfirmed). Adreno 650 (Snapdragon 865): mostly 3,000 to 3,300. So roughly **ten times** less compute than the Oppo above.
  - glmark2-es2 forum figures for G31 boards: 150 to 370 (different boards and settings; not comparable).
  - Spark's own default budget for "mobile" is 500 K splats (`new-spark-renderer.md`), meant for phones far stronger than the Go.
- **Measured in this project (LESSONS.md, 3 Dec):** the Go's player loses frames to drawing alone: clips that decode at 37.5 and 29.7 a second play at about 29 and 24.5. Its only drawing is one full-screen weave of an already-woven frame. So the GPU and memory are already close to busy with today's show.

**My reasoning (an estimate, not a measurement):**
- A splat costs the GPU once per view it is drawn in. A Looking Glass frame is 45 to 66 views. Scale the Oppo's ~110 ms for 1 M splats in one view by ~10 for the Go's chip: about 1 µs per splat per view, if the views were as large. The Go's views are small (66 views of about 372 x 682 in a 4096 quilt), which cuts the filling cost, but not the per-splat setup.
- For 30 frames a second at 66 views, the budget is 0.5 ms per view. That fits a few hundred to a few thousand splats, while the video decoder and the weave also need the same memory and GPU. A captured object is 100 K to 1 M splats; a captured room several million.
- At a still scene the Go would not need speed: it could draw the 66 views once, slowly, and show the result. But that gives the same still the Mac can already make as a quilt picture. Drawing live is only worth anything for motion or interaction, and motion is where it cannot keep up.
- Sorting is not the problem: one depth sort serves all views (note 03), and the Go's four Cortex-A53 cores can sort tens of thousands of keys in a few ms (reasoning, not measured).
- **Largest scene that could plausibly work live at 30 a second with 66 views: a few thousand splats, about the size of a simple glowing object, not a scene.** At 45 views, about 1.5 times more. This is reasoning from the figures above, to be checked only by a measurement on the Go.
