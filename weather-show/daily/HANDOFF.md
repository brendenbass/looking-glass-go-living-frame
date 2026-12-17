# The daily forecast job: handoff

## 2026-12-01, 15:55 to 16:14 EST: built and tested, not installed, never run for real (builder B, Opus 5.5)

Brief: `PLAN-weather-show.md`, "Step 5", part B. How to run, install, stop and remove it:
`README.md` in this folder. Nothing committed. **No render was made and the Go was not contacted**
(builder A is rendering and using the Go). `launchctl` was not run; the LaunchAgent is not installed.
The only real network call was one dry run to Open-Meteo.

### Files

- `run.mjs`: the command (`--dry-run`, `--dry-run --check-go`, `--force`).
- `lib/config.mjs`: every setting. **`ENABLED_WX`** (clear, rain, snow) is the one list of kinds the
  job may use; `NUMBER_RANGE` 10-99; New York, the Go, the limits.
- `lib/forecast.mjs` (Open-Meteo request and checks), `lib/mapping.mjs` (WMO code to `wx`, the 40 %
  rule, stand-ins, rounding, range), `lib/render.mjs` (loop maker command, manifest check, pruning),
  `lib/go.mjs` (the bash scripts sent over ssh, and the transports), `lib/job.mjs` (one run),
  `lib/util.mjs` (log, lock, JSON, `ps`).
- `com.livingframe.weather-daily.plist` (template, 05:00), `install.sh`, `uninstall.sh`.
- `test/`: 48 tests. Root `.gitignore`: `weather-show/daily/logs/`, `state/`, `renders/`.

### Verified

- `cd weather-show/daily && node --test`: **48 pass, 0 fail.** The Go's scripts run for real with
  bash against a temporary folder standing in for `/home/lkg/data`: first swap, the daily show
  deleted from `show-prev` while a hand-made one is set aside, refusal before any move when a file is
  missing or the wrong size, undo after a failure halfway, a failed restart, md5 refusal, a script
  cut short running nothing. Whole runs with a fake forecast and fake render: push, unchanged, new
  numbers on three days, someone else's show on the Go, busy (loop maker, lock, stale lock), render
  fail, bad manifest, no space, damaged copy, Go silent, restart fail then restart only, refused
  number, stand-in kind, forecast down, dry runs.
- `checkManifest` passes on the real manifest of `loops/out/weather-show-wide/` (434 MB, md5 of all
  six clips in 0.7 s) and refuses it for another day's numbers.
- The loop maker's own `parseCli` accepts the job's arguments: double-wide, CRF 17, 66 views, `--out`
  in `weather-show/daily/renders/`.
- `plutil -lint` passes on the template and on a filled-in copy (in the scratchpad, not installed);
  `bash -n` passes on both shell scripts.
- **The dry run (16:11:48 EST), real output:** New York 2026-12-01: high 71 °F, low 59.9 °F, WMO 3
  (overcast), rain chance 28 % → cloudy, not enabled → shown as clear → `hi=71&lo=60&wx=clear`.
  It also saw builder A's loop maker running (a real run would have stopped as busy).

### Not verified

- A real run end to end: the render under the job, the copy over ssh, the swap and restart on the Go.
- Anything under launchd: the 05:00 start, a run after wake, headless Chrome and the GPU when started
  by launchd, ssh to `lkg.local` from a LaunchAgent (macOS Local Network privacy may ask or block),
  `caffeinate` holding off sleep for the run.
- That a swap finishes on the Go when the connection drops (by design: one parsed `{ }` group,
  HUP and PIPE ignored).

### Decisions for the orchestrator

