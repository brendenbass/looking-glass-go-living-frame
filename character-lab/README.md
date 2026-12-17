# Character Lab (ghost cat), contract 3: the cat walks

A neutral test bench for code-built versions of one character for the living frame: a small,
softly glowing ghost cat in a dark bookshelf recess. Since contract 3 the cat walks around on four
legs, sits at named spots, and hops through the side walls like a ghost. Every entry is shown,
measured and checked by exactly the same code, with the same seed, the same fuzz sequence, the
same travel scenarios, the same stage, light presets and cameras, and the same capture protocol.

- `npm run dev`: the viewer on http://localhost:5175 (the `lab` configuration in
  `../.claude/launch.json`).
- `npm run check [-- <entry-id> ...]`: the automated checks, in Node without WebGL. Prints one
  table (one column per entry) and writes `reports/<entry-id>.json` and `reports/table.txt`.
  Exit code 1 if anything fails. About 5 s for a contract 3 entry like `_example`.
- `npm test`: the bench's own tests (fixtures in `checks/fixtures/`, never shown as entries).
- `npm run typecheck`, `npm run build`.

Stack: Vite 8.3.8, TypeScript 7.0.2 (strict), three 0.184.0, Vitest 5.1.1, all pinned exactly.
`@types/three` 0.184.0 and `@types/node` 26.6.6. Nothing else.

## The entry contract

The contract is `src/api.ts`; it states every rule the bench enforces, and the limits live there
(`LAB_RULES`, `LIGHT_CAPS`, `STAGE_CM`, `TARGET_HEIGHT_CM`). In short:

- An entry is a folder `entries/<entry-id>/` whose `index.ts` exports `createCat(ctx)` and
  `contractVersion = 3`. Discovery is automatic (a glob over `entries/*/index.ts`).
- Files, imports, source rules and glow rules as before: `.ts` and `.md` only; `three`,
  `three/addons/...` (not `postprocessing/` or `effects/`), `../../src/api`, own folder; no DOM,
  `process`, `Math.random`, `Date`, timers, `fetch`, `eval`, `require`, dynamic `import()`; no
  render passes, renderers, render targets, render hooks, `gl_FragCoord`, or lights other than one
  `PointLight`.
- `ctx`: `targetHeight` (the SITTING height, 7 on the bench, 5 in the second-height run),
  `stage` (`width` 7.45, `height` 13.24, `depth` 8 cm), `random()`, `createCanvas(w, h)`.
- The stage: `root` is the stage origin and never moves. x = 0 is the middle of the window, the
  side walls are x = ±width/2, z = 0 is the glass, the floor runs back to z = −depth, y = 0 is the
  floor. **Left and right in action and spot names are the viewer's: left = −x.** Bone names keep
  the cat's own left and right (`paw_l` is at +x in the bind pose).
- The cat moves inside `root` with its own bones. The `root` bone is its place on the floor (the
  locator): on the floor, upright, its +z the heading, under the middle of the cat.
- Spots (`spotPosition(stage, spot, targetHeight)`): `home` (front of the sitting cat at the glass,
  in the middle), `left`/`right` (root bone 0.32·H from the wall, front at the glass, whole cat
  inside), `back` (front 3.5 cm behind the glass).
- Four legs: bones as before plus `hind_paw_l`, `hind_paw_r`; every paw bone's origin is the middle
  of its sole. The bind pose is the cat standing at the origin; the rest pose (as built) is the cat
  sitting at home.
- 22 actions: the 12 old ones; travels `go_home`, `go_left`, `go_right`, `go_back`; ghost travels
  `enter_left`, `enter_right` (leap out of the wall, land, walk home) and `leave_left`,
  `leave_right` (turn, crouch, hop through the wall); the resting state `away` (nothing drawn,
  light off); the one-shot `float`. `peek` from away: head and shoulders through the wall, a look,
  then a hop in.
- Walls: the cat crosses a side wall only in the air; what is beyond a wall plane is clipped with
  `Material.clippingPlanes` (the bench enables local clipping); a wall effect (shells marked
  `userData.wallEffect = true`) blooms on the wall plane during each crossing; `crossing()` reports
  side, direction, the point on the wall plane, progress and glow.
- Structure as before: one body `SkinnedMesh` plus marked shells; ≤ 3 draw calls (the wall effect
  included); ≤ 15,000 triangles; skinned geometry indexed, finite, weights normalised.

### Contract 2 entries

A module without `contractVersion` is a contract 2 entry (a cat that sits or hovers on one spot:
`entries/entry-a`, `entries/entry-b`). The bench keeps the whole contract 2 suite (`checks/run2.ts`,
constants in `src/contract2.ts`) and runs it for such entries, so their reports are exactly what
they were before contract 3, plus one info row "contract 2". The viewer shows them on the old
recess with the old framing and the twelve old actions; compare mode can mix a contract 2 and a
contract 3 entry (each half uses its own layout). The walk, path and crossing sheets come out as
"not applicable" for them.

