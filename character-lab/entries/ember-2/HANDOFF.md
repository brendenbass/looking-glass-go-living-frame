# ember-2 handoff after pass D

Updated 28 November 2026, 13:37 UTC. Pass D adds the planted float gather, alternating paddles and
landing compression. Wall hops use the same routes and crossing clocks, with compression on the
gather, extension at takeoff, tail follow-through and a softer handoff to planted paws. A float
interruption eases out the previous foot targets. Two commands between updates during a visible
peek retain the pending hop in so the cat can finish crossing.

## Matched motion measurements

The 240 Hz traces use the recovered pass C entry and frozen pass D source at the same height, mood
and start. The first table is calm at 7 cm.

| Measurement | Pass C | Pass D |
|---|---:|---:|
| Float gather, hips down and body compression | 0.000 cm, 0% | 0.033 cm, 2.5% |
| Float liftoff, all four paws | 0.27 s | 0.28 s |
| Float peak and hover bob | 1.34 cm, 0.193 cm with one crest | 1.29 cm, 0.196 cm with two crests and one trough |
| Forepaw travel relative to hips, each | 0.13 cm | 0.32 cm |
| Forepaw stroke peaks, left then right | 0.82 s / 0.82 s | 1.14 s / 1.37 s |
| Float first contact | 2.73 s | 2.47 s |
| Float landing compression and time after contact | 0%, no compression peak | 2.5% at +0.13 s |
| Float settle after contact, total action | 0.29 s, 2.80 s | 0.29 s, 2.80 s |
| Left departure hip dip over the 0.82 s gather | 0.63 cm | 0.68 cm |
| Left departure compression and takeoff extension | 0.1%, 0% | 3.3%, 2.2% |
| Left departure tail base, middle and tip cross after hips | +0.03 / +0.19 / +0.27 s | +0.03 / +0.19 / +0.27 s |
| Right arrival landing compression | 0% | 3.2% at +0.09 s |
| Right arrival tail tip crosses after the root | +0.41 s | +0.41 s |
| Left or right peek return landing compression | 0.1% at +0.91 s | 3.2% at +0.08 s |
| Peak angular-velocity change in left departure / right arrival / peek | 7.21 / 7.96 / 7.62 | 5.17 / 6.33 / 5.43 rad/s |

At 5 cm the calm float rose 0.92 cm, bobbed 0.140 cm, and each forepaw traveled 0.23 cm. The float
landed with 3.0% compression at +0.13 s and settled in 0.30 s. The left departure tail root-to-tip
wall crossing remained 0.24 s at both heights. Across all 30 matched 7 cm ghost cases, action
durations were identical to the nearest 0.01 s. Every hop's worst angular-velocity change improved.
The float's worst rose from 0.41–0.42 to 0.50–0.53 rad/s across the five moods. That misses the
per-action no-increase target even though the peaks are small compared with the hop.

## Contract, parity and interrupted actions

Typecheck passed. The canonical bench returned 57 passes, zero warnings and zero failures, with
three draw calls and 14,262 triangles. The main fuzz's peak angular-velocity change improved from
7.90 to 6.71 rad/s, with the worst planted slide at 0.0040 cm in each build. The approved ember
checksums all matched before and after. Bone matrices and spring channels were bit-identical for
16 unaffected actions per mood with idle held off, and for 180 s of ordinary seeded idle per mood.

The forced-mood checker returned 50 passes per mood. Planted slide and the reported travel
durations matched pass C in all five runs.

| Forced mood | Peak angular change, Pass C → D (rad/s) | Worst planted slide (cm), both builds |
|---|---:|---:|
| Calm | 7.93 → 6.83 | 0.0047 |
| Wary | 7.55 → 7.55 | 0.0042 |
| Curious | 7.92 → 6.05 | 0.0042 |
| Playful | 7.99 → 7.81 | 0.0037 |
| Sleepy | 8.45 → 6.69 | 0.0041 |

The 148 matching interruption cases covered both walls, 5 cm and 7 cm, 60 Hz and 120 Hz, and left,
right and back float placement. The candidate recorded no floor penetration, clipping violations
or missing glow samples. The interrupted mid-paddle peak fell from 34.98 / 62.47 to 30.35 / 28.19
rad/s at 60 / 120 Hz. Interrupted held peek fell from 55.47 / 102.24 to 9.84 / 6.78 rad/s, and the
four missed glow samples from interrupted peek rise fell to zero. Interrupted peek rise still
had a 23.71 / 45.01 rad/s peak against 29.72 / 57.35 in pass C. The interruption probe flagged
32 / 12 cases at its 10 rad/s threshold, versus 46 / 34 in pass C. These are stress measurements at
60 / 120 Hz and use a different step size from the canonical 240 Hz ceiling. The smallest bounds
clearance measured during the off-center floats was 0.35 cm to a wall and 0.79 cm to the back.
At 5 cm, a held-peek interruption took 0.98–1.05 s longer to settle after the corrected route
kept the cat on its crossing path. This exceeds the 0.30 s window if applied to interrupted routes.

## Host update cost

Seven alternating fresh-process pairs replayed the same seeded 240 Hz bench command sequence
after the renders finished. Each process reported the median of five timed runs after two
warmups. The median across processes moved from 11.73 to 11.88 µs per update (+0.15 µs, about
1.3%). Matched pairs ranged from −0.47 to +0.83 µs, with a median change of +0.13 µs. The
direction varied by pair. Timing covers local CPU updates in the harness.

# ember-2: handoff after pass C (idle life)

Pass C of `entries/ember/PLAN-animation-polish.md`, built by a Fable 5.2 worker. Passes B and A
follow below, unchanged. `ember` is untouched (its thirteen files were checksummed before and
after: scratch `passC/ember-before.sha256`).

Last updated: 28 Nov 2026, 07:45 EST, after the follow-up round on the schedule (see "The idle schedule, before
and after"; the pass itself ended at 07:30). Nothing is in progress.

## Read this first: one thing differs from the brief

**The mote is in the halo's draw, not in the wall effect's.** The brief said it must use the wall
effect's draw. The contract (`src/api.ts`, WALLS) says a shell marked `wallEffect` is "drawn only
from `wallEffectLeadSeconds` before a crossing ... to `wallEffectFadeSeconds` after it" and that its
centre is on the wall plane, and the bench fails `walls.effect` for every sample in which it is
drawn otherwise (`checks/run3.ts`, `effectStray`, `effectPlaced`). A mote in idle through that draw
would break the contract, and would pass the bench only on the days the bench did not happen to see
one. So it went into the other existing draw: one quad (two triangles) at the end of the halo's
geometry, placed by a uniform. No new draw; at rest the cat issues two draws with or without a mote
(the wall effect's version would have made it three while a mote showed); and the halo's wall
clipping applies to it for free. The flight and the cat's part in it do not depend on which draw the
sprite is in: moving it is `build.ts` (the quad), `materials.ts` (one branch in each halo shader) and
one line in `index.ts`.

## State

- `npm --prefix character-lab run typecheck`: clean.
- `npm --prefix character-lab run check -- ember-2`: **57 pass, 0 warn, 0 fail**. Worst pop 7.90 rad/s
  per step (`paw_l` at 17.44 s, a hop's paw: the same event and value as before the pass). Paw slide
  0.004 cm over 3,129 contacts. 14,262 triangles (14,260 with the mote switched off), 3 draws, 32
  bones, no textures, no canvases. Heap −0.8 MB over the bench's long run. Every travel time is what
  it was.
- The bench's checks with each mood forced (pass B's `moodbench`): 50 pass, 0 warn, 0 fail in every
  mood; worst pops calm 7.93, wary 7.55, curious 7.92, playful 7.99, sleepy 8.45: each the same
  event and value as before.
- Update cost: **17.2 µs** in the final check, which I ran after letting the machine rest for three
  minutes. The figure moves with how warm this fanless machine is: pass B's code, which read 16.6
  at 05:58, read 17.3 to 19.1 (and once 21.6) through the last hour of testing. Measured the bench's
  way in alternating fresh processes, this code costs about 0.8 µs (4 %) more than pass B's (three
  sets of three to five pairs: +0.4, +0.9, +1.0); the nine bench-style runs of the final code read
  17.2 to 19.7. In a tight warm loop over the fuzz sequence there is no difference to speak of (11.2
  to 12.5 against 11.1 to 12.4). So: under 20, but with less room than the brief's "16.6 to 17.9"
  suggests, and a re-run on a warm machine may read 19 and a bit.
- After the follow-up round (schedule numbers only): type-check clean; `check -- ember-2` 57 pass,
  0 warn, 0 fail, worst pop 7.90, update 17.3 µs; same-seed determinism, the mote's switch and the
  bit-for-bit comparison with pass B all repeated with the same results.
- Contract 3, the same 22 actions and 5 moods. Two things were added beside the contract and are
  not part of it: a method `hear()` on the cat (see "Hearing") and `Idle.ask()` (see "Beyond the
  brief").
- Deterministic: two cats with the same seed are bit-identical at every step over 20 minutes of idle
  with a mood change every 4 minutes (two motes in it); the bench's own determinism check passes.
- The seven sheets in `captures/ember-2/` were regenerated from this code, and there is a new one,
  `captures/ember-2/idle-moments.png` (made by a scratch tool, not by the bench: twelve rows, one per
  moment). `turnaround.png`,
  `onion-paw_wave.png`, `path.png` and `crossing.png` are byte-identical to pass B's. `pose.png`
  differs in 1.49 % of its pixels and `silhouette.png` in 0.89 %, in three rows only: `curl_sleep`
  (taken 3.0 s after `play`, which is now 1.5 s into the curl), `wake` (whose setup is that curl) and
  `go_home` (a few rows of pixels at the ears: the small idle moment playing at that instant is a
  different one). `walk.png` differs in 2.29 %: pass B's cat happened to be in a slow blink as each
  walk began, and this one is not. `captures/compare-ember-vs-ember-2/pose.png`, `silhouette.png`
  and `walk.png` were remade from this code. (I have no before-and-after figure for those three:
  another tab on the bench page, not mine, re-renders them whenever an entry file changes, so they
  were being rewritten all through the work.) A second render of every sheet was byte-identical.
- `reports/table.txt` and `reports/ember-2.json` hold the last run; `reports/ember.json` was not
  touched.

## What changed, and why

Files: `idle.ts` (new, 580 lines), `acting.ts` (the poses; about 540 lines added or changed),
`brain.ts` (27 lines: the kneading step), `index.ts` (29: the mote's uniform, `hear()`, the acting's
two new inputs), `build.ts` (22: the mote's quad), `materials.ts` (32: the mote in the halo's
shaders). No change to `design.ts`, `sdf.ts`, `effect.ts`, `gait.ts`, `pose.ts`, `math.ts`.
SPEC.md has a new section, "Idle life (pass C)", and section 5 describes the mote's sprite.

1. **A schedule that keeps the calm** (`idle.ts`). One moment at a time, as before. After a moment
   the cat is quiet for a mood-dependent time, and a long moment buys a longer quiet (`rest` seconds
   for every second it ran beyond 1.2 s, 32 s at most), so the new, longer moments take turns with
   the old short ones. Each mood has its own chances (table in SPEC.md). A new kind needs the cat
   sitting settled in idle for a while, does not come twice running, and has a time before it may
   come again. While the cat is doing something, asleep or hiding, the code path and the numbers are
   the old ones.
2. **Five new idle moments and a lead-in** (`moment()`, `swipe()`, `kneading()` in `acting.ts`):
   grooming, a weight shift, watching its tail tip (with or without one bat), a slow stretch of one
   foreleg, an ear turning to a sound, and kneading before `curl_sleep`. All from the existing bones
   and channels: a raised paw uses the paw wave's channels (`pawTo()` sets where the paw goes; its
   springs and the straight-up, straight-down path of pass A carry it). No mouth, no tongue.
3. **The mote** (`idle.ts`: its flight; `acting.ts`: the cat's part; `build.ts`, `materials.ts`,
   `index.ts`: one sprite in the halo's draw). One switch, `MOTE` in `idle.ts`.
4. **Hearing** (`Idle.hear`, `Acting.hear`, `hearing()`; `Ember.hear` for a host).
5. **Giving way.** Every new moment's pose is multiplied by a gain that goes to zero in 0.28 s when
   the moment is released; the springs carry the rest. Released by: any action, any change of mood,
   and, for grooming, tail watching and the mote, the cat's eyes being wanted (a person newly there,
   its look target moving, a loud sound).
6. **Its own look points.** The tail tip and the mote are looked at through a copy of the look
   target's arithmetic (eyes first, the head a share), with two limits of its own: the head tips
   back only as far as there is room behind, and less beside a wall on its far side.
7. Small things:
   - what moves the tail in an idle moment, old or new, is scaled by `1 − travel` (the brief asked);
   - the sit's small asymmetry now follows `idle.leanX` (1 as built; −1 after a weight shift, a
     mirror of it and a little further over). It goes back to 1 as soon as the cat is asked to do
     anything, so every action plays on the sit it was built with;
   - in `paw_wave`, the raised paw's amount is now added to the channel instead of assigned (so a
     moment that is giving way hands the paw over smoothly). With no moment the result is the same
     bit for bit. Found by the cutting-off test: a `paw_wave` arriving in the middle of the mote's
     bat gave a pop of 15 before this;
   - the dormant path costs almost nothing: one flag (`idle.live`) says whether anything at all is
     going on, and the acting's state is asked for only while a moment plays or one is due.

