# Plan: finding where the time goes, and cutting it

Written by the orchestrator (Claude Fable 5.2) on 03 Dec 2026, 14:47 EST. **Status: approved by the owner on 3 Dec ("Go ahead and do it all with opus 5.5"). Steps 1 to 3 are running; see the progress log at the end. Step 4 still needs the owner's yes for each change.** Roles: Fable 5.2 plans, advises, orchestrates and reviews; Opus 5.5 does the work.

## What the owner asked (03 Dec)

"I want you to create a plan on how you would look over this whole project for ways to improve efficiency and speed. So I'm thinking specifically about creating the videos, moving the videos to the go, anything else that would improve the time from, hey, I want this done, to it's on the go. And maybe that's, you know, figuring out a better way to build these animations."

Gaussian splats are a separate piece of research with its own plan, `PLAN-splat-research.md`.

## The four waits this plan is about

1. **The daily wait:** from the forecast to the new show on the Go. Today: about 19 minutes.
2. **The "show me" wait:** from "I want the sun to look different" to seeing it on the Go. Today: a builder session, then minutes of rendering and copying for each try.
3. **The "new scene" wait:** from an idea (a snow globe, the moon, a countdown) to a finished clip. Today: hand-written motion code, several builder sessions.
4. **The session wait:** the time and usage a session or builder spends before it does anything useful (reading notes, redoing set procedures by hand).

## What today's run already shows

From `weather-show/daily/logs/2026-12-03.log`, the 14:03 run. One run, so treat the numbers as a first reading.

| Stage | Time | Share |
|---|---|---|
| Filming the take in the page (2,001 frames) | 147 s | 13 % |
| Encoding six clips to H.265 | 750 s | 67 % |
| Copying 411 MB to the Go | 190 s | 17 % |
| Forecast, checks, swap on the Go | about 30 s | 3 % |
| **Whole run** | **1,116 s** | |

**Three suspects, none proven yet:**
- **Encoding is two-thirds of the wait.**
  - It runs in software, held to two threads. That limit was set for much larger frames than today's.
  - The Mac's built-in video encoder chip is not used.
- **Half the work may not need doing each day.** The sleep, wake and return clips are 1,310 of the 2,000 frames and 294 of the 411 MB, and they may not depend on the weather at all. If so, only three clips need making and copying each day.
- **The copy runs at about 2 MB a second**, far below what Wi-Fi normally manages. Nobody has yet found what holds it back.

If all three hold, the daily wait could fall from 19 minutes to a few. That is an estimate from frame counts and file sizes, not a measurement.

## What I would look at

Each area gets the same treatment: measure it as it is, name the candidates, try the cheap ones in a scratch copy, and keep only what gives the same picture on the Go.

### A. What is re-made, and when
- **Which clips really change with the weather.** Compare the same clip across days, frame by frame.
- **A store of finished clips, keyed by what they show** (high, low, weather kind). A day whose numbers were seen before then needs no rendering at all.
- **Making tomorrow's show the evening before,** when the forecast is already out, so 05:00 is only a copy.
- **A second 05:00 question:** what happens when the Mac is asleep or the Go is off, and how long a missed day takes to catch up.

### B. Filming (the page drawing each frame)
- Where the 0.07 s a frame goes: drawing the views, weaving them, handing the picture to the encoder.
- **Fewer views.** The take uses 66; fewer would draw faster. Whether fewer looks the same on the Go is for the owner's eye.
- Filming only the frames that are needed that day.
- Handing frames to the encoder without a stop in between.

### C. Encoding
- More threads for today's frame size.
- **The Mac's hardware encoder.** Likely many times faster. To check: picture quality at the same file size, and that the Go decodes it frame for frame (the Go's chip is picky; see `LESSONS.md` on B-frames).
- Encoding several clips at once, within the Mac's memory.
- Quality settings clip by clip. Busy clips are held near the Go's speed limit; calm ones may be larger than they need to be.

### D. Getting clips onto the Go
- **Find the limit first:** the Wi-Fi link itself, the Go's processor doing the encryption, or the Go's storage. One short test for each.
- Then the matching fix:
  - a lighter encryption setting;
  - a different copy tool;
  - the Go fetching the files from the Mac;
  - the Go on the faster Wi-Fi band, if it is not already.
- **Copy only what changed.** This follows from A.
- Smaller files for the same picture. This follows from C.
- The swap on the Go: how long the show is interrupted, and whether it can be shorter.

### E. Trying a look ("show me")
- **A quick-look command:** a few seconds of a scene, or one still, rendered and on the Go in about a minute, without disturbing the day's show more than one restart.
- **Looking on the Mac first.** The page can play a scene live in a browser. The un-weave tool can imitate the Go's lens. Many choices could be made there before anything is rendered.
- A picture sheet for the owner after every change, as now, but made by one command.

