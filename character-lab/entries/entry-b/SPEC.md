# entry-b: "Ember", a glass-dark ghost cat with moon-gold eyes

One sentence: a small sitting cat made of dark sea-glass, drawn by a pale rim of light, with two
oversized moon-gold slit-pupil eyes, a J-hooked tail whose hooked end glows like an ember, a body
that tapers into a short wisp instead of hind legs, and a small steady light inside its chest.

All lengths are design centimetres as written in `design.ts`; y is measured from the lowest point
of the body. The builder rescales the finished surface so that it is exactly 7.00 cm from lowest
point to ear tip (factor 0.978 with the current numbers) and then adds the hover. Every number
below is a named constant in `design.ts` unless another file is named.

## 1. Proportions

| What | Value | Share |
|---|---|---|
| Total height (wisp tip to left ear tip), built | 7.00 | 100 % |
| Hover (lowest point above the board, rest) | 0.50 | inside the 0–2 band |
| Head ellipsoid (w × h × d) | 3.60 × 3.00 × 3.16 | head height 42 % of total |
| Head with ears (chin to ear tip) | 4.4 | 61 % |
| Head centre height | 4.28 | |
| Ears: height above the skull | 1.7 | 24 % |
| Ears: base width × thickness, tip radius | 1.44 × 1.18, 0.19 | chunky cones, no thin sheets |
| Cheek tufts: reach beyond the skull | 0.5 each side, tip 0.34 across | head silhouette is widest low |
| Muzzle | 1.00 × 0.72 × 0.80, protrudes 0.35 | the profile is a cat's, not a ball's |
| Body (chest + haunch), neck to haunch bottom | 2.9 | 41 % (overlaps the head by 0.7) |
| Haunch width × depth | 3.04 × 2.64 | |
| Chest width | 2.20 | |
| Wisp (below the haunch) | 0.6 long, flicks 0.62 to the cat's right | |
| Front legs: shoulder to paw bottom | 2.0, radius 0.39 → 0.36, paw radius 0.46 | |
| Tail: centre-line length | 5.2 | 72 % of height |
| Tail radius root → tip | 0.44 → 0.34, tip bulb 0.39 | never under 6.8 mm thick |
| Eyes: width × height each | 1.00 × 1.22 | 28 % of face width each, 41 % of head height |
| Eye centres | x = ±0.80, 0.10 below the head centre, tilted 8° (outer corner up) | eye line below the midpoint |
| Gap between the eyes | 0.60 | |
| Pupil: width × height | 0.16 (needle) … 0.35 (calm) … 0.84 (round) × 0.84 … 0.97 | set in `motion.ts` |
| Nose | 0.26 × 0.18, 0.66 below the head centre | the only other face mark |
| Smallest features | catchlight 1.9 mm; needle pupil 1.6 mm (wary and startle only) | above the 1.5 mm floor |

Appeal targets taken from the playbook: head ≥ 0.40 of height (0.42), eye line at or below the
head midpoint, each eye ≥ 0.18 of face width (0.28), at least three rest-pose asymmetries (four).

## 2. Parts and where each attaches

Everything is modelled as signed-distance primitives and polygonised once at build time
(`sdf.ts`, surface nets, then projection onto the exact surface, normals from the field gradient).
Parts in one group are smooth-unioned, so the group is a single closed surface with no creases or
internal faces.

Main group (one surface):
1. Skull: ellipsoid, centre (0, 4.28, 0.12), radii (1.80, 1.50, 1.58).
2. Cheek tufts ×2: round cones from inside the cheek (±1.20, 3.90, 0.30), radius 0.56, out and down
   to (±1.92, 3.52, 0.24), radius 0.17. Blend into the skull.
3. Muzzle: ellipsoid (0, 3.56, 1.46), radii (0.50, 0.36, 0.40), on the lower front of the skull.
4. Ears ×2: flattened round cones, radius 0.72 → 0.19, 1.22 times thinner front to back. Left from
   (1.00, 5.25, 0.05) to (1.30, 6.98, 0.12); right from (−1.02, 5.23, −0.05) to (−1.56, 6.80, −0.45).
