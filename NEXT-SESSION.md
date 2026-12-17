# Living frame: start here (state on 17 Dec 2026, 14:14 EST)

**Keep this page short (about 5 KB).** It says where things stand now. New events go into the progress log of their plan, or into a handoff. This page is then **rewritten, not appended to**: replace lines that are no longer true. The history up to 4 Dec is in `notes/archive/NEXT-SESSION-until-2026-12-04.md`. Read `LESSONS.md` before work on the Go, clips, the live frame, Apple Home or the cat.

## Must not be forgotten

- **The Go shows the programme of 17 Dec** (pushed 14:11 by hand: 60 / 40 cloudy, countdown 8, **the lively village by day and night, the nativity at the glass**; the owner approved all of it that day). It runs the **trial player 0006 in its memory:** a restart of the Go brings back 0005, and Apple Home then lists only *Play all*; put it back with `node tools/go.mjs player try go-player/out/lkg-player-0006`. Making it permanent needs the owner and their password (offered 17 Dec). The 05:00 runs of 15 and 16 Dec failed because the Mac slept on battery: **mains power overnight** (`LESSONS.md`).
- **Nothing is up by hand.** The looks of 17 Dec were judged and taken off (`held/aside-judged/`). A new look must take one of places 2 to 6 on the owner's phone; one titled like a programme view does not get that view's place (`PLAN-depth.md`, 17 Dec). The old clips are kept on the Mac: `loops/out/snow-globe/mountain-view/` and `loops/out/nativity/view/`; to go back, change that view's line in `weather-show/programme.json`.
- **The 05:00 run of 18 Dec films all its takes anew** (the page's code changed): about 12 minutes by hand, more under the scheduler. Check it.
- **Before asking the owner anything, search the notes for their answer** (`LESSONS.md`, "Working with the owner", 6 Dec). The answers of 6 Dec are under "The owner's answers" below.
- **`main` changes only when the orchestrator merges reviewed work;** the 05:00 job runs from `main`. One render at a time on this Mac.
- **A builder never runs the job's real copy or swap against the Go:** fakes and `--dry-run` only; the orchestrator does real runs.

## What exists and works now

**The Go** (Looking Glass Go, `ssh -i ~/.ssh/living_frame_go lkg@lkg.local`)
- OpenGlass 1.1.1 on a 64 GB card; our player build `6235bd95…` (patches 0001 to 0005), permanent since 3 Dec. Source: `go-player/`.
- Without the owner: a menu restart (`sudo -n systemctl restart lkg-menu.service`), power-off, and things that are gone at its restart (files in `/run/user/1000`, transient user timers). A restart of the Go, or anything permanent: the owner, with their password.

**The daily show is the programme, since 4 Dec 20:00** (the owner: "I'm ready for us to move to the new program, away from the cat show being the main focus"; `PLAN-morning-programme.md`)
- One programme, no variants: projector up, temperatures (high over low, turning), rain chance at 30 % or more, countdown (Christmas, inside 30 days; the tree under the number), projector down, the mountainside village (skiers and lift), round again. **The beam** (settled with the owner on the Go, 4 Dec evening): the morning's beam, one shape for every view, cut short so it ends at 5.57 cm, just under the lowest thing shown; numbers, drops and tree fade in and out above it; nothing round the tree. A tall beam with things inside it was tried and disliked.
- LaunchAgent `com.livingframe.weather-daily`, 05:00: forecast, `weather-show/programme/assemble.mjs` films only the takes its store lacks (`loops/out/programme/store`), copy, swap, one menu restart. `MODE` in `weather-show/daily/lib/config.mjs` is `"programme"`; `"cat"` gives back the six-clip cat show, untouched. The views and their order: `weather-show/programme.json` (swaying temperatures: `temps-sway`, switched off). Detail: `weather-show/daily/HANDOFF.md` and `README.md`.
- **The village by day and by night:** both versions are on the Go (`held/village/{day,night}/`). The job arms two transient timers on the Go (`lf-village-*`, as `lkg`, files in `/run/user/1000/lf-village/`) that change the three clips at sunrise and sunset and restart the menu once (about 4 s). A restart of the Go loses them until the next 05:00. `node tools/go.mjs status` shows which version is in and what is armed.
- **Runs.** By hand on 4 Dec: 19:47 (772 s, the tall beam) and 21:33 (649 s, the short beam). **5 Dec, the first 05:00 run under the scheduler: pushed** (849 s). On the Go since 05:14 that day: 82 / 71 cloudy, rain 33 %, countdown 20, 14 clips, a round of 219 s. **6 Dec: failed at the check, the Go was off** (05:02 to 05:09, `lkg.local` not found in three tries; `weather-show/daily/logs/2026-12-06.log`). Nothing was filmed; the day's would have been 80 / 68, no rain view, countdown 19.
- **The village's switches:** the sunrise switch ran by itself on 5 Dec at 07:08:18. The night version was in `media/` on 6 Dec at 20:57, so the 17:30 switch of 5 Dec ran too [inferred; its log went with the Go's restart]. **[Not yet seen]** a switch with the screen off.
- **Open:** (1) nothing tries again after a failed run until the next 05:00 (a second try when the Go answers is not built). (2) A take's Home 2 was once one level off in a check (not repeatable): in a 05:00 run that would stop the day's push, and the job does not film again by itself. (3) Two of the rain chance's five drops smear (one constant; `weather-show/daily/HANDOFF.md`); the owner finds the rain chance fine as it is.
- Any change to `living-frame/src`, `loops/make-loop.mjs` or `loops/lib` empties the takes' store once (the next run films everything: 10 minutes by hand on 7 Dec for three takes). After such a merge, film the day's takes once by hand before the 05:00 run (`LESSONS.md`, 7 Dec).
- **The Mac's encoder chip passed its Go check on 5 Dec** (07:55 to 08:01): its clips decode frame for frame as on the Mac, and in the player in front of the show they drew 29.0 to 29.5 frames a second, as x265's did. Nothing is switched on; the job still encodes with x265. **The owner, 6 Dec: "Wait on the encoder chip."** `PLAN-speed-leftovers.md`.

