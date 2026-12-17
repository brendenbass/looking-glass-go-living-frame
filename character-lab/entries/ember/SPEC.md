# ember: entry B's ghost cat with a whole body (contract 3)

One sentence: the same small cat of dark sea-glass drawn by a pale rim, with two oversized
moon-gold eyes and a hooked tail that glows at its end, now on four legs: it sits at the glass,
gets up, walks on planted paws, and hops through the side walls with a ripple of light.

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
- Carves (`CARVES`, 1 Dec 2026): two thin ellipsoids cut out of the body after the union, one in
  the slot between each front elbow and the hind knee behind it (about 0.25 cm apart standing, less
  than two mesh cells). Without them the mesh bridged the slot with skin skinned to both legs, which
  a raised front paw dragged up and folded. They shave under 0.1 cm off the elbow's back and the
  knee's front, out of sight between the legs.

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

Skin weights (`build.ts`) come from the primitives. Skull, chest and paws are rigid. Along every
chain (spine, neck, each leg, the tail) the weights are quadratic B-splines over the segments: at a
joint the two neighbours share it half and half, in the middle of a segment the neighbours still
hold an eighth each. The weights are C1, so a bend is spread over three bones and is a curve, never
a crease. Four influences at most. Under the chest, where the two elbows meet the chest's fillet,
skin that both front legs claim follows the chest instead (1 Dec 2026), so a raised paw cannot drag
it up.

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
| 2 | Halo `SkinnedMesh` (shell): six glow shells and nine floor pools | additive, back faces, no depth write | 3,654 |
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

Nothing in screen space, no textures, no canvases.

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
targets for 75 channels (`acting.ts`), runs them through a spring bank (`math.ts`: 40 ms lag, then
a closed-form damped spring per channel; body 2 Hz well damped, head 2.6 Hz, ears 5 Hz at 0.42
damping, tail 2.4 to 1.7 Hz at 0.62 to 0.45 down the chain), and solves the pose (`pose.ts`).

- **Spine and head:** absolute pitch, yaw and roll per part in the cat's frame, so the head stays
  level when the hips move.
- **Legs:** front legs two-bone IK to the paw; hind legs lay the foot down at an angle, then
  two-bone IK to the hock. Elbows and knees splay out and up as the body comes down. A nearly
  straight leg stretches (up to 30 %) instead of snapping.
- **Tail:** ten bends (up, and to the side) in the cat's frame, eased onto the floor, turned into
  twist-free bone rotations. The three resting tails share their first six bends; between "wrapped"
  and "carried" the tail rises before it uncurls.
- **Paws** (`gait.ts`, after the bench's reference cat): planted points on the floor in stage
  coordinates; a four-beat lateral walk (hind left, fore left, hind right, fore right); each step is
  a fixed arc 6 % of the height high, aimed where the body will be (the feet look ahead along the
  turn); a long step takes longer. Planted paws never move: measured slide 0.02 cm.
- **The walk's body:** hips sway toward the supporting side, pelvis and chest counter-rotate, a
  small bob twice per stride, the tail waves against the hips, a swinging paw rolls through. 6.4 cm/s
  at 7 cm (it scales with the square root of the size).
- **Floor:** a smooth, conservative lift keeps torso, head and haunches above the board; the tail is
  eased onto it; paws near the floor lie flat.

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

It stands 0.45 cm further back than it sits (the head comes forward as it gets up, so it stays
close to the glass). On the last step the paws go to their sitting places and the body settles onto
them. The tail lies toward the open side (it mirrors at the right spot), and one-sided gestures use
the side away from a near wall.

### Actions

| Action | What it looks like |
|---|---|
| `idle` | Sits facing the viewer, breathing, the tail tip drifting; every 3 to 8 s one small thing: a blink, a slow blink, an ear flick, a tail-tip curl, a glance, a tail swish |
| `look_around` | Eyes first, then head (40°) and chest: to its left, hold, across to its right, back |
| `acknowledge` | A tiny dip, then ears up and forward, the head lifts and tilts, eyes widen, chest light and ember pulse; one slow blink |
| `paw_wave` | Leans onto one foreleg, raises the other beside its cheek (elbow down and a little forward, the forearm in front of the chest's edge, so nothing opens between them), rocks it three times |
| `lean_in` | Tips toward the viewer from the hips, face up, ears forward, pupils wide; the head comes about 1 cm through the glass |
| `head_tilt` | A small counter-roll, then the head rolls 24° with one ear dropping |
| `startle` | Ears flat within 0.15 s, a jolt up and back on stiff legs, round eyes, narrow pupils, tail straight up; lands low, recovers |
| `stretch` | Up on all four paws where it sat, the back arched high, head low, eyes closed, tail straight up; holds; settles with a shake of the ears |
| `curl_sleep` | Sinks into a loaf curled to the tail side, head turned down onto its paws, tail wrapped round to the front, eyes closed to two arcs, glow dimmed and swelling with slow breathing |
| `wake` | Rises to sitting, one ear flicks, a small upward stretch, heavy lids for a moment |
| `hide` | Shrinks back and down behind its paws in 0.3 s, ears flat, tail wrapped close; then the glow and the glass itself fade until mostly the upturned eyes are left |
| `peek` | From hiding: comes up slowly, eyes wide and darting. From away: head and shoulders through the wall it left by, it turns to look at you, then hops in |
| `go_home`, `go_left`, `go_right`, `go_back` | Gets up, turns where there is room, walks, steps-and-turns onto the spot, sits |
| `leave_left`, `leave_right` | Goes to face the wall, sinks into a crouch with a wiggle of the hips, springs, arcs through the wall nose first, tail last |
| `enter_left`, `enter_right` | Rings draw inward on the wall, the cat bursts out in the air, lands with a squash, its tail pulled through straight behind it, walks home, sits |
| `away` | Nothing drawn, light off |
| `float` | Drifts 1.4 cm off the floor, paws hanging, hangs with a slow roll, settles back |
| show settings (offline only) | Not part of the contract: `setShow({ home, periodS, leaveZ })` for the loop maker's weather show (step 3). `home` moves where `go_home` and entries walk to (and puts the cat there at once); `periodS` makes breathing and the tail tip's drift one rhythm repeating every `periodS` seconds, awake or asleep, with no dream moments while it dozes, so one breath of the doze loops exactly; `leaveZ` makes a hop out launch with the locator at that depth or further back (it walks round behind the projector). With a home set, paws settle to within 0.005 mm of their places (0.1 cm otherwise), so the cat comes home to the very pose it left |
| `tap` (offline only) | Not a contract action: the loop maker's `--action tap` (`playExtra("tap")`), reported as `idle`. Looks down at a button beside its right paw, lifts the paw over (elbow out to the side, clear of the haunch), presses, holds about half a second, puts it back, looks up; 3.6 s, sitting at both ends. `tapButton()` says where the button is |

### Moods

| Mood | Posture | Face | Glow |
|---|---|---|---|
| `calm` | upright, tail in its J | lids relaxed, medium slit pupils | base mint |
| `curious` | leans a little forward, head up and tilted, ears forward, tail hooked tighter | wide open, large pupils | brighter, whiter rim |
| `playful` | chest low, hips wiggling, tail snaking | round pupils, lower lids raised | brighter, toward lime, ember pulsing |
| `sleepy` | sunk, head drooped, ears out, everything 15 % slower | lids more than half closed, slow blinks, nods | dimmer, toward lavender-blue |
| `wary` | pulled back and low, head down and turned aside, ears out and back, tail tucked | narrowed, slanted lids, narrow pupils, sideways gaze | dimmer, colder, sharper rim |
