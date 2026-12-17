# Plan: a countdown view

Written by the orchestrator (Claude Fable 5.2) on 04 Dec 2026, 09:44 EST. **A plan only; nothing is started.** It builds on the new hologram's number (`PLAN-hologram-v2.md`), so it starts after that layout is approved.

## What the owner asked (04 Dec)

"And then maybe you can make a plan for the countdown one as well."

## What it is

The number of days until a date that matters, as a big hologram number, with a small object beside it that says what the day is. No words.

- **The number:** the same glowing digits as the temperature, so it reads well on the Go. Two digits fit best; three shrink a little, which the number already handles.
- **The object:** a small prop made from simple shapes. To start with: a Christmas tree, a wrapped present, a birthday cake with a candle, a suitcase or plane for a trip, a pumpkin, a heart.
- **On the day itself:** a short celebration in place of the number, such as a burst of slow sparks. Kept light, for the same video-cost reason as rain and snow.
- **After the day:** it is gone from the show.

## Where it could appear

- **In the daily show,** as one more moment after the weather: the temperature gives way to the days and the prop.
- **In the snow globe view,** for Christmas: the days above the village.
- Both are possible; the owner chooses.

## How it would work

- **The dates live in one small file on the Mac** (a name, a date, a prop). They are the owner's and are sent nowhere.
- **The daily job counts the days each morning** and adds the countdown to the show when a date is within reach. Proposed: within 30 days, and the nearest date only.
- **It needs no internet.**

## The steps

1. **Stills:** the number with each of two or three props, using Christmas as the example. The owner judges them on the Go.
2. **The owner's dates and props.**
3. **The clips and the daily job:** the change from weather to countdown, the countdown itself, the day-of celebration. Tests. One switch to turn it off.
4. **Merge and first run,** after the owner's yes.

## Decisions for the owner

1. **Which dates,** and which prop for each?
2. **Where:** in the daily show, in the snow globe, or both?
3. **From how many days out** should it appear: 30, or as soon as a date is on the list?

## Progress log

### 04 Dec 2026, 09:48 EST: the first date chosen (orchestrator)

- **The owner: "Christmas to start".** The first countdown is to 25 December, with a Christmas tree as its prop. On 4 Dec that is 21 days away, so this is worth showing soon.
- **Stills asked for now,** as an addition to the hologram builder's work (lowest priority, after its own steps): the days as one big number in today's approved look with a small tree, in two or three placements. Output: `loops/out/hologram-v2/countdown/`.
- **Still open:** where it shows (the daily show, the snow globe, or both) and from how many days out. Other dates can be added later.

### 04 Dec 2026, 10:55 EST: the owner chose T3 (orchestrator)

- **The owner:** "I think T3 is the best, probably. I think that's kind of like a fun spin on the hologram projector." So: **the tree stands in front of the beam, near the viewer, with the days above it.**
- **Next, with the hologram builder's next pass:** the countdown as arriving, staying and leaving clips from the projector-ready picture, and its place in the programme (after the weather, only within 30 days of the date, the nearest date only).
- **Still open:** whether it also appears with the mountainside village.
- **4 Dec 11:41: the countdown clips merged into `main`** (`69391f6`): T3, the number steady, the tree's lights twinkling slowly, as arriving, staying and leaving clips from and to the projector-ready picture. The dates are in `weather-show/countdown-dates.json` (Christmas first) and stay on the Mac. In the first look on the Go since 11:43 as `p11` to `p13` (made-up day: 21 days). Still open: from how many days out (30 now); whether it also appears with the village.

### 06 Dec 2026, 21:20 EST: the owner finds the countdown too flat (orchestrator)

- **The owner, 6 Dec evening:** "The countdown to Christmas appears too flat. Doesn't take enough advantage of the holo display." (On 5 Dec, 07:53, after its first morning: "The countdown for Christmas looks good.")
- **What is on the Go now** differs from the 10:55 entry above; the history is in `PLAN-morning-programme.md`. The tree is no longer in front of the beam: since 4 Dec evening it stands on the short beam's top, on the beam's axis, under the number and at the number's depth (`tree=beam`), 2.65 cm tall. The number stands still and faces front (`spin.mode: "hold"` in `weather-show/programme-countdown.json`). So the number and the tree share one depth, at the glass, and nothing turns. That is the orchestrator's reading of "flat", from the code and the single-view picture (`loops/out/programme/morning-look/short-morning-beam-single-views.png`), not from the Go.
- **Settled, not to be asked again:** it shows in the daily programme after the weather, from 30 days out, the nearest date only, and not with the village. That is how it was built; the owner saw it so on 5 Dec and asked for no change to it. Christmas is the only date.
- **Never built and not raised since:** the celebration on the day itself; dates other than Christmas.

