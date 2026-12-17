# Plan: polishing how the cat moves

Written by the orchestrator (Claude Fable 5.2) on 27 Nov 2026 at 23:40 EST. **Status: go-ahead given at 23:44.** Shown the short version and the three choices, the owner answered: "Do whatever you think is best. Just keep working until you complete all your tasks. Do your best." So the orchestrator's defaults stand (see "Decisions", at the end): no mouth; a Fable 5.2 worker for passes A, C and D, Opus 5.5 for pass B; all four passes, one after another, each reviewed by the orchestrator before the next starts. The default cat in the scene still changes only when the owner says so.

**Progress log** (the orchestrator adds a line per pass):
- Pass A: started 27 Nov 2026 at 23:45. **Built (Fable 5.2 worker) and reviewed by the orchestrator on 28 Nov 2026 at 00:44.** Re-run by the orchestrator: bench type-check clean; `check -- ember-2` 57 pass, 0 warn, 0 fail; no file in `entries/ember/` changed. Looked at: `captures/compare-ember-vs-ember-2/silhouette.png` (the gestures now differ clearly: the turn in `look_around`, the raised tail in `acknowledge`, the paw clear of the head in `paw_wave`, the low `lean_in` with the tail laid round, the larger `head_tilt`). Builder's numbers, not re-measured: gestures reach their pose 20 to 40 % sooner with 3 to 6 % overshoot and longer holds; silhouette difference from idle rose from 9-28 % to 24-31 % for the six weakest; the eyes now rest 73-95 % of the time and jump between rests; worst pop unchanged at 9.12 rad/s per step (it is in the walk); update cost 14-15 µs (13 before). Idle is unchanged. Details: `entries/ember-2/HANDOFF.md`.
  - Open, for the owner's eyes on the Go: whether a 48° head turn in `look_around` (which hides the far eye for a second) is too much, whether three blinks in that gesture read as blinky, and whether a 3-5 % soft-body squash reads at all.
  - To see `ember-2` in the scene, the scene has to be rebuilt first (`./frame build`, then a start with `--page "cat=ember-2"`); the page built at 23:29 on 27 Nov does not contain it.
