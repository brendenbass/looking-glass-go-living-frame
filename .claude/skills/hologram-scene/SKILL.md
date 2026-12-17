---
name: hologram-scene
description: Limits, order of work, code pattern and known faults for scenes on this project's Looking Glass Go (three.js in living-frame, filmed on the Mac into finished clips). Use it before planning, building, changing or reviewing any scene, figure, hologram view, still or clip meant for the Go, including small changes to an existing view (the nativity, the village, the programme's holograms) and figures modelled in Blender or Meshy. Not for the Go's player, the daily job's runs, Apple Home or the live cat on the Mac.
---

# Hologram scenes for the Looking Glass Go

For whoever plans, builds, changes or reviews a scene, figure or clip that will play on the Go. Each number below has an ID; its source and kind (measured, worked out, the owner's word, a plan's advice, the maker's advice) are in `references/bounds.md`. The story behind each rule is in `LESSONS.md` ("The Looking Glass Go and its video", "Rendering clips on the Mac", "Working with the owner"). Read the entry when a rule seems not to fit your case. N1 to N26 are the items of the nativity's review (`PLAN-nativity-review.md`, "The one list"). To review, use `references/review.md`.

First, the rules in `NEXT-SESSION.md` ("Rules that must not be broken") hold: never open `director/.env.local`, `kiosk/camera.local.env` or `homekit/.persist/`. In scene work the orchestrator, not the builder, puts anything on the Go. One render at a time on this Mac.

## The display in one paragraph

The Go's window is 7.45 cm wide and 13.24 cm tall (D1). Every scene sits inside the same bookshelf box: a red book wall at x = -3.725 cm, a green one at +3.725, the shelf board at y = 0, a wooden back (the owner's "fake wall") at z = -8, the glass at z = 0 (minus is behind it). The Mac draws 66 views across a 54 degree cone, each only 372 x 682 pixels (D3, D4), from a virtual eye 54 cm away at mid-height, so the board is seen almost edge-on. It weaves them into one picture and films finished clips. The Go only plays video: H.265, double-wide 2880 x 2560, no B-frames, at a little under 30 frames a second. It holds the last frame for about 0.1 to 0.4 s at every repeat and change of clip (D9, D10, V6). It is sharpest at the glass. Something 1 cm deep shows about 1 cm apart from one side of the cone to the other (D7), and the eye sees only a few neighbouring views at once [inference, LESSONS 6 Dec]. Each view is drawn and processed on its own, so anything computed across the screen differs between views and shimmers.

## Depth comes first

The owner, 15 Dec: "we need to make good use of the depth, two inches in front of the glass and the depth all the way back to the fake wall so we can get good parallax. Otherwise it feels very flat." This rule wins over Looking Glass's advice to stay behind the glass, and over this project's older habit of keeping everything within about 1 cm of it (W0).
- **Plan every scene as separate layers with gaps between them,** from about +5 cm to -8 cm, each named in the plan with its depth. Let near layers overlap far ones in the picture, so that they slide past each other as the head moves. One continuous slope from the glass to the wall gives little parallax: the nativity's hill was one, which is why it has a depth pass (`PLAN-nativity.md`, "The depth pass").
- **In front: small things, near the middle, none cut by any edge of the window from any view.** A thing cut by the edge while it stands before it stops looking solid. The half-width allowed is 3.16 cm at +1, 2.02 at +3 and 0.88 at +5, and the lowest point must be 0.12 z above the board (W4, W5, W6). Behind the glass the edge may cut background, as a real window does.
- **At the glass: only what must be read sharp** (numbers, faces) (W1).
- **The front is no softer than the back by one measure:** at +5 cm a point moves about 4.2 px between neighbouring views, less than the back wall's 5.4 px at -8 (W6) [worked out, not yet seen on the Go].

## Order of work

