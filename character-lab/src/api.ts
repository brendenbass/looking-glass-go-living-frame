/**
 * Character Lab: the entry contract (contract version 3, "the cat walks").
 *
 * This file is the whole interface between the bench and an entry. Everything the bench enforces
 * is written here, in comments and in `LAB_RULES` / `LIGHT_CAPS` / `STAGE_CM`, so an entry author
 * never needs to read the bench's code. The checks (`checks/`) and the viewer (`src/viewer/`) take
 * their limits from this file; if a number changes, it changes here.
 *
 * THE CHARACTER
 * A single small "ghost cat": a softly glowing, slightly translucent cat spirit living in a dark
 * bookshelf recess. A bold silhouette, oversized high-contrast glowing eyes and rim light beat fine
 * detail. It walks around on four legs like a cat: it sits, gets up, walks to a place, turns to face
 * the viewer and sits again. Because it is a ghost it can also do what real cats cannot: hop up and
 * through a side wall and be gone (with a glow blooming on the wall where it passes), leap back out
 * of a wall and land, float a little off the floor. It is mostly still, then does one small
 * deliberate thing. Reactions mirror the person.
 *
 * WHAT CHANGED FROM CONTRACT 2 (a cat that sat or hovered on one spot)
 * - `root` is now the stage origin and the cat moves inside it, through its own bones (STAGE).
 * - Four legs, grounded: paws on the floor at rest and in idle; the 0-2 cm hover band is gone
 *   (GROUND). Two more required bones: `hind_paw_l`, `hind_paw_r`. Every paw bone's origin is the
 *   middle of its sole. The `root` BONE is the cat's place on the floor (LOCATOR).
 * - `ctx.targetHeight` is the SITTING height (floor to ear tips, sitting at rest), and every length
 *   must follow from it and from `ctx.stage` (SIZE).
 * - New actions: four travels, four ghost travels, the `away` resting state, the `float` one-shot.
 * - Walls: the cat crosses a side wall only by hopping through it, airborne, with its own effect on
 *   the wall plane; anything beyond a side wall is not drawn; `crossing()` says where and when
 *   (WALLS).
 * - Entries declare `export const contractVersion = 3`. A module without it is a contract 2 entry;
 *   the bench still shows it and checks it by the contract 2 rules (see `src/contract2.ts`).
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * LEFT AND RIGHT  (read this twice)
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 *   In ACTION and SPOT names, "left" and "right" are the VIEWER'S left and right:
 *     left  = −x  (`go_left`, `leave_left`, `enter_left`, the `left` spot, the left wall x = −w/2)
 *     right = +x  (`go_right`, `leave_right`, `enter_right`, the `right` spot, the right wall x = +w/2)
 *   In BONE names, `_l` and `_r` are the CAT'S OWN left and right, as in contract 2. The cat faces
 *   the viewer (+z) in its bind pose, so its own left side is at +x there: `paw_l`, `ear_l`,
 *   `hind_paw_l` sit at +x in the bind pose, which is the viewer's RIGHT.
 *   So `go_left` walks toward −x, and when the cat then sits facing the viewer, its `paw_l` is the
 *   paw nearer the centre of the window.
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * WHERE AN ENTRY LIVES
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * - Folder `entries/<entry-id>/` (`<entry-id>` matches /^[a-z0-9][a-z0-9_-]*$/; `_example` is the
 *   bench's own). `index.ts` must export `createCat(ctx)` and `contractVersion = 3`. Entries are
 *   discovered automatically (a glob over `entries/<id>/index.ts`); there is nothing to register.
 * - Every file is inside the entry's folder. Allowed: `.ts` source and `.md` notes. No images,
 *   models, JSON or other assets: everything is built in code.
 * - Imports allowed: `three`, `three/addons/...` (same pinned package, three@0.184.0) except
 *   `three/addons/postprocessing/...` and `three/addons/effects/...`; this file (`../../src/api`);
 *   relative imports that stay inside the folder.
 * - Source rules (checked statically, comments excluded): no `document`, `window`, `globalThis`,
 *   `process`, `Math.random`, `Date.now`, `new Date`, `performance.now`, timers, `fetch`, `eval`,
 *   `new Function`, `require(`, dynamic `import(`, workers or sockets. Use `ctx.random`,
 *   `ctx.createCanvas` and the time passed to `update`.
 * - Glow rules (see GLOW): no post-processing or screen-space code. Statically rejected:
 *   `EffectComposer`, `RenderPass`, `ShaderPass`, `UnrealBloomPass`, `OutlinePass`, `OutlineEffect`,
 *   `WebGLRenderer`, `WebGLRenderTarget`, `setRenderTarget`, `readPixels`, `onBeforeRender`,
 *   `onAfterRender`, `gl_FragCoord`, and any light class other than `PointLight`.
 * - The entry must type-check under the bench's strict `tsconfig.json` with no ambient Node types.
 *   Use `import type { ... }` for type-only imports.
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * STAGE
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * - Units are centimetres, y is up. `root` is the stage's origin and never moves: x = 0 is the middle
 *   of the window, z = 0 is the glass (the display's sharpest plane), y = 0 is the floor (the shelf
 *   board). The viewer is at +z; "facing the viewer" means facing +z.
 * - The entry gets the stage in `ctx.stage` (`StageInfo`): the side walls are the planes
 *   x = ±stage.width / 2 (±3.725 cm on the Go), the floor runs from z = 0 back to z = −stage.depth
 *   (8 cm in the scene), the window is stage.height tall. Read the numbers from `ctx.stage`, never
 *   from `STAGE_CM` (a host may pass another stage).
 * - The entry moves the cat inside `root`, through its own bones; it never changes `root`'s own
 *   position, rotation or scale. A host may translate (never rotate or scale) a parent of `root`
 *   by a small amount, for tuning (the bench's checks do so in one run). So anything an entry
 *   computes in world space (clipping planes, a look target) must go through `root.matrixWorld`;
 *   calling `root.updateWorldMatrix(true, false)` at the start of `update` is allowed.
 * - The bench owns the room: a dark recess with walls at ±stage.width / 2 and a back panel at
 *   −stage.depth (walls can be switched off: the scene also has backdrops without walls), a fixed
 *   dim light rig, a second preset "lights off" (only the cat's own glow), the camera, Neutral tone
 *   mapping at exposure 1, sRGB output, `WebGLRenderer` with `localClippingEnabled = true` (so
 *   `Material.clippingPlanes` work). The scene is drawn once per view (45–66 views).
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * SPOTS
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * Named places on the floor, computed by `spotPosition(stage, spot, targetHeight)` below. "The cat
 * sits at a spot" means: it sits facing the viewer (heading within `facingToleranceDeg` of +z), its
 * `root` bone is at x = spot.x, and the frontmost point of its body is at z = spot.z, each within
 * `spotTolerance` (a fraction of the target height).
 * - `home`  (0, 0): the middle, face at the glass, the sharpest place. Where the cat starts.
 * - `left`, `right`: toward the left (−x) and right (+x) walls, front at the glass. The root bone is
 *   `sideSpotClearance` × targetHeight from the wall, and the whole cat must be inside the window
 *   when it sits there: so an entry must keep its sitting half-width (tail included) under that.
 * - `back`  (0, −min(3.5, 0.45 × depth)): the middle, front 3.5 cm behind the glass (further back is
 *   too blurry on this display). The whole cat must be in front of the back panel there.
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * GLOW
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * - Glow comes from materials and geometry only: emissive colour, additive shells, Fresnel-style
 *   rim terms in the material (view-direction based is fine), soft sprites placed in world space.
 *   No post-processing and nothing computed in screen space (no bloom pass, no screen-space
 *   outlines, no `gl_FragCoord`): such effects shimmer between the display's views.
 * - Additive or opaque blending is preferred. If you use alpha blending, the cat must still look
 *   right from every preset camera (the turnaround sheet shows all six, lit and in the dark).
 * - At most one `PointLight` may be parented to the cat, so its glow falls on the shelf. The bench
 *   clamps it every frame to `LIGHT_CAPS` (intensity, range, decay, no shadows). No other lights.
 *   When the cat is `away` the light is off (intensity 0, or not visible).
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * WHAT THE CAT MUST BE (checked by `npm run check`)
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * Structure (unchanged from contract 2)
 * - Under `root`: exactly one body `SkinnedMesh` bound to `instance.skeleton`, plus optional shells
 *   (glow or outline) marked `userData.shell = true`: a `SkinnedMesh` bound to the same skeleton, a
 *   `Mesh`, a `Sprite` or `Points` (parent rigid ones to a bone so they follow). Eyes and face are
 *   part of these. Nothing else renderable; no cameras; at most one `PointLight`.
 * - The wall effect (WALLS) is one or more shells also marked `userData.wallEffect = true`; at least
 *   one is required.
 * - Draw calls for the whole cat, counted the way `WebGLRenderer` issues them, at most 3, the wall
 *   effect included: one per object, or one per geometry group when the material is an array; a
 *   transparent `DoubleSide` material (without `forceSinglePass`) counts twice.
 * - Triangles at most 15,000, summed over every draw (a shell reusing the body geometry counts
 *   again; a sprite counts 2).
 * - Skinned geometry: indexed, finite, `skinIndex`/`skinWeight` present, weights non-negative and
 *   summing to 1 (±0.001), every vertex bound to a valid bone with a non-zero weight.
 *
 * Skeleton (names on `Bone.name`, snake_case)
 * - Required: `root`; a body chain `body_1`, `body_2` [, `body_3` ...] (body_1 is the hips end);
 *   `head`; `ear_l`, `ear_r`; a tail chain `tail_1` ... `tail_4` [, `tail_5` ...]; front paws
 *   `paw_l`, `paw_r`; hind paws `hind_paw_l`, `hind_paw_r`. More bones (leg segments, a neck, toes)
 *   are allowed under any other names; the count is recorded.
 * - Hierarchy (descends = child, grandchild, ...): every required bone descends from the `root`
 *   bone; `body_{n+1}` and `tail_{n+1}` are direct children of `body_n` / `tail_n`; `head`, the
 *   four paws and `tail_1` descend from `body_1`; the ears descend from `head`. All skeleton bones
 *   live inside the `root` subtree; names are unique.
 * - Paw bones: each paw bone's ORIGIN is the middle of that paw's sole, the point that touches the
 *   floor. A planted paw has its origin at y = 0. (The checks measure grounding and foot sliding
 *   from these four points.)
 * - Bind pose (stored in `skeleton.boneInverses`, recorded with `root` at the origin): the cat
 *   STANDING on all four paws (every paw origin at y = 0 within `groundTolerance`; this defines
 *   its standing height); every bone's local rotation within 1° of identity; the `root` bone at
 *   the origin; facing +z: `ear_l`, `paw_l`, `hind_paw_l` at +x, the `_r` ones at −x, the hind paws
 *   behind (−z of) the front paws, the last tail bone behind `body_1`; the body's bounding box
 *   centred on x = 0 (±10 % of the height). The bind pose is not the rest pose (the cat rests
 *   sitting).
 *
 * LOCATOR: the `root` bone is the cat's place on the floor
 * - Its world position is where the cat is (its x is what a spot's x refers to); it stays on the
 *   floor (|y| ≤ `groundTolerance`) and upright (rotated only about y, tilt ≤ 1°); its local +z
 *   axis is the cat's heading. Put it under the middle of the cat (between the four paws).
 * - The cat stays over it: `body_1` is within `bodyNearLocator` × height of it horizontally, always.
 * - It stays near the stage: |x| ≤ width / 2 + `offStageAllowance` × height (room to stand fully
 *   outside a wall while away), −depth − 0.5 × height ≤ z ≤ 0.5 × height.
 * - Lifting the cat (a float, a leap) is done with `body_1` and the legs, never with the locator.
 *
 * SIZE AND REST
 * - `ctx.targetHeight` (7 cm on the bench) is the sitting height: the highest point of the body
 *   (the ear tips) above the floor while the cat sits at rest. ±5 %. The window is only 7.45 cm wide,
 *   so the owner may ask for a smaller cat: every length in an entry must follow from
 *   `ctx.targetHeight` and `ctx.stage`. The bench also checks the structure and the spots at a
 *   second height (`LAB_RULES.secondHeight`, 5 cm).
 * - The rest pose is the pose the factory leaves the cat in: sitting at `home`, facing the viewer,
 *   paws on the floor, the whole cat inside the stage (inside both walls, in front of the back
 *   panel, below the window's top). The turnaround sheet renders it before any `update`.
 *
 * GROUND
 * - Nothing of the body ever goes below the floor (tolerance `floorTolerance`, 0.3 % of the height).
 * - At rest and in `idle` (after it has settled for `settleSeconds`) all four paw origins are on
 *   the floor (|y| ≤ `groundTolerance`, 1 % of the height). In `curl_sleep` and `hide` (settled) the
 *   cat lies or crouches ON the floor: the body's lowest point is within `groundTolerance`.
 * - The cat may leave the floor only inside actions that say so: `float`, and a leap during a
 *   travel or `startle` if the entry wants one.
 *
 * FEET
 * - While a travel runs, a paw whose origin is on the floor (y ≤ `plantHeight`) does not slide:
 *   during one continuous contact its origin moves at most `maxFootSlide` × height horizontally
 *   from where it touched down. A real gait plants a paw and lifts it; it does not skate.
 *
 * WALLS
 * - The cat crosses a side wall only by HOPPING through it, never by walking: `leave_*` turns toward
 *   the wall (walking closer first if it is too far for one hop), gathers itself in a visible
 *   crouch, then hops up on an arc and through the wall plane; `enter_*` is the mirror image: it
 *   comes out of the wall in the air, lands with a visible settle, then walks home. Checked: at the
 *   moment the `root` bone passes a wall plane while the cat is drawn, all four paw origins are off
 *   the floor (above `plantHeight`), the body's lowest point is at least `hopClearance` × height
 *   above the floor and `body_1` is at least `hopLift` × height above its bind (standing) height.
 *   No paw is ever planted on the floor within `wallPawBand` × height of a wall plane. (While the
 *   cat draws nothing, its locator may pass a wall plane freely: that is how it gets from one side
 *   to the other while away.)
 * - The part of the cat beyond the wall plane must not be drawn, whether or not the stage shows a
 *   wall there. Do it with `Material.clippingPlanes` on every drawn material (world-space planes
 *   from `root.matrixWorld`: the left wall keeps x ≥ −w/2, normal +x; the right wall keeps
 *   x ≤ +w/2, normal −x). The bench verifies this by testing every drawn vertex that is beyond a
 *   wall against its material's planes, so a shader-only discard cannot be verified and does not
 *   pass. The wall effect is exempt.
 * - The wall effect: something visible ON the wall plane where the cat passes, on the way out and
 *   on the way in (a soft glow or ripple that blooms as it crosses and fades after), built by the
 *   entry (so it works in backdrops without walls), inside the draw, triangle and glow rules.
 *   Shells marked `userData.wallEffect = true`. Checked: drawn whenever the drawn body straddles a
 *   wall plane during `leave_*`, `enter_*` or `peek`; its centre within `wallEffectBand` × height of
 *   the wall plane; drawn only from `wallEffectLeadSeconds` before a crossing (it may start a moment
 *   before the cat appears) to `wallEffectFadeSeconds` after it.
 * - `crossing()` (below) reports where and when a crossing happens, so a host can react on its own
 *   wall surface: non-null from the moment the effect starts until it has faded.
 * - The cat never rests straddling a wall. A resting state that has been reported for
 *   `crossingSettleSeconds` has the cat wholly inside both walls, or `away`.
 * - `away`: nothing of the cat is drawn, the wall effect included (every renderable
 *   `visible = false`, itself or an ancestor, or every material `visible = false`: an invisible cat
 *   must not cost draw calls in 66 views) and its light is off. `leave_*` reports itself until the
 *   effect has faded, then `away`.
 *
 * Motion (fuzzed with one seeded random sequence of actions, moods and look targets)
 * - Steps of 1/240 s. Per bone, per step: the change of local angular velocity at most 20 rad/s,
 *   the change of local translation velocity at most 3 heights per second, the change of scale rate
 *   at most 10 per second. No bone may jump, visible or not: while away the cat may move fast off
 *   stage (to come in through the other wall) but it may not teleport.
 * - Nothing becomes NaN; `root`'s own transform never changes; LOCATOR, GROUND, WALLS hold.
 * - `idle` is never perfectly still: in every 1 s window some bone turns at least 0.1° or moves at
 *   least 0.05 % of the height.
 *
 * Travels
 * - Every travel (and every lead-in: getting up, finishing a crossing, coming back in from away)
 *   finishes within `travelMaxSeconds` from anywhere on the stage, including from `away`,
 *   `curl_sleep` and in the middle of another travel or crossing. A slow cat walk at 7 cm is
 *   roughly 6 to 10 cm/s.
 *
 * Robustness (unchanged)
 * - `update` is called with dt in [0, 0.5] s. A run of 0.5 s steps (a throttled tab) must stay
 *   finite and bounded. A zero dt must change nothing, even right after `play`, `setMood` or
 *   `setLookTarget` (these only set goals; the pose moves inside `update`).
 * - 10,000 steps at 1/60 s: no NaN, no new three.js objects, geometries, materials or textures,
 *   heap growth under 3 MB after GC, no drift (after `go_home` the cat is back at home).
 * - Deterministic: two instances built with the same seed and driven identically produce
 *   bit-identical poses. Instances share no mutable state and no geometry, material or texture.
 * - `dispose()` disposes every geometry, material and texture the cat uses.
 *
 * Recorded without pass or fail: bones, triangles, vertices, draws, materials and their blending,
 * textures and texture pixels, canvases made through `ctx`, the light's requested settings,
 * factory time, update cost, rest extents, travel times, walking speed, foot slide, source lines.
 */

