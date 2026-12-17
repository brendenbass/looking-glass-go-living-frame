# Pass D | Float and wall hops

28 November 2026. GPT-6.2 Astra plan for Sol implementation. Work in the ember-2 entry and its comparison captures. Leave the approved ember, scene default and running frame untouched.

## Motion targets fixed before tuning

The recovered pass D ghost probe samples at 240 Hz. These calm reference values come from the frozen pass C copy. Scale distances with body height when repeating at the second supported height.

| Beat | Pass C reference | Pass D target |
|---|---|---|
| Float gather | Zero hip dip or squash. All paws lift at 0.27 s. | Show a planted gather for 0.12 to 0.30 s with 1.5 to 4% compression before lift. Keep the 2.8 s action. |
| Hover | Peak 1.34 cm. The upper 80% has a crest but no trough. | Keep peak within 15%. Show both a crest and trough in the upper 80%, with 0.08 to 0.25 cm peak-to-peak bob. |
| Paddles | Each paw travels 0.13 cm relative to the hips at the top. | Give each forepaw one or two strokes with at least 0.18 cm travel and left/right peaks at least 0.10 s apart. Ease out before contact. Let hind paws trail. |
| Float landing | Zero compression. Settles 0.29 s after contact. | Reach 1.5 to 4% compression within 0.15 s after first contact. Settle within 0.40 s by the probe's original thresholds. |
| Departure | Left gather lowers hips 0.63 cm over 0.82 s. Tail tip crosses 0.24 s after its root. | Keep the deliberate planted dip, add 2 to 5% compression and release into 1 to 3% extension around takeoff. Tail base, middle and tip follow in order. Keep at least 0.20 s root-to-tip crossing lag on the reference departure. |
| Arrival | Right entry has negligible landing compression. The hips reach their low point 0.47 s after contact. | Show 2 to 5% compression within 0.15 s after contact, then recover before walking. Keep the glow lead, visible tail clearance and wall-side ordering for entry and peek. |

## Implementation

1. Verify the recovered baseline against current pass C entry sources and retain checksums. Save ghost, forced-mood, parity and contract baseline results in scratch.
2. Use the float gesture clock and existing lift, tuck and carry channels in brain.ts. Shape planted preparation, rise, hover and descent. Use bounded airborne paw-pitch and hind-foot strokes in acting.ts. Apply volume-preserving compression through the existing body scale, with continuous entry and exit. Keep normal gestures and idle outside the new paths.
3. Use existing gather, air and land clocks for the wall hop. Keep foot contact solving and clearance in index.ts. Spread carry handoffs to tame the hop paw speed change. Shape tail motion along the existing chain so the tip finishes last. Clear phase-specific targets on interruptions and preserve the existing hidden/visible crossing contract.

## Acceptance and delivery

- Run the type check and all 57 entry checks. Compare fixed-step ghost traces and all five forced moods against matching baselines. No worse peak pop or paw slide. Standard pop ceiling 7.90, sleepy reference 8.45. Cap crossing duration increase at 0.30 s per matched route. Retain draw and triangle limits. Alternate frozen and candidate update-cost measurements in fresh processes to distinguish slowdown from machine variance.
- At both supported heights check both walls, depart, enter and peek. Sample floor contacts, visible skinned bounds, effect timing and last tail clearance. Interrupt float during gather, hover and descent and issue replacement commands during wall lead, air and landing. Verify smooth recovery, correct final side, visibility and planted feet. Compare equivalent interruptions against pass C.
- Use the recovered same-action parity harness with idle held off for unaffected actions in all moods. Check ordinary idle separately with deterministic seeds. Verify approved ember hashes. Record actual values and any misses in the handoff. Limit tuning to three correction rounds and stop when a round fails to improve the traces or poses.
- Export a short synchronized side-by-side recording of approved ember and finished ember-2 at real speed. Use matching camera, scale, seed, mood and command times. Include a grounded gesture, walk, float, exit and return with tail and feet in frame. Render offline if necessary. Decode the finished clip and inspect contact, lift and tail-clearance frames. Deliver the recording and before/after measurements without building, starting or restarting the live frame.
