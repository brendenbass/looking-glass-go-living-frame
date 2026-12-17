# entry-a report: "Wisp", a ghost cat

(Saved by the orchestrator from the worker's final message: the worker's own write of this file was refused by the harness, so it returned the text instead. The text below is the worker's, unedited.)

Two workers built this entry. The first wrote the spec, the rig, mesh, materials and motion, and ran passes 1–5 and round 1 of pass 6; usage ran out during pass 6. For that work my source is their HANDOFF.md (passes, rounds used, measured numbers, known problems). I am the second worker: I reviewed pass 6 round 1, ran pass 6 rounds 2 and 3, brought SPEC.md in line with the code, made the final check and captured the final sheets.

## Design in a few lines
A small sitting cat spirit hovering 3 mm above the shelf board.
- **Shape:** a pear-shaped body (wide haunches, narrow chest), a big head with wide cheeks (about 38 % of the height, about 57 % with the ears), tall triangular ears with rose inner ears (the left one notched), and a question-mark tail on the cat's right.
- **Colour and glow:** the body is deep sea-glass teal, dark in the middle and luminous at the edge (a Fresnel rim), with an additive halo.
- **Eyes:** the only warm, bright things in the recess are the two oversized gold eyes (1.0 cm across on a 7 cm cat), with vertical slit pupils whose width is the mood dial. So the eyes are what you see first.
- **Motion:** mostly still, then one small deliberate thing.

SPEC highlights (all numbers are named constants in design.ts / motion.ts):
- **Body surface:** one closed signed-distance surface (ellipsoids and round cones, smooth-unioned), meshed with surface nets at 0.14 cm. It is skinned from the same parts, so parts stay rigid and only the joins and the tail bend.
- **Three draws:**
  - body: Lambert, plus emissive vertex glow and a Fresnel rim; alpha 0.97, rising to 1 at the rim;
  - halo shell: the same field inflated 0.24 cm, additive back faces, pow(|n·v|), so there is no hard edge;
  - face shell: eye lenses, pupils, catchlights, eyeliner rings and nose as unlit geometry.
- **Light:** one PointLight low in the hips makes the glow pool on the board. Nothing is computed in screen space.
- **Rig:** 23 bones (the required set plus body_3, leg_*, lid_*, eye_*, pupil_*, tail_5 and tail_6), all with identity rest rotations.
- **Five identity features:** big notched ears with rose insides; gold slit-pupil eyes; a question-mark tail; a pear sitting silhouette with mittens; a dark-centred glowing body that lights the shelf.
- **Asymmetries:** the tail is on the right only, the left ear is notched, the left paw sits 0.12 cm further forward, the head rests tilted 3° toward the tail and the right ear is turned 4° further out, and both catchlights are on the same side.
- **Motion system:**
  - every channel is an exact closed-form damped spring;
  - the target is built in layers: resting posture, mood, action curves with anticipation and settle, idle events, breathing, look (the eyes lead) and follow-through on the ears and tail;
  - each play() cross-fades the target over 0.18 s;
  - a CPU floor guard keeps every skinned vertex at or above 0.03 cm.

Files (all in character-lab/entries/entry-a/):
- index.ts: factory, channels to bones, floor guard, shading, light
- build.ts: skeleton, body/halo/face geometry, eyes
- sdf.ts: signed-distance parts, skin weights, halo field
- mesher.ts: surface nets
- materials.ts
- motion.ts: pose system, actions, moods, idle events
- spring.ts
- design.ts: every constant
- SPEC.md, REPORT.md, HANDOFF.md

## Final check
`npm --prefix character-lab run check -- entry-a`: **36 pass, 0 warn, 0 fail.** There are no WARNs to explain.

| Measure | Value |
|---|---|
| Triangles | 14,496 of 15,000 (face shell 1,580; body + halo 12,916, about 10.3k + 2.6k) |
| Draw calls | 3 (body, halo shell, face shell) |
| Bones | 23 |
| Textures | 0 (0 canvases) |
| Worst pop, Δω | 0.82 rad/s, ear_l at 65.00 s, after setMood(wary) (limit 20, warn 10) |
| Worst pop, Δv | 0.34·H/s, body_1 at 58.09 s, after play(startle) (limit 3) |
| Worst scale-rate jump | 3.04 /s, pupil_l (limit 10) |
| Idle stillness | fastest bone 5.85 °/s on average over 30 s; least motion in any 1 s window 1.59° (minimum 0.1°) |
| Idle hover | lowest point 0.271 to 0.369 cm |
| Lowest point in the fuzz run | 0.030 cm (the floor guard margin) |
| Rest | height 7.00 cm, lowest point 0.32 cm, width 4.07 cm, depth 4.41 cm; widest during motion ±3.25 cm, highest 7.52 cm |
| Factory / update | 143 ms / 26.8 µs |

## Passes
Correction rounds used, out of 3 per pass:

| Pass | Rounds used |
|---|---|
| 1, spec | n/a |
| 2, skeleton and blockout | 1 |
| 3, form | 1 |
| 4, glow and material | 3 |
| 5, eyes and face | 3 |
| 6, motion | 3 |

Every pass is now closed.

**Pass 1, spec** (earlier worker): SPEC.md written. The earlier worker notes that the full rig, mesh, materials and motion were then written in one go, and passes 2–6 were used as review gates.

**Passes 2 and 3** (earlier worker, 1 round each): the handoff records only the round counts, not what the sheets showed or what was fixed.

**Pass 4, glow and material** (earlier worker, 3 rounds, limit reached): the handoff records only the round count. Current state: subtle with the lights on, clearly present with the lights off, a soft halo, and the glow pools on the board.

**Pass 5, eyes and face** (earlier worker, 3 rounds, limit reached): the handoff notes that the dark eye rims (socket scale 1.25) are heavy and read a bit like spectacles. They were left as they are because the round limit had been reached.

**Pass 6, motion:**

Round 1 (earlier worker; I reviewed it and kept it).
- Changes: curl_sleep was redesigned as a lying loaf, and paw_wave now lifts the left paw up and out beside the cheek.
- On the sheets:
  - paw_wave read from the front and in the onion strip.
  - curl_sleep read as asleep from the front. From the side and three-quarter views it was a play bow (rump raised by about 1 cm) with the tail sticking out stiffly.
- Why kept: no earlier copy survived to compare against, and the earlier worker had judged it better than the round before.

Round 2 (kept). Each problem, the fix, and the result:
- **curl_sleep looked like a play bow.**
  - Fix: the hips now pitch 10° instead of 52°, and the chest folds 32° forward over forepaws tucked back. The body sinks onto the board, the rump stays down, and the tail lies forward on the board. Because the body now sinks, the PointLight is dimmed by (height / rest height)² so the pool does not become a hot spot.
  - Result: compact and low in all views.
- **lean_in was almost identical to idle from the front.**
  - Fix: it now leans 36° and comes 0.7 cm closer (was 20° and 0.45 cm), with the head counter-pitched and a 9° tilt. From the front the head drops, grows and tilts.
  - Result: lean_in reads in all four silhouettes.
- **A lid goal above 1** (curious 1.12, startle 1.28) stretched the lens out through the skin round the socket, leaving a ragged dark edge that was clearest from three-quarter right.
  - Fix: the lid goal is clamped at 1.0.
  - Result: the eye edges are clean.

Check after round 2: 36/0/0.

Round 3 (kept; the last round):
- **Curious and playful looked alike in a still frame.**
  - Fix: playful now leans its chest forward over its paws, cocks its head the opposite way to curious, and raises its tail.
  - Result: the two moods now differ by tilt direction, lean and mint colour.
- **Peek at +0.6 s looked the same as hide.**
  - Fix: the head and neck lift early, so the face looks out level while the body is still low.
  - Result: the peek row now differs from the hide row.
- **In hide, the tucked tail showed through the 60 %-opaque body.**
  - Fix: hide now fades to 72 %.
  - Result: less of the tail shows through.

Check after round 3: 36/0/0.

Rubric on the final sheets:
- **Silhouette:** yes. It is unmistakably a cat in all four views (rest row), and the actions differ. The closest pairs are idle, acknowledge and wake, which differ only by head tilt and lids.
- **Eyes:** yes. They come first in both presets, also from three-quarter, and stay on the head's surface.
- **Glow:** yes. Spectral with the lights on, clear in the dark, the pool shows on the board, and there is no banding in the halo.
- **Form:** mostly. In hide and peek the body is see-through, so overlapping inner parts still show faintly.
- **Appeal:** yes. Big shapes and an asymmetric rest pose; the eye rings are heavy.
- **Motion:** yes. The onion strip is smooth with no snaps, and the ears and tail follow through.
- **Checks:** no FAIL, no WARN.

## Still weak (honest list)
- **The eye rings look like round spectacles.** It is worst when the lids are half shut (sleepy, wake), because the dark ring stays a full circle. This is a pass 5 (face) problem, and that pass is closed.
- **curl_sleep is a loaf, not a real curl.** From the side it is a forward-sloping loaf with the head turned away from that camera, and the tail wraps only partly. A true curl would need a different hip rig.
- **The body is still see-through in hide and peek.** At 72 % opacity the tucked tail and paws show faintly through it (grey shapes in the silhouette sheet).
- **acknowledge and wake look close to idle in a still frame.** They read in motion (nod, blink, ears).
- **Peek ears:** the held-back right ear sticks out sideways and back, like a fin, in the side view.
- **Faint shading bands** on the head from the surface-nets mesh. Minor; visible close up with the lights on.
- **Little triangle headroom:** 14,496 of 15,000. Any extra geometry would need a coarser BODY_CELL.
- **Weaker "eyes wide" beats:** in curious, lean_in and startle, wide eyes now come only from round pupils and brightness, because the lid clamp removed the over-open.

## What I could not verify
- **Earlier rounds:** what the sheets showed in passes 2–5 and in the rounds before mine. The earlier worker's per-round copies were gone, and the handoff records only round counts and known problems.
- **Moods:** they are not on the bench's sheets, which all run in calm. I checked them in the live view with snapshots in front, side and three-quarter right, lights on and off, but the owner will not see them on the sheets.
- **The real display:** I did not see how it looks on the holographic display itself (45–66 views across 54°). I judged from the bench's preset cameras only, up to ±45° and the side view.
- **Long idle stretches:** the checks confirm idle is never frozen, and I saw single events in the live view, but I did not watch idle for minutes.

## Bench notes
Nothing in the bench looked wrong. One note: `__lab.snapshot({save:true})` writes live-*.png next to the sheets in captures/<entry>/. I moved every such file out to my scratchpad, so only the four sheets remain there.