import type { Object3D, Skeleton, Vector3 } from "three";

export const LAB_CONTRACT_VERSION = 3;

/** Target height in centimetres: the SITTING height, floor to ear tips, at rest. */
export const TARGET_HEIGHT_CM = 7;

/**
 * The stage the bench passes in `ctx.stage` (the Looking Glass Go's window and the scene's shelf
 * depth), centimetres. Entries read `ctx.stage`, never this constant.
 */
export const STAGE_CM: StageInfo = Object.freeze({ width: 7.45, height: 13.24, depth: 8 });

/** Contract 2 name for the window; kept so contract 2 code and the scene page keep compiling. */
export const WINDOW_CM = { width: STAGE_CM.width, height: STAGE_CM.height } as const;

/** The stage, centimetres. Walls at x = ±width/2, glass at z = 0, floor from z = 0 to z = −depth. */
export interface StageInfo {
  /** Window width; the side walls are the planes x = ±width / 2. */
  readonly width: number;
  /** Window height above the floor. */
  readonly height: number;
  /** Floor depth behind the glass; the back panel is at z = −depth. */
  readonly depth: number;
}

/** Named places on the floor (see SPOTS). */
export const SPOTS = ["home", "left", "right", "back"] as const;
export type Spot = (typeof SPOTS)[number];