**Apple Home: the tile "Go Frame Direct", served by the Go itself** (`PLAN-go-frame-on-the-go.md`)
- `go-frame-home.service` on the Go switches its screen on and off, with or without the Mac. Kit and updates: `homekit/go-frame/on-go/README.md`, `push.sh` (no password). **Never run `show-code.sh`.**
- Untested: the Go's change into USB-disk or computer-display mode with the helper running.

**The living frame on the Mac** (`./frame`, the Dock icon "Living Frame")
- The cat `ember` drawn live on the Go over the cable, with its own Apple Home accessory and a paid AI mode only the owner switches on. Stopped since 30 Nov, according to the notes [not checked; `./frame status` tells]. Nothing of the cat's is deleted; it is no longer the focus.

## Merged work, and what is at work

- **Merged into `main`, each reviewed with tests re-run.** 4 Dec: tools, stills, scenes; the hologram's second pass; the village as a view; the daily job's programme mode; the beam cut short. **7 Dec, 02:02: the nativity scene** (`0b7266e`; `PLAN-nativity.md`, `PLAN-nativity-review.md`). Tests on `main` on 7 Dec: `living-frame` 367, daily job 108, tools 26, programme tool 16, loop maker 81, snow-globe tools 5 (the last five counted by `test/*.test.mjs`); type check clean; `homekit` 180 on 4 Dec, untouched since.
- **Nothing is at work; three things wait for the owner's eye** (Opus 5.5 builds, Fable 5.2 plans, reviews and advises). (1) **The final depth nativity** with Meshy's cast: branch `worktree-agent-a9c3fafa032e5a869`, which holds the figures' branch too. (2) **The lively village:** branch `worktree-agent-a8c165de0a16a480c`; both villages filmed, all clips. (3) **The deeper countdown:** branch `worktree-agent-a955606bc5d9c1c40`. On the owner's word each is merged, its clips copied to `loops/out/…`, its line in `weather-show/programme.json` changed, and the day's takes filmed once by hand. Both scene branches raise the limit in `film-lib.mjs`: expect a small conflict. After that: the full depth in the rain chance and the temperatures (`PLAN-depth.md`). **In `main` since 15 Dec:** the Apple Home playlist, player patch 0006, the `hologram-scene` and Blender skills.
- **Planned, not started:** `PLAN-portal-views.md`.
- Toolbox: `node tools/go.mjs status|playing|put|aside|back|restart`; quick look: `node tools/look.mjs still|clip|clear`. READMEs in `tools/`.

## The owner's answers of 6 Dec, and what still waits