## Adding an entry

1. Create `entries/<entry-id>/index.ts` exporting `createCat` and `contractVersion = 3` (see
   `entries/_example/` for the mechanics only; it is not a design reference).
2. `npm run check -- <entry-id>` until the table shows no FAIL.
3. Open `http://localhost:5175/?entry=<entry-id>`, try both lighting presets (`l`) and walls on and
   off (`k`), make the sheets.

## The checks and what they mean (contract 3)

H is the target height (7 cm; 5 cm in the second-height run). Every entry goes through
`checks/run3.ts` with the same seed (`SEED`), the same fuzz sequence (`checks/sequence.ts`, seed
424242, all 22 actions, 105 events over 120 s, about 40 % less than 0.4 s apart so actions are
interrupted mid-way), the same 74 travel scenarios and the same robustness runs.

How the rules are measured: a `Probe` reads what the cat draws at that moment (an object counts as
drawn when it and its ancestors are visible and a material is visible), skins the body and skinned
shells on the CPU, and reads the locator (`root` bone), `body_1` and the four paw origins in stage
coordinates. A `Watch` applies the rules that hold at every moment to every run (the fuzz run and
every scenario): the locator rule and the hop at every step (240 Hz in the fuzz, 60 Hz in
scenarios), the rest at every 4th (or 2nd) step.