/** How far behind the glass the `back` spot's front is, centimetres (capped at 0.45 × depth). */
export const BACK_SPOT_CM = 3.5;

/**
 * Where a spot is: `x` is where the cat's `root` bone stands, `z` is where the frontmost point of
 * its body is, while it sits there facing the viewer. Left is −x (the viewer's left).
 */
export function spotPosition(stage: StageInfo, spot: Spot, targetHeight: number): { x: number; z: number } {
  const side = Math.max(0, stage.width / 2 - LAB_RULES.sideSpotClearance * targetHeight);
  switch (spot) {
    case "home":
      return { x: 0, z: 0 };
    case "left":
      return { x: -side, z: 0 };
    case "right":
      return { x: side, z: 0 };
    case "back":
      return { x: 0, z: -Math.min(BACK_SPOT_CM, 0.45 * stage.depth) };
  }
}

/**
 * Actions. `play(action)` may be called at any moment, in any state, including in the middle of
 * another action; the change must never pop. LEFT AND RIGHT ARE THE VIEWER'S (left = −x).
 *
 * Resting states (persist until another action):
 * - `idle`        Sits (or stands) where it is, facing the viewer when on a spot. Mostly still:
 *                 breathing, slow blinks, the occasional ear flick or tail-tip curl. Never
 *                 perfectly static. Paws on the floor.
 * - `curl_sleep`  Lies down where it is, curls up and sleeps (breathing continues).
 * - `hide`        Ducks down as if shy, where it is, and stays down.
 * - `away`        Gone: nothing of the cat is drawn and its light is off. Asked for while the cat
 *                 is on stage, it leaves through the nearer side wall first; `currentAction()` then
 *                 reports `leave_left` or `leave_right` until it is gone (so `away` always means
 *                 invisible).
 * One-shots (play once, then return to the resting state they started from; from `curl_sleep`
 * they wake first, from `away` they come in first, and in both cases they end in `idle`):
 * - `look_around`, `acknowledge`, `paw_wave`, `lean_in`, `head_tilt`, `startle`, `stretch`
 *                 as in contract 2.
 * - `float`       Ghost accent: drifts a little off the floor, hangs, settles back on its paws.
 * Transitions (end in `idle`):
 * - `wake`        Wakes from `curl_sleep` (if not asleep: a small stir).
 * - `peek`        Comes back up cautiously from `hide` (if not hiding: a cautious rise). From
 *                 `away`: head and shoulders come in through the wall it left by, it looks, then
 *                 it comes in (hopping, not walking, through the wall) and sits.
 * Travels (end in `idle`, sitting at the spot, facing the viewer):
 * - `go_home`, `go_left`, `go_right`, `go_back`: gets up, turns, walks there with a real gait,
 *                 turns to face the viewer, sits.
 * - `enter_left`, `enter_right`: leaps out of that wall in the air (from wherever it is off stage),
 *                 lands with a settle, walks home, sits. If it is already on stage: the same as
 *                 `go_home`.
 * Ghost exits (end in `away`):
 * - `leave_left`, `leave_right`: turns toward that wall, walks closer if needed, crouches, hops up
 *                 and through the wall on an arc and is gone (see WALLS).
 *
 * Rules that hold for every action:
 * - From `away`, any action other than `away` and `enter_*` first brings the cat back in through
 *   the wall it left by, then plays (`peek` is special, above).
 * - Any action may interrupt a travel: the cat stops where it is and plays it. But the cat never
 *   rests straddling a wall: if it is part-way through one, it finishes the crossing to the nearer
 *   side first (decided by where its `root` bone is), and comes back in if the action needs it.
 * - `currentAction()` reports the action last asked for while it runs, lead-ins included (the
 *   only exception is `away`, above), and the resting state it ended in afterwards.
 */