1. **Plan with numbers.** Write `PLAN-<scene>.md` with its layers and their depths, and bounds in cm, Mbit/s, draw calls and views, not adjectives: a look asked for in words comes back as the words say (LESSONS, 4 Dec). Weigh the bounds against each other before setting them (W9). Before asking the owner anything, search the plans' logs and handoffs for an answer they already gave (6 Dec).
2. **Build in code** (pattern below), arranging it in the live preview.
3. **Stills before motion:** the large centre view, then views 0, 8, 33, 57 and 65, each at its own size and enlarged x3. Judge sharpness and brightness on single views. The woven picture's wide footprints are depth, not blur (6 Dec). Measure brightness with `region-light.mjs`; count what each view shows with `viewRaster.ts`.
4. **One still on the Go for the owner, before any clip is filmed.** The builder hands back stills. The orchestrator puts one up, says so, and asks the owner; clips are filmed after the answer. Two passes judged only on rendered pictures were disliked at first sight on the Go, after an hour and a half of work (4 Dec).
5. **A two-second cost take** of the staying loop before filming, calibrated against a view already filmed (V5).
6. **Film** three clips: arriving from Home 1 (the empty shelf), staying (a loop that closes exactly), leaving back to Home 1 (T2). A hologram view meets the next at Home 2 instead (T3), filmed by the loop maker and `weather-show/programme/assemble.mjs`; read `weather-show/HANDOFF.md` first.
7. **Review** (`references/review.md`). After a round of changes, look at the whole picture again, not only each change's before-and-after pair (7 Dec).
8. **Merging is the orchestrator's job.** A new view's line in `weather-show/programme.json` stays `"on": false` until the owner's word. A change to the page's code empties the takes' store, so the day's takes are filmed by hand before the 05:00 run (7 Dec).

When the owner asks to change one thing in a look they know, change only that (4 Dec). Make changes big enough to see on the Go: four polish passes driven by metrics showed the owner nothing (28 Nov).

**Motion is written in code; Blender and Meshy supply form only.** Motion in code closes its loop by construction. Meshy's clips have no loop or start-pose settings (`reports/Looking Glass Go reactive characters.md`, 26 Nov update). A modelled shape goes into the scene's one merged mesh with its colours on the vertices, so the scene's baked light falls on it like the rest (C3, S1). Blender 5.3.1 and nine `blender-*` skills are installed: read `.claude/skills/BLENDER-SKILLS.md` for the axes and the vertex colours of a GLB. A material that does not use the vertex colours exports them all white, and the figure arrives white. **For a modelled figure, read `references/figures.md`:** how it gets into the page, where its sources live, its colours, the shading in its folds, and the checks. The owner allows Meshy credits for scene work (15 Dec) and prefers Meshy's figures (17 Dec); each plan names a limit, and the balance is reported before and after.

## The bounds

| ID | Bound | Why | Kind |
|---|---|---|---|
| W0 | Layers from about +5 cm in front to -8 cm (the back wall), with gaps | parallax; otherwise "it feels very flat" | owner |
| W0b | Still things in front at most about +3; farther out only what moves there slowly and comes back | a still star at +4.2 read "a bit soft"; motion toward the viewer shows the depth | owner, 17 Dec |
| W1 | At the glass only what must be read sharp (numbers, faces) | sharpest there; the cat 1.9 cm back read as blurry | plan, owner |
| W4 | In front: 0.123 z <= y <= 13.24 - 0.123 z (the nativity adds 0.03 at the bottom) | outside it, the window's bottom or top edge cuts it | worked out |
| W5 | In front, from every view: abs(x) <= 3.16 at +1, 2.59 at +2, 2.02 at +3, 1.45 at +4, 0.88 at +5 | a thing in front cut by the edge stops looking solid | plan, worked out |
| W7 | Behind: abs(x) <= 3.29 at 1 cm deep, 2.86 at 2, 2.00 at 4, 0.27 at 8 to stay whole from every view | behind, the edge may cut background, not a figure's head | worked out |
| W8 | Figures: head and upper body seen in views 8 to 57 | asking every figure whole from every view stacked the nativity's into steps (W9) | plan |
| D3 | A view is 372 x 682 px; a face about 10 px | outline and colour read, fine detail does not | worked out; measured |
| S1 | Nothing thinner than 0.25 mm (about 1.2 px of a view), colour bands included | under a pixel, a part comes and goes between views [inference] | plan |
| C1 | At most about 12 draw calls a view (the nativity: 2 of its own) | every mesh is drawn 66 times a frame | plan |
| C3 | A modelled figure: at most 10,000 triangles, no new draw call | it joins the one merged mesh | plan |
| V1 | Any clip at most 110 Mbit/s (it was 50 to 65 until 17 Dec) | the Go drew a 190 Mbit/s H.265 clip at 29.7 frames a second | plan; measured |
| V3 | A falling flake costs about 1.3 Mbit/s; skiers and lift 12 to 17; rain 224; the still nativity 16 | small moving things cost far more than a big still scene | measured |
| V5 | A 2 s cost take predicts the film within about 4 % | measure before filming | measured |
| T2 | Arriving and leaving meet Home 1 to the byte; the loop closes exactly | every view starts and ends there, so any can follow any other (`PLAN-show-structure.md`) | plan, checked by tools |
| L1 | Light from one direction, cast on surfaces; every glow has a visible source; no shafts in the air | light must make sense physically (the owner, 1 Dec) | owner |
| L6b | What glows lights the shelf: its colour lands on the red book, the green book, the back wall and the board (about grey 60 to 90 at the brightest spot), and moves when the source moves | it is what makes a scene look as if it stood in the bookshelf | owner, 17 Dec |
| L3 | A beam or glow at most about 40 % of the luminance of what it shows | brighter buries it | plan |