- **Settled; do not ask again:**
  - The temperatures turn (the owner's "slowly rotating", approved 1 Dec; asked again by mistake on 6 Dec). Swaying stays switched off.
  - "The rain chance is fine."
  - "Village at sunset is great." (5 Dec: "The village looks good.")
  - The countdown's place: after the weather, from 30 days out, not with the village.
- **"Wait on the encoder chip."** Nothing to do until the owner raises it.
- **Depth (15 Dec):** "we need to make good use of the depth, two inches in front of the glass and the depth all the way back to the fake wall so we can get good parallax. Otherwise it feels very flat." It holds for every view (`PLAN-depth.md`). The deeper countdown made on 6 Dec is on the Go for the owner's eye; asked: more depth than today's, and is the snow sharp?
- **The nativity scene** is in the daily programme since 15 Dec ("put the nativity scene up that you already had built"). A deeper version is being made; the owner sees a still on the Go first. Two ideas from its review are still unanswered: the hill darker toward its foot with colder starlight; the stable's group larger with fewer side figures.
- **Meshy credits may be used** for scenes (15 Dec: "I have a bunch of meshy credits. It is fine to use them"); set a limit per piece of work and report it. What moves stays in code.
- **Still without an answer:** their word to remove the four merged worktrees under `.claude/worktrees/`.
- **Asked before, never answered; leave until the owner raises it:** the small splat look trial (3 Dec); the player's log, which needs their password (nothing depends on it).

## Where to read more

- `LESSONS.md`: how things behave, and mistakes made once.
- The plans at the root, each with its own progress log.
- Handoffs: `HANDOFF.md` (to 28 Nov), `weather-show/HANDOFF.md`, `weather-show/daily/HANDOFF.md`, `go-player/HANDOFF.md`, `homekit/go-frame/HANDOFF.md`, `character-lab/entries/ember/HANDOFF.md`, `kiosk/HANDOFF.md`, `HANDOFF-notes-builder.md`.
- `reports/speed-review/SUMMARY.md` (the speed review); `tools/kept/README.md` (builders' kept scripts).
- The archive: `notes/archive/NEXT-SESSION-until-2026-12-04.md`.

## How the owner wants the work done

- **Roles.** Fable 5.2 (the main session) plans, reviews, advises and orchestrates. Opus 5.5 builds: every builder is an `Agent` call with `model: "opus"`. The one exception is the cat's own look and motion, which may be built on Fable.
- **Plan first.** Before a builder starts, the main session writes a plan in the project (tonight's are `kiosk/PLAN-pointer.md`, `homekit/PLAN-tiles.md`, `living-frame/PLAN-framerate.md`), shows the owner the short version, and the brief points at the plan. Skip it only for a small, obvious job, and say so.
- **Every builder leaves a handoff** (`HANDOFF.md` in the folder it worked in) and reports to the orchestrator, who re-runs the tests and reads the code before telling the owner anything.
- **Fewer controls first.** The owner cut the first Apple Home proposal down hard. Offer the small version.
- **Read the clock.** Use `date` for any time written into a file. Several times tonight were guessed and had to be corrected.

*Added 04 Dec 2026, below the text above:*
- **Two or three agents at a time, at most.** The owner: "Only do 2 or 3 agents at a time. if more than that are going, make them stop and write a handoff md". Extras are stopped with a handoff.

## Rules that must not be broken

- **Money.** `director/.env.local` holds the owner's real Cerebras key. Never open, read, print or copy it. Never run `npm run start:live` or `npm run bench` in `director/`. AI mode is switched on only by the owner, from Apple Home; builders and the orchestrator test it only against the fake model. Before and after any start, read `director/data/usage.json` (0 requests, $0 today so far). Caps: 300 requests and $0.25 a day.
- **Camera password.** `kiosk/camera.local.env` holds the G100's user name and password. Never open, read or print it. Checking it means counting lines only, for example `grep -c 'USERNAME:PASSWORD' kiosk/camera.local.env` (0 means filled in). Never write the credentials, or any part of them, anywhere.
- **Apple Home.** `homekit/.persist/` holds the pairing keys and the setup code. Never open it, never print a setup code, and do not run `./frame homekit` yourself (the owner runs it).
- **Processes.** Never kill by name. Stop only what you started. The owner's frame is stopped and started with `./frame stop` and `./frame start --detach`, and a restart is announced to the owner first.
- **The pointer.** Do not move the mouse pointer by script while the owner is at the Mac (a trial tonight fought their hand).
- **Privacy.** The owner's email and personal details never go to outside services.