export const ACTIONS = [
  "idle",
  "look_around",
  "acknowledge",
  "paw_wave",
  "lean_in",
  "head_tilt",
  "startle",
  "stretch",
  "curl_sleep",
  "wake",
  "hide",
  "peek",
  "go_home",
  "go_left",
  "go_right",
  "go_back",
  "leave_left",
  "leave_right",
  "enter_left",
  "enter_right",
  "away",
  "float",
] as const;
export type Action = (typeof ACTIONS)[number];

/** The twelve contract 2 actions (a contract 2 entry only knows these). */
export const CONTRACT2_ACTIONS = ACTIONS.slice(0, 12) as readonly Contract2Action[];
export type Contract2Action =
  | "idle" | "look_around" | "acknowledge" | "paw_wave" | "lean_in" | "head_tilt"
  | "startle" | "stretch" | "curl_sleep" | "wake" | "hide" | "peek";

export const RESTING_ACTIONS = ["idle", "curl_sleep", "hide", "away"] as const satisfies readonly Action[];
export const ONE_SHOT_ACTIONS = ["look_around", "acknowledge", "paw_wave", "lean_in", "head_tilt", "startle", "stretch", "float"] as const satisfies readonly Action[];
export const TRANSITION_ACTIONS = ["wake", "peek"] as const satisfies readonly Action[];
/** Travels that end sitting at a spot (`idle`). */
export const TRAVEL_ACTIONS = ["go_home", "go_left", "go_right", "go_back", "enter_left", "enter_right"] as const satisfies readonly Action[];
/** Travels that end `away`. */
export const EXIT_ACTIONS = ["leave_left", "leave_right"] as const satisfies readonly Action[];