5. Chest: ellipsoid (0, 2.55, 0.05), radii (1.10, 0.95, 0.95). Its top is inside the skull.
6. Haunch: ellipsoid (0, 1.62, −0.25), radii (1.52, 1.02, 1.32). Blends into the chest.
7. Wisp: two round-cone segments from the haunch bottom (0, 0.95, −0.25) through
   (−0.22, 0.42, −0.05) to the tip (−0.62, 0.10, 0.12); radii 0.78, 0.42, 0.10.
8. Tail: six round-cone segments from the haunch back (0.15, 1.45, −1.30), sweeping back and to
   the cat's left along the ground line, then up: joints at (0.90, 1.05, −2.15),
   (1.80, 0.98, −2.42), (2.50, 1.35, −2.25), (2.80, 2.15, −2.00), (2.75, 2.95, −1.90), tip at
   (2.50, 3.42, −1.85). A "J". From its second joint on it stays more than 1 cm clear of the body.

Separate closed surfaces (they pivot inside the chest, so they can swing with no webbing):
9. Front legs ×2: a round cone from the shoulder (±0.62, 2.55, 0.62) down the front of the belly
   to (±0.60, 1.12, 1.00), ending in a mitten paw at (±0.60, 0.98, 1.04). The top is buried in the
   chest.

Painted in the body shader in the head's bind space (so always exactly on the surface): eyes,
pupils, lids, liner, catchlights, nose. Painted per vertex: inner-ear tint, ember on the hooked end
of the tail and on the wisp tip (`EMBER`), a faint lift on the paws.

## 3. Bones (16), identity rest rotations

```
root
└─ body_1            hips            (0, 1.60, −0.20)
   ├─ body_2         chest           (0, 2.50, 0.00)
   │  ├─ head        neck pivot      (0, 3.30, 0.05)
   │  │  ├─ ear_l                    (1.02, 5.40, 0.05)
   │  │  └─ ear_r                    (−1.05, 5.38, −0.08)
   │  ├─ paw_l       shoulder pivot  (0.62, 2.55, 0.62)
   │  └─ paw_r                       (−0.62, 2.55, 0.62)
   ├─ tail_1 → tail_2 → tail_3 → tail_4 → tail_5 → tail_6   (at the tail joints above)
   └─ wisp_1 → wisp_2                (0, 0.95, −0.25), (−0.22, 0.42, −0.05)
```

Skinning (`build.ts`): weights come from the same primitives that make the surface. The skull,
chest, haunch and legs are rigid; weights blend only in a narrow band where two primitives meet
(neck, waist, ear roots, tail root) and along the tail and wisp chains (two bones per vertex,
cross-faded around each joint). Four influences at most, normalised.

## 4. Palette (`materials.ts`; sRGB hex, the shader works in linear)

| Role | Hex |
|---|---|
| Glass core (body facing the viewer) | `#0a2229` |
| Glass core, top-lit side | `#17414c` |
| Rim light | `#a9f2df` |
| Halo, inner layer | `#52d6c2` |
| Halo, outer layer | `#3f7fe0` |
| Ember (tail end, wisp tip) | `#d6fff0` |
| Chest light | `#7fe9d0` |
| Inner ear tint | `#3aa79a` |
| Eye, lower half | `#fff4c8` |
| Eye, upper half | `#ffd77a` |
| Eye edge ring | `#e89a2e` |
| Pupil and eye liner | `#06141a` |
| Catchlight | `#ffffff` |
| Nose | `#f2a6a0` |
| Point light on the shelf | `#6fd6f2` |

Mood tints move the rim, the inner halo and the chest light part of the way (65 %, 52 %, 39 %)
toward: curious `#c9fff0`, playful `#d9f7a6`, sleepy `#8fa6ff`, wary `#bcd9ff`. Eyes stay gold in
every mood: they are the fixed point.

## 5. Glow, within 2 draw calls (budget 3)

| Draw | What | Blending |
|---|---|---|
| 1 | Body `SkinnedMesh`: main surface + two legs, one unlit shader material | opaque, depth write |
| 2 | Halo `SkinnedMesh` (`userData.shell = true`): offset surfaces of the same fields, back faces only | additive, no depth write |

