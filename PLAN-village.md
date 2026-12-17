# Plan: the mountainside village, better made and better moving

Written by the orchestrator (Claude Fable 5.2) on 17 Dec 2026, 09:54 EST. Opus 5.5 builds; Fable 5.2 plans and reviews. It follows `PLAN-snow-globe.md` (how the village came to be) and `PLAN-depth.md` (the lively version of 17 Dec, branch `worktree-agent-a8c165de0a16a480c`).

## What the owner said (17 Dec, after seeing the lively village, held on the Go's screen)

"The snow in front is cool, but I feel like it's almost too big or distracting. I don't know how I feel about it. I feel like it does provide more parallax, but it feels like it almost takes away from what's happening behind it. I like the day and the night look in general, though. I would be curious to see if you could make, you know, them look better, like how you did with the Mary scene, but with Meshy, and consider like how you can make the animations look better. Like right now, the skiers, when they ski down, they go from like on the snow to just popping into the chairs, like there's no fluid animation. But just consider all that. And then I think maybe the I like how the hot air balloon like lights up and then goes dark for the night scene. But consider if that could be more subtle, maybe some flicker to the light, so that it feels more realistic."

## What stays

The look of day and night in general: the colours, where the houses, church, slope, trees and lift stand. The climbers, the balloon's round, the snow behind.

## 1. The snow in front: there, but not in the way

- 4 flakes at most in view, about 60 % of today's size, half as opaque, at +1 to +2.5 (not +4.4), where the window is wide enough to let them fall at the sides. None crosses the houses, the church or the lift from the middle views; they pass through the empty sky and beside the village.
- The parallax comes from more and finer snow behind: three layers, at the glass, at -3 and at -6, each a little smaller and dimmer.

## 2. One person, all the way round (the skiers)

The same skier is followed through the whole round without a break; nobody appears or vanishes:
1. skis down in linked turns, leaning into each, arms out for balance, snow puffing a little at the edge;
2. runs out on the flat, straightens, slides to the lift and turns to wait, a small shuffle forward;
3. the chair comes round behind, the knees bend, the skier sits and is lifted, the chair dips with the weight;
4. rides up with the skis swinging, looks about once;
5. at the top stands, slides off down the little ramp, the empty chair swings on, and starts down again.
- The loop closes as the lift does now: each takes the place of the one ahead with the same clothes. If that needs a longer loop than 16 s to look calm, up to 32 s is fine.
- No pose changes in one frame: every joint eases. Feet stay on the snow.

## 3. The climbers and the rest

- The climbers' slip and slide get weight: the rope stretches, they swing as they catch, the slide down starts slowly and ends with a soft stop. No more than 0.1 cm a frame.
- Small life, cheap: smoke from a chimney leaning in the wind, a lit window going dark and another coming on, the pines' tips moving a little. Not all; two at most.

## 4. The balloon's burner

- As now it lights from inside and goes dark, but softly: up in about a second, a living flame that flickers unevenly while it burns, down over two or three seconds, and between burns a faint warm rest, never black. Its light reaches the basket, the passenger, the near snow and the books.

## 5. Light on the shelf (`hologram-scene`, L6b)

By night the street lamps, windows and burner warm both books and the back wall; by day the snow throws cool light up on them.

## 6. Better made: the village as one carved and painted toy set

- **Meshy** for what stands still: the three houses, the church, two pines, a lamp post, the lift's two stations and a chair, the balloon with its basket. Painted wood, plain shapes, snow lying thick on the roofs and boughs; the colours of today's village.
- **The people** in parts (body with head, an upper and a lower arm, an upper and a lower leg), as the angel's wing was, moved by the code at their joints: one skier and one climber, recoloured for the rest.
- **Pictures first, all in one style; the owner sees the sheet before any model is made.**
- At most 350 Meshy credits (balance [private] on 17 Dec). At most 80,000 triangles in the scene. The figures' method: `living-frame/figures/HANDOFF.md`.

## Order

1. The reference pictures (figure builder); the owner looks.
2. Meanwhile motion, snow, burner and light with today's shapes (village builder): a moving clip on the Go.
3. The models; the village builder puts them in; film night and day.

## Progress log

### 17 Dec 2026, 10:12 EST: the twelve reference pictures are with the owner (orchestrator)

