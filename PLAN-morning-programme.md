# Plan: the morning programme replaces the cat show (written 04 Dec 2026, 18:19 EST)

The owner, 4 Dec evening, after watching the first look on the Go:

- "I'm ready for us to move to the new program, away from the cat show being the main focus."
- "once you have a fully running program, which I'd like you to build so I can see what a morning would look like, maybe make tomorrow morning's build ... there's way too many options right now on the go."
- The beam: "I think the full beam should stay. So like the projector comes up to the floor, the full beam extends ... it would have to be like a fixed width, that's for sure ... the numbers fade away, and then the next thing comes up, just with the beam already fully extended."
- The tree: "It's not like within the beam. It's kind of like out in front of the beam ... I like the Christmas tree itself. I just don't like the position."
- The village: skiers and lift stay, the arrival is fine, "it should be showing day if it's not night, and ... night if it's not day."

## What the Go plays after this plan

One programme, no variants: projector up (the full beam opens) > temperatures (high over low, turning) > rain chance (only at 30 % or more) > countdown (inside 30 days) > projector down > the village (by day or by night, whichever it is outside) > round again. The 05:00 job makes it every day from the forecast.

Decided by the orchestrator, said to the owner: the temperatures **turn** (the look the owner has liked since 1 Dec); swaying stays in the code, switched off, one word in `weather-show/programme.json`.

## Part A: the full beam, fades, the tree in the beam (builder A, `living-frame/src`)

Today (`beam=fixed`) the beam has one shape while nothing is shown and then *settles* to each hologram (narrower, wider, taller), and each hologram is drawn in by a line that scans up. On the Go that reads as the beam coming and going. Wanted:

1. **One beam whenever the projector is up** (a new page setting, `beam=full`): one top height and one top width, for every hologram and every day, never moving. Home 2 is the projector up, this beam, nothing shown.
2. **Its size:** wide enough at the top for the widest thing the programme shows (a three-character number with its mark, such as 100 %), and tall enough that what is shown reads as hanging inside the light, not above it. Its top stays soft. Judge it on woven stills.
3. **Things fade, the beam stays:** numbers, their glow, the weather round them, the drops and the tree fade up in about 1.2 s and away in about 1 s. No scan line travels. (The fine lines across the digits are their look and stay.)
4. **Clips keep their shape** (in, stay, out; every one starts and ends exactly on Home 2, as the assembling tool checks). Between two holograms the beam stands empty for about a second, not longer.
5. **Projector up:** the projector rises and the beam opens to the full beam. **Projector down:** the reverse.
6. **The tree** (a new place, `tree=beam`; `PROPS.tree` in `weather-show/programme/lib.mjs`): on the beam's own axis in depth, not nearer the viewer; under the number and wholly inside the light (raise it or make it a little smaller as the cone needs). The tree itself is unchanged; its lights twinkle as now.
7. **The rain chance's drops** fall inside the full beam.
8. **Nothing else changes:** without `beam=full` and `tree=beam` the page draws exactly what it draws now (prove it with `weather-show/tools/daily-picture.sh`, before and after).
9. **Cost:** every clip at the show's settings at or under about 80 Mbit/s (the turning temperatures play at full speed at 77). Calm the beam's shimmer if it goes over.
10. Scripts updated: `weather-show/programme-{projector,temps,temps-sway,rain,countdown}.json`. `programme.json`: hologram lines only.

Hands back: woven stills of Home 2 and of each view staying, the joins picture of a full assembled programme, each clip's Mbit/s, the tests' counts, the before-and-after md5s, a handoff entry in `weather-show/HANDOFF.md`.

## Part B: the daily job makes the programme (builder B, `weather-show/daily`, `weather-show/programme`, `tools`)

