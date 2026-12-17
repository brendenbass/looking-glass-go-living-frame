# Plan: the weather hologram, second version (high and low together, rain chance)

Written by the orchestrator (Claude Fable 5.2) on 04 Dec 2026, 09:44 EST. An Opus 5.5 builder does the work in the worktree "hologram". **The look is the owner's to approve: nothing replaces today's show until the owner has seen it on the Go.**

## What the owner asked (04 Dec)

"Let's plan out maybe an updated version of the hologram view. Doing it with where we can see the high and the low temperature together instead of sequentially. And then maybe by itself we can do the rain chance if it applies."

## What changes

1. **High and low on screen together.** Today the high is on the front of the turning number and the low on its back, so they are seen one after the other.
2. **The rain chance by itself,** as its own moment after the temperatures, only on days when it applies.
3. **A speed change in the same code:** the light beam keeps one width until the digits arrive. Then the wake clip is the same every day and can be stored (`reports/speed-review/SUMMARY.md`, item 5).

## High and low together: layouts to try

The Go's window is tall and narrow (7.45 cm wide), and small text reads badly. Two numbers side by side at a readable size do not fit, so the layouts stack them:

- **A. High large above, low smaller below.** The high is what most people want first.
- **B. Both the same size,** one above the other.
- **C. High above and low below with a thin glowing line between them,** like a fraction.

**Telling them apart without words:** the high sits above and the low below in every layout. Each layout is tried plain, with a small arrow up or down beside each number, and with a slight warm tint on the high and a cool tint on the low, staying inside the hologram's look.

**Turning:** a stacked pair can still turn slowly as one piece with both numbers readable, or sway gently. Short clips of each, for the owner to choose.

## The rain chance

- **When it applies:** the day's rain chance is at or above a threshold. Proposed: 30 %. The forecast the daily job already fetches carries this figure.
- **What is seen:** after the temperatures, the numbers change into one number with a percent sign, and a few slow drops fall inside the light. On dry days this part is simply not in the show.
- **Kept light on purpose:** fast or many particles make clips the Go cannot play at full speed (`LESSONS.md`), so the drops are few and slow, and their cost is measured before any filming.

## The show's order with the new parts

Sleep, wake, digits on, **temperatures** (repeats), then on rain days **change to rain chance** and **rain chance** (repeats), then digits off, return. The show's script exists in two forms, with and without the rain part, and the daily job picks one.

## The steps

1. **Layouts as stills:** A, B and C, each plain, with arrows and with tints. A contact sheet for the orchestrator first, then on the Go for the owner. The owner picks.
2. **Motion as short clips:** the picked layout turning and swaying; the change to the rain chance; the rain chance with its drops. Bit rates measured. The owner picks.
3. **The beam and the joins:** the beam's fixed width until the digits arrive; every join exact; the wake clip proved identical across days, frame by frame.
4. **The daily job:** it passes the rain chance and picks the show's script. Tests. Each new behaviour is one switch, like Group 1's.
5. **Merge and first run** by hand, after the owner's yes.

## What stays fixed

- The approved hologram look: the puck, the cone, cyan digits with scan lines.
- The cat and its part of the show.
- The rules in `LESSONS.md`: big shapes, joins at calm moments, the cat near the glass, light that makes sense.

## Decisions for the owner, when the stills are on the Go

1. Which layout, and plain, arrows or tints?
2. Turn or sway?
3. Is 30 % the right point for showing the rain chance?

## Progress log

### 04 Dec 2026, 10:47 EST: the stills and the clips are made (orchestrator)