export type ActionKind = "resting" | "one_shot" | "transition" | "travel" | "exit";

export function actionKind(action: Action): ActionKind {
  if ((RESTING_ACTIONS as readonly string[]).includes(action)) return "resting";
  if ((ONE_SHOT_ACTIONS as readonly string[]).includes(action)) return "one_shot";
  if ((TRANSITION_ACTIONS as readonly string[]).includes(action)) return "transition";
  if ((EXIT_ACTIONS as readonly string[]).includes(action)) return "exit";
  return "travel";
}

/** The spot a travel ends at (`enter_*` go home), or null for other actions. */
export function travelSpot(action: Action): Spot | null {
  switch (action) {
    case "go_home":
    case "enter_left":
    case "enter_right":
      return "home";
    case "go_left":
      return "left";
    case "go_right":
      return "right";
    case "go_back":
      return "back";
    default:
      return null;
  }
}

/** Moods. `setMood` may be called at any time; it colours face, glow and posture. */
export const MOODS = ["calm", "curious", "playful", "sleepy", "wary"] as const;
export type Mood = (typeof MOODS)[number];

/** Required bones. Chains continue as `body_3`, `tail_5`, ... */
export const REQUIRED_BONES = [
  "root",
  "body_1",
  "body_2",
  "head",
  "ear_l",
  "ear_r",
  "tail_1",
  "tail_2",
  "tail_3",
  "tail_4",
  "paw_l",
  "paw_r",
  "hind_paw_l",
  "hind_paw_r",
] as const;

