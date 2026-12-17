# ember-2: ember with its motion polished (contract 3)

One sentence: the same small cat of dark sea-glass drawn by a pale rim, with two oversized
moon-gold eyes and a hooked tail that glows at its end, on four legs: it sits at the glass,
gets up, walks on planted paws, and hops through the side walls with a ripple of light.

`ember-2` is a copy of `ember` (the cat the owner approved) for the animation polish in
`entries/ember/PLAN-animation-polish.md`. **The look is ember's, unchanged**: sections 1, 2, 4, 5
and 6 below are as they were, and the rest pose renders pixel for pixel like ember's (the
turnaround sheets match). Section 7 describes the movement changes from passes A (timing and
poses), B (walk and posture changes), C (idle life) and D (float and wall hops). In idle, a mote of
light sometimes drifts through the shelf. See "Idle life" in section 7. The `MOTE` constant in
`idle.ts` controls it.

What is kept from entry B: the palette, the face (eyes, lids, pupils, nose, painted in the head's
own space), the big head with wide chunky ears (the right one cocked out and back) and cheek tufts,
the rim-and-halo glow that cools from mint to blue, the light inside the chest, the "J" tail on the
cat's left with an ember at its hooked end, the gestures and moods and their timing.

What is new: hind legs and a real cat body, a walk, routes, hops, a wall effect, a see-through body,
pools of light on the board, one smooth surface, a ten-bone tail that is one curve.