## A deeper countdown (proposed 06 Dec 2026, 21:20 EST; nothing is started)

**The owner chose take 3 on 6 Dec (the entry at the end of this file); a builder is at work.**

- **What the Go allows** (`LESSONS.md`): it is sharp only near the glass. The tree 0.9 cm behind the glass smeared into bars (4 Dec), the cat 1.9 cm back read blurry to the owner (1 Dec), and the rain's far drops smear. So depth here comes from turning, and from small steps in depth within about 1 cm of the glass, not from pushing things far back.
- **Already turned down by the owner, not to be offered again:** the tree out in front of the beam (4 Dec evening: "I just don't like the position"); a tall beam with things inside it.
- **Take 1: the number turns slowly, as the temperatures do** (one turn in 14 s, easing in and out). The owner's first ask for the weather was "a slowly rotating two digit 3d temperature"; the countdown is the only number in the programme that stands still. Probably a change to the script only.
- **Take 2: take 1, and the tree fuller and turning the other way,** so its lights travel round the front and behind. Same place, same height.
- **Take 3, only if the owner still finds it flat:** a few slow snowflakes at three depths within 1 cm of the glass (six slow drops cost 6.7 Mbit/s).
- **Bounds for the builder:** the beam, the tree's place and height, the number's size and the fades stay exactly as they are; only the motion changes. Takes of about 5 s, put on the Go together with `tools/look.mjs` before any clip is filmed. Nothing replaces the programme's countdown until the owner picks.
- **Cost:** one Opus 5.5 builder. If the page's code changes (takes 2 and 3 would), the next 05:00 run films every take once (about 17 minutes).

### 06 Dec 2026, 21:29 EST: the owner chose take 3 (orchestrator)

- **The owner:** "Let's do 3." Read as the fullest version, the three together: the number turning, the tree fuller and turning, and a few slow snowflakes in depth.
- **An Opus 5.5 builder starts now,** in its own worktree, with the bounds of "A deeper countdown" and these for the snow:
  - at most 8 flakes, large and slow, in the hologram's own pale light, falling from above the number to the beam's top;
  - at three depths, none more than 0.8 cm from the number's depth, and none that smears in the woven picture;
  - gone at Home 2, fading in and out with the number, and repeating exactly over the 14 s staying clip;
  - the staying clip at most 77 Mbit/s (the turning temperatures are 73 to 77 and play at full speed).
- **Stills and one short take come back before any programme clip is filmed.** The orchestrator puts the take on the Go and says so.
- **Nothing replaces the programme's countdown until the owner has seen it on the Go.**

### 06 Dec 2026, 22:08 EST: stage 1 back; the staying clip is on the Go as a look (orchestrator)

