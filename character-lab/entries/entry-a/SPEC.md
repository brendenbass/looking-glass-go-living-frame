# entry-a: "Wisp", a ghost cat — character spec

A small sitting cat spirit that hovers a few millimetres above the shelf board. Deep sea-glass
teal body that is darker in the middle and luminous at its edges (a Fresnel rim), a soft additive
halo, and two big warm-gold eyes with vertical slit pupils: the only warm, bright thing in the
recess, so they are what you see first from across a room. It is mostly still; then it does one
small deliberate thing.

All numbers are design centimetres for the 7 cm cat (floor y = 0, facing +z, cat's left = +x).
Every number below is a named constant in `design.ts` (motion numbers in `motion.ts`); the build
scales the finished mesh so the height is exactly `ctx.targetHeight` and the lowest point sits at
`HOVER_CM`.

## Proportions

| Item | Value | Share / note |
|---|---|---|
| Height, lowest point to ear tips | 7.0 | fitted exactly after meshing |
| Hover (rest lowest point) | 0.32 | inside the 0–2 cm band; idle bob ±0.05 |
| Head (crown to chin, no ears) | ≈ 2.7 (centre y 4.60, radii 1.62 × 1.34 × 1.30, cheeks below) | ≈ 38 % of height; ≈ 57 % with ears |
| Face width (with cheeks) | ≈ 3.3 | wider than the body: baby schema |
| Eyes | visible radius 0.50 (Ø 1.0), centres x ±0.70, y 4.50 | each eye ≈ 0.30 of face width; eye line just below the head's middle |
| Eye lens | sphere of radius 1.1 about a centre inside the head; bulges at most 0.08 out of the surface | the lens rim is sunk under the skin, the socket exposes a clean circle, so it always sits on the surface |
| Eye socket and ring | socket radius 0.625 (1.25 × the eye); dark ring from 0.49 to 0.65 lying on the head surface | gives the eye a crisp outline |
| Pupil | vertical vesica, half-height 0.33, half-width 0.11 at calm, 0.07 (slit) to 0.25 (round) | width is the mood dial |
| Catchlight | Ø ≈ 0.23, upper-left (toward the stage key light) on both eyes | |
| Ears | base half-width 0.72, half-thickness 0.40, base (±0.80, 5.30) to tip (±1.28, 7.30), tip radius 0.13 | ≈ 1.4 above the crown; tilted 13° out, opening turned 18° out |
| Body | hips 1.36 × 0.92 × 1.25, haunches 0.74 × 0.68 × 1.02 at x ±0.88, chest 1.06 × 1.18 × 1.0 tilted 10° | pear: wide haunches, narrow chest |
| Forelegs | round cones r 0.37 → 0.29 from shoulder (±0.56, 2.25) to wrist (±0.58, 0.70) | short sturdy columns |
| Front paws | 0.37 × 0.24 × 0.46 at z 1.16 (left) / 1.04 (right) | pale "mittens" |
| Tail | 6 segments, length ≈ 4.8, radius 0.40 → 0.27; base at the back, sweeps to the cat's right, rises to a curled tip at y ≈ 3.4 | a question mark beside the body |

## Parts (signed-distance primitives, smooth-unioned into one closed surface)

| Part | Primitive | Bone | Blend into body (cm) |
|---|---|---|---|
| hips, haunches ×2, hind feet ×2 | ellipsoids | `body_1` | — / 0.30 / 0.16 |
| chest | ellipsoid, tilted | `body_2` | 0.50 |
| neck | ellipsoid | `body_3` | 0.40 |
| head, cheeks ×2, muzzle | ellipsoids | `head` | 0.40 / 0.30 / 0.20 |
| ears ×2 (left ear has a notch) | flattened round cones (notch: subtracted sphere) | `ear_l`, `ear_r` | 0.16 |
| forelegs ×2 | round cones | `leg_l`, `leg_r` | 0.25 |
| front paws ×2 | ellipsoids | `paw_l`, `paw_r` | 0.14 |
| tail ×6 | chained round cones | `tail_1`…`tail_6` | 0.30 at the base, 0.14 between segments |
| eye sockets ×2 | subtracted (cylinder outside the lens sphere) | `head` | 0.05 |

The surface is meshed with surface nets on a 0.14 cm grid, every vertex projected onto the true
surface, normals from the field gradient. Skin weights come from the same primitives: each bone's
weight falls off as `exp(-(d_part - d_min) / soft)`, so each part is rigid inside and blends only
in its fillet (soft widths: ears 0.06, paws 0.08, head 0.10, legs 0.10, hips 0.12, neck 0.16,
chest 0.18, tail 0.22).

## Bones (23)

`root` → `body_1` (hips) → `body_2` (chest) → `body_3` (neck) → `head` → `ear_l`, `ear_r`,
`lid_l` → `eye_l` → `pupil_l` (and `_r`); `body_2` → `leg_l` → `paw_l` (and `_r`);
`body_1` → `tail_1` → … → `tail_6`. All rest rotations identity. `lid_*` sit at the lens centre and
only scale (blink, squint; never above 1, so the lens never stretches out through the skin);
`eye_*` sit at the same point and only rotate (gaze); `pupil_*` sit on the lens and only scale
(dilation).

## Palette (sRGB)

| Use | Hex |
|---|---|
| body albedo / core glow | `#7fb0b4` / `#1d5560` |
| rim (Fresnel) / halo / shelf light | `#a6f0e8` / `#4fd0c8` / `#a4ebe2` |
| inner ear (glow) / nose | `#e9a0b4` (`#b85a78`) / `#f3a6b4` |
| mittens, muzzle, chest blaze | `#c9eeee` (glow `#3f8c8e`) |
| brighter tail tip glow | `#3fa6a0` |
| eyeliner ring and socket | `#16282c` (glow `#03090b`) |
| iris core → mid → outer → rim → edge | `#fff6d0` → `#ffd166` → `#f29a2e` → `#8a4214` → `#2a1406` |
| pupil / catchlight | `#06161a` / `#ffffff` |

Moods tint the rim and glow (`MOOD_GLOW`): curious brighter aqua, playful mint and brighter, sleepy
dimmer and bluer, wary dimmer and cooler.

## Glow in three draws

1. **Body** (`SkinnedMesh`, Lambert + a small shader patch): albedo from vertex colours so the stage
   lights give it form; emissive from a per-vertex glow colour; a Fresnel rim adds pale aqua at the
   silhouette. Alpha 0.97 in the middle rising to 1 at the rim ("slightly translucent"; `hide` fades
   it further), depth write on, front faces only. No textures.
2. **Halo** (shell, `SkinnedMesh` on the same skeleton): the same field inflated 0.24 cm (the ears
   only 0.10, so the glow hugs them), meshed coarsely on a 0.34 cm grid, back faces only, additive,
   brightness `pow(|n·v|, p)` so it is strongest at the body's edge and fades to nothing at its own
   edge. No hard edge, view-independent per point, no screen space.
3. **Face** (shell, `SkinnedMesh`): eye lenses, pupils, catchlights, eyeliner rings and nose as real
   geometry, unlit and opaque (`MeshBasicMaterial`, vertex colours).

Plus one `PointLight` low inside the hips (the bench caps it) so the glow pools on the board. When
the body sinks (curl_sleep, hide) its intensity is scaled by (height / rest height)², so the pool
stays soft instead of turning into a hot spot.

## Identity features (5)

1. Big upright triangular ears with glowing rose inner ears (left ear notched).
2. Oversized round gold eyes with vertical slit pupils that widen and narrow with mood.
3. A question-mark tail rising beside the body on the cat's right, tip curled inward.
4. Sitting-cat pear silhouette with wide cheeks and pale mittens, hovering just off the board.
5. Dark-centred spectral teal body with a luminous rim and soft halo; its glow pools on the shelf.

## Deliberate asymmetries

- Tail on the cat's right side only.
- Notch in the left ear.
- Left front paw 0.12 cm further forward than the right.
- Idle rest pose: head tilted 3° toward the tail side, right ear turned 4° further out.
- Both catchlights on the same side (upper left as seen from the front).

## Actions (one line each)

| Action | Look |
|---|---|
| idle | Hovers and breathes; one small thing every few seconds: slow blink, ear flick, tail-tip curl, glance, a shift of the head tilt, a paw shift. |
| look_around | Eyes lead, head turns to its left and holds, then sweeps right, ears swivel with it, back to centre. |
| acknowledge | Ears perk, small head tilt and nod, slow blink with a warm brightening of the glow. |
| paw_wave | Shifts weight right, left mitten lifts up and out beside the cheek and waves twice from the wrist, lowers, settles. |
| lean_in | Small pull back, then hips and chest lean 36° toward the viewer and come 0.7 cm closer, head counter-pitched so the face stays on the viewer with a 9° curious tilt, ears pricked, pupils round. |
| head_tilt | Quick counter-dip, then a 22° head tilt with the ears following, hold, back. |
| startle | Jumps up, ears flatten, tail shoots up, pupils go round, glow flashes, settles with overshoot. |
| stretch | Front paws reach forward, chest dips, chin up, eyes shut in bliss, tail up and quivering. |
| curl_sleep | Sinks onto the board into a low loaf: rump down, chest folded 32° forward over tucked forepaws, head drooped and turned toward the tail, ears relaxed out, tail lying forward round the right side, eyes shut, slow deep breathing, glow dims and breathes. |
| wake | From sleep: head lifts, small forward stretch of the forepaws, eyes open with one slow blink and an ear flick, back to sitting. Awake: a little stir. |
| hide | Ducks low, ears flat back, tail tucked, the body fades to 72 % and the glow dims; eyes still peek. |
| peek | Eyes brighten first, the head and neck lift early so the face looks out over the edge while the body is still low, ears rise one at a time, glance left and right, then up to idle. |

## Moods (one line each)

| Mood | Look |
|---|---|
| calm | Upright, ears up, oval pupils, slow breath, standard glow. |
| curious | Ears forward, head up and tilted toward the tail side, round pupils, tail tip curled forward, brighter. |
| playful | Chest forward over the paws, head cocked the other way, ears forward, big round pupils, tail raised and swishing, quicker bob, brighter and minty. |
| sleepy | Head low, ears drooping out, eyes half shut, slower deeper breath, dimmer and bluer. |
| wary | Crouched lower and back, ears turned out and back, slit pupils, narrowed eyes, tail low with a twitching tip, cooler. |

## Motion system

Every channel (Euler angles per bone, `body_1` offset, lid and pupil scales, glow levels) is an
exact damped spring (closed form, stable for any dt, nothing moves at dt = 0). Each frame builds a
target pose = resting posture (blended by sprung weights) + mood layer (sprung weights) + action
layer (keyed curves with anticipation and settle) + idle events + breathing + look layer (eyes lead,
head and neck follow, clamped; targets behind or overhead fade out instead of flipping) +
follow-through (ears and tail driven by their parents' angular velocity). On every `play` the
target is cross-faded from its last value over 0.18 s. Tail and ear springs are softer and
underdamped further out, so they lag and overshoot. A floor guard skins the body on the CPU each
frame and lifts `body_1` if any vertex would go below 0.03 cm.
