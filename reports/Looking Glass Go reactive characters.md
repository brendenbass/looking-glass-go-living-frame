# Chrome Replaces Unity for the Living Frame

As of November 2026, the simplest way to build the frame is one Chrome page on your Mac, served from `localhost`. It draws the bookshelf scene into the Go's 66 views with three.js. It watches the room with MediaPipe running inside the page. It asks a fast hosted model for short speech-bubble lines. **Unity is not needed at all.** In 2026 Looking Glass rebuilt its own AI-character app, Liteforms, as an open-source browser app on three.js and its 2024 WebXR library. Every community AI-character project for Looking Glass found in this research uses the same browser route.

The Go shows the scene from dozens of viewpoints that are shifted sideways, not rotated. Because of that, flat drawings look like cardboard cut-outs and AI video looks like a flat screen inside the frame. The recommended characters are therefore toon-shaded 3D models of about 20,000 triangles, roughly a tenth of last time's Meshy model. They are generated, rigged and animated through the Meshy MCP you already use, squashed in depth into a "low-relief" puppet, and given hand-drawn swappable faces.

Reactions come in two tiers:
- **Reflexes** (turn, look at you, wave back) happen inside the page in under a tenth of a second, with no AI model.
- **Speech-bubble "beats"** come from Cerebras. You chose `gpt-oss-120b` at low reasoning for conversation and text beats (decided 26 November 2026). The research's own pick was `qwen-3.8-27b` with reasoning off, which now matters only if a camera image is sent to Cerebras. The model is given a text description of what the camera detected. An image goes along in parallel only when something visually new appears.

No Claude model belongs in the reaction path. For knowing where people stand, a radar sensor of about $40 built on the LD2450 chip gives each person's angle and distance. The Aqara FP400 does not give that to outside software.

The indoor bookshelf suits the Go well. The outward-facing window works mainly at dusk, at night or in deep shade.

To keep the frame running while your M5 MacBook is out of the house, you need a second computer at home:
- **Near-certainly works:** Apple's refurbished M4 Mac mini, at $679 on 26 November 2026. This is the cheapest option at that confidence level.
- **Probably works:** a used M1 Mac mini (about $490–$500) or a Radeon 780M Windows mini PC (about $510).
- **Might work:** an Intel N150 box (about $280–$350).

Looking Glass's published spec names a dedicated graphics card, so every judgement about frame rate on these machines is an estimate. The finished frame does not need Claude running at all. Claude Code on the home machine, reached from a phone through Remote Control, is only for building and changing it.

Two caveats run through everything:
- **The Go was not connected during the research**, so none of this has been seen on your display.
- **No source measured any model's response time with an image attached**, so every image-latency figure is an estimate until you run a day-one benchmark.

*Labels used below:*
- *(estimate): calculated, not measured.*
- *(vendor claim): the seller's own figure.*
- *(unverified): not confirmed by a primary source or a test.*
- *(inference): a design judgement drawn from the research.*

## Looking Glass's own 2026 app proves a Chrome page is enough

