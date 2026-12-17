# Plan: a snow globe view (a Christmas village, day and night)

Written by the orchestrator (Claude Fable 5.2) on 04 Dec 2026, 09:44 EST. An Opus 5.5 builder does the work in the worktree "globe". **A new scene beside the weather show; it replaces nothing until the owner says so.**

## What the owner asked (04 Dec)

"I would also like you to plan out a what's it called? Like a snow globe view. It doesn't have to have the cat in it. It can just be like a Christmas village type of vibe with some snow kind of gently falling. Maybe there's a daytime one and a nighttime one. Consider how you would build that."

## What it is

A short scene that loops without a visible join: a small village in the snow, with snow falling gently. No cat. Two versions, day and night.

## Two framings to try first, as stills

- **1. A globe on the shelf:** a glass ball on a wooden base standing on the shelf board, with the village inside it. It reads at once as a snow globe, but the village is small.
- **2. The village fills the shelf:** the shelf itself becomes the little world, like a diorama behind glass. The houses are larger and the depth is used fully, but there is no ball.

The owner picks from stills on the Go.

## How I would build it

- **From code, with simple shapes,** in the same page that draws the show: houses with pitched roofs, a church with a steeple, pine trees, lamp posts, a fence, snowy ground with soft drifts. No downloaded models. Ready-made or generated models would need the owner's yes, and credits for the Meshy service.
- **Night:** deep blue, warm lit windows, a string of coloured lights, pools of lamp light on the snow, a few stars.
- **Day:** soft winter daylight from one side, with long soft shadows on the snow.
- **Light that makes sense** (the owner's rule): every glow has a visible source, and shadows fall away from it.
- **Snow:** a few large, slow flakes that repeat exactly over the loop. Its cost in the video is measured with a two-second take before any filming, because fast particles are what the Go cannot play (`LESSONS.md`).
- **Small signs of life,** if they cost little: chimney smoke, lights that twinkle slowly.
- **The glass ball,** if chosen: a simple bright rim and one highlight. Nothing computed across the screen, which shimmers between views.
- **Depth:** the village sits at the glass, where the Go is sharp, and reaches a few centimetres back.
- **Kept cheap to draw:** everything is drawn 66 times a frame, so the shapes are merged into few pieces.

## The clip

One clip of about 12 to 16 seconds that repeats, in the same finished format as the weather show's clips. Because it never changes, it is rendered once and stored.

## How it gets on the Go

- **At first:** by hand, with the quick-look command and the toolbox from `PLAN-speed-leftovers.md`. The weather show is set aside and comes back with one command.
- **Later, if wanted:** choosing the view from Apple Home. The helper that now runs on the Go could offer the views as the tile's inputs. That is its own small plan, not part of this one.

## Also built here: the live preview page

The speed review's "play and scrub a scene on the Mac". This builder needs it first, so it builds it for every scene: the page plays a scene live in a browser, flat, with a slider to move through time. It is for arranging and timing; the Go is still where a look is judged.

## The steps

1. **The preview page, and rough stills** of both framings, day and night: shapes and light only. The owner picks a framing.
2. **Detail and snow,** with the two-second cost check.
3. **The two loops,** day and night, proved to repeat exactly. Then on the Go for the owner.
4. **Setting it as a view** that can be put on and taken off.

## Decisions for the owner, when the stills are on the Go

1. The globe, or the village filling the shelf?
2. Day and night both, and when should each play?
3. When should the snow globe be on the Go at all: December evenings, alternating with the weather, or only when chosen?

## Progress log

### 04 Dec 2026, 10:16 EST: first pass done; the stills are on the Go (orchestrator)

- **The snow globe builder finished its first pass** on branch `worktree-agent-a68d01801add7834e` (commits `4aa1710`, `d6de79b`, `2c68591`; not merged). It built the scene (`scene=globe&framing=ball|shelf&time=day|night`, offline only), the live preview page, and tests (268 in `living-frame`).
- **Inside the unchanged bookshelf box,** as the owner asked. With the scene switched out, the page draws the empty shelf exactly (byte-identical in all 66 views).
- **The live preview:** `cd living-frame && npx vite --port 5197 --strictPort`, then `http://localhost:5197/?offline=1&preview=1&scene=globe&framing=shelf&time=night` (or `&show=weather`). Flat, real time, with a slider.
- **Stills:** `loops/out/snow-globe/globe-stills-centre.png` (sent to the owner) and `globe-stills-outer-views.png`.
- **Cost check, two-second night takes:** shelf 35.2 Mbit/s with 34 flakes, ball 22.9 with 22. Both well inside what the Go plays.
- **Cheap to draw:** 6 or 7 draw calls a view.
- **The builder would pick the shelf framing:** the houses are about twice the size and sit at the glass.
- **On the Go since 10:16, put there by hand:** `media/00a` to `00d` (ball day, ball night, shelf day, shelf night, 10 s each) and `00e`, `00f` (two-second snow clips of the ball and the shelf at night, each five times; they jump where they repeat), in front of the day's show. `slideshow_duration` is 10 meanwhile; the backup is `held/lkg-menu.conf.before-globe-look`.
  - **To take them off:** remove `media/00*`, put `slideshow_duration=1` back, restart the menu. **This must be done before the 05:00 job.**
- **Not merged into `main` yet:** every change to the page's code empties the clip store once, so the snow globe and hologram work will be merged together.
- **Waiting on the owner:** the framing; day and night and when each plays; how the village should arrive.

### 04 Dec 2026, 10:21 EST: the owner's new idea, a village on a snowy mountainside (orchestrator)

- **The owner, after seeing the stills:** likes the shelf framing more than the ball, and proposes a third: a snow slope like the side of a mountain, meeting the back a little over halfway up and running down to just short of the glass, with wood still showing; the village on the slope; small skiers going down and a lift bringing them back up. "I think that might be a better way to make use of our vertical space."
- **Why it suits this display:** the shelf board is seen almost edge-on, so snow and lamp light lying on it barely show. A slope faces the viewer, so they do. It also fills the tall window.
- **The caution:** the top of a full-depth slope is 7 to 8 cm behind the glass, where the Go is soft. The builder makes two depth profiles (full depth, and steeper and nearer) for the owner to compare on the Go, and keeps fine detail low and near the glass.
- **Asked of the snow globe builder (resumed, same branch):** `framing=mountain` as rough stills, day and night, in both depth profiles, with skiers and a lift; a plan for a loop that repeats exactly; a two-second cost take; outer views. Output: `loops/out/snow-globe/mountain/`.
- **Three builders are running:** hologram, tools, snow globe.

### 04 Dec 2026, 10:46 EST: the mountainside stills are made and on the Go (orchestrator)

- **Built by the snow globe builder** on the same branch (now also commits `c2b2e06`, `10cf623`; not merged): `framing=mountain` with `slope=deep|near`, day and night, the village on steps cut into the slope, a piste with six lamps, a lift with two pylons, and a loop planned and tested (16 s; 4 skiers and 8 chairs that each move exactly into another's place). Tests: 286 in `living-frame`.
- **With the scene switched out the page still draws the empty shelf exactly** (all 66 views).
- **Stills:** `loops/out/snow-globe/mountain/mountain-stills-centre.png` (sent to the owner) and the outer-view sheet beside it.
- **Cost:** the two-second night take with skiers, lift and snow moving is **75 Mbit/s**, twice the shelf village's 35. The moving skiers and chairs are the cost, not the slope. It should still play at full speed in H.265 [inference; rain at 178 Mbit/s did]. Halving the chairs and thinning the snow should bring it to about 45 to 50 [the builder's estimate, untested].
- **The builder would pick the near slope** for sharpness, and says so as an inference: only the Go can decide.
- **Said plainly by the builder:**
  - In the near slope the top of the piste runs down a near-upright drift, which no real piste would; a mid station would fix it.
  - The thin lift cable far back may shimmer.
  - The skiers slide as rigid toy figures.
- **On the Go since 10:46, replacing the first looks:** `00a` deep day, `00b` deep night, `00c` near day, `00d` near night, `00e` the shelf village at night for comparison (10 s each), `00f` the two-second moving clip five times. `slideshow_duration` is still 10. **They must come off before the 05:00 job.**
- **Waiting on the owner:** deep or near; the mountain or the shelf village; and whether the skiers and lift are worth their cost.

### 04 Dec 2026, 10:55 EST: the owner chose the near mountainside (orchestrator)

- **The owner:** "whichever one's higher, I think it's maybe near ... not the deep one ... Those I think are better than the other ones. So let's go with those." So: **the mountainside village, near slope.** The ball and the flat shelf village are set aside (their code stays).
- **The looks are off the Go** (10:54): `media/00*` removed, `slideshow_duration=1` back, the day's show playing.
- **The next pass, for the snow globe builder (resumed, same branch):**
  1. **Fix the top of the piste** on the near slope, which runs down a near-upright drift: a mid station, or a run that starts lower.
  2. **Bring the moving parts' cost down** from 75 Mbit/s toward 50 or less (fewer chairs, thinner snow), measured with two-second takes.
  3. **A light detail pass:** chimney smoke, slow twinkle, skiers a little less rigid, the cable thick enough not to shimmer. Only what costs little.
  4. **The view as clips,** night and day: arriving from the empty shelf (the drift builds up as the snow falls, the village rising on its steps, lights last), staying (the 16 s loop), leaving (the reverse). Every join exact; the home picture proved.
  5. **Finished clips with sidecars,** ready for the Go, in `loops/out/snow-globe/mountain-view/`.
- **Still open, for the owner to judge from the clips:** the arrival; day, night or both and when; whether the skiers and lift stay.
- **4 Dec 11:38 to 11:42: the near mountainside as clips,** night and day, in `loops/out/snow-globe/mountain-view/{night,day}/` (builder's branch `worktree-agent-a68d01801add7834e`, not merged yet at 11:47): arriving 8 s, staying 16 s (made to repeat four times), leaving 7 s. Both reports: the empty shelf exact at both ends, the loop closing exactly. Cost: night 39.8 / 48.2 / 34.5 Mbit/s, day 62.6 / 58.3 / 56.4. Reviewed from the joins pictures; on the Go since 11:46 as `p15` to `p20` of the first look.
- **4 Dec 11:48: the village as a view merged into `main`** (`3e90ba0`, reviewed from the code, both reports and both joins pictures; `living-frame` 317 tests and the type check pass on `main`; the daily show's picture unchanged). `snow-globe/tools/film-view.mjs` films the three clips and stops if the empty shelf or the loop is not exact. **Open:** by day the staying clip is 58.3 Mbit/s against the aim of 50 (16 flakes, skiers and lift in); `flakes=10` or `skiers=0` would bring it under, not re-filmed so the owner compares day and night as they are. A hitch at the moving joins (arriving to staying, each repeat, staying to leaving) is possible on the Go and not yet looked for.
- **6 Dec 2026, 21:20 EST: the points listed as open above are settled; do not ask again** (orchestrator). The owner on 4 Dec evening (`PLAN-morning-programme.md`): the skiers and the lift stay, the arrival is fine, and "it should be showing day if it's not night, and ... night if it's not day." On 5 Dec: "The village looks good." On 6 Dec: "Village at sunset is great." Never asked in so many words, and not to be asked unless the owner raises it: in which months the village shows (it shows every day now).
