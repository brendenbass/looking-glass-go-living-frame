# ember: handoff

Entry B's cat ("Ember") rebuilt for contract 3: four legs, sits, walks, hops through the side
walls. Owner's notes and the brief are in the orchestrator's task message; the look to keep is
`entries/entry-b`. Read `SPEC.md` and the header comment of each file.

Last updated: 27 Nov 2026, end of the final pass. The entry is finished as far as this worker can
take it; nothing is in progress.

## Shoulder repair and the tap (weather show, step 2; Opus 5.5 builder, 1 Dec 2026, 09:24 to 10:15 EST)

Approved by the owner on 1 Dec ("go ahead for the cat's tap and the shoulder repair"). Brief:
`PLAN-weather-show.md`, "Step 2". Nothing committed. `entries/ember-2/` untouched.

### The shoulder repair

**The fault** (on the Go, and in `loops/out/cat-calm/cat-calm-h264_qs11x6a0.5625.mp4` at 3.0 s, the
wave held up): a dark gap under the raised paw, between the forearm and the chest, and thin
see-through cracks at the lower left of the body, beside the haunch.

**The causes** (two; found with a software rasteriser over the skinned body that shows the
front-most front-facing surface, as the body's depth trick draws it):
1. **The cracks were bridges of skin.** In the standing bind pose each front elbow is only about
   0.25 cm from the hind knee behind it, and the two elbows meet the chest's fillet under the
   chest. That is under two cells of the 0.224 cm mesh grid, so the mesh joined them with thin
   bridges whose vertices are skinned to both legs (or to both front legs). Sitting, the bridges are
   tucked away. A raised paw dragged its end of each bridge up with it; the bridge folded over,
   its triangles turned their backs to the viewer, and (front faces only) showed as see-through
   cracks beside the haunch and a streak under the chest.
2. **The gap was the wave's pose.** The paw was held 1.2 cm out to the side with the elbow swung
   out sideways, so the forearm stood away from the chest and the shelf showed through between
   them, rim-lit on both sides: it read as a tear in the body.

**The fix** (only this; the look and all other motion are unchanged):
- `design.ts` `CARVES` + `sdf.ts` (`Field` takes carves: smooth subtraction, 0.06 cm edge) +
  `build.ts` (the body's field uses them; halos do not): an ellipsoid cut out of each elbow-to-knee
  slot (centre (+-0.66, 1.25, 0), radii (0.5, 0.27, 0.2)). The slot is 0.4 cm wide now; bridge
  triangles front to hind 7 + 4 before, 0 after. Cost: under 0.1 cm off the back of each elbow and
  the front of each knee, between the legs.
- `build.ts` `Skinner` (body only): skin that both front legs claim follows the chest (left/right
  bridge triangles 7 before, 0 after).
- `acting.ts` (`T[CH.waveX]` 1.2 -> 0.85, `T[CH.waveZ]` 0.36 -> 0.62) and `pose.ts` (the wave's
  elbow pole: down and a little forward instead of out): the raised forearm stands in front of the
  chest's edge, beside the cheek. Still raised and rocked three times.

**The proof:**
- Rasteriser over the whole wave (11 moments x yaw -25, 0, +25 degrees, 60 px/cm), pixels where the
  front-most surface faces away (folds) or none faces the viewer (holes): before 3,961 + 1,858,
  after 49 + 8 (worst picture 6 + 1 px); at rest 0 both. [measured]
- Page stills at the cat-calm plan's frame 291 (its 3.0 s; `--plan 255,291,1 --still`), views 0,
  24 (centre) and 47, before (top) and after: `loops/out/cat-tap/wave-f291-before-after.png`,
  single crops `wave-f291-{before,after}-{side-v0,centre-v24,side-v47}.png`, quilts
  `wave-f291-{before,after}_qs8x6a0.5625.png`. After: closed in all three views; view 47, the
  outermost, still shows a small smooth-edged gap between forearm and chest (the real space between
  them seen from the side).
- Bench: 57 pass, 0 warn, 0 fail, before and after; every motion figure the same (worst pop 9.12
  rad/s, foot slide 0.03 cm, travel 5.53 s); triangles 14,260 -> 14,228, vertices 7,221 -> 7,219,
  build 68.5 -> 76.3 ms.

### The tap (offline only)

**How to ask for it:** `node loops/make-loop.mjs ... --action tap --page button=1`. The page's
`step({ play: "tap" })` calls `CatHost.playExtra("tap")`, which calls this entry's `playExtra`
(`brain.ts` `ExtraGesture`, `EXTRA_SECONDS`). It is not a contract action, so the living layer,
reflexes and director never see it; the cat reports `idle` throughout. `tapButton()` says where the
button is (root space): 1.0 cm out and 0.1 cm forward of the sitting right paw (the left one if a
wall is near its right), radius 0.4, top 0.16, press 0.05 cm (`TAP` in `acting.ts`). The page's
button (`living-frame/src/scene/tapButton.ts`, `button=1`) reads it and the paw bone each frame.

**Timing** (gesture seconds; 3.6 s in all; new channels `tapL/R/X/Y/Z`, critically damped):

| s | |
|---|---|
| 0.05 to 0.6 | looks down at the button (head 24 degrees down, 16 toward it; eyes down; chest tipped toward it; ears forward) |
| 0.6 to 1.0 | lifts the right paw 0.6 cm, toes hanging, elbow out to the side (clear of the haunch), and carries it out |
| 1.0 to 1.5 | brings it down onto the button's top |
| 1.5 to 2.12 | presses: cap 0.05 cm down (full 1.62 to 1.98); a small dip of the chest; chest light and ember pulse |
| 2.12 to 2.95 | lifts the paw 0.35 cm and puts it back where it sat |
| 2.45 to 3.2 | looks up |
| 3.6 | sitting as before |

Measured in Node (`living-frame/test/tapButton.test.ts`): the paw's sole lands on the button's
centre (under 0.1 mm off), presses about 0.6 s, never below the pushed-down cap, ends within 0.1 mm
of where it sat. Rasteriser over the tap (16 moments x 3 yaws): 0 hole pixels, 250 fold pixels in
all (worst 28 px at 1.2 s, yaw +25), drawn as the surface behind.

## Change after the build: the playful idle was calmed (orchestrator, 27 Nov 2026, about 17:20)

The owner watched the cat on the Go just after the daily routine switched to "lively, playful" (17:00) and said: "Why is moving so much in idle? Almost like it is sped up". The cat's clock was measured at exactly real time, so it was the playful mood itself. In `acting.ts`:
- the playful sway went from 0.8 to 0.3 times a second (`PLAYFUL_SWAY_HZ`), with the spine sway cut from 3.5 to 1.6 degrees, the head roll from 3 to 1.2, and the tail wave from 9 to 6.5;
- the pause between idle moments went from 1.6 to 2.6 s (calm is 3.2), and wiggles and tail swishes went from 45 % of idle moments to 25 %;
- breathing went from 0.30 to 0.26 a second (calm is 0.24); the tail-tip glow pulses less.

Posture, ears, tail lift, eyes and glow of the playful mood are unchanged. Calm, curious, sleepy and wary were not touched. Re-run after the change: type-check clean, 57 pass, 0 warn, 0 fail. Told that a livelier mood at that hour is by design, the owner answered: "It's all good, so long as it was intended behavior." The calmer version stayed in place.

## State
- `npm --prefix character-lab run typecheck`: clean.
- `npm --prefix character-lab run check -- ember`: 57 pass, 0 warn, 0 fail (14,260 triangles,
  3 draws, 32 bones, worst pop 8.9 rad/s per step, foot slide 0.03 cm, worst travel 8.3 s).
- The seven sheets in `captures/ember/` (turnaround, pose, onion-paw_wave, silhouette, walk, path,
  crossing) were made from this code; there are no scratch images left in that folder.
- Looked at on the scene page (`http://localhost:5173/?cat=ember&catSize=7` and `catSize=5`): it
  loads without errors, is cut at the walls in the centre view and in every tile of the inline
  quilt, also with the holder nudged to -3 and +2.

## What changed in the final pass (after "end of pass 4")
- Tail: its ten cones are now joined by a hard union (a soft one swelled the tube at every joint,
  which showed as rings), and the body is polygonised on a grid pitched 48° so the tail's axis is
  a grid axis. From a high camera the tail had visible bands before; it is a plain tube now.
- Manners beside a wall (`Brain.room`, used in `acting.ts`): body leans away from a near wall, the
  wall-side ear lays back instead of out, tail waves shrink with the room beside the tail, nothing
  pulls the rump back at the back spot. Before this, ears and tail glow crossed a wall in the
  sleepy, wary and playful moods and in startle by up to 0.37 cm at 7 cm.
- Routes: the outline circles keep 0.10 cm (7 cm cat) from the walls while turning (was 0.03) and
  a little more from the back panel; paws are not planted within 0.95 cm of the back panel.
- The paw's pitch limit near the floor is eased (it kicked the hind paws once per hop).
- Stronger pools of light on the board. A blink no longer falls on a startle.

## If you carry on
- Nothing has been seen on the real display. The first things to judge there: how see-through the
  body should be (`OPACITY` in `index.ts`, 0.68), the strength of the pools (`POOL_GAIN`, 1.25) and
  of the halo (`HALO_GAIN`), and whether the wall rings read (they are seen nearly edge-on).
- The sitting height is 6.95 cm for a 7 cm target (-0.7 %): the builder scales from a probe pose,
  and the resting cat carries its head a touch lower. Scaling from the settled rest pose would
  make it exact at the price of building twice.
- Ear tips are finer than the mesh grid (tip radius 0.19, cell 0.224): they are a little faceted
  close up. A finer grid does not fit the triangle budget while the body is drawn twice.
- Hide and lie need about 2 cm behind the sitting place; at the back spot the cat steps forward
  before lying down.

## Decisions
- One smooth-unioned surface for the whole cat (no separate leg meshes), bind pose standing with a
  real hind-leg zig-zag, so sitting is mostly a pelvis pitch and no joint bends far from its bind.
- Tail: 10 bones, bind pose straight at 48° up-and-back, quadratic B-spline weights; posed as a
  chain of bends in the cat's frame, eased onto the floor, converted to twist-free rotations. The
  three resting tails share their first six bends; between "down" and "carried" the tail rises
  before it uncurls, so it never swings wide.
- See-through body in ONE draw: the index buffer holds the body twice; the first copy outputs
  premultiplied zero (depth only), the second passes the depth test only where it is nearest. No
  sorting, so no flicker between views. Costs double body triangles.
- Wall clipping: `material.clippingPlanes` are set (the bench reads them) and the shaders discard
  against the same planes through a `uWalls` uniform. Three's clipping chunks are NOT used: three
  writes its per-renderer clipping uniform into a ShaderMaterial's own `uniforms`, so a second
  renderer drawing the same cat (the bench viewer's draw-call measurement does this) left the live
  cat cut in the wrong place.
- Halo is one shell per part (core, tail, four legs) so nothing bridges; pools of light on the
  board are flat quads in the halo draw, flattened in the vertex shader.
- Routes: the standing cat is two circles (head, rump); `limits(heading)` gives where the locator
  may be. A route turns where the whole turn fits, walks nose-first as far as that heading fits,
  then steps-and-turns onto the goal. A turn waits for the step that makes room and a step waits for
  the turn. Rest tail lies toward the open side (mirrors at the right spot); gestures lean away
  from a near wall.
- Resting: the paws go to their sitting places on the last step, then the body settles onto them
  (`gait.anchor`). Lying and hiding use the `low` stance (hind paws shuffle back under the haunch).
- Stretch is the arched-back stretch (no stepping), so it reads at the pose sheet's +1.0 s.

## Scratch tools (not part of the entry; the scratchpad may be cleared)
`/tmp/scratchpad/ember/`:
`run.sh <name>` runs `<name>.dev.ts` under Vitest against the lab (`build`: stats and extents;
`fuzz`: replays the bench's fuzz run and logs pops, floor dips and bounds; `scen`: every travel
scenario with wall / back-panel overshoot, `H=<cm>` for the size; `spots`: gaps to the walls, the
back panel and the glass for every mood and gesture at every spot; `trace`: brain state over a
list of actions). In the Browser pane, `eval(localStorage.__emberHelpers)` and
`eval(localStorage.__emberHelpers2)` on the lab page define `__strip` and `__rows` (contact strips
of the live view with the live loop frozen); they save `captures/ember/tmp-<name>.png`, which must
be deleted afterwards.