**Stage 1 (must be in tonight): the job.**
1. One switch in `weather-show/daily/lib/config.mjs`: the programme (new default) or the cat show (exactly today's job, kept).
2. In programme mode: forecast (add sunrise and sunset) > the day's values > `weather-show/programme/assemble.mjs` as a child process (the job's lock, the render lock, a time limit, a store that survives between days) > check every clip > copy to `held/show-next/` > swap (the show in `media/`, old or new kind, goes to `held/show-prev/`) > one menu restart. Skipped when the Go already shows this day's programme (the day's values, the programme files and the code's hash).
3. The Go's show files are now two-digit names (`01-...` to about `20-...`): the job's and the toolbox's patterns widen from `0[1-6]-*`. `tools/go.mjs status` lists the programme and says rightly whether it is what the job pushed (today it says "NOT" even when every size matches: it counts 6 clips against 12 recorded files; fix).
4. A scene whose clips are missing on the Mac must not stop the day's holograms: leave it out, say so in the log.
5. Tests with a fake Go and a fake assembler. No render, no real copy by the builder: the orchestrator does the first real run.

**Stage 2: the village by day and by night.**
1. The programme holds both village versions under the same clip names. One is in `media/`, the other waits in `held/`.
2. At sunrise and at sunset the three clips and their sidecars change places and the menu restarts once (about 4 s). **The Go does this itself**, because the Mac sleeps: the 05:00 job puts in the version for that hour and arms the day's two switches on the Go as the user `lkg` (a transient timer or a waiting script: nothing installed, nothing permanent, no sudo beyond the menu restart already allowed, no process holding the data partition).
3. A restart of the Go loses the armed switches until the next 05:00; `tools/go.mjs status` shows which village is in and what is armed. The job's own swap and the toolbox must not collide with a switch.
4. The screen's on or off state must be the same after a switch as before it.
5. Tried on the Go only against a scratch pair of folders under `held/`, never `media/`; removed afterwards.

Hands back: both stages as separate commits, tests' counts, what was tried on the Go, handoff entries in `weather-show/daily/HANDOFF.md` and `tools/README.md`.

## Who touches what (two worktrees, merged by the orchestrator)

| | Builder A | Builder B |
|---|---|---|
| `living-frame/src/**`, `living-frame/test/**` | yes | no |
| `weather-show/programme-*.json` (the five scripts) | yes | no |
| `weather-show/programme.json` | hologram lines | the village line |
| `weather-show/programme/lib.mjs` | `PROPS` only | the rest |
| `weather-show/programme/assemble.mjs`, its tests | no | yes |
| `weather-show/daily/**`, `tools/**` | no | yes |
| Rendering | yes, one take at a time under the session's render lock | none |

## After both hand back (the orchestrator)

1. Read the code, run every test, look at the pictures. Merge A, then B.
2. Run the real job once by hand tonight: the full programme on the Go, speed read on every clip, one day-and-night switch watched.
3. Leave it for the 05:00 run; read its log in the morning.
4. Notes, lessons, the handoffs' pointers in `NEXT-SESSION.md`.

## Not in this plan