- **Built** on branch `worktree-agent-a955606bc5d9c1c40` (commits `8e71598`, `e60c060`; not merged): the number turns exactly as the temperatures do, the tree is fuller (four tiers, 14 lights all round) and turns the other way, eight six-armed flakes fall in three layers. 336 tests in `living-frame`; 47 pictures of the other views byte-identical before and after.
- **Cost:** two-second takes 44 to 51 Mbit/s for count 18 (the limit is 77; today's still countdown is 19.7).
- **The orchestrator's mistake in the brief:** "none that smears in the woven picture" made the builder keep the flakes within 0.12 cm of the glass, so the snow had no depth. A wide footprint in the woven picture is the depth itself (`LESSONS.md`, 6 Dec). The snow is now 0.8 cm deep, as the plan's bound said.
- **On the Go since 22:07:** `media/00-look.mp4`, the whole staying clip (frames 630 to 1049, count 18, `snowDepth=0.8`), four plays before each round of the show, drawing 29.8 frames a second. The centre view was sent to the owner.
- **Sent back to the builder (stage 2):** the tree's star faces front always (edge-on it showed as a thin stick); 0.8 cm as the script's snow depth; then the programme clips, the home check and the handoff.
- **Waiting on the owner's eye:** whether it now has the depth they wanted, and whether the snow reads sharp enough at 0.8 cm.

### 06 Dec 2026, 22:24 EST: stage 2 back and reviewed; ready to merge on the owner's word (orchestrator)

- **Built** (branch `worktree-agent-a955606bc5d9c1c40`, commits `8e71598`, `e60c060`, `fa0c88d`, `ed7508e`; not merged): the star faces front always (only the boughs and their lights turn); `snowDepth=0.8` in the script, which is what the owner is looking at.
- **Where the snow really is** (the orchestrator's earlier line said "0.8 cm behind the number"; that was loose): the back layer 0.8 cm behind the glass, the middle at the glass, the front 0.67 cm in front of it. The number turns on an axis 0.3 cm behind the glass, so from the number the layers are 0.5 cm behind and 0.97 cm in front. `snowDepth=0.6` would keep every layer within 0.8 cm of the number.
- **Filmed** in the builder's worktree store (`loops/out/programme/store/countdown-a568c99e6a80`, count 18): arriving 39.7 Mbit/s, staying 52.3 (the limit is 77), leaving 37.0. The staying clip closes exactly; its Home 2 is the projector's to the byte; the home check passes (9 and 14 pictures identical).
- **The other views are unchanged:** 47 pictures byte-identical before and after (Home 1, the projector, the temperatures, the sway, the rain chance, the village by night and day).
- **Reviewed by the orchestrator:** the stills (`loops/out/countdown-deeper/stage2-stills/` in that worktree), the code's diff, and the tests re-run there: `living-frame` 337 and the type check, programme tool 16, loop maker 81, tools 26, daily job 108 (by `test/*.test.mjs`).
- **Not merged.** It waits for the owner's word on the look that is on the Go. After a merge: copy the two store takes into the main store (`cp -Rc`, checked with the job's dry run), or the next run films them; either way the next 05:00 run films the temperatures once, because the page's code changed.

### 07 Dec 2026, 02:13 EST: still waiting on the owner; how to show the take again (orchestrator)

- **The owner has not answered** whether the deeper countdown now has the depth they wanted. The Go's screen was switched off when read at 02:13 on 7 Dec, and the 05:00 run of 7 Dec takes the look off.
- **To put the take on the Go again,** from the countdown builder's worktree (`.claude/worktrees/agent-a955606bc5d9c1c40`), as on 6 Dec at 22:07: `node tools/look.mjs clip --script weather-show/programme-countdown.json --from 630 --to 1050 --no-cat --page "count=18&snowDepth=0.8" --up 56 --port 5213 --render-lock /Users/you/holographic-frame/loops/out/.render.lock` (set `count` to the day's number).
- **The branch still merges cleanly** onto `main` after the nativity's merge of 7 Dec (`git merge-tree`, no conflict). Its two stored takes no longer match `main`'s code, so after its merge the day's takes are filmed once again.

### 17 Dec 2026, 09:33 EST: the owner has seen the deeper countdown; a fourth take (orchestrator)

- **The owner:** "I think the countdown deeper looks good, but I think we need to have more depth being used. So like snowflakes, maybe deeper out of the screen, and then perhaps snowflakes like farther in that are more subtle and dark in the background, but they're falling. Kind of like how we had the rainfall in some of the scenes. I feel like the tree itself, like it's cool how the things go around the tree, little red and yellow things. But I don't know if it's just because it's like perfectly symmetrical, but it feels not incredibly 3D, but it's probably fine."
- **What is kept:** the turning number, the beam, the tree's place, height and turning, the lights that go round it.
- **The snow, three clear layers with gaps:**
  - *in front:* 4 or 5 large soft flakes at +1.5 to +4.5, nearer the middle the farther out, none cut by an edge, few over the number at once;
  - *round the number:* the flakes of take 3, fewer (4 or 5);
  - *behind:* 14 to 18 small flakes at -2.5 to -7.5 over the whole width, dark blue-grey, without glow, about a quarter as bright as the middle ones, falling slower to the eye: a quiet curtain, as the rain is on rain days.