## Where Looking Glass's advice and this project differ

Looking Glass's guidelines are at lfdocs.lookingglassfactory.com, Key Concepts, 3D Design Guidelines (written for Unity, live rendering).
- **In front of the glass.** They: keep content behind the front glass; only small things that do not hold the focus, and only briefly. Here the owner's rule of 15 Dec wins: use up to about +5 cm in front, for the whole loop, with small things near the middle that no edge cuts (W0, W5).
- **Bloom and other screen effects.** They: bloom, colour grading, depth of field, ambient occlusion and vignette "can greatly enhance" the picture. Here: never. Each view is processed alone, so the effect differs from view to view and shimmers. Draw glows as geometry instead (pattern below).
- **Backdrops.** They: avoid a black void; a light, subtly textured backdrop catches shadows. Here the unchanged bookshelf box is every view's frame and stays, and the scenes are often at night. What carries over: anchor the scene to the box, and put shadows on surfaces that face the viewer (a hillside), because the board is seen edge-on.
- **Detail.** They praise normal maps, smoothness and fine textures. Here a view is 372 x 682 px (D3): outline and colour come first, with colours on the vertices and the light baked in. There are no textures.
- **Depth of the subject.** They suggest pushing a model back into the volume to sharpen it overall. Here what must be read sharp stays at the glass (W1), and the rest spreads over the whole depth (W0).
- **Lights.** They prefer point and spot lights from dramatic angles, and moving lights. Here light is baked once into the vertex colours (their own advice for static scenes), and lights at most breathe slowly. A moving light would change every pixel of every frame [inference: costly in bits; not measured].
- **Views and polygons.** They: 45 views, above 30 frames a second, 200k to 300k polygons on a gaming PC (K1 to K3). Here clips are filmed offline in 66 views. Fewer views save only 11 to 12 % of filming (C5), and draw calls matter more than triangles (C2).

## The pattern for code

Follow the nativity: `living-frame/src/scene/nativityLayout.ts` holds the pure layout, tested in `living-frame/test/nativity.test.ts`; `living-frame/src/scene/nativity.ts` does the drawing. The village (`mountainLayout.ts`, `mountain.ts`) is the older example. Both predate the depth rule: take their code, not their depths.
- **One merged mesh, unlit,** with light baked into vertex colours at build time, one share per light so each can breathe on its own clock. The nativity draws everything solid in 1 draw call and all its glows in 1 more.
- **Motion in the vertex shader** on the loop's phase (`loopPhase` in `globeLayout.ts`). Each motion runs a whole number of cycles per loop. Things that swap places over a loop repeat their colours with that step, or the loop does not close (4 Dec).
- **Arriving and leaving** in the shader too: parts come up out of the ground keeping their proportions. A shadow comes and goes with its caster (a second light share without the shadows of later arrivals, N8); glows wait for their object. Leaving must also make sense backwards (N17).
- **Home 1 exactly:** with the scene off (`<scene>In=0`) the page draws the empty shelf byte for byte in all 66 views. Home states are set to exact constants, because `a + (1 - a)` is not always 1 (4 Dec).
- **Glows** are narrow Gaussians in quads facing each view, pushed toward the eye so they stay on their source from every view, and kept off their own source's faces. They are added after the screen's gamma (L5); see `GLOW_VERT` and `GLOW_FRAG` in `nativity.ts`.
- **A solid that fades** gets a depth-only twin drawn just before it, or its inner walls show through (`buildDepthTwins` in `weather.ts`).
- **Never** a polygon offset on the merged mesh, faces sharing a plane, or anything computed in screen space.
- **Wiring** a new scene touches `living-frame/src/config.ts`, `main.ts`, `offline.ts` and `preview.ts` (additions only), `SCENES` in `snow-globe/tools/film-lib.mjs`, and one line in `weather-show/programme.json` with `"on": false`.

