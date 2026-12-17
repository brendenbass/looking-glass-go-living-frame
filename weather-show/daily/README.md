# The daily weather show job

> Set your own town first: copy `location.example.json` to `location.local.json` (git-ignored). Without it the job uses New York City.

Once a day it puts New York's forecast on the Looking Glass Go: it fetches today's high, low and
weather, renders the six-clip weather show with those numbers, copies it to the Go and swaps it in.
Plain Node, no AI, no Claude, no paid service, no npm packages. Plan: `PLAN-weather-show.md`,
"Step 5", part B.

**Since 4 Dec 2026 it makes the morning programme by default** (`MODE` in `lib/config.mjs`,
`PLAN-morning-programme.md` part B): see "The morning programme" below. `MODE = "cat"` gives back
exactly the cat show's job described in the next sections (its code and tests are unchanged).

## What one run does

1. **Lock.** Stops at once if a loop maker is already running on this Mac (one render at a time) or
   another daily run holds `state/lock`.
2. **Forecast.** One request to Open-Meteo (free, no key, no account): New York's city coordinates
   (40.71, -74.01), today only, °F, and a generic client name. Nothing about the owner is sent.
   Network faults are tried three times (waits of 30 s and 60 s). The result goes to `state/today.json`.
3. **Mapping** (WMO weather code to the page's `wx`): 0 clear; 1, 2 partly; 3, 45, 48 cloudy;
   51-67, 80-82 rain; 71-77, 85, 86 snow; 95-99 storm. Rain or storm with a chance under 40 % is
   shown as partly. `hi` and `lo` are rounded. Then:
   - **Only enabled kinds are used:** `ENABLED_WX` in `lib/config.mjs` (today: clear, partly, cloudy, rain, storm).
     A kind that is not enabled is shown as its nearest enabled stand-in (`STAND_INS` in
     `lib/mapping.mjs`: today only snow, shown as cloudy), and the log says so.
     To enable a kind the owner has approved, add it to `ENABLED_WX`; nothing else changes.
   - **Numbers outside 10 to 99 are refused** (`NUMBER_RANGE`, the number is built for two digits):
     the Go keeps its show and the log says why.
4. **Skip if unchanged.** `state/last-pushed.json` records what was last put on the Go. If the day's
   numbers, kind and the show's script (`weather-show/show-timeline.json`) are the same, one ssh call
   checks the Go: the sizes of `media/0[1-6]-*` and the md5 of `03-digits-on.mp4`. If the Go still
   shows that show, the run ends there.
5. **Render** with the loop maker in H.265 (about 15 minutes, 901 s on 3 Dec; double-wide is its default):
   `node loops/make-loop.mjs --name daily-<date>-<time> --views 66 --timeline weather-show/show-timeline.json --page "hi=..&lo=..&wx=.." --out weather-show/daily/renders --hevc --no-psnr --no-live-status`,
   then **checks the manifest**: the six clips in the script's order, frames, repeats, 2880x2560
   H.265 (`hevc`), sidecars `{"finished":true,"repeat":N,"wide":2}`, the day's page, every size and md5.
6. **Copy** (about 12 minutes at 0.6 MB/s): checks the Go's free space, copies the 12 files into
   `/home/lkg/data/held/show-next/` under hidden `.part` names, checks every md5 on the Go, and names
   each sidecar before its clip.
7. **Swap**, in one ssh call, right before the menu restart: `held/show-prev/` is emptied, today's
   `media/0[1-6]-*` move there, the new sidecars and then the new clips move into `media/`, then
   `sudo -n systemctl restart lkg-menu.service`. If anything fails halfway, the old show is put back.
8. **Log** everything: `logs/<date>.log`, `state/last-run.json`, `state/last-pushed.json`.

Any failure leaves the Go with the show it had, and the next run tries again.

## Run it by hand

From the project folder:

```sh
node weather-show/daily/run.mjs --dry-run              # fetch the forecast once, print the plan; no render, no Go
node weather-show/daily/run.mjs --dry-run --check-go   # the same, plus a read-only look at the Go's media folder
node weather-show/daily/run.mjs                        # a real run (render, copy, swap if needed)
node weather-show/daily/run.mjs --force                # render and push even if the Go already shows the day's numbers
```

A real run takes about 20 minutes when there is something new, a few seconds when not. Exit code 0:
pushed, unchanged, restarted, or a dry run; 1: busy, refused or failed (the reason is in the log).

## Install, stop, remove (the owner's call)

The LaunchAgent runs the job every day at 05:00. If the Mac is asleep at 05:00 it runs when the Mac
next wakes; if the Mac is off, that day is missed (the Go keeps yesterday's numbers).

```sh
bash weather-show/daily/install.sh                                    # install (or reinstall)
launchctl kickstart gui/$(id -u)/com.livingframe.weather-daily        # run it once now
launchctl print gui/$(id -u)/com.livingframe.weather-daily | head -20 # is it loaded, when did it last run
launchctl kill TERM gui/$(id -u)/com.livingframe.weather-daily        # stop a run under way
bash weather-show/daily/uninstall.sh                                  # remove it: no more 05:00 runs
```

`install.sh` fills in this Mac's paths in `com.livingframe.weather-daily.plist`, checks it with
`plutil`, copies it to `~/Library/LaunchAgents/` and loads it. `uninstall.sh` unloads and deletes that
copy; logs, state and renders stay.

Stopping a run: during the render, the loop maker stops its own Chrome and page server; during the
copy, the Go keeps its show (the half-copied `.part` files are cleared by the next run); the swap on
the Go is a few renames and finishes by itself even if the connection drops.

## Where things are

| What | Where |
|---|---|
| Each run's log (one file a day, appended; includes the loop maker's output) | `weather-show/daily/logs/YYYY-MM-DD.log` |
| launchd's own output (only crashes land here) | `weather-show/daily/logs/launchd.log` |
| The last run: outcome, step, message, forecast, times | `weather-show/daily/state/last-run.json` |
| What is on the Go: numbers, kind, file sizes, the probe md5, render folder | `weather-show/daily/state/last-pushed.json` |
| The last forecast and the mapping's decision | `weather-show/daily/state/today.json` |
| Renders (the newest 3 kept, about 434 MB each; older ones deleted) | `weather-show/daily/renders/daily-YYYYMMDD-HHMMSS/` |
| On the Go: the show | `/home/lkg/data/media/0[1-6]-*` |
| On the Go: the previous show | `/home/lkg/data/held/show-prev/` (`.made-by-daily` marks one the job made) |
| On the Go: the copy in progress | `/home/lkg/data/held/show-next/` |
| On the Go: a show the job found in `show-prev` but did not make (kept, never deleted) | `/home/lkg/data/held/show-kept-<stamp>/` |

All of `logs/`, `state/` and `renders/` are git-ignored.

**The previous show.** `held/show-prev/` holds the show from before the last swap. When the next swap
needs the folder, a show the job made is deleted; any other show (for example today's hand-made one,
on the first two runs) is moved aside to `held/show-kept-<stamp>/` instead.

**Putting the previous show back by hand** (remove the job first, or the next run pushes the day's
show again):

```sh
ssh -i ~/.ssh/living_frame_go lkg@lkg.local 'M=/home/lkg/data/media; H=/home/lkg/data/held; mkdir -p $H/show-undo && mv $M/0[1-6]-* $H/show-undo/ && mv $H/show-prev/0*.json $M/ && mv $H/show-prev/0*.mp4 $M/ && sudo -n systemctl restart lkg-menu.service'
```

With a programme on either side (names up to 99), every two-digit name moves, never `00-…`:

```sh
ssh -i ~/.ssh/living_frame_go lkg@lkg.local 'M=/home/lkg/data/media; H=/home/lkg/data/held; mkdir -p $H/show-undo && for f in $M/0[1-9]-* $M/[1-9][0-9]-*; do [ -e "$f" ] && mv "$f" $H/show-undo/; done; for f in $H/show-prev/*.json; do [ -e "$f" ] && mv "$f" $M/; done; for f in $H/show-prev/*.mp4; do [ -e "$f" ] && mv "$f" $M/; done; sudo -n systemctl restart lkg-menu.service'
```

## The speed switches (Group 1, 3 Dec 2026)

Four changes that leave the picture as it is (`PLAN-speed-group1.md`, `reports/speed-review/`). Each
is one line in `SPEED` in `lib/config.mjs`; `false` gives back the job as it was before it, and all
four `false` is exactly the job of 3 Dec at 14:22.

| Switch | What it does |
|---|---|
| `fastEncode` | the loop maker's `--seek-cut --x265-threads 10,2`: the same clips, encoded about 1.6 times faster |
| `clipStore` | the loop maker's `--clip-store weather-show/daily/store --clip-store-max-gb 5`: sleep and return are re-used every day, a forecast seen before re-uses all six; each stored clip is checked frame by frame against today's page first (`loops/lib/store.mjs`) |
| `cappedCopy` | copies over Wi-Fi with 256 KB in flight (`lib/capped-socket.py`): about 5.7 MB/s against 2; plain ssh if the capped connection cannot be made |
| `reuseOnGo` | before copying, one ssh call asks the Go for files of the same size and md5 in `media/` or `held/show-prev/`; those are copied on the Go into `held/show-next/` under their `.part` names, and only the rest go over Wi-Fi. The md5 check of all twelve and the swap are as before |

The store (`store/`, not in git) holds at most 5 GB; the loop maker deletes the least recently used
clips beyond it, and every clip made by other code or tools. The render folders are pruned as
before (the newest three kept); a re-used clip in them is an APFS clone of the stored one.

## The morning programme (`MODE = "programme"`, 4 Dec 2026)

One run (`lib/programme.mjs`; the Go's side in `lib/programme-go.mjs`, the assembler's in
`lib/assemble.mjs`):

1. **Lock**, as the cat job.
2. **Forecast**: the same one call, also asking for the day's sunrise and sunset (local times). If
   they are missing the day still goes on (the log says so).
3. **The day's values**: hi, lo and the kind as the mapping gives them (numbers outside 10 to 99 are
   refused as before), the rain chance rounded (none given: 0), today's date.