/** The four paw bones (origins = middle of the sole). */
export const PAW_BONES = ["paw_l", "paw_r", "hind_paw_l", "hind_paw_r"] as const;

/**
 * Caps the bench applies to the cat's `PointLight` every frame (in the viewer and every capture):
 * intensity in candela (three's physical units, with our centimetre world units), range =
 * `PointLight.distance` in cm (0, "infinite", is clamped to the cap), decay forced to 2, shadows off.
 */
export const LIGHT_CAPS = {
  maxIntensity: 6,
  maxDistance: 15,
  decay: 2,
  castShadow: false,
} as const;

/** Everything the bench gives an entry. An entry must not create these things itself. */
export interface EntryContext {
  /** Sitting height in centimetres (7 on the bench; the checks also use 5). */
  readonly targetHeight: number;
  /** The stage: walls, glass and floor (see STAGE). */
  readonly stage: StageInfo;
  /**
   * Seeded pseudo-random numbers in [0, 1). The only source of randomness an entry may use. The
   * bench seeds it identically for every entry, so captures are reproducible.
   */
  readonly random: () => number;
  /**
   * Makes a canvas for drawing face or glow textures (each side at most 2048 px). Treat it as a 2D
   * drawing surface only: `getContext("2d")`, draw, hand it to `new CanvasTexture(...)`. In the
   * browser it is a real canvas. In the Node checks it is a stub whose 2D context accepts every call
   * but draws nothing, so never read pixels back (`getImageData` returns zeros) and do not use
   * `toDataURL`, DOM events or WebGL contexts.
   */
  createCanvas(width: number, height: number): HTMLCanvasElement;
}

