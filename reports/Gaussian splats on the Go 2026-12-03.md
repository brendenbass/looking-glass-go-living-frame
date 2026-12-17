# Gaussian splats on the Go: faster or better?

Researched and written by Opus 5.5 on 3 Dec 2026, 14:48 to 15:01 EST, under `PLAN-splat-research.md`. Research only: nothing installed, bought, signed up for, run or changed. The Go was only read over ssh. Notes and every source: `research_notes/gaussian-splats/`.

## The answer

| Use | Verdict | The reason in one sentence |
|---|---|---|
| **1. The Mac draws splats, the Go plays video as today** | **Worth one small, free trial, for looks only** | It works with the page's three.js today, but it makes filming slower, not faster; the only possible gain is a real-looking object on the shelf. |
| **2. The Go draws splats itself, live, with no video** | **Not possible at a useful size** | The Go's graphics chip is roughly 30 to 100 times too slow to draw even one small captured object in 45 to 66 views, 30 times a second, and it is already busy with today's show. |
| **3. Splats as a quick way to make scenes (phone capture, or from a photo)** | **Worth a trial, as part of trial 1** | Free tools now turn one real object or one photo into a splat in minutes, but the result is a still object with its light baked in, and it does nothing for animation or the daily wait. |

**None of the three shortens the daily 19 minutes.** The minutes are in encoding, re-making clips that do not change, and the slow copy (`PLAN-speed-review.md`). Splats are about looks, not speed.

## Words used here

- **Splat (Gaussian splat):** a 3D scene stored as many soft, coloured, see-through blobs instead of surfaces. A captured object is typically 100,000 to 1,000,000 blobs; a room several million.
- **Sort:** blobs must be drawn back to front, so they are put in depth order before drawing.
- **View:** one of the 45 to 66 pictures, each from a slightly different angle, that the Go's lens needs. **Quilt:** all views side by side in one picture. **Weave:** mixing the views pixel by pixel to suit the lens.
- **Bit rate:** how much data a second of video needs. The Go plays at full speed only up to about 70 Mbit/s (`LESSONS.md`).
- **Marks:** **[read]** = in a source, numbered in the list at the end; **[measured]** = I checked it myself; **[reasoning]** = my own estimate, not checked.

## Use 1: the Mac draws splats, filmed as today

**It works with what the page already uses.**
- **Spark** is the current, maintained splat library for three.js: version 2.4.0, 20 Oct 2026, from World Labs, free (MIT). It works with three.js from version 0.180, so r184 is fine, and it uses WebGL2 like the page. [read, S8]
- three.js added its own splat renderer in r186 (24 Sep 2026), but it is built for the newer WebGPU renderer, not the Looking Glass path the page uses. Not a drop-in. [read, S9] Older libraries are stale: GaussianSplats3D last released in Jan 2025. [read, S10]
- Looking Glass's own splat viewer is a three.js page with its WebXR library, the same stack as ours. [read, S2, search summary of LG docs]

**Sorting for 66 views is cheap.**
- A Looking Glass slides its cameras sideways, all facing the same way. [read, S4] Depth along that shared direction is the same in every view, so **one depth sort serves all 66 views exactly.** [reasoning]
- Spark already sorts once per frame in a WebXR session and draws every view with that order. It has a setting to sort by depth (`sortRadial: false`). [read, S8: `SparkRenderer.ts` L152-159, L780-782]
- So the cost that multiplies by 66 is the drawing, not the sort.

**It makes filming slower.**
- Today filming takes 0.073 s a frame (147 s for 2,001 frames). [read, PLAN-speed-review.md]
- A splat of a few hundred thousand blobs, drawn and blended 66 times a frame, would add roughly 0.07 to 0.2 s a frame on the M5: **filming 2 to 5 times longer.** [reasoning, unmeasured; the trial measures it]
- Encoding may also get slower and larger. Photographic detail in every view raises the bit rate, mostly in keyframes. Rain showed how fine detail in 66 views can push a clip past the Go's limit. [reasoning, from `LESSONS.md`]