- Pass B (walk and changes between postures, Opus 5.5 worker): started 28 Nov 2026 at 00:45. Budget set from pass A's findings: no new pop above 9 rad/s per step (the walk's existing kink sits at 9.12, just under the bench's warning line at 10). **Built and reviewed by the orchestrator on 28 Nov 2026 at 02:07.** Re-run by the orchestrator: bench type-check clean; `check -- ember-2` 57 pass, 0 warn, 0 fail; worst pop 7.90 rad/s per step (a hop's paw, pass D's ground; the walk's 9.12 kink is gone); paw slide 0.00 cm over 3,129 contacts; update cost 16.8 µs; every travel under 9.1 s; no file in `entries/ember/` newer than 27 Nov 17:21 except this plan. Looked at: `captures/compare-ember-vs-ember-2/walk.png`, `captures/ember-2/walk.png` and `crossing.png` (the cat walks on four placed paws, the head stays level across the strip, the wall hop and its effect are intact). Builder's numbers, not re-measured: four gaits from one step machine (calm walk 5.6 cm/s, wary stalk 3.5, playful trot 6.8, sleepy 4.4) with even footfalls hind-left, fore-left, hind-right, fore-right; shoulder blades travel 0.19 cm on the chest (0.29 in the stalk); head bob down from 0.114 to 0.014 cm; the tail trails the rump by 117° (middle) and 170° (tip); sitting down goes haunches, front, tail last; no paw steps after the cat is down. Details: `entries/ember-2/HANDOFF.md`.
  - Open, for the owner's eyes on the Go: whether 0.2 to 0.3 cm of shoulder-blade travel reads at all, and whether so steady a head looks alive or as if it floats (both tuned in `WALK_BODY` in `index.ts`). The first paw now lifts 0.95 s after a "go" (0.58 before) and some routes take 0.4 to 0.8 s longer; the stance share of the step missed its target (calm 0.52 against 0.55 to 0.65) because a longer stance needs a longer stride than the legs reach.
  - Found on the way, not fixed (outside the pass's limits): the bench does not check walls while the cat walks, so a tail could pass through one unnoticed; the builder checked it by hand for every mood (side walls at least 0.09 cm clear, back panel touching, not through). Worth adding to the bench one day.
- Pass C (idle life, Fable 5.2 worker): started 28 Nov 2026 at 02:08 and **stopped by the orchestrator within a minute or two, because the owner's usage limit was reached. It changed nothing**: no file in `entries/ember-2/` is newer than pass B's 02:05, and it left no scratch folder. Pass C is to be started again from the beginning; pass D has not started. **Started again on 28 Nov 2026 at 05:42** (owner, 05:40: "Continue work that was not done"), same brief, Fable 5.2 worker. **Built, and reviewed by the orchestrator on 28 Nov 2026 at 07:32, with one follow-up sent back (below).** Re-run by the orchestrator: bench type-check clean; `check -- ember-2` 57 pass, 0 warn, 0 fail; worst pop 7.90 (the same hop's paw as before); paw slide 0.00 cm; update cost 18.6 µs (it reads 17 to 20 depending on how warm the Mac is); all 13 of `ember`'s files match the checksums taken before the polish began. Looked at: all twelve rows of `captures/ember-2/idle-moments.png` (grooming with the paw at the face and a wipe over cheek and ear; weight shift; tail watch, with and without a bat; foreleg stretch; kneading before the curl; the ear turn and `hear`; the mote crossing, visiting and being batted, also in the dark; grooming giving way to a person).
  - New file `entries/ember-2/idle.ts`. Eight new moments beside the old six, taking turns with them. Builder's numbers, not re-measured: moments per minute fell in every mood (calm 10.2 to 5.7, playful 11.1 to 7.9), the share of time with a moment playing fell (calm 16.4 to 12.7 %), and the median quiet between moments rose from about 5 s to about 8 s; every pop inside a moment is under 4; a moment that takes the eyes away gives way 0.3 s after a person appears; with idle moments held off, all 22 actions in all 5 moods are bit-identical to pass B's code except `curl_sleep` from a quiet sit (kneading adds 1.5 s) and the `wake` after it.
  - **Decision by the builder, accepted:** the mote is two triangles in the halo's draw, not the wall effect's as the brief said, because the bench's contract allows the wall effect to be drawn only around a crossing. At rest the cat is still 2 draws, with or without a mote. One constant (`MOTE` in `idle.ts`) switches it off.
  - **Sent back at 07:33:** the new moments are bigger than the old ones, so although there are fewer of them the total motion per minute rose in four moods (all-bone turn: calm 901 to 1,147 degrees a minute, curious 891 to 1,374, playful 2,340 to 3,197, wary 978 to 1,181). The owner's remark about idle was made about the playful mood, so the builder was asked to bring playful to no more than before and the others to within 10 %, by the schedule's numbers only.
  - **The follow-up came back and was reviewed at 07:46.** Only eight lines of `SCHEDULE` in `idle.ts` changed (plus the two documents). Re-run by the orchestrator: type-check clean; 57 pass, 0 warn, 0 fail; worst pop 7.90; update cost 17.8 µs; `ember` untouched. Builder's numbers (60 minutes, four seeds per mood): all-bone turn per minute is now calm 918, curious 905, playful 2,281, sleepy 885, wary 1,030, so playful is under its figure from before the pass (2,340) and the others within 10 %; moments per minute calm 5.7, curious 5.8, playful 5.3, sleepy 5.1, wary 7.6 (before the pass: 10.2, 10.2, 11.1, 9.5, 12.7); median quiet between moments about 9 s.
    - **What that cost, for the owner to judge:** the big moments are now rare. Grooming comes about once in 48 minutes when calm, once an hour when curious, once in 80 minutes when playful, never when wary; a tail bat about once in half an hour when playful; the mote about once in ten minutes in every mood (its timer is separate). Playful now does a small thing every 11 s on average, about as seldom as calm. If the owner wants it livelier, the numbers are the `quiet` gaps and the weights in `SCHEDULE`; the builder's schedule before this trim is in the handoff's middle column.
  - Added beside the contract, not part of it: `hear(direction, strength)` on the cat, so the scene can one day turn an ear to a sound from the microphone (direction is a stage angle in radians, 0 from the viewer, positive toward the viewer's right), and `Idle.ask(kind)` to request a moment.
  - Open, for the owner's eyes on the Go: whether grooming reads as grooming or as nodding at a paw (there is no mouth); a thin sliver of stretched skin under a raised fore paw, which `ember`'s own paw wave has too but which grooming holds for seconds; whether the weight shift and kneading are visible at all; the mote's size and brightness.
  - Found on the way, pass B's ground, not fixed: in playful, `go_left` or `go_right` asked of a sitting cat pops 7.9 to 8.8 (a shin, 1.1 s after the call), which the bench does not sample; it is under the bench's warning line of 10. The brief that was sent asked for: the new moments in the plan (grooming without a mouth, a weight shift, a tail-tip bat, a foreleg stretch, kneading before `curl_sleep`, an ear turn behind one internal function), the mote with one off switch, a measured idle schedule per mood that is no busier than today's, every moment interruptible, worst pop no higher than 7.90, 57 checks green, a "Pass C" section at the top of `entries/ember-2/HANDOFF.md`, and a sheet at `captures/ember-2/idle-moments.png`. Extra limits from the owner's own words about idle ("Why is moving so much in idle? Almost like it is sped up"): the cat must not be busier than today, so new moments take turns with the old ones and never add to how often something happens; the mote of light is rare and has one switch that turns it off.

- Pass D (ghost extras: `float` and the wall hop, Fable 5.2 worker): started 28 Nov 2026 at 07:48. Limits added from passes B and C: outside `float` and the hops the cat must stay bit-identical to pass C's code (the pass C builder's `same` tool proves it); no figure of the bench or of the mood-forced runs may get worse; a crossing may take at most 0.3 s longer.
  - **That worker was cut off by the owner's usage limit before it changed any production file.** While the orchestrator was away the owner had another AI finish the pass (its notes name GPT-6.2 Astra as planner and GPT-6.2 Sol as builder), to its own plan, `entries/ember-2/PLAN-pass-D.md`, between about 08:00 and 08:37 on 28 Nov. It also made the side-by-side recording, `captures/compare-ember-vs-ember-2/ember-vs-ember-2.mp4` (27.2 s), and a preview script at the project root, `Preview-Ember-2.command`, with which `ember-2` was on the Go from 08:56 to 09:27.
  - **Checked by the orchestrator on 28 Nov 2026 at 10:01, not yet reviewed:** bench type-check clean; `check -- ember-2` 57 pass, 0 warn, 0 fail; worst pop 6.71 (7.90 after pass C); paw slide 0.00 cm; `ember`'s 13 files match their checksums; the recording exists and is 27.2 s at 1280 x 720. Not done by the orchestrator: reading pass D's changes to `acting.ts` and `brain.ts`, looking at float and hop poses, watching the recording. That builder's own open points: an interruption half-way up a peek can still be visible; at 5 cm an interrupted held peek takes about a second longer to settle; the float's own worst pop rose from 0.42 to 0.50 (tiny next to the hops).
  - **Reviewed by the orchestrator at 10:07:** pass D's 79 added lines read in full against the frozen pass C copy; sound (details in `NEXT-SESSION.md`).
  - All four passes are now built.
- **The owner's verdict, 28 Nov 2026, 10:04, after watching the recording: "I really can't see much of a difference in terms of Ember 2 versus Ember 1."** The orchestrator looked at the recording frame by frame and agrees. The plan's own limits are the cause: every change was kept to a few percent so that no check could get worse, which also kept it below what reads on a 7 cm cat; and the one part that is plainly new, pass C's idle moments, was made rare and is not in the recording. **Outcome: `ember` stays the default; `ember-2` is kept as a finished copy, not adopted. This plan is closed.** A lesson for any later motion work: decide by eye on the Go after each small step, and aim for changes large enough to see before measuring anything.

## What the owner has said about the cat's motion

- "I didn't really intend for them to float, but to walk around like a cat." Ghost powers are extras.
- "It needs to be, I think, smooth all around ... the tail especially." No visible joints.
- The level of finish to aim for: "a lot of the Nintendo games like Luigi's Mansion where that design is done really, really well." Qualities to take, not designs to copy.
- About the rebuilt cat `ember`: "I like this most recent iteration." And about a livelier mood: "Why is moving so much in idle? Almost like it is sped up", then "It's all good, so long as it was intended behavior."
- Their earlier design: "mostly still, then a small event"; reactions mirror the person.

So: keep the look, keep the calm, and make the motion read like a living cat with a finished, deliberate feel.

## What is wrong or thin today (orchestrator's reading of `SPEC.md` and the capture sheets)

1. **Everything moves at one softness.** Every channel goes through the same kind of well-damped spring (body 2 Hz, head 2.6 Hz). That is why nothing pops, and also why nothing snaps, overshoots or holds. Finished character motion has contrast: a small wind-up, a quick move, a cushioned settle, then a held pose.
2. **Several gestures look alike.** On `captures/ember/pose.png`, `acknowledge`, `lean_in`, `head_tilt` and `look_around` are hard to tell apart from the front at their key moments. From across a room they will read as "it moved a bit".
3. **The walk works but is plain.** Four-beat walk at one speed, with hip sway and a small bob. No shoulder-blade rise, no easing into and out of a walk, one gait for every mood.
4. **Idle has six small moments** (blink, slow blink, ear flick, tail-tip curl, glance, tail swish). A cat has more that need no new geometry.
5. **The eyes glide.** Gaze follows its target smoothly. Real eyes jump, rest, and blink on a big turn.
6. **It stares.** Given something to look at, it looks at it. Cats look, then look away.

## The work, in passes

All of it happens in a **copy**, `character-lab/entries/ember-2/`. `ember` stays exactly as the owner approved it and stays the scene's default until they have compared the two on the Go and chosen.

**Pass A: timing and poses** (no new behaviours, no change to any contract)
- A timing profile per action in place of one spring for everything: anticipation (a small move the other way first), a faster main move, an overshoot of a few percent, a settle, and a hold long enough to read. Still springs underneath, so any action can still interrupt any other.
- Push the key pose of each of the twelve gestures until each has its own silhouette: ears, head height, body line and tail all take part, not only the head.
- A soft-body follow-through: a small volume-preserving squash and stretch on starts, stops and landings, and a short settle wobble. This is the rounded, bouncy quality of the Nintendo ghosts, kept small.
- Eyes: quick jumps and rests in place of gliding, a blink on any large head turn, lids that follow the gaze up and down.
- Attention: with someone to look at, each mood holds its gaze differently (curious stays on you; calm looks, drifts away after a few seconds and comes back when you move; wary gives sideways glances; sleepy is slow).

**Pass B: the walk and the changes between postures**
- Shoulder blades that rise and fall with the front paws, a steadier head, the tail carried with a wave that lags the hips.
- Easing in and out: a weight shift before the first step; on arrival the paws place, the haunches go down, the front settles, and the tail wraps last.
- A gait per mood from the same step machine: an unhurried walk (calm), a slower, lower stalk (wary, curious near the glass), a light trot with a bounce (playful).

**Pass C: idle life**
- New small moments, each used sparingly: licking a paw and wiping the face, a weight shift, watching its own tail tip and giving it one bat, a slow stretch of one foreleg, kneading before it curls up, turning an ear toward a sound (a hook the scene can drive from the microphone later).
- A drifting mote of light that the cat sometimes follows with its eyes and bats once (the motes already exist in the wall effect; this adds a few triangles to an existing draw, not a draw).
- The rule stays "mostly still, then one small thing", with fewer and slower moments when calm or sleepy.

**Pass D: ghost extras**
- `float`: a gentle bob, paws paddling once or twice, a clearer lift-off and landing.
- The wall hop: a clearer crouch and spring, a squash on landing, the tail whipping through last.

**Later, not in this plan** (each needs the message format, the director and the scene to change together): new named actions the director can ask for (groom, pounce, chase the mote, answer a slow blink), and the ear-to-sound hook wired to the microphone.

## How the builder judges motion it cannot watch

Research for this project found that AI models judge poses from still pictures fairly well and timing poorly. So:
- **Numbers for timing.** For every action, a table from a fixed-step run: how deep the anticipation goes, time to the peak, overshoot in percent, settle time, hold length, peak speeds of head, ears and tail tip. Targets are written down before tuning and checked after.
- **Pictures for poses.** The bench's pose, silhouette and onion-skin sheets, plus a new measure: how much each gesture's front silhouette differs from idle. Every gesture must clear a floor that the builder sets from today's best and worst.
- **The bench's checks stay green**: no pop above the limit, paws planted, nothing through a wall, three draws, at most 15,000 triangles.
- **Before and after, side by side:** `http://localhost:5175/?compare=ember,ember-2`.
- At most three correction rounds per pass; stop when a round does not improve the numbers or the sheets.

## What the owner gets to judge

After pass A, and again at the end: a short screen recording of `ember` and `ember-2` doing the same things side by side, and a way to run `ember-2` on the Go: `./frame start --page "cat=ember-2"` (the launcher passes page settings through as they are, and the page already reads `cat=`; checked by the orchestrator in `kiosk/lib/pagesettings.mjs` and `living-frame/src/config.ts`, not yet tried). The default cat changes only when the owner says so.

## Decisions

Put to the owner at 23:43; they left all three to the orchestrator. What was decided is in the status line at the top. The reasoning as it was put to them:

1. **A mouth.** The face has eyes and a nose and no mouth. A yawn or a meow does not read without one. Adding a small mouth that shows only while yawning is a change to the look they said to keep. Default if they do not answer: no mouth, no yawn.
2. **Who builds it.** They allowed a Fable 5.2 worker for the cat's look and motion ("whatever will give the best output"), and they picked Fable's cat in the blind test. Fable costs about twice Opus 5.5 per token; the last cat build came to about $38 against $21 at list prices. Recommendation: Fable for passes A and C (acting and taste), Opus for pass B (mechanics).
3. **How much now.** Recommendation: pass A alone first, then look at it on the Go before spending more.

## Limits

- Work only in `character-lab/entries/ember-2/`. Do not edit `ember`, `entry-a`, `entry-b`, the bench, the scene, the director or the launcher.
- The frame the owner is running must not be stopped or restarted for this.
- Nothing computed in screen space; no new draws; no textures or canvases (the cat has none today).
- No paid calls of any kind.