| Check | Limit | Why this limit |
|---|---|---|
| exports, contract version | `createCat`; `contractVersion` 3 (2 = checked by the contract 2 rules; other values fail) | the contract; old entries are reported as such instead of failed |
| files / imports / source / glow / typecheck | as in contract 2 | fairness, no hidden randomness, no screen-space effects |
| factory + interface | every member including `crossing()`; `crossing()` null at rest | the contract |
| one body + marked shells + wall effect | as before, plus at least one shell marked `wallEffect` | every object is redrawn per view; the effect must be identifiable |
| draw calls | ≤ 3 including the wall effect | 3 draws are 135–198 per frame on the display |
| triangles | ≤ 15,000 every draw | the budget |
| ≤ 1 PointLight, indexed, finite, weights, bound | as before | as before |
| required bones / hierarchy | adds `hind_paw_l`, `hind_paw_r`; paws and `tail_1` under `body_1` | the same parts on every entry |
| bind rotations identity | ≤ 1° | additive pose tables |
| bind pose | `root` bone at the origin; paws at y = 0 (standing); left/right sides; hind paws behind front paws; tail behind `body_1`; bbox centred in x | defines facing and the standing height the hop is measured against |
| sitting height | H ± 5 %, floor to the top of the body, as built | `ctx.targetHeight` is the sitting height |
| paws on the floor at rest | every paw origin within 1 % of H of y = 0; lowest point within [−0.3 %, +1 %] of H | grounded: a cat sits on the floor |
| rest at home | front within 4 % of H (2.8 mm) of the glass, root bone x within 4 %, heading within 10° | the face in the display's sharpest plane |
| whole cat inside the stage at rest | inside both walls, in front of the back panel, below the window's top | the window it lives in |
| no pops: Δω, Δv, scale | 20 rad/s (warn 10), 3·H/s, 10/s per 1/240 s step, every bone, visible or not | as before: catches any jump, allows springs; an invisible cat may move fast but not teleport |
| no NaN | every bone matrix finite | — |
| locator | `root` own transform fixed; `root` bone \|y\| ≤ 1 % H, tilt ≤ 1°; `body_1` within 60 % of H of it; \|x\| ≤ w/2 + 1.5·H; z in [−depth − 0.5·H, 0.5·H]; home again after `go_home` | replaces "body_1 near the y axis": the cat moves, but stays over its locator and near the stage, and nothing drifts |
| body never below the floor | lowest point ≥ −0.3 % of H, sampled at 60 Hz in every run | the floor is solid |
| settled grounded | in idle settled (resting reported and the locator still for 1.5 s): every paw within 1 % of H; curl_sleep/hide settled: lowest point within 1 % | "at rest and in idle its paws touch the floor"; lead-ins (getting up, hopping in) are excluded by the stillness rule |
| idle never still | every 1 s window some bone turns ≥ 0.1° | mostly still, never frozen |
| 30 s idle at home | paws grounded, not below the floor, front and root bone stay at home | idle must not creep |
| travels arrive | 74 runs: 8 travels × 9 starts (home, left, right, back, away left, away right, asleep, walking, mid-crossing) plus a leave and an enter with the holder translated; at the end: right spot (root x and front z within 4 % H), facing within 10°, paws grounded, whole cat inside; `leave_*` end away and beyond the right wall | every travel from anywhere ends where it should; the translated holder proves the clipping planes follow `root.matrixWorld` |
| travel time | ≤ 10 s from `play` to the end state | the worst case is "mid-hop out, then back in through the same wall and across to the far spot"; a 6–10 cm/s walk needs about 8 s for it |
| spots home/left/right/back | every arrival at that spot, as above | home: face at the glass; side spots and back: the whole cat fits |
| interrupt a travel | `currentAction()` reports the new action at once; the cat moves at most 60 % of H further; a travel interrupting a travel arrives at the new spot | "the cat stops where it is and plays it" |
| interrupted crossing | `leave_left` interrupted by `idle` when the body first reaches the wall, when the root bone is at the plane, just through: within 3 s the body straddles no wall, and it ends settled inside | never rests straddling a wall |
| feet | during travels, a drawn paw whose origin is at most 1 % of H high moves at most 2 % of H (1.4 mm) from where it touched down | planted paws do not skate; 2 % allows float and IK error, a sliding paw moves centimetres |
| rests inside | resting and still for 1.5 s: everything drawn (wall effect excluded) inside both walls and in front of the back panel | never rests straddling a wall |
| away | nothing drawn (zero draw calls) and the light off whenever `away` is reported | invisible and free: no draw calls in 66 views |
| clipping | every drawn vertex more than 0.2 % of H beyond a wall must be clipped by its material's planes (wall effect exempt) | nothing beyond a wall is drawn, with or without a wall in the backdrop; vertex sampling covers skinned and rigid shells and sprites |
| hop | whenever the root bone passes a wall plane while the cat is drawn: all paws above 1 % of H, body's lowest point ≥ 8 % of H, `body_1` ≥ bind height + 5 % of H, `crossing()` non-null with the right side | the owner: hop up through the wall, airborne, never walk through it |
| paws off the wall planes | no drawn paw planted within 6 % of H (4 mm) of a wall plane | a paw on the plane would be cut in half by the clipping |
| wall effect | during each crossing (the contiguous time the body straddles that plane around the hop) the effect is drawn; its centre within 10 % of H of the plane; drawn only from 1 s before to 2 s after a crossing | the owner: a visible effect where it passes, not a stray glow |
| crossing() | non-null during every crossing; when non-null: side and direction valid, point on the wall plane (±3 % of H) on that side, progress and glow in [0, 1]; null while away | so a host can react on its own wall surface |
| second height (5 cm) | structure and skeleton; sitting height, ground, home, inside; go_left/right/back/home, leave and enter: arrive, fit, crossings ok | "size is a parameter": every length must follow from `ctx.targetHeight` and the stage |
| 0.5 s steps | finite; every bone except the locator within 2·H of its bind offset; locator in its allowed area; body in the stage box | throttled tabs |
| zero dt | after `play` (four actions incl. travels), `setMood`, `setLookTarget`: nothing moves | goals only |
| 10,000 steps | no NaN, no new objects or resources, heap < 3 MB, home after `go_home` | leaks, drift |
| deterministic + independent | bit-identical poses, actions and `crossing()` over 30 s of the fuzz; nothing shared (three's shared sprite quad excepted) | reproducible captures |
| dispose() | every owned geometry, material, texture | GPU leaks |

Recorded without pass or fail: bones, triangles, vertices, draw calls, textures, materials, the
light, factory time, update cost, rest height/front/width/depth, idle stillness, worst travel time
per travel, walking speed (locator speed with at least two paws planted), foot slide and contacts,
hops checked, samples beyond a wall, wall-effect samples, widest and deepest extents, heap growth,
source lines.

## Light caps

Unchanged: intensity ≤ 6 cd, range ≤ 15 cm, decay 2, no shadows (reasons as before: a 6 cd light
2.5 cm above the board stays below the lit stage's own level and stops at the recess).

## The viewer

Two stage layouts, chosen per cat by its contract:
- contract 3 (`set3`): book-cover side walls at x = ±3.725, the floor from a small lip in front of
  the glass back to the back panel at z = −8, a faint line on the floor at the glass, faint crosses
  at the four spots (where the front of the sitting cat belongs). Walls can be switched off
  (`k`, `walls=off`): the scene also has backdrops without walls; thin lines then mark the planes.
  The contact shadow follows the root bone, hides while the cat draws nothing, and is clipped at
  the walls.
- contract 2 (`set`): the old recess, unchanged.

The renderer enables local clipping (`configureRenderer`). Framing: contract 3 frames the whole
stage (`FRAMING_V3`, centre (0, 4, −3), 9.8 × 10.4 cm); contract 2 keeps the old box.

URL parameters: `entry`, `compare=<a>,<b>`, `view`, `lights=on|off`, `walls=on|off`,
`turntable=1`, `action`, `mood`, `ui=0`, `capture=<kinds>|all`, `save=1`, `download=1`.

Keys: `1`–`6` cameras, `0` turntable, `l` lights, `k` walls, `q w e r t y u i o p a s` the twelve
old actions, arrows `←` go_left, `→` go_right, `↓` go_home, `↑` go_back, `⇧←`/`⇧→` leave_left/
leave_right, `[`/`]` enter_left/enter_right, `m` away, `n` float, `z x c v b` moods, `space`/`esc`
release the look target, `h` hide the panel. Contract 2 cats ignore the new actions. The stats panel
shows per cat: contract, action, root bone position, `crossing()`, triangles, measured draw calls,
bones, textures.

## The sheets

Rendered by a dedicated renderer at pixel ratio 1 from fresh instances seeded with `SEED`, stepped
at exactly 1/60 s, look target `null`; repeat runs are byte-identical.

| Sheet | Content |
|---|---|
| `turnaround` | rest pose (contract 3: as built, sitting at home; contract 2: bind pose), six views, lights on and off |
| `pose` | every action of the entry's contract at its key moment × four views × both lightings (22 rows for contract 3) |
| `onion` | one action, 12 frames every 0.1 s plus an overlay |
| `silhouette` | rest + every action × four views, from the rendered alpha |
| `walk` (contract 3) | two onion-skin strips of 24 frames every 0.125 s: `go_right` from the left spot seen from the front camera (the gait in profile), `go_home` from the back spot (walking toward the viewer), each with an overlay where planted paws stay sharp |
| `path` (contract 3) | top-down plot of `go_left → go_back → go_right → go_home → leave_right → enter_left`: locator path, heading ticks, a dot per paw touch-down (a sliding paw would smear), the spots and walls, a table of times and worst slide |
| `crossing` (contract 3) | five rows of 32 frames with an overlay each: `leave_left` from home (walls on, lights on; walls off, lights off), `enter_left` from away (both), `peek` from away (walls off); each frame is labelled with `crossing()` direction and progress |

Pose protocol: contract 2 exactly as before (`POSE_PROTOCOL_V2`); contract 3 adds go_home (after
go_left 6 s, +1.2 s), go_left/right +1.4 s, go_back +1.6 s, leave_* +2.0 s, enter_* (after
leave_* 6 s, +1.0 s), away +6 s (should be empty), float +1.0 s.

How to produce them: panel buttons (tick "save" to write `captures/<entry>/<kind>.png`), the URL
`?capture=all&entry=<id>&save=1` (all = every sheet of the entry's contract), or `window.__lab`:
`captureAll`, `turnaround`, `poseSheet`, `onionSkin`, `silhouettes`, `walkSheet`, `pathSheet`,
`crossingSheet`, plus the live controls (`play`, `setMood`, `setView`, `setLighting`, `setWalls`,
`setLookTarget`, `step(seconds)`, `snapshot`, `state()` which includes each cat's contract,
locator and `crossing()`).

## Files

```
src/api.ts             the entry contract (3) and every enforced limit, spotPosition, entryContractVersion
src/contract2.ts       the contract 2 constants used for old entries
src/protocol.ts        seed, lighting, walls, cameras and framing (v2 and v3), pose/onion/walk/path/crossing protocols, sheet sizes
src/registry.ts        entry discovery
src/context.ts         builds the EntryContext (seeded random, canvas factory, stage, target height)
src/light-caps.ts      clamps the cat's PointLight
src/inspect.ts         renderables, draw calls, triangles, resources (a Sprite's shared quad is not owned)
src/random.ts          mulberry32
src/viewer/main.ts     viewer: live, compare (mixed contracts), capture mode, panel, keys
src/viewer/stage.ts    both stage layouts, walls on/off, lighting presets, local clipping
src/viewer/camera.ts   camera presets and framing
src/viewer/cast.ts     an entry's cat in a holder; contract-aware context, shadow and actions
src/viewer/capture.ts  the seven sheets and draw-call measurement
src/viewer/lab-api.ts  window.__lab
checks/entries.check.ts  npm run check
checks/run.ts          dispatch by declared contract
checks/run3.ts         the contract 3 checks (Probe, Watch, scenarios, second height, robustness)
checks/run2.ts         the contract 2 checks, unchanged
checks/common.ts       helpers shared by both
checks/static.ts, metrics.ts, skin.ts, sequence.ts, report.ts, canvas-stub.ts
checks/bench.test.ts   npm test
checks/fixtures/       broken, no-ghost, slide, floaty, lowhop (contract 3 faults), contract2 (the old example), bad-source, no-cat
entries/_example/      the plain contract 3 reference cat (not a design reference)
```