## Faults most worth checking

1. **Too flat:** everything within a centimetre of the glass, or one continuous slope to the wall, with no layers sliding past each other (W0).
2. **Filming before the owner has seen one still on the Go.**
3. **Judging only the centre view or the woven picture.** Side figures were lost from the side views, and the lamb in front was cut by the bottom edge (W4, W7). The opposite fault: a bound that every side figure be whole from every view put the sheep on steps (W8, W9). Judge depth, sharpness and brightness on single views and on the Go.
4. **Something in front cut by an edge of the window** in some view (W5).
5. **A polygon offset on a merged mesh** draws dashes on layered surfaces (a mantle over a robe), about four times worse at a view's own size (L8).
6. **Glows:** pushed along the camera's axis they slide off their source in side views; a falloff that reaches zero only at the quad's edge shows a rim; added after gamma they wash their source to white; started past the source they leave a dark ring.
7. **Baked light ignores timing:** shadows lie on the ground before their casters arrive.
8. **Ground contact tested at one point:** overlapping level patches sank two sheep while the test passed. Test every vertex against the drawn ground.
9. **Light that does not make sense:** faces dark under a high light (add light bounced from the ground); an emissive solid clipped to white shows no facets (L4); a beam brighter than its subject buries it (L3).
10. **Bit rate and joins:** small moving things blow the bit rate (V3), found only after filming without a cost take; a home picture off by one level (set home states to exact constants); a loop that does not close; a cut in mid-movement (the Go holds the last frame, D10).

## Files and commands

- **Live preview:** `cd living-frame && npx vite --port <your port> --strictPort`, then `http://localhost:<port>/?offline=1&preview=1&scene=<scene>`. Port 5197 may be someone else's. In a worktree the preview tool reads the main checkout's `.claude/launch.json`, so start the server by hand.
- **Stills:** `node snow-globe/tools/nativity-stills.mjs --out <dir>` (the large centre view, views 0 and 65, the woven picture, crops); `--view 8` for one view. It is fixed to `scene=nativity`: copy it for a new scene. Brightness: `node snow-globe/tools/region-light.mjs <png> "name:x,y,w,h"`.
- **Film** (about 2.5 min for the nativity), under the main checkout's lock: `RENDER_LOCK=/Users/you/holographic-frame/loops/out/.render.lock snow-globe/tools/locked.sh node snow-globe/tools/film-view.mjs --scene <scene> --name <scene> --page "scene=<scene>" --arrive 8 --loop 16 --leave 7 --repeat 4 --out loops/out/<scene>/view --port <port>`. Add `--cost` for the 2 s take. It refuses a take whose ends are not Home 1 or whose loop does not close, and warns of a clip over its limit.
- **Proofs:** `node snow-globe/tools/nativity-check.mjs --set nativity|before --out <file.json>` (Home 1, the loop, the other views unchanged).
- **On the Go (orchestrator only):** `node tools/look.mjs still --no-script --no-cat --page "scene=<scene>" --at 0` (for a scene view only its dry run had been tried by 7 Dec), then `node tools/look.mjs clear`. It is refused from 04:45 to 05:45, and the 05:00 run takes a forgotten look off; clips put up by hand with `tools/go.mjs put` must come off before it (`tools/README.md`, `NEXT-SESSION.md`).
- **Tests:** `cd living-frame && npx vitest run && npx tsc --noEmit`; `node --test snow-globe/tools/test/film-lib.test.mjs`.
- **Cautions:** never edit the page's source while a take renders (the dev server reloads and the take is lost). In a builder's worktree there is no `loops/out/` (it is git-ignored), the `node_modules` links must never be committed, and a command with "git" inside a word can be refused: put it in a script file.