## The idle schedule, before and after

Measured by `sched.dev.ts`: the cat sits at home in idle with no look target and nothing asked of
it, 60 minutes per mood at exactly 1/60 s, four seeds (2002, the bench's; 7; 99; 31337): four hours
per mood. "Before" is pass B's code (a frozen copy), measured before anything was changed. "First"
is the schedule this pass was first handed in with (07:30). "Now" is the schedule after the
follow-up round the orchestrator asked for (07:40), which changed nothing but numbers in `SCHEDULE`
in `idle.ts`: the large moments made rarer, and the quiet a little longer (much longer in playful).
A "moment" is what the acting labels as one (`idle.ev`); the mote counts for as long as it is in the
shelf. Gaps are from the end of one moment to the start of the next.

| mood | moments per minute | | | share of time a moment is playing, % | | | gap shortest / median / longest, s | | |
|---|---|---|---|---|---|---|---|---|---|
| | before | first | **now** | before | first | **now** | before | first | **now** |
| calm | 10.21 | 5.70 | **5.73** | 16.4 | 12.7 | **11.6** | 3.20 / 4.90 / 6.6 | 5.22 / 8.35 / 40.6 | **5.52 / 8.65 / 41.1** |
| curious | 10.21 | 6.17 | **5.82** | 16.4 | 14.9 | **11.9** | 3.20 / 4.90 / 6.6 | 4.52 / 7.43 / 38.1 | **5.42 / 8.62 / 39.5** |
| playful | 11.14 | 7.93 | **5.33** | 19.8 | 18.1 | **11.2** | 2.60 / 4.33 / 6.0 | 3.12 / 5.68 / 29.5 | **5.82 / 9.58 / 34.5** |
| sleepy | 9.52 | 5.13 | **5.13** | 22.5 | 15.2 | **15.2** | 3.20 / 4.88 / 6.6 | 5.22 / 8.82 / 39.8 | **5.22 / 8.82 / 39.8** |
| wary | 12.67 | 7.80 | **7.62** | 17.9 | 15.5 | **14.0** | 2.22 / 3.90 / 5.6 | 3.52 / 6.18 / 35.0 | **3.82 / 6.47 / 35.5** |

Seed by seed the "now" figures are below the lowest "before" seed in every mood, by a wide margin
(busy share, the closest: wary 13.8 to 14.3 % against 17.4 to 18.4 %).

**The total of movement** (the ceiling the follow-up round was for). The new moments are larger
movements than the old ones. Counting how far every bone turns (degrees, summed over the 32 bones),
the old small moments cost 0 to 85 degrees each above the cat's breathing; a tail watch costs about
660, a weight shift 470, a foreleg stretch 590, a grooming 1,700, a tail watch with a bat 1,650. With
the first schedule the cat did something less often and for less of the time, but the total of its
movement per minute was higher than before in four moods. The orchestrator set ceilings: playful no
higher than before; calm, curious and wary at most 10 % above before. Now:

| mood | all-bone turn, degrees per minute | | | ceiling | the four seeds, now | share of time the fastest bone turns faster than 20 deg/s, % | | |
|---|---|---|---|---|---|---|---|---|
| | before | first | **now** | | | before | first | **now** |
| calm | 901 | 1,147 | **918** | 991 | 890, 962, 945, 874 | 3.3 | 3.6 | **2.6** |
| curious | 891 | 1,374 | **905** | 980 | 872, 895, 977, 876 | 3.3 | 4.9 | **2.7** |
| playful | 2,340 | 3,197 | **2,281** | 2,340 | 2,334, 2,320, 2,233, 2,236 | 3.4 | 6.3 | **2.3** |
| sleepy | 886 | 885 | **885** | (as it was) | 896, 859, 898, 887 | 4.6 | 3.4 | **3.4** |
| wary | 978 | 1,181 | **1,030** | 1,076 | 1,032, 1,020, 1,004, 1,063 | 2.2 | 3.5 | **2.5** |

Every mood is under its ceiling on the four-hour figure and on each seed (playful's four seeds are
each below the same seed's "before": 2,355, 2,337, 2,338, 2,332). At rest, with no moment playing,
the figure is what it always was (calm 613 against 616 degrees a minute, playful 1,984 against
1,978: the breathing and the mood's own sway are untouched), so the ceiling leaves about 360
degrees a minute for all of a mood's moments, and that is what set the numbers below.

What each mood does now, moments per minute, and for the large ones how many times in the four
hours (the "first" schedule's rate in brackets):

| | blink | slow blink | ear flick | tail curl | glance | tail swish | nod / wiggle / twitch | ear turn | weight shift | tail watch | foreleg stretch | grooming | mote |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| calm | 1.64 | 1.38 | 0.92 | 0.51 | 0.52 | 0.17 | | 0.30 | 0.08: 19 times (0.16) | 0.04: 9 (0.10) | 0.05: 11 (0.07) | 0.02: 5 (0.10) | 0.10: 24 |
| curious | 1.80 | 0.63 | 0.95 | 0.58 | 1.00 | 0.21 | | 0.40 (0.75) | 0.06: 15 (0.21) | 0.04: 9 (0.23) | 0.03: 8 (0.12) | 0.02: 4 (0.10) | 0.10: 24 |
| playful | 1.58 | | 0.98 | 0.48 | 0.78 | 0.57 | 0.46 | 0.27 (0.44) | 0.04: 9 (0.22) | 0.05: 12 (0.50) | 0.03: 6 (0.07) | 0.01: 3 (0.10) | 0.10: 24 |
| sleepy | | 2.95 | 0.31 | 0.40 | | | 0.88 | 0.10 | 0.12: 29 | | 0.28: 66 | | 0.10: 24 |
| wary | 1.67 | | 1.00 | | 1.42 | 0.42 | 1.89 | 1.02 (1.38) | 0.10: 25 (0.38) | | | | 0.10: 24 |

What the ceilings cost, plainly:

- **The large moments are now rare.** Grooming comes once in 48 minutes when calm, once an hour
  when curious, once in 80 minutes when playful. A tail watch once in 27 minutes (calm, curious) or
  20 (playful, where 70 % of them end in the bat: about one bat in half an hour). A weight shift
  once in 8 to 27 minutes, by mood. Between 83 % and 90 % of whole minutes have neither a grooming nor a
  mote.
- **Playful is the mood that changed most.** Its ceiling is its own "before", and its sway already
  spends most of that; so besides the rarer large moments its quiet had to go from 3.1 to 6.6 s to
  5.8 to 11.8 s. It now does a small thing every 11 seconds on average (every 5 before the pass,
  every 8 with the first schedule), which is as seldom as calm. I did not judge that to be "gutted"
  (every kind it had is still there, in the same proportions among the old ones), but it is the
  number I would look at first. The other lever, which I did not pull because it changes the mix of
  the old moments the owner accepted: more blinks and glances (which cost nothing in bone turn) and
  fewer wiggles and tail curls would let playful keep about seven moments a minute, or six with a
  tail watch every 17 minutes, under the same ceiling (my scheduler model's estimate, not measured;
  wiggles and tail curls would then come about a quarter less often than now).
- No kind of moment was removed from any mood.
- The moods keep their characters in what is left: wary turns its ears most (1.02 a minute) and
  shifts its weight most (25 times); playful watches its tail most (12 times) and is the one that
  bats it; sleepy is slow blinks, nods and the foreleg stretch for 80 % of its moments. Curious no
  longer watches its tail more often than calm (9 times each); what is left of "curious watches
  things" is twice calm's glances, more ear turns, and its head following the mote (85 % of motes
  against 50 %).
- The mote comes as often as it did (its timer is not in `SCHEDULE`), but it is batted less
  (`moteBat`: playful 0.2, calm 0.12, curious 0.1; they were 0.7, 0.2, 0.35), and it comes to hover
  beside the cat less often for the same reason (30 to 40 % of motes; they were 30 to 65 %).

The final values (`SCHEDULE` in `idle.ts`; what changed in the follow-up round is marked with the
first schedule's value in brackets):

| mood | `quiet` | `rest` | `bat` | `moteBat` | weights of the large moments |
|---|---|---|---|---|---|
| calm | 5.5, 4.9 (5.2, 4.6) | 3.6 | 0.25 (0.3) | 0.12 (0.2) | weightShift 1.7 (3.5), legStretch 0.9 (1.8), tailWatch 0.6 (1.5), groom 0.7 (2.2) |
| curious | 5.4, 4.8 (4.5, 3.9) | 3.2 | 0.15 (0.2) | 0.1 (0.35) | earTurn 6 (12), weightShift 0.8 (3.5), tailWatch 0.6 (4.5), legStretch 0.45 (1.6), groom 0.3 (2) |
| playful | 5.8, 6.0 (3.1, 3.5) | 2.6 | 0.7 (0.8) | 0.2 (0.7) | earTurn 4 (7), weightShift 0.6 (3), tailWatch 0.55 (8.5), legStretch 0.25 (1.2), groom 0.15 (1.2) |
| sleepy | 5.2, 5.0 | 3.4 | 0 | 0 | unchanged |
| wary | 3.8, 4.0 (3.5, 3.7) | 3.0 | 0 | 0 | earTurn 13 (20), weightShift 1.3 (7) |

The weights of the old small moments, `tempo` and `moteHead` are as they were. How the follow-up
round went: a small model of the scheduler (scratch `passC/round4/model.py`, checked against the
first schedule's measured table) chose the values; measured once, every ceiling was met but wary's
had only 11 degrees of room (1,065) and one seed over; a second, smaller change to wary alone
(`quiet`, earTurn 14 to 13, weightShift 1.6 to 1.3) gave the table above. Two rounds, as allowed.
None of the bench's seven sheets, the three compare sheets or `idle-moments.png` changed by a
pixel (all re-rendered and compared).

## The new moments, measured

`moments.dev.ts`: calm, at home, 1/240 s steps. "Key pose at": when the main mover (paw, head, hips
or ear) has made 90 % of its largest move. "Hold": how long it stays within 15 % of that. Pop: the
largest change of any bone's angular velocity in one step, from the start of the moment to 1.2 s
after its end. Lengths are as the calm cat plays them (9 % slower than written).

| moment | length s | key pose at s | hold s | head deg/s | paw cm/s | tail tip cm/s | ear deg/s | paw lifts cm | worst pop |
|---|---|---|---|---|---|---|---|---|---|
| ear turn (idle's own) | 1.83 | 0.15 (ear) | 1.07 | 1 | | | 454 | | 0.62 |
| `hear`, strength 0.9 | 2.04 | 0.82 (head) | 0.87 | 70 | | | 485 | | 0.66 |
| weight shift | 2.28 | 0.89 (hips) | 0.62 | 15 | 1.3 | 2.8 | | 0.18 | 0.14 |
| foreleg stretch | 4.24 | 1.34 (paw) | 2.06 | 8 | 7.1 | | 255 (the flick) | 1.04 | 0.40 |
| tail watch | 3.26 | 0.97 (head) | 1.80 | 131 | | 9.2 | 240 | | 0.66 |
| tail watch + bat | 4.02 | 2.36 (the bat lands) | 0.44 | 131 | 20.5 | 9.2 | 240 | 2.43 | 2.20 |
| grooming, 2 dips | 4.75 | paw up 0.71; wipe at its top 3.08 | 0.37 | 96 | 13.1 | 0.7 | 142 | 4.37 | 0.87 |
| grooming, 3 dips | 5.49 | paw up 0.71; dips at 1.53, 2.27, 3.00; wipe at its top 3.82 | 0.37 | 96 | 13.1 | 0.7 | 142 | 4.37 | 0.87 |
| kneading | 1.50 | first press 0.35; four presses 0.34 s apart | | 76 | 4.4 | 2.0 | | 0.43 | 3.69 (the curl's own hind paws, after it) |
| mote across, head follows | 10.95 | an ear at 0.5 to 0.9 s, the eyes 0.25 s later (by construction); head there 1.88 | | 145 | | | 242 | | 0.31 |
| mote across, eyes only | 10.95 | | | 1 | | | 242 | | 0.31 |
| mote, a visit | 9.64 | 3.78 | 5.03 | 131 | | | 241 | | 0.31 |
| mote, a visit and a bat | 7.45 | the bat lands 5.33 | 0.40 | 131 | 30.3 | 2.0 | 241 | 4.33 | 3.27 |

Against the targets written before tuning (scratch `passC/TARGETS.txt`): **met** for every length,
the ear's 0.15 s, the weight shift's timing and hip speed, the tail watch's head (0.97 s against
1.0), the bat's speed (12 to 30 cm/s asked; 20.5), the grooming's paw (0.71 s against 0.8), its dips
(0.74 s apart against 0.6 to 0.75) and its paw speed (13.1 against 14), the kneading (four presses,
0.34 s, 0.43 cm), the mote's length, and every pop (6 asked; the largest inside a moment is 3.27).
**Missed, all small:** the weight shift's tail tip (2.8 cm/s against 3 to 10: the tail is in no
hurry); the foreleg stretch's paw (7.1 cm/s against 6: it swings out round the shoulder on its way)
and its hold (2.06 s against 0.8 to 1.3: the measure counts the slow ends); the tail watch's hold
(1.80 against 0.8 to 1.4) and its head (131 deg/s against 150 to 350: the calm cat is 9 % slower);
the bat lands at 2.36 s (1.9 to 2.3); the mote's bat is 30.3 cm/s (30); the head's dip in grooming is
96 deg/s on the way down to the paw (30 to 90 was meant for the dips, which by arithmetic are
about 45: 10 degrees in half of 0.74 s).

## Giving way

How soon (`eyes.dev.ts`, calm, 1/60 s): grooming, tail watching and the mote give way 0.30 s after a
look target is set (the eyes are on the person 0.17 s after it, the calm mood's own latency), 0.32 s
after a look target that the cat had stopped looking at moves, 0.30 s after a change of mood or an
action, 0.28 s after a loud sound (`hear` at 0.5 or more). A weight shift and a foreleg stretch carry
on under a look target (the eyes go to the person; the leg finishes), and give way to a mood change
or an action in 0.30 s. A mote the cat has turned from is gone in 1.8 s.

How smoothly (`yield.dev.ts`): every moment cut off at every 0.1 s of its length (the mote every
0.25 and 0.5 s) by each of the 22 actions, each other mood and a look target; and with a look target
already there, by its moving and its clearing. The worst pop from 0.25 s before the cut to 2 s after,
next to the same cut made in plain idle ("control"):

| mood | cuts | worst pop with a moment cut off | which cut | that action by itself |
|---|---|---|---|---|
| calm (every 0.1 s) | 8,289 | 6.31 | `go_left`, as the cat gets up | 6.05 to 6.31 |
| calm, a look target already there: moved, or cleared | 614 | 3.68 | the curl after the kneading (3.33: the mote's bat) | 0.0 to 0.1 |
| curious (every 0.3 s) | 2,889 | 5.43 | `go_right` | 5.20 to 5.43 |
| playful (every 0.3 s) | 2,889 | 8.81 | `go_left`, getting up into the trot | 7.93 to 8.83 |
| sleepy (every 0.3 s) | 2,889 | 4.55 | `go_right` | 4.36 to 4.55 |
| wary (every 0.3 s) | 2,889 | 6.45 | `go_right` | 6.07 to 6.45 |

"That action by itself" is `ctrl.dev.ts`: the same action asked of a cat in plain idle, with the idle
moments held off, at 60 different times; pass B's code and this code give the same figures to the
digit. So **in every mood the worst pop when a moment is cut off is a travel's own getting up, and
it stays inside what that travel does with no moment at all.** What a cut adds to an action that is
smooth by itself: at most 3.7, for a pop of 4.41 at the most (a `startle` arriving in the middle of
the grooming's wipe; a paw is in the air). Nothing reaches 6 except the travels' own.

Two things in that table need a word:

- **The kneading.** A cut during the kneading lands the action on a paw that is 0.4 cm up, or (just
  after it) in the first instants of the curl. The worst is 6.58 (sleepy; `leave_right` 0.05 s into
  the curl), against 6.0 to 6.3 for the same leave cutting into pass B's curl at the same instant.
  Over five moods and seven instants (`curlcut.dev.ts`): 5.0 to 7.0 with the kneading before the
  curl, 5.0 to 6.7 without. A little more, under 7.90.
- **Found on the way, not mine, not fixed: playful's getting up.** `go_left` or `go_right` asked of a
  playful cat that is sitting pops 7.9 to 8.8 (a shin, 1.1 s after `play`, as it gets up into the
  trot), in pass B's code exactly as in this. That is more than the bench's worst (7.90) and than
  the forced-playful bench run's (7.99): the bench does not happen to ask for that travel at those
  instants. It is under the bench's warning line (10). The walk is pass B's and I did not touch it.

The pop of 15 that this test found on its first run (a `paw_wave` arriving during the mote's bat)
is fixed (item 7 above); the same cut now gives 3.5, the `paw_wave`'s own.

## The mote: its switch, the draws, where it flies

- **Switch:** `export const MOTE = true` in `idle.ts`. With `false`: the quad is not built (14,260
  triangles, the halo 3,654), the timer is never set, no uniform is written, and no random number is
  drawn for it (it has a generator of its own). Measured with a copy of the entry with the switch
  off (`determ.dev.ts`): in every mood the idle is the same as with the switch on, moment for moment
  and with a largest difference of exactly 0 in any bone matrix, up to the first mote (about 5.4
  minutes in); and the copy shows no mote in an hour.
- **Draws** (counted the bench's way, `draws.dev.ts`): at rest 2 (body, halo); at rest with the mote
  showing 2 (the wall effect is not drawn); during a crossing 3; away 0. The bench's structural
  count stays 3.
- **Where:** planned inside the stage and held there: over 22,200 samples in every mood at every
  spot the sprite's edge came no nearer than 0.04 cm to a wall, 3.5 cm to the board, 4.0 cm to the
  top, and its centre no nearer than 0.50 cm to the glass and 3.2 cm to the back panel. Beyond that,
  the halo's clipping planes and wall discard apply to it. Nothing about it is computed in screen
  space: its place is a point of the stage, and the quad is turned to the viewer in the vertex
  shader from the view matrix, as the wall effect's motes are.
- **How often:** the first 4 to 9 minutes after the cat is made, then every 7 to 14 minutes, and
  only to a cat that is sitting settled in idle with its eyes free; never within 90 s of a grooming.
  Measured: 0.10 a minute in every mood.
- Knobs: `MOTE_GAIN` (`index.ts`, brightness), `MOTE_SIZE` (`build.ts`, 0.78 cm half-width), the
  times in `startMote()`.

## Hearing: how the scene would call it

Nothing is wired to a microphone. The motion is behind one function, `Idle.hear(yaw, strength)`
(`yaw`: degrees to the cat's left of straight ahead, in its own frame; `strength` 0 to 1), which
idle calls by itself ("heard something"). For a host there is a method on the cat that takes the
direction in the stage's terms and does the conversion:

```ts
// in the scene, when it has heard something (the method is not in the contract, so ask for it):
(cat as { hear?: (direction: number | null, strength: number) => void }).hear?.(direction, strength);
```

- `direction`: radians, where the sound came from, as an angle in the stage: 0 is from the viewer's
  side (straight out of the glass, +z), positive toward the viewer's right (+x): `Math.PI / 2` is
  the right wall, `-Math.PI / 2` the left wall, `Math.PI` the back panel. `null` if the scene cannot
  tell (one microphone): the cat pricks the ear on its free side as if the sound were out in front.
- `strength`: 0 to 1 (a loudness above the room's level, say). Under 0.02 nothing happens. Below
  0.45 one ear swivels and pricks (0.15 s) and holds 0.9 to 1.2 s; from 0.45 the eyes go there 0.32 s
  later; from 0.75 the head turns a third of the way; from 0.5 it stops grooming, tail watching or
  mote watching to listen. Asleep or hiding, only the ears.
- It sets a goal only (like `play`), is safe to call at any moment and as often as the scene likes
  (each call restarts the response), and creates nothing. It is not deterministic input from the
  bench's point of view only in the sense that `play` is not: the same calls at the same times give
  the same cat.
- The scene would need: a level above a running average to turn a noise into a `strength`, and a
  refractory time of its own (a second or two) so that speech does not make the ears flutter.

## Walls

`walls.dev.ts`: every new moment in every mood at home, left, right and back (240 cases at 7 cm;
144 at 5 cm in three moods), the body and the halo's glow skinned on the CPU as the bench does.
Nothing crosses a wall or the back panel. The smallest gap to a wall in any new moment is 0.02 cm
(right spot, playful, an ear turn), where the resting playful cat already comes to 0.03 cm by its
mood's own sway. Beside a wall the moments take up to 0.13 cm off the resting gap (which is 0.22 to
0.35 cm at the side spots), and 0.20 in one case: the sleepy cat kneading and curling up at the
left spot (0.14 cm left; I did not separate the kneading from the curl itself, which is pass B's).
At home the tail's side keeps 0.35 cm or more in every moment a mood's schedule can play (resting:
0.47 to 0.71); two that it cannot play, a tail watch and a tail bat asked of a sleepy cat through
`ask`, bring its low tail tip to 0.29 and 0.12 cm. Back panel: 0.14 cm at the least
(back spot, watching its tail or the mote; at rest 0.16). At 5 cm: 0.02 (the same playful case) and
0.33. The body comes at most 1.21 cm through the glass (sleepy, grooming: the bowed head; `lean_in`
comes 1.5).

Three things had to be fixed to get there, each found by this tool: an ear turning beside a wall
went 0.08 cm through it (now the nearer ear only pricks and the other ear turns); watching a mote at
the back spot put an ear 0.10 cm through the back panel (the head tips back only as far as there is
room); and watching a mote that is up and to the open side from a side spot swung the far ear to
0.06 cm from the wall (a tipped-back head that turns swings its far ear out sideways: beside a wall
on that side the head now tips back and turns less, and the eyes take the rest).

A host look target above the cat was checked too (`lookwalls.dev.ts`), since it goes through the
same arithmetic: nothing crosses, in pass B's code or in this (smallest gap 0.10 cm, left spot,
calm, the same in both).

## What did not change (measured, not reasoned)

`same.dev.ts` runs pass B's code (the frozen copy) and this code side by side with the idle moments
held off in both (the next moment pushed far into the future) and compares every bone matrix and
every channel of the spring bank at every step:

- every one of the 22 actions in every one of the 5 moods, each followed by a look target and a
  `look_around`: **bit-identical** (a largest difference of exactly 0), with two exceptions that
  follow from the kneading: `curl_sleep` from a quiet sit (it starts 1.5 s later), and `wake` after
  it (the cat fell asleep 1.5 s later, so its breathing and its eyes' own timing are out of step
  from then on: the largest difference in any channel or matrix entry is 0.8 for calm, 3.2 for wary);
- the bench's whole fuzz sequence (120 s, 105 events): bit-identical throughout.

So the rest pose, eleven of the twelve gestures, the walk, the gaits, the staging, `float` and the
hops are pass B's exactly. The twelfth, `curl_sleep`, is the same curl begun 1.5 s later when it is
asked of a cat sitting quietly in idle, and the same curl at the same time otherwise.

## Rounds

- **Build.** The scheduler moved out of `acting.ts`; first versions of every moment, the kneading
  step, the mote's flight and sprite; a strip tool on the bench page. First measurements.
- **Round 1 (pictures and timing).** From strips of every moment: the grooming paw was at the chest
  and not at the chin, the dips too small to see and the folded ear a flap; the weight shift could
  not be seen at all; the bat's wind-up stuck the paw out sideways before it struck; the kneading's
  paws left the board by a quarter of a millimetre less than could be seen; the tail's twitch was
  swallowed by its own slow springs; the stretching paw hung over the glass. All changed, then the
  per-moment table.
- **Round 2 (schedule, walls, cutting off).** The schedule brought under the ceiling in every mood,
  then the large moments made rarer when the bone-turn measure showed the cat moving more in total;
  the three wall fixes above; the `paw_wave` hand-over (the pop of 15); the weight going back to the
  built side on any action; the dormant cost.
- **Round 3** was three small things after the long runs: a little more margin for curious (busy
  15.3 to 14.9 %), and the ear's prick and the head's turn in `hear` scaled by the room beside a
  wall. I stopped there: the checks are green, the numbers I set a gate on are met or their misses
  are listed, and what is left needs eyes on the motion.

- **Follow-up round (asked by the orchestrator, 07:33 to 07:45; `SCHEDULE` numbers only).** The
  total-of-movement ceilings: see "The idle schedule, before and after". No pose, no timing, no
  other file's behaviour changed (the regression against pass B was repeated: the same result).

## What I looked at

In my own tab on `localhost:5175` (the bench page; the Browser pane was hidden throughout), with a
strip tool that uses the bench's `Capturer` on a fresh, seeded cat stepped at 1/60 s:

- strips of every moment at two sizes, front view; grooming also from the side, three-quarter left
  and three-quarter right with the lights off; the foreleg stretch from the side and three-quarter
  left; close-ups (640 px cells) of the raised arm in grooming, in the tail bat and in pass B's and
  ember's `paw_wave`; the mote's flights on the whole stage, lights on and off; grooming at the left
  spot and the tail bat at the right spot (the mirrored cases beside a wall); the wary and sleepy
  versions of several; a grooming cut off by a look target;
- the finished `captures/ember-2/idle-moments.png`, all twelve rows, at reading size;
- the bench's regenerated `walk.png` next to pass B's (the difference is the slow blink at the
  start), and the three changed rows of `pose.png` (`curl_sleep`, `wake`, `go_home`) next to pass
  B's. The other sheets I did not look at again: they are byte-identical to pass B's, or (pose and
  silhouette outside those three rows) pixel-identical.

## What is weak, or what I could not judge

- **I cannot watch it move.** The rhythm of the grooming (a dip every 0.74 s, 10 degrees deep) is
  the thing most likely to read wrong: as nodding, if it is too slow or too shallow, or as pecking
  if it is too quick. `GROOM.lick` and the `10 * lick` in `moment()` are the two numbers.
- **The large moments are now rare**, which is what the ceiling on the total of movement costs (the
  schedule section above): a grooming is something the owner may see once in an evening, and a
  playful cat is no more eventful than a calm one except for its sway and its tail bat. Whether that
  is the right trade is the owner's to see; the knobs are the weights in `SCHEDULE`.
- **A raised fore paw shows a thin sliver of stretched surface under the arm** in a close-up. It is
  the skin's weights at the leg's root, it is in ember's own `paw_wave` (I compared close-ups of
  ember, pass B's ember-2 and this), and I did not touch it; but grooming and the two bats hold a
  paw up for seconds, so it is on show for longer. At 7 cm it is a few pixels.
- The weight shift is small on purpose and is carried by the tail; from across a room it may not
  read at all. The ear turn by itself (the weak, idle kind) is an ear and perhaps the eyes: slight,
  and slighter when the ears are already flat (wary).
- The kneading lifts each paw 0.43 cm; near the frame it reads, across a room probably not.
- The mote on the Go: its size (a core about 3 mm across) and brightness were chosen from the
  bench's picture, not from the display. Looking straight up at it shows the viewer mostly the cat's
  chin for a second or two.
- Watching its tail turns the head far enough to hide the far eye, as `look_around` does.
- Timing was measured in calm; the other moods run the same poses at their own tempo (playful 8 %
  faster, sleepy 25 % slower) and were looked at in strips, not tabled.
- The cat hears nothing yet: `hear()` has only been called by idle and by my tools.
- The pose sheet's `curl_sleep` row is taken 3.0 s after `play`, which is now 1.5 s into the curl
  and not 3.0 (it is down and curled; the dimming of its glow is a little less far along).
- With the weight shifted, a blink or an ear flick still plays on the mirrored sit; everything else
  waits for the weight to come back (0.3 s).
- I did not run the scene, and the cat has not been seen on the Go (pass A's note stands: the scene
  has to be rebuilt before `cat=ember-2` works).

## Beyond the brief

- `Ember.hear(direction, strength)`: a public method on the cat that is not in the contract (the
  brief asked for an internal function and a description of how the scene could call it; the scene
  cannot reach an internal function, so this is the thin way in). Remove it and the scene has no way
  to call `Idle.hear`.
- `Idle.ask(kind, how)`: asks for one of the new moments as the next thing the cat does. Nothing in
  the cat calls it. It is how the tools picture and measure a moment, and it is what a "groom now"
  action would call one day.
- The sit's asymmetry flips with a weight shift and returns on any action (item 7 above).
- The limits on the cat's own look points beside walls, and the `paw_wave` hand-over.
- Old idle moments that move the tail (tail curl, tail swish, twitch, wiggle) now shrink with
  `travel` too; the brief's wording covers it, but it does change what an old tail swish does if a
  travel starts in the middle of it.

## For pass D (float and the wall hop)

- **Prove what you did not change.** `same.dev.ts` (scratch `passC/`) compares a frozen copy with
  the entry bit for bit with idle held off; it turned "I believe the gestures are untouched" into a
  measurement. Freeze a copy of this code first (`passC/lab/entries/base` is pass B's; make your
  own of pass C's).
- The bench's worst pops are still the hops' paws (7.90; 8.45 with the sleepy mood forced), exactly
  as pass B left them: `carryTo` in `brain.ts` and `clear` in `index.ts`.
- The kneading shows how to put a lead-in in front of an action: a step kind in `brain.ts`
  (`knead`), a clock the acting reads (`kneadT`), cleared in `setPlan`, so any other action drops it
  at once. A clearer crouch before the hop could be done the same way, or inside `HOP.gather`.
- A front paw off the floor: `pawTo()` in `acting.ts`. It works from a planted paw, so it is no use
  in the air: the float's paddling wants `pawPitch` and the hind `foot` channels (as `float` uses
  now) or the gait's carried paws.
- The soft body: an idle moment asks for squash through `mSquash`, which is added to the same
  `squash` the gestures use; the gate that keeps it out of hops and the float is unchanged (`own` in
  the soft-body block).
- A new moment stops when the cat is no longer "settled" (`Acting.idleState`): sitting, not busy, no
  hop, `travel` and `walkAmt` under 0.02. A float or a hop therefore ends any idle moment in 0.28 s
  by itself; nothing to add.
- The mote's sprite could light a landing or a float (a second quad of kind 2 would be two more
  triangles), but it is clipped at the walls with the halo, so it cannot replace the wall effect.
- **The update cost has little room on a warm machine.** The bench's update
  cost reads 17 to 19.5 µs for this code depending on how warm the Mac is, and pass B's own code
  reads 17 to 19 in the same minutes. Measure the old and the new in alternating fresh processes
  (`benchcost.dev.ts`), not against a number written down earlier. My reading of where the 0.8 µs
  goes, which I did not prove: in the bench's run every update is called "cold" (the bench skins
  7,000 vertices in between), so what costs is how much code and how many objects an update
  touches, not how much arithmetic it does; a tight loop (`cost.dev.ts`) shows no difference.

## Scratch tools (not part of the entry; the scratchpad may be cleared)

`/tmp/scratchpad/passC/`:
`run.sh <name>` runs `<name>.dev.ts` under Vitest; `ENTRY=base,ember-2` picks the cats (`base` is the
frozen copy of pass B's code in `lab/entries/base`; `lab/entries/moteoff` is this code with `MOTE`
off). `sched` (the schedule table: `MINUTES=`, `SEEDS=`, `MOODS=`), `oldkinds` (bone turn per kind
of moment), `moments` (the per-moment table: `MOOD=`, `ONLY=`), `yield` (cutting moments off:
`STEP=`, `MOOD=`, `LOOK=1`, `ONLY=`), `eyes` (how soon a moment gives way), `walls` (gaps in every
moment, mood and spot: `HS=5`, `ROWS=1`), `lookwalls`, `determ` (determinism and the mote's switch:
`MOTEOFF=moteoff`), `same` (bit-for-bit against pass B with idle held off), `draws` (draw counts and
heap), `ctrl` (each action's own pop, by mood and by when it is asked), `curlcut`, `benchcost` and
`cost` (update cost), `moodbench` (pass B's), `geom`, `eardbg`. `TARGETS.txt` is the targets as
written before tuning; `base-sched.txt` the ceiling; `final*-*.txt` the outputs quoted here (where
there are several, the highest number is the last); `r0-`, `r1-` ... the rounds. `sheet.js` is the
page-side tool that made the strips and `idle-moments.png`: paste it into a tab on the bench page
and call `__final(true)` (it kept itself in that tab's `localStorage` during the work; I removed its
keys and closed my tab at the end). `crop.mjs` cuts a sheet into bands without loss. Strips are in
`img/`. `round4/` is the follow-up round on the schedule: `model.py` (a small model of the
scheduler, used to choose values before measuring; not a measurement), `r1-sched.txt` and
`r2-sched.txt` (the two measured rounds; the second is the table above), `check.txt`, `determ.txt`,
`same.txt`, and `idle-before-round4.ts` (the file as first handed in).


---

# ember-2: handoff after pass B (the walk and the changes between postures)

Pass B of `entries/ember/PLAN-animation-polish.md`, built by an Opus 5.5 worker. Pass A's handoff
follows below, unchanged. `ember` is untouched (its files were checksummed before and after).

Last updated: 28 Nov 2026, 02:05 EST, end of pass B. Nothing is in progress.

## State

- `npm --prefix character-lab run typecheck`: clean.
- `npm --prefix character-lab run check -- ember-2`: **57 pass, 0 warn, 0 fail**. Worst pop 7.90 rad/s
  per step (`paw_l` at 17.44 s, the paws of a hop in: pass D's ground; pass A: 9.12, the walk's
  kink). The worst pop of anything on foot in the fuzz run is 6.7 (`paw_r`, the walk to a leave).
  Paw slide 0.004 cm over 3,129 contacts (pass A: 0.029). 14,260 triangles, 3 draws, 32 bones, as
  before. Update cost 16.6 to 17.9 µs over three bench runs (pass A 14.5 to 14.6 there); in four
  warm runs of the fuzz sequence each, 11.6-13.0 µs against pass A's 11.5-12.1: about 7 % more.
- Travel times (bench, calm; pass A in brackets): go_home 5.72 (6.10), go_left 6.90 (6.33),
  go_right 8.20 (7.38), go_back 7.42 (7.85), enter_left 5.72 (6.10), enter_right 6.45 (6.82),
  leave_left 9.07 (8.30), leave_right 7.77 (7.67). Second height (5 cm): worst 6.12 s (5.53).
- The seven sheets in `captures/ember-2/` were made from this code. `turnaround.png` and
  `onion-paw_wave.png` are byte-identical to pass A's (the look at rest and the gesture are
  unchanged); `pose.png` differs in 12 % of its pixels: the travel rows and the rows of the posture
  changes (curl_sleep, wake, hide, peek: the staging); the startle and stretch rows by a few pixels;
  the gestures above them not at all. `walk`, `path`, `crossing` and `silhouette` differ where the
  cat walks. `captures/compare-ember-vs-ember-2/` now also has
  `walk.png`, and its `pose.png` and `silhouette.png` were remade from this code.
- `reports/table.txt` and `reports/ember-2.json` hold this run; `reports/ember.json` was not touched.

## What changed, and why

Files: `gait.ts` (most of it), `brain.ts`, `index.ts`, `acting.ts`, `pose.ts`, `math.ts`. No change
to `design.ts`, `build.ts`, `sdf.ts`, `materials.ts`, `effect.ts`. SPEC.md section 7 ("The walk",
"Changes of posture in stages") describes the result.

1. **A real walk instead of a scurry.** Pass A's walk ran its clock at a capped 2.6 Hz and held each
   paw in the air for up to 0.37 s (a long step was slowed to 7.5 cm/s), so each paw was off the floor
   for most of its cycle (63 % of it even by the bench's floor threshold) and the footfalls bunched up (on a long straight walk the two hind paws
   lifted 0.01 s apart). Now a paw is in the air for a fixed time per style and stands for the rest
   of the cycle: calm duty 0.52, footfalls evenly a quarter cycle apart, hind left, fore left, hind
   right, fore right. Paws land where they will be under the body half-way through their stance,
   predicted from the speed the body is asked for (it was the present speed, so steps taken while it
   sped up fell short and were left behind), never much further ahead than the present pace takes
   it, and along a curve that turns with the body. Turning on the spot, each paw steps about every
   0.75 rad of the turn and the cat turns no faster than its paws can step round (1.75 to 2.2
   rad/s); it slows down before it walks into a turn.
2. **The walk's existing kink (9.12, `shin_l`) is gone.** It was a hind leg leaving the floor nearly
   straight. What fixed it and its cousins (each measured): the hind paws land a little further on
   (0.6 of the stance ahead, not 0.5); the body is 0.2 cm lower on the way (bent legs); a leg about to
   straighten steps early, predicted from how fast it is straightening, and lets its next call pass;
   a hind leg starts to stretch from 83 % of its length (it was 92 %), so its knee turns slowly near
   straight; the first swing from a nearly straight hind leg is up to 40 % slower; the hind foot flexes
   3 degrees in the air instead of 12 (the hind leg folded tight under the hip at mid-step and spun
   fast); hind paws step 15 % lower and stay in the air 15 % longer; a catching-up step longer than
   the stride takes up to 50 % longer; steps to a sitting place are at most 1.7 cm; the sitting places are taken facing the way it will sit (it used the heading it had
   mid-turn, which left a paw out of place and made it step again after sitting); the paws are not
   pinned to a sitting place while the cat is still standing on it.
3. **Shoulder blades, a steady head, a tail that trails.** All in `index.ts`, from the paws and the
   clock, scaled by how much it is walking. The shoulder joints move on the chest (`armLift` in
   `pose.ts`); the neck joint takes up the walk's motion of the body to first order (`neckShift`);
   the hips rise over a standing hind leg and roll toward the one in the air, the chest likewise over
   the front legs; the tail's sway is phased to trail the rump. Pass A's walk had the head moving as
   much as the chest (0.11 cm up and down, 0.31 cm sideways); it moves 0.015 and 0.044 now.
4. **Four walks from one step machine** (`WALK_STYLES` in `brain.ts`, `WALK_BODY` in `index.ts`):
   walk (calm), stalk (wary; curious near the glass), trot (playful), heavy (sleepy), blended by
   springs, so a mood change mid-walk changes the gait smoothly. The walk passes the real mood to the
   brain now (it always passed "calm"). On its way the walk's style carries the tail and ears instead
   of the mood: a wary or sleepy tail let down reached up to 1.5 cm through a wall in a turn (pass A's
   own wary tail went 0.24 cm through, and its sleepy ear 0.21). The routes are planned with the
   largest standing outline of any style (front 3.49 cm, head half-width 2.31; were 3.23 and 2.07),
   which lengthens some calm routes by a few tenths of a second.
5. **The first step.** From standing still: a weight shift back and off the fore paw that steps
   first, the head already turning where it is going, then that paw lifts and the body gets under
   way over a step or two (its speed follows the one asked for with a 0.2 s lag; it was 0.14 s).
6. **Getting up and sitting down in stages.** Getting up starts with a lean forward over the front
   paws (0.12 s); the walk starts once the haunches are up. Each part of the body follows the
   posture weights with its own lag (`STAGING` in `acting.ts`), with a new brain spring `down` so that
   sitting to lying or hiding does not dip toward standing half-way. Arriving, the cat starts to sit
   as soon as the hind paws are placed and the front ones are coming down.
7. Small things on the way: `Spring.step` returns at once when a spring is at rest on its goal
   (within 1e-7: snapped there), which with the numeric tables pays for most of the added work.

## Targets (written before tuning: scratch `passB/TARGETS.txt`) and what was measured

Gait, on a long straight walk (a test stage 30 cm wide so the walk is long enough to measure;
1/240 s steps). "Own" swing and duty are the gait's own times; the bench's floor threshold (a paw
counts as down below 0.07 cm) makes a swing look about 30 % shorter.

| | speed cm/s | cadence Hz | own swing s | own duty | stride cm | order | pop | target |
|---|---|---|---|---|---|---|---|---|
| pass A, every mood | 6.36 | 2.32 | 0.37 | 0.13 | 2.78 | hind paws together | 10.6-11.0 | |
| calm | 5.62 | 1.99 | 0.243 | 0.52 | 2.89 | HL FL HR FR, even | 5.4 | 5.6-6.4, 1.8-2.1, 0.19-0.24, 0.55-0.65, 2.8-3.4 |
| wary (stalk) | 3.53 | 1.29 | 0.30 | 0.61 | 2.69 | even | 6.8 | 3.3-4.2, 1.0-1.3, 0.28-0.36, 0.65-0.76, 2.6-3.6 |
| curious (far from the glass, walking away from it) | 5.37 | 1.94 | 0.25 | 0.51 | 2.90 | even | 5.2 | calm far, stalk near |
| playful (trot) | 6.83 | 2.45 | 0.20 | 0.52 | 2.84 | even | 7.5 | 6.9-7.8, 2.4-2.8, 0.14-0.19, 0.45-0.56, 2.6-3.2 |
| sleepy (heavy) | 4.37 | 1.68 | 0.29 | 0.52 | 2.66 | even | 5.5 | 4.2-5.0, 1.2-1.5, 0.24-0.30, 0.62-0.72, 3.0-3.8 |

Body in the walk (cm unless degrees; per gait cycle, peak to peak):

| | hip bob | chest bob | head bob | chest sway | head sway | head turn ° | shoulder blade (rel. chest) | tail mid / tip lag ° | tip sway |
|---|---|---|---|---|---|---|---|---|---|
| pass A calm | 0.081 | 0.108 | 0.114 | 0.285 | 0.310 | 2.2 | 0 | 182 / 244 | 0.48 |
| calm | 0.054 | 0.033 | 0.014 | 0.199 | 0.043 | 1.1 | 0.19 (highest at 0.67 of its paw's cycle) | 117 / 170 | 0.72 |
| wary | 0.032 | 0.024 | 0.018 | 0.165 | 0.017 | 0.7 | 0.29 (+0.18 all the time) | 102 / 163 | 0.19 |
| playful | 0.103 | 0.048 | 0.023 | 0.147 | 0.049 | 1.4 | 0.14 | 124 / 172 | 0.98 |
| sleepy | 0.072 | 0.040 | 0.025 | 0.213 | 0.098 | 1.0 | 0.19 | 95 / 166 | 0.28 |

Carriage against calm: wary hips 0.36 lower, chest 0.48, head 0.62; sleepy head 0.33 lower; trot
hip bob 1.9 times calm's. Targets: shoulder blade 0.18-0.30 calm (met), 0.28-0.45 stalk (met); head
vertical ≤ 50 % of the chest's (calm 44 %), sideways ≤ 50 % (22 %), head turn ≤ 1.5° (1.1); tail mid
50-120° (117), tip 120-240° (170), tip sway 0.4-1.0 (0.72); stalk 0.25-0.40 / 0.35-0.55 / 0.4-0.8
lower (met); sleepy head 0.3-0.6 lower (0.33); trot bounce ≥ 1.8× (1.9).

Easing (calm, bench stage; seconds from `play`; 10 %-90 % of each part's travel; pass A in brackets):

| | |
|---|---|
| getting up (go_back from home) | lean forward 0.08 cm at 0.13 s (none); front 10 % 0.07 (the lean), tail 0.35, haunches 0.45-0.97 (all 0.18-0.23 in pass A, haunches 0.23-0.75); weight shift 0.076 cm sideways before the first step (0.044); first paw lifts 0.95 s (0.58) |
| arriving, toward the viewer (go_home from back) | haunches 2.61-3.13, front 2.80-3.35, tail's wrap 2.90-3.50 (pass A: haunches 2.69-3.20, wrap 2.70-3.13, front 2.83-3.38); reports idle 3.05 (3.13); steps after it is down: 0 (1) |
| arriving from the side (go_right from left) | last paws down 4.38, haunches 4.52-5.04, front 4.68-5.20, wrap ends 5.39 (pass A: haunches 4.10-4.60, wrap 3.93-4.51); reports idle 4.96 (4.52); steps after it is down: 0 (2) |
| lying down | front 0.38, head 0.40, haunches 0.44, tail 0.46, wrap 0.68-1.40 (pass A: wrap and tail first, 0.17-0.22) |
| rising from lying (wake) | head 0.26, front 0.32, haunches 0.38, tail 0.40, wrap 0.44 (pass A: 0.19-0.23, all together) |
| hiding | head 0.12, front 0.23, haunches 0.28, tail 0.30, wrap 0.42 (pass A 0.11-0.23) |
| peek (out of hiding) | front 0.53, head 0.61 (its look to the sides muddles this measure), tail 0.60, haunches 0.63 (pass A 0.32-0.36) |

Against the easing targets: met for the wind-up, the weight shift (sideways), the first paw (0.6-1.0
s), the arrival toward the viewer (haunches, front 0.19 s later, wrap 0.10 s after the front and
last), no paw after sitting, lying down, waking and hiding in order. Missed: the side arrival is
0.44 s longer than pass A's (target ≤ 0.3: the routes now keep a wider berth); the haunches start
0.14 s after the last hind paw (target 0.1); the gaps between parts lying down are 0.02-0.06 s (target
0.05-0.25: the lie spring is slow and the lags small against it); peek's order is not clear from the
numbers.

## Pops, walls, three paws up

- Bench fuzz worst 7.90 (a hop). Anything on foot ≤ 6.7. With each mood forced through the whole
  bench run (`moodbench.dev.ts`; pass A in brackets): calm 7.93 (9.38), wary 7.55 (10.29,
  a WARN in pass A), curious 7.92 (9.38), playful 7.99 (9.01), sleepy 8.45 (9.39); every one is a
  hop's paws; all 50 checks pass in every mood. Worst travel with the mood forced: calm 9.07, curious
  9.33, sleepy 9.40, wary 9.43 (leave_left from mid-crossing: a 180-degree turn at the stalk's pace), playful 8.43
  (pass A 8.30 in every mood: its walk did not change with the mood). Paw slide 0.004-0.005 cm in every
  mood (pass A 0.004-0.043).
- The long test walk, every mood: worst 5.2 (curious) to 7.5 (trot, as it sets off); pass A's walk
  8.7 to 11.0 there. Single travels on the bench stage (go_right from left, go_home from back, go_back
  from home, leave_left from right; calm, wary, playful, sleepy): on foot 3.7 to 7.3, the hops at the
  end of a leave 7.1 to 7.9.
- Gaps to the walls and the back panel during travels on foot, glow included, every mood, from every
  spot to every other (`walls.dev.ts`): smallest gap to a side wall 0.09 cm (sleepy, an ear's
  glow), to the back panel 0.00 cm (wary, the tail's glow at the back spot as it sits down: touching,
  not through); calm 0.21 and 0.11. Pass A: a sleepy ear 0.21 cm through the left wall, a wary tail
  0.24 cm through the right wall and 0.09 cm through the back panel, calm 0.01 and 0.16. The body
  comes at most 1.10 cm through the glass on the way (the stalk's head; pass A 0.95, its lean_in 1.5)).
- Three paws in the air at once: 3.5 % of the time in calm travels, 2.1 wary, 4.2 playful, 1.9 sleepy (pass A 5.2 to 5.3 % in every mood). Most are overlaps of a hundredth of a second in fast turns;
  the longer ones (up to 0.2 s) are the two front paws together at the start of a walk, when the
  front legs are stretched after rising.

## Rounds

- **Build.** The gait clock, swing times and landing prediction; styles; the body's walk motion
  (shoulder blades, steady head, tail phase); the weight shift and the lean; staged postures. First
  full measurement: the walk itself was even and the head steady, but pops of 18-34 in the hind legs
  at starts, stops and turns, and the travel times of wary close to 10 s.
- **Round 1 (pops in the walk).** From traces of every pop over 9: the stride geometry (cadence up,
  body lower, hind paws land further on), the prediction from the asked-for speed, the turn cap and
  stepping for the coming turn, slowing before a turn, the landing cap, the softer hind leg, the curve
  through mid-step, the paw that waits after landing. Walk pops 6-9; bench fuzz 8.5.
- **Round 2 (arrival and cost).** Sitting as soon as the hind paws are placed; places taken facing the
  sitting heading; the `down` spring; longer lags for lying and peeking; the update cost from 19.5 to
  16.7 µs (numeric tables, a first-order steady head, skipping the walk when not walking).
- **Round 3 (what the mood-forced bench and the wall gaps found).** The mood's tail and ears replaced
  by the walk's on the way; the outline measured with every carriage; the tail wrapping early by the
  back panel; steps to a sitting place at most 1.7 cm; a turn cap of 2.2 rad/s; the slower first
  swing from a nearly straight hind leg; no anchoring on the place it sits on; a catching-up step
  longer than the stride takes longer; the stalk steps lower. Last, a check of every travel per mood
  found a hop's pop raised to 9.23 in sleepy: the paw's roll-through had been tied to the style's
  step height, which made a landing paw tip faster in a low-stepping style; it uses the standard
  height again (7.75). Before a hop the cat also straightens up from its walk carriage first. I
  stopped here: the bench is green, every number I set a gate on is met, and what is left needs eyes
  on the motion.

## What I looked at

Numbers first (scratch `passB/`: `gait`, `ease`, `pops`, `legs`, `swingdbg`, `liftdbg`, `fuzz` with
`TR0/TR1/PAW/FORCE`, `moodbench`, `walls`, `air`, `cost`, `prof`). Then, in my own tab on
`localhost:5175`: the bench's walk sheet and path sheet for both cats; a strip of the first 1.5 s of
go_right (rise, lean, weight shift, first step); a side-camera strip of go_home from the back spot
(rise, walk, arrival) every 0.15 s; four large side-camera frames of the walk, ember beside ember-2;
the four styles side by side at the same moment of go_home; the final pose sheet's posture and travel
rows against pass A's. In the stills: the stalk reads clearly (low, neck out, tail low and hooked),
the trot carries its tail high, the sleepy walk hangs its head; the walking legs look natural, with
longer strides than pass A's; nothing crosses anything.

## What is still weak, or what I could not judge

- **I cannot watch it move.** The shoulder blades move 0.2-0.3 cm on a 7 cm cat; whether that reads
  at arm's length on the Go, and whether the steady head looks alive or "floating", needs eyes. The
  amounts are in `WALK_BODY` (`scapUp`, `scapDown`, `scapBase`, `steady`).
- The duty factors are below the targets (calm 0.53, stalk 0.63): a longer stance with this speed
  means a longer stride than the legs can reach without straightening, and shorter swings cost pops.
  It is a walk (two paws or fewer in the air nearly always), but not a deliberate 0.6-0.7.
- The first paw lifts 0.95 s after `play` (pass A 0.58): the lean, the staged rise and the weight shift
  each take a little. Some routes are slower (go_right 8.2 s worst, leave_left 9.07 s; wary 9.43 s with
  the mood forced); all are inside 10 s. The path sheet's sequence: go_left 3.02 s (pass A 2.43),
  go_back 5.85 (6.43), go_right 3.57 (3.27), go_home 4.62 (4.63), leave_right 5.18 (4.75), enter_left
  5.15 (5.52).
- The two front paws can still lift together for up to 0.2 s at the start of a walk (the front legs
  are stretched after rising). A turn can show three paws up for a frame or two.
- The walk sheet's frames are small; I judged gait and timing by numbers, poses by larger stills.
- The wary back-panel gap is 0.00 cm at the back spot as it sits (touching, not through). Pass A's
  own wary and sleepy travels went through walls by 0.15-0.24 cm; those are fixed.
- Update cost is up 14 % (16.6 against 14.5-14.6 µs).
- I did not run the scene; `ember-2` still needs the scene rebuilt to be seen there (pass A's note).

## For passes C and D

- **Pass C (idle).** Nothing in the idle changed except that `Spring` now snaps to rest (by less than
  1e-7). The staging (`STAGING` in `acting.ts`) applies to any posture change, so a new idle moment
  that changes posture (kneading before curling up, a stretch of one foreleg) gets the order for free;
  a moment that should move the front before the haunches needs its own lag there. `br.travel` (0..1)
  says the cat is on its way; the walk's carriage is gated by it, and the mood's tail and ears are
  scaled by `1 - travel` while standing (`tailMood`, `earMood`), so an idle moment that moves the tail
  while walking should do the same, or it will reach past the room the routes leave. The shoulder
  joints and the neck joint can move (`armLift`, `neckShift` in `pose.ts`); a weight shift in idle
  could use `armLift` (both shoulders) as the walk does.
- **Pass D (float and hops).** The worst pops of the bench are now the hops' paws (7.9 in hopIn, 7.5
  in leave_right's take-off; 7.9 to 8.5 with a mood forced): the carried paws switching on and off
  (`carryTo` in `brain.ts`) and their pitch (`clear` in `index.ts` uses the standard step height on
  purpose). The gait's clock runs only while walking (`walking` in `integrate`); during a hop
  `mayStep` is false as before. The launch of a walk (`shift`, `launchT`) is set only when a move
  starts from standing still; a hop's landing goes straight into a walk without one (it is already
  moving). The soft body is still off while walking; a landing squash would be in a hop, where it
  is free.
- For the plan: passes C and D should measure on a stage where the motion is long enough to measure
  (I used a 30 cm wide stage for the gait; the bench's window allows only 0.3-0.5 s of straight
  walking). And a mood-forced bench run (`moodbench.dev.ts`) found things the bench's own run did not.

## Scratch tools (not part of the entry; the scratchpad may be cleared)

`/tmp/scratchpad/passB/`:
`run.sh <name>` runs `<name>.dev.ts` under Vitest; `ENTRY=base,ember-2` picks the cats, where `base`
is a copy of pass A's ember-2 in `lab/entries/base`. `WIDE=1` builds the cat on a 30 × 30 cm stage.
`gait` (the gait and body tables; `MOODS=`, `ORDER=1`), `ease` (the order of the parts in each
change; `CASES=`), `pops` (pops in one travel with context; `SETUP= ACT= MOOD= WARN=`), `fuzz` (the
bench's fuzz run; `FORCE=<mood>`, `TR0/TR1` trace window, `PAW=` one paw's swing), `moodbench` (the
bench's own checks with one mood forced), `walls` (gaps to walls and back panel during travels),
`air` (three paws up), `legs`, `swingdbg`, `liftdbg`, `crossing`, `trace`, `cost`, `prof`, `ext`.
`TARGETS.txt` is the targets as written before tuning; `base-*.txt` are pass A's numbers and
`final-*.txt` the outputs quoted here. `pngdiff.mjs` compares two sheets row by row. In the Browser
pane, `window.__one(name, action, times, {setup, view, scale, cols, crop, both})` and
`window.__moods(name, action, [t], moods, {...})` (defined in my tab only, not stored) save
`captures/ember-2/tmp-<name>.png`; I moved every one into `passB/img/` (none left in `captures/`).


---

# ember-2: handoff after pass A (timing and poses)

`ember-2` is a copy of `ember`, made for the animation polish in
`entries/ember/PLAN-animation-polish.md`. `ember` itself is untouched (its files were checksummed
before and after). This file covers pass A only. Read `SPEC.md` (section 7 is what changed) and
the header comment of `acting.ts`.

Last updated: 28 Nov 2026, 00:41 EST, end of pass A. Nothing is in progress.

## State

- `npm --prefix character-lab run typecheck`: clean.
- `npm --prefix character-lab run check -- ember-2`: **57 pass, 0 warn, 0 fail**. Worst pop
  9.12 rad/s per step (`shin_l` at 70.15 s of the fuzz run): the same event and the same value as
  ember's on this machine (it is a kink in the walk, which pass A did not touch; see "For pass B").
  Foot slide 0.029 cm (ember 0.029). 14,260 triangles, 3 draws, 32 bones, as ember.
  Update cost 14.1 to 15.3 µs over several runs (ember 13.3 to 13.4).
- The seven sheets in `captures/ember-2/` were made from this code (a second render of each was
  byte-identical). `captures/compare-ember-vs-ember-2/pose.png` and `silhouette.png` are the two
  cats side by side. Below the header strip, `turnaround.png` and `path.png` are pixel for pixel
  ember's; `walk.png` differs in 0.09 % of its pixels and `crossing.png` in 0.10 % (the eyes).
- `reports/table.txt` now holds ember-2's table (the bench rewrites it on every run);
  `reports/ember.json` was not touched.

## What changed, and why

All of it is in `acting.ts`, with small parts in `math.ts`, `index.ts` and `brain.ts`. No change
to `design.ts`, `build.ts`, `sdf.ts`, `materials.ts`, `effect.ts`, `gait.ts`, `pose.ts`.

1. **A timing profile per gesture** (`PROFILE` in `acting.ts`; `Move` and `track` in `math.ts`).
   Ember's gestures were a smooth rise and fall through one soft spring: no wind-up, 0.2 to 0.35 s
   to arrive but starting a third of a second late, no overshoot. Now each has anticipation, a
   quick move past its pose, a settle, a longer hold and an eased release. The profile is only a
   target: while a gesture runs the body's springs are quickened about twofold (`quicken`) so they
   follow it, and the springs still carry the pose, so anything can cut in (the fuzz run's worst
   pops are the same list as ember's). Parts read the profile 0.04 to 0.15 s apart.
   In `brain.ts` the stretch starts 0.04 s later and rises faster (it gathers first).
2. **Pushed key poses.** `look_around`: more turn (48°), the chest and hips go with it, the near
   ear leads, the tail stands taller or curls in. `acknowledge`: sits up tall and symmetrical,
   ears pricked, the tail up beside it like a flag with a quiver (ember tilted its head, which
   read like a small `head_tilt`). `paw_wave`: the paw goes out beside the cheek, clear of the
   head, the body leans, the tail stands. `lean_in`: lower and further, the tail laid flat round
   toward the paws with a twitching tip. `head_tilt`: 34° with a counter-curve of the body and a
   tight hook of the tail. `wake`: the rise carries on into an upward stretch with a roll of the
   head, eyes shut. `peek`: head and one ear first, eyes darting, during the cautious rise.
3. **Soft body.** Two new channels (`CH.squash`, `CH.headSq`, 77 channels in all). The whole cat
   stretches and squashes about its place on the floor as a scale on the `root` bone with the
   volume kept; the head does the same on the `head` bone. Paw targets are divided by the scale
   before the legs are solved, so planted paws do not move. Driven by how fast the head rises or
   sinks and by what a gesture asks. Off in hops, in the float and while walking.
4. **Eyes.** The gaze is a fixation in the cat's frame that jumps and rests; the eyes get there
   before the head. A big head turn takes a blink with it. The lids follow the gaze.
5. **Attention.** With a look target each mood holds its gaze differently (`ATTENTION`).
6. Found on the way and fixed (each was measured first):
   - a raised paw now leaves the board straight up, swings out round its shoulder and comes
     straight down (`index.ts`): the first version slid 0.07 cm when a wave was cut off by a
     travel, and its elbow flicked at lift-off (pop 9.1);
   - what several things ask of the ears is summed before the room limit is applied, and the
     waking ear flick uses the ear with room: ember itself puts an ear through the wall by 0.10 to
     0.16 cm in a wary startle or a wake at the right spot; ember-2 does not;
   - the eyes are placed exactly at their rest target when the pose is settled at build time (my
     first version left them looking up in the as-built pose);
   - the startle's jolt is 0.45 cm instead of 0.5: with the stretch on top the stiff legs ran out
     of reach.

## Timing: targets written before tuning, and what was measured

Measured by a fixed-step run at 1/240 s (`timing.dev.ts`): the progress of an action is the
displacement of nine body points projected on the displacement of its held pose.

Targets (written 28 Nov 2026 00:00 EST, before any tuning): anticipation 8 to 25 % of the move;
main move (10 to 90 %) at most 0.20 s for head gestures and 0.30 s for whole-body ones; time to
the peak: acknowledge ≤ 0.42, head_tilt ≤ 0.42, look_around ≤ 0.50, lean_in ≤ 0.62, paw raise
≤ 0.50, stretch ≤ 1.0 s; overshoot 4 to 10 %; settled within 0.25 s of the peak; hold at least
0.6 s with the bench's pose-sheet moment inside it; startle peak ≤ 0.16 s; pose size (rms cm):
acknowledge ≥ 0.45, head_tilt ≥ 0.55, look_around ≥ 0.80, lean_in ≥ 0.95, paw_wave ≥ 1.3; head
turn in look_around 220 to 420°/s; pops ≤ 3 on spine and head, fuzz worst < 10.

| Action | | wind-up % | 10 % at | 90 % at | peak at | over % | settled | hold s | size cm | head °/s | pop |
|---|---|---|---|---|---|---|---|---|---|---|---|
| look_around | ember | 0.0 | 0.33 | 0.67 | 0.74 | 0.5 | 0.72 | 0.74 | 0.62 | 143 | 0.0 |
| | ember-2 | 7.8 | 0.23 | 0.39 | 0.51 | 5.0 | 0.58 | 1.00 | 0.80 | 407 | 0.2 |
| acknowledge | ember | 31.6 | 0.33 | 0.50 | 0.63 | 1.8 | 0.53 | 0.95 | 0.27 | 90 | 0.2 |
| | ember-2 | 19.5 | 0.24 | 0.35 | 0.44 | 6.4 | 0.51 | 1.10 | 0.45 | 141 | 0.3 |
| paw_wave | ember | 0.0 | 0.31 | 0.61 | (1.63) | 2.4 | 0.67 | 1.54 | 1.22 | 32 | 1.1 |
| | ember-2 | 0.8 | 0.32 | 0.50 | 0.75 | 3.0 | 0.76 | 1.63 | 1.37 | 70 | 3.5 |
| lean_in | ember | 15.9 | 0.42 | 0.75 | 0.87 | 0.4 | 0.84 | 1.14 | 0.69 | 16 | 0.1 |
| | ember-2 | 13.6 | 0.32 | 0.50 | 0.61 | 5.6 | 0.69 | 1.38 | 0.95 | 94 | 0.2 |
| head_tilt | ember | 10.0 | 0.32 | 0.53 | 0.67 | 1.2 | 0.57 | 0.87 | 0.39 | 115 | 0.0 |
| | ember-2 | 10.4 | 0.20 | 0.33 | 0.42 | 6.3 | 0.50 | 1.05 | 0.47 | 263 | 0.2 |
| startle | ember | 0 | 0.07 | 0.18 | 0.26 | n/a | 0.26 | 0.25 | 0.72 | 136 | 0.8 |
| | ember-2 | 0 | 0.05 | 0.15 | 0.23 | n/a | 0.17 | 0.18 | 0.92 | 192 | 0.9 |
| stretch | ember | n/a | 0.51 | 1.07 | 1.27 | 0.6 | 1.23 | 1.71 | 1.16 | 28 | 0.6 |
| | ember-2 | n/a | 0.40 | 0.81 | 0.99 | 0.1 | 0.95 | 1.93 | 1.15 | 36 | 0.6 |
| curl_sleep | both | 0 | 0.35 | 1.04 | 1.43 | 0.3 | 1.33 | 2.96 | 1.51 | 76 | 4.7 |
| wake | ember | 0 | 0.20 | 0.98 | 1.89 | 4.2 | 2.13 | 2.52 | 1.51 | 98 | 9.1 |
| | ember-2 | 0 | 0.20 | 0.75 | 1.72 | 15.8 | 2.10 | 2.75 | 1.51 | 189 | 8.9 |
| hide | ember | 0 | 0.20 | 0.81 | 1.13 | 0.0 | 1.05 | 1.69 | 0.98 | 21 | 5.5 |
| | ember-2 | 0 | 0.14 | 0.80 | 1.13 | 0.0 | 1.05 | 1.70 | 0.98 | 21 | 5.7 |
| peek | ember | 0 | 0.33 | 1.95 | 2.52 | 0.4 | 2.37 | 1.55 | 0.99 | 56 | 5.9 |
| | ember-2 | 0 | 0.26 | 1.99 | 2.42 | 0.6 | 2.28 | 1.51 | 0.99 | 112 | 5.8 |
| float | both | 0 | 0.33 | 0.87 | 1.03 | 0.5 | 1.00 | 1.35 | 1.44 | 7 | 0.4 |

(Times are seconds from `play()`. wake's "over" is the upward stretch past the final sit, which
is the point of it. The pops of curl_sleep, wake, hide and peek are the hind paws shuffling under
the cat, ember's own.)

Against the targets: **met** for the main-move times, the overshoots of look_around, acknowledge,
lean_in and head_tilt, every settle and hold, the sizes of acknowledge, look_around, lean_in and
paw_wave, the head-turn speed, the pops. **Missed, all small:** look_around's wind-up 7.8 % (8)
and peak 0.51 s (0.50); acknowledge's peak 0.44 s (0.42); paw_wave's wind-up (0.8 %: the dip is in
the chest and this measure is dominated by the paw) and overshoot 3.0 % (4); head_tilt's size 0.47
(0.55: I would not roll the head further than 34°); the startle's peak 0.23 s (0.16 was too
ambitious: 90 % is reached at 0.15 s). The startle's "overshoot 10 to 20 %" was a mistake in the
target: that number in ember came from the window the measure uses, not from an overshoot.

Peak speeds of the loose parts (ember, then ember-2): ears, deg/s: look_around 46, 138;
acknowledge 169, 276; head_tilt 48, 118; startle 564, 584. Tail tip, cm/s: look_around 1.3, 3.9;
acknowledge 2.0, 13.1 (the flag going up); lean_in 1.9, 13.6 (laid down); head_tilt 1.4, 3.7.
The quickest joint of all is the raised arm in paw_wave: 1,155 deg/s (ember 785).

## Silhouettes: how much each gesture's front outline differs from idle

`sil.dev.ts` skins the body on the CPU, projects it along the bench's front camera direction and
counts the area that is in one outline and not in the other, as a percentage of the idle
outline's area, at the bench's pose-sheet moment.

Floor, set from ember's best (curl_sleep 54.8) and worst (look_around 11.7): **22 %** for every
gesture, and **30 %** between any two of the four look-alikes.

| Gesture | ember | ember-2 | | Pair | ember | ember-2 |
|---|---|---|---|---|---|---|
| look_around | 11.7 | 27.9 | | acknowledge / lean_in | 28.8 | 40.1 |
| acknowledge | 17.3 | 23.8 | | acknowledge / head_tilt | 34.3 | 43.7 |
| paw_wave | 18.0 | 26.1 | | acknowledge / look_around | 19.2 | 34.3 |
| lean_in | 17.2 | 24.9 | | lean_in / head_tilt | 28.5 | 32.2 |
| head_tilt | 28.2 | 30.9 | | lean_in / look_around | 24.7 | 39.8 |
| startle | 31.6 | 35.8 | | head_tilt / look_around | 31.2 | 34.8 |
| stretch | 35.3 | 37.6 | | wake / acknowledge | 18.4 | 25.9 |
| curl_sleep | 54.8 | 54.8 | | peek / hide | 19.3 | 23.8 |
| wake (mid-rise) | 9.4 | 26.1 | | | | |
| hide | 42.2 | 42.2 | | | | |
| peek | 33.1 | 37.0 | | | | |

Every gesture clears the floor; acknowledge is the lowest. From the side (`VIEW=side`):
acknowledge 14.5 to 29.9, lean_in 55.9 to 78.6, wake 13.4 to 32.5, look_around 15.7 to 20.1.

## Eyes, attention, soft body, idle, walls (numbers)

- **Eyes** (`gaze.dev.ts`: a look target for 30 s that moves across between 12 and 18 s). Ember's
  gaze glided for up to 5.2 s at a stretch and never jumped. Ember-2's gaze rests 73 to 95 % of
  the time, jumps 13 to 32 times, each jump over in 0.045 to 0.075 s, and never glides for more
  than 0.22 s (what is left is the eye a few hundredths of a second behind a moving head).
- **Attention**, share of the time the eyes are on the target: curious 100 %, playful 100 %, calm
  45 % (three looks of 4.3 s, away 7.8 s), wary 44 % (ten glances of 1.2 s, away 1.7 s, head a
  quarter of the way), sleepy 29 % (three looks of 2.7 s). Ember: 100 % in four moods; in wary its
  eyes sat about 9° to one side of the target the whole time.
- **Soft body** (`soft.dev.ts`): most stretch 4.9 %, most squash 4.6 % (startle +4.8 / −4.6,
  acknowledge +4.1 held at 3.2, wake +4.8, hide −3.8, stretch +4.9 / −3.6); volume kept to
  1e-14; 0.0 % during go_left and float. Back under 0.3 % by the end of each gesture (paw_wave:
  0.2 s after it).
- **Idle is the same** (`idle.dev.ts`: the two cats side by side for 60 s of idle in each mood, no
  look target): the largest difference in any bone's rotation at any moment is 0.06° (calm,
  curious), 0.16° (sleepy), 0.26° (playful, wary); total bone travel is the same within 0.3 %; the
  idle moments come in the same order at the same times (the eyes use a generator of their own).
  Only the glance changed: the eyes jump there instead of gliding.
- **Walls** (`spots.dev.ts`: every gesture in every mood at every spot, 240 cases, 7 cm): ember
  goes through a wall in 2 of them (an ear at the right spot, 0.11 cm in a wary startle and
  0.10 cm in a calm wake; 0.16 cm in a shorter run with the gestures in another order); ember-2
  in none; its smallest gap is 0.04 cm (wary peek at the right spot, as ember). At 5 cm (calm,
  wary, curious): ember −0.08, ember-2 +0.03. Back panel: smallest gap 0.15 cm (ember 0.08, in
  the stretch at the back spot). The body comes 1.50 cm through the glass in lean_in (ember 1.15,
  in a stretch); the bench's own record `motionMaxFrontCm` is 1.29 (ember 1.27).
- Paw placement over the fuzz run (`ikerr.dev.ts`): never off its place (ember: up to 0.015 cm).

## Rounds

- **Build.** Everything above in a first version; first full measurement.
- **Round 1.** From the numbers and the bench's sheets: wake was under the floor at its pose-sheet
  moment (19 %, then 26 % with the roll of the head), look_around and the acknowledge /
  look_around pair were marginal, acknowledge's wind-up was 32 % of a small move, paw_wave's arm
  was nearly straight at the top (pop 5.4), and the taller tail and the leans took room they did
  not have beside a wall (a tail tip 0.39 cm through the wall at home in sleepy look_around).
  Fixed all of these; the wall rules in SPEC.md "Manners beside a wall" are the result.
- **Round 2.** A last look at the sheets and a full fuzz listing: found the eyes looking up in the
  as-built pose, a slope kink in the raised paw's path (a pop of 9.0 when a wave was cut off by a
  travel) and the startle's legs out of reach. Fixed. Numbers and sheets did not otherwise change.
- A third round was not used: nothing left that the numbers or the sheets showed.

## What I looked at

- `captures/ember/pose.png` and `silhouette.png` first; then, on `localhost:5175` in my own tab,
  side-by-side strips of the live view (`?compare=ember,ember-2`, 10 to 15 moments per action,
  left ember, right ember-2) for look_around, acknowledge, paw_wave, lean_in, head_tilt, startle,
  stretch, wake, peek, hide and go_left; the eyes with a look target in calm and wary; a grid of
  five gestures in sleepy, wary, playful and curious; a grid of five gestures from hiding and at
  the left and right spots; the bench's pose and silhouette sheets for both cats side by side
  (front, three-quarter and side views); ember-2's walk, onion and compare sheets.
- Outline overlays from `sil.dev.ts` (idle in red, the gesture in blue), front and side.
- I did not look at the turnaround and crossing sheets by eye; they were compared with ember's
  pixel by pixel instead (0 % and 0.10 % different).

## What is still weak, or what I could not judge

- **I cannot watch it move.** Everything about feel is from numbers and stills 0.05 to 0.3 s
  apart. Whether a 407°/s head turn and a 0.11 s tilt read as "deliberate" or as "too quick for a
  calm cat" on the Go is the owner's call. If it is too quick, the profiles' `tGo` to `tHit`
  spans are the one place to lengthen.
- Whether a soft body of 3 to 5 % reads at 7 cm on the display, or is too subtle, or too jelly.
  The two numbers are the 0.011 gain and the 0.04 limit in the soft-body block of `acting.ts`.
- look_around turns the head 48°: from straight in front the far eye is nearly hidden for a
  second on each side. The other views of the display will see the face, but the eyes are this
  cat's best feature. 40° (ember's) would bring it back at the cost of some outline.
- A blink on every big head turn means three blinks in look_around. It may read as blinky.
- The attention timings (calm looks away for 6 to 10 s; wary glances for about a second) are my
  guesses; nobody has seen them with a real person in front of the camera.
- acknowledge is the least changed outline (23.8 %); it relies on the tail flag and 3 % of height.
- curl_sleep, hide and the rises of wake and peek keep ember's pace, because the hind paws shuffle
  under the cat while they run (hide still takes 0.8 s to get down). They only gained accents.
- paw_wave's arm is the quickest thing on the cat (1,155 deg/s) and has the largest gesture pop
  (3.5). It reads fine in the strips; I could not judge it in motion.
- lean_in comes 1.5 cm through the glass (ember 1.15).
- Timing was measured in the calm mood only (sleepy slows everything by 15 %, as before). The
  wall gaps at 5 cm were measured for three moods, not five.
- Update cost is up by 6 to 15 %.

## For the next passes

- **The scene does not know `ember-2` yet.** `http://localhost:5173/?cat=ember-2&director=0`
  answered "no cat entry "ember-2", showing ember": the scene finds entries with a glob that its
  dev server resolved before this folder existed. It needs that server restarted (or the frame
  rebuilt) before `cat=ember-2` works. I did not restart anything.
- **Pass B (walk and posture changes).** The worst pop of the whole bench is a kink in the walk
  (`shin_l`, 9.12, WARN is at 10) and it is touchy: a soft-body scale of 0.3 % during the walk
  made it 9.66. That is why the soft body is switched off while walking, in two places:
  `own` in the soft-body block of `acting.ts` and the `(1 - smoothstep(walk * 1.25))` in
  `index.ts`. The posture changes carry 8.4 to 8.9 (thighs, the hind paws' shuffle between the
  `sit` and `low` stances); quickening the hips during hide raised it to 6.7 from 5.7 without
  getting the cat down sooner, so I took it out. Sitting down and getting up in a travel have no
  soft-body accent at present. The eyes now lead the head into a turn while it walks.
- **Pass C (idle).** The idle moments use `ctx.random` exactly as ember did; the eyes and the
  attention use `eyeRandom`. For a new moment: `track()` for its timing, `tailTo` / `tailStand` /
  `tailCurl` for the tail, a stepped gaze offset (the fixation turns a step into a jump; a ramp
  becomes two small jumps), `squash` / `headSq` for the soft body, and `this.freeL`, `freeR`,
  `wideFree`, `tailFree`, `backFree` for room. The tail has 0.64 cm beside it at home;
  `tail.dev.ts` prints how far a tail shape reaches.
- **Pass D (float and hops).** The soft body is gated off there by `hop === "none" && g !==
  "float"` in the same block; a landing squash is one line once the gate is opened, but check the
  hop checks (lowest point at least 8 % of the height at the wall plane).
- `SpringBank` has a per-update damping multiplier now (`damp`), next to `rate`.
- `Brain.cautious` is public now (the acting reads it for the peek).

## Scratch tools (not part of the entry; the scratchpad may be cleared)

`/tmp/scratchpad/passA/`:
`run.sh <name>` runs `<name>.dev.ts` under Vitest against the lab; `ENTRY=ember,ember-2` picks the
cats. `timing` (the table above), `sil` (outline differences; `VIEW=side`, `DUMP=1` writes an
overlay sheet), `gaze` (eyes and attention per mood), `soft` (the soft body per action), `idle`
(the two idles side by side), `spots` (gaps to walls, back panel and glass; `ROWS=1` for every
case, `GMOODS=`, `HS=5`), `spotdiff.py` (compares two `spots` outputs), `fuzz` (the bench's fuzz
run with every pop above `WARN` and what the cat was doing), `pops` (one action), `ikerr` (paw
placement error), `tail` (tail shape extents), `trace`. `TARGETS.txt` is the targets as written
before tuning; `final-*.txt` are the outputs quoted here. In the Browser pane, on the lab page,
`eval(localStorage.__passA); eval(localStorage.__passA2)` defines `__strip` (a strip of the live
compare view at given times) and `__grid` (one moment each of a list of mood / spot / action
cases); they save `captures/ember-2/tmp-<name>.png`, which must be deleted afterwards (done).