- **Built by the hologram builder** on branch `worktree-agent-a8a9ea019ac8a322d` (six commits, `3b45474` to `7f16c73`; not merged). Tests: `living-frame` 257, loop maker 74, daily job unchanged. Nothing has been on the Go yet.
- **The plan changed while it worked** (`PLAN-show-structure.md`, adopted by the owner): the old step 3 (the cat's wake clip, the beam's fixed width for the cat's show) was dropped. Each hologram is now three clips from and to "Home 2" (the projector up, its beam steady, nothing shown), and the projector has its own up and down clips.
- **Stills** (sent to the owner): `loops/out/hologram-v2/stills/hologram-v2-contact-sheet.png`. A, B and C, each plain (1), with arrows (2), with tints (3); R is the rain chance, 40 % with drops. Three-digit and negative numbers fit; stacked numbers are held to 80 % of the window's width.
- **The builder would pick B2:** both numbers the same size, with arrows.
- **Countdown stills** (sent to the owner): `loops/out/hologram-v2/countdown/countdown-contact-sheet.png`. 21 with a Christmas tree beside the number (T1), below it in the beam (T2), or in front of the beam (T3).
- **Clips** in `loops/out/hologram-v2/clips/`, finished double-wide H.265, each staying clip looping exactly:

  | View | Arriving | Staying (14 s, twice) | Leaving |
  |---|---|---|---|
  | Temperatures, turning (B2) | 7 s, 60 Mbit/s | **92 Mbit/s** | 7 s, 42 |
  | Temperatures, swaying | 7 s, 52 | 70 | 7 s, 37 |
  | Rain chance | 7 s, 27 | 29 | 7 s, 19 |
  | Projector up / down | 7 s, 10 | (Home 2 hold: 12) | 7 s, 11 |

- **The turning pair is the costly one.** 92 Mbit/s is above what H.264 played at full speed and below the 178 that H.265 rain played at [inference that it plays at full speed; not yet on the Go]. Six slow drops add only 6.7 Mbit/s.
- **The home pictures are proved:** Home 1 identical in the projector's clips, in the page's empty shelf, and to the snow globe builder's reference; Home 2 identical at all 11 places a clip starts or ends on it.
- **One caution from the builder:** the beam shimmers gently during Home 2, so the Go's short hold at a change of clip will freeze a shimmering beam for a moment. Whether that shows is for the Go.
- **New page settings:** `pair=A|B|C`, `mark=plain|arrows|tint`, `rain=0..100` with `part=rain`, `beam=fixed`, `count=0..999` with `tree=side|below|front`. All offline only and absent by default.
- **What the loop maker lacks:** one script can hold only one repeating clip, so each hologram has its own script (`weather-show/programme-*.json`); and it cannot film the empty shelf without the hologram switched on.
- **Waiting on the owner:** the layout and treatment; turn or sway; the tree's place; 30 % as the point for showing rain.

### 04 Dec 2026, 10:55 EST: the owner chose A1, and the rain chance as made (orchestrator)

- **The owner:** "I think just like A1 is fine. The high being larger and the low being smaller. And then the chance of rain is fine." So: **layout A, plain** (no arrows, no tints); the rain chance stays as made, shown at 30 % or more.
- **Not yet chosen:** turning or swaying. The owner asked for "slowly rotating" on 1 Dec, so turning is the default; both go on the Go as clips for a look.
- **The next pass, for the hologram builder, after the integration is merged:**
  1. The temperatures' three clips made again with A1 (turning, and swaying), with their cost measured.
  2. The countdown as three clips (`PLAN-countdown.md`).
  3. **The programme:** one small file that lists the views in order with how long each stays and when each applies, and a tool that assembles the clips for the Go in that order.
  4. The assembled programme on the Go for the owner, with the quick-look tools.
- **4 Dec 11:41: the second pass merged into `main`** (`69391f6`, reviewed; tests re-run on `main`: `living-frame` 306, programme tool 11, loop maker 81, daily job 66, tools 17, the last two counted by `test/*.test.mjs`). It holds the temperatures in A1, the countdown clips, `weather-show/programme.json` and `weather-show/programme/assemble.mjs`. Fixed by the orchestrator at integration (`7a90ce9`): the village view's folder is given from the project's root.
- **4 Dec 11:43: the first look is on the Go** (`p01` to `p14`; the day's show set aside as `show`): projector up, temperatures turning, temperatures swaying, rain chance, countdown, projector down. The Go drew 29 to 30 frames a second on every clip watched, the 77 Mbit/s turning one included (`node tools/go.mjs playing`). **For the owner on the Go:** turning or swaying; whether the beam's shimmer shows at a clip change.
- **6 Dec 2026, 21:20 EST: turning or swaying is settled; do not ask the owner again** (orchestrator). The temperatures turn. The owner asked for "a slowly rotating two digit 3d temperature" on 1 Dec and said "Looks good" after watching the turning and the swaying film on the Go that day (`PLAN-weather-show.md`, 1 Dec). On 4 Dec the orchestrator told the owner that the stacked pair turns (`PLAN-morning-programme.md`), and the owner has watched it turn in the programme since. On 6 Dec the question was put to the owner again by mistake: "I'm pretty sure I answered the temperature question?" (`LESSONS.md`, "Working with the owner"). Swaying stays in the code, switched off. The lines above that say "not yet chosen" and "for the owner on the Go: turning or swaying" are history. Also on 6 Dec, of the rain chance as it plays on the Go: "The rain chance is fine."