/** A living cat, as returned by `createCat`. */
export interface CharacterInstance {
  /**
   * The cat's root object: the stage origin. Contains the body `SkinnedMesh`, any shells, the
   * optional `PointLight` and the whole skeleton. The bench adds it to its scene; the entry never
   * changes `root`'s own position, rotation or scale, and moves the cat with its bones.
   */
  readonly root: Object3D;
  /** The `Skeleton` that drives the body (and any skinned shells). */
  readonly skeleton: Skeleton;
  /**
   * Advance the cat. `timeSeconds` is the time since the instance was created (starts at 0, never
   * decreases); `dtSeconds` is the time since the previous call, in [0, 0.5]. All motion happens
   * here. The bench updates world matrices, clamps the light and renders after this call.
   */
  update(timeSeconds: number, dtSeconds: number): void;
  /**
   * Where to look, in world coordinates, or `null` for the cat's own gaze. Eyes and head should
   * follow it. The point may be anywhere, including behind or straight above: clamp, never flip.
   * The bench may reuse the vector object, so copy it. Convert with `root.worldToLocal(p.clone())`.
   */
  setLookTarget(worldPoint: Vector3 | null): void;
  /** Start an action now, interrupting whatever is running (see `ACTIONS`). Sets goals only. */
  play(action: Action): void;
  /** Change mood now (see `MOODS`). Sets goals only. */
  setMood(mood: Mood): void;
  /** The action currently driving the pose (see the reporting rule under `ACTIONS`). */
  currentAction(): Action;
  /**
   * Where and when the cat is passing through a side wall, or `null`. Read-only: calling it changes
   * nothing. Required in contract 3 (optional in the type only so contract 2 entries still compile).
   */
  crossing?(): WallCrossing | null;
  /** Release every geometry, material and texture this instance created. */
  dispose(): void;
}

/**
 * A wall crossing in progress, as reported by `crossing()`: non-null from the moment the entry's
 * wall effect starts (on the way in that may be a moment before the cat appears) until the effect
 * has faded.
 */