**What it could add:** a real-looking still object (a plant, a cup, something from the owner's shelf) beside the cat. Whether that is "better" is for the owner's eye.

## Use 2: the Go draws splats itself

**Not possible at a useful size.**

What the Go reports [measured, read-only over ssh, 3 Dec 14:50 EST]:
- Mali-G31 graphics chip, open "panfrost" driver, Mesa 25.0.7; OpenGL ES works, no Vulkan driver installed.
- 2 GB memory, 256 MB video memory (14 MB free while the show plays).
- No clock control is exposed, so the chip's speed setting could not be read.

Measured figures from similar hardware:
- **None exist for a Mali-G31.** I found no splat measurement on any Mali-G31 board. [searched, not found]
- **A 2020 flagship phone** (Snapdragon 865) needs about **105 to 183 ms to draw one view** of a 1-million-blob scene in a browser. [read, S11, Feb 2026]
- **A Raspberry Pi 5,** whose graphics are stronger than the Go's, manages about **3.6 frames a second for one view** of a standard test scene. [read, S12]
- **The Go's chip is Arm's smallest of its generation:** at most two cores, 1 or 2 pixels per clock. [read, S13, 2018] On a common graphics benchmark it scores about a tenth of that phone (Mali-G31 239 to 386, Adreno 650 about 3,000 to 3,300). [read, S14: search snippets; the pages refused to load, so the exact devices are unconfirmed]
- **The Go is already near its limit.** Its player loses frames to one full-screen weave: clips that decode at 37.5 frames a second play at about 29. [measured earlier in this project, `LESSONS.md`, 3 Dec]

What that adds up to [reasoning]:
- 30 frames a second with 66 views leaves about 0.5 ms per view.
- Scaled from the phone, that fits **a few thousand blobs at most**, about 30 to 100 times fewer than a small captured object. A native program on the Go might be faster than a browser on a phone, but not by that much.
- A still scene does not need speed: the Go could draw it once, slowly. But that gives the same picture the Mac already makes as a quilt, so nothing is gained. Live drawing only matters for motion, and motion is where the Go cannot keep up.

**What would have to be built (if it were ever worth it)** [reasoning]:
- a splat file reader (Niantic's free SPZ library exists);
- a sorting thread;
- an OpenGL ES drawing pass into 45 to 66 views;
- the player's existing quilt weave.

Roughly one to two weeks of builder work for a first picture, which would then be too slow. Not recommended.

**A small object, such as the number, over a playing clip:**
- **Possible in principle, but splats are the wrong tool.** [reasoning]
- The cheapest form needs no 3D on the Go at all. The Mac makes a woven still of the number; the player blends it over the clip.
- That needs a player change about the size of patches 0004 and 0005. It also costs one more picture lookup per pixel on a chip that already drops frames on the busiest clips.
- This belongs to the speed review's question of which parts change each day, not to splats.

## Use 3: making scenes quickly

**Capture with a phone, free:**
- **Scaniverse:** free, makes splats on the phone itself, exports PLY and SPZ (the two common splat file types), and runs on any iPhone from 2018 on. [read, S18, App Store listing 3 Dec 2026]
- Other free phone apps (Scantic) report "a couple of minutes" per scan. [read, search summary]
- **Brush** trains splats on a Mac for free. [read, S22]

**From a single photo:**
- **Apple's SHARP** makes a splat from one photo "in less than a second" and runs on a Mac. [read, S19, Dec 2025]
- Its splats are meant for "nearby views", which suits the Go's narrow range of angles. [reasoning]
- Its model licence is for research only, and it needs a Python install. [read, S19]

**From text or a picture, paid:**
- **World Labs Marble**'s free plan cannot export. Splat export starts at $20 a month. [read, S20, search summary of its docs] Out of bounds without the owner's yes.

**Cleaning:**
- **SuperSplat** (free, in the browser, updated 2 Dec 2026) crops a capture and removes stray blobs. [read, S21]
- Expect minutes of hand work per object. [reasoning; no measured figure found]

**What it cannot do** [reasoning]:
- A capture is a still object with the light of the moment it was taken baked into its colours. The show's rule is that "light must make sense physically", and the light changes with the weather every day. A captured object will not take the sun, the storm or the cat's glow, and it casts no shadow in three.js.
- So capture saves modelling time for a still prop or backdrop. It saves nothing for the cat, the weather effects, the motion, or the daily run.

## Motion and the cat

**Moving splats:**
- Spark can move, bend, tint and even skeleton-animate a splat from code. [read, S8] That is the same as moving a mesh today, so it is no new way to make the show's motion.
- Captured moving splats ("4D" splats) need rigs of about 60 to 81 synchronised cameras and server processing. [read, S16, 2026]
- Even compressed in research code, they come to about 170 KB a frame, roughly 40 Mbit/s. [read, S17; the per-second figure is my arithmetic] Not a fit.

**The cat as a splat: it would hurt, not help.** [reasoning]
- The live cat ("ember") is drawn by 12 custom shaders, 4 of them adding light for the glow. [read in the repo, `character-lab/entries/ember/`]
- A splat cat would need a captured or generated cat, a skeleton, and skinning. It would lose the code-driven glow, the colour shifts and the acting, cost more to draw, and look less like the design the owner chose.

## How splats would look on this display

- **No owner's report with specifics was found.** [searched, not found] Looking Glass's own material is praise without figures. [read, S5, S6] The Go's stock playlist included three splats (Luma captures), shown as pre-made holograms, not drawn live. [read, S1, S2]
- **Blur away from the glass:** this is the display, not the splat. The Go is sharp only near the glass; moving the cat 1.9 cm back read as blurry (`LESSONS.md`). A captured room sits mostly behind the glass and would be soft. **Splats suit a small object at the glass.** [reasoning]
- **Dark scenes with glow:** a captured object stays lit as it was captured, and phone captures in dim light are noisy. [reasoning]
- **See-through and additive light:** glow drawn on top of splats works. But **glow behind a splat object would show through it**, because Spark's splats do not mark their depth (`depthWrite: false` by default) [read, S8: `SparkRenderer.ts` L500-502]. An invisible stand-in shape that marks depth should fix it. [reasoning, untested]

## Against today's 19 minutes

Today: filming 147 s, encoding 750 s, copying 190 s, other about 30 s (`PLAN-speed-review.md`, the 3 Dec run).

| Stage | Use 1: the Mac draws splats | Use 2: the Go draws splats | Use 3: capture or generate |
|---|---|---|---|
| Filming, 147 s | **longer**, about 2 to 5 times [reasoning] | removed, if it were possible; it is not | none |
| Encoding, 750 s | same, or longer if the bit rate rises | removed, if it were possible | none |
| Copying, 190 s | same, or larger | a few MB instead of 411 MB, if it were possible | none |
| Making a new scene (outside the daily run) | none by itself | none | **shorter, for still props only** |

## The smallest trial (uses 1 and 3 together)

**Question:** does one real-looking object on the shelf look better on the Go, and what does it cost to film?

**Before it starts:** the owner's yes. It needs an npm install of Spark, in a scratch copy of the project only, never the live page.

**Steps:**
1. **Get one splat of a small object.** Either the owner scans one with Scaniverse (free, on the phone, a few minutes) and a builder crops it in SuperSplat, or the builder uses a free, openly licensed sample splat.
2. **Put it on the shelf at the glass.** In the scratch copy, load it with Spark, set to depth sort, with its sort forced before each filmed frame. Spark normally sorts a frame late in a WebXR session.
3. **Film a 2 s take** with `--interlaced --seconds 2` (about 3 minutes, per `LESSONS.md`), encoded double-wide in H.265 as the daily job does.
4. **Show it on the Go** as a test clip; the owner looks for about 10 minutes. Take it off afterwards, following the Go rules in `LESSONS.md`.

**What to measure:**

| What | Today, or the limit | Keep splats only if |
|---|---|---|
| Seconds per filmed frame | 0.073 s today | no more than about 3 times today |
| Bit rate of the 2 s take | about 70 Mbit/s is the Go's limit | under that limit |
| Peak memory while filming | 2.4 to 2.9 GB for a take | no clear rise (record it) |
| The owner's eye | | a clear gain in sharpness at the glass, in whether the light looks right, and no glow showing through the object |

**Time and cost:** about half a day of builder work and about 10 minutes of the owner's time. Cost $0: free tools, no paid services, Meshy and Marble not needed.

**For use 2:** no trial. The gap is too large for a test to change the answer.

## Still unknown

- **The real cost of splats on the Go.** No measurement exists for this chip, and its clock speed could not be read. My estimate scales a phone about ten times stronger. Settling it would mean running a test program on the Go with the show stopped, which this research was not allowed to do. With a 30- to 100-fold gap, I do not think it is worth doing.
- **Whether Spark runs cleanly with the Looking Glass WebXR library's 45 to 66-view camera in this page.** Looking Glass's own splat viewer uses the same stack, so it is likely, but I did not see which splat library it uses.
- **The filming time and bit rate with a splat on the shelf.** The trial measures them.
- **How splats look on this Go to the owner.** No owner reports were found. The Go's stock splat demos were not on its system disk (shallow search); they may be elsewhere.
- **Hand-cleaning time per capture:** no measured figure found.

## Sources (read 3 Dec 2026 unless a date is given)

- **S1** Looking Glass docs, Go default playlist ("Sashimi GSplat", "Hotpot GSplat", "Mona the Cat GSplat"; images Aug 2024): https://lfdocs.lookingglassfactory.com/getting-started/looking-glass-go/demo-holograms
- **S2** Looking Glass help, "How do I upload Gaussian Splats to my Looking Glass?" (updated 4 Jun 2025): WebXR viewer, then save a hologram; or PLY/SPZ in Model Viewer. https://looking-glass.helpscoutdocs.com/article/264-gaussian-splats
- **S3** Looking Glass Model Viewer docs (needs a connected display; recommends an RTX 3070 or a Mac M2 Pro or better): https://lfdocs.lookingglassfactory.com/software/looking-glass-model-viewer
- **S4** Looking Glass docs, Virtual Camera, "View Cone" (cameras offset sideways, not turned): https://lfdocs.lookingglassfactory.com/keyconcepts/camera#view-cone
- **S5** Looking Glass blog, "Capturing Real World Holograms for Looking Glass Displays" (19 Sep 2024): https://blog.lookingglassfactory.com/capturing-real-world-holograms-for-looking-glass-displays/
- **S6** Looking Glass blog, Shawn Frayne, "the era of spatial photography is here and it splats" (undated, about late 2023): https://lookingglassfactory.com/blog/the-era-of-spatial-photography-is-here-and-it-splats ; also radiancefields.com, "Looking Glass Go: Holograms X Radiance Fields" (5 Dec 2023)
- **S7** MIXED, Looking Glass Go review (14 Nov 2024): https://mixed-news.com/en/looking-glass-go-review/
- **S8** Spark, github.com/sparkjsdev/spark: v2.4.0 (20 Oct 2026); `package.json` (three >= 0.180); `docs/docs/system-design.md`, `docs/docs/new-spark-renderer.md`, `src/SparkRenderer.ts`
- **S9** three.js r186 release notes (24 Sep 2026): https://github.com/mrdoob/three.js/releases/tag/r186
- **S10** GaussianSplats3D, last release v0.4.7 (25 Jan 2025): https://github.com/mkkellogg/GaussianSplats3D
- **S11** WebSplatter, arXiv 2602.03207 (3 Feb 2026), Table 1: https://arxiv.org/abs/2602.03207
- **S12** 3DGS.RaspberryPi (undated): https://github.com/shieldforever/3DGS.RaspberryPi
- **S13** AnandTech, Mali-G52 and G31 launch (Mar 2018): https://anandtech.com/show/12501 ; GSMArena, same launch: https://www.gsmarena.com/arm_unveils_midrange_malig52_gpu_as_well_as_the_entrylevel_g31-news-29960.php
- **S14** Geekbench 5 Vulkan results for Mali-G31 and Adreno 650, as shown in search results only (browser.geekbench.com, pages refused automated reads)
- **S15** Mesa Panfrost driver page (G31: OpenGL ES 3.1): https://docs.mesa3d.org/drivers/panfrost.html
- **S16** 60-camera 4D rig, 4DV.ai and OBSBOT (Apr 2026): https://www.cined.com/step-inside-the-video-4dv-ai-and-obsbot-build-a-60-camera-hologram-rig-for-4d-gaussian-splatting/ ; 81-camera rig (2026): https://link.springer.com/article/10.1007/s44267-026-00111-7
- **S17** Moving-splat sizes: arXiv 2606.05650 (2026); StreamSTGS (AAAI-26), from search summaries
- **S18** Scaniverse, App Store listing (version 5.2.10): https://apps.apple.com/us/app/-/id1541433223
- **S19** Apple SHARP, github.com/apple/ml-sharp (README, `LICENSE_MODEL`); arXiv 2512.10685 (Dec 2025)
- **S20** World Labs Marble export and plans, docs.worldlabs.ai (search summary; not opened)
- **S21** SuperSplat, github.com/playcanvas/supersplat (v3.10.1, 2 Dec 2026)
- **S22** Brush, github.com/ArthurBrussee/brush (v0.3.0, 14 Sep 2025; active Nov 2026)
- **Project:** `LESSONS.md`, `PLAN-speed-review.md`, `go-player/HANDOFF.md`, `character-lab/entries/ember/`

No web page asked for any action. None was taken.