1. **Kinds not yet enabled show a stand-in** (partly and cloudy show clear, storm shows rain) so the
   numbers still update daily. Today that means sunlight on an overcast day. The other choice is to
   refuse (the Go keeps yesterday's show) until the kind is approved: one line in `decideShow`.
2. **Numbers outside 10-99 are refused** until builder A reports how one digit, a minus and three
   digits look; widen `NUMBER_RANGE` then.
3. **`held/show-prev/` keeps one show back.** On the second real run the hand-made show (72/51) moves
   to `held/show-kept-<stamp>/` and is never deleted by the job; daily shows are deleted from
   `show-prev` when the next one arrives.
4. Renders on the Mac: the newest three kept (about 1.3 GB).

### The first real run needs

- The owner's approval of the looks (plan), and `ENABLED_WX` set to the approved kinds.
- Builder A finished with the loop maker and the Go (the job refuses while a loop maker runs, but not
  while someone copies to the Go by hand).
- Run by hand first, at the Mac: `node weather-show/daily/run.mjs --dry-run --check-go`, then
  `node weather-show/daily/run.mjs`; watch `weather-show/daily/logs/<date>.log`; then a second run
  should say "unchanged". Then the owner installs with `install.sh` and tries
  `launchctl kickstart gui/$(id -u)/com.livingframe.weather-daily` once while at the Mac (for any
  Local Network prompt).

## 2026-12-04, 18:53 EST: stage 1 of the morning programme, the job makes the programme (builder B, Opus 5.5)

Brief: `PLAN-morning-programme.md` part B, stage 1. Branch `worktree-agent-a03c68e2f562cfcf2`. Nothing
rendered or filmed, no real copy or swap; the Go was only read (`status`).

- **`MODE` in `lib/config.mjs`**: `"programme"` (the default now) or `"cat"`. `run.mjs` runs
  `runProgramme` (`lib/programme.mjs`) or `runDaily` (`lib/job.mjs`, unchanged except that after a
  programme push its swap moves the whole programme out, marked as its own). The cat job's scripts in
  `lib/go.mjs` are untouched; its 66 tests pass unchanged.
- **A programme run**: lock, the forecast with sunrise and sunset (same call; missing ones do not stop
  the day), the day's values (hi, lo, the mapping's kind, the rain chance rounded, the date), the
  assembler's dry run with `--plan` (views, takes in the store, `codeHash`, `fingerprint`), skip if
  the record and the Go match, the assembler as a child (store `loops/out/programme/store` capped at
  8 GB, the render lock, 90 min then SIGTERM), every clip checked against its manifest, then the cat
  job's copy safety (`lib/programme-go.mjs`) and a swap of every two-digit name.
- **The assembler** (`weather-show/programme/assemble.mjs`, its command line as before): `--plan`,
  `--store-max-gb`, a scene that cannot play is left out with a note, the manifest's clips carry
  bytes, md5 and format, the manifest a `fingerprint`; SIGTERM stops the loop maker and frees the lock.
- **Tools**: `SHOW_FILE` is every two-digit name (`put` refuses them all; `aside` takes the whole
  programme); `status` compares clips and sidecars (it said "NOT" after every push before).
- **Tests**: daily job 91 (66 + 25), tools 21 (17 + 4), programme 15 (11 + 4), all by
  `test/*.test.mjs`.
- **Open points**: numbers outside 10 to 99 are still refused (the Go keeps its show); a sunrise or
  sunset missing from the forecast is logged and the day goes on.

## 2026-12-04, 19:25 EST: stage 2, the village by day and by night (builder B, Opus 5.5)

Brief: `PLAN-morning-programme.md` part B, stage 2. Same branch, a second commit. Nothing rendered,
no real copy or swap, `media/` and the menu untouched; the Go was read, and the switch was tried
only on scratch folders (below), all removed.

- **Both versions, one set of names.** `programme.json`'s village line now has
  `"versions": { "night": …, "day": … }` (no other line changed). The assembler writes the night
  version in the programme's folder and both in `versions/<v>/` under the same names
  (`NN-mountain-arrive/stay/leave.mp4`); the manifest lists them in `versions`. If the day version is
  missing or unfinished, the night plays all day with a note; the fingerprint covers both.
- **The push** (`lib/programme.mjs`, `lib/programme-go.mjs`): the version for the hour of the run
  goes into `media/` (day from sunrise to sunset, New York time, from the forecast; else the last push's
  times; else no switching); both go to `held/village/{day,night}/`. The swap takes the switch's lock,
  cancels any armed switch and moves the old `held/village/` to `held/show-prev/village/` with its
  programme (undone with the rest if the swap fails). The record lists both versions and gives the
  village's names an `alt` size, so either version counts as pushed; the skip check also wants
  `held/village/` whole.