4. **The plan**: `weather-show/programme/assemble.mjs … --dry-run --plan state/plan.json` (well under
   a second): which views apply, which takes the store has, the code's hash and the day's
   fingerprint (views, takes, scene clips). A view or scene left out is logged and recorded
   (`leftOut` in `last-run.json` and `last-pushed.json`): a scene whose clips are not on the Mac (or
   not finished double-wide H.265 with sidecars) is left out and the holograms still play.
5. **Skip** when `last-pushed.json` is a programme with the same day's values, fingerprint and code
   hash and one ssh call finds the Go's two-digit files at the recorded sizes with the probe clip's
   md5 (the smallest temperatures clip).
6. **Assemble**: the tool runs as a child of the job, with the render lock folder
   (`loops/out/.render.lock`, or `$RENDER_LOCK`) taken for each take it films, its store
   `loops/out/programme/store` (kept between days, at most 8 GB: the least recently used takes go
   first) and a time limit of 90 min (then SIGTERM: it stops the loop maker, frees the lock and
   exits). Output: `renders/programme-YYYYMMDD-HHMMSS/` (the newest 3 kept; the clips are APFS clones
   of the store's).
7. **Check every clip** against `programme-manifest.json`: names 01, 02, … with no gap, the day's
   values, 2880x2560 H.265, exact sidecars, sizes and md5s.
8. **Copy and swap** with the cat job's safety: free space, `.part` names, re-use of files the Go
   already holds (`reuseOnGo`), identical files sent once and copied on the Go, the capped copy, md5
   of every file on the Go, sidecars named first. The swap moves **every two-digit file** of `media/`
   (the cat show or a programme) to `held/show-prev/`, then the new sidecars and clips in, takes off a
   forgotten quick look, one menu restart (retried once; owed to the next run if it fails).

Back to the cat show: set `MODE = "cat"`. Its job sees a programme record and moves the whole
programme out (marked as the job's own) at its swap; the next programme run does the same to it.

| Programme | Where |
|---|---|
| The assembler's plan of the last run | `weather-show/daily/state/plan.json` |
| The assembled folders | `weather-show/daily/renders/programme-YYYYMMDD-HHMMSS/` |
| The takes (shared with runs by hand) | `loops/out/programme/store/` |
| On the Go: the programme | `/home/lkg/data/media/NN-*` (01 to 99) |

| What goes wrong (programme) | Outcome | The Go |
|---|---|---|
| The assembler's dry run fails | failed at plan | unchanged |
| The assembler fails, refuses a join (exit 2) or runs over 90 min | failed at assemble | unchanged |
| A clip, sidecar, size, md5 or the day's values do not match the manifest | failed at manifest | unchanged |
| A scene's clips are missing | pushed without it; `leftOut` says so | the holograms play |

### The village by day and by night (stage 2, 4 Dec 2026)

`programme.json`'s village has two versions (`"versions": { "night": …, "day": … }`). The assembler
writes both under the same names (`NN-mountain-arrive.mp4`, `-stay`, `-leave`): the night version in
the programme's folder and each in `versions/<v>/`, listed in the manifest's `versions`. The job
checks both like every other clip, then:

- puts in `media/` the version for the hour of the run (New York time: day from sunrise to sunset, from
  the forecast; without them, the last push's times on today's date; without those, no switching);
- copies both versions to `held/village/day/` and `held/village/night/` (each identical file goes
  over Wi-Fi once; the rest is copied on the Go). The swap moves the old `held/village/` to
  `held/show-prev/village/` with the programme it belonged to;
- after the swap, **arms the day's two switches on the Go**, as user `lkg`, with no sudo and nothing
  installed: it writes `/run/user/1000/lf-village/switch.sh` and `plan` (the Go's memory, gone at a
  restart of the Go), cancels any `lf-village-*` timer, and for each moment still to come runs
  `systemd-run --user --collect --unit=lf-village-<YYYYMMDDTHHMM>Z-<day|night>
  --on-calendar="<UTC time>" -p WorkingDirectory=/ /bin/bash …/switch.sh <day|night> <unit>`.
  Then it runs `switch.sh now` once (the Go's clock decides; nothing to do when the job's choice is
  already in). The record gets `village` (the versions' files, what was armed); the village's names
  in `files` carry the other version's size as `alt`, so either version counts as what was pushed.

At each moment `switch.sh` copies the other version's three clips beside `media/`
(`held/village/.in`, low priority), renames the sidecars and then the clips over `media/`'s (so
`media/` always holds every name), and restarts the menu once **if a player runs**. A restart
while the screen is dark lights it about 2.6 s; after the restart the switch compares
`/sys/class/drm/card0-HDMI-A-1/dpms` with before and, if they differ while the state file still
says the same, writes the same word back to `/run/user/1000/lkg-screen` (by a temporary file and
`mv`, as its other writers do). It never touches the Apple Home helper.

It is safe to run twice (`ALREADY day`), finishes a switch that was cut short, and changes nothing
unless `media/` holds the village in one of its two versions (set aside, the cat show or a foreign
file: `SKIP`). It runs from `/` and holds nothing on the data partition open. One lock
(`/run/user/1000/lf-village/lock.d`, a holder that has gone is taken over) is shared by the
switch, the job's swap (which waits up to 10 min, then fails with `media/` untouched) and the
toolbox's `aside` and `back` (2 min). Its log: `/run/user/1000/lf-village/switch.log`.

On a day the job cannot push (failed or refused), the Go keeps the last programme and the job still
arms its village for today (the forecast's times, else the last push's). A restart of the Go
forgets the switches: the village stays as it is until the next 05:00 run (or a `back`). A switch by hand: `ssh … lkg@lkg.local bash /run/user/1000/lf-village/switch.sh day|night|now`.
`node tools/go.mjs status` says which version is in `media/`, what was armed and what is pending.

| The village | Where |
|---|---|
| Both versions on the Go | `/home/lkg/data/held/village/{day,night}/` |
| The switch, the day's plan, what was armed, its log, its lock | `/run/user/1000/lf-village/` (the Go's memory) |
| The armed switches | `systemctl --user list-timers 'lf-village-*'` (as `lkg`) |

| What goes wrong (village) | Outcome |
|---|---|
| The day version is missing or not finished | pushed with the night version all day; `leftOut` says so; nothing armed |
| A version's file does not match the manifest | failed at manifest; the Go unchanged |
| No sunrise or sunset anywhere | the night version plays all day; nothing armed |
| No user manager on the Go | pushed; nothing armed (logged); the version for the hour of the run plays all day |
| A switch's copy fails | `media/` unchanged (logged); the next switch tries again |
| A switch is cut short | the next switch (or `now`) finishes it, and the restart it owed |

## A forgotten quick look (`CLEAR_LOOK`, 4 Dec 2026)

`tools/look.mjs` puts a look in front of the day's show as `media/00-look*`. With `CLEAR_LOOK` on
(`lib/config.mjs`), the job takes a forgotten one off: at its swap (deleted right before the menu
restart, after the new show is in `media/`), and on a day the show is unchanged with one menu
restart of its own. It touches no other file (a hand-made `00a-…` stays). `false` gives back the
job as it was before: its scripts are then byte for byte the earlier ones (tested).

## What happens when something goes wrong

| What | Outcome | The Go |
|---|---|---|
| A loop maker is running, or another daily run | busy: nothing fetched | unchanged |
| No forecast after three tries, or a bad answer (wrong day, not °F, missing fields) | failed at fetch | unchanged |
| Unknown weather code, a number outside 10-99, low above high | refused | unchanged |
| The Go does not answer (three tries, 20 s apart) | failed at check, before rendering | unchanged |
| The render fails or runs over 45 min | failed at render | unchanged |
| The manifest does not match (clips, format, page, sizes, md5) | failed at manifest | unchanged |
| Not enough free space on the Go (the show plus 300 MB) | failed at space | unchanged |
| A copy breaks, or an md5 differs on the Go | failed at copy or verify; `.part` files left in `held/show-next/`, cleared next run | unchanged |
| The swap fails halfway | failed at swap; the old show is moved back | unchanged |
| The menu restart fails (twice, 15 s apart) | failed at restart; recorded, the next run only restarts | the new show is in `media/`, not yet playing |

## Tests

```sh
cd weather-show/daily && node --test
```

They use a fake forecast, a fake render, and a temporary folder standing in for the Go: the job's
real bash scripts run against that folder with bash on the Mac. Nothing renders, nothing goes to the
network, the Go is never contacted.

## Needs

Node 26 (`/opt/homebrew/bin/node`), the loop maker's own needs (Google Chrome, `ffmpeg` and `ffprobe`
in `/opt/homebrew/bin`, `living-frame`'s installed page server), and the key `~/.ssh/living_frame_go`
for `lkg@lkg.local` with the Go's host key in `~/.ssh/known_hosts`. The Go needs the go-player 0003
build (installed permanently on 1 Dec 2026) and `slideshow_duration=1`.
