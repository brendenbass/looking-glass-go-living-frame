# Handoff: the nativity scene (stages 1 to 4)

Builder: Claude Opus 5.5, in the worktree `.claude/worktrees/agent-aa6a27323f5c5012d` (branch
`worktree-agent-aa6a27323f5c5012d`). Plan: `PLAN-nativity.md`; the review and its list of 26
changes (N1 to N26): `PLAN-nativity-review.md` on main. Stage 1 written 06 Dec 2026, 22:26 EST;
stage 2 on 06 Dec 2026, 23:07 EST; rewritten for stage 3 on 07 Dec 2026, 01:24 EST, and for stage 4 (the last
pass: the star's halo, the camel, the left ledges) at 01:59 EST.

**Where it stands:** the scene, the review's 26 changes, the last pass's three (P1 to P3), the cost take, the three clips with their
reports, the programme's line (off) and a second review pack
(`loops/out/nativity/review-pack-2/`, with `ANSWERS.md`: each change, where, the measured bound,
a before-and-after picture) are done. Nothing has been near the Go. Not merged.

## What exists

- `living-frame/src/scene/nativityLayout.ts`: the pure parts, tested.
  - Page settings: `scene=nativity`, `nativityIn`, `nativityLoopS` (12 to 20 s, default 16), `nativityArriveS`, `nativityLeaveS`.
  - The hillside (`makeHill`): a hollow at the glass for the stable; rises at both sides (`HILL.left`, `HILL.right`); the shared level terraces the side groups stand on (`LEVELS`, none overlapping another or the stable's or a house's patch); the wise men's track (`PATH`) cut level across into the slope, from the stable's corner up to Bethlehem's edge; banks at the book walls.
  - Every figure and object with its place, facing, height, colours and what it carries (`FIGURES`, `STABLE`, `MANGER`, `CHILD`, `LANTERN`, `STAR`, `BETHLEHEM`, `PALMS`, `ROCKS`, `SHRUBS`, `OLIVES`, `STRAW_HEAP`); `FRONT_BOTTOM`, the bound for anything in front of the glass (y at least 0.123 z + 0.03).
  - The lights (`LIGHTS`) and the night haze far back (`HAZE`).
  - What moves (`MOTION`, `motionAt`, `windowTwinkle`); arriving (`ARRIVAL`) and leaving (`LEAVING`: the Child, Mary and Joseph go together with the manger's glow, then the animals, the stable, the land, the star last), `stageIn`, `nativityViewAt`; the views' geometry (`centreView`, `EYE`, `VIEWS`, `viewEye`, `seenFrom`).
- `living-frame/src/scene/nativity.ts`: the drawing, two meshes (two draw calls a view).
  - Everything solid is one unlit mesh, its light baked per source: the star (soft, with shadows; a second share without the shadows of anything that arrives after the land, so a shadow comes and goes with its caster), the lantern, the Child's glow, the blue night fill, the star's light bounced up from the ground onto the figures, the haze (Bethlehem's houses and palms whole).
  - The moving parts, arriving and leaving run in its vertex shader: items come up out of the ground keeping their proportions, out of the dark (what is still below the ground is not drawn); the stable comes up whole, its lantern with it. No polygon offset.
  - The glows (star, lantern, Child, three windows) are narrow Gaussians in quads moved toward the eye, so each stays on its source from every view; the star's glow leaves the star's own faces alone.
  - Two point lights light the unchanged box (the star's lights the book walls beside it to about grey 35 to 40 in the centre view). The cat is off the stage.
  - `describe()` gives every item's place, height, reach, bounds, the ground under a figure, what it carries, each figure's outline in eight bands, its vertices in the mesh (`verts`) and named parts (`marks`: the animals' muzzles, the camel's head and hump).
- Changed elsewhere, as little as possible:
  - in stage 1: `config.ts`, `main.ts`, `offline.ts`, `preview.ts`, one warning in `globeLayout.ts` and its line in `test/globe.test.ts`;
  - in stage 2: `snow-globe/tools/film-view.mjs` takes `--scene nativity` (the village's default unchanged); `weather-show/programme.json` has `{ "id": "nativity", "kind": "scene", "folder": "loops/out/nativity/view", "when": "always", "on": false }` after the village;
  - in stage 3: `film-view.mjs` says so (WARNING, exit code 2, `overLimit` in the report) when a clip is over its limit: staying 50 Mbit/s, arriving and leaving 65 (`film-lib.mjs` `CLIP_LIMITS`).
- Tests:
  - `living-frame/test/nativity.test.ts`: 42 tests. Settings; the plan's bounds; the side groups' depths and levels; no overlapping level patches; the track level across; the leaving order; the built scene: every figure's vertices on or above the drawn ground and its lowest point on it, the bound in front of the glass, the muzzles clear of the Child, the star's eight-fold symmetry and its tip, each glow on its source from views 0 and 65, and what each view shows (below).
  - `living-frame/test/viewRaster.ts`: a small depth-buffered rasteriser: the built mesh drawn as view v sees it through the window, counting each figure's pixels drawn alone and seen. The tests hold N5 with it: every person at least 99 % seen in views 8 to 57, the top 35 % of each at least 98 % in views 0 and 65, the camel's head and hump at least 98 % in all, all three sheep and every side figure at least 99 % in the centre views.
  - `snow-globe/tools/test/film-lib.test.mjs`: 5 tests.
- Tools in `snow-globe/tools/`: `nativity-stills.mjs` (the set; a series; one view, frame and crop), `nativity-check.mjs` (the byte proofs), `nativity-series.sh`, `film-lib.mjs`, `locked.sh`, `pair.mjs` (before and after), `region-light.mjs` (mean luminance of rectangles).

## How to run it

- Live preview, started by hand: `cd living-frame && npx vite --port 5223 --strictPort`, then
  `http://localhost:5223/?offline=1&preview=1&scene=nativity`. For the whole take (31 s) add
  `&nativityArriveS=8&nativityLeaveS=7`.
- Stills and proofs: `loops/out/nativity/review-pack-2/INDEX.md`, "How to make an extra still".
- Film it again (about 2.5 min, under the lock):
  `RENDER_LOCK=<main>/loops/out/.render.lock snow-globe/tools/locked.sh node snow-globe/tools/film-view.mjs --scene nativity --name nativity --page "scene=nativity" --arrive 8 --loop 16 --leave 7 --repeat 4 --out loops/out/nativity/view --port 5222`.
  For the cost take add `--cost` and name it `nativity-staying`.
- One still on the Go (the orchestrator, from this worktree):
  `node tools/look.mjs still --no-script --no-cat --page "scene=nativity" --at 0`.

## What a merge needs

- **The page's code changes**, so the next 05:00 run films every take once again (the daily job
  films afresh when the page's code differs from what its clips were filmed with). Expect the
  first run after the merge to take longer.
- **The clips are not in git:** copy this worktree's `loops/out/nativity/view/` (the three clips,
  their sidecars, the report) to the main checkout's `loops/out/nativity/view/`. The programme's
  line stays `"on": false` until the owner has seen it on the Go.
- **The links stay uncommitted:** `living-frame/node_modules` and `perception/node_modules` in this
  worktree are links to the main checkout's; they show as untracked and must not be added.

## Measurements (07 Dec 2026, 01:47 to 01:57 EST, commit `283d1ba`)

- **Clips** (`loops/out/nativity/view/`, commit `283d1ba`), all H.265 2880x2560 yuv420p, finished double-wide sidecars:
  - `01-nativity-arrive.mp4`: 8 s, 240 frames, 21.4 Mbit/s (limit 65), repeat 1.
  - `02-nativity-stay.mp4`: 16 s, 480 frames, 16.1 Mbit/s (limit 50), repeat 4.
  - `03-nativity-leave.mp4`: 7 s, 210 frames, 19.9 Mbit/s (limit 65), repeat 1.
  - The 2 s cost take of staying: 14.8 Mbit/s.
- **The take's checks** (`nativity-report.json`): Home 1 identical to the byte at the first and the last frame; the frame after the loop identical to its first; the joins ordinary steps; no clip over its limit.
- **Proofs** (`review-pack-2/checks/nativity-check-stage3.json`, whole quilt and woven picture): Home 1 still over 33 s; the scene switched out equals Home 1; the take's first and last frames equal Home 1; the loop closes inside the take and as a still scene; switched in, it differs.
- **Everything else unchanged** (`review-pack-2/checks/before-summary-stage3.json`): the same 18 pictures against commit `6df0cc9`, md5 by md5. At the final commit 18 of 18 (and at `23a5f5c` 18 of 18); the base again today 18 of 18. Earlier full runs on this branch gave 16, 16 and 18 (see the flaws).
- **The review's bounds** (each in `review-pack-2/ANSWERS.md`): the muzzles 0.159 (ox) and 0.209 (donkey) cm clear of the Child; no figure's vertex below the drawn ground, the crook's foot 0.02 cm above the board; the least gap between level patches 0.020 cm; in front of the glass at least 0.004 cm above 0.123 z + 0.03, nothing beyond z 0.448; every person at least 99 % seen in views 8 to 57, head and upper body at least 98 % in views 0 and 65, the camel's head and the top of its hump 100 % in every view, its hooves 99 % seen in view 0 and 100 % in views 8 and 33; the star's facets 0.43 darkest over brightest, its tip at z 0.482; the path 1.20 times the sand beside it; the star's halo brightest at its edge (grey 116 to 125) and falling outward on every line; the book walls at the star grey 36 and 39; the Child's wrap 0.54 against the lantern's glass 0.24.
- **Draw calls a view:** 2 the scene's own. Triangles a view, the scene's own: 46,885 (29,418 vertices, 72 shadow boxes, baked in about 180 ms in the tests).
- **Tests:** `living-frame` 367 (`npx vitest run`, 24 files); the type check is clean; snow-globe tools 5 (`node --test snow-globe/tools/test/film-lib.test.mjs`).

## Known flaws, said plainly

- **The side groups stand on steps.** At the left, the 1.0 cm strip between the book wall and the stable's post holds the two shepherds side by side and nothing more, so the three sheep stand on two steps above them. The steps now have uneven, dropping lips, sloped rock-toned risers and short-legged sheep (P3), but at the Go's size they still read as steps, the sheep right above the shepherds. At the right, the third wise man stands on a step above the other two.
- **The side figures are slimmer:** the shepherds' and wise men's robes are a little narrower below the waist than the Holy Family's, and their elbows closer in, so that two fit side by side.
- **The camel stands on a raised rock ledge** behind the stable's right end, about 0.5 cm above the slope round it, so that its hooves and the ledge are seen above the roof. In the centre view its rump comes within about 0.1 cm of the purple king's jar; it cannot go further left without its head meeting the angel's wings in view 0.
- **Heads:** the hood with a round opening for the face reads, enlarged, a little like a helmet with a visor. At the Go's own size a face is about 10 pixels.
- **The ox's muzzle** clears the Child by 0.159 cm against the bound of 0.15: little margin.
- **The other views' proofs:** in two of four full runs of the 18 pictures on this branch, two of the village's pictures came out different (a different case each time). Drawn again on their own, they matched the base. The run at the final commit and the third run gave 18 of 18. The base, run once today, gave 18 of 18. The page's code for those views is the same as at stage 2, so I take it for a flake of the long run, not a change, but I could not pin down its cause.
- **The star's halo** (P1) is now brightest right at the star's edge, about grey 120 against the wall's 20 to 30: a strong, close halo. The lantern's glow is masked to its glass and frame as a rectangle in the view's own plane; in the outermost views it lies over a sliver of the lantern's side glass.
- **The N4 A/B** forces the old offset on for every draw in the running page; before, only the solid mesh had it. The dashes it brings back are the same ones the reviewer showed.
- **Shadows coming and going (N8):** a point shadowed by two groups is given to the one that darkens it most; the other group's shadow on it comes and goes with that one.
- **The path** is a gentle track now (1.20 times the sand on its open reach); lower down it is behind the wise men and the stable's roof.
- **Faces and haze:** the faces' light is all baked (with a third of the star's light bounced up from the ground). The night haze is a choice of this build (far things sink into the blue), not a light source.

## Not done

- Nothing on the Go. Merging.

## The depth version (15 Dec 2026, 10:31 EST; `nativityDepth=full`)

Builder: Claude Opus 5.5, worktree `.claude/worktrees/agent-a9c3fafa032e5a869` (branch
`worktree-agent-a9c3fafa032e5a869`). Brief: `PLAN-nativity.md`, "The depth pass". **Stills only:
nothing filmed, nothing on the Go, not merged.**

**What it is.** The same scene in a second layout, behind the page setting `nativityDepth=full`
(not `depth=full`: `depth=` is already the library's depthiness, a number). Without it the page
draws today's scene, the one in the daily programme, byte for byte.

**How it is built.**
- `nativityLayout.ts`: `NativityLayout`, one object per version: `TODAY` (today's constants, which
  stay exported as they were) and `FULL_DEPTH`; `layoutFor(depth)`. The hill takes the layout
  (`makeHill(L)`); the depth hill is separate ridges (`Mound`, `moundsHeight`) on a floor that rises
  to the back; the tongue in front is `TongueSpec` / `makeTongue`. The stable has a `ground` (0
  today, 0.7 in the depth version): it is built from its own ground up and placed on it.
- `nativity.ts`: reads everything from `this.L`; the stable is built inside a frame lifted to its
  ground (occluders move with the frame); the straw heap is its own builder (`buildStrawHeap`,
  today only); the tongue is `buildTongue` (depth only); the glow shaders take the layout. The
  depth version's angel casts its shadow by parts (`FigureSpec.shadow: "parts"`: a box round its
  body and one round each wing): today's two boxes round all of it, wings tilted back included,
  threw a false shadow on the lamb from the star in front (it got 0.29 of its starlight; now 0.81,
  the rest the sheep's and its own).
- Today unchanged: every attribute, index and shader of both meshes and both shelf lights hash the
  same as at `f72e43d` (`test/nativityDepth.test.ts`, the fingerprint test); in Chrome, today's
  nativity still (frames 0, 240) and its take (120, 760), Home 1, the village and the programme's
  holograms are md5-identical to `f72e43d` (`loops/out/nativity/depth/checks/`; the weather show
  with the cat differed in the long run, as LESSONS says it does, and matched drawn alone). At the
  commit, the take's two frames matched from an exported copy of the commit and in the third of
  three short runs from this worktree; the first two short runs gave other md5s for them, the
  stills never differed (a load-time flake, LESSONS 15 Dec; the meshes of the take hash the same).

**Where things stand (cm; x right, y up, z toward the viewer, the glass at 0):**
- the star (0.0, 10.9, +4.2), its glow 1.5 (today 2.0, so it fades before the frame in views 0 and 65);
- the angel (-0.15, hem 4.45, +3.4), clear above the roof;
- the tongue from the stable's rise to +2.2, the sheep standing at +0.85 and the lamb lying at +1.6 on its level stretch (top 0.33);
- the stable, the Holy Family, the ox and the donkey where they were, on a rise 0.7 high;
- the kneeling shepherd (-0.8) with a sheep before him, and the wise man with gold (-0.55), by the glass;
- the near ridge, crests about -2.3, two hillocks either side of the stable: the standing shepherd and the wise man with frankincense (-2.2);
- the middle ridge, crests about -3.95, with olives and a sheep (-3.95);
- a valley (about -5), then Bethlehem's hill with its flat top from about -6.2 back: the wise man with myrrh and the camel at the town's edge (-6.2, -6.3), the houses -6.65 to -7.45.

**Measured** (tests and `loops/out/nativity/depth/`):
- in front of the glass, every vertex at every pose of the star, the angel and its wings is inside
  the window in views 0 and 65 (the farthest 3.06 cm from the middle at rest, the window 3.725);
- the Child, Mary and Joseph: 0 pixels hidden by anything in front in each of views 8 to 57, each
  at least 98 % seen (99 to 100 % in the nine views read; the few pixels missing are hidden by things
  behind the glass, not in front);
- every person's head and upper body at least 98 % seen in views 8 to 57;
- the Child's starlight with every shadow over that without the stable's: 1.00 (today 0.46, the roof
  shaded it); the heads' fronts as drawn no darker than today's by more than a tenth (Mary 141
  against 104 of 255, the wise man with myrrh 55 against 57, in the haze);
- the book walls beside the star no brighter than today's (centre view grey 34 / 25 against 49 / 37);
- 2 draw calls of its own a view; 48,467 triangles (today 46,885); 75 shadow boxes.

**Known flaws:**
- **Arriving and leaving are not designed for this layout.** The tongue and what stands on it rise
  from the board like the land, so in front of the glass they would be cut by the window's bottom
  edge until they are up. To do before any filming; no cost take has been made either.
- Bethlehem's hill is a broad grey face (in the haze), the plainest area of the picture; the path
  cut down it barely reads.
- The town sits lower than today's (its ground 5.7 against 7.0); the upper half holds only the star, as today.
- The things on the tongue are small and at the very bottom of the picture: in front of the glass
  the window's bottom line rises 0.123 cm for every cm, and they must stay below the Holy Family's feet.
- The star now lights the inside of the stable from the front, as well as the lantern: the family is lighter and less warm than today.
- The kneeling shepherd is 80 to 96 % seen (the sheep before him covers his knees) and the wise man
  with frankincense 83 to 100 % (the gold king before him); their heads 100 %. The sheep on the
  middle ridge is cut by the window's left edge in views 0 to 8 and partly behind the angel in 49 to 57.
- The angel passes in front of the third wise man's and the camel's lower bodies in views 8 to 33.
- Not seen on the Go: how sharp the star (+4.2) and the angel (+3.4) look there is worked out, not seen.

**Pictures:** `loops/out/nativity/depth/` (not in git): `depth-centre-large.png`,
`depth-views-0-8-33-57-65.png`, and today's `today-centre-large.png`, `today-views-0-8-33-57-65.png`;
`work/` holds the passes (r1 to r6) and today's set. `nativity-stills.mjs --views 0,8,33,57,65`
makes the five-view sheet.

**One still on the Go (the orchestrator, from this worktree):**
`node tools/look.mjs still --no-script --no-cat --page "scene=nativity&nativityDepth=full" --at 0`
(its dry run said: a still held 2 s, repeat 30, as `media/00-look.mp4`, one menu restart).

### The depth version's second pass (15 Dec 2026, 13:17 EST)

The orchestrator's six points after the first still went on the Go (`PLAN-nativity.md`, log 10:41).
Stills and tests only; nothing filmed. `main` merged in first (`f18af53`).

- **The third wise man and the camel at half size** (`FigureSpec.scale: 0.5`, applied where a figure
  is placed; the figures' own code unchanged): the king 1.0 cm tall, the camel 0.97, beside houses
  0.85 to 1.4. They stand at the town's gate at the head of the path, turned to set out along it
  (king (1.4, 6.66, -6.27), camel (0.45, 6.66, -6.3); before: full size at (1.5, 5.72, -6.2) and
  (0.65, 5.72, -6.3)). Above the angel in the picture: 0 pixels of either behind the angel and at
  least 95 % of each seen in every view 8 to 57 (test).
- **Bethlehem's hill in two steps:** a shoulder about 5.6 back (4.8 to 5.15 high) with two olives
  on it, then the hilltop from about 6.2 back, raised from 5.7 to about 6.6 so the town sits higher
  in the picture; rocks on its upper and lower faces. **The path** now runs from the town's gate
  across the hill's face, along the shoulder, down into the valley (out of sight), over the middle
  ridge, past the wise man with frankincense to the stable's right corner, a third of the way to
  its own pale colour (about 1.3 times the sand). The far haze is lighter (from -2 to -9 cm, the
  star's light cut by 0.38 at most; it was to -8.5 and 0.5).
- **The stable's warmth:** the lantern's light 1.6 times today's, the Child's glow on the others 1.5
  times; the thatch reaches 0.5 cm in front of the front posts (today 0.12), which shades Mary's
  and Joseph's heads a little from the star while the Child keeps 0.99 of its starlight. Measured
  on the large centre view, the inside of the stable: red over blue 2.09 (today 2.04, first still
  1.97), mean luminance 0.071 (today 0.045, first still 0.061). Mary's robe still takes most of its
  light from the star: it reads near-white, not cream.
- **Arriving and leaving for this layout:** the tongue arrives as ground in front of the glass,
  rising from the window's bottom line (a step the main shader has only in a layout with a tongue,
  `KIND.front`), so the window's bottom edge never cuts it; the lamb and the sheep come up out of it
  after it; the star first and last; leaving in the order of N17. Found by the new test and put
  right: the stable's back wall, side walls and roof rose from the board, not from its own ground.
- **Checks:** `living-frame` 390 tests, type check clean. The new test follows every vertex in front
  through the shader's arriving and leaving every 0.1 s, in views 0 and 65: none leaves the window.
  In Chrome the depth take starts and ends on Home 1 to the byte and its loop closes
  (`checks/nativity-depth-take.json`); today's nativity still and take are md5-identical to
  `f72e43d` (`checks/before-this-branch-pass2.json`).
- **Pictures:** `loops/out/nativity/depth/`: `depth-centre-large.png`, `depth-views-0-8-33-57-65.png`,
  `arriving/arriving-sheet.png` and `leaving/leaving-sheet.png` (the centre view every 0.5 s),
  `stable-before-after.png` (today, the first depth still, now).
- **Unchanged as asked:** the depths of the star (+4.2), the angel (+3.4) and the lamb (+1.6).
- **Still to judge or do:** the path reads in places only (a line down the face, a band on the
  shoulder), not as a continuous way to the stable; the far figures at half size are 0.18 to 0.22 mm thick
  in places (the jar's neck, the camel's tail), under S1's 0.25 mm; the stable's front eave is a
  visible change to the stable's shape; no cost take, nothing filmed.

### The depth version's third pass: the angel goes round, filmed (17 Dec 2026, 08:22 EST)

The owner on the Go (`PLAN-depth.md`, 17 Dec): slightly less deep, a bit soft, the angel should
sweep. `main` and the modelled-Mary branch merged first (`ac36a27`, `0ee049d`; the skill's one
conflict kept both sides' facts). Code `d004639`.

- **The star** from +4.2 to **+3.1**, 9.8 high (was 10.9), its glow back to today's 2.0. Lower,
  its light passes under the stable's front beam onto the Child (0.97 of its unshaded starlight;
  at 10.9 high the beam took 30 %). The front eave is today's 0.12 again: at +3.1 a 0.5 cm eave
  shades the Child.
- **The angel goes once round the 16 s loop** (`AngelSweep`, `angelSweepAt` in `nativityLayout.ts`):
  an ellipse from +0.8 out to +2.8 and back, 1 cm across, rising and sinking 0.21 (with its old
  bob), turning up to 8 degrees toward where it goes and leaning up to 4 into the curve, wings
  beating twice. Its pace is even in the ellipse's angle: 0.20 cm/s at the two ends, 0.39 at the
  sides; it never stops. Built (and its light baked) at the round's middle, (-0.1, 4.5, +1.8).
  - **Its light follows it:** the shader scales its baked starlight by the star's light where it
    is over where it was baked (direct and bounced, as the bake does them). A few dozen operations
    for each of the angel's vertices in each view; nothing for the rest. Its face toward the viewer
    has more than twice the starlight at its nearest than at its farthest, where the star is right
    above it.
  - **It casts no shadow** (`shadow: "none"`): a baked shadow cannot follow it.
  - **Where it is, every 2 s** (x, y of its hem, z, cm): 0 s (-0.10, 4.50, 0.80); 2 s (0.25, 4.65,
    1.09); 4 s (0.40, 4.71, 1.80); 6 s (0.25, 4.65, 2.51); 8 s (-0.10, 4.50, 2.80); 10 s (-0.45,
    4.35, 2.51); 12 s (-0.60, 4.29, 1.80); 14 s (-0.45, 4.35, 1.09).
- **Meshy's Mary** is the depth version's default (`FULL_DEPTH.modelled`; `mary=` still chooses).
  A modelled figure is recoloured to the layout's part colours (`recolouredSink` in `nativity.ts`),
  so her robe is cream here (#e3cfa4): measured 184, 155, 113 on the large centre view (second
  pass, white robe: 158, 133, 107).
- **The path** is drawn as a worn track along the ground (`pathTone.band` 0.15, about 1.3 times the
  sand) and barely cut, all down the right side from the town's gate to the stable's corner. It
  still does not read as one way: see the flaws.
- **The town** 0.3 higher, so the far king's and the camel's feet stay above the angel's round.
- **Checks:** `living-frame` 489 tests, type check clean; snow-globe tools 5. New: the angel's
  whole round inside the window in views 0 and 65 (96 poses, wings and bob included), clear of the
  roof (0.3 cm at its lowest), above the family's heads and below the far king's feet in every
  view; no shadow from it; arriving and leaving with the round. Today's nativity still and take
  md5-identical to `f72e43d` in Chrome.
- **Filmed** (`loops/out/nativity/depth/view/`, not in git): `01-nativity-deep-arrive.mp4` 8 s 26.4
  Mbit/s, `02-nativity-deep-stay.mp4` 16 s 24.9 Mbit/s (repeat 4), `03-nativity-deep-leave.mp4`
  7 s 24.9 Mbit/s; H.265 2880 x 2560, no B-frames, sidecars `{"finished": true, "repeat": N,
  "wide": 2}`. Home 1 identical at both ends, the loop closes, the joins ordinary steps
  (`nativity-deep-report.json`). Cost take first: 21.7 Mbit/s (`cost/`). Limit now 110
  (`film-lib.mjs` `CLIP_LIMITS`).
- **Pictures:** `depth-centre-large.png`, `depth-views-0-8-33-57-65.png`, `loop/loop-views-sheet.png`
  (views 8, 33 and 57 every 2 s), `arriving/arriving-sheet.png`, `leaving/leaving-sheet.png`,
  `stable-before-after.png` (today, the second pass, now).
- **Flaws:** the path still does not read as one way, even at 1.7 times the sand (tried): seen
  about 5 degrees from edge-on, a track on a steep face is lost in the face's own shading, cut or
  drawn. The angel's face darkens at the far end of its round (the star right above it). Inside
  the stable red over blue 2.03 (second pass 2.09, today 2.04), mean luminance 0.067. The star
  sits lower in the window than before (its middle at 10.1 on the glass, was 11.2).
- **Next pass (the orchestrator, 17 Dec):** Meshy's Child, Joseph and two shepherds from
  `worktree-agent-a04432358967d0c55` at `d7a5182`, all five in `FULL_DEPTH.modelled`; the lantern
  reaching Joseph's bowed face; the shepherds lifted off the hill behind them by light or a darker,
  cooler tone of that hill.

### The depth version, final: Meshy's cast (17 Dec 2026, 09:10 EST)

`main` and the cast branch (`1411391`) merged; code `321c042`. The angel's round is unchanged
(waiting for the owner's word on it).

- **The cast:** `FULL_DEPTH.modelled` is every figure `figures=meshy` gives: Mary, the Child,
  Joseph, both shepherds, the three wise men, the angel (body and wings), the camel, the three sheep
  and the lamb. The address still chooses figure by figure. Checked in motion with the angel from
  Meshy: her whole round inside the window in views 0 and 65 (the test runs over 96 poses with her
  wings beating), her starlight following her, her lean; no gap at the wings' joints in the stills.
- **The ox and the donkey stay coded.** Meshy's hold their heads low and forward: at 0.8 size the
  ox's muzzle still lies on the Child in the picture (0.001 cm of dark, 0.15 asked) and the donkey's
  likewise (0.002); moved left until its muzzle clears the Child, the ox's hindquarters pass the
  stable's left post (x -2.05). The coded ox is turned 6 degrees back (face 96) so that N1 holds with
  Meshy's Child, whose top is higher than the coded one's (the N1 test is now in
  `nativityDepth.test.ts`, views 24, 33 and 41).
- **The star** 9.6 high (was 9.8): its light passes under the front beam onto Meshy's Child.
- **Light, not colours:**
  - the lantern 0.31 lower and 0.08 nearer Joseph: his bowed face measured 0.18 (luminance) against
    0.13 before;
  - the two shepherds and the two near wise men take three times the starlight bounced off the
    ground (`FigureSpec.lift`), and the hill right behind each is darker and cooler
    (`FigureSpec.backdrop`; in the star's share of the bake, given to the figure's arrival group as
    a shadow is, so it comes and goes with the figure): the standing shepherd's robe 0.065 against the hill by his head 0.034
    (were 0.049 and 0.054); the frankincense king's robe 0.106 against 0.054 (were 0.096 and 0.087);
  - the tongue's top a darker, rockier sand, so the lamb and the sheep stand apart from it.
  - The family's band in the stable: luminance 0.124, red over blue 2.0; the hillsides 0.046 to
    0.059. The white angel is brighter in itself (0.27).
- **The far wise man:** the lit window behind him is dark now; the next house to the right has one.
- **The path** left as it was.
- **Filmed** (`loops/out/nativity/depth/view/`, code `b9cc15d`; the third pass's clips, now on the
  Go, are kept in `third/`): `01-nativity-deep-arrive.mp4` 8 s 26.6 Mbit/s,
  `02-nativity-deep-stay.mp4` 16 s 24.2 Mbit/s (repeat 4), `03-nativity-deep-leave.mp4` 7 s 25.1
  Mbit/s; H.265 2880 x 2560, no B-frames, sidecars written. Home 1 identical at both ends, the loop
  closes, the joins ordinary steps. Cost take first: 21.3 Mbit/s. Mains power, under the lock.
- **Checks:** `living-frame` 570 tests, type check clean; snow-globe tools 5. 78,753 triangles, 2
  draw calls of its own a view. Today's nativity: every built buffer, shader and light hashes as at
  `f72e43d`; in Chrome its still (frames 0, 240) is md5-identical; its take's frames 120 and 760
  gave the second pair of md5s seen once before in the short three-page run (from this worktree and
  from an exported copy of `b9cc15d`; the base gave its own), while frame 760 drawn alone in views
  0 and 33 is identical to the base's to the byte. [inference: the load-time flake of 15 Dec in a
  run of several pages, now steady for this code, perhaps because the page loads the figures'
  module first]
- **Pictures:** `depth-centre-large.png`, `depth-views-0-8-33-57-65.png`, `loop/loop-views-sheet.png`,
  `arriving/arriving-sheet.png`, `leaving/leaving-sheet.png`, `before-after-centre.png` and
  `stable-before-after.png` (against the clip on the Go).

### The depth version's light (17 Dec 2026, 10:24 EST)

The owner on the clip: the angel's gliding is "like perfect" (her round is untouched); a glow for
her, more glow and a slow flicker for the star, which should stand still; the light should land on
the red book, the green book and the back wall. Code `f8d705b`; everything is in the depth layout's
`light` (`LightPass` in `nativityLayout.ts`), `null` in today's, whose buffers, shaders and shelf
lights hash as before.

- **The star stands still** (no turn, no swell) and **flickers**: four slow sines a loop (3, 4, 7
  and 11 cycles, odd and even mixed, so its second half is not its first upside down), scaled so
  its largest swing is 13 % either way; its light on everything (the bake's share and the shelf)
  9 %. Never below 0.87. The loop closes by construction.
- **More glow for the star:** a second, wide and faint glow (half-size 2.8 cm, a quarter of the
  close one's strength) round the close one. In views 0 and 65 the star stands before a lit book,
  so its close glow is a little lower (0.13, was 0.17) and its darkest faces a little lighter (0.55
  of the brightest, was 0.4): there it measured 195 to 212 against 140 to 160 round it, faceted.
  The wide glow is as wide as the window allows: under 2 grey levels at the side edges in views 0
  and 65 (tested, with the angel's halo, all round her round).
- **The angel glows:** soft glows just behind her head (the strongest), each wing and her body,
  going with her bob and round, so her outline glows and nothing is drawn over her; she gives off
  18 % of her own colour (lit from within). Her head's glow at its middle is 0.4 of the star's
  close glow's.
- **Her light goes with her:** one point light at 0.6 of her height, warm white, falling softly
  (r0 2 cm), computed per pixel in the solid mesh's shader on each pixel's normal, with no shadow
  but the plane of the stable's eaves (per vertex it washed down the stable's long back boards).
  It lands on the roof, the hill round and below her, the tongue, the lamb and the near figures;
  the stable's back wall stays in the lantern's light all round her loop, the animals and the
  Child while she is over the stable; Mary's and Joseph's faces, under a 0.12 eave, catch a little
  of it. The same place carries her point light on the shelf. **Cost:** one extra colour per vertex
  (aAlbedo, 0.6 MB), three more varyings and a few dozen operations a pixel, in its one draw call; the
  staying clip costs 23.4 Mbit/s (was 24.2) with the star no longer turning.
- **The shelf is lit by the scene** (three's point lights on the unchanged box): the star (300,
  fading to nothing by 14 cm, so the back wall has a soft pool behind it rather than an even wash
  that lifts the night), the angel (120, with her), the lantern (6), the Child (2) and Bethlehem's
  windows (0.8, a warm light just in front of the town, reach 4 cm). Measured on views 0 and 65
  (grey = Rec. 709 luma of the sRGB values; today's books were 38 and 42 by it, N24's "36 and
  39"): the green book beside the star 74 to 77 (sRGB about 58, 82, 67), the red 64 to 67 (105,
  56, 55); at the angel's height the green 69 to 81 and the red 61 to 71 as she goes round (the
  green brightest at 0 to 2 s, near the glass and swinging right; the red at 12 to 14 s). The back
  wall by the star 26 to 28 (was 13 to 16), its top corners 16 (was 10). No steps seen in the dark
  at three times the contrast (the covers' and the wood's own grain breaks them); no dither added.
  Her light cannot travel along the books: she never goes behind the glass, so its brightest spot
  is always at their front edge, rising and falling and shifting between the two books.
- **The board in front:** in the depth version the stable's rise covers it up to 1.2 mm from the
  glass, so the lantern's and the Child's light show on the books' lower front and the strips of
  board beside them only.
- **The stable** stays the warmest place: below its eaves its inside is as it was (the Child 216
  and the wall above him 67 on the large centre view, before and after); the family clear. Above
  the eaves the front is open, so her light reaches the back wall's gable through it (grey 47 to
  78 there, the beam's level 8 to 29), as it would.
- **Pictures** (in `light/`): `before-after-centre.png` (the large centre view, `b9cc15d` and now),
  `before-after-views.png` (views 0, 8, 33, 57 and 65), `before/` and `after/` sheets, the steps,
  `light-loop-views-0-65.png`.
- **Steps, each on its own** (`loops/out/nativity/depth/light/`, views 0, 8, 33, 57 and 65 at 0, 4,
  8 and 12 s; each `step*-views-sheet.png` adds one change to the one before): `before/` (code
  `b9cc15d`, the clips on the Go), `stepA/` the star still and flickering, `stepB/` its wide glow,
  `stepC/` the angel's glow, `stepD/` her light on the scene and the shelf, `stepE/` the shelf lit by
  every source; `after/` the final values (the angel's shelf light 120, the star's close glow and
  faces as above). `final/` the set (centre view large, five views). `light-loop-views-0-65.png`:
  views 0 and 65 every 2 s through the loop, the light on the books.
- **Filmed** (`loops/out/nativity/depth/light/view/`; the final pass's clips stay in
  `depth/view/`): `01-nativity-deep-arrive.mp4` 8 s 26.7 Mbit/s, `02-nativity-deep-stay.mp4` 16 s
  23.4 Mbit/s (repeat 4), `03-nativity-deep-leave.mp4` 7 s 24.4 Mbit/s; H.265 2880 x 2560, no
  B-frames, sidecars written. Home 1 identical at both ends, the loop closes, the joins ordinary
  steps. Cost take first: 20.1 Mbit/s (`light/cost/`). Mains power, under the lock.
- **Checks:** `living-frame` 578 tests, type check clean; snow-globe tools 5. New in
  `nativityDepth.test.ts`: the star still all round the loop and today's still turning; the flicker
  10 to 15 % either way, never off, uneven (several unrelated cycles, peaks unlike), its light a
  little less, the loop closing; the faces and glows on the star's own flicker; the wide glow and
  the lower close one; the angel's four halo glows on her, moving as she does; her light's place
  in the scene and on the shelf every 2 s, out before she arrives; the eaves' shade on the stable's
  back wall all round the loop and on the animals and the Child at its start; five shelf lights,
  the star's reaching just past the back wall; every glow in front under 2 grey levels at the
  window's side edges. In Chrome: today's nativity (still at frames 0 and 240, take at 120 and
  760, whole quilt and woven picture) md5-identical to `f72e43d` (`checks/before-this-branch-light.json`;
  the take's flake of 15 Dec did not come back); the depth version: Home 1 at the take's end, the
  loop closing in the take and as a still, the still at 0 s and 16 s the same
  (`checks/nativity-depth-light.json`).
- **Flaws:** her light on the books changes them by about a tenth (grey 61 to 71 on the red); it
  shows as a slow swelling at the books' front edges more than as a light passing along them. The
  lantern's and the Child's light on the shelf are hardly seen (the board is covered). Mary's and
  Joseph's faces take a little of the angel's white light, from in front.

### The depth version brought forward (17 Dec 2026, 14:00 EST)

The owner, on the lit version on the Go: "The lighting looks good and the glow looks good", and
"bring like the whole scene forward until the edge of the barn is touching the front of the
screen". Code `f663442` (layout `FULL_DEPTH` in `nativityLayout.ts`; today's scene hashes as before).

- **No rise and no tongue.** The stable stands at the window's foot: its front posts' faces at
  z 0, the thatch's front edge at +0.06, its ridge beam's end at +0.098; nothing else of it beyond.
- **The stable and the Holy Family 1.2 times today's,** about the stable's front middle (now at
  x -0.1): the stable 4.44 wide (x -2.32 to 2.12, the roof to -2.58 and 2.38), 1.90 deep, the ridge
  3.79, its small parts too (`StableSpec.detail`: beams, planks, side walls, the manger's boards,
  the lantern's frame, the lantern's glow). Mary, Joseph, the Child, the ox and the donkey drawn at
  1.2 (`FigureSpec.scale`). The Child 0.52 behind the glass, Mary 0.45, Joseph 0.62; the ox and
  the donkey 1.30 to 1.36, their muzzles over the manger (N1 holds). 1.25 did not fit: see below.
- **The sheep and the lamb to the sides:** the lamb and a sheep either side of the kneeling
  shepherd at the left, a sheep by the stable's right post before the first wise man; none before
  the stable. In views 32 to 34 no side figure hides another or is hidden by the stable (99 % or
  more of each seen); the sheep and the lamb 98 % or more seen in views 8 to 57 (tested).
- **Everything behind came forward:** the near ridge's hillocks 1.75 back at the left and 1.95 at
  the right (behind the stable's back wall between them), the middle ridge 3.1 to 3.35, the shoulder
  4.55 to 4.75, the town's hilltop crest 6.15 to 6.45 (its level top from about 5.2), the houses
  5.7 to 6.5, the third wise man and the camel at 5.3; the path, trees, rocks and palms with their
  ground. The left hillock is lower than before (1.9, was 2.25) and the right one 0.2 deeper than
  asked (1.95): brought a centimetre nearer, a 2 cm rise behind the front ledge stood up as a cliff
  with the standing shepherd on a dark pillar, and on the right the second wise man must stand
  above the first's crown. In the centre view the far layers look as before; the change shows as
  parallax.
- **The angel and the star as they were.** The larger roof's top is 3.95, lower than the third
  pass's on its rise (3.99), so the angel did not need to rise; she clears it all round her round
  (tested).
- **The light the same to the eye:** the books beside the star 77 (green) and 67 (red), as before;
  inside the stable (large centre view) mean luminance 0.0775 before and after, the family's band
  0.136 (was 0.142), red over blue 2.0 as before; the lantern's and the Child's light reach as far
  into the larger stable as before (their soft distance and range 1.2 times). The star still lights
  the Child under the larger thatch (its starlight at least 0.95 of the unshadowed, tested).
- **Filmed** (`loops/out/nativity/depth/close/view/`): `01-nativity-deep-arrive.mp4` 8 s 27.6
  Mbit/s, `02-nativity-deep-stay.mp4` 16 s 23.4 Mbit/s (repeat 4), `03-nativity-deep-leave.mp4`
  7 s 25.2 Mbit/s; H.265 2880 x 2560, no B-frames, sidecars written. Home 1 identical at both
  ends, the loop closes, the joins ordinary steps. Cost take first: 20.1 Mbit/s. Mains power,
  under the lock.
- **Checks:** `living-frame` 579 tests, type check clean. The depth tests rewritten for this layout
  (nothing in front but the star, the angel and the stable's edge; the stable on the glass and its
  scale; the ridges' depths; the side figures apart; no front-ground step in the shader) and the
  rest kept (N1, ground contact, the window's edges, the family never hidden, heads and upper bodies
  in views 8 to 57, faces, the light pass). Today's nativity in Chrome (still at frames 0 and 240,
  take at 120 and 760, Home 1) md5-identical to `f72e43d` (`checks/before-this-branch-close.json`).
- **Pictures** (`loops/out/nativity/depth/close/`): `before-after-centre.png` (the lit version the
  owner saw, and now), `before-after-views.png` (views 0, 8, 33, 57, 65), `before-after-view33-x3.png`;
  the stills in `c3/` (the set: the large centre view, the five views, x3, crops); the first tries in
  `c1/`, `c2/`.
- **Flaws and bounds given way:** the near ridge 1.75 and 1.95 back, not 1.6 (above). The stable
  at 1.2, the low end of the asked 1.2 to 1.3: at 1.25 no place for the second wise man clears both
  the roof's edge in the middle view and the window's edge in view 57. The kneeling shepherd, the
  lamb and the left sheep fill the left strip with almost no room between them (0.02 cm more to
  either side and one hides the other in view 32). The faces of the two hillocks under the second
  wise man and the standing shepherd are darker than the hill round them [inference: the stable's
  roof shades them from the star in front]. The stable's floor and Mary's robe meet the window's bottom edge, as asked.