Unity is unnecessary for this project. In 2026 Looking Glass rebuilt Liteforms as **an MIT-licensed browser app built on three.js r184, `@pixiv/three-vrm` and its own `@lookingglass/webxr` 0.6.0 library**. The repository was created in April 2026 and the first release came on 2 June ([liteforms-web](https://github.com/Looking-Glass/liteforms-web)). Looking Glass's getting-started guide for the Go now tells owners to run it in a Chromium browser with Bridge running ([LG docs: Get Started with Go](https://lfdocs.lookingglassfactory.com/getting-started/looking-glass-go/get-started-with-looking-glass-go)).

Every community AI-character project for Looking Glass that turned up in a GitHub code search uses the same browser route, for example [three-assistant-glass](https://github.com/Maclean-D/three-assistant-glass). One of them, gahyeon, moved its character renderer from Unreal to three.js ([gahyeon](https://github.com/LEE-Kyungjae/gahyeon)).

The Unity route has exactly the friction you hit last time:
- The 4.0-alpha upgrade has you delete the embedded render-pipeline folders and run a separate Preview Window app ([LG docs: Unity Plugin 4.0-alpha](https://lfdocs.lookingglassfactory.com/software/index/unity-plugin-4.0-alpha)).
- The 4.0 Beta still lists missing support for Unity 6's Render Graph as a known issue ([LG docs: Unity additional support](https://lfdocs.lookingglassfactory.com/software/index/additional-support)).

A browser project, by contrast, is plain text that an AI coding agent can write, reload and screenshot. Practitioners give this as the reason three.js has become the default target for agent-built 3D ([GamesByAI](https://gamesbyai.win/guides/threejs-with-ai-agents/)).

One lesson carries over from last time. Looking Glass gives a rough ceiling of **200,000–300,000 polygons for a whole scene on a high-end gaming PC** ([LG docs: Performance](https://lfdocs.lookingglassfactory.com/keyconcepts/3d-design-guidelines/performance)). The 197,000-triangle model alone used most of that before any bookshelf was drawn.

"Just a Chrome window" is accurate for what you see, but a few small helpers run behind it:
- **The visible part** is one Chrome window on the Go, served from `http://localhost`.
- **Looking Glass Bridge** supplies the display's calibration over localhost. On 26 November, Bridge 2.6.3 on your Mac answered the documented REST calls (`/bridge_version`, `/enter_orchestration`, `/available_output_devices`). With the Go unplugged it returned only the Mac's own screen ([LG docs: Web Application Integration](https://lfdocs.lookingglassfactory.com/software/looking-glass-bridge-sdk/web-application-integration)).
- **go2rtc** is needed only if the camera is the G100.
- **A small Node "director"** keeps the AI provider's key out of the page and makes the model calls.

Serving from localhost matters. Since Chrome 142, a page on a public website that talks to localhost (as Bridge requires) triggers a Local Network Access permission prompt. A page served from localhost does not, by default ([Chrome blog: Local Network Access](https://developer.chrome.com/blog/local-network-access)).

### Start on Looking Glass's library, finish on a shader you own

The notes disagree about the renderer. Each side is right for a different stage of the build.

**The stock route** is `@lookingglass/webxr`. Its **latest npm release is still 0.6.0, from 8 July 2024**. A rewritten renderer that fixes subpixel calibration exists only on an unmerged branch (PR #59, July–August 2026) ([npm](https://www.npmjs.com/package/@lookingglass/webxr); [PR #59](https://github.com/Looking-Glass/looking-glass-webxr/pull/59)). The library has explicit Go defaults keyed to its serial number ([LookingGlassConfig.ts](https://github.com/Looking-Glass/looking-glass-webxr/blob/main/src/LookingGlassConfig.ts)).

Its weakness for a permanent frame is how it gets the image onto the Go:
- Starting the session opens a popup. The library tries to place it on a screen whose name contains "LKG"; otherwise it opens a small 640×360 window ([LookingGlassWindow.ts](https://github.com/Looking-Glass/looking-glass-webxr/blob/main/src/LookingGlassWindow.ts)).
- The official instructions have you drag that popup onto the Go and double-click it. On macOS, Chrome must stay windowed rather than fullscreen ([LG docs: WebXR](https://lfdocs.lookingglassfactory.com/software/creator-tools/webxr)).
- Making the popup fullscreen on macOS can starve the main page of animation frames, which freezes the scene ([issue #52](https://github.com/Looking-Glass/looking-glass-webxr/issues/52)).
- There is no setting to hide the library's on-page panel ([issue #42](https://github.com/Looking-Glass/looking-glass-webxr/issues/42)).

Liteforms carries its own patches to work around the frozen library ([liteforms commits](https://github.com/Looking-Glass/liteforms-web/commits/main)).

**The custom route** follows Looking Glass's own documentation. It says a web app must apply Bridge's calibration values in its own post-processing shader ([LG docs: Bridge SDK](https://lfdocs.lookingglassfactory.com/software/looking-glass-bridge-sdk)). For a Go, Bridge's REST answer includes the calibration, the recommended quilt layout and the Go's position on the desktop ([LG docs: Web Application Integration](https://lfdocs.lookingglassfactory.com/software/looking-glass-bridge-sdk/web-application-integration)).

The page then:
1. renders every view into one large "quilt" texture;
2. runs the open-source interlacing shader, a few hundred lines, to turn the quilt into the 1440×2560 image the lenses expect;
3. does all of this in a single fullscreen window, with no popup.

Calibration is fixed per device, so it can be saved to a file. Running with no Bridge at all has been shown only in an unmerged community PR and is unverified on a Go ([PR #56](https://github.com/Looking-Glass/looking-glass-webxr/pull/56)). The known risk is the Go's subpixel layout. Copy the 2026 branch's shader, which exists because the older one mishandled OLED subpixel cells ([LenticularShader.ts](https://github.com/Looking-Glass/looking-glass-webxr/blob/feature/modernizing-library/src/LenticularShader.ts)).

**The staged route** combines the two:
1. Run Liteforms itself on the Go, to prove that Bridge, Chrome and the display work together on this Mac.
2. Build your scene on stock 0.6.0 with three.js pinned to r184, the version Liteforms proves compatible. three.js is now at r187, which is untested with 0.6.0 ([npm three](https://www.npmjs.com/package/three)).
3. Port the branch shader into the same page behind a `?renderer=webxr|own` switch.
4. Compare both on the Go with a numbered-view test image.
5. Make your own renderer the permanent one once the two match.

The stock path stays available as a known-good reference whenever something looks wrong.

### Forty-eight views of a light scene should hold 60 fps (estimate)

Looking Glass's defaults for the Go are a **4092×4092 quilt split into 11×6 = 66 views**, each about 372×682 pixels ([LG docs: Quilts](https://lfdocs.lookingglassfactory.com/keyconcepts/quilts); [LookingGlassConfig.ts](https://github.com/Looking-Glass/looking-glass-webxr/blob/main/src/LookingGlassConfig.ts)). Looking Glass reports **diminishing returns above about 45 views** and says to stay above 30 fps ([LG docs: Light Fields](https://lfdocs.lookingglassfactory.com/keyconcepts/capturing-a-lightfield); [LG docs: Performance](https://lfdocs.lookingglassfactory.com/keyconcepts/3d-design-guidelines/performance)). So 48 views (8×6) is a sensible performance setting to compare against 66 on the device.

Two characters of about 20,000 triangles drawn into 48–100 views come to roughly 2–4 million triangles per frame. Add about 17 megapixels of quilt and one 3.7-megapixel interlacing pass. An Apple Silicon GPU should handle that at 60 fps, with WebGL's per-draw overhead the likely limit (estimate). No published benchmark exists for WebXR on a Go with Apple Silicon.

### A permanent frame needs one window, one Chrome policy and pixels that never stop

For unattended start, the browser notes propose this recipe (untested):
- A login item launches Chrome with `--app=http://localhost:PORT` and a dedicated profile.
- The page moves itself onto the Go using Chrome's Window Management API ([Chrome docs: Window Management](https://developer.chrome.com/docs/capabilities/web-apis/window-management)) or Bridge's reported screen coordinates.
- Chrome's **`AutomaticFullscreenAllowedForUrls` policy (desktop Chrome 126 and later) allows fullscreen without a click** ([blink-dev: Automatic Fullscreen](https://groups.google.com/a/chromium.org/g/blink-dev/c/WOch5LPq9RY)).

Chrome's `--kiosk` flag is reported to misbehave with two monitors ([chromium-discuss](https://groups.google.com/a/chromium.org/g/chromium-discuss/c/iF9_3pY18_E)). An Electron or Tauri wrapper is the alternative, unverified against current documentation.

Looking Glass warns against long static images because of burn-in and image retention ([LG Help Center](https://looking-glass.helpscoutdocs.com/article/340-can-i-leave-static-images-on-the-display-for-long-periods)). The idle animation therefore has to keep everything moving, and the scene should dim at night. Studio 2 can set the Go to power on automatically when it gets power ([LG docs: Studio 2.0 Alpha](https://lfdocs.lookingglassfactory.com/software/looking-glass-studio/studio-2)). After a disconnect, macOS can lose track of the Go until its display preference files are deleted ([LG docs: Go troubleshooting](https://lfdocs.lookingglassfactory.com/getting-started/looking-glass-go/troubleshooting)).

Two shortcuts do not work:
- **Standalone mode** only plays pre-made holograms; Liteforms explicitly requires Desktop Mode ([LG docs: Liteforms](https://lfdocs.lookingglassfactory.com/software/liteforms-tm)).
- **A Raspberry Pi** is a poor host. Bridge has no ARM build, and its Linux support covers only some Ubuntu distributions ([LG docs: Bridge](https://lfdocs.lookingglassfactory.com/software/looking-glass-bridge); [Bridge-Python-SDK](https://github.com/Looking-Glass/Bridge-Python-SDK)).

Today the MacBook is the easiest host. The home-computer section below prices a dedicated always-on box.

## Low-relief toon 3D survives 66 viewpoints better than flat art or video

The Go does not show the scene from rotated cameras. Its views come from cameras shifted sideways with skewed frustums ([LG docs: Virtual Camera](https://lfdocs.lookingglassfactory.com/keyconcepts/camera)). A flat drawing parallel to the screen therefore never turns edge-on. It keeps its shape and slides as one sheet against the layers behind it, with no roundness inside the figure.

Content on the zero-parallax plane, the depth of the physical screen, looks sharpest and does not move as you move. Content far from that plane shows more artifacts ([LG docs: Scene Composition](https://lfdocs.lookingglassfactory.com/keyconcepts/3d-design-guidelines/scene-composition)). That decides the medium:
- **Flat 2D puppets** give a paper-theatre look.
- **AI video** is a single baked viewpoint, so it reads as the same flat card. Adding a depth map gives some relief, but it stretches pixels wherever an arm crosses the body (inference).
- **Only real geometry** gives each of the 66 views a genuinely different look at the characters.

| Approach | Human hours for 2 characters, 10–20 behaviours (estimate) | How much an agent can do | Look on the Go | Main risk |
|---|---|---|---|---|
| **Toon-shaded 3D via Meshy (recommended)** | 3–10 | High: generate, rig and animate through the Meshy MCP | Real depth and parallax; the 2D read depends on shader and faces | Off-model shapes, realistic-feeling mocap, the tiger's rig |
| 2D Spine puppets in three.js | 30–80+ | Low for authoring (GUI editor), high for runtime code | Crisp paper diorama, no volume | You rig and animate by hand |
| Rive / Live2D / Lottie as a texture | Similar to Spine | Low | Flat card | Same, plus a texture upload every frame |
| AI video clips (transparent or depth-mapped) | 5–15 | Medium-high | Flat, or relief that smears | Inconsistent clips, awkward branching, line flicker |
| AI sprite sheets | 5–20 | Medium | Flat | Frame-to-frame consistency |

### Decision, 26 November 2026: one character, built in code

You decided that the finished frame has one character, not two, and that it is built and animated in code first, with Meshy held back for hard motions and as a fallback for the look. Wherever this report describes a pair (two characters, exchanges between them, a second rig), read it as a single character speaking to the viewer and to itself.

### Decision, 26 November 2026: the character is a glowing ghost cat

You settled on a single glowing cat. This matches the design you worked out in May and June 2026 in a document called "Bookshelf Hologram Project — Master Reference", which I found in your claude.ai chat history. Its conclusions, which now guide the character brief:

- **Why a cat.** It is silhouette and eyes by nature; a cat doing very little is in character, where a still human looks broken; ears, tail and eye-narrowing carry a lot of feeling with tiny motions; the body is simple and takes hats and props; nobody expects photoreal fur.
- **How it should look.** Bold silhouette, oversized high-contrast glowing eyes and rim light. Silhouette and glow beat fine texture at a distance.
- **How it should move.** "Mostly still, then a small event": hold nearly still for 20-30 seconds, then do one deliberate thing.
- **How it should react.** Mirror the person (they wave, it lifts a paw; they lean in, it leans in), with one generic "I noticed you" reaction as the fallback for anything unclassified, and the nothing-is-happening baseline designed first.
- **Context.** An hourly director that uses time, holidays and weather to set mood, costume and seasonal effects, with rules first and a model optional.

That design had no speech: the cat used body language only. The speech bubbles and model-written lines built on 26 November came from the two-character comic idea and are now optional.

### Update, 26 November 2026: build and animate the characters in code first

Two follow-up research threads looked at seamless animation specifically, and they change the recommendation in the next subsection. The notes are `code_built_characters_and_procedural_animation.md` and `clip_based_animation_and_seamless_blending.md` in the research notes folder.

- **Meshy does not make animation seamless.** Its library clips and text-to-motion have no loop, in-place, start-pose or end-pose settings, and three.js r184's built-in crossfade is linear and can sag toward the rest pose when weights do not sum to one. Seamless transitions would have to be written in the page either way.
- **Motion written in code is seamless by construction.** Each joint eases toward a target pose through a damped spring, and a behaviour only changes the targets, so position and speed cannot jump. Breathing, look-at, planted feet and a springy tail are layered on top.
- **The characters can be built in three.js too.** Smooth closed shapes merged into one mesh per character, each part bound to one bone, with drawn faces placed on the head surface. This costs no credits and needs no auto-rigger.
- **Draw calls decide the frame rate on this display.** Loose parts for two characters with outlines come to about 8,000 draws per frame at 66 views; one merged mesh plus outline per character is about 260-400 (researcher's figures from the r184 source, not measured on this Mac). Skinning runs again for every view, so keep each character to 15-25k triangles.
- **Where clips still earn a place.** Walking, sitting down, lying down and the cat dropping to all fours are hard to write by hand. A few Meshy library clips, retargeted onto the code-built skeleton and fed through the same springs, cover those at about 3 credits each.

The weak spots of the code-built route are a simpler, toy-like look, acting-heavy behaviours such as laughing and arguing, and the need for human review on the display. The Meshy pipeline below remains the option for a more sculpted look.

### A Meshy-made toon puppet, squashed into low relief

Meshy's **`meshy-t2.5` "smart topology" model accepts a target polygon count of 100–30,000** and costs 5 credits per mesh. Meshy's own guidance for a character you will rig is t2.5 with a polygon target plus the stylised `meshy-n1` texture model, and it explicitly advises against remeshing a dense meshy-7.1 model down ([Meshy models docs](https://docs.meshy.ai/en/api/models); [Meshy pricing docs](https://docs.meshy.ai/en/api/pricing)).

Starting from a reference image that is on-model, the agent can:
1. run image-to-3D at about 20,000 triangles;
2. auto-rig the mesh, either as a 24-bone biped with optional fingers or as a quadruped ([Meshy rigging docs](https://docs.meshy.ai/api/rigging));
3. request **up to 10 library clips merged into one GLB per call**, at a chosen 24–60 fps;
4. add text-to-motion clips for missing behaviours such as laughing, reading or peeking ([Meshy animation docs](https://docs.meshy.ai/api/animation); [Meshy text-to-motion docs](https://docs.meshy.ai/api/text-to-motion)).

three.js's `AnimationMixer` plays the result. A live query of Meshy's library found 34 "sit" clips, 8 waves, 7 sleeps and 6 talking clips for bipeds ([Meshy animation library](https://www.meshy.ai/animation-library)). Two characters with about 20 behaviours each, retries included, should fit within one Pro month of 1,000 credits (estimate). Pro costs $20 a month, or $12 a month billed yearly, and a Black Friday offer runs until 2 December 2026 ([Meshy pricing](https://www.meshy.ai/pricing)).

Making the models read as ink and watercolour is shader work the agent can own:
- **Hard shading bands.** three.js's `MeshToonMaterial` quantises light into two or three hard bands when its gradient map uses nearest filtering ([three.js docs: MeshToonMaterial](https://threejs.org/docs/pages/MeshToonMaterial.html)).
- **Outlines.** Inverted-hull outlines ([three.js docs: OutlineEffect](https://threejs.org/docs/pages/OutlineEffect.html)) are real geometry, so every view sees the same line (inference).
- **No screen-space effects.** The light field adds a rule that ordinary toon tutorials miss. Anything keyed to screen pixels, such as wobbly "boiling" lines or a paper texture, is computed separately for each view. It will shimmer, or appear stuck to the glass. Seed noise and paper texture in object or world space instead (inference).
- **Limited animation.** Guilty Gear Xrd, the standard reference for 3D that reads as 2D, used limited keyframe animation on twos or threes ([Motomura slides](https://www.ggxrd.com/Motomura_Junya_GuiltyGearXrd.pdf)). Stepping playback at about 12 fps both looks drawn and hides the realistic timing of motion-capture clips.
- **Low relief.** Scale each character's depth to about 0.4–0.6 of its width. The puppet keeps its parallax but stays front-facing and close to the sharp focal plane (inference, untested on a Go).

**Faces.** No auto-rigger found produces a face rig ([Meshy rigging docs](https://docs.meshy.ai/api/rigging)). The most automatable face is a swappable texture: an atlas of 6–10 drawn expressions plus two or three mouth shapes, switched by shifting the texture coordinates (inference). The images can come from the Nano Banana and GPT Image models Meshy exposes, at 3–12 credits per image ([Meshy pricing docs](https://docs.meshy.ai/en/api/pricing)).

**The boy.** Auto-riggers trained on adult bodies misplace joints. A 2026 test found Meshy's hip pivots 5–15 cm off ([StraySpark](https://www.strayspark.studio/blog/ai-auto-rigging-showdown-2026-tripo-meshy-cascadeur-mixamo)). Adult mocap on a big-headed child body also looks like an adult moving. Scale down the root motion and step the playback.

**The tiger** is the hardest part. Meshy rigs are biped *or* quadruped, and text-to-motion works only on bipeds ([Meshy animation docs](https://docs.meshy.ai/api/animation)). The notes conflict on what quadrupeds get:
- The Meshy MCP README still describes rigging as humanoid-only, and Meshy's docs suggest quadruped rigs come with little beyond walk and run ([meshy-mcp-server](https://github.com/meshy-dev/meshy-mcp-server)).
- A live library query found 29 "leopard" clips (idles, sit, lie down, pounce, roar, tail whip and more) and 7 "cat" clips. The API says quadruped clips work on any quadruped rig ([Meshy animation docs](https://docs.meshy.ai/api/animation)).

The practical plan:
1. If your tiger is upright most of the time, rig him as a biped.
2. Swing his tail procedurally in three.js.
3. Later, and only if wanted, make a second quadruped rig of the same mesh for drop-to-all-fours moments such as pouncing or curling up to sleep.

### When 2D or video is the better tool

If the toon look disappoints on the device, the strongest hand-drawn result is a Spine puppet. `spine-threejs` 4.3.13 draws skeletons as real three.js meshes whose parts can sit at different depths ([npm spine-threejs](https://www.npmjs.com/package/@esotericsoftware/spine-threejs)). The cost is human work in a GUI editor and a $379 Professional licence, because meshes and IK are Pro-only ([Spine purchase](https://esotericsoftware.com/spine-purchase)).

AI video is best kept for a few non-interactive "hero" vignettes:
- **Cost.** Kling 3.0 costs about $0.11 per second and Veo 3.1 about $0.40 ([invideo](https://invideo.io/blog/ai-video-model-pricing); [BenchLM](https://benchlm.ai/media-pricing/veo)). A 20-behaviour library with retries would come to roughly $66–240 (estimate).
- **Branching.** Clips only join cleanly at shared "hub" poses. Conditioning on first and last frames does not make the endpoints pixel-identical ([mer.vin](https://mer.vin/2026/09/which-ai-video-models-actually-take-a-first-and-last-frame/); [Descript feedback](https://feedback.descript.com/feature-requests/p/issues-with-ai-generated-seamless-looping-video)).
- **Sora is gone.** OpenAI discontinued Sora's app and API in March 2026 ([Axios](https://www.axios.com/2026/03/24/openai-discontinue-sora-video-app)).
- **Keying.** Never generate ink-outlined characters on black for keying, because the key eats the outlines. Use green or magenta, or a model with native transparent output such as Wan-Alpha ([Wan-Alpha](https://huggingface.co/htdong/Wan-Alpha)).

Meta's Animated Drawings, once the obvious "drawing comes alive" tool, was archived in September 2025 and outputs only video ([AnimatedDrawings](https://github.com/facebookresearch/AnimatedDrawings)).

### Speech bubbles sit on the focal plane in big capitals

`troika-three-text` 0.54.0 (25 November 2026) renders crisp text from a comic-lettering font. It loads fonts only in .ttf, .otf or .woff format, not .woff2 ([npm troika-three-text](https://www.npmjs.com/package/troika-three-text); [troika README](https://cdn.jsdelivr.net/npm/troika-three-text@0.52.4/README.md)).

Text blurs and doubles away from the focal plane, and each view has only about 372×682 pixels. So:
- put bubbles on the zero-parallax plane even when the speaker stands deeper, and let the tail bridge the gap;
- keep lines to a few large, bold, all-caps words (inference; Looking Glass publishes no text-size guidance for the Go).

Looking Glass's general advice is to put text on a separate 2D screen where possible ([LG docs: Unity example scenes](https://lfdocs.lookingglassfactory.com/software/index/example-scenes)).

### Bookshelf, black or nothing: what each backdrop costs

Looking Glass's design guidance argues against two of your three preferences ([LG docs: Scene Composition](https://lfdocs.lookingglassfactory.com/keyconcepts/3d-design-guidelines/scene-composition)):
- a black void makes the subject feel disembodied;
- a single flat colour leaves the depth ambiguous;
- a textured, lighter backdrop that catches shadows grounds the subject.

The Go is an emissive screen, so "no background" simply renders as black. Looking Glass's own Model Viewer lists its "None" background as black ([LG docs: Model Viewer](https://lfdocs.lookingglassfactory.com/software/looking-glass-model-viewer)).

There are points on the other side:
- A common lenticular rule of thumb holds that dark backgrounds hide ghosting halos and the image "flip" at the edges of the viewing cone. It does not appear in Looking Glass's docs, so it is unverified.
- In a bright window, saturated characters on a dark backdrop survive ambient light better (inference).
- One reviewer found that the Go's depth extends mostly backwards, behind the screen ([MIXED](https://mixed-news.com/en/looking-glass-go-review/)). A backdrop is exactly what shows that depth off.

**Your clarification (26 November 2026).** The Go will sit inside a real bookshelf between real books, so the backdrop is not a miniature bookshelf scene. It is the dark interior of the shelf continuing behind the glass, like the inside of a box: the shelf board as the floor, the bookcase's back panel behind, and one book cover as each side wall, built at true scale so it lines up with the real shelf. This still follows the guidance above, because the box gives the characters a textured surface to stand on and cast shadows on, and its dim back wall hides the blur on deep content. Read "bookshelf backdrop" below as this shelf interior.

The recommendation reconciles both sides:
- **Indoors, default to the bookshelf backdrop.** Make it textured and dark-to-mid in tone, place it a little behind the focal plane, and put soft contact shadows under the characters.
- **For night and for the window, offer a black mode.** Keep the shelf board and contact shadow so the pair stay grounded.
- **Make it a runtime toggle** and judge it on the device.

### Describe the characters; do not name them

Image and video generators increasingly refuse, or water down, prompts that name protected characters:
- Google's tools began blocking many Disney prompts after a cease-and-desist letter ([TechRadar](https://www.techradar.com/ai-platforms-assistants/disney-just-shut-down-ai-image-prompts-for-its-characters-and-it-might-mark-the-end-of-the-wild-west-era-of-ai-image-creation)).
- Disney and Universal sued Midjourney in June 2025 ([The Batch](https://www.deeplearning.ai/the-batch/disney-and-universal-sue-midjourney-alleging-the-image-generator-violates-their-intellectual-property-rights)).

Private, non-commercial fan art that is never distributed is widely tolerated and has a reasonable US fair-use argument. Tolerance is not a legal right, though ([ABA Journal](https://abajournal.com/magazine/article/wary_copyright_owners_are_cracking_down_on_fan_created_artworks)).

In practice:
- Prompt with generic descriptions or your own reference drawings.
- Keep the page, models and clips private.
- Meshy's free-tier CC BY licence on outputs does not change the rights in the underlying characters ([Meshy pricing](https://www.meshy.ai/pricing)).

This is not legal advice.

## Reflexes come from the page in a tenth of a second; words from a fast model in about one

### One camera pull, then everything runs in the browser

**Using the G100.** Run go2rtc (v1.9.15, October 2026), a single macOS arm64 program. It connects to the camera once and re-serves the stream as WebRTC, its lowest-latency output. It also serves JPEG snapshots on demand at `/api/frame.jpeg` ([go2rtc releases](https://github.com/AlexxIT/go2rtc/releases); [go2rtc README](https://github.com/AlexxIT/go2rtc)).

Pull **only the 720p substream (ch2)**. An Aqara forum thread running from July to October 2026 reports ([Aqara forum](https://forum.aqara.com/t/g100-rtsp-over-frigate-fregatta-not-reliable-and-homekit/310883)):
- the G100's 1080p ch1 stops sending usable keyframes on some units;
- **running all three streams at once made at least one stream fail on each of three units** on firmware 4.5.45;
- no fix had shipped by October;
- ch2 stayed clean throughout.

Add a watchdog that reconnects after about 5 s of frozen video and falls back to the 360p ch3.

**At the bookshelf, a plain USB webcam is simpler still.** There is no relay and no RTSP fragility, and camera-to-browser time is about 150–180 ms ([Open Robotics discourse](https://discourse.openrobotics.org/t/where-does-latency-in-webrtc-video-streaming-come-from-an-analysis/54566), search summary). Write the page to accept either source; everything after that is identical.

The G100's 140° lens makes faces small: about 55 px across at 1 m and 18 px at 3 m in 720p (estimate). That is fine for bodies and enough for head direction up close ([Mighty Gadget G100 review](https://mightygadget.com/aqara-security-camera-g100-review/)).

**In the page,** MediaPipe Tasks Vision (1.2.3, 11 November 2026) runs on the video element ([npm @mediapipe/tasks-vision](https://www.npmjs.com/package/@mediapipe/tasks-vision); [MediaPipe Pose Landmarker](https://developers.google.com/edge/mediapipe/solutions/vision/pose_landmarker)):
- **Pose Landmarker**, for up to three people at 10–15 Hz: presence, count and approach.
- **Gesture Recognizer**, for waves and thumbs-up.
- **Face Landmarker**, only when someone is within about 2.5 m, to drive look-at.
- **Object Detector**, at 1–2 Hz, to spot a parcel left on the step.

MediaPipe does not keep track of who is who between frames. A few lines of nearest-position tracking tell "the same person" from "a new person".

The cheapest extra sense is the microphone. MediaPipe's audio classifier (YAMNet) runs in a background web worker and recognises doorbells, knocks, dogs, laughter and clapping ([MediaPipe Audio Classifier](https://ai.google.dev/edge/mediapipe/solutions/audio/audio_classifier/web_js)).

No one has benchmarked MediaPipe in Chrome on Apple Silicon alongside a 48–66-view render, so throttle perception and measure it. Chrome's on-device Prompt API now accepts images, but it needs **at least 22 GB of free disk** for its model ([Chrome Prompt API](https://developer.chrome.com/docs/ai/prompt-api)); treat it as an experiment.

### Text beats are as fast as image calls and keep pictures at home

Nielsen's classic limits frame the design: 0.1 s feels instantaneous, 1 s keeps the flow, and beyond 10 s attention is lost ([NN/g](https://www.nngroup.com/articles/response-times-3-important-limits/)).

**Tier 0 is the page's own state machine,** reacting to MediaPipe within one frame:
- both characters turn when someone enters;
- heads track the nearest face;
- a wave gets waved back;
- one character nudges the other when a visitor approaches.

No AI model is involved, and this alone makes the pair feel aware.

**Tier 1 is the director.** It is called only on meaningful events: a new person, someone lingering for more than 3 s, an object appearing or left behind, a doorbell, or a time-of-day or weather change.
- **Output.** It returns one strict-JSON "beat": which character, an animation from a fixed list, a bubble of at most 80 characters, a mood and a look-at target. The page checks the beat against the list before playing it ([Cerebras structured outputs](https://inference-docs.cerebras.ai/capabilities/structured-outputs)).
- **Gating.** A 20–30 s global cooldown, a two-minute cooldown per person, de-duplication over 10–15 minutes, a daily cap and night-time quiet hours.
- **Idle time.** When nothing is happening, a scoring system picks idle animations, penalising recently used ones and weighing time of day and "boredom". Occasional text-only calls generate fresh banter between the two characters. Game-AI practice warns that plain behaviour trees tend to repeat themselves ([Game Developer](https://gamedeveloper.com/programming/indie-ai-programming-from-behaviour-trees-to-utility-ai)).

There are two ways to write a beat: send the model a camera frame, or send it the page's detections as text. Every figure below is an estimate unless marked otherwise. **No source measured any model's response time with an image attached**, and images are known to slow the first token because the image must be encoded first ([vLLM forum](https://discuss.vllm.ai/t/why-is-inference-for-qwen-2-5-vl-so-slow-when-we-send-an-image/1438)).

| Step | (a) One image call, Cerebras `qwen-3.8-27b` | (b) Detections as text (default) |
|---|---|---|
| Event recognised in the page | 0.1–0.5 s | 0.1–0.5 s |
| Grab and upload a 720p frame | 0.1–0.3 s | negligible (~2 KB of JSON) |
| Time to first token | 0.3–0.9 s, unmeasured | 0.2–0.5 s, unmeasured (fallback `gpt-oss-120b`: 1.01 s, measured) |
| Generate ~100 tokens | ~0.05 s | ~0.05 s |
| **Event to beat** | **~0.6–1.7 s** | **~0.4–1.5 s** |
| What the line can mention | anything visible | detector labels, gesture, count, direction, time, weather |

**Route (b) wins the reaction path.** It is as fast or faster, sends no image off the Mac, and does not depend on a preview feature. Fire route (a) in parallel only when the scene is visually new: something being held, a parcel, a uniform. Its line plays as a follow-up, or replaces the text beat if it arrives first.

A local captioner as the first step is too slow for reactions. Qwen3-VL-4B took 2.6 s to its first token at 1k context on an M4 with 32 GB, and 10.9 s at 4k context on a 16 GB machine ([oMLX benchmark](https://omlx.ai/benchmarks/xwbhcddm); [oMLX benchmark 2](https://omlx.ai/benchmarks/rv5oytkd)). Local captions belong off the reaction path.

### Model picks, ranked by speed and labelled by evidence

**Primary pick.** The fastest-generating hosted model that accepts images is **Cerebras `qwen-3.8-27b`, at about 1,850 tokens per second** (vendor claim). Reasoning can be switched off with `reasoning_effort: "none"`, and it supports strict JSON-schema output and tool calling. It costs $0.99 per million input tokens and $1.49 per million output tokens ([Cerebras models overview](https://inference-docs.cerebras.ai/models/overview); [Cerebras Qwen 3.8 27B](https://inference-docs.cerebras.ai/models/qwen-3.8-27b)).

Three facts temper that:
- Image input is **Public Preview** ([Cerebras image inputs](https://inference-docs.cerebras.ai/capabilities/image-inputs)).
- Artificial Analysis, the main independent speed tracker, does not list Cerebras for this model, so its time to first token is unmeasured ([AA Qwen3.8 27B providers](https://artificialanalysis.ai/models/qwen3-8-27b-non-reasoning/providers)).
- On a paid account like yours, its documented limit is 300 requests a minute and 150,000 uncached tokens a minute, far above household needs. The text fallback `gpt-oss-120b` is listed at 1,000 requests a minute on pay-as-you-go, and paid accounts may attach up to 10 images per request ([Cerebras rate limits](https://inference-docs.cerebras.ai/support/rate-limits); [Cerebras image inputs](https://inference-docs.cerebras.ai/capabilities/image-inputs)). The research read Cerebras's "pay-as-you-go" figures; confirm in your console that your developer plan shows the same limits.

It also writes short in-character lines better than Cerebras's other model. Lech Mazur's short-story benchmark ranks Qwen3.8-27B 44th and gpt-oss-120b 64th of 67 ([lechmazur/writing](https://github.com/lechmazur/writing)).

**The text fallback** is Cerebras **`gpt-oss-120b`**. It takes no images, but it is the one Cerebras model with independent timing: **1.01 s to the first answer token at low reasoning**. At high reasoning it was the fastest of 15 providers, 1.87 s against Groq's 4.49 s ([AA Cerebras](https://artificialanalysis.ai/providers/cerebras); [AA gpt-oss-120b providers](https://artificialanalysis.ai/models/gpt-oss-120b/providers)).

**The image fallback** with measured timing is **Gemini 3.5 Flash-Lite** with minimal thinking. A router reports a 0.71 s median time to first token in production traffic. Artificial Analysis measured 4.75 s in a configuration that includes thinking ([Requesty](https://www.requesty.ai/model-new/google/gemini-3.5-flash-lite); [AA Gemini 3.5 Flash-Lite](https://artificialanalysis.ai/models/gemini-3-5-flash-lite/providers)).

Other options considered, and why they rank lower:
- **Groq's preview `qwen/qwen3.8-27b`** generates at 450 tokens per second and bills each image as 2,048 tokens ([Groq models](https://console.groq.com/docs/models); [Groq vision](https://console.groq.com/docs/vision)).
- **Moondream 3.1** captions in under a second, per Cloudflare, but supports no tools or structured output. It can caption, but it cannot write beats ([Flavio Copes](https://flaviocopes.com/moondream-workers-ai.md); [OpenRouter models API](https://openrouter.ai/api/v1/models)).
- **GPT-6 Luna**, without reasoning, measured 1.27 s to first token and 98 tokens per second ([AA GPT-6 Luna](https://artificialanalysis.ai/models/gpt-6-luna-non-reasoning)).

| Role | Pick | Fallback | Evidence status |
|---|---|---|---|
| Reflexes (look-at, turn, wave back) | MediaPipe in the page, no AI model | n/a | Milliseconds on phones, e.g. 2.94 ms face detection on a Pixel 6 ([MediaPipe face detector](https://developers.google.com/edge/mediapipe/solutions/vision/face_detector)); not benchmarked on a Mac |
| Speech-bubble beats | Cerebras `qwen-3.8-27b`, reasoning off, strict JSON, fed detection text | Cerebras `gpt-oss-120b`, low reasoning | Generation speed is a vendor claim; first-token time unmeasured; fallback measured at 1.01 s (text prompts) |
| Image look for new events | Same Cerebras model and schema, one 720p crop, in parallel | Gemini 3.5 Flash-Lite, minimal thinking | No image-attached latency measured for any provider; Cerebras images in preview |
| Captions where speed does not matter | Local `qwen3-vl:4b` or `8b` in Ollama ([Ollama](https://ollama.com/library/qwen3-vl)) | Gemma 4 26B A4B on DeepInfra | Local speed measured on an M4; caption quality untested on your frames |
| Nightly memory digest | The director's own model | A local model | No evidence a frontier model is needed |
| Optional weekly storyline or new running gags | Blind test of GPT-6.2 Astra, Claude Fable 5.2 and Gemini 4 Argon | Claude Opus 5.5 (half Fable's price) | Creative-writing leaderboards only, and they disagree |

**Your decision (26 November 2026).** Use `gpt-oss-120b` for conversation and text beats, in place of the `qwen-3.8-27b` pick in the table above. It is text-only, it is Cerebras's fastest generator (about 3,000 tokens per second, vendor claim), it is a production model, and it is the only Cerebras model with an independent first-token measurement (1.01 s at low reasoning). The trade-offs are the ones already listed: a lower rank on one short-story writing benchmark, and reasoning that the research notes say can be lowered but not switched off. `qwen-3.8-27b` stays in reserve for the one job `gpt-oss-120b` cannot do, which is looking at a camera image.

**On Claude.** As you instructed, the reworked camera notes govern model choice. They supersede the tooling notes' earlier suggestion to use Claude for vision-heavy turns.

The evidence against Claude in the reaction path is measured:
- Artificial Analysis clocks **Claude Haiku 5.5 at 7.51 s to the first answer token at its lowest benchmarked effort** ([AA Claude Haiku 5.5](https://artificialanalysis.ai/models/claude-haiku-5-5)).
- No configuration with thinking switched off has been benchmarked.
- At $0.10/$0.50 per million tokens it is not the cheapest image option either ([Anthropic pricing](https://platform.claude.com/docs/en/about-claude/pricing)).

The only role where Claude has supporting evidence is the optional, rare long-form writing job, where speed is irrelevant. arena.ai's creative-writing board ranks Claude Fable 5.2 first and Claude Opus 5.5 third, and Mazur's board ranks Fable 5.2 second ([arena.ai](https://arena.ai/leaderboard/text/creative-writing); [lechmazur/writing](https://github.com/lechmazur/writing)). But:
- GPT-6.2 Astra tops Mazur's board, and Gemini 4 Argon is second on arena.
- An independent analysis found that two writing leaderboards ranked models in nearly opposite order ([Digital Applied](https://www.digitalapplied.com/blog/which-ai-model-writes-best-leaderboards-disagree)).
- These boards measure fiction, not one-line quips.

So that pick is a blind test on your own character prompts, not a default, and the job can just as well stay on Cerebras.

**Cost and privacy.** Speed, not cost, decides the provider. At Cerebras list prices, text beats on every event plus an image on one event in five cost about **$0.43 a day at 200 events and $2.14 a day at 1,000** (estimate).

On privacy:
- Cerebras states that it does not retain prompts, payloads or outputs, though its page does not mention images explicitly ([Cerebras help centre](https://cerebras-inference.help.usepylon.com/articles/1811589793-does-cerebras-retain-my-data)).
- DeepInfra says inference input is held only in memory ([DeepInfra data privacy](https://docs.deepinfra.com/account/data-privacy)).
- Gemini's free tier uses submitted content to improve products and allows human review, so never send household or visitor images there ([Gemini API terms](https://aistudio.google.com/docs/terms)).

Record nothing, keep frames in memory only, send crops rather than video, and log only beats and short text facts. Liteforms Web's source defines a Cerebras provider (endpoint `https://api.cerebras.ai/v1`, OpenAI-compatible) that you can copy ([liteforms config.ts](https://github.com/Looking-Glass/liteforms-web/blob/main/lib/llm/config.ts)). It is flagged as untested, so the app's provider menu hides it, and its built-in model list predates `qwen-3.8-27b` ([providerOptions.ts](https://github.com/Looking-Glass/liteforms-web/blob/main/lib/llm/providerOptions.ts)). To use Cerebras in Liteforms itself, pick the OpenRouter option and replace its endpoint and model with Cerebras's, or run a local copy with the Cerebras entry switched on. On the hosted site, the source shows each chat request, key included, passing through the site's own server route before it reaches the provider ([adapters.ts](https://github.com/Looking-Glass/liteforms-web/blob/main/lib/llm/adapters.ts)); a local copy keeps the key on your Mac.

## A $40 radar knows where viewers stand; the FP400 only knows someone is there

The sensor you asked about is the **Aqara Spatial Multi-Sensor FP400**. It is a USB-C-powered 60 GHz radar that tracks up to 10 people across a 120° field of view, with up to 8 zones, posture and a headcount. It went on sale worldwide on 16 September 2026 at $79.99 ([MatterDevices.io](https://matterdevices.io/news/aqaras-fp400-presence-sensor-brings-multi-person-tracking-over-matter/); [HomeGearLab](https://homegearlab.org/devices/aqara-fp400-presence-sensor)).

Almost none of that leaves Aqara's app:
- Through Matter, Apple Home or Home Assistant it exposes whole-area occupancy, a light level and, with a supported Aqara hub, occupancy per zone.
- Headcount, coordinates and posture are not exposed ([Mighty Gadget FP400 review](https://mightygadget.com/aqara-spatial-multi-sensor-fp400-review/); [Aqara forum](https://forum.aqara.com/t/fp400-person-count-not-available-in-home-assistant-via-aqara-hub-m3/336594)).
- Your G100 is not on the supported-hub list, and sources conflict on whether zones work over Thread without a hub ([HomeGearLab](https://homegearlab.org/devices/aqara-fp400-presence-sensor)).

From a Mac without Home Assistant, the cleanest route would be adding the FP400 as a second Matter controller to a small matter.js program ([matter.js shell](https://raw.githubusercontent.com/matter-js/matter.js/HEAD/packages/nodejs-shell/README.md)). That is untested with Apple's Thread border routers. For the frame, an FP400 contributes "someone is in the room" and a light level.

**The better buy is a sensor built on the Hi-Link LD2450.** This 24 GHz radar reports **position, angle, distance, speed and approach direction for up to three people, about ten times a second, over ±60° and roughly 6 m** ([ESPHome LD2450](https://esphome.io/components/sensor/ld2450/)).
- **Ready-made devices** running ESPHome firmware cost about $40: the Everything Presence Lite at $39 ([CNX Software](https://www.cnx-software.com/2025/05/08/everything-presence-lite-esp32-based-mmwave-presence-sensor-tracks-up-to-three-targets-simultaneously/)) or the Apollo MTR-1 at $39.99 ([Apollo](https://apolloautomation.com/6ofyiv)).
- **Reading it from the page:** connect directly to the ESPHome device's built-in web server and its live event stream at `/events`, with no Home Assistant needed ([ESPHome Web Server API](https://esphome.io/web-api)).
- **A bare module** with a USB-serial adapter can be read through Chrome's Web Serial API instead ([Chrome Developers: Web Serial](https://developer.chrome.com/docs/capabilities/serial)).
- If the browser blocks the cross-origin stream (unverified), a 20-line Node relay fixes it.
- **One setting matters:** ESPHome throttles each person's position to **once a second by default**. Lower it to 100–200 ms for smooth gaze.

**Radar and camera complement each other.** The radar drives:
- head and eye direction, from each person's angle;
- leaning in or hiding, from distance;
- whether to address one person or the group, from the count;
- telling a passer-by from someone who stops, from speed.

Its ±60° coverage is wider than the Go's 58° viewing cone ([LG Help Center: viewing cone](https://looking-glass.helpscoutdocs.com/article/350-what-is-the-looking-glass-viewing-cone)). The characters could therefore beckon someone standing off to the side into the sweet spot (inference). The camera adds what radar cannot: whether a face is turned toward the frame, gestures, and what someone is holding. Match the two by angle. A camera alone estimates angle well, and MediaPipe Iris measured distance within 4.3% mean error on phones ([Google Research: MediaPipe Iris](https://research.google/blog/mediapipe-iris-real-time-iris-tracking-depth-estimation/)). The radar adds darkness and privacy modes that use no images at all.

Other sensors:
- **"Who is it", without face recognition:** an ESP32 running ESPresense can report which household phone is closest ([ESPresense](https://espresense.com/)).
- **Step-up:** a Luxonis OAK-D Lite, now $269 after a July 2026 price rise, gives fused 3D person detection ([Luxonis pricing change](https://shop.luxonis.com/pages/pricing-change-oak-lite-oak-1)).
- **Skip:** the Leap Motion Controller 2, whose maker was reportedly sold for parts in 2025 ([Sifted](https://sifted.eu/articles/tencent-ultraleap-sold-for-parts-news)).

## The bookshelf plays to the Go's strengths; the front-door window mostly works after dark

### Placement A: the bookshelf

Placement A suits the Go. An independent review found that its 3D effect "only really comes into its own up close and in dimly lit areas" ([MIXED](https://mixed-news.com/en/looking-glass-go-review/)). A bookshelf puts viewers indoors at 0.5–3 m.

The same reviewer doubted that a shelf or wall mount suits the Go, because the effect needs closeness. Beyond about 2 m the Go reads more as a lively small picture than a deep hologram (estimate). So make the characters legible from across the room and reward people who come close.

Mount the camera (the G100 or a USB webcam) and the radar right beside the display at eye level, so the camera's angle to a viewer matches the display's. Look-at then reads as eye contact, and waves, walk-bys and "what are you holding?" all work. Tell household members and guests that the frame can see them.

### Placement B: the window by the front door

Placement B is honestly weaker.

**Brightness.** Looking Glass publishes no brightness figure for the Go, and the same review found it washed out in daylight or direct sun ([MIXED](https://mixed-news.com/en/looking-glass-go-review/)).

**Size, depth and angle (all estimates):**
- The image is about 7.5 × 13 cm, so a 5 cm character spans about 1.4° of a visitor's view at 2 m.
- With 66 views spread across 54–58°, a viewer's two eyes span roughly two views at 2 m. Beyond about 2 m, stereo depth largely collapses, and depth reads mainly as motion parallax while the visitor walks.
- The 58° cone covers a strip about 2.2 m wide at 2 m. Someone approaching from a steep angle sees a flipped or dark image ([LG Help Center: viewing cone](https://looking-glass.helpscoutdocs.com/article/350-what-is-the-looking-glass-viewing-cone); [LG docs: Filming a Looking Glass](https://lfdocs.lookingglassfactory.com/keyconcepts/filming-a-looking-glass)).

**Glass, sun and heat.** The window pane itself does not disturb the light field, but it adds reflections; a dark hood around the Go helps (inference). Looking Glass gives no guidance on sun, heat or UV, so keep direct sun off the device.

**Cabling** is the practical snag. The Go takes video and power over one USB-C DisplayPort cable, and Looking Glass strongly recommends the included one ([LG docs: Standalone and Desktop Modes](https://lfdocs.lookingglassfactory.com/getting-started/looking-glass-go/standalone-and-desktop-modes)). Passive cables of that kind are typically 1–2 m long (inference). A longer run means either:
- HDMI into the third-party WJESOG HDMI-to-USB-C adapter that Looking Glass now recommends ([LG docs: Accessories](https://lfdocs.lookingglassfactory.com/getting-started/looking-glass-go/accessories)), whose power needs are unverified; or
- a small x86 computer beside the window.

**Camera.** Keep the IP65-rated G100 outside, infrared on, aimed down the path so visitors walk toward it, as Frigate's camera guidance advises ([Frigate camera setup](https://docs.frigate.video/frigate/camera_setup)). Behind glass, the camera's own infrared bounces off the pane into the lens. The fix is to turn infrared off, put the lens against the glass and add an outside light ([How-To Geek](https://www.howtogeek.com/407363/how-to-make-a-security-cameras-night-vision-work-through-a-window/); [Swann support](https://support.swann.com/hc/en-us/articles/32878904055321)).

**Radar through glass is unmeasured.**
- Plain glass weakens the signal and adds ghost targets ([TI E2E](https://e2e.ti.com/support/sensor/mmwave_sensors/f/1023/t/718356)).
- Low-E coated glass probably blocks it.
- Outdoors, plants and rain cause false targets ([DFRobot forum](https://dfrobot.com/forum/topic/335517); [Rutronik](https://www.rutronik.com/article/radar-vs-rain-testing-24ghz-and-60ghz-sensors-for-reliable-outdoor-presence-detection)).

Tape a radar behind the actual window and test it before buying one for this role.

**Timing works.** At walking pace, a visitor seen 6–10 m out reaches the door in about 4–8 s (estimate). The reflex fires at first detection, and an image beat fired at the first confident detection lands as they arrive.

**Content has to change too:** big, bold, saturated characters on the dark backdrop; icons or a few huge words rather than sentences; and modest depth close to the focal plane.

**Privacy.** A camera that sees beyond your property boundary brings data-protection duties under UK guidance. The ICO asks you to tell people and recommends a Data Protection Impact Assessment ([ICO domestic CCTV guidance](https://ico.org.uk/your-data-matters/domestic-cctv-systems-guidance-for-people-using-cctv/)). A small "this window reacts to you; nothing is recorded" sign, no recording and no face recognition of visitors cover the spirit of it. Rules vary by country.

**Net:** Placement B is a dusk-to-night or shaded-porch show. Build Placement A first, then trial B as a mode of the same page (`?placement=A|B`).

## A $679 refurbished Mac mini is the cheapest home computer that near-certainly works

Today the M5 MacBook drives everything, so the frame stops when the laptop leaves the house. A second computer has to stay at home with the Go plugged into it. Two hard constraints from Looking Glass narrow the choice:
- **The computer's USB-C port must output DisplayPort video, and that same cable powers the Go.** Looking Glass says the Go takes power and video over a single USB-C cable. The computer must support USB-C DisplayPort Alt Mode, or else use a compatible HDMI-to-USB-C adapter. USB-A-to-USB-C cables will not work ([LG docs: Bridge](https://lfdocs.lookingglassfactory.com/software/looking-glass-bridge); [LG docs: Get Started with Go](https://lfdocs.lookingglassfactory.com/getting-started/looking-glass-go/get-started-with-looking-glass-go); [LG docs: Go troubleshooting](https://lfdocs.lookingglassfactory.com/getting-started/looking-glass-go/troubleshooting)).
- **Bridge has no ARM Linux build, so no Raspberry Pi.** The Bridge 2.6.3 download page offers only Apple Silicon and Intel Mac builds (macOS 12+), Windows 10+, and one Ubuntu script for releases it does not name ([LG: Bridge download](https://lookingglassfactory.com/software/looking-glass-bridge)). Bridge's bundled Linux libraries are x86-64 ([Bridge-Python-SDK](https://github.com/Looking-Glass/Bridge-Python-SDK)).

**No integrated-graphics machine has direct evidence behind it.** Looking Glass's published computer spec for the Go names an Intel i7 or better, an **Nvidia RTX 2060 or better** (a dedicated graphics card) and 16 GB of RAM ([LG Help: computer specs](https://looking-glass.helpscoutdocs.com/article/305-what-computer-do-i-need-to-use-a-looking-glass)). Every machine below, Apple's included, uses graphics built into the main chip, and no one has published frame rates for a Go renderer on any of them. Whether each holds 30 fps is therefore an estimate.

The nearest hints:
- Studio 2, Looking Glass's own WebGL2 hologram player, recommends Apple M1 or newer. It says Intel or AMD integrated graphics may cope with lighter tasks but play live holograms less smoothly ([LG docs: Studio 2.0 Alpha](https://lfdocs.lookingglassfactory.com/software/looking-glass-studio/studio-2)). Playing holograms is a different, lighter workload than this scene.
- A Radeon 780M scores about the same as an Apple M1 in the 3DMark Wild Life Extreme benchmark: 5,305 against 4,966 (search summary) ([NanoReview](https://nanoreview.net/en/gpu-compare/radeon-780m-vs-apple-m1-gpu-8-core)).
- Intel N150 mini PCs score 321–401 in 3DMark Time Spy Graphics, against 986–1,428 for Intel Iris Xe ([Notebookcheck: BMAX B4 Turbo](https://www.notebookcheck.net/BMAX-B4-Turbo-review-Inexpensive-mini-PC-with-Intel-N150.978694.0.html)).

From these, the notes estimate:
- Apple M1 or newer, and Radeon 780M/680M graphics, likely hold 30 fps at 48 views.
- Iris Xe is plausible but must be tested.
- N100/N150 graphics manage only with fewer views or a smaller quilt.

### The price ladder

The confidence labels are the research notes' own. Prices are in US dollars, before tax, and dated. Several are Black Friday prices that will not last.

| Confidence | Machine | Price, date, where seen | Cables or adapters | Total |
|---|---|---|---|---|
| **Near-certainly works** | Apple Certified Refurbished M4 Mac mini. RAM and storage are not shown; the "was $799" price suggests 16 GB/512 GB (inference; confirm on the listing) | $679, 26 Nov 2026, Apple's refurbished store ([Apple Refurbished](https://www.apple.com/shop/refurbished/mac/mac-mini)) | None: the Go's own USB-C cable plugs into a rear Thunderbolt port | $679 |
| **Near-certainly works** (new) | Mac mini M6, 16 GB/256 GB | $779 (list price $899), checked 26 Nov 2026, Amazon US via Macworld ([Macworld](https://www.macworld.com/article/1373543/best-macbook-mac-black-friday-week-deals-2026.html)) | None, as above | $779 |
| **Probably works** | Used Mac mini M1, 8 GB (16 GB preferred) | $499 for 8 GB/512 GB at MacPro-LA, checked 11 Nov 2026; $488 for 8 GB/256 GB at Back Market, on a tracker dated 7 Oct 2026; both search summaries ([MacPro-LA](https://macpro-la.com/fr/pages/used-mac-mini-m1-price); [refurb.me](https://www.refurb.me/blog/mac-mini)) | None expected: its Thunderbolt/USB 4 ports output DisplayPort per Apple's M1 specs (not re-checked) | ≈ $490–$500 |
| **Probably works** (Windows) | Ryzen 7 8745HS / Radeon 780M mini PC (Getorli), 16 GB/500 GB, Windows 11 included | $510 with an Amazon coupon, PCWorld, 23 Nov 2026 ([PCWorld](https://www.pcworld.com/article/2971789/black-friday-mini-pc-deals-what-to-expect.html)) | None if the listing shows USB4 or a USB-C port with DisplayPort; otherwise the HDMI adapter | ≈ $510 |
| **Might work** | Intel N150 mini PC with a USB-C port that outputs DisplayPort (BMAX B4 Turbo class), 16 GB, Windows included | Median $349, low $280.79, Amazon US listings on 1 Nov 2026 via ComputingForGeeks ([ComputingForGeeks](https://computingforgeeks.com/mini-pc-prices/)) | None if the USB-C port outputs DisplayPort; otherwise the HDMI adapter | ≈ $280–$350 |

For any rung, an optional HDMI "dummy plug" (about $10, estimate) is cheap insurance; see the unattended-running notes below.

**Why the Mac mini tops the ladder:**
- It uses the same platform, browser and Bridge build as the M5 MacBook, and plugs in with the same cable.
- Use a rear port. The M6's three rear Thunderbolt 4 ports carry DisplayPort, but its two front USB-C ports are listed only as USB 3 ([Apple: Mac mini specs](https://www.apple.com/mac-mini/specs/)).
- Models from 2024 onward get a setting that restarts them after a power cut (below). They idle at 4 W and make 5 dBA of noise at idle.
- "Near-certainly" describes compatibility. The frame rate is still an estimate. The notes base it on the M5 MacBook already running the scene, which has not happened yet because the Go was not connected during research.
- Amazon's $779 for the M6 beats Apple's $899 even after Apple's $100 gift card for a Mac mini bought 27–30 November ([Macworld](https://www.macworld.com/article/1373543/best-macbook-mac-black-friday-week-deals-2026.html)). Whether education pricing stacks with the gift card is unverified.

**What to check on the lower rungs:**
- **Used M1:** check that 8 GB does not run short with Chrome, the Claude desktop app and Bridge open. Also check that macOS 26 still offers restart after a power failure on that model; Apple's page covers only models from 2024 on.
- **780M Windows box:** check that the Go's light turns blue on the box's USB-C port and that Bridge for Windows finds it. The 8745HS is reportedly a China-only chip with no official launch (search summary) ([Notebookcheck: Ryzen 7 8745HS](https://www.notebookcheck.net/AMD-Ryzen-7-8745HS-Processor-Benchmarks-and-Specs.1007248.0.html)). At least one 8745HS box ships with one of its two memory slots filled, which Notebookcheck says holds back the graphics ([Notebookcheck: Chuwi AuBox](https://www.notebookcheck.net/Best-Mini-PC-under-450-Dollars-Chuwi-AuBox-with-AMD-Ryzen-7-8745HS-review.1068991.0.html)).
- **N150 box:** many lack a USB-C port that outputs video. The Beelink EQ14's USB-C reportedly supports neither DisplayPort nor charging (search summary). The BMAX B4 Turbo's supports both, but it runs single-channel memory ([Notebookcheck: Beelink EQ14](https://www.notebookcheck.net/Beelink-EQ14-mini-PC-review-Ready-to-go-HTPC-for-under-200.939127.0.html); [Notebookcheck: BMAX B4 Turbo](https://www.notebookcheck.net/BMAX-B4-Turbo-review-Inexpensive-mini-PC-with-Intel-N150.978694.0.html)). Expect to cut the view count or quilt size, and buy only with a free-return window.

**What to avoid, and why:**
- **Raspberry Pi and other ARM Linux boards:** no Bridge build, no DisplayPort over USB-C, and weak graphics.
- **Chromebooks, Android TV boxes and compute sticks:** no Bridge build, or HDMI-only with weak chips that slow down when hot (inference).
- **HDMI-only machines in general:** they need the third-party HDMI-to-USB-C cable Looking Glass recommends ([LG docs: Accessories](https://lfdocs.lookingglassfactory.com/getting-started/looking-glass-go/accessories)). Retail listings for that type of cable say its USB-A lead powers the cable but not the display, though listings disagree (search summary) ([Newegg listing](https://www.newegg.com/p/3C6-00U7-00HW5)). Whether Bridge can read the Go's calibration over it is also unknown.
- **Used 8th–10th-generation business mini PCs** (ThinkCentre, OptiPlex, EliteDesk): weak UHD 630 graphics and no DisplayPort over USB-C, so you are back on the adapter route.
- **Intel Macs:**
  - The 2018 Mac mini idles at 19.9 W, against 4 W for an M4 or M6 ([Apple: power consumption](https://support.apple.com/en-us/103253)).
  - The newest version of Looking Glass's own Studio app has dropped Intel Macs ([LG docs: Studio](https://lfdocs.lookingglassfactory.com/software/looking-glass-studio)).
  - macOS 27 reportedly supports only Apple Silicon (search summary) ([9to5Mac](https://9to5mac.com/2026/05/18/macos-27-will-drop-support-for-these-four-mac-models/)).
- **Windows on ARM (Snapdragon):** no ARM build of Bridge is documented.

### The finished frame does not need Claude running

**The frame never calls Claude.** Reflexes run in the page, and the director calls the speed-first provider chosen earlier. Claude Code is the tool for building and changing the frame. Keeping it usable at home is a convenience; the frame works without it.

**Requirements.** Claude Code runs on macOS 13+, Windows 10 1809+, Ubuntu 20.04+ and Debian 10+, on x64 or ARM64 processors, with 4 GB+ of RAM and an internet connection. It needs a Pro, Max, Ultra, Team, Enterprise or Console account ([Claude Code: Advanced setup](https://code.claude.com/docs/en/setup)). Every rung of the ladder meets these, so **keeping Claude available adds no hardware requirement**. Prefer 16 GB so that Claude, Chrome, MediaPipe and Bridge do not compete for memory (inference).

**Reaching it from a phone or browser.** Remote Control connects claude.ai/code, or the Claude app for iOS and Android, to a Claude Code session running on the home machine ([Claude Code: Remote Control](https://code.claude.com/docs/en/remote-control)):
- Code and files stay on the home machine, and local MCP servers stay available.
- A `--chrome` option lets the session use Chrome on that machine, so it can look at the frame page.

**Keeping the process alive.** The computer has to stay on, and the `claude` process has to keep running ([Claude Code: Remote Control](https://code.claude.com/docs/en/remote-control)):
- API keys are not supported for Remote Control.
- In server mode (`claude remote-control`), a network outage of roughly 10 minutes makes the process exit.
- `claude remote-control --continue` brings sessions back for about four hours afterwards.

So run it as a job that restarts whenever it exits: launchd on a Mac, systemd on Linux, or Task Scheduler on Windows. Accept its one-time prompts by hand first (inference from the notes).

**Cloud sessions cannot touch the hardware.** They run on Anthropic-managed infrastructure ([Claude Code: Remote Control](https://code.claude.com/docs/en/remote-control)). They can edit the project's code, but they cannot reach the Go, Bridge, go2rtc or the camera on your home network.

**Platform differences.** macOS and Windows support everything. On Linux the Claude desktop app is in beta and lacks Computer Use ([Claude Desktop on Linux](https://code.claude.com/docs/en/desktop-linux)). Native installs update themselves in the background, and a "stable" channel takes builds about a week old ([Claude Code: Advanced setup](https://code.claude.com/docs/en/setup)).

### Unattended running, briefly

- **Auto-login and FileVault (Mac).** Apple turns off automatic login when FileVault disk encryption is on (search summary) ([Apple Support: log in automatically](https://support.apple.com/102316)). An unattended Mac therefore means choosing hands-free login over disk encryption. On Windows, Microsoft's Sysinternals Autologon tool sets up automatic login, but an administrator can recover the stored password ([Microsoft Learn: Autologon](https://learn.microsoft.com/en-us/sysinternals/downloads/autologon)).
- **Power cuts.**
  - On a 2024-or-later Mac mini with macOS 26.5+, the setting "Start up when power is connected: Always" also restarts it after a power failure ([Apple Support 125517](https://support.apple.com/en-us/125517)).
  - Older Macs have a power-failure checkbox that, per community reports, works only after an unclean power loss (search summary) ([Apple Community](https://discussions.apple.com/thread/255886644)).
  - Windows and Linux boxes need a "restore on AC power loss" setting in the BIOS. Its name varies, so check that it exists on the chosen model.
  - Studio 2's automatic power-on setting brings the Go itself back ([LG docs: Studio 2.0 Alpha](https://lfdocs.lookingglassfactory.com/software/looking-glass-studio/studio-2)).
- **Sleep and updates.** Set the machine and its display never to sleep. Turn off automatic major OS upgrades so a reboot cannot land on a setup screen (inference from the notes).
- **Running with no other screen.** Looking Glass says nothing about the Go being the computer's only display. An HDMI dummy plug (about $10, estimate) is cheap insurance, and it gives remote-desktop sessions a normal landscape screen instead of the Go's portrait one. For fixes while away, the notes suggest screen sharing and SSH over a private network such as Tailscale; these standard tools were not researched in depth.
- **Power and noise.**
  - The M4 and M6 Mac minis idle at 4 W (65–70 W maximum), and the M1 at 6.8 W ([Apple: power consumption](https://support.apple.com/en-us/103253)).
  - N150 boxes averaged 21–22 W under load, and the BMAX's fan never stops ([Notebookcheck: BMAX B4 Turbo](https://www.notebookcheck.net/BMAX-B4-Turbo-review-Inexpensive-mini-PC-with-Intel-N150.978694.0.html)).
  - The frame renders continuously, so expect roughly 10–25 W for a Mac mini (about $15–37 a year), 15–22 W for an N150 box ($22–33) and 25–45 W for a 780M box ($37–67). Add up to about 6.5 W for the Go. All of these are estimates at an assumed, unverified $0.17 per kWh.
  - Dropping the frame rate when nobody is around cuts this.

## Liteforms, a browser MCP and the Meshy MCP replace last time's Unity bridge

### Repositories worth copying from

The most useful new repository is Liteforms Web itself ([liteforms-web](https://github.com/Looking-Glass/liteforms-web); [hologramWindow.ts](https://github.com/Looking-Glass/liteforms-web/blob/main/lib/avatar/hologramWindow.ts); [lookingGlassCalibrationSync.ts](https://github.com/Looking-Glass/liteforms-web/blob/main/lib/avatar/lookingGlassCalibrationSync.ts)). Its `lib/avatar` folder holds:
- working Go calibration sync;
- a popup opener that picks the first non-primary screen instead of matching "LKG";
- expression and mouth controllers, lip sync and tail physics.

Copy pieces rather than fork it wholesale, because its avatar layer assumes VRM, and **VRM requires a human skeleton** ([VRM humanoid spec](https://github.com/vrm-c/vrm-specification/blob/master/specification/VRMC_vrm-1.0/humanoid.md)). The same is true of TalkingHead, which needs a Mixamo rig plus mouth-shape blend shapes ([TalkingHead](https://github.com/met4citizen/TalkingHead)), and of three-vrm 3.6.0 ([three-vrm](https://github.com/pixiv/three-vrm)). They fit the boy, not the tiger.

Two smaller projects contribute design patterns:
- **gahyeon's rule** that the language model decides only the intended behaviour and never picks coordinates or animation files, with reflex, behaviour and cognition layers that never block each other ([gahyeon](https://github.com/LEE-Kyungjae/gahyeon)).
- **kyoko's motion database**, in which a model auto-labels animation clips and a vector search retrieves a fitting one ([kyoko](https://github.com/marukun712/kyoko)).

None of these frameworks has a mode where two characters take turns talking; that is new code.

### MCP servers and agent tooling

**For the agent's eyes:**
- **Chrome DevTools MCP** (v1.14.0, 24 November 2026) gives screenshots, readable console errors and performance traces. It sends usage statistics by default unless started with `--no-usage-statistics` ([chrome-devtools-mcp](https://github.com/ChromeDevTools/chrome-devtools-mcp)).
- **Playwright MCP** (v0.0.86) works from page structure snapshots and can attach to a running Chrome ([playwright-mcp](https://github.com/microsoft/playwright-mcp)).
- **Claude in Chrome** does similar work for Claude Code users ([Claude Code docs: Chrome](https://code.claude.com/docs/en/chrome)).

**For assets:**
- **The official Meshy MCP** (v0.6.13, 23 November 2026) has 29 tools, including smart topology, rigging, animation and text-to-motion. It is the engine of the character pipeline ([meshy-mcp-server](https://github.com/meshy-dev/meshy-mcp-server)).
- **Blender MCP**, now called `mcp-for-blender`, lets an agent run Blender Python and look at its own viewport. Use it for repairs such as adding mouth shape keys or tail bones, reducing triangle counts and exporting GLB files ([mcp-for-blender](https://github.com/ahujasid/mcp-for-blender)).

**For code:**
- The three.js repository ships `llms.txt` docs written for AI models ([three.js](https://github.com/mrdoob/three.js)), and `threejs-skills` packages agent skills ([threejs-skills](https://github.com/CloudAI-X/threejs-skills)).
- A 2026 guide warns that models still suggest three.js APIs that were removed years ago. It recommends pinning the three.js version, an AGENTS.md file listing banned APIs, and automated browser tests with rendering budgets ([GamesByAI](https://gamesbyai.win/guides/threejs-with-ai-agents/)).

**What does not exist:**
- No MCP for controlling a Looking Glass exists ([Looking-Glass GitHub org](https://github.com/Looking-Glass)); your Looking Glass docs MCP covers reference questions.
- Godot has rich new MCP servers, but its only Looking Glass plugin is a 2021 Windows-only community project ([GodotHoloPlay](https://github.com/CaptainProton42/GodotHoloPlay)).

**The loop's limit is unchanged.** An agent's screenshot shows one view on the Mac's screen, not depth on the Go. Add a debug mode that shows the quilt or the centre view for the agent, and budget a human look at the device after every phase.

## Build on the laptop first, then buy the home computer once its frame rate is known

The whole system is one Chrome page plus a few quiet helpers on the Mac. The page owns perception, reflexes, animation and rendering. The director owns rate limits, memory and every call to a cloud model. Nothing in the page ever waits on the director: beats arrive when they arrive, and the reflexes and idle animation carry the scene in the meantime.

```
 Camera: G100 RTSP ch2 (via go2rtc → WebRTC) or USB webcam    Radar: LD2450 (ESPHome /events)    Mic
                         │                                              │                         │
┌────────────────────────▼──────── Chrome window on the Go, served from http://localhost ─────────▼──────┐
│ Perception: MediaPipe pose · gesture · face · audio classifier (10–15 Hz) + radar targets              │
│ Tier 0 reflexes: look-at, turn, wave back, startle   (< 0.1 s, no AI model)                            │
│ Animation: idle scheduler · clip mixer · face atlas · speech bubbles                                   │
│ Render: three.js scene → 48–66-view quilt → interlacer (stock WebXR 0.6.0 first, own shader later)     │
└──────────────▲───────────────────────────────────────────────────────────────┬─────────────────────────┘
               │ beats (strict JSON)                                            │ meaningful events (WebSocket)
┌──────────────┴────────────────────────────────────────────────────────────────▼─────────────────────────┐
│ Node "director" on the Mac: cooldowns · de-duplication · daily cap · memory log · holds the API key    │
│ Route b (default): detections as text → Cerebras gpt-oss-120b, low reasoning                           │
│ Route a (new visual events only, in parallel): + one 720p crop from go2rtc /api/frame.jpeg             │
│ Off-path: local Qwen3-VL captions · nightly memory digest · optional weekly storyline                  │
└────────────────────────────────────────────────────────────────────────────────────────────────────────┘
 Looking Glass Bridge: calibration over localhost (required in stage 1; can be cached to a file in stage 2)
```

### Where the research disagrees, and what this plan does

| Disagreement | One side | Other side | This plan |
|---|---|---|---|
| Renderer | Start from Liteforms and stock `@lookingglass/webxr` 0.6.0: Looking Glass's own path, proven on the Go in 2026 | Write a small interlacing shader: one window, no popup or click, no frozen dependency | Stock first as the reference; own shader (ported from PR #59) for the permanent install; keep a switch between them |
| Character medium | Browser notes: hand-drawn comic art suits a 2D canvas stack | Character notes: Meshy toon 3D is the most automatable and the only route with real parallax | Low-relief toon 3D with drawn faces; Spine 2D as the fallback if the look fails on the device |
| Backdrop | Looking Glass: a textured, lighter backdrop; a black void feels disembodied | Black hides ghosting (unverified) and survives a bright window (inference) | Dark-to-mid textured bookshelf by default; black mode for night and the window; runtime toggle |
| Vision model | Tooling notes: Claude for vision-heavy turns | Reworked camera notes (governing): speed-first; Haiku 5.5 measured at ~7.5 s to first token | Cerebras `qwen-3.8-27b`; Claude considered only for the optional long-form job |
| Tiger animation | Meshy MCP README: rigging described as humanoid-only; quadruped rigs get little beyond walk and run | Live library query: 29 leopard and 7 cat clips usable on any quadruped rig | Biped rig with a procedural tail first; quadruped variant later if wanted |
| FP400 zones | One review: zones work over Thread without a hub | Aqara's spec text: zones need a supported hub | Moot if you buy an LD2450; if you buy an FP400, assume a hub is needed |

### Phased build plan

| Phase | What you build | Done when |
|---|---|---|
| 0. Hardware truth | Plug the Go into the M5 MacBook (Desktop Mode, extended display, 1440×2560 portrait ([LG docs: Display Settings on macOS](https://lfdocs.lookingglassfactory.com/software/looking-glass-bridge/display-settings-on-macos))). Confirm Bridge sees it and save the calibration JSON. Run Liteforms Web on the Go. Script a benchmark of 50 captured frames and 50 detection-text prompts against Cerebras `qwen-3.8-27b` (with and without an image), `gpt-oss-120b`, Gemini 3.5 Flash-Lite and GPT-6 Luna from your home connection | Calibration file saved, Liteforms visible on the Go, measured first-token times in a table |
| 1. Scene on stock WebXR | Vite project, three.js pinned at r184, `@lookingglass/webxr` 0.6.0. Bookshelf backdrop with a black/none toggle. Placeholder characters. Tune the focus target, scene size, depth and field of view. Quilt view on the Mac for the agent | The shelf reads with clear depth on the Go at 30 fps or better |
| 2. Characters | Generic-prompt reference images → Meshy t2.5 at ~20k triangles with `meshy-n1` → rig → clip packs → text-to-motion extras. Toon bands, hull outlines, face atlas, 12 fps stepping, depth squash, procedural tail, idle scheduler | Both characters idle believably for an hour with nothing static |
| 3. Reflexes | Webcam via `getUserMedia`; MediaPipe pose, gesture and face; look-at; wave-back; audio classifier in a worker | The characters turn within a frame of someone entering |
| 4. Measure on the laptop, then buy the home computer | With the first working prototype on the M5 MacBook (scene, both characters, MediaPipe running), log frame rate and GPU time at 48 and at 66 views for 10 minutes. Use Chrome DevTools' Performance panel or the `EXT_disjoint_timer_query_webgl2` GPU timer. Use the spare GPU time to choose a rung of the price ladder, then buy. *This step is a recommendation, not a sourced finding.* Measuring costs nothing, and it produces the one number the research could not find: how much slower a machine the frame can get away with. Waiting may cost the Black Friday prices; Apple's refurbished store is not a holiday promotion, but its stock changes (inference) | Laptop frame rate and GPU headroom known at both view counts; home computer ordered |
| 5. Director and speech | Node director; Cerebras text beats with a strict schema; cooldowns; troika speech bubbles; parallel image route; daily memory log | Beats land in about 1.5 s with no repeats inside the cooldowns |
| 6. G100, radar, placements | go2rtc on ch2 with a watchdog; LD2450 over `/events` with a 100–200 ms throttle; angle fusion of radar and faces; `?placement=A|B` | 24 hours of stable video; gaze follows the radar in the dark |
| 7. Permanent install on the home computer | Move the project to the home computer and install Bridge. Own shader ported from PR #59, behind a switch; cached calibration. Login item plus Chrome `--app` and the automatic-fullscreen policy. Auto-login, power-cut restart, never-sleep; night dimming; Go auto power-on. Claude Code with Remote Control as a job that restarts on exit. Nightly digest and storylets | The frame comes back with no clicks after a reboot and a pulled plug; a phone reaches Claude on the home machine |
| 8. Window trial (optional) | Visibility at dusk and night, glass reflections and a hood, the cable run, camera outside, radar-through-glass test, notice sign | Visitors at 1–3 m can read the characters at dusk |

### Shopping list

| Item | Why | Price as found | Priority |
|---|---|---|---|
| Nothing new to start | Go, M5 MacBook, Bridge 2.6.3, G100 and Chrome are already in hand | owned | n/a |
| Meshy Pro (if not already subscribed) | API and MCP access; 1,000 credits a month | $20 a month, or $12 a month billed yearly; Black Friday offer to 2 Dec 2026 ([Meshy pricing](https://www.meshy.ai/pricing)) | Needed for phase 2 |
| Cerebras (your paid developer account) | Director model | Already in hand; usage likely under $0.50 a day at 200 events (estimate) | Needed for phase 5 |
| Home computer, bought after the laptop prototype | Keeps the frame running when the MacBook leaves the house | Refurbished M4 Mac mini, $679 (Apple, 26 Nov 2026), near-certainly works; cheaper rungs are on the price ladder | Needed for phase 7 |
| HDMI dummy plug | Insurance if Bridge or Chrome misbehave with the Go as the only display; gives remote desktop a normal screen | ~$10 (estimate) | Optional |
| LD2450 ESPHome sensor (Everything Presence Lite or Apollo MTR-1) | Each person's angle and distance, in the dark too | $39 / $39.99 | Recommended |
| USB webcam | Lowest-latency bookshelf camera | not priced in the research | Optional |
| Window kit: long HDMI plus a WJESOG HDMI-to-USB-C adapter (or an x86 mini PC by the window), a dark hood, a notice sign | Placement B only | not priced; the adapter's power needs are unverified | Only for B |
| Skip for now | Aqara FP400 ($79.99), OAK-D Lite ($269), Spine Professional ($379), Leap Motion; as home computers: Raspberry Pi or other ARM boards, Chromebooks, Intel Macs, older business mini PCs | as cited above | Not needed |

### Test these on the real Go first

Run these on the M5 MacBook first. Rows marked *(home)* belong to the home computer's first hour, and you repeat the connection and frame-rate rows on that machine too.

| Test | Why it comes first | Pass looks like |
|---|---|---|
| Connection and Bridge: the Go on a USB-C port that outputs DisplayPort (a rear Thunderbolt port on a Mac mini); solid blue light; a 1440×2560 portrait display, extended, not mirrored. Bridge lists the Go; Looking Glass's web test runs in Chrome; read `/available_output_devices` and check for subpixel-cell data | No live Go calibration was seen during research | The 3D test logo shows; calibration JSON saved; layout known |
| Liteforms Web on the Go; note whether the popup lands on the Go by itself | Proves the whole chain on this Mac; the "LKG" screen-name match is unverified on macOS | A sharp avatar on the Go |
| Numbered-view test quilt through the stock renderer and your own shader | Your own interlacer has to match before you rely on it | Views appear in order with no colour fringing |
| Frame rate, on the laptop and then on the home computer: two ~20k toon characters plus the shelf at 48 and at 66 views, with MediaPipe Pose at 10–15 Hz and the go2rtc stream live, for 10 minutes | No benchmark exists for any integrated GPU, Apple's included; GPU contention is untested; the laptop figure sets how cheap the home computer can be | A steady 30 fps or better for 10 minutes, with no frame time creeping up from heat |
| Go as the only display *(home)*: unplug any other monitor, reboot and repeat the Bridge test | Looking Glass says nothing about the Go being the only display | Bridge and Chrome behave; if not, add an HDMI dummy plug and retest |
| Depth and legibility: focal plane, depth setting, bubbles at 1, 2 and 3 m, each backdrop mode in room light | Screenshots cannot show depth | Faces sharp and bubbles readable at the bookshelf distance |
| Model latency benchmark (phase 0) | No image-attached latency has been measured anywhere | Measured first-token and total times per provider |
| G100 ch2 through go2rtc for 24 hours; glass-to-glass latency | Forum failures reported; no latency figure exists | No stalls beyond what the watchdog recovers |
| Cold start and power cut *(home)*: auto-login (FileVault off on a Mac) and an auto-start job (Bridge, then the Node server and go2rtc, then Chrome on the Go). Reboot twice, then pull the plug for 30+ seconds and restore it | The automatic-fullscreen policy is untested on a second macOS display; power-cut restart depends on model and OS version | The hologram returns with no clicks after reboots, a disconnect and the power cut |
| Claude and remote access *(home)*: install Claude Code; run `claude remote-control` in the project folder, accepting the one-time prompts; connect from a phone; make it restart on exit. Check remote access from a phone on cellular data | Server mode exits after about 10 minutes offline; the one-time prompts block an unattended start | After a reboot, the phone reaches the session and the machine |
| Window (if B): day, dusk and night visibility; radar through the glass; infrared bounce; cable run | No brightness spec; low-E glass loss unknown | A clear night read; detection holds |
| 24/7 soak for heat and image retention | No official panel, thermal or burn-in data for the Go | No retention after a week of idle animation |

## Conclusion

The hard part has moved. Last time the effort went into engine plumbing: a plugin alpha, render-pipeline surgery, a preview app, and an MCP bridge into a GUI editor. This time the plumbing is a localhost page, a frozen but working library that you will eventually replace with a shader you own, and a couple of small helpers. What remains hard is art direction, meaning AI-generated 3D that reads as ink on paper from 66 angles, and the judgement only your eyes on the Go can supply.

The speed-first model choice is also less fragile than it looks. The two-tier design never makes the characters wait on a model. Reflexes carry the feeling of being alive, and the language model only has to land a bubble within a second or two, a budget several providers can plausibly meet even before the image-latency question is settled.

The largest unknowns are cheap to resolve. One evening with the Go plugged in (calibration, Liteforms, a test quilt, a frame-rate check) and one hour of scripted calls against 50 captured frames answer most of what the research could not.

The two placements are really two products built from one codebase: an intimate, eye-contact companion on the bookshelf, and a bold, nearly wordless night-time doorstep show in the window. Building them as switchable modes, rather than compromising one scene to serve both, is the main design decision the research points to.