All lengths are design centimetres as written in `design.ts`, for a cat that sits about 7 cm tall.
The builder measures the sitting height of the design-size cat and scales everything (bones,
surfaces, paths, speeds) to `ctx.targetHeight` (the factor is 1.000 at 7 cm: the design is drawn at
size; the bench then measures 6.95 cm at rest, because the resting cat carries its head a touch
lower than the builder's probe pose). Nothing depends on the stage except the routes, the spots,
the wall effect and the clipping planes, which read `ctx.stage`.

## 1. Proportions

| What | Value |
|---|---|
| Sitting height (floor to left ear tip) | 7.00 in the builder's probe pose, 6.95 at rest |
| Standing height (floor to left ear tip) | 6.97 in the bind pose |
| Head ellipsoid (w × h × d) | 3.24 × 2.84 × 2.92 (46 % of the height wide) |
| Cheek tufts | reach ±1.76 from the middle |
| Muzzle | 1.28 × 1.00 × 1.04, its front 0.45 proud of the skull (entry B: 0.35, and smaller) |
| Ears | 1.1 above the skull, base radius 0.68, tip radius 0.19; left tip 0.32 forward, right tip cocked 0.55 outward and 0.56 back, so the tips are 0.9 apart front to back |
| Eyes | 0.96 × 1.18 each, centres ±0.74, 0.08 below the head centre, tilted 8° |
| Pupil width | 0.27 at its narrowest (wary, startle), 0.35 calm, up to 0.76 round. Entry B's needle was 0.16 |
| Torso | hips radius 0.98, loin 0.93, chest ellipsoid 2.0 × 2.0 × 1.84; hips to chest 1.48 |
| Front leg | shoulder to elbow 1.07, elbow to sole 1.36; radius 0.50 at the shoulder, 0.41 at the elbow, 0.34 at the wrist |
| Hind leg | hip to knee 0.88, knee to hock 0.98, hock to sole 0.68 (a cat's zig-zag); haunch bulge 1.04 × 1.6 × 1.6 |
| Paws | front 0.86 × 0.50 × 1.00, hind 0.80 × 0.48 × 1.08, flat soles, three soft toes each |
| Tail | 5.6 long (ten segments of 0.56); radius 0.44 at the root, 0.34 in the middle, 0.39 at the tip |
| Standing, with glow | reaches 3.23 ahead of the locator and 2.89 behind (including 0.25 for tail sway); head end half-width 2.07, rump end 1.83 |
| Sitting, with glow | 2.05 to the cat's right, 3.08 to its left (the tail); from 0.31 in front of the body's front to 4.30 behind it; body front to locator 1.99 |

## 2. Parts

Everything is signed-distance primitives (`design.ts`), smooth-unioned into ONE field and
polygonised once (`sdf.ts`, entry B's surface nets with projection and gradient normals). There are
no separate leg meshes: shoulders, hips, neck, ears and the tail root are fillets of one surface.

Two things keep the tail a plain smooth tube. Its ten cones share their end spheres and are joined
by a hard union (only the root is filleted, into the rump): a soft union swells a tube at every
joint, which is the "bamboo" the rim light shows as rings. And the whole cat is polygonised on a
grid pitched 48° about x, so the tail's bind axis is a grid axis: the rings of vertices are square
to the tail and line up along it, so its facets run its length instead of crossing it.

- Head (bone `head`): skull ellipsoid, two cheek-tuft cones, muzzle ellipsoid.
- Ears (`ear_l`, `ear_r`): flattened round cones.
- Torso: a spine of two round cones (`body_1` hips to loin, `body_2` loin to chest) and the chest
  ellipsoid (`body_3`); a neck cone (`neck`) up into the skull.
- Front legs: round cones shoulder to elbow (`arm_*`) and elbow to wrist (`forearm_*`), paw
  ellipsoid with three toe ellipsoids (`paw_*`).
- Hind legs: haunch ellipsoid and hip-to-knee cone (`thigh_*`), knee-to-hock cone (`shin_*`),
  hock-to-paw cone (`foot_*`), paw with toes (`hind_paw_*`).
- Tail: ten round cones (`tail_1` … `tail_10`).

The bind pose is the cat standing. The hind leg is modelled with its real zig-zag, so sitting is
mostly the pelvis tipping 66°: hip, knee and hock each move less than 45° from their bind angles.
The tail is bound straight at 48° up and back, half-way between carried and laid down.

Soles are flattened onto the floor at build time and are rigid with their paw bone.

## 3. Bones (32), identity bind rotations

```
root                                   the locator: on the floor, yaw only
└─ body_1  hips            (0, 2.30, −1.00)
   ├─ body_2  loin         (0, 2.42, −0.22)
   │  └─ body_3  chest     (0, 2.50, 0.48)
   │     ├─ neck           (0, 3.14, 0.80)
   │     │  └─ head        (0, 3.72, 0.96)      head centre (0, 4.28, 1.12)
   │     │     ├─ ear_l    (0.93, 5.28, 1.20)
   │     │     └─ ear_r    (−0.95, 5.26, 1.06)
   │     └─ arm_l → forearm_l → paw_l          (0.60, 2.32, 0.92) → (0.62, 1.30, 0.60) → (0.62, 0, 1.00)   (and _r)
   ├─ thigh_l → shin_l → foot_l → hind_paw_l   (0.64, 2.12, −1.02) → (0.72, 1.34, −0.62) → (0.74, 0.62, −1.28) → (0.74, 0, −1.00)   (and _r)
   └─ tail_1 → … → tail_10                     from (0, 2.95, −1.70), 0.56 apart along 48° up-and-back
```

Two bones carry a scale as well as a rotation (new in ember-2, see "Soft body" in section 7): the
`root` bone (the locator) and `head`. Each is volume-preserving (taller is thinner) and exactly 1
at rest. Every other bone is rigid, as before, except that while it walks the shoulder joints
(`arm_*`) and the neck joint move a little on their parents (pass B, section 7; zero at rest).

Skin weights (`build.ts`) come from the primitives. Skull, chest and paws are rigid. Along every
chain (spine, neck, each leg, the tail) the weights are quadratic B-splines over the segments: at a
joint the two neighbours share it half and half, in the middle of a segment the neighbours still
hold an eighth each. The weights are C1, so a bend is spread over three bones and is a curve, never
a crease. Four influences at most.

## 4. Palette (`materials.ts`), unchanged from entry B

Glass core `#0b262e`, top-lit `#1a4954`, rim `#a9f2df`, halo near the body `#52d6c2`, halo edge
`#3f7fe0`, ember `#d6fff0`, chest light `#7fe9d0`, inner ear `#3aa79a`, eyes `#fff4c8` to `#ffd77a`
with a `#e89a2e` ring, pupil and liner `#06141a`, nose `#f2a6a0`. New: pool on the board `#4fcfe6`,
point light `#8fe6e4`. Mood tints (rim, halo, chest light move part of the way): curious `#c9fff0`,
playful `#d9f7a6`, sleepy `#8fa6ff`, wary `#bcd9ff`. The eyes stay gold in every mood.

## 5. Draws (3 of 3) and glow

| Draw | What | Blending | Triangles |
|---|---|---|---|
| 1 | Body `SkinnedMesh`: the one surface, unlit shader, face painted in | premultiplied "over", depth write | 10,176 (5,088 twice) |
| 2 | Halo `SkinnedMesh` (shell): six glow shells, nine floor pools and (pass C) the mote's one sprite | additive, back faces, no depth write | 3,656 (3,654 with `MOTE` off) |
| 3 | Wall effect `Mesh` (shell, wallEffect) | additive, no depth write | 430 |

**See-through body, one draw, no sorting.** The body's triangles are in the index buffer twice.
The first copy outputs premultiplied zero: colour untouched, depth written. The second copy passes
the depth test (less-or-equal) exactly where it is the nearest surface and is blended once, with a
cover of 0.68 where the glass faces you rising to 1 at grazing edges and inside eyes, lids, nose and
inner ears. So the shelf shows through the body, but never the body's own far side or a leg through
the belly, and the result is the same from every camera and in every one of the display's views.
Primitives within one draw are processed in order, which is what makes this work without a second
draw call. The cost is that the body's triangles count twice.

**Body shading** is entry B's: dark glass with a world-space top-light gradient, a Fresnel rim
(power 2.9), a light inside the chest found from the view ray (it follows `body_3`), ember on the
tail's last 30 %, a pale lift on the paws, the face in the head's bind space. The closed-eye lid is
lighter than entry B's so a blink is a lid, not a dark patch.

**Halo.** One shell per part, so nothing bridges two parts that move apart: head and torso with the
limb roots (0.32 off the surface), the tail (0.30), each leg (0.20). Limb and tail shells fade in
from their roots. Alpha is |N·V|^1.8, so each shell fades to nothing at its own silhouette, and its
colour cools from mint to blue toward that edge. The shells are thinner than entry B's 0.8 outer
layer: the side spots leave the cat 0.32 of its height from the wall, and a wider glow would sit in
the wall.

**Pools of light on the board** (new). Nine flat quads in the halo draw, each skinned to one bone
(chest, hips, four paws, tail tip, tail middle, head) and flattened onto the floor in the vertex
shader under that bone; each fades with its bone's height (e-fold 1.45 cm) and where the board ends
(back panel, glass). They are additive soft sprites placed in world space; they are clipped at the
walls like everything else. The chest pool is 3 cm in radius, the paw pools 1 cm; the tail tip's is
brighter and whiter, so the ember lights the board where the hook hangs.

**Point light.** One, parented to the `root` bone: asks 5.4 cd at rest and never more than 5.95
(cap 6), range 14.5 cm, 1.5 cm above the board and 0.95 cm ahead of the locator (under the chin when
it sits, so its pool lies in front of the paws where it can be seen). It rises with a hop and dims
with the square of how much of the cat is on stage; off when away.

**Clipping at the walls.** Both materials carry the two wall planes in `clippingPlanes`, updated
from `root.matrixWorld` every update, and the fragment shaders discard against the same planes
through a uniform. Three's clipping chunks are not used (see HANDOFF.md, "Decisions").

**The mote** (pass C). One more quad in the halo's draw: a soft sprite, 0.78 cm in half-width with a
bright core about a quarter of that across, placed at a point of the stage that `idle.ts` moves and
turned to face the viewer in the vertex shader (as the wall effect's own motes are). It has no size
at all while there is no mote, it is hidden behind anything nearer (the halo tests depth), it is
clipped at the walls with the rest of the halo, and the same fade that ends the board's pools at the
back panel and at the glass applies to it. It is in the halo's draw and not the wall effect's: the
contract allows the wall effect to be drawn only around a crossing.

Nothing in screen space, no textures, no canvases. At rest the cat issues two draws (body, halo),
with or without a mote showing; three while it crosses a wall; none when it is away.

## 6. The wall effect (`effect.ts`)

One additive mesh placed at the crossing point on the wall plane, 430 triangles:

- a disc on the wall (radius 0.6 of the height): a soft bloom, a liquid rim where the body meets the
  plane (it widens as the body's middle passes), three ripples that run outward over a second, and,
  before an entry, rings drawing inward;
- a soft camera-facing glow that wells out of the wall (nothing of it shows behind the plane);
- sixteen camera-facing motes that drift out of the wall into the stage and up, fading as they go.

A viewer in front sees a side wall almost edge-on, so the rings read as nested slivers of light and
the glow and motes carry the rest. Everything is kept above the board, behind the glass and in front
of the back panel. It starts as the cat lifts off (or 0.4 s before it bursts in), is at full
strength while the body is in the plane, and fades over about a second. `crossing()` reports the
side, the direction, the point (wall plane, chest height, the cat's depth), the progress and the
strength.

## 7. How it moves

`play`, `setMood`, `setLookTarget` only set goals. `update` runs the plan (`brain.ts`), composes
targets for 77 channels (`acting.ts`), runs them through a spring bank (`math.ts`: 40 ms lag, then
a closed-form damped spring per channel; body 2 Hz well damped, head 2.6 Hz, ears 5 Hz at 0.42
damping, tail 2.4 to 1.7 Hz at 0.62 to 0.45 down the chain; the eyes 11 Hz, the soft body 3.1 and
3.8 Hz at 0.34 and 0.30), and solves the pose (`pose.ts`). The acting may quicken a channel's
spring or steady it for one update (`rate`, `damp`); it never moves a bone itself, so any action
can still cut into any other.

### Timing profiles (new in ember-2)

A gesture is no longer a soft rise and fall through one spring. Each has a timing profile
(`PROFILE` in `acting.ts`, made of `Move`s from `math.ts`): a small move the other way first
(anticipation), a quick main move that arrives a few percent past its pose (overshoot), a settle, a
held pose, an eased release. While a gesture runs, the springs of hips, spine, neck and head are
quickened about twofold so they follow the profile. Parts read the profile a little apart: whatever
leads first (the head in a look or a tilt, the hips in a lean), the tail 0.1 to 0.15 s later, and
the loose springs of ears and tail arrive last and overshoot by themselves.

| Gesture | Wind-up | Main move (10 to 90 %) | In its pose at | Past its pose by | Held |
|---|---|---|---|---|---|
| `look_around` (first turn) | 8 % | 0.23 to 0.39 s | 0.51 s | 5 % | 1.0 s each side |
| `acknowledge` | 20 % | 0.24 to 0.35 s | 0.44 s | 6 % | 1.1 s |
| `paw_wave` (the raise) | a dip of the chest | 0.32 to 0.50 s | 0.75 s | 3 % | 1.6 s, rocking |
| `lean_in` | 14 % | 0.32 to 0.50 s | 0.61 s | 6 % | 1.4 s |
| `head_tilt` | 10 % | 0.20 to 0.33 s | 0.42 s | 6 % | 1.05 s |
| `startle` | none (it is a startle) | 0.05 to 0.15 s | 0.23 s | lands low instead | 0.2 s |
| `stretch` | a gathering squash | 0.40 to 0.81 s | 0.99 s | a little more arch | 1.9 s |

(Measured on the body's points from a fixed-step run; the same numbers for ember are in
HANDOFF.md.) `curl_sleep`, `hide`, `wake` and `peek` are changes of posture and keep ember's
posture springs (the hind paws shuffle under the cat while they run, which sets their pace); what
they gained is in the table of actions below.

### Soft body (new in ember-2)

Two channels, loose springs that overshoot and wobble out in about half a second:

- the whole cat stretches (taller, thinner) or squashes (lower, wider) about its place on the
  floor. It is a scale on the `root` bone, `(1/√s, s, 1/√s)`, so the volume is kept, it commutes
  with the heading, and nothing on the floor leaves the floor. The paw targets are divided by it
  before the legs are solved, so a planted paw stays exactly on its point (measured over the
  bench's fuzz run: no paw is ever off the place the gait gave it; ember's were off by up to
  0.02 cm in its startle, where the stiff legs ran out of reach);
- the head does the same about the neck (a scale on `head`), following the body a moment later.

They answer to how fast the head rises or sinks (rising stretches, sinking squashes, with a dead
band so breathing does nothing) and to what a gesture asks: `acknowledge` holds 3 % of stretch,
`startle` goes to +5 % and lands at −5 %, `hide` squashes 4 % as it ducks. The scale never leaves
±7.5 %. The float compresses on planted paws before lift and compresses again on contact, with
the amount limited by the space beside and behind the cat. Wall hops compress as the cat gathers,
extend on takeoff and compress again to absorb an incoming landing. Walking and sleeping use
their own unscaled body poses.

### Eyes (new in ember-2)

- **They jump and rest.** Where the eyes want to be is kept in the cat's frame (their own offset
  plus where the head is going). The gaze is a fixation: a clear change is taken as one jump (over
  in about 0.06 s), a small one only after the eyes have dwelt for half a second or more, and
  between jumps the gaze rests while the head moves under it. So the eyes get there before the head
  and come back to rest in it as it catches up. Ember's eyes glided with whatever they followed.
- **A big head turn takes a blink with it** (more than 20° to go sideways, or 17° up or down; not
  more than once a second; never in a startle).
- **The lids follow the gaze:** the upper lid comes down with a downward look and opens wider on
  an upward one.

### Attention (new in ember-2)

With a look target, each mood holds its gaze in its own way (`ATTENTION` in `acting.ts`):

| Mood | Eyes go to it after | Stay on it | Then | Come back | Head takes |
|---|---|---|---|---|---|
| `curious` | 0.08 s | as long as it is there | | | all of its share, 0.1 s after the eyes |
| `playful` | 0.06 s | as long as it is there | | | all of its share, 0.07 s after |
| `calm` | 0.16 s | 3.2 to 5 s | drift back to its own gaze | when it has moved 7° or more, or after 6 to 10 s | 85 %, 0.16 s after |
| `wary` | 0.3 s | 0.7 to 1.3 s | back along the turned-away head, and down | after 1.4 to 2.8 s, or when it moved 14° | a quarter: sideways glances |
| `sleepy` | 0.9 s | 2 to 3.2 s | the eyes sink | after 5 to 9 s, or when it moved 20° | 60 %, half a second after |

The eyes go first and the head follows; when they leave, the head lingers a moment and follows
them back. A `peek` from the wall still looks straight at the viewer, whatever the mood.

- **Spine and head:** absolute pitch, yaw and roll per part in the cat's frame, so the head stays
  level when the hips move.
- **Legs:** front legs two-bone IK to the paw; hind legs lay the foot down at an angle, then
  two-bone IK to the hock. Elbows and knees splay out and up as the body comes down. A nearly
  straight leg stretches (up to 30 %) instead of snapping; a hind leg starts to stretch a little
  earlier (from 83 % of its length rather than 92 %), so its knee never turns fast as it straightens
  at the end of a stride (pass B).
- **Two joints that move as well as turn** (pass B): the shoulder joints ride up and down on the
  chest (the shoulder blades, `armLift`), and the neck joint carries a small offset that keeps the
  head steady (`neckShift`). Both are exactly zero at rest, so the rest pose is unchanged.
- **Tail:** ten bends (up, and to the side) in the cat's frame, eased onto the floor, turned into
  twist-free bone rotations. The three resting tails share their first six bends; between "wrapped"
  and "carried" the tail rises before it uncurls.
- **Floor:** a smooth, conservative lift keeps torso, head and haunches above the board; the tail is
  eased onto it; paws near the floor lie flat.

### The walk (pass B)

`gait.ts` (feet), `brain.ts` (pace, turning, styles, the first step), `index.ts` (the body's motion),
`acting.ts` (carriage). Numbers for a 7 cm cat; times grow with the square root of the size.

- **Feet.** Each paw is planted (a fixed point on the floor, never moved: measured slide 0.004 cm)
  or in the air on a fixed curve, chosen when it lifts. A gait clock runs while the cat is on its
  way (a move, or rising a step forward); each paw lifts when the clock passes its offset: hind left,
  fore left, hind right, fore right, a quarter of a cycle apart (a cat's lateral four-beat walk). A
  paw is in the air for a fixed time (the hind paws 15 % longer: their leg folds tighter) and stands
  for the rest of the cycle; it lands where it will be under its shoulder (front) or a little ahead
  of its hip (hind) half-way through its stance, predicted from the speed the body is asked for and
  the turn it is making, never much further ahead than the body's present pace takes it. Its path
  bends round with the body in a turn (a curve through where the paw belongs at mid-step). The clock
  slows for slow walking, and stepping round on the spot each paw steps about every 0.75 rad of the
  turn; on foot the cat turns no faster than 1.75 to 2.2 rad/s, so its paws keep up. A paw that has
  just come down waits a moment before the clock lifts it again; a leg about to straighten steps
  early (and lets its next call pass). When the cat is not on its way, paws only take single settle
  steps to their places, hind paws first, the next starting as the last comes down.
- **Styles** (`WALK_STYLES`, blended by springs over about a second when the mood changes):

  | Style (mood) | Speed | Cadence | In the air | Duty | Stride | Step height | Carriage |
  |---|---|---|---|---|---|---|---|
  | walk (calm) | 5.6 cm/s | 2.0 Hz | 0.22 s (hind 0.25) | 0.52 | 2.9 cm | 0.43 cm | hips 0.2 cm below standing, tail up in its question mark |
  | stalk (wary; curious within about 2 cm of the glass) | 3.5 cm/s | 1.3 Hz | 0.27 s (0.31) | 0.61 | 2.7 cm | 0.33 cm | hips 0.35, chest 0.5, head 0.6 cm lower than calm; neck out, head level; shoulder blades high; tail low and hooked over |
  | trot (playful) | 6.8 cm/s | 2.5 Hz | 0.19 s (0.21) | 0.52 | 2.8 cm | 0.54 cm | a bounce (hips rise 0.1 cm over each hind leg), head up, tail high |
  | heavy (sleepy) | 4.4 cm/s | 1.7 Hz | 0.26 s (0.30) | 0.52 | 2.7 cm | 0.33 cm | head 0.35 cm low and drooping, a deeper bob, tail hooked over |

  (Measured on a long straight walk; "in the air" and "duty" are the gait's own swing times.) The
  mood's own tail and ear carriage (a wary tail let down, sleepy ears out) is replaced by the walk's
  while the cat is on its way: a lowered tail would reach out behind, past the room it has to turn
  in. The routes are planned with the largest standing outline of any walk style (front 3.49 cm,
  head half-width 2.31; ember: 3.23 and 2.07).
- **The body in the walk** (`WALK_BODY` in `index.ts`, from the paws): the hips rise over a hind leg
  as it stands and the pelvis rolls down toward the one in the air; the chest does the same over the
  front legs (a pitch of the loin); hips and shoulders swing from side to side a quarter of a cycle
  apart and the hips sway toward the standing hind leg. **Shoulder blades:** a shoulder joint rides
  up the chest while its paw stands under it, drops while the paw swings and follows it forward and
  back a little (0.19 cm up and down in the walk, 0.29 cm in the stalk, where both also ride 0.18 cm
  high all the time). **Head:** where all of that would carry the head is taken up by the neck joint
  (to first order, from the turns of the spine parts), so the head moves 0.014 cm up and down where
  the chest moves 0.033, and 0.04 cm sideways where the chest moves 0.2; it does not turn with the
  walk. **Tail:** its sway trails the rump's: the middle of the tail about 115 degrees behind the
  rump, the tip about 170.
- **The first step** from standing still: the cat shifts its weight back and off the fore paw that
  steps first (0.11 cm sideways; the one followed by the hind paw that will be furthest out of
  place), its head already turning toward where it is going; a little over half-way through (0.14 s
  of 0.26 in the walk, longer in the stalk) that paw lifts, and the body gets under way over a step or
  two (its speed follows the one asked for with a 0.2 s lag). Walking on into a turn it slows for it.
- **Getting up** from sitting, hiding or lying: it leans forward over its front paws first (0.12 s in
  the walk style, the chest 0.08 cm forward), then rises in stages (below); it starts walking once
  its haunches are up. The first paw lifts about 0.95 s after `play` (ember: 0.58).
- **Arriving:** the last steps put the paws on their sitting places (taken facing the way it will
  sit, at most 1.7 cm a step); the cat starts to sit as soon as the hind paws are placed and the
  front ones are coming down, and covers the last millimetres as it settles. No paw steps again once
  it is down (ember stepped a front paw again half a second after it reported idle).

### Changes of posture in stages (pass B)

The posture weights come from the brain's springs as before, plus one for "how far down" (`down`):
going from sitting to lying or hiding the cat stays down. In `acting.ts` each part of the body follows
them with its own lag (half-lives, seconds, `STAGING`), so the parts move in order and overlap:

| Change | Haunches (hips, pelvis, loin, hind feet) | Front (chest, neck) | Head | Tail | Order |
|---|---|---|---|---|---|
| sitting down (or lying or hiding from standing) | 0 | 0.10 | 0.10 | 0.26 | haunches, front, tail last |
| getting up | 0.10 | 0.04 | 0 | 0 | tail and front first, haunches last (after the lean) |
| lying down from sitting | 0.16 | 0 | 0.12 | 0.30 | front, head and haunches, tail last |
| rising from lying (wake) | 0.14 | 0.06 | 0 | 0.24 | head, front, haunches, tail |
| hiding | 0.10 | 0.03 | 0 | 0.20 | head, front, haunches, tail |
| out of hiding (peek) | 0.24 | 0.14 | 0 | 0.34 | head, front, haunches, tail |

Close to the back panel the tail wraps without waiting (a tail still carried while the pelvis tips
back would swing out behind). Measured going home from the back spot: haunches 10 % at 2.61 s,
front 2.80, tail's wrap 2.90; 90 % at 3.13, 3.35, 3.50.

### Idle life (pass C)

`idle.ts` (which moment, and when; the mote's flight; hearing) and `acting.ts` (the poses). The
rule is the owner's: mostly still, then one small thing.

**The schedule.** One moment plays at a time. After it the cat is quiet for a while that depends on
its mood, and a long moment buys a longer quiet: `rest` more seconds for every second it ran beyond
1.2 s (32 s at most). So the new, longer moments take turns with the old short ones instead of adding
to them. Measured over four hours of idle per mood: every mood has fewer moments per minute than
before and is busy for a smaller share of the time, and the total of its movement (how far all its
bones turn in a minute) is no higher than before in the playful mood and at most a tenth higher in
the others, which is why the large moments are rare (the numbers are in HANDOFF.md). While the cat is
doing something, asleep or hiding, the small moments are exactly as they were (a blink or an ear
flick; a dream twitch; a glance from hiding).

| Mood | Quiet after a moment | Extra per second beyond 1.2 s | Tempo of the new moments | What it does most (chance, out of about 100) |
|---|---|---|---|---|
| `calm` | 5.5 to 10.4 s | 3.6 s | 0.92 | blink 28, slow blink 22, ear flick 14, tail-tip curl 8, glance 8, ear turn 5, tail swish 3, weight shift 1.7, foreleg stretch 0.9, grooming 0.7, tail watch 0.6 (a quarter end in a bat) |
| `curious` | 5.4 to 10.2 s | 3.2 s | 1 | blink 26, glance 13, ear flick 13, slow blink 8, tail-tip curl 7, ear turn 6, tail swish 3, weight shift 0.8, tail watch 0.6 (15 % end in a bat), foreleg stretch 0.45, grooming 0.3 |
| `playful` | 5.8 to 11.8 s | 2.6 s | 1.08 | blink 24, ear flick 15, glance 11, tail swish 8, tail-tip curl 8, wiggle 7, ear turn 4, weight shift 0.6, tail watch 0.55 (70 % end in a bat), foreleg stretch 0.25, grooming 0.15 |
| `sleepy` | 5.2 to 10.2 s | 3.4 s | 0.8 | slow blink 55, nod 18, foreleg stretch 7, ear flick 6, tail-tip curl 6, weight shift 3, ear turn 2 |
| `wary` | 3.8 to 7.8 s | 3.0 s | 1 | twitch 21, blink 18, glance 16, ear turn 13, ear flick 12, tail swish 4, weight shift 1.3; it never grooms |

A new moment needs the cat to be sitting in idle, settled (for 3 to 14 s, by kind), and does not come
again for a while (ear turn 9 s, weight shift and tail watch 45 s, foreleg stretch 70 s, grooming
170 s; grooming and the mote keep 90 s apart), nor twice running. A kind that may not play now gives
its chance to the others.

**The new moments** (seconds at tempo 1; the calm cat runs them 9 % slower, the sleepy one 25 %):

| Moment | Length | What happens |
|---|---|---|
| Grooming | 4.4 s (two dips) or 5.1 s (three) | The fore paw on its free side comes up to its chin (0.1 to 0.66 s), its weight going onto the other foreleg; the head goes down to it, eyes down, and dips to the paw two or three times, 0.68 s apart, the paw rising a little to meet it each time. A beat (0.2 s). The paw goes up beside the ear (0.36 s) and strokes down over the cheek once (0.55 s), the head tipped into it with the eyes shut and the ear folding under the paw and springing back. The paw is put down (0.6 s). There is no mouth and no tongue: it reads from the paw, the head and the rhythm |
| Weight shift | 2.1 s | The haunches come up a little, go over to the other side (a touch past it, and back) and settle with a small squash; the fore paw that is unloaded is picked up 0.2 cm and put down; the tail lifts off the board, swings once and is laid down anew. Afterwards it sits with its weight on the other side (a mirror of the sit it was built with, a little further over, the tail wrapped a little closer) until the next shift, or until it is asked to do anything: its weight then goes back, so every action plays on the sit it was built with |
| Tail watch | 3.0 s, or 3.7 s with the bat | The tail tip twitches (its springs quickened so that it shows); the ear on that side turns to it, the eyes jump there (0.22 s), the head follows (0.5 to 0.9 s) and it watches the tip curl and flick again. Without the bat: a small tilt of the head, and back. With it: the fore paw on that side lifts where it stands, strikes out at the tip (0.16 s) and rests there a moment while the tip whips up out of the way; then paw, eyes and head come back |
| Foreleg stretch | 3.9 s | One foreleg reaches slowly out in front and to the side (1.35 s), 1 cm off the board, toes up, the shoulder dropping after it and the head lifting back, eyes closing; it holds with a tremble (0.9 s) and takes the leg back as slowly; the ear on that side flicks as it settles |
| Ear turn | 1.7 to 2.3 s | "It heard something": see Hearing, below |
| Kneading | 1.5 s | Not scheduled: the lead-in to `curl_sleep` when that is asked of a cat sitting quietly in idle. The front paws press the board in turn, left, right, left, right (0.34 s each, lifting 0.45 cm), the shoulders rocking onto each, the head low and the eyes half shut; then it curls up as before. Any other action (a second `curl_sleep` too) skips it at once |

**Giving way.** Every new moment's pose is multiplied by a gain that falls to nothing in 0.28 s when
the moment is released, and the springs carry the rest, so it can be cut off at any instant. A moment
is released by any action, by a change of mood, and (grooming, tail watching and the mote, which
take the eyes away) by a person newly there, by the thing the cat was looking at moving (its
attention going back to its look target), and by a loud sound. While the cat's eyes are on a look
target those three do not start. What moves the tail in an idle moment, old or new, shrinks with
how much the cat is on its way somewhere (`travel`), as the mood's own tail does.

**The mote.** Rarely (the first after 4 to 9 minutes, then every 7 to 14 minutes of a cat that is
free to watch), one mote of light drifts through the shelf for 9 to 12 s: in high on one side and
either across over the cat's head and out the other side, or down to hover beside its cheek on its
free side and away again. An ear finds it first (0.5 to 0.9 s after it appears), then the eyes, which
follow it in jumps and rests as they follow anything; the head follows too when the mood cares to
(curious 85 %, playful 75 %, calm 50 %, wary 30 %, sleepy 15 %); and a mote that comes to hover in
reach (30 to 40 % of them do, more for a mood that bats) may be batted once (playful 20 %, calm
12 %, curious 10 %, never when wary or sleepy), at which it leaps up and away, flaring, and is gone
in two seconds. Its whole flight is planned inside the stage
(0.9 cm from the walls, above the board, behind the glass, in front of the back panel) and it is
held there whatever pushes it. If the cat turns away or leaves, it drifts off and fades in 1.8 s.
`MOTE = false` in `idle.ts` removes it: no quad, no timer, and it draws its random numbers from a
generator of its own, so the cat's idle is then exactly what it would be if the mote had never been
written (measured: moment for moment and bit for bit).

**Hearing.** `Acting.hear(yaw, strength)` (and `Ember.hear(direction, strength)` for a host, see
HANDOFF.md) is the one way in for "a sound from over there". The ear nearer the sound swivels toward
it and pricks within 0.15 s and holds for 0.9 to 1.5 s, the other ear following a little; from a
strength of 0.45 the eyes go there a beat later (0.32 s), and from 0.75 the head turns a third of the
way. Asleep or hiding, only the ears. Beside a wall the nearer ear only pricks a little and the
other ear does the turning, and the head does not turn toward the wall. Idle uses it by itself (the "ear turn" moment: a sound from 35 to 135 degrees to
one side, strength 0.25 to 0.75).

**Looking at its own things.** The tail tip and the mote are look points of the cat's own, handled
like a look target (eyes first, then the head's share of the turn), with two limits a look target
does not have: the head only tips back as far as there is room behind it, and beside a wall on its
far side it tips back and turns less (a tipped-back head that turns swings its far ear out
sideways); the eyes take the rest.

### Routes

The window is barely wider than the cat is long, so the cat cannot turn sideways just anywhere. Its
standing outline is two circles (head end, rump end, glow included). `limits(heading)` gives where
the locator may be for a heading so that both are inside the walls, in front of the back panel, and
no further through the glass than 0.75 cm (head) or at all (rump, paws). A route is: turn where the
whole turn fits, walk nose-first as far as that heading fits, then a step-and-turn onto the goal. A
turn waits for the step that makes room for it, and a step for the turn. Planned places keep the
circles 0.12 cm clear of the walls and 0.20 cm of the back panel; while it turns they may come to
0.10 and 0.18, which is what the head's bob and its lead into a turn use up. Paws are never planted
within 0.91 cm of a wall or 0.95 cm of the back panel. (Numbers for a 7 cm cat; they scale with it.)

### Manners beside a wall

The side spots leave a 7 cm cat 0.19 cm between the glow of its head and the wall, so the acting
is told how much room there is (`Brain.room`: head to the wall on each side, tail to the wall on
its side, rump to the back panel) and stays inside it. Sitting beside a wall the cat leans its body
up to 0.16 cm away from it (the paws and the locator stay on the spot). The ear on the wall side
lays back instead of flattening outward. The tail's waves and wiggles shrink with the room beside
it (about half size at home at 7 cm, full size at 5 cm). At the back spot nothing pulls the rump
back (wary, startle). Measured over every mood and every gesture at every spot, at 5, 6 and 7 cm:
the smallest gap between anything drawn (glow included) and a wall is 0.05 cm, and to the back
panel 0.07 cm; nothing crosses either except in a hop.

New in ember-2: what several things ask of the ears is added up before the room limit is applied
(in ember each asked separately, so a wary or curious startle or a waking ear flick beside a wall
went through it by about 0.1 cm). A lean, a head roll or a shift of the hips toward a wall is
scaled by the room on that side (none within 0.2 cm, all of it from 0.9 cm). A squash needs room
too (none within 0.25 cm of a wall or the back panel). The taller tail shapes stand where the
resting tail stands, so they need no more room beside the cat. Measured with every gesture in
every mood at every spot at 7 cm (240 cases): nothing crosses a wall or the back panel; the
smallest gap is 0.04 cm (a wary peek at the right spot, the same as ember's).

It stands 0.45 cm further back than it sits (the head comes forward as it gets up, so it stays
close to the glass). On the last steps the paws go to their sitting places and the body settles onto
them (see "Arriving" above). The tail lies toward the open side (it mirrors at the right spot), and one-sided gestures use
the side away from a near wall.

### Actions

| Action | What it looks like |
|---|---|
| `idle` | Sits facing the viewer, breathing, the tail tip drifting; every 4 to 12 s (by mood; longer after a long moment) one small thing: a blink, a slow blink, an ear flick, a tail-tip curl, a glance, a tail swish, an ear turning to a sound; and seldom (each of them once in ten minutes to an hour or more, by mood) one of the longer ones: a weight shift, a slow stretch of one foreleg, watching its own tail tip (and batting it), grooming; every ten minutes or so a mote of light drifts by and it watches that (see "Idle life") |
| `look_around` | The eyes jump to the corner and wait; the head turns after them (48°, with a blink on the way), then chest and hips, the whole cat tipping a little into the look, the near ear turned to where it looks; the tail stands taller when it looks to its tail side and curls in tight when it looks away. To its left, hold, across to its right, back |
| `acknowledge` | A greeting. A small dip, then it sits up tall (3 % of stretch held), chin up, both ears pricked up and together, eyes wide, chest light and ember pulse, and the tail stands up beside it like a flag (1.5 cm taller than at rest), its tip quivering; one slow blink. Symmetrical: the tilt belongs to `head_tilt` |
| `paw_wave` | Dips, leans onto one foreleg (shoulders, chest and head go with it), raises the other out beside its cheek, clear of its head (the paw goes straight up off the board, swings out round its shoulder, and comes straight down again), rocks it three times with a rest at each end; the tail stands and wags with the rock |
| `lean_in` | Draws back a touch, then the whole cat tips toward the viewer from the hips: chest low between its forelegs, neck out, face up at the glass, ears forward, pupils wide; the head arrives last. The tail is laid down flat and wraps on toward its paws, its tip twitching. The head comes about 1.5 cm through the glass (ember: 1.1) |
| `head_tilt` | A small counter-roll, then the head rolls 34° with the low ear dropping and the high one pricked; neck and chest lean the other way so the cat makes a curve; the tail hooks tight |
| `startle` | Ears flat within 0.1 s, a jolt up and back on stiff legs (no wind-up), stretched thin, round eyes, narrow pupils, tail straight up; lands low and wide, wobbles out, recovers |
| `stretch` | Gathers itself (a squash), then up on all four paws where it sat and a little past the arch: the back arched high, head low, eyes closed, tail straight up; holds with a tremble; settles with a shake of the ears |
| `curl_sleep` | From a quiet sit it first kneads the board with its front paws (1.5 s, four presses). Sinks into a loaf curled to the tail side, head turned down onto its paws, tail wrapped round to the front, eyes closed to two arcs, glow dimmed and swelling with slow breathing |
| `wake` | Rises to sitting and on into a long upward stretch: chin up, the head rolled to one side, ears back, eyes squeezed shut, the tail standing; one ear flicks (the one with room beside it); then it settles with heavy lids |
| `hide` | Shrinks back and down behind its paws, squashing as it lands, ears flat, tail wrapped close; then the glow and the glass itself fade until mostly the upturned eyes are left |
| `peek` | From hiding: the head and one ear come up over the paws first, eyes wide, and it looks to one side, then the other (the eyes jump); the other ear follows, then the rest of the cat, slowly. From away: head and shoulders through the wall it left by, it turns to look at you, then hops in |
| `go_home`, `go_left`, `go_right`, `go_back` | Leans forward and gets up (tail and front first, haunches last), shifts its weight and steps off, turns where there is room, walks in its mood's style, steps-and-turns onto the spot, places its paws and sits (haunches, front, tail last) |
| `leave_left`, `leave_right` | Faces the wall, sinks into a planted crouch and compresses, then extends into takeoff. The tail follows from the base through the middle to the tip |
| `enter_left`, `enter_right` | Rings draw inward on the wall, the cat bursts out in the air, lands with a squash, its tail pulled through straight behind it, walks home, sits |
| `away` | Nothing drawn, light off |
| `float` | Gathers on four planted paws, rises about 1.3 cm at the 7 cm design height, bobs as its forepaws paddle in turn and its hind paws trail, then compresses and settles on the board over the 2.8 s gesture |

### Moods

| Mood | Posture | Face | Glow |
|---|---|---|---|
| `calm` | upright, tail in its J | lids relaxed, medium slit pupils | base mint |
| `curious` | leans a little forward, head up and tilted, ears forward, tail hooked tighter | wide open, large pupils | brighter, whiter rim |
| `playful` | chest low, hips wiggling, tail snaking | round pupils, lower lids raised | brighter, toward lime, ember pulsing |
| `sleepy` | sunk, head drooped, ears out, everything 15 % slower | lids more than half closed, slow blinks, nods | dimmer, toward lavender-blue |
| `wary` | pulled back and low, head down and turned aside, ears out and back, tail tucked | narrowed, slanted lids, narrow pupils, sideways gaze | dimmer, colder, sharper rim |