- **The tree, no longer the same from every side** (the owner's own guess, and right: four smooth cones lit alike look the same at every angle, so the turning gives the eye nothing):
  - each tier of separate boughs, 7 to 9, of uneven length and droop, with gaps that show the dark inside;
  - light from one side that stays put while the tree turns, so each bough brightens and darkens as it goes round; undersides and the inside dark;
  - the lights as they are, at the bough tips at uneven heights and distances, a few small solid baubles among them, and one garland winding down round it so that it is seen to pass behind;
  - still a hologram: its green, its scan lines; a clear tree outline at a glance.
- **Cost:** the staying clip at most 110 Mbit/s. A moving clip goes on the Go before the programme's clips are filmed.

### 17 Dec 2026, 10:08 EST: the fourth take is on the Go, held on the screen (orchestrator)

- **Built** on the same branch (`93eab07`, `9550018`; not merged; 396 tests by the builder): four small soft flakes in front at +1.5 to +3.0 beside the number and tree, five crystals round the number, 16 dark ones behind; a tree of separate uneven boughs with a garland and baubles, its outline different at every 30 degrees; the number and the tree light both books, the back wall and the board; Home 2 unchanged.
- **Only the quieter front snow was made:** the owner's comment on the village came before any clip.
- **On the Go since 10:07** as `00h-countdown-snow`, titled "Countdown deep snow", in place 5 of the list (one the phone shows), held on the screen; 62.7 Mbit/s, 29.8 frames a second. "Countdown deeper" is still there to compare.
- **Seen by the orchestrator:** the red book reads dusky mauve under the blue light. To be put to the owner.

### 17 Dec 2026, 10:13 EST: the owner on the fourth take; the number's axis (orchestrator)

- **The owner:** "The tree looks a lot better for the countdown. And then I would say it almost feels like the [8] is not spinning, like it has a weird center of axis, because when it fades it doesn't really perfectly fade into itself, and it's an 8, so I don't think it needs to transition again. But anyhow, the snow in the background feels oddly flat, especially compared to the snow in the foreground and around the 8."
- **The tree is settled.** So is the snow in front and round the number.
- **The number's fault, confirmed** in the still at 90 degrees and in the code: two slabs back to back, each turning about its own back face, cross-fading at the edge. It has been so since the first turning number, so the temperatures have it too. Being put right: one solid centred on its axis; no fade; an 8 or a 0 is simply itself from behind; other numbers change face for each view at the moment that view sees them edge-on.
- **The snow behind** gets real depth: sizes, brightness and speed by distance, crystals that tumble, the number's blue on those near it.

### 17 Dec 2026, 10:40 EST: the fifth take is on the Go (orchestrator)

- **Same branch** (`bc047d1`, `56775b7`; not merged; 398 tests by the builder): the number one solid, centred on its axis, opaque all the way round; an 8 never changes; other numbers change text for each view at the moment that view sees them edge-on; the temperatures' pair put right with it. 24 flakes behind, each at its own depth from -1.5 to -7.5, larger, brighter and faster the nearer, the near half tumbling crystals, blue beside the number.
- **Seen by the orchestrator** in the strips every 5 degrees from three views: the 8 is solid throughout; the 7 is a plain block at the change.
- **On the Go since 10:39**, both in places the phone shows: "Countdown deep snow" (count 8, place 5) and "Countdown tomorrow 7" (place 2). 70.9 and 67.5 Mbit/s, 29.8 frames a second. The older "Countdown deeper" is taken off. The screen was left on the nativity.

### 17 Dec 2026, 13:33 EST: the 8 is one solid and the snow behind is round (orchestrator)

- **At the owner's word** ("double stacked"; "squashed like a pancake"): `00a3564` on the countdown's branch, joined with the rest on `worktree-agent-a04432358967d0c55`. Causes and cures in `LESSONS.md`, 17 Dec. The number's side is the same on the temperatures and the rain chance.
- **Seen by the orchestrator:** the strip of the 8 every 5 degrees from three views (one shade, no line), the averaged views before and after, the seven views at three moments.
- 2 s takes: the countdown 62.4 to 63.4 Mbit/s, the rain day 97.6, the snow day 99.0.