- Body shader (no textures): dark glass core with a fixed world-space top-light gradient for
  volume; Fresnel rim (power 2.9, gain 0.95; view direction, so it is right in every view); a chest
  light computed from the distance between the view ray and a point inside the chest that follows
  `body_2`, so it sits inside the body with real parallax between the display's views; ember tint;
  eyes with their own soft spill onto the face. Tone mapping and colour space are the renderer's.
- Halo shells (`MESH`): an inner layer 0.30 cm off the whole main surface; a wide outer layer
  0.80 cm off, built separately for the tail and for everything else; one layer 0.26 cm off each
  leg. The tail has its own outer shell because one merged shell bridges the tail to the body and
  head, and those bridges stretch into shards when the tail moves; it fades in over the first 30 %
  of the tail so the two shells do not double up at the root. Shells are polygonised in "shell"
  mode (`sdf.ts`): vertices are projected only where the field has a clear gradient, the net keeps
  its own winding, normals come from the triangles, and a per-vertex quality fades the layer where
  it pinches.
- Halo shading: alpha = |N·V|^1.8 × layer strength (inner 1, outer 0.45, legs 0.8) × 0.34, so each
  shell fades to nothing at its own silhouette and the glow has no hard edge. Inner layer mint,
  outer layer blue and fainter: the glow cools as it leaves the body. Brighter and whiter round the
  ember.
- One `PointLight` (`index.ts`): 5.2 cd at rest, never asks for more than 5.9 (cap 6), range 14 cm,
  1.35 cm above the board and 1.15 cm in front of the hips. It follows the hips sideways but keeps
  its height, so the pool on the board does not burn out when the cat settles.
- Nothing in screen space, no textures, no canvases.

Triangles: body 6,548 (main 5,424, legs 2 × 560), halo 7,156 (inner 3,416, outer body 1,804, outer
tail 836, legs 2 × 552); total 13,704 of 15,000.

## 6. Identity features (five)

1. Oversized moon-gold eyes with vertical slit pupils that open to round: the brightest thing on it.
2. A J-hooked tail on the cat's left whose hooked end glows brighter, like an ember.
3. A dark glass body drawn by a pale sea-glass rim, with a small steady light inside the chest.
4. Wide-set chunky ears, the right one cocked outward, and cheek tufts that make the head widest low.
5. No hind legs: the haunch tapers into a short wisp that flicks to the cat's right, and it hovers.

## 7. Deliberate asymmetries (rest pose)

