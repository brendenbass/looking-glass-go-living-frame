# Modelled figures: handoff (the Marys, 15 Dec 2026; the rest of the crib set, 17 Dec)

Builder: Opus 5.5, for `PLAN-scene-tools.md` step 3. The decisions it follows and the method are in `.claude/skills/hologram-scene/references/figures.md`. This page covers what exists, how to make it again, and what is open.

## What exists

- `figures/figure_tools.py`: the steps shared by both Marys (the figure's frame, the part colours, the shading in the folds, the material, scale and place).
- `figures/mary/`: `reference.png` and `reference-prompt.txt` (Meshy text to image, nano-banana-2); `build_blender_mary.py` (the Blender Mary, made from code); `meshy-original.glb` (Meshy's model as delivered, 1.98 MB: image to 3D, meshy-t2.5, 8,000 triangles asked, texture meshy-n1, task `[Meshy task id]`); `prepare_meshy_mary.py` (Meshy's model put in the same frame, size and colours).
- `figures/glb-to-figure.mjs`: a GLB in, the page's data module out.
- `src/scene/figures/`: `figureParams.ts` (the `mary=code|blender|meshy` setting), `modelled.ts` (loading, decoding, `addModelled`), `maryBlender.ts` and `maryMeshy.ts` (generated: do not edit).
- In the page: one branch in `nativity.ts` (`case "mary"`), the setting in `config.ts`, and the loading in `main.ts` (`loadNativity`). `mary=code` builds the same scene as before, checked by hash.
- `snow-globe/tools/nativity-stills.mjs` also writes view 33 (`-view33.png` and `-x3`).
- Tests: `test/modelledFigures.test.ts`, `test/nativityMaryBlender.test.ts`, `test/nativityMaryMeshy.test.ts` (all of the nativity's tests again, once for each modelled Mary).

## Making them again

From the worktree's root. `.blend` files and GLBs go to `loops/out/figures/mary/`, which is git-ignored.

```
R=.claude/skills/blender-core/scripts/run_in_blender.py; O=$PWD/loops/out/figures/mary
python3 $R --empty living-frame/figures/mary/build_blender_mary.py -- $O/blender/mary-blender.blend
python3 $R --empty living-frame/figures/mary/prepare_meshy_mary.py -- $PWD/living-frame/figures/mary/meshy-original.glb $O/meshy/mary-meshy.blend
python3 $R --blend $O/blender/mary-blender.blend --tool export_asset -- --preset gltf --objects Mary --no-anim --out $O/blender/mary-blender.glb
python3 $R --blend $O/meshy/mary-meshy.blend --tool export_asset -- --preset gltf --objects Mary --no-anim --out $O/meshy/mary-meshy.glb
node living-frame/figures/glb-to-figure.mjs $O/blender/mary-blender.glb living-frame/src/scene/figures/maryBlender.ts MARY_BLENDER "Mary made in Blender from code: living-frame/figures/mary/build_blender_mary.py."
node living-frame/figures/glb-to-figure.mjs $O/meshy/mary-meshy.glb living-frame/src/scene/figures/maryMeshy.ts MARY_MESHY "Mary from Meshy (image to 3D from reference.png), prepared by living-frame/figures/mary/prepare_meshy_mary.py."
```

Then delete the `__pycache__/` folders the runner leaves in `.claude/skills/`. Checks: `qa_check -- --objects Mary --profile render --no-uv` and `check_export -- --file <glb> --source-objects Mary --require materials --max-tris 10000`.

## Numbers (15 Dec)

| | Blender | Meshy |
|---|---|---|
| triangles (at most 10,000) | 6,268 | 8,424 |
| vertices in the page | 3,644 | 4,923 |
| data module | 123,530 bytes | 166,384 bytes |
| GLB | 166 KB | 224 KB (Meshy's own: 1.98 MB) |
| size, cm (x, height, z) | 0.57 x 1.25 x 0.81 | 0.50 x 1.25 x 0.73 |
| moved forward to centre the footprint | 0.12 cm | 0.21 cm |
| least distance to the ox (vertices; tested at least 0.15) | 0.254 cm | 0.254 cm (0.062 before the footprint was centred) |
| the scene's triangles (code: 46,885, of which Mary 2,314) | 50,839 | 52,995 |
| draw calls a view | 6, as with code | 6, as with code |
| `qa_check` | one complaint: the hands, a closed shell, "detached" from the cuffs (they overlap; a false alarm) | pass; 2 edges wound the other way, 1 non-manifold edge |
| colour bands under 0.25 mm | none (separate shells; the veil edge is 0.026 to 0.042 across) | 14 faces left as single-triangle teeth along colour edges |

Meshy credits: 4200 before stage B1, 4194 after the picture (6), 4179 after the model (15). Total 21.

## The rest of the crib set (17 Dec)

The owner chose Meshy's Mary on the Go. The Child, Joseph, the standing shepherd and the kneeling shepherd were made the same way, each with its own setting (`child`, `joseph`, `shepherdStanding`, `shepherdKneeling` `=code|meshy`). `figures=meshy` switches all five. The default is still today's figures in code, and it builds the same scene as `main` (hashed, 17 Dec).

- **Pictures:** `<figure>/reference.png`, made by Meshy image to image with Mary's picture as the style reference. The prompt and the task ids are in `<figure>/reference-prompt.txt`. All four matched the set on the first try.
- **Models:** `<figure>/meshy-original.glb` (1.9 to 2.9 MB). They are prepared by `prepare_meshy_figure.py <figure>` (its `SPECS`), using `meshy_tools.py`; Mary's script uses the same module now, and her data file came out byte for byte the same.
- **Exceptions, each in `SPECS` with its reason:**
  - Joseph: Meshy added a base, which is cut off, and his sandals' grey goes to the cloak's colour.
  - The Child and the standing shepherd: their colours start from the texture's own colours (`seeds`).
  - The Child: fitted to the code Child's width and to a thickness of 0.21 cm, for N1.
- **Staff and crook:** both are in code, through the closed hand found in the model (the `anchors` in the data file). The crook's hook is turned back, away from the glass. Both shepherds take the layout's `slim` on width and depth, as the code does.

| | the Child | Joseph | standing shepherd | kneeling shepherd |
|---|---|---|---|---|
| triangles asked / made | 3,000 / 3,154 | 7,000 / 7,084 (+32 the staff) | 6,000 / 6,316 (+192 the crook) | 6,000 / 6,172 |
| data module | 68,529 bytes | 145,957 | 134,346 | 129,778 |
| prepared GLB | 95 KB | 199 KB | 184 KB | 178 KB |

The whole scene with all five from Meshy: 69,131 triangles (today's 46,885; the nativity's bound is 80,000), with the same 2 meshes and draw calls. All of the nativity's tests pass with them (`test/nativityFiguresMeshy.test.ts`).

**Merged onto the depth branch** (`worktree-agent-a9c3fafa032e5a869`, tried in a temporary branch and dropped): it merges cleanly, and all of its tests pass, the depth tests run with all five Meshy figures too, except one. `nativityDepth.test.ts`, "the depth version takes Meshy's Mary...", compares `cfg.figures` with `{ mary: "meshy" }` exactly. `figures` now holds all five, so that test needs `toMatchObject` or the full object, and `FULL_DEPTH.modelled` may name the other four.

Meshy credits on 17 Dec: 4179 before, 4095 after (84 of the 130 allowed: four pictures at 6, four models at 15).

## The third batch: the wise men, the angel, the animals (17 Dec)

Made the same way: ten pictures (image to image with Mary's and Joseph's pictures), judged beside the five already made, then image to 3D. Settings: `kingGold`, `kingFrankincense`, `kingMyrrh`, `angel`, `ox`, `donkey`, `camel`, `sheep` (all three), `lamb` `=code|meshy`. `figures=meshy` sets them all except the ox and the donkey.

- **The angel in parts:** `angel/` is her body (she floats, hem at y = 0), and `angel-wing/` is one wing, its joint at the origin, 1 cm long. The page fixes a wing at `wingRoot` on her back on each side, mirrored for her right (`wingFrame`, `flip`), and beats both about the joint as the code's wings beat.
- **Marked parts** (`_MARK` through the GLB, `marks` in the data): the muzzles (N1), the donkey's right ear (it flicks about `earRoot`), the camel's head, hump and hooves, and the sheep's head (it grazes about `neck`).
- **One sheep model** serves all three sheep, each recoloured to its own wool (`recolourByPart`).
- **The censer** is in code, hanging from the wise man's left fist (`censerHand`). The gold king's casket and the young king's jar are in the models; the jar takes the young king's mantle colour (the same cream).
- **The wise men** take the layout's `slim`, as the shepherds do.
- **Retries:** the gold king's second picture holds the casket closer (the first reached 0.04 cm in front of the glass at arm's length). The ox was tried twice more for a head held high: the third picture is a little better and is the one used.
- **Not in `figures=meshy`: the ox and the donkey.** Both are long, with their heads forward. At the layout's places and heights their muzzles come over the Child (N1: 0.0002 and 0.0006 cm in the centre view, where 0.15 is asked). The ox also reaches from beyond the stable's left post (x -2.1) to the manger. They need the layout to move them back, or a smaller animal there, or models made to the coded animals' proportions.

| | triangles | data module | original GLB |
|---|---|---|---|
| gold king | 2,736 | 60,247 bytes | 3.0 MB |
| frankincense king | 2,671 (+ the censer in code) | 60,163 | 2.2 MB |
| myrrh king | 2,730 | 62,422 | 2.3 MB |
| angel, body | 2,940 | 60,879 | 2.1 MB |
| angel, one wing (used twice) | 1,048 | 22,436 | 2.0 MB |
| ox | 2,732 | 56,627 | 2.7 MB |
| donkey | 2,522 | 55,095 | 2.3 MB |
| camel | 2,944 | 64,293 | 2.4 MB |
| sheep (used three times) | 1,364 | 28,038 | 1.9 MB |
| lamb | 1,048 | 22,587 | 1.9 MB |

The scene with every figure from Meshy has 77,901 triangles, and with `figures=meshy` (the ox and donkey in code) 76,151. Today's has 46,885, and the nativity's own bound is 80,000. It is still 2 meshes: the page drew 396 calls in 66 views (6 a view), as today.

Meshy credits on 17 Dec, third batch: 4095 before, 3837 after (258 of the 260 allowed): ten pictures and ten models (210), then for the retries a gold king's picture and model (21), an ox picture by image to image (6), and an ox picture by text and its model (21).

**Contrast** (17 Dec, the stills in `loops/out/figures/cast/`). Each figure's lightness against what stands round it, in CIE L*: the figure's pixels in a view's own still against a 5-pixel band round its outline. The figure's pixels are found by drawing the built mesh (rest pose) as that view sees it. The table gives the difference in views 8, 33 and 57. Under 8 is weak, and a minus sign means darker than its surround.

| figure | today, code | today, Meshy | depth, code | depth, Meshy |
|---|---|---|---|---|
| Mary | +13 +23 +31 | +5 +14 +21 | +7 +16 +25 | +14 +24 +34 |
| the Child | +22 +24 +25 | +28 +29 +30 | +24 +26 +28 | +29 +31 +32 |
| Joseph | +21 +17 +12 | +13 +12 +8 | +29 +27 +20 | +20 +20 +15 |
| standing shepherd | +1 +1 +2 | +1 +2 +3 | +0 +4 +9 | -1 +3 +12 |
| kneeling shepherd | +7 +5 +3 | +8 +5 +3 | +13 +6 +3 | +12 +4 +1 |
| gold king | +3 -4 +3 | +10 +5 +7 | +2 -7 +7 | +4 +0 +10 |
| frankincense king | +4 +1 -5 | +0 -2 -7 | +13 +8 -5 | +8 +5 -5 |
| myrrh king | +10 +5 +8 | +13 +8 +12 | +15 +13 +9 | +14 +16 +13 |
| angel (moves: the rest pose is not exactly where she is) | +28 +29 +30 | +21 +21 +23 | +5 +35 +10 | +1 +29 +1 |
| ox (Meshy's: with `ox=meshy`) | +7 +4 +6 | +8 +5 +12 | +10 +5 +10 | +6 +5 +12 |
| donkey (likewise) | +10 +12 +12 | +12 +14 +19 | +11 +13 +12 | +14 +15 +22 |
| camel | +3 +2 -2 | +5 +1 -2 | +12 +13 +10 | +14 +12 +9 |
| sheep a, b, c | +9 +10 +15; +7 +11 +14; +15 +15 +16 | +4 +4 +15; +4 +6 +9; +13 +11 +14 | +24 +21 +16; +7 +9 +11; -7 -5 +2 | +23 +18 +12; +6 +8 +10; -12 -13 -10 |
| lamb | +30 +33 +31 | +27 +32 +29 | +4 +10 +11 | +0 +8 +12 |

**Weak in both layouts, whoever made them:**
- The two shepherds, and the frankincense and gold kings (today's lightness 14 to 20 against 15 to 24).
- The camel in today's layout.
- In the depth layout, the lamb in view 8 and the third sheep, which is darker than the light ground of the tongue round it.

This is light more than colour. Meshy's gold king and camel are a little better than the coded ones. The angel's numbers are uncertain because she moves.

## Open

- The owner's eye on the Go for the four new figures (`figures=meshy` against today's). The `tools/look.mjs` commands must be run from this worktree, because `main` does not have these settings yet.
- Joseph from Meshy reaches 0.02 cm in front of the glass (his front, 0.48 cm before the middle of his feet). Every test passes, but he crosses the glass where the coded Joseph does not.
- Both modelled Marys stand where `FIGURES` puts the middle of her body on the ground. Today's Mary in code has its middle 0.12 cm ahead of that point, because its knees reach far forward. The modelled ones reach back instead, with the mantle behind the knees. Their heads are at about the same place as today's.
- The Blender Mary is simple: a bell-shaped mantle, egg-shaped joined hands, cone-shaped sleeves. Meshy's has carved relief in the face (a nose and a brow, no painted features), which the shading in the folds darkens a little.

## The village's pieces (17 Dec, 11:22 EST): for the village builder

Twelve pieces for the lively village (PLAN-village.md section 6), fitted to branch
`worktree-agent-a8c165de0a16a480c` at `1250992` (`snow-globe/HANDOFF-lively.md`, "Where the models go").
Meshy image to 3D (meshy-t2.5 smart topology, meshy-n1 texture) from the pictures of the morning;
the chair built in Blender to the new low-backed shape (no Meshy chair bought for it). Credits:
3765 before, 3585 after (180: twelve models at 15; the chair's Meshy model was bought before the
new shape and is not used). Sources in `living-frame/figures/village/<piece>/` (reference.png,
meshy-original.glb), task ids in `village/meshy-tasks.txt`.

**Loader:** `living-frame/src/scene/village/villageModels.ts` (the folder stands alone: its decoder is `villageData.ts`, it needs only `../globeLayout`, so it can be copied onto the village branch whole with `test/villageModels.test.ts`). `loadVillageModel(id)` (ids `skier`,
`climber`, `houseRed`, `houseOchre`, `houseBlue`, `church`, `pineSlim`, `pineBroad`, `lamp`,
`liftStation`, `liftChair`; each data module imported only when asked for; the balloon stays today's coded one, its data left out) gives
`{ mesh, parts, anchors, windows }`: `parts[name]` are rig.ts shapes (`{ p, n, albedo }`, linear,
plus `part`), so they go straight into `emit`. `personParts(m, { "#ff3b30": "#2fb6ff" })` swaps a
colour and gives `side(name, j)` (j 0 the right, as the code's). `recolour(shape, from, to)`,
`wholeShape(m)`, `linHex`. Tests: `living-frame/test/villageModels.test.ts`.

**People** (parts `torso`, `head`, `upperR/L`, `foreR/L`, `thighR/L`, `shinR/L`, `bootR/L`; R the
figure's right, the code's j 0). Each part in rig.ts's frame; limbs stretched along the bone to the
code's lengths, everything else at one scale across. A ball (36 triangles) at the shoulder, elbow,
hip and knee rides on the part below the joint, centred on the pivot and a little inside the limb,
so a bent joint shows no gap; every cut is capped. Bent through standing, the skiing crouch,
sitting with the knees at 90 degrees and both arms up, by day and night, beside today's figure:
`loops/out/figures/village/stills/{skier,climber}-joints.png` and `-own-size-x3.png`. No gaps seen.

| | skier (SKIER) | climber (BODY_BASE; the code grows it 1.2) |
|---|---|---|
| torso | origin the hip middle; cut level at the hip joints (the seat goes with the thighs); its top 0.229 | origin the hip middle; its top 0.324 (collar and pack) |
| shoulders where the model's are (code's) | x ±0.116, y 0.185 (code ±0.10) | x ±0.112, y 0.24 (code ±0.085) |
| hips (code's) | ±0.050 (±0.045) | ±0.049 (±0.05) |
| head | on the neck (0.22), from y 0.009, hat top 0.209 | on the neck (0.24), from y 0.084 to the helmet top 0.25 |
| upper / fore | 0.11 / 0.10 to the hand's middle; balls r 0.034 / 0.035 | 0.17 / 0.16; balls r 0.038 / 0.031 |
| thigh / shin | 0.13 / 0.13; balls r 0.053 / 0.042 | 0.19 / 0.19; balls r 0.043 / 0.036 |
| boot | at the ankle on the ski, toe +z, sole 0.039 below (inside the ski's width) | at the foot, toe at -z (the cover) |
| stretch along the bone against across | arms 1.2, legs 1.7 | 2.0 to 2.2 (BODY's long limbs) |
| colours | jacket `#ff3b30` (also the hat's stripes), hat white `#f4f1ec`, trousers `#26304a`, mittens `#26262c`, boots `#3a3d46`, pack `#9a6a3a`, skin | jacket `#2fb6ff`, pack `#e8402a`, helmet `#ffd21f` (one of TEAMS: swap all three per climber), trousers `#56627f`, gloves `#26262c`, boots `#3b2a1f`, harness `#2a2d36`, skin |
| triangles | 1,915 | 2,022 |

The model's shoulders stand wider than the code's: placed at the code's ±0.10 (skier) or ±0.085
(climber) the arms sit a little into the body (the ball hides the join). `SKIER.shoulder` 0.115
and the climber's 0.112 would match them; the hips match. Faces have no shading baked in, so the
code's light is the only light and the jackets recolour exactly.

**Still pieces** (origin the middle of the footprint on the snow, facing +z): the houses fitted to
today's footprint plus 0.16 for the eaves (red 1.73 tall, ochre 1.85, blue 1.05: a low cottage, as
its picture); the church's nave centred, its tower in front to z 1.4, 4.19 tall; pines and the lamp
at height 1 (scale each to its height; the slim pine is 0.41 across a unit of height, the broad
0.79); the station: posts at ±0.48 x ±0.42, the wheel (a part of its own) 0.54 across at 0.84, the
roof's underside 1.09 (top station: scale x and z by 0.62/0.48 and 0.55/0.42, the roof to 0.32 over
the cable); the chair as
HANDOFF-lively.md gives it (parts `seat`, `steel`).
Parts are colours (marks): `wall`, `trim`, `snow`, `door`, `chimney`, `inside` (the shell's inner
faces, seen through the windows: lit with them by night if wanted) for the houses; `wall`,
`snow`, `spire`, `window`, `door` for the church; `pine`, `snow`, `trunk`; `post`, `pane`, `snow`,
`foot` for the lamp (anchor `lantern`, the light's place); `steel`, `roof`, `snow`, `wheel`, `hut`;
Snow is today's roof snow `#f4f7ff` (the pines' `#f2f6ff`).
Still pieces carry shading in their folds (0.7 to 1, baked) as the crib figures do.
**Windows** are anchors `winK` (middle on the wall's face), `winKn` (outward), `winKs` (pane width,
height): Meshy paints the panes on the wall's own large faces, so there are no pane faces; the code
draws its pane at each, as snowGlobe.ts `windowOn` does today (dark by day, lit by night). Red 2,
ochre 19 (all four sides and the dormer), blue 2 (the wide and the round), church 6 (the belfry,
the front's round window and door arch).
Beside today's, at a view's own size x3, day and night: `loops/out/figures/village/stills/pieces-today-and-model.png`
(today's cropped from the builder's view 33; the model drawn at the same pixels a cm).

**Triangles placed** (4 skiers, 5 climbers, 8 pines half each, 6 lamps, 2 stations, 4 chairs):
46,980, under 50,000 (tested); 45,450 after the corrections below.

**Making them again:** from the worktree's root, `R=.claude/skills/blender-core/scripts/run_in_blender.py`;
people: `python3 $R --empty living-frame/figures/prepare_village_person.py -- skier|climber <meshy-original.glb> <out.blend>`;
pieces: `prepare_village_model.py -- <piece> <glb> <out.blend>`; chair: `build_village_chair.py -- <out.blend>`;
then `export_asset --preset gltf --no-anim --set export_attributes=true` and `glb-to-figure.mjs ... --anchors <out>.anchors.json`
into `living-frame/src/scene/village/` (then point its import line at `./villageData`). Stills:
`node living-frame/figures/village-person-stills.mjs skier|climber <module.ts> <dir>` and
`node living-frame/figures/village-piece-stills.mjs <builder's mountain-lively/stills> <dir>`.

**Flaws** (the church's windows, the ochre anchor and the balloon are corrected below):
- The people are lankier than their pictures: the code's bones are long for a toy (legs 1.7 to 2.2 times stretched). Shorter thighs and shins in the code would bring the toy back.
- The church's side windows are open arches with no anchors (only the belfry, the round window and the door); a spurious window anchor sits on the ochre house's door canopy.
- Some thin colour bands remain (the church's walls 5 faces, the broad pine 12, the lamp's panes 6): the 0.25 mm rule's last pass did not clear them.
- The balloon's stripes have ragged edges where the texture's two colours meet, and it has more gores than today's 12.
- The station's peaked roof was lowered to 0.55 of its height; today's is flat.

### Corrections (17 Dec, 11:30 EST), at the orchestrator's word

- **The skier's hat:** by place on the head (the model's heights in `SPECS["skier"]["hat"]`): above the white band all the jacket's colour, so it changes with the jacket; the pom-pom and the band white; the face skin under the band. Tested (`villageModels.test.ts`).
- **The climber:** the head only helmet, face (skin on its front alone) and hood (the jacket's colour); the hood's lower ring stays on the body. The head 1.3 times as large (scale 0.91, top 0.30 over the neck), the limbs 1.2 times as thick across (0.84), the boots 0.8; lengths still the code's bones. 1,975 triangles.
- **Windows have a shape:** `winKs`'s third number (0 square, 1 arch, 2 glow), read as `VillageWindow.shape`; `windowOutline(w, h, shape)` gives the outline in the window's plane (the arch two arcs of radius w meeting at the top) and `windowTriangles(win)` the pane as a fan 0.012 out from the wall. A glow is a light inside an opening, drawn as a glow, not a pane.
- **The church's windows** are set by hand on the openings, found with rays through the prepared model: the tower's slit (0.07 x 0.42), the two front arches on the front's slanted walls (0.16 x 0.58, facing out at 46 degrees), the three on the +x side, the side the views show (0.17 x 0.56), all `arch`; the belfry's opening a `glow` just in front of its bell. None on the spire, none over the door.
- **The ochre house:** the stray anchor on its porch roof removed (18 windows).
- **The balloon** stays today's coded one (Meshy's stripes tore at its top and mouth): its data module is out of the folder; its source stays in `living-frame/figures/village/balloon/`.
- **Triangles placed** now 45,450.
- Still seen: small spikes where the climber's hood meets the larger head (about a pixel at a view's own size).