The nativity scene, the portal views, the cat (nothing of the cat's is deleted; the living frame stays as it is, stopped).

## Progress log

- 04 Dec 2026, 18:19 EST: written. The first look came off the Go at 18:15 (the day's cat show is back; the look's 40 files wait in `held/aside-first-look/`).
- 04 Dec 2026, 18:21: both builders started (Opus 5.5, worktrees).
- 19:05: builder A's first pass reviewed and sent back: the beam was 6.7 cm wide with a near-white core, the tree could not be seen (`loops/out/programme/morning-look/first-pass-countdown-too-bright.png`). The plan's wording had asked for it; the second brief gave numbers.
- 19:28: builder B's work merged (`2ebcf63`) after its three suites were re-run and the swap and switch scripts read.
- 19:46: builder A's second pass merged (`1916ff5`): top radius 2.4 cm, the beam about 27 % of a digit's luminance, the core over the lens only, the beam's axis bent forward so the tree stands at the number's depth, 75 % less beam light round the tree. Pictures: `loops/out/programme/morning-look/single-views.png`, `joins.png`.
- 19:47 to 20:00: the first real run, 772 s; the programme is on the Go. 20:01: every clip at 29 to 30 frames a second. 20:05 to 20:06: one switch to day and back to night, armed as the job arms it, both right. Detail: `weather-show/daily/HANDOFF.md`.
- Open after tonight: the first 05:00 run under the scheduler, the first real sunrise switch, the owner's eye on the Go.
- 04 Dec 2026, 20:44: the owner, having seen it on the Go: "The beam looks really weird now. I don't think it should go all the way to the top. I think maybe you find the lowest point of whichever animation it is, and that's the bottom ... the Christmas tree has like a weird shadow around it ... maybe just like a beam at the, like a smaller at the base, below ... It just looks weird being so tall." Third pass given to builder A: one short beam ending at one height (about 5 cm), every view's lowest point at that height, the dimming round the tree removed. Stills first, one shown on the Go, clips after.
- 04 Dec 2026, 21:03: a still of the short beam went on the Go at 20:51 (the countdown, made from builder A's worktree). The owner: "I think that's fine in terms of beams height", and, told what else had changed since the morning (dimmer, no core up the middle, flared, leaning forward): "Do how we had it before at the beginning, but with the shorter height if that makes sense. Not the tall version." Builder A told to stop filming the calm beam and to give the short beam this morning's look (strengths, core, plain cone), stills first.
- 04 Dec 2026, 21:11: builder A's still of the short beam with the morning's look reviewed (radius 1.605 cm at 5.57 cm, the morning's shaders unchanged, the core up its whole height). A still of the temperatures went on the Go at 21:11; the builder is filming the programme with it.
- 04 Dec 2026, 21:48: the short beam merged at 21:32 (`b82e1f9`); the job run for real 21:33 to 21:44 (649 s); on the Go: 82 / 69 cloudy, countdown 21, the village by night, the morning's beam ending under what is shown, the tree above it with nothing round it; every clip at 29 to 30 frames a second; the look is off. Part A's items 1, 2 and 6 as written above are superseded by the owner's words of this evening: the beam is not tall and nothing hangs inside it.
- 04 Dec 2026, 22:23: the Go was shut down cleanly at 22:23 at the owner's word ("Shut it down"), to be moved; the owner powers it on again with its button.
- 05 Dec 2026, 07:23: the morning check. The first 05:00 run under the scheduler ended "pushed" (05:00:05 to 05:14:14, 849 s; temperatures 82 / 71 cloudy and rain 33 % filmed, projector and countdown 20 from the store; 14 clips, a round of 219 s; 4 joins checked on the home picture, none refused). The Go was on (running since about 22:28 on 4 Dec by its uptime). The sunrise switch the job armed ran at 07:08:18: SWITCHED to day, RESTART-OK, SCREEN On (before: On); the night switch is pending for 17:30. `node tools/go.mjs status`: the Go shows what the job pushed, the day version in `media/`. The village's stay clip drew 29.7 frames a second at 07:22. Evidence: `weather-show/daily/logs/2026-12-05.log`, `weather-show/daily/state/last-run.json`, the Go's `/run/user/1000/lf-village/switch.log` (gone at its restart).
- 05 Dec 2026, 07:53: the owner, having seen today's programme on the Go: "The village looks good. The countdown for Christmas looks good." The countdown stays as it is (from 30 days out, not with the village); neither was asked to change. In the same message the owner gave the time for the Mac's encoder-chip check ("Just let me know when you want me to stop the show. Or I guess you can stop it"); that check is logged in `PLAN-speed-leftovers.md`.
- 06 Dec 2026, 05:02: **the 05:00 run failed at its check; the Go was off.** `lkg.local` could not be found in three tries (05:02 to 05:09, 421 s; `weather-show/daily/logs/2026-12-06.log`). Nothing was filmed or pushed and no switch was armed. The Go's own clock says it started at 20:41 that evening; who switched it off, and when, is not in the notes. So on 6 Dec the Go showed 5 Dec's programme (82 / 71, rain 33 %, countdown 20; the day's would have been 80 / 68, no rain view, countdown 19), with the village's night version in and nothing armed (`node tools/go.mjs status`, 20:57). Nothing tries again until the next 05:00.
- 06 Dec 2026, 21:20: the owner's words on the programme: "The rain chance is fine." "Village at sunset is great." "The countdown to Christmas appears too flat. Doesn't take enough advantage of the holo display." What is proposed for the countdown: `PLAN-countdown.md`, 6 Dec. The temperatures' turning is settled and was asked again by mistake (`PLAN-hologram-v2.md`, 6 Dec). The encoder chip waits (`PLAN-speed-leftovers.md`, 6 Dec).