- **Made by Meshy** in one style (72 credits; balance [private]): three houses, church, two pines, lamp, lift station, chair, balloon, skier, climber. The sheet: `loops/out/figures/village/set.png`. Each still reads shrunk to 48 pixels high.
- **The orchestrator's look:** warm, and one set; the houses now differ in shape, not only colour.
- **No models until the owner says yes** (about 180 credits for all twelve). The builder's plan for parts, joints and triangles (about 47,000) is in its hand-back; the people are cut at shoulder, elbow, hip and knee.
- **Meanwhile** the village builder works on the movement, the snow, the burner and the light with today's shapes.

### 17 Dec 2026, 10:47 EST: the models are ordered; the owner will look when everything is done (orchestrator)

- **The owner:** "I'm going to wait to look at everything until all of your tasks are done." They have not said yes or no to the pictures. The orchestrator ordered the models so that neither waits for the other, and told the owner so; at most 260 credits.
- **So: no more single "this is ready" messages.** One message when all is done, with each thing checked in its place on the phone and the screen. A question only if the work cannot go on without it.
- **What "all" is:** the village (movement, then Meshy's models put in, night and day), the rain chance, the temperatures. Ready and waiting already: the nativity, the countdown for 8 and 7.
- **If it runs past the 05:00 run:** the countdown clips must be made for the day's number before the message goes out.

### 17 Dec 2026, 10:55 EST: points 1 to 5 built with today's shapes, filmed night and day (village builder, Opus 5.5)

- **Branch `worktree-agent-a8c165de0a16a480c`** (`118921a`; `main` merged in first), not merged; nothing near the Go. Behind `lively=1`; the default village byte for byte as on `main` (66 views, night and day, staying and take). Handoff: `snow-globe/HANDOFF-lively.md`.
- **1. The skiers, one person all the way round:** one path with named stations (ride, stand-up, slide-off, slope, run-out, queue, sit-down), the pose a smooth function of the place on it; skier i rides chair i at the same phase, so they arrive together. The lift comes down to level pads at its stations (the seat at a standing skier's knees) and follows the steep snow near the top. Checked as a strip of one skier every half second (worktree `loops/out/snow-globe/village-pass2/strip/`) and by tests: no joint over 0.08 cm a frame, skis never in the snow, knees forward, the seat never through the legs. The loop stays 16 s (each skier in the place of the one two ahead, dressed the same).
- **2. Snow in front:** 5 flakes, at most 4 in view, 60 % of the size, half as opaque, +1.1 to +2.5, only in the sky above the houses, church and lift from views 16 to 49; behind, 26 finer flakes in three layers (glass, -3, -6).
- **3. The burner:** up in 1 s, an uneven flame, down over 2.6 s, a warm pilot between, never dark; two bursts a loop.
- **4. The climbers:** the rope catches the slip, stretches and springs back, the one above feels the tug; the slide down starts slowly, stops softly; at most 0.1 cm a frame.
- **5. Light on the shelf** (the nativity builder's way: a point light a source): each street lamp and lit building by night, the burner going with the balloon; the snow's cool light by day.
- **Small life (two):** chimney smoke leaning in a gusting wind; by night one window's curtain drawn as another's opens.
- **The people are parts on joints** (`rig.ts`), ready for point 6's models.
- **Clips** (worktree `loops/out/snow-globe/village-pass2/{night,day}/`; arriving 10.5 s, staying 16 s repeat 4, leaving 9.5 s): night 40.0 / 62.4 / 36.9 Mbit/s, day 61.5 / 77.7 / 57.0. Home 1 exact at both ends and the loop closing, in both reports.

### 17 Dec 2026, 10:58 EST: the movement is built and filmed with today's shapes; not put up (orchestrator)

- **On the village's branch** (`1e678b0`, `118921a`, `b38567d`; 408 tests by the builder; both reports exact): one skier followed all the way round in 32 s, each taking the place of the one two ahead; the lift lowered so that the seat meets a standing skier; calmer snow, in front only in the sky; the burner swelling, flickering and fading, never dark; weight in the climbers; light on the shelf; smoke, and a curtain drawn at night. Staying 62.4 Mbit/s at night, 77.7 by day.
- **The orchestrator's look:** the strip shows no break anywhere. To put right before the models go in: the rider hidden behind the chair's back; the red book too bright by the houses at night; the climbers a little larger; the top pad.
- **Filmed again only once,** with the models in.

### 17 Dec 2026, 11:12 EST: the last corrections with today's shapes; the models next (orchestrator)

- **On the village's branch** (`1250992`, `e989c8a`; 408 tests by the builder): a low-backed chair with rails that turns 30 degrees, so the rider is seen; the night's lamps and windows lower (red book 81 to 84 by the houses, 60 at mid height and 76 in a burst); climbers 1.2 times the size; a softer bank at the top pad; the front flakes without an edge. Today's village is still byte for byte as on `main`.
- **The orchestrator's look:** the rider reads from behind and the side, with arms, legs and skis; the face is turned away, as it must be going up. The night's five views are good, the books red and green beside the village.
- **The layout is settled,** and every model's place, size and anchor is in `snow-globe/HANDOFF-lively.md` on that branch. The models' builder has been told, with the chair's new shape. The village's builder waits, puts the models in, and films once.
- **One run of the day village was off by the one-level fault,** the empty shelf included; passed to the countdown's builder, who looks for the cause after the temperatures.

### 17 Dec 2026, 11:25 EST: the twelve models are made; what goes in and what stays (orchestrator)

- **Made** (branch `worktree-agent-a04432358967d0c55`, `7ebd76b`, `cecc1a3`; 548 tests by the builder): 180 credits, balance [private]; 46,980 triangles placed. The people cut at shoulder, elbow, hip and knee; the orchestrator saw no gap in any of the four poses, day or night.
- **The orchestrator's look.** Good: the three houses, the pines, the lamp, the station, the skier's body. To put right first: the skier's hat is skin-coloured above its white band; the church has a lit pane on its cross and a square one over its door; the ochre house has a stray pane on its porch; the climber's neck has patches of other colours, and the climber's head is small beside today's.
- **Stays coded:** the balloon. Meshy's stripes are torn at the top and the mouth, and the owner likes today's; it is only to be made rounder.
- **The windows keep today's look at night** (pale yellow, crossbars, halo), which the owner likes.
- **Then** the village's builder puts them in and films once, night and day.

### 17 Dec 2026, 12:13 EST: the models are in the lively village; one short round more (orchestrator)

- **The models corrected** (`0c04e94` on this branch; 550 tests by the builder), then **put in and filmed** on the village's branch (`0a477cf`, `b88b365`; 420 tests by the builder). Staying 66.4 Mbit/s at night, 83.2 by day; Home 1 and the loop exact in both reports (read by the orchestrator); today's village unchanged in 22 frames.
- **The orchestrator's look** (large centre views, the five views by day, the ride's strip): a clear gain, and one set. Being put right before the last filming: the crumpled wheel cover under the stations' roofs, the smoke like white balls by day, thin dark lines on some walls, the church too bright at night.
- **Left as it is:** the people are a little long in the leg, since the code's bones are; the rider is hidden for about a second under the bottom station's roof.
- **Not on the Go:** the owner looks when everything is done.

### 17 Dec 2026, 12:59 EST: the finished village is on the Go, and with it everything the owner waits for (orchestrator)

- **On the village's branch** (`1a2057f`, `b362085`; not merged; 420 tests by the builder): a plain turning wheel under the stations' roofs, thin smoke, the wall lines and stray specks gone, the church at 0.75 at night. Staying 66.5 Mbit/s at night, 80.8 by day; Home 1 and the loop exact in both reports (read by the orchestrator). A last run met the one-level fault once, Home 1 included, and was clean alone: this branch does not have the fix of `5bd3ccf` yet.
- **On the Go, each in a place the phone shows, each played once by itself at 29.8 to 29.9 frames a second, each file the same as on the Mac:** Village lively day (3), Village lively night (4), Nativity gliding angel (6), Countdown deep snow (5), Temperatures and rain (2). The day village is held on the screen.
- **Not checked by eye on the Go itself:** the orchestrator has seen the stills on the Mac, not the display.
- **On the owner's word, scene by scene:** merge the branch, copy the clips, change the line in `weather-show/programme.json`, film the day's takes once by hand, take the looks off.

### 17 Dec 2026, 13:23 EST: the lively village becomes the daily one (orchestrator, at the owner's word)

- **The owner:** "I like the new village now, the lively one. Make that the default one for the day and the night."
- **Done on the branch `worktree-agent-a04432358967d0c55`,** where everything of 17 Dec is joined before `main`: the village's and the holograms' branches merged (645 tests in `living-frame`, 124 of the daily show's, 5 of `film-lib`, type check clean); `weather-show/programme.json` points at `loops/out/snow-globe/mountain-lively-view/{night,day}`, the clips of the fifth round copied there in the main checkout under the daily names. The old clips stay in `mountain-view/`: to go back, change that one line.
- **On the Go only with the new show,** once the countdown and the nativity are in.