### F. Building new scenes
- **How motion is written today:** by hand, in code, one take per scene. I would look at what took the builders longest in steps 1 to 5 and why.
- **Candidates:**
  - a timeline that can be scrubbed and edited live in the browser;
  - a small library of ready moves for the cat (sit, walk to, hop through a wall, tap, sleep) that a scene strings together;
  - props and motion made in a 3D tool and loaded, instead of coded;
  - 3D models from text or pictures (the Meshy service is connected to this Mac; it costs credits, so nothing is spent without the owner's yes);
  - Gaussian splats (the separate research).
- **Layers:** whether a show can be assembled from ready-made pieces (cat, shelf, weather, number) without filming again. The number is the hard part; the review would say whether it is possible.

### G. Sessions and builders
- **What a session reads before it starts.** `NEXT-SESSION.md` is 65 KB and still holds every day back to 27 Nov. A short "state now" page with the history moved to an archive would make every session and builder start faster and use less of the owner's usage.
- **Set procedures done by hand each time:** copy to the Go, check, swap, measure, frame check, put back. One tool with a command for each.
- Test runs, and what builders wait on.
- From this session's builders: 25 to 50 minutes and 120,000 to 500,000 tokens each. The review would say where that went.

### H. Larger changes, to judge and not to build
- **The Go drawing the number itself,** so a new day's weather is a few bytes instead of 400 MB. This is a large change to the player.
- **Pre-rendering every temperature in advance.** The count is probably too high; the review would give the figure.
- These get a verdict with reasons, nothing more.

## How the review would run

1. **Measure (Opus 5.5 builder, about one session).**
   - **Timers:** on every stage, three runs, with nothing changed.
   - **The copy tests:** on the Go, using a test file in `held/`.
   - **Limits:** read-only except for test files. Nothing is installed and no setting is changed.
2. **Short trials (Opus 5.5, one or two sessions).** Each suspect above gets a small trial in a scratch copy of the project, never in the daily job.
   - **Encoder and view trials:** each makes a test clip.
   - **Player-drawn checks:** frame checks on the Go need the show stopped for about ten minutes, so they wait for a time the owner picks.
   - **Looks:** anything that changes the picture goes to the owner as stills or a short clip on the Go.
3. **Report (Fable 5.2).** I re-run the key numbers myself, then write:
   - the full timing table;
   - a ranked list of changes with seconds saved, effort and risk;
   - what I would do first.
4. **Then, change by change:** each accepted change gets its own short plan and the owner's yes before it touches the daily job or the Go.

## What stays fixed

- The rules in `NEXT-SESSION.md` and `LESSONS.md`: no passwords, nothing permanent on the Go without the owner, one render at a time, nothing at 05:00, no paid calls.
- The picture the owner approved. A faster way that looks worse is reported, not adopted.
- The daily show keeps running throughout.

## Decisions for the owner

1. **Go ahead with step 1, the measuring?** It changes nothing.
2. **Is the daily wait the one that matters most to you,** or the "show me" wait while we are working together? I would rank the list by your answer.
3. **A ten-minute window with the show stopped,** some time during step 2, for the frame checks on the Go.

## Progress log

### 03 Dec 2026, 14:56 EST: started (orchestrator, Fable 5.2)

- **The owner approved the plan:** "Go ahead and do it all with opus 5.5". Decisions 2 and 3 were not answered, so the report will rank for both waits, and the Go checks that need the show stopped wait for a time the owner picks.
- **Steps 1 and 2 run as three Opus 5.5 builders at once,** split so they do not get in each other's way:
  1. **Render side** (areas A, B, C), in its own git worktree, because it changes the loop maker. It is the only one that renders, and it does not touch the Go.
  2. **Getting clips onto the Go** (area D). It is the only one that uses the Go, and it renders nothing.
  3. **Trying looks, building scenes, sessions, larger ideas** (areas E to H). Reading and analysis only: no renders and no Go.
- **Each writes its findings** to `reports/speed-review/`. None edits `LESSONS.md` or `NEXT-SESSION.md`; they list lessons for the orchestrator to add.
- **The Gaussian splat researcher** (`PLAN-splat-research.md`) started at about 15:05 and runs beside them.

### 03 Dec 2026, 15:44 EST: two of three builders back; copy fix confirmed (orchestrator)

- **Workflow and scenes** (areas E to H): `reports/speed-review/workflow-and-scenes.md` and a drafted short state page, `reports/speed-review/proposed-STATE.md`. Best proposals: a quick-look command, the short state page, one Go toolbox with the builders' scratch tools kept in the project. Larger ideas: layers, every temperature in advance and the Go drawing the number are all "not now".
- **Copy to the Go** (area D): `reports/speed-review/go-transfer.md`. The limit is too much data in flight; capping the send buffer at 256 KB triples the speed. **Re-checked by the orchestrator with the builder's helper:** 5.72 and 5.75 MB/s capped, 1.98 and 1.75 plain, md5 matched, show still playing. The patch is not applied.
- **Render side** (areas A to C): still running in its worktree.
- Lessons added to `LESSONS.md`. The H.265 frame-check script, which had survived only in a scratch folder, is now in `go-player/tools/`.

### 03 Dec 2026, 16:59 EST: all reports in; steps 1 to 3 done (orchestrator)

- **Render side:** `reports/speed-review/render-side.md`. Its code is on the branch `worktree-agent-a56b6c3e4a7b7127a` (two commits; loop maker tests 72, daily job tests 48, re-run by the orchestrator). It is **not merged into `main`**, because the 05:00 job runs from `main`; merging belongs to step 4.
- **Re-checked by the orchestrator:** the encoder-threads gain (4.3 to 4.5 frames a second against 2.4 to 2.6, same size) and the limited copy (5.7 against 1.9 MB a second).
- **The ranked list for the owner:** `reports/speed-review/SUMMARY.md`.
- Test clips copied out of scratch to `loops/out/speed-review/`. Lessons added to `LESSONS.md`.
- **Waiting on the owner:** which items to adopt (step 4).