export interface WallCrossing {
  /** Which wall, as the VIEWER sees it: `left` is x = −w/2, `right` is x = +w/2. */
  readonly side: "left" | "right";
  /** `out` while leaving the stage, `in` while coming in. */
  readonly direction: "out" | "in";
  /** Where the cat passes through, in `root` (stage) coordinates, on the wall plane (|x| = w/2). */
  readonly point: { readonly x: number; readonly y: number; readonly z: number };
  /** 0 → 1: the fraction of the cat's length that has passed through the plane (0 before its front reaches it, 1 once its back has passed). */
  readonly progress: number;
  /** Strength of the entry's own wall effect now, 0 to 1. */
  readonly glow: number;
}

/**
 * Builds the cat. When it returns, the cat must be ready to render as it is, in its rest pose
 * (sitting at home; the turnaround sheet renders it before any `update`): materials set, face
 * drawn. The bind pose is recorded with `root` at the origin. Each call builds everything anew:
 * instances share no geometry, material, texture or mutable module-level state.
 */
export type CharacterFactory = (ctx: EntryContext) => CharacterInstance;

/** What `entries/<entry-id>/index.ts` must export. */
export interface EntryModule {
  createCat: CharacterFactory;
  /** 3 for this contract. Absent means a contract 2 entry (checked by the contract 2 rules). */
  contractVersion?: number;
}

/** The contract an entry module declares (absent = 2). */
export function entryContractVersion(mod: Partial<EntryModule> | null | undefined): number {
  const v = mod?.contractVersion;
  return typeof v === "number" ? v : 2;
}

/**
 * The limits the bench enforces. Reasons are in the README ("What each check means"). Lengths
 * given as fractions are fractions of the target height (7 cm on the bench).
 */
export const LAB_RULES = {
  maxTriangles: 15_000,
  maxDrawCalls: 3,
  maxLights: 1,
  maxCanvasSide: 2048,
  maxDt: 0.5,
  skinWeightSumTolerance: 1e-3,

  heightTolerance: 0.05,
  floorTolerance: 0.003,
  groundTolerance: 0.01,
  restRotationToleranceDeg: 1,
  centreTolerance: 0.1,
  secondHeight: 5,

  /** Spots: root bone x and body front z within this fraction of the height; heading within this. */
  spotTolerance: 0.04,
  facingToleranceDeg: 10,
  /** Root bone distance from the wall at the `left`/`right` spots, fraction of the height. */
  sideSpotClearance: 0.32,

  /** Locator: body_1 within this fraction of the height of the root bone, horizontally. */
  bodyNearLocator: 0.6,
  /** Locator: how far beyond a wall the root bone may go, fraction of the height. */
  offStageAllowance: 1.5,
  locatorTiltDeg: 1,

  /** A paw is on the floor when its origin is at most this high (fraction of the height). */
  plantHeight: 0.01,
  /** Most a planted paw may move horizontally during one contact (fraction of the height). */
  maxFootSlide: 0.02,

  travelMaxSeconds: 10,
  crossingSettleSeconds: 3,

  /** Hop through a wall: lowest point of the body above the floor when the root bone passes the plane (fraction of the height). */
  hopClearance: 0.08,
  /** Hop through a wall: body_1 above its bind (standing) height when the root bone passes the plane (fraction of the height). */
  hopLift: 0.05,
  /** No paw planted within this distance of a wall plane (fraction of the height). */
  wallPawBand: 0.06,
  /** The wall effect's centre within this distance of the wall plane, in x (fraction of the height). */
  wallEffectBand: 0.1,
  /** The wall effect may show this long before a crossing and must be gone this long after one. */
  wallEffectLeadSeconds: 1,
  wallEffectFadeSeconds: 2,
  /** How long a resting state runs before the grounded rules apply to it. */
  settleSeconds: 1.5,

  continuityDt: 1 / 240,
  maxAngularVelocityJump: 20,
  warnAngularVelocityJump: 10,
  maxLinearVelocityJump: 3,
  maxScaleRateJump: 10,
  idleSeconds: 30,
  idleMinRotationDeg: 0.1,
  idleMinTranslation: 0.0005,

  zeroDtRotationTolerance: 1e-4,
  longRunSteps: 10_000,
  maxHeapGrowthBytes: 3 * 1024 * 1024,
  boundedRange: 2,

  /** Contract 2 limits, kept so the scene page keeps compiling (see `src/contract2.ts`). */
  bodyMaxWander: 0.5,
  bodyReturn: 0.1,
} as const;
