# entry-b report: "Ember", a ghost cat

(Saved by the orchestrator from the worker's final message: the worker's own write of this file was refused by the harness, so it returned the text instead. The text below is the worker's, unedited.)

Two workers built this entry. The first wrote the spec and all the code up to the middle of pass 6 and was stopped; the second (this report's author) finished it from the first worker's `HANDOFF.md`. Wherever this report describes the first worker's passes, that handoff note is the only source.

## The design

"Ember": a small sitting cat made of dark sea-glass (`#0a2229`), drawn by a pale mint rim and a soft two-layer halo that cools from mint to blue as it leaves the body. Two oversized moon-gold eyes with vertical slit pupils are the brightest thing on it. A J-hooked tail on its left glows brighter toward the hooked end, a small steady light sits inside the chest, and instead of hind legs the haunch tapers into a short wisp, so it hovers half a centimetre above the board.

SPEC highlights:
- Head 42 % of the height, eyes 1.00 × 1.22 cm each (28 % of the face width each), eye line below the head's midpoint, ears 1.7 cm tall and chunky, cheek tufts, tail 5.2 cm and never thinner than 6.8 mm.
- Everything is signed-distance primitives polygonised once at build time into one closed body surface plus two leg surfaces; skin weights come from the same primitives.
- Two draw calls: the opaque body (unlit shader, face painted in the head's bind space, Fresnel rim, chest light found from the view ray) and one additive back-face halo mesh made of offset shells. One point light for the shelf board. No textures, nothing in screen space.
- 16 bones: the required ones plus `tail_5`, `tail_6`, `wisp_1`, `wisp_2`.
- Motion: pose targets summed from layers (resting posture, mood, gesture, idle events, breathing, look target, follow-through), every channel through a 40 ms lag and a closed-form damped spring; loose parts are under-damped and slower down each chain.
- Four rest-pose asymmetries: cocked right ear, tail left and wisp right, catchlights on one side, a 2.5° head roll in idle.

Files in `entries/entry-b/`: `SPEC.md`, `design.ts` (every proportion), `sdf.ts` (fields and the polygoniser), `build.ts` (skeleton, surfaces, weights, tints), `materials.ts` (the two shaders and the palette), `springs.ts`, `motion.ts` (state machine and all poses), `index.ts` (the instance), `HANDOFF.md` (closing note).

## Final check and measured numbers

`npm --prefix character-lab run check -- entry-b`: **36 pass, 0 warn, 0 fail.** There is no WARN to explain.

| Measure | Value |
|---|---|
| Triangles (every draw) | 13,704 of 15,000 (body 6,548, halo 7,156) |
| Vertices | 6,867 |
| Draw calls | 2 of 3 |
| Bones | 16 |
| Textures, canvases | 0, 0 |
| Worst pop, rotation | 1.51 rad/s per step (`ear_r` at 3.06 s; limit 20, warn 10) |
| Worst pop, translation | 0.08 heights/s per step (`body_1`; limit 3) |
| Idle stillness (fastest bone, 30 s average) | 6.08 °/s; least motion in any 1 s window 1.41° |
| Lowest point in the whole fuzz run | 0.070 cm above the board |
| Hover in idle | 0.450 to 0.559 cm |
| Rest size | 7.00 cm tall, 5.09 wide, 4.57 deep; x within ±3.10 cm; bbox centre 0.55 cm off axis |
| Widest and tallest moment in motion | 3.85 cm from the axis, 7.71 cm |
| Point light | asks 5.20 cd at rest, never more than 5.90 (cap 6), range 14 cm |
| Build time, update cost | about 62 ms per instance, 3.6 µs per update |

## Pass by pass

Correction rounds used: spec 0, blockout 2, form 2, glow 3, eyes 3, motion 3 (limit 3 each).

**Pass 1, spec.** First worker. The handoff records only that it was finished. The second worker rewrote `SPEC.md` at the end so that it matches the code.

**Pass 2, blockout.** First worker, 2 correction rounds, closed. The handoff does not record what the sheets showed or what was fixed.

**Pass 3, form.** Round 1, first worker: the handoff records that ear, tail, haunch, leg and cheek numbers changed and that a triangle-winding fix went into `sdf.ts`, without saying what the sheets showed. Round 2, second worker: the turnaround (front and back tiles) showed the cheek tufts as points about 2 mm across, at the limit of what is visible and smaller than the spec's identity feature promised. Fix: larger tufts (reach 0.5 cm, `CHEEK_FROM/TO/R`). Kept: the head outline reads more feline from the front and the back. One round left unused; nothing on the sheets asked for it.

**Pass 4, glow.** Round 1, first worker: the handoff lists a darker glass core, a sharper rim, a dimmer tail and a changed light colour and position. Round 2, second worker: the fresh turnaround showed bright specks and dark smudges in the halo between tail and body (front, back and three-quarter-right tiles) and a blue shard on the haunch in the side tile, larger in `startle` (side). A count on the outer shell found 52 triangles facing well away from their normals, 7 folded edges and 2 non-manifold edges where the tail's glow pinches into the body's. Fix: a "shell" mode in the polygoniser (no projection where the field has no clear gradient, the net's own winding, normals from the triangles, a per-vertex quality that fades the layer where it pinches). Kept: folds 7 → 0 and the specks and the shard are gone. Round 3: `wake` (side and front tiles) still showed thin blue shards across the head and a bright streak by the tail, from glow triangles that bridge the tail to the head and stretch when the tail wraps forward. Fixes: the wide outer shell is now built separately for the tail and for the rest, and the tail's ember tint is a trace along the tail and bright only on the hooked end (it had washed the whole tail pale). Kept: no shards in any pose tile, and the tail reads as the body's material with a glowing end. Closed.

**Pass 5, eyes.** Round 1, first worker: nothing recorded in the handoff. Round 2, second worker: while bringing the spec up to date I found that `index.ts` converted the eye width with a sum where a vector length is meant, so the eyes rendered 0.76 cm wide, not the spec's 1.00 cm. Fix: `Math.hypot`. Kept: eyes a third larger, stronger in every pose tile and in both three-quarter turnaround tiles. Side effect seen in the rest-pose front tile: the slightly lowered lid, tilted with the eye, read as a frown. Round 3: a resting lid slant (`LID_LEVEL`) that lays the lid level; wary's slant raised by the same amount so wary still looks narrowed. Kept: the rest face is soft again, and the five moods are clearly different on live snapshots. Closed. Checked on stills: gaze toward six targets (left, right, up, down, behind, straight above), with nothing flipping; blinks measured at 0.22 s (quick, lid past 90 % for 3 frames) and 0.75 s (slow).

**Pass 6, motion.** Round 1, first worker: idle events spaced further apart and made smaller, and the tail lift in `startle` and `stretch` spread over three bones. Verified by the second worker and kept: idle stillness went from 7.50 to 6.08 °/s with the worst pop unchanged. Round 2: the pose sheet showed the tail lying flat beside the body in `stretch` and flaring out sideways in `startle`. The tail leaves the hips sideways, so pitching its root cannot raise it. Fix: lift with roll in `startle`, `stretch` and `lean_in`. Kept: the stretch now has the tail arcing up over the raised hips. Round 3: in the front tiles the lifted tail had slipped behind the head. Fix: the same three tail poses retuned to stand beside the head. Kept. Closed. Also looked at: onion strips for seven actions (anticipation dips are there, nothing snaps), sampled bone curves for `startle`, `look_around` and `head_tilt` (ears and tail lag and settle after the body), and 100 s of idle (one small event every 4 to 8 s, body and head under 1 °/s between them).

## Rubric on the final sheets

- **Silhouette: yes.** Rest row of the silhouette sheet: ears, round head and hooked tail read as a cat from the front, three-quarter right and side; three-quarter left has ears and head only. Actions are distinct except `idle` against `acknowledge`, which differ in ears, head tilt, eyes and glow more than in outline.
- **Eyes: yes.** They are the first thing seen in every turnaround tile that shows the face, lit and dark, and they stay on the skull in both three-quarter tiles because they are painted in the head's own space.
- **Glow: mostly.** Subtle with the lights on and clearly present with them off (turnaround, both halves); no hard edges, specks or seams left. The glow does reach the board, but weakly: a dim teal pool in the lights-off tiles and only a faint tint with the lights on.
- **Form: yes.** No floating parts in any pose tile; the legs pivot inside the chest and the tail and ears are one surface with the body.
- **Appeal: yes.** Big simple shapes, four asymmetries, smallest regular feature 1.9 mm.
- **Motion: yes, judged from stills and curves** (see "could not verify").
- **Checks: yes.** No FAIL, no WARN.

## Still weak

- From three-quarter left the tail is hidden behind the body at rest. It sits on the cat's left, and the rest pose is already 0.55 cm off centre (limit 0.70), so it cannot move further out.
- The glow on the shelf board is faint. The light already asks 5.2 of the 6 cd cap; a teal light on brown wood reflects little.
- In the bench's fuzz run the widest moment is 3.85 cm from the axis, 1.3 mm past the window's half-width of 3.725: the tail swinging round in some mix of mood and action. Single actions started from idle stayed within 3.65 cm in my sampling. The bench records this, it does not check it.
- `startle` at the sheet's key moment (0.25 s) shows the tail only part of the way up, because it follows the body; from the front the raised tail stands close against the body's side.
- The curl-sleep tail shows faint ring creases at its bends, and the forelegs lie straight like two pegs in `curl_sleep` and `hide`.
- The front legs are plain tubes with mitten paws.
- From the side the two ears overlap into one spike and the muzzle is small.
- The body is opaque. "Slightly translucent" is suggested by the glass shading, the rim and the light inside the chest, not by real transparency.
- The needle pupil in `wary` and `startle` is 1.6 mm wide, close to the visibility floor.
- Building an instance takes about 62 ms (the surfaces are polygonised at creation).

## Could not verify

- Anything on the real display: the 45 to 66 views, the 54 degree cone, the view from 3 m, and the frame cost on the fanless laptop. Only the bench's six cameras and its counts were available.
- Motion in real time. The Browser pane was hidden, so motion was judged from the pose sheet, onion strips, live snapshots and sampled bone curves, not by watching it play.
- Every mood combined with every action by eye; only their extents were sampled.
- How interruptions look. The fuzz check says nothing pops; I did not look at interrupted actions.
- What the first worker's sheets showed in passes 2 to 5; the handoff does not say.

## Notes on the bench

Nothing in the bench looked wrong and nothing was worked around. Two observations: the window fit is checked at rest only, so an entry can pass while its tail leaves the window in motion (as this one does by 1.3 mm in the fuzz run); and the `startle` key moment at 0.25 s catches under-damped parts in mid follow-through, which makes a spring-driven tail look less finished than it is.

The four sheets in `character-lab/captures/entry-b/` were captured from the final code. Review snapshots and extra onion strips I made along the way were deleted from that folder, and my Browser tab is closed. Per-round copies of the sources and sheets are in `/tmp/scratchpad/entry-b/` (`r0-handoff` through `r8-eyes3`).
