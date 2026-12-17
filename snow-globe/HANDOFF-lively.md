# Handoff: the lively village (`lively=1`)

Builder: Claude Opus 5.5, worktree `.claude/worktrees/agent-a8c165de0a16a480c` (branch
`worktree-agent-a8c165de0a16a480c`). First pass 17 Dec 2026, 08:00 to 09:00 EST (brief:
`PLAN-depth.md`, "The village, more lively and fun"); second pass 09:56 to about 11:00 EST
(brief: `PLAN-village.md`, points 1 to 5 and small life, with today's shapes; point 6, the Meshy
models, is another builder's). Nothing has been near the Go. Not merged.

## Where it stands

Behind one page setting, `lively=1` (`framing=mountain` only). Without it the village is the same
picture as on `main`, byte for byte, night and day: all 66 views and the woven picture hashed at
11 frames of staying and of the take (latest `loops/out/snow-globe/village-pass4/default-unchanged/`,
identical to the third round's, which matched `main`; made with `village-stills.mjs --hash`).

A lively take is filmed with 10.5 s arriving and 9.5 s leaving: the village's own 8 and 7 s are
exactly as before inside them; the lively parts come in over the last 2.5 s of arriving (ropes
drop, climbers grow in, the balloon comes down from above the window, behind the glass) and go
over the first 2.5 s of leaving, in reverse. The skiers and chairs come with the lift, as before.

## What is in it (second pass)

- **The skiers, one person all the way round** (`living-frame/src/scene/skierRound.ts`). One path
  with named stations: ride, stand-up, slide-off, slope, run-out, queue, sit-down. The pose is a
  smooth function of the place on it; nobody appears or vanishes. Skier i rides chair i at the
  same phase of one 32 s round (two loops; each loop every skier and chair takes the place of the
  one two ahead, dressed the same, as before), so the chair and the skier arrive together: the
  seat's place at the bottom fixes where the skier waits, its place at the top where the skier
  stands up. The rider sits into the chair as it comes round behind; the chair dips with the
  weight; the skis swing forward on the way up and the rider looks about once; on the top pad the
  skier stands up while the chair still carries it, slides off ahead and round to the left, the
  empty chair swinging back behind; down the piste in linked turns (leaning into each, arms out,
  slower in the tight ones); straightening on the run-out, turning into the queue, a small
  shuffle and a look back for the chair.
  - The lift for this (`makeLivelyLift`, `stationPads`): the same place, stations and wheels, the
    cable 0.84 over level pads at both stations (so the seat is at a standing skier's knees), and
    near the top, where the snow is steep, it follows the snow ahead of a rider's skis as towers
    near a terminal do. The chairs hang 0.68 below it (0.5 before); their seats are shorter so the
    shins hang clear.
  - Checked as a strip of one skier every half second (`village-pass2/strip/`) and by
    `test/skierRound.test.ts`: no joint moves more than 0.08 cm in a frame, no sudden change of
    pace, the skis never in the snow, the knees always bending forward, the seat never through the
    legs, the stations in order, the hip on the seat while riding.
- **The people as parts on joints** (`rig.ts`): each part (body, head, upper and lower arm, upper
  and lower leg, ski or boot) is rigid geometry in its own frame, origin at its joint, +y along
  the bone, +z its front. A modelled part brought into the same frame replaces the coded one; the
  motion does not change. The skiers, the chairs and the climbers are drawn this way.
- **Snow in front, calmer:** 5 flakes at +1.1 to +2.5 (4 at most in view at once), 60 % of the
  first pass's size, half as opaque, and only in the empty sky: they fade out above 7 cm, over
  the church's spire and the lift's top from every view 16 to 49 (tested). **Behind**, 26 finer
  flakes in three layers, at the glass, about -3 and about -6, each smaller and dimmer, each fall
  from above the window to the snow or roof under it. The village's own 16 flakes are not drawn
  in the lively village (its snow is these).
- **The burner by night:** two bursts a loop (1 s and 9 s), up in a second, an uneven flame
  (three flickers of 23, 37 and 61 cycles a loop), down over 2.6 s; between, the pilot's faint
  warm rest (never dark). It lights the envelope from inside, the basket and passenger, and the
  shelf.
- **The climbers with weight:** the slip falls 0.2, the rope catches, stretches and springs back
  to 0.42 lower, the climber swings in and out on it, slower each time, and the one above feels
  the tug; the slide back down starts slowly and stops softly (2.2 s). At most 0.1 cm a frame
  (tested).
- **Light on the shelf** (L6b; `livelyLight.ts`), as the nativity's light pass does it: a point
  light on the shelf's own material for each street lamp and each lit building by night, and one
  for the burner that goes with the balloon and its flame; by day the snow's cool light from low
  over the slope near each book. Measured on single views: by night the green book near the lamps
  about 50 to 76, the red book near the houses 69 to 119 (sRGB, the largest channel), red and
  green still themselves.
- **Small life (two):** the chimneys' smoke leaning in a wind that gusts twice a loop; by night one
  front window's curtain is drawn (rolled down, warm, lit from behind) as another's opens, and
  back, once a loop.
- Kept from the first pass: the climbers' scripts, the balloon's round and its waving passenger,
  the headlamps by night.

## Third round (17 Dec, about 11:00 to 11:30 EST; not filmed: film once with the models in)

- **The ride shows the person:** the chairs have a low back (to the rider's waist) and a rail each
  side, and swivel about 30 degrees on their hangers toward the village while they carry a rider
  (straight again at both stations, so getting on and off is as tested). The rider leans back a
  little, its left forearm along the rail, its right hand on its thigh; it looks round once
  (4.5 to 7.9 s after sitting) and crosses its skis once (8.2 to 10.8 s); the skis swing forward.
  Strip: `village-pass3/strip/ride-{night,day}-strip.png`.
- **Night light calmer:** lamps 8 (were 16), each building's windows 2.6 (were 8); the burner's
  pilot lights the shelf at a third of its share, so its bursts are what shows on the books.
  Measured: red book by the houses 81 to 84 low, 60 at rest and 76 in a burst at mid height;
  green book 51 to 62; the back wall sRGB 23,11,4 at rest and 36,17,6 in a burst.
- **The climbers 20 % larger** (`CLIMBER_K` 1.2, about 1.03 cm tall), at z -0.36, wider spacing
  (red 1.34, green 1.2), anchors higher (9.4, 7.3); still behind the glass, off the covers, under
  0.1 cm a frame (tested).
- **The top pad** is no deeper than the station's roof (0.6 cm) and blends back into the slope
  over 0.8 cm instead of 0.4: a soft bank, mostly behind the roof.
- **The front flakes** are drawn as soft blurs with no edge (their own falloff), not discs.

## Fourth round: the Meshy pieces in (17 Dec, 11:25 to about 12:30 EST)

- **The pieces** are the figure builder's folder `living-frame/src/scene/village/` and
  `test/villageModels.test.ts`, taken whole from `worktree-agent-a04432358967d0c55` at `0c04e94`
  (its corrected pieces; not edited here). `livelyModels.ts` loads the eleven used before the
  village is built: `SnowGlobe.load(config)` (the page calls it); `SnowGlobe.create(config, models)`
  takes them, and without them the lively village is built from the coded shapes as before.
- **In the village's baked mesh** (lit as the slope, so their snow is blue at night): the three
  houses, the church, the pines (slim and broad in turn, each scaled to its tree's height and
  spread, its green a little deeper), the lamps (0.62 of their height across; the light and halo
  in the lantern, at 0.74 of the height), the two stations (the roof pressed to 0.4 of its height
  above its eaves, and the box Meshy hung in front of the wheel left out: both hid the rider just
  after the sit-down). The blue house is grown (1.1, 1.45, 1.1) so its roof, chimney and both
  windows show over the red one's ridge. Fitting numbers: `LIVELY_PIECES` in `livelyModels.ts`.
- **Windows** at the pieces' anchors, drawn by `windowOn` as today's: pale yellow, crossbars on
  the square ones, the halo; the church's pointed arches by their own outline
  (`windowTriangles`), the belfry a glow only; dark panes by day. Only windows facing the glass's
  side (normal z above -0.3) glow and light the snow: the ochre house has eighteen and the back
  ones only washed its walls. The red house has a gable window of ours (as today's has), so it
  shows three lit. An arch's halo is sized by its area, not its height.
- **The people and chairs** in the moving mesh: the skier (hat in the jacket's colour), the
  climbers (jacket, pack and helmet swapped at once, then grown 1.2), the low-backed chair. Each
  limb part is turned by its joint's hinge (`limbFrame`, `hingeOf` in `lively.ts`), so a part
  never spins about its bone. Shoulders are the models': `SKIER.shoulder` 0.115,
  `BODY_BASE.shoulder` 0.112 (the skier tests pass). The climbers' thicker limbs needed more
  room from the cover: feet 0.11 out (were 0.06), knees and elbows at least 0.16 (were 0.06),
  the hips 0.26 K (were 0.22 K).
- **The balloon** stays coded and is rounder: four sides a gore (48), three rings between the
  profile's points, each gore puffing 6 % between its seams. Its passenger is the skier from the
  waist up in the passenger's blue jacket, arms on the rim, the right one waving.
- **Cost:** village mesh 41,287 triangles, the moving one 23,944, sprites about 200: about 65,500
  in all (the plan's limit 80,000, tested); the same 5 meshes.
- **Filmed** 12:00 to 12:10 EST (`village-pass4/{night,day}/`): night 40.7 / 66.4 / 38.2 Mbit/s,
  day 64.8 / 83.2 / 60.2 (arriving / staying x4 / leaving); Home 1 exact at both ends and the loop
  closing exactly, night and day. 2 s cost takes (`village-pass4/cost/`): night 65.8 and, from
  9 s, 74.4; day 83.5 and 87.4. Stills (`village-pass4/stills/`, frames 0, 120, 240, 360, views
  0, 8, 33, 57, 65 and x3, large centre), beside the third round's (`village-pass4/compare/`), the
  skier strips (`village-pass4/strip/`).

## Fifth round: four things the orchestrator saw (17 Dec, 12:15 to about 13:00 EST)

- **The stations' wheel:** Meshy's crumpled wheel cover (the roof's faces under 0.9 of its height)
  and its `wheel` part are left out; a flat wheel drawn in code (`wheelShape` in `lively.ts`: a
  dark red rim, six spokes, a still steel hub and shaft) turns with the cable in the moving mesh,
  three whole turns a loop (the cable's true speed is 3.36), so the loop closes exactly.
- **Chimney smoke by day** (`SMOKE_DAY`): puffs 0.09 (were 0.16), alpha 0.13 (were 0.42), a light
  warm grey, stretched along the wind as they rise (up to 2.6 times as wide) and gone by three
  quarters of their rise. By night as before, a little fainter (0.19, were 0.22).
- **The dark lines like cracks** were, seen in false colours (one still, the code put back): the
  houses' `inside` part (the shell's inner faces) poking through the thin walls along their folds,
  and hair-thin faces (board lines, the sides of shallow grooves) baked dark. `foldThinBands` in
  `livelyModels.ts` leaves `inside` out (our panes cover the windows) and draws every face thinner
  than 0.012 cm as its broadest neighbour (colour, part and normal). **The specks by the climbers**
  were three faces of the pack's strap cut loose into each upper arm: `dropLoose` leaves out any
  piece of a person's part under 8 faces. The data modules are unchanged.
- **The church by night:** all of it 0.75 as bright, its windows' halos and light on the snow at
  0.55. Measured on the large centre view at frame 240: its lower front 98 to 78 (sRGB mean), the
  side 76 to 63; the houses' windows unchanged.
- **Filmed** 12:42 to 12:52 EST (`village-pass5/{night,day}/`): night 40.7 / 66.5 / 38.2 Mbit/s,
  day 63.6 / 80.8 / 59.1 (arriving / staying x4 / leaving); Home 1 exact at both ends and the loop
  closing exactly, night and day. Cost takes (`village-pass5/cost/`): night 65.8 and 74.3, day 81.1
  and 84.6. Today's village: all 22 hashed frames identical to the third round's
  (`village-pass5/default-unchanged/`); the night take's first run differed in every frame, Home 1
  included, and was identical run again alone (the known flake; both files kept). Before and after
  crops of the four: `village-pass5/compare/`; stills and ride strips: `village-pass5/stills/`,
  `village-pass5/strip/`.

## Where the models go (for the models' builder; cm, the page's axes: x right, y up, z toward the viewer, the glass at z 0)

Every model comes with its colours on its vertices and its origin where the anchor says; it is
merged into a mesh whose light is worked out by the code (the village's baked, the people and
chairs per face each frame), so a model needs no textures and no lights.

**The rig convention for the people** (`living-frame/src/scene/rig.ts`): each part's origin is
at the joint it hangs from, +y along the bone toward the next joint (a body or head: up it), +z
its front, +x = y cross z. A part replaces the shape of the same name; the motion does not change.
- **Skier** (`skierParts` in `lively.ts`, sizes `SKIER` in `skierRound.ts`; 0.71 tall standing):
  `torso` from the hip up 0.22 (0.19 wide, 0.13 deep; trousers below y 0.05), `head` on the neck
  (a ball r 0.055 at y 0.08, hat in the jacket's colour), `upper` arm 0.11, `fore` arm 0.10 with
  the hand, `thigh` 0.13, `shin` 0.13 (each about 0.07 thick), `ski` at the ankle (0.04 above the
  ski's sole: the ski -0.25 to +0.34 along z, 0.065 wide, a boot -0.06 to +0.075). Two jackets
  alternate, `#ff3b30` and `#2fb6ff` (each skier takes the place of the one two ahead each loop,
  so recolouring must keep that).
- **Climber** (`climberParts`: made at `BODY_BASE` and grown by `CLIMBER_K` 1.2, so a model is
  made at the base size and grown the same): `torso` from the hip up 0.24 (0.17 wide, 0.12 deep;
  the pack behind it, -0.15 to -0.06 in z), `head` (ball r 0.10 at y 0.13, the helmet its top),
  `upper` 0.17, `fore` 0.16 with a glove, `thigh` 0.19, `shin` 0.19, `boot` (in the cover's frame
  at the foot, its toe at -z, the cover's side). Five, recoloured per `TEAMS` (jacket, pack,
  helmet).
- **The balloon's passenger** is still built in place in `lively.ts` (`balloon()`); not a rig yet.

**What moves, placed each frame:**
- **Chair** (`chairShape`, `CHAIR` in `lively.ts`): origin at the grip on the cable, +y up, +z the
  way it faces. Hanger 0.036 square from the grip back to z -0.11 and down to the back's top;
  seat 0.46 wide (x ±0.23), 0.045 thick, its top 0.68 below the grip, from z -0.06 to +0.10 (the
  rider's knees and shins clear its front edge); a low back to 0.13 over the seat, z -0.095 to
  -0.06; a rail each side at x ±0.23, 0.11 over the seat, from z -0.08 to +0.10, on a post at its
  front. Turned by the code: along the cable, swivelled up to 0.52 rad (toward -x on the up line)
  while it carries a rider, pitched about its side axis (its swing) and dipped (as a rider sits).
  Two seat colours alternate, `#ff7a1a` and `#3ad16b`.
- **Balloon** (`balloon()` in `lively.ts`, `BALLOON` in `livelyLayout.ts`): origin at the
  envelope's mouth (the burner), +y up, +z toward the viewer before it turns. Envelope 2.0 tall
  over the mouth, 1.6 across at 1.22 up, 12 gores alternating red `#e8392f` and
  yellow `#ffcf2e`, a blue skirt `#2f6fd8` below 0.2; burner box 0.14 wide at y -0.1; four lines
  to the basket; basket 0.34 square and 0.27 tall, its top 0.42 below the mouth; the passenger
  inside, facing +z. Turned by the code: yaw about +y, a little roll and pitch. By night the
  envelope glows in its own colours from the burner (the code adds its albedo times the flame),
  so its colours should be the fabric's.

**What stands still** (the village's one baked mesh, `snowGlobe.ts`; each model's origin at the
middle of its footprint on the snow, facing +z, its height as given; the slope is the near one):
- **Houses** (gable and door toward +z; base is the level step it stands on):
  (-2.45, base 0.33, -1.35) 1.35 wide, 1.10 deep, walls 1.05, roof 0.75, `#b4554c`/`#6b2f2b`,
  chimney; (-0.85, 0.25, -1.24) 1.20 x 1.00, walls 0.95, roof 0.68, `#d8b36c`/`#7a5a2a`, no
  chimney; (-2.55, 1.48, -2.74) 1.15 x 0.95, walls 0.90, roof 0.62, `#7f9db8`/`#3f5468`, chimney.
  The chimneys' smoke rises from (x + 0.22 w, roof top + 0.2 w, z - 0.15 d).
- **Church** (-1.05, base 0.85, -2.37): nave 1.30 x 1.55, walls 1.35, roof 0.80, `#e9e2d2`;
  tower 0.64 square at its front (z + 0.775 + 0.28), 2.70 tall, spire 1.50, `#4d5a68` roof.
- **Pines** (base, height, radius): (-1.75, 0.35, -1.62) 1.35 r 0.42 with a star and bulbs;
  (-3.0, 3.15, -3.81) 1.9 r 0.55; (-1.75, 3.23, -3.92) 1.7 r 0.5; (-2.7, 5.97, -4.99) 2.1 r 0.6;
  (-1.15, 6.91, -5.41) 1.9 r 0.55; (0.3, 7.39, -5.79) 1.7 r 0.5; (-0.35, 7.09, -5.52) 1.2 r 0.38;
  (1.75, 5.41, -5.2) 1.4 r 0.42. Two pine models scaled to these.
- **Lamp posts** (base, height; the lantern at the top is the light's source):
  (0.05, 0.17, -0.92) 1.05; (1.65, 0.50, -1.67) 1.0; (0.8, 4.06, -4.33) 0.95; (-0.31, 2.89, -3.75)
  0.95; (-0.14, 1.17, -2.47) 0.95; (1.43, 2.01, -3.15) 0.95. The two front ones carry the string of
  lights between their lanterns.
- **Lift stations** (lively lift): bottom at (2.55, pad 0.31, -1.13), top at (2.55, pad 3.74,
  -4.13); the cable over them at 1.15 and 4.58 (0.84 over the pads), the wheels 0.54 across
  (the up line at x 2.28, the return at 2.82); each a roof on four posts over its wheel, posts at
  ±0.48 x ±0.42 (bottom) and ±0.62 x ±0.55 (top) round (2.55, z); the roof's underside 0.25
  (bottom) and 0.32 (top) over the cable. Pylons at z -2.21 (cable 2.38, snow 0.95) and -3.23
  (cable 4.09, snow 2.17).

## Files

- `living-frame/src/scene/skierRound.ts` (the round, the lively lift, the pads), `rig.ts`,
  `livelyLayout.ts` (take timing, snow, balloon, climbers), `lively.ts` (drawing: two meshes),
  `livelyLight.ts`; `snowGlobe.ts` builds them only with `lively=1`; `mountainLayout.ts`:
  `makeLift` takes station heights, `cut` an explicit level (defaults unchanged).
- `livelyModels.ts` (loading and placing the pieces, `LIVELY_PIECES`); `village/` (the figure
  builder's; do not edit, take it again from its branch).
- Tests: `test/lively.test.ts` (35), `test/skierRound.test.ts` (9), `test/villageModels.test.ts`.
- `snow-globe/tools/village-stills.mjs`: views at their own size and x3, sheets, the large centre
  view, series, hashes, and `--track` (a strip of one moving thing, large). `film-view.mjs
  --cost-from`; the clip limit is 110 Mbit/s.

## Run it

- Preview: `cd living-frame && npx vite --port 5241 --strictPort`, then
  `http://localhost:5241/?offline=1&preview=1&scene=globe&framing=mountain&slope=near&time=night&lively=1`.
- Film: `RENDER_LOCK=/Users/you/holographic-frame/loops/out/.render.lock snow-globe/tools/locked.sh node snow-globe/tools/film-view.mjs --name village-lively2-night --page "scene=globe&framing=mountain&slope=near&time=night&lively=1" --arrive 10.5 --loop 16 --leave 9.5 --repeat 4 --out loops/out/snow-globe/village-pass2/night --port 5241`.

## Output (this worktree's `loops/out/snow-globe/`)

- `village-pass2/{night,day}/`: the second pass's three clips each, with sidecars, reports and
  joins sheets. `village-pass2/cost/`: its 2 s cost takes (night 61.7 and, from 9 s, 69.9; day
  77.6 Mbit/s). `village-pass2/strip/`: the skier strip. `village-pass2/stills/`: five views.
- `mountain-lively/`: the first pass (on the Go as `00f`, `00g` since 08:58).

## Flaws seen

Fifth round:
- The wheels are seen nearly edge-on under their roofs (the eye is barely above them): a dark band
  more than a wheel; their spokes show only from the higher views. They turn 3 times a loop
  against the cable's 3.36.
- The smoke by day is faint: thin grey wisps that read best against the dark back wall.
- A few dark dots remain at a view's own size x3 along the roofs' dark fascia and the church
  tower's corners: real thin trim and corners seen edge-on, not cracks.
- The climber's hood (jacket-coloured faces at the back of its head) shows as a jagged collar
  beside the helmet from some views.

Fourth round:
- Leaving the bottom station the rider is hidden for about a second (1.5 to 2.5 s after the
  sit-down) by the station's own roof and eaves: it is under the roof then. The coded flat roof
  hid it for about the same time (2.0 to 3.0 s).
- The people are lankier than their pictures (the code's long bones; the figure builder's note).
- The church's front is cream and lit by its own seven windows: at night its lower middle is the
  brightest part of the village after the lamps.
- The top station shows the dark underside of the wheel's cover under its roof (Meshy's shape).
- The red house's gable window is ours, not the model's; the blue house is stretched 1.45 in
  height to show over the red one.

Earlier rounds (the first and third are fixed since):
- Riding up, the skier is mostly hidden behind its chair's back (the chairs face up the slope,
  away from us); its skis swinging under the seat show.
- The top pad is dug into the steep slope behind the top station: a level notch with a steep
  wall of snow behind it.
- The climbers are small (about 13 by 37 px of a view) and the red team is hidden by the frame's
  left edge from views 0 to about 10, the green by the right edge from about 56.
- By day the front flakes hardly show against the snow; they are only in the sky now, where they
  show against the back wall.