- Right ear leans out 19° (the left 10°), is swept back 15° and its tip is 0.18 lower.
- Tail entirely on the cat's left; wisp flicks to the cat's right (an S through the figure).
- Catchlights on the same side of both eyes (toward the cat's right, up).
- In idle (not in the bind pose): head rolled 2.5° toward the tail side, hips shifted 0.08 cm and
  rolled 0.8°.

## 8. Motion system (`motion.ts`, `springs.ts`, `index.ts`)

- `play`, `setMood`, `setLookTarget` only set goals. `update(t, dt)` does everything; `dt = 0`
  returns before touching anything.
- Pose targets are sums of layers: resting posture (idle / curl_sleep / hide) + a posture being let
  go of part by part (waking, peeking) + mood + gesture (a function of time since `play`, with
  anticipation and settle written into the curves) + idle events + breathing + look target +
  follow-through.
- Every bone channel (3 rotation, 3 translation) goes target → 40 ms first-order lag → exact damped
  spring (closed form, stable at dt = 0.5). Hips and chest 1.9–2.1 Hz, ζ 0.85; head 2.6 Hz, ζ 0.75;
  paws 3.4 Hz, ζ 0.6; ears 5 Hz, ζ 0.42; tail 2.3 → 1.7 Hz and ζ 0.6 → 0.45 down the chain; wisp
  1.9 and 1.7 Hz, ζ 0.5 and 0.42. So the loose parts overshoot and settle after everything else.
  Tail, wisp and ears also get a drag term from the body's and head's spring velocities.
- Look target: head takes half the yaw (asked yaw clamped to ±75°) and 42 % of the pitch, chest and
  hips a little, eyes the rest; behind the cat the turn fades out instead of flipping; a quarter of
  that while hiding, none while asleep.
- Floor: after the springs, the lowest point of every primitive is found from the bone matrices
  and `body_1` is lifted by a smooth, conservative amount if anything would pass 0.06 cm.
- Face and glow values (lids, lid slant, pupil, gaze, glow levels, tints) run through the same
  springs. A resting lid slant of −0.14 keeps a part-closed lid level on the 8°-tilted eyes.
- Randomness only from `ctx.random`. No allocation in `update`.
- The tail leaves the hips sideways, so it is lifted with roll (z); pitch only keeps the hook
  upright when the hips tip.

### Actions (one line each)

| Action | What it looks like |
|---|---|
| `idle` | Hovering sit, breathing (0.24 Hz), a 0.06 cm bob, tail tip and wisp drifting a few degrees; every 3.5–8.5 s exactly one small thing: a blink, a slow blink, one ear flick, a tail-tip curl, a glance or a slow tail swish. |
| `look_around` | Eyes go first, then head (38°) and chest: to its left, hold, across to its right, back to centre; ears swivel toward each side; 3.2 s. |
| `acknowledge` | Tiny dip, then ears snap up and forward, head lifts and tilts 9°, eyes widen, chest light and tail ember pulse; then one slow blink; 1.8 s. |
| `paw_wave` | Leans a little onto its left, swings the right foreleg out and up beside the cheek, rocks it three times, head tilted away, lower lids up; 2.5 s. |
| `lean_in` | Hips tip forward, chest and head push toward the viewer, face stays up, ears forward, pupils wide, tail lifts beside the head as a counterweight; holds, returns; 2.4 s. |
| `head_tilt` | Small counter-roll, then head rolls 24° to its right with one ear dropping and the tail tip curling the other way; holds, returns; 1.8 s. |
| `startle` | Ears flat back within 0.15 s and a 0.7 cm pop upward by 0.3 s, eyes round with needle pupils, forelegs out, tail straight up beside the head, glow flares; lands low, recovers by 1.3 s. |
| `stretch` | Front down and forward with forelegs reaching, hips up, tail rising over the hips with its tip curling over, eyes closed, ears back; holds; rises with a small shake of the ears; 3.2 s. |
| `curl_sleep` | Sinks 1 cm onto the board (the wisp folds up into the body), a low loaf turned a little to its right, head down on its forelegs, tail wrapped round its left side to the front, eyes closed to two arcs, glow dimmed and swelling with slow breathing (0.15 Hz); now and then a dream twitch. |
| `wake` | Eyes half open, one ear flicks, the head lifts, then body, legs and tail let go in turn, a small upward stretch, heavy lids for a moment; ends in idle; if it was not asleep: a small shiver and shrug; 2.4 s. |
| `hide` | Ducks in 0.3 s: sinks, chest and head drop, ears flat sideways, tail wraps to the front; then the glow fades over a second until mostly the dimmed, half-lidded, upturned eyes are left; sometimes a slow sideways glance. |
| `peek` | One ear comes up, then the head, eyes wide and darting left and right while the body stays low and dim; then the rest follows and the glow returns; ends in idle; 2.6 s. |

One-shots return to the resting state they started from. Started from `curl_sleep`, a one-shot
first wakes (0.6 s lead-in) and ends in `idle`. Started from `hide`, it plays at 60 % size, low.

### Moods (one line each)

| Mood | Posture | Face | Glow |
|---|---|---|---|
| `calm` | upright, tail in its J, slow tail-tip drift | lids relaxed and level, medium slit pupils | base mint, steady |
| `curious` | leans 5° forward, head up and tilted 6°, ears forward and tall, tail hooks tighter and higher | wide open, pupils large | 12–15 % brighter, whiter rim |
| `playful` | chest low, hips wiggling, tail swishing wide at 0.8 Hz, ears up | round pupils, lower lids raised | 22–30 % brighter, rim toward lime, ember pulsing |
| `sleepy` | sunk 0.25 cm, head drooped 12°, ears relaxed outward, tail low, everything 15 % slower | lids more than half closed and drooping outward, long slow blinks, nods | 30–40 % dimmer, toward lavender-blue |
| `wary` | pulled back and low, head down and turned 9° aside, ears back and out, tail tucked, tip twitching | narrowed, slanted lids, needle pupils, sideways gaze | 20–30 % dimmer, colder, sharper rim |