- **What it leaves on the Go** (all in the Go's memory except the clips; nothing installed):
  `/home/lkg/data/held/village/day/` and `night/` (3 clips and 3 sidecars each, about 230 and
  170 MB); `/run/user/1000/lf-village/` with `switch.sh` (written each run), `plan` (the day's two
  moments), `armed`, `switch.log` (trimmed at 64 kB), and while one runs `lock.d/` and
  `restart-owed`; and two transient timers `lf-village-<YYYYMMDDTHHMM>Z-day|night` from
  `systemd-run --user --collect --on-calendar="<UTC>" --timer-property=AccuracySec=1s
  --timer-property=RemainAfterElapse=no -p WorkingDirectory=/ /bin/bash …/switch.sh <v> <unit>`.
  A restart of the Go forgets the timers and the folder (accepted); the next 05:00 run arms again.
- **The switch** (`switch.sh day|night|now`): copies the other version's 3 files beside `media/`
  (`held/village/.in`, `ionice`/`nice`), renames sidecars then clips over `media/`'s, then one
  `sudo -n systemctl restart lkg-menu.service` only if a player runs. After the restart it compares
  the screen (`/sys/class/drm/card0-HDMI-A-1/dpms`) with before; if it differs and the state file
  still holds the same word, it writes that word back to `/run/user/1000/lkg-screen` (temp file and
  `mv`). It ignores HUP, INT, TERM and QUIT, works from `/`, is safe to run twice (`ALREADY`),
  finishes a cut-short switch and its owed restart, and changes nothing unless `media/` holds the
  village in one of its versions (`SKIP`).
- **The lock** `/run/user/1000/lf-village/lock.d` (a holder that has gone is taken over): the
  switch waits up to 15 min, the job's swap 10 min (then fails, `media/` untouched), the job's own
  `now` after arming 5 min, the toolbox's `aside` and `back` 2 min.
- **A day the job cannot push** (failed or refused, with the job's lock held): the Go keeps the last
  programme and the job still arms its village for today (the forecast's times, else the last push's).
- **Tools**: `status` says which version is in `media/`, what was armed and whether it is pending,
  a held lock, an owed restart and the switch log's last lines; `aside` and `back` take the lock;
  `back` runs `switch.sh now` before its restart. They never arm or cancel.
- **Tried on the Go, 4 Dec 19:17 to 19:23 EST** (scratch `held/lf-scratch-20261204t191900/` with
  dummy files of 27 to 42 bytes, run folder `/run/user/1000/lf-scratch-20261204t191900/`, the
  "restart" an `echo` into a scratch file, fake screen files): the job's own arm script armed two
  timers (00:18:50 and 00:20:00 UTC); both fired to the second (day, then night), each with its
  "restart" and `SCREEN Off (before: Off)`; a second run said `ALREADY night`; the toolbox's status
  script read the village, the plan and two pending timers; the job's cancel stopped them. Then
  removed: both scratch folders; no `lf-*` timer, unit or transient file left; `media/` (the cat show
  01 to 06), the player, the screen (On, state file "on") as before.
- **Tests**: daily job 108 (91 + 17), tools 26 (21 + 5), programme 16 (15 + 1).
- **Open points decided**: the Go's clock decides `now` (the job's choice by the Mac's clock is
  corrected at once if they differ); no switch is armed less than 30 s ahead; with no user manager
  nothing is armed (logged), no waiting-script fallback; a switch while the menu shows (no player)
  changes the files without a restart; the swap cancels before it moves anything.
- **The first real run** (the orchestrator, after merging, from the main checkout, with no loop
  maker running): `node weather-show/daily/run.mjs`. With the store empty it films the projector,
  temperatures and countdown (about 12 min by hand from the 4 Dec filming times; plus 5.5 min if the
  rain chance is 30 % or more) and copies about 1.2 to 1.6 GB (the day version adds about 230 MB) at
  about 5.7 MB/s: about 17 to 25 min in all by hand, more under launchd. With every take in the
  store: about half a minute to assemble and little over Wi-Fi: 2 to 4 min. After sunset it puts the
  night version in and arms nothing (the 05:00 run arms the next day). Afterwards: the day's log
  (`the village:` and `on the Go: … armed …` lines), `node tools/go.mjs status` (`as the daily job
  last pushed it`, `village: the night version in media/`), and after the next sunrise
  `/run/user/1000/lf-village/switch.log` on the Go (`SWITCHED to day`, `RESTART-OK`, `SCREEN …`).

## 2026-12-04, 20:08 EST: merged, the first real run, the switch tried on the Go (the orchestrator, Fable 5.2)

- **Merged into `main`:** this branch at 19:28 (`2ebcf63`), the full beam and the tree at 19:46 (`1916ff5`). Tests on `main` after both: daily job 108, tools 26, programme tool 16, loop maker 81, living-frame 325.
- **The first real run** (`node weather-show/daily/run.mjs`, by hand): 19:47:40 to 20:00:32, 772 s, outcome "pushed". Assembling 583 s (temperatures and countdown filmed; the projector's take was cloned from builder A's store beforehand, see `LESSONS.md`). 705 MB over Wi-Fi in 139 s, 17 files copied on the Go, 34 md5s matched, the cat show moved to `held/show-prev/`, RESTART-OK. On the Go: 82 / 69 cloudy, countdown 21, the village by night; 11 clips, a round of 177 s; rain chance left out at 27 %.
- **Speed:** every clip 29 to 30 frames a second over a whole round (20:01).
- **The switch, armed by hand as the job arms it** (`systemd-run --user … --on-calendar`, `switch.sh day|night <unit>`): to day at 01:05:13 UTC (SWITCHED 01:05:21, RESTART-OK 01:05:27, "SCREEN On (before: On)" 01:05:35); back to night at 01:06:11 UTC (SWITCHED :21, RESTART-OK :24, SCREEN On :32). No timer or unit left. `tools/go.mjs status` afterwards: "as the daily job last pushed it", "village: the night version in media/", "armed: nothing". So builder B's open point (a real menu restart from a timer) is settled.
- **Still not seen:** a 05:00 run under the scheduler in programme mode; a switch fired by the job's own arming at a real sunrise; a switch with the screen off; a swap while a switch holds the lock.
- `held/aside-first-look/` (the morning's 40 look files, 924 MB) was removed from the Go at 20:08.

## 2026-12-04, 21:48 EST: the second real run, with the short beam (the orchestrator, Fable 5.2)

- The owner disliked the tall beam on the Go; the beam is now the morning's beam cut to end under what is shown (`weather-show/HANDOFF.md`, the 21:31 entry; merged at 21:32, `b82e1f9`). Tests on `main`: living-frame 324, daily job 108, tools 26, programme tool 16, loop maker 81.
- **Run:** 21:33:22 to 21:44:11, 649 s, "pushed". Assembling 506 s (temperatures and countdown filmed, the projector's take cloned from the builder's store). 297 MB over Wi-Fi in 59 s (the village's files were already on the Go and were copied there). The forgotten-look step took the quick look off (`LOOK-CLEARED 00-look.mp4`). RESTART-OK. Rain chance 22 %, left out.
- **Speed:** every clip 29 to 30 frames a second over a whole round (21:45 to 21:48).
- **In the store for 5 Dec:** the projector and the countdown at 20 days (`countdown-d8dc3d484172`), so the 05:00 run should film the temperatures only, and the rain chance if it is 30 % or more.
- **Open:** (1) builder A's home check once found the temperatures' Home 2 one level off, not repeatable (`LESSONS.md`); if that happens in a 05:00 run the assembler refuses the join and the Go keeps the day before's programme. The job does not film again by itself. (2) Two of the five rain drops smear in the woven picture; one constant (`FULL_BEAM.dropsDepthK`), but any change to the page's code makes the next run film every take.
