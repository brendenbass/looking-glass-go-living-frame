> **Archive.** `NEXT-SESSION.md` exactly as it stood on 4 Dec 2026 (last changed in commit `c774e79`, 09:35 EST), moved here unchanged at 10:49 EST when that page was rewritten short. Newest blocks first; much of it is out of date. The current state is in `NEXT-SESSION.md`.

# Living frame: start here

**Also read `LESSONS.md`** (started 1 Dec 2026): how the Go, the clips, the live frame and Apple Home actually behave, and mistakes already made once. Add to it whenever something new is learned.

## Newest: 04 Dec 2026, 06:06 EST. The first 05:00 run with the speed changes: 643 s, with two findings

- **The 05:00 run on 4 Dec pushed `hi=82&lo=69&wx=partly` in 643 s** (before the changes: 1,116 s). The Go shows it.
- **The limited copy works under the scheduler:** 316.9 MB in 54 s, no fall-back.
- **The clip store re-used nothing at 05:00,** because Chrome had updated itself overnight and the store's key held Chrome's full version. **Fixed the same morning** (the key now ignores Chrome's patch number); a by-hand run at 08:15 proved it and refilled the store (530 s; the Go shows `hi=81&lo=69&wx=cloudy`). The next 05:00 run should re-use sleep and return.
- **The Home tile is served by the Go itself, installed permanently (04 Dec 2026, 09:33 EST):** `go-frame-home.service` on the Go runs the helper from `/var/lib/lkg/config/go-frame-home/` (settings partition; pairing there, never opened) with Node in the permanent layer. Tile name: **"Go Frame Direct"**. It came back by itself after a restart. Kit and steps: `homekit/go-frame/on-go/README.md`; updates with `push.sh`, no password. **The Mac's helper is uninstalled** (owner, 4 Dec 09:34); nothing for Apple Home runs on the Mac for the Go now. The owner confirmed the installed tile works after the restart, and the trial's folder on the data partition is deleted (owner's word). **Finished.** Untested: the Go's change into computer-display mode with the helper running. **Never run `show-code.sh`.**
- **Correction to the block below:** the scheduler does not always halve the speed. Encoding ran at full speed at 05:00; only filming was slow, and why is not known. The `ProcessType` fix was **not** prepared: its reason was partly wrong, and it would stop the job giving way when the owner is using the Mac.

## 03 Dec 2026, 18:16 EST. Speed review done; the four safe changes are on in the daily job

- **The speed review** (`PLAN-speed-review.md`, ranked list in `reports/speed-review/SUMMARY.md`) and the **Gaussian splat research** (`reports/Gaussian splats on the Go 2026-12-03.md`: no help for speed) are finished.
- **Group 1 is merged and switched on** (`PLAN-speed-group1.md`, owner: "Yes, do Group 1"): faster encoding, the clip store (`weather-show/daily/store/`), the limited copy, and re-use of files the Go already holds. Each is one switch in `SPEED` in `weather-show/daily/lib/config.mjs`. By hand: 524 s first day, 388 s new forecast, 72 s repeat (was 1,116 s).
- **Run D under the scheduler (17:59) pushed today's real show (79 / 64 / cloudy) correctly, in 890 s.** Two things to know:
  - **The scheduler runs the render at about half speed** (see `LESSONS.md`). The fix to try is `ProcessType` `Interactive` in the LaunchAgent's plist, then a reinstall by the owner. Not done.
  - **The limited copy has not run under the scheduler yet,** because the Go already held every file. The next 05:00 run with a new forecast is its first test; it falls back to plain ssh if it cannot connect. **Read that log.**
- **Waiting on the owner:** the `ProcessType` fix; Group 2 (the beam's width, the Mac's encoder chip with a ten-minute check on the Go); the quick-look command; the short state page and toolbox; the small splat look trial.
- The builder's worktree and branch are removed. Test clips for the Go check and the views comparison: `loops/out/speed-review/`.

## 03 Dec 2026, 13:18 EST. H.265 is the Go's format now; rain days show rain

- **Player 0005 is permanent** (owner, about 13:17; `install-permanent.sh` expects `6235bd95…`). H.265 clips are safe across restarts now.
- **The daily job renders H.265** (`--hevc`) and `rain` is in `ENABLED_WX`; only snow still stands in (as cloudy). 47 tests pass. **First H.265 run, started by hand at the owner's word, pushed at 14:22** (hi=77 lo=64 cloudy): render 901 s, copy 410.7 MB in 190 s, 1116 s in all; the Go draws 29 a second. The trial's show went to `held/show-prev/` (no marker, so the next run keeps it as `show-kept-*`).
- **Tidied 3 Dec 14:35 at the owner's word ("Delete them"):** on the Go, every old test clip and show in `held/` is deleted (about 5 GB, including the H.264 show, the H.265 trial show and the rain film); `held/` keeps only the player backups (`lkg-player.stock`, `-0002`, `-0003`), the menu settings backups, the install scripts and the daily job's `show-next/` and `show-prev/`. On the Mac the builder's worktree and branch are removed, and the videos in `loops/out/` deleted (their reports, logs and pictures kept), so older notes that point to those clips point to files that are gone.
- The H.265 clips' gallery thumbnails show (owner). Still unread: the player's log (needs the owner's password).

## 03 Dec 2026, 13:08 EST. Patch 0005 trial running: H.265 rain plays at full speed

- Frame check IDENTICAL for all seven clips. Trial player `6235bd95…` since 13:00:24 with the H.265 show and `07-rain.mp4` in `media/`; the H.264 show waits in `held/show-h264-trial/`.
- Rain drew 29.6 frames a second for its full 14 s (H.264: 24.5); every clip 28.3 to 29.7; nothing prepared; CmaFree touched 0 with no failure. Detail: `go-player/HANDOFF.md` "Patch 0005 trial".
- **Waiting on the owner:** their view of the rain, then either the H.264 show back or the permanent install of 0005 (owner, password; `install-permanent.sh` must first expect `6235bd95`), then the daily job on `--hevc` with `rain` enabled.
- **Before any restart of the Go or the 05:00 job:** H.265 clips out of `media/` unless 0005 is permanent.

## 03 Dec 2026, 13:00 EST. H.265 player patch 0005 built and reviewed; its trial on the Go is next

- **Patch 0005** (`6235bd95…`, 736,232 bytes): finished H.265 clips decoded in hardware through mode 4, like H.264. Container tests pass (re-run by the orchestrator, same sha). Loop maker `--hevc` (off by default, CRF 18 matches H.264 CRF 17). Detail: `go-player/HANDOFF.md` "Patch 0005", plan `PLAN-h265.md`.
- **The binary is in the builder's worktree** (`.claude/worktrees/agent-ae055a4fa6a7f15c4/go-player/out/lkg-player`); main's `go-player/out/` still holds 0004. On the Go: the H.265 show in `held/h265-show/`, rain in `held/h265-rain/`, the frame check in `held/h265-check/framecheck.sh` (needs the show stopped, about 9 min).
- **Next, with the owner:** show stopped, frame check, trial install of 0005, watch the H.265 show and rain, measure frames a second (H.264 rain: 24.5). Before any restart of the Go, take H.265 clips out of `media/` (the permanent player is 0004 and would prepare them). `install-permanent.sh` still expects 0004.
- **The screen switch is finished and permanent** (0004 since 11:33; the Go Frame tile in Apple Home works). Its session is archived.

## 03 Dec 2026, 11:56 EST. "Go Frame" works in Apple Home

- **The owner installed the helper (11:45) and paired it (11:47:55).** It runs as the LaunchAgent `com.livingframe.go-frame-home`.
- **The tile works.** A tap off and a tap on (11:56:26 and 11:56:30) were both confirmed by the Go, in 0.4 s and 0.2 s. Owner: "It worked".
- **The pairing folder** `~/Library/Application Support/living-frame/go-frame-home/` is secret: never open it.
- **Log:** `~/Library/Logs/living-frame/go-frame-home.log`.
- **The screen switch is finished.** Later, if wanted: scenes as the TV's inputs.

## 03 Dec 2026, 11:34 EST. The screen switch is permanent on the Go

- **The owner ran `install-permanent.sh` at about 11:33.** Checked at 11:34: the Go's permanent layer holds `edb7f2b5…` (0001 to 0004), `lkg-player.stock` is still `f3fdfabd…`, and the layer is read-only again. A restart of the Go now keeps the screen switch. The bullets about the trial copy and the permanent install below are done.
- **Still the owner's:** installing the Go Frame helper (`bash homekit/go-frame/install.sh`) and pairing it in Home (`show-code.sh`). The back-button choice was not answered; it stays as it is.

## 03 Dec 2026, 11:27 EST. Screen switch trial passed on the Go

- **Player patch 0004 (`edb7f2b5…`) passed its trial**, run with the owner at the Go from 10:51 to 11:27:
  - switches confirmed in 0.2 to 1.0 s;
  - ten fast cycles, with no player restart;
  - a 29½-minute dark ended by the owner's button press, the show coming back;
  - a menu restart while dark: lit about 2.6 s, then dark again by itself.
  Detail: `go-player/HANDOFF.md`, trial section.
- **The Go runs the trial copy until its next restart.** The permanent player is still 0003 (`ec0486b9…`), and a restart brings 0003 back.
- **Waiting on the owner:**
  - running the permanent install of 0004 with their password. The owner said "Yes, prepare it"; prepared 11:28. `held/install-permanent.sh` on the Go now expects `edb7f2b5…`, and all its checks pass. Command: `ssh -t -i ~/.ssh/living_frame_go lkg@lkg.local 'sudo bash /home/lkg/data/held/install-permanent.sh'`. Run it before any restart of the Go, because a restart brings 0003 back and the script then stops.
  - installing the Go Frame helper (`bash homekit/go-frame/install.sh`) and pairing it in Home (`show-code.sh`);
  - the back-button choice. Not answered; the default is to keep it as it is.
- **The weather session's patch 0005 (H.265) builds on 0004 unchanged.**

## 03 Dec 2026, 08:17 EST. The daily weather show is switched on; the Go is back on

- **The owner installed the daily job (about 07:54).** It runs every day at 05:00. A scheduled test run at 08:05 pushed today's show `hi=76&lo=64&wx=cloudy` (swapped 08:16:48, md5s matched). Detail: the 01 Dec 19:30 block below.
- **Rain and H.265 tests (08:57 to 10:28):** today's rain played on the Go at 24.5 frames a second (slow, slight judder); `media/07-rain.mp4` still plays after the show until the owner decides between lighter rain and keeping it. The Go's chip decodes H.265 in hardware, faster than H.264 (`reports/h265-decode-test-2026-12-03.md`); using it in the show needs a player change.
- **The owner pressed the Go's power button at about 07:58** (it had been off since 1 Dec 22:19). The screen-switch trial still waits for the owner's yes (block below).

## 01 Dec 2026, 22:20 EST. Screen switch built, not on the Go; the Go switched off for the night

- **Start with `HANDOFF-2026-12-01-screen-switch.md`.** Player patch 0004 (`edb7f2b5…`) and the "Go Frame" TV accessory for Apple Home are built, reviewed and committed. Neither is on the Go or installed on the Mac.
- **The Go was powered off at the owner's request (going to bed): `systemctl poweroff` at 22:19, and by 22:19:37 it no longer answered.** They press its power button in the morning. It comes back with the permanent 0003 player and today's show, screen on.
- **Waiting on the owner:**
  - a yes for the trial, with them at the Go;
  - a choice about the back button while dark. Default: keep it; the menu then shows lit, and starting the show again goes dark.
  - Installing the helper and pairing it in Home are theirs, after the trial.
- **New secret folder:** the Go Frame pairing, `~/Library/Application Support/living-frame/go-frame-home/`. Never open it. Never run `homekit/go-frame/install.sh` or `show-code.sh` for the owner.

## 01 Dec 2026, 19:30 EST. Weather looks on the Go; storm without the bolt chosen; daily job built, not switched on

- **Step 5 is built, reviewed and committed** (`a50b5ff` daily job, `8c67e22` looks). Detail: `PLAN-weather-show.md` step 5, `weather-show/HANDOFF.md` step 5 part A, `weather-show/daily/HANDOFF.md`.
- **The four preview films** (07 partly, 08 cloudy, 09 storm, 10 storm with bolt) were taken off the show on 1 Dec 21:51; they are in `held/wx5-looks/` on the Go.
- **The owner chose the storm without the bolt** (19:28, "Without the bolt"). **Partly and cloudy approved** (21:49, "Both look right"). The daily job now enables `clear`, `partly`, `cloudy` and `storm`; rain days show as storm, because today's `rain` makes clips of about 224 Mbit/s, too heavy for the Go. Rain needs redoing (fewer visible streaks, perhaps lit only in flashes like the storm's); snow is unmeasured.
- **The daily job's first real run worked (22:11):** today's show `hi=72&lo=60&wx=cloudy` rendered in 437 s, copied in 690 s, md5s matched on the Go, swapped in with one menu restart; a rerun said "unchanged" in 1 s. The hand-made show is in `held/show-prev/` (no `.made-by-daily` mark, so the next swap moves it to `held/show-kept-*`, never deleted). The four preview films are in `held/wx5-looks/`.
- **The daily job is switched on (3 Dec, ~07:54, by the owner):** LaunchAgent `com.livingframe.weather-daily`, every day at 05:00. The owner's first kickstart failed safely (the Go was still powered off from 1 Dec 22:19); after the owner pressed the Go's button, a kickstart at 08:04:57 pushed `hi=76&lo=64&wx=cloudy` (render 465 s, copy 234 s, md5s matched, swapped 08:16:48). No Local Network prompt appeared. The hand-made show is now in `held/show-kept-20261203-081645/` on the Go (never deleted); `held/show-prev/` holds the 1 Dec daily show. Logs: `weather-show/daily/logs/`. Remove: `bash weather-show/daily/uninstall.sh`.
- **The screen-off test passed (19:33):** with the HDMI signal off the display really goes dark (owner: "Photo 2 was definitely darker. the display was actually off"), and it comes back with the signal. Next for the screen: player patch 0004 and the "Go Frame" Television accessory in Apple Home (`reports/screen-off-and-home-2026-12-01.md`, recommended route). Not started.

## 01 Dec 2026, 15:44 EST. Double-wide is permanent

- **The owner ran `install-permanent.sh` at 15:44.** Checked: the Go's permanent layer now holds `ec0486b9…` (0001+0002+0003), `lkg-player.stock` is still `f3fdfabd…`, and the layer is read-only again. A restart of the Go now keeps the double-wide show.
- **The loop maker makes double-wide clips by default** with `--timeline` and `--interlaced`; `--no-wide` gives 1472. `held/show-1472-nobf/` on the Go is no longer needed as a restart fallback (kept; ask before deleting).

## 01 Dec 2026, 15:40 EST. The show is double-wide on the Go; the owner's permanent install is next

- **The owner chose double-wide** ("Jump clean, 73 better", 1 Dec 14:30). Feature 5 phase B is done, reviewed and committed: the loop maker has `--wide` (with `--timeline` or `--interlaced`) and `--wide-crf`, default 17; 1472-wide stays the default until the permanent install. The six-clip show was re-rendered double-wide at CRF 17 (434 MB) and plays on the Go with 0 wrong frames in each clip's busiest 2 s; one round 102.7 s. Detail: `go-player/HANDOFF.md` and `weather-show/HANDOFF.md`, phase B sections.
- **The player is still a trial copy** (`ec0486b9…` in `/home/lkg/bin`; the permanent layer holds `0e5ee2b9…`, 0001+0002). A restart of the Go brings 0002 back, which draws the wide clips wrongly. The 1472 show is in `held/show-1472-nobf/` with a swap command in `go-player/HANDOFF.md`.
- **The owner watched the double-wide show (15:43): "It feels nicer, so I say we stick with that."** Double-wide is the format from now on. Once the permanent install is done, make `--wide` the loop maker's default for Go clips (until then a wide clip after a restart would be drawn wrongly).
- **Waiting on the owner:** run the permanent install themselves with their password: `ssh -t -i ~/.ssh/living_frame_go lkg@lkg.local 'sudo bash /home/lkg/data/held/install-permanent.sh'` (the script now expects `ec0486b9…`; copy on the Go md5-checked; not run by anyone yet).
- **Not verified:** `--interlaced --wide` end to end (unit tests only).

## 01 Dec 2026, 14:25 EST. The decoder fault is fixed; a colour test waits for the owner

- **The owner's "ghosting / tearing" (their film of the cat's jump) was the Go's video chip mis-decoding B-frames.** Fixed in the loop maker (`-bf 0`); the show was re-rendered and decodes on the Go with 0 wrong frames. Detail: `LESSONS.md` and `PLAN-go-player-features.md`, "Correction, 01 Dec".
- **On the Go now:** the fixed six-clip show, then **07 = "72"** (today's 1472-wide format) and **08 = "73"** (double-wide, 2880, Feature 5), each twice; one round is about 159 s. The player is our build with patch 0003 (`ec0486b9…`), **not installed permanently**: a restart of the Go brings back the 0001+0002 build, which draws 08 wrongly. Ways back: `go-player/HANDOFF.md`, Feature 5.
- **Waiting on the owner:** is the jump clean now; does 73 look better than 72 (less colour fringing and ghosting, worst on the number and the cone)? Measured: 73 plays at 28.6 frames a second against 29.2 for today's clips; a CRF 20 version of 73 (in `held/f5-ab/` on the Go) matches 29.2. If 73 is worth it: phase B (loop maker option, re-render the show double-wide, permanent install after the owner's yes).
- Committed: the B-frame fix, patch 0003, notes. `go-player/install-permanent.sh` still expects the 0002 build.

## Newest: 01 Dec 2026, 12:33 EST. The reworked weather show is on the Go, waiting for the owner's eyes

- **Step 3 is finished, reviewed and committed (`323e95a`).** The six clips with the owner's changes are playing on the Go; the first version is in `/home/lkg/data/held/step3-v1/` there and in `loops/out/weather-show-step3-v1/` here. Builder's notes: `weather-show/HANDOFF.md`, section "2026-12-01 12:32 EST". Decisions: the end of `PLAN-weather-show.md`.
- **What the owner has not yet seen or judged:** the cat at the standard right spot with its front at the glass; the projector rising on the cat's left **after the cat has stepped away** (there is no room beside the sitting cat: cat and tail cover x -1.25 to 3.2 of a 7.45 cm shelf, and the puck is 2.6 cm across), showing only the loading light until the cat is through the wall; the glide and the cone opening inside `02-wake`.
- **Known, for the owner to judge:** for about 3 s the risen projector stands in front of the waiting cat's hind paws in the left-most views; the cat walks out from deep in the shelf (z -5.2), so it is less sharp there; about 4 s pass between the tap and the projector rising. If they want the projector up while the cat still sits beside it, the orchestrator's untested estimate is that a puck of about 1.8 cm would fit.
- **Checked by the orchestrator (Fable 5.2):** page tests 225 pass, loop maker 48, type-checks clean, cat bench 57 pass with motion figures unchanged; every changed line of the cat's motion code is switched on only by the show's own settings; the join sheet and the check sheet in views 0, 33 and 65 were looked at.
- **Next after the owner's verdict:** step 5, the daily forecast job (see `HANDOFF-2026-12-01-weather-show.md`, "Next, in order"). The live frame on the Mac is still stopped.

## Newest: 01 Dec 2026, 11:46 EST. Paused in the middle of the weather show

**Start with `HANDOFF-2026-12-01-weather-show.md`.** In short:
- The Go runs our own player build permanently (per-clip repeat; finished 1472-wide clips from the Mac with no black between them).
- The weather hologram and the cat's tap and shoulder repair are approved and committed.
- The six-clip show (step 3) was being reworked when the owner paused it: the cat must stay near the glass, and the projector rises beside it with a small loading light until the cat leaves. That work is **uncommitted**, and one test file fails until it is finished.
- The rules below still hold.

## Newest: 30 Nov 2026, late evening. The Go now runs OpenGlass and plays loops over Wi-Fi

Plan, progress log and flash-day checklist: `PLAN-standalone-loops.md`. The owner's own research: `reports/OpenGlass handoff from the owner 2026-11-30.md`. Code read of the firmware: `research_notes/OpenGlass code read 2026-11-30.md`.

- **State:** the Go has the new 64 GB card with OpenGlass 1.1.1 (the original card is in a bag; putting it back restores stock firmware). It is `lkg.local` on the home Wi-Fi. `ssh -i ~/.ssh/living_frame_go lkg@lkg.local` works without a password; the key and the owner's two new passwords were written to the card's permanent layer (`/media/root-ro`). **Not yet proven: that they survive a restart** (the Go has not been restarted since; restarting needs the owner's password). Auto Play is on; two test clips are in `/home/lkg/data/media/` (`01-cat-calm.mp4`, `02-cat-calm-hq.mp4`). The living frame on the Mac is stopped; Looking Glass Bridge was quit.
- **Still to do from flash day:** the restart test (does the key survive, does the Go play by itself at power-on); the living-frame test over the cable (short press, blue LED: does the Go still work as the Mac's display?); the quilt-format tests; then the screws.
- **DO NOT FORGET (owner, 30 Nov: "Let's save that for another time. but don't forget this."): two picture faults seen on the Go in the cat loop.**
  1. **The cat's shoulder tears during the paw wave**: a dark gap under the raised arm and thin cracks at the lower left of the body. Confirmed in the Mac's own rendered frames before any interlacing (a centre-view crop of `loops/out/cat-calm/cat-calm-h264_qs11x6a0.5625.mp4` at 3.0 s), so it is in the cat `ember`, not the firmware. The owner: "I have never seen it before ... When it was connected to my computer before, I never noticed it". Not yet checked against the live page mid-wave. The fix is to the cat's shape at the shoulder and needs the owner's word, because it changes the approved cat.
  2. **Something else, separate from the tear:** the owner also sees artifacting "almost like on the screen in front of the cat". Not explained. Candidates to test, in this order: the video's halved colour resolution after interlacing (compare against the full-colour still `cat-calm-interlaced-66v-1440x2560-frame0.png` shown on the Go); compression during motion; the Go's own colour handling. The owner's photo of the Go is in the session of 30 Nov.
- **Next work, both only plans so far (30 Nov, 22:40 EST):** `PLAN-weather-show.md` (sleeping cat, button, weather hologram) and `PLAN-clean-clip-changes.md` (separate clips with no black between them: **settled 1 Dec, quilt clips already do it, no player change needed**). The Go is showing the Stage 0 test (two copies of the cat quilt clip). Waiting on the owner's decisions 2 to 5 in `PLAN-weather-show.md`. **1 Dec, 07:40 EST:** `PLAN-go-player-features.md` plans a changed Go player (per-clip `"repeat"` in the sidecar, daily clip swap without a progress bar, SSH host keys kept across restarts); **done 1 Dec:** the changed player (per-clip `"repeat"`) and the SSH host keys are installed permanently on the Go by the owner (`go-player/`); not yet checked across a restart. The new `lkg` password works with `sudo`.
- The owner is short of usage: keep sessions small.

## Newest: 28 Nov 2026 at 13:00 EST

- **The wave was tuned again and restarted at 12:47** (launcher pid 17288; git `3efee48`). `kiosk/frame.config.json` now sets this installation to `waveMinSW=0.15` and `waveMinPx=10` (library defaults stay 0.28 and 16 px). The record gained a true jitter figure and "swings at half the threshold". In the first 13 minutes: 184 raised arms, 23 counted as waves, 4 answered late, no open-hand hello; the running median jitter reads 2.2 px (it includes waving episodes, so the camera's own jitter is lower). By the builder's recipe (floor about 6.5 times the jitter) 10 px is on the low side if the jitter really is near 2 px, so false waves are possible: **ask the owner whether it now waves too readily or still misses**, and read a held-still raise's `last.jitterPx` before moving the numbers again.
- **Lively works from the owner's Home app:** the level read `high` at 12:48 and survived the restart. Their view of the tile's look is not yet reported.
- **The model-upgrade research is done; nothing was changed** (the owner: "do some research ... But don't do anything yet"). Report: `reports/Living frame model upgrades.md` ("Fix the plumbing before swapping models"); notes: `research_notes/Living frame model upgrades/`. Its ranked list, in short: (1) gate and budget the vision models; (2) rework the wave test (rhythm, and pixel change around the wrist); (3) MediaPipe in a Worker on the CPU; (4) replace YAMNet with CED-Tiny or EfficientAT; (5) crop around wrists and heads before the hand and face models; (6) check the Cerebras tier and add a fallback host; (7) the radar sensor; (8) local phrase listening; (9) a native helper on the Neural Engine only if the Worker is not enough; then multi-person pose and local picture descriptions. Not worth doing: bigger pose models, cloud speech-to-text, cloud picture descriptions, a WebNN rewrite, a local language model beside the hologram. Three free measurements come first: perception off against on with the lid shut, CPU against GPU setting with someone in view, real wrist jitter at three distances. **The owner has not yet said which of these to do.**
- The report was written from the 12:33 state and quotes the wave thresholds as 0.28 and 16 px; this installation has run 0.15 and 10 px since 12:47.

## 28 Nov 2026 at 12:40 EST. The activity plan is LIVE

- The owner, 12:32: "For what you've already done, yes, please rebuild and restart the frame." Done at 12:33 (`./frame stop`, `./frame build`, `./frame start --detach`): **launcher pid 14468, ready 22 seconds after the start, with the lid shut and on battery** (72 %). AI mode is off again, as at every start. Spend unchanged by the restart (12 requests, $0.0048 today).
- Live and checked: `Activity: moderate`; the HomeKit service says "AI Mode and Lively follow the director" and is still paired with 2 Home apps; `./frame status` prints a Waves line; with one person in view the hologram read 59.6 frames a second right after the start (vision 442 ms of every second; it was 43 to 50 earlier in the day, so this needs watching, not trusting).
- The battery sentences have now been seen for real: "You can close the laptop now. It is on battery: about 3 h 41 min left."
- **First real wave numbers (owner waving at the G100 from about 2.3 m, shoulders about 60 px, 12:34 to 12:36):** 18 raised arms, 1 counted. The near misses read swing 0.17, 0.18, 0.23, 0.24, 0.24 of the 0.28 needed, one "1 swing of 2" at 0.40, and short raises. No open-hand hello was seen (the hand is probably too small for the hand model at that distance). **So the owner's natural wave is about 0.17 to 0.24 shoulder widths (7 to 10 cm) and the 0.28 threshold is still too high for them.** The pixel floor (16 px) is about the same as 0.28 at that distance, so both have to come down, and the shoulder-width threshold is not yet a page setting (only `waveMinPx` is). Not yet measured: the camera's jitter on a still raised hand, which says how low is safe. Asked of the owner at 12:40.
- **Research in progress, no changes to be made** (owner: "do some research in terms of upgrading what's worth doing in terms of like the models ... But don't do anything yet"): four researchers on vision models, audio and speech, language models, and where to run the models. Notes go to `research_notes/Living frame model upgrades/`, the report to `reports/Living frame model upgrades.md`.
- Not yet reported by the owner: how the Lively control looks in the Home app, and what the three levels feel like.

## 28 Nov 2026 at 12:23 EST. Built and committed, not yet live (superseded by the block above)

**The activity plan (`PLAN-activity.md`) is built, reviewed and committed (git `41c1ca6`, `aa9ebee`). The running frame (started 11:00, launcher pid 93333) still runs the old code.** To make it live, with the owner's word: `./frame stop`, `./frame build`, start (Dock icon or `./frame start --detach`). The page needs the rebuild for the wave; the director and the HomeKit service only need the restart. A restart switches AI mode off.

- **The wave** (`perception/`, `living-frame/`): swing 0.28 shoulder widths (was 0.40), two reversals (was three), a 16 px floor set for 2 px of jitter and tunable without a rebuild (`./frame start --page "waveMinPx=24"`); a raised open hand is answered like a wave; a wave during a walk or a beat is held up to 6 s; each raised arm leaves a numbers-only record that `./frame status` prints as a "Waves" line. Tests: perception 168, living-frame 159 (re-run by the orchestrator).
  - Simulated only: smallest wave caught on the G100 goes from 17 cm to about 10 to 12 cm at 2 to 3 m. **The first thing to do once it is live:** have the owner hold a raised hand still at their usual distance and read the Waves line; the swing it reports is the camera's real jitter, and the floor goes a little above it.
- **Company behaviour and the level** (`director/`, `shared/`, `kiosk/`): with someone around the cat does unprompted things on the level's rhythm, tapering when nobody engages, never quieter than alone; `./frame activity [low|moderate|high]`; kept in `director/data/activity.json`. Alone behaviour is identical to before (recorded baseline in `director/test/fixtures/`). Tests: director 231, kiosk 216.
- **Apple Home** (`homekit/`): a "Lively" control (fan-type slider: off low, 50 % moderate, 100 % high). Fallback if it sits badly in the owner's Home app: `LIVELY_SHOWN_AS = "switch"` in `homekit/src/rows.ts`. Tests: homekit 74. **Only the owner's Home app can show** how the tile looks beside the four switches, whether the slider stops at three places, and whether the phones pick the new control up by themselves after the restart.
- While testing, the builder advertised a made-up accessory "Living Frame Test" on the home network for about 37 seconds (never paired, stopped). If it shows in the Home app's add-accessory list, it is stale and harmless.
- Every number in the level table is a starting value for the owner's eyes.

### Questions the owner asked while the build ran (28 Nov, 11:50 to 12:30), and what they were told

Nothing below is planned or started; it is here so the next session does not research it again.

- **A radar sensor.** Recommended: Everything Presence Lite ($38, in stock on the maker's shop on 28 Nov) or the Apollo MTR-1 (about $37 to $40): both are an LD2450 radar on ESPHome that reports each person's position about ten times a second, readable on the home network without a hub. Not the Aqara FP400 (only "someone is there" leaves Aqara's app), not the Everything Presence One (no positions); the Pro ($90) only if the radar must replace the camera entirely (it also sees a motionless person). A radar cannot see a wave or a face and is no microphone, so the sensible design is radar always on, camera and vision models woken when someone is near. It needs USB power from a charger (the Go has one USB-C port, taken by the Mac) and 2.4 GHz Wi-Fi. Unconfirmed: whether the stock firmware can be read without Home Assistant as shipped. The earlier research is in `reports/Looking Glass Go reactive characters.md`, section "A $40 radar knows where viewers stand".
- **The Go in another room, driven wirelessly.** Not as a wireless display: the hologram needs every pixel exact, and wireless video links compress and rescale. The Go's Wi-Fi (Standalone Mode) plays saved holograms, not a live page. What would work: a small Mac beside the Go running the frame (the launcher is macOS-only as built), or a long optical video cable (untested with the Go).
- **Are the models current.** In use: Google MediaPipe 1.2.3 with Pose Landmarker "lite", Gesture Recognizer and Face Landmarker (all version 1, about 2021 to 2023), YAMNet for sounds (2019), Chrome's on-device speech recogniser wired in but off, and Cerebras `gpt-oss-120b` for AI mode. The orchestrator's view: the models are older but adequate; the real cost is that vision runs inside Chrome on the thread and GPU that draw the hologram (43 frames a second with a person in view). The upgrade worth planning is moving perception out of the page (a Worker first; or a small native helper on Apple's own Vision, SoundAnalysis and SpeechAnalyzer frameworks, which run on the Neural Engine). Cloud speech-to-text (AssemblyAI about $0.15 to $0.45 an hour of audio) was advised against for a silent cat: an always-open microphone to a company, at many times today's $0.25 a day cap. A local language model was advised against on a 16 GB fanless Air that is also drawing the hologram.

## State on 28 Nov 2026 at 11:30 EST

- **A plan waits for the owner's go-ahead: `PLAN-activity.md`** (project root). They asked for a cat that does more when someone is there, an activity level (low, moderate, high) in Apple Home, and a wave that is easier to trigger. Found while planning: the director does the opposite today (unprompted moves are switched off whenever someone is around, and the same kind of answer is allowed once in 12 minutes), and the wave needs three 16 cm swings of the wrist in 1.6 s. Nothing is built.
- **The frame was restarted by the owner at 11:00** (launcher pid 93333), on the Aqara pair, so the six fixes and the battery change are all live now, the Apple Home fix included.
- **AI mode has now produced a real reply:** on at the time of reading (11:27), 2 requests today, $0.0008; the director's log has `beat {"source":"model","inReplyTo":"gesture","actions":["idle","paw_wave"]}` at 11:19:42. Only the owner switches it on or off.
- **Frame rate with a person in view on the G100, nothing else heavy running: 43 frames a second** (11:27; vision models 827 ms of every second; camera read at 13 frames a second). So the dip seen at 10:28 was not only the builder's load. The plan for this is `living-frame/PLAN-framerate.md`; it is the next job worth doing after or beside the activity plan.

## State on 28 Nov 2026 at 10:38 EST

- **The frame** runs since 10:06 (launcher pid 69015), started by the owner through the Dock icon's "Switch to Laptop"; laptop camera and microphone, `ember`, AI mode off, 0 requests and $0 today.
- **The owner has now done, from the Dock icon:** a start (09:29), a switch to the Aqara pair (10:05: "You can close the laptop now" after 24 s, camera working, so the Local Network permission is in order), a switch back (10:06), and **a lid-shut test on battery (10:17, 17 seconds, the cat stayed on the Go)**.
- **Six fixes from the review: built (Opus 5.5) and reviewed by the orchestrator, 10:27.** Plan `kiosk/PLAN-review-fixes.md`. Off always reaches the director (`homekit/src/directorLink.ts`); unknown power blocks the lid message and `./frame ready` takes its own fresh power reading; the lid message notices a page that is on the laptop's inputs while Aqara is chosen; a control lock left by a dead command is recovered; a failed Dock app update keeps the old app; the wait for the camera counts from Chrome's latest launch. Orchestrator re-ran: kiosk 205 pass, homekit 54 pass and type-check clean; every changed line read.
- **Lid shut on battery: built (same builder) and reviewed, 10:38.** Plan `kiosk/PLAN-battery.md`. On battery the Dock app now says "You can close the laptop now. It is on battery: about 2 h 20 min left." when the Mac's `SleepDisabled` is on (here: the owner's Amphetamine) and the battery is above 10 %; it blocks at 10 % or below, and blocks with the way out when the Mac would sleep. The launcher only reads the setting. Kiosk tests 210 pass (re-run by the orchestrator); `pmset` is still only run to read.
- **What takes effect when:** the Dock app's messages and `./frame ready`, `status`, `doctor` are live now. The Apple Home fix and the launcher's battery polling and log lines take effect at the frame's **next start**. The Dock app itself did not change, so no reinstall is needed.
- **Never run for real:** any of the battery sentences on an unplugged Mac (they come from tests), the 20-second battery poll, a lid-shut run on battery longer than 17 seconds. Battery life is an estimate (23 W measured during the test, about 64 Wh in the battery, so roughly two and a half hours).
- **AI mode** was switched on by the owner at 10:27:23 and off at 10:29:04. No request was made in between: the director's repeat limits held back the only events that came (a lingering and a speech sound, both answered by the rules a minute earlier). So the paid path has still never produced a reply.
- **Frame rate with a person in view depends on what else the Mac is doing.** 10:01, person in view, nothing else heavy: 60 frames a second (vision models 497 ms of every second). 10:28, person in view while a builder ran test suites and Safari played video: 32 to 42 (models 915 ms of every second, each run twice as slow). 10:38, nobody in view: 60. With the lid shut as an appliance nothing else runs, but this has not been measured with the G100 and a person.
- **The project is under git since 28 Nov 2026, 10:42** (the owner: "Yes, set up git"). Local only: one branch `main`, no remote, nothing pushed. First commit `81002c4`, 387 files, 6.5 MB. The root `.gitignore` keeps out the Cerebras key, the camera file, the Apple Home pairing data, logs and run state, Chrome's profile, `node_modules`, builds, generated captures, `backups/` and `liteforms-web/` (its own repository). Before that commit the staged files were scanned for key-shaped, password-shaped and HomeKit-code-shaped strings: only made-up test values, and no overlap with the real camera file (count only). **From now on:** commit when the owner asks or at the end of a reviewed job, never push anywhere without being asked, and before any commit make sure nothing from the list above is staged. This is a history on the same disk, not a backup against losing the Mac.
- **Offered to the owner, not started:** the battery level and a low-battery warning in Apple Home; the cat going to sleep before the battery is flat; a lighter drawing mode on battery; a longer lid-shut run on battery.

## State as checked on 28 Nov 2026 at 10:02 EST (Claude Fable 5.2, back as orchestrator)

This block is older than the list above and newer than everything below it. Two sections below were written at 09:23 and 08:55 by the other AI's session and are out of date where they disagree with this table.

| What | State at 10:02 | How it was checked |
|---|---|---|
| Running frame | Started 09:29 **from the Dock icon** ("Start with Laptop"), launcher pid 54675. Laptop camera and microphone, so the lid must stay open; the Aqara relay is off for this run. Hologram 60 frames a second, full screen, in front. | `./frame status`, `./frame ready`, `kiosk/logs/dock-app.log` |
| Cat on the Go | `ember`, the approved cat (the page built at 09:27, served from `living-frame/dist`). `ember-2` was on the Go from 08:56 to 09:27 through `Preview-Ember-2.command`; the owner's verdict on it is not recorded anywhere. | status, `kiosk/logs/frame.log` |
| Installed Dock app | Built 28 Nov 09:27, with the camera and microphone picker. The text below that calls it "the 27 November build" is stale; the stop, build and install it asks for were done at 09:27. | `./frame dock-app status` |
| Frame rate with a person in view | Measured for the first time: one person, laptop camera at 28 frames a second, pose, gesture and face models all running (497 ms of every second): the hologram held 60, one frame in 20 at 27 ms or more, slowest 36 ms. Not yet measured with the G100. | "Camera reading" line of `./frame status` |
| `ember-2`, pass D | In the source. Type-check clean; bench 57 pass, 0 warn, 0 fail; worst pop 6.71 (7.90 after pass C). `ember`'s 13 files match their checksums. Code read and recording looked at by the orchestrator at 10:07 (see the review below). | re-run at 10:01 |
| Launcher tests | `node --test` in `kiosk/`: 196 pass, 0 fail (the other session could not run the ones that open a local port). Picker code read at 10:07 (see the review below). | re-run at 10:02 |
| Money | 0 requests, $0 today. AI mode off. | `director/data/usage.json` |
| Never yet done | A start with the **Aqara** pair from the Dock icon (the lid-shut path; expect macOS's Local Network question), a switch between the pairs, hearing the close-the-lid chime. | Dock app log |

Seen in the Dock app's log for the 09:29 start, worth a look: Chrome had to be relaunched twice (it opened as a plain window because another full-screen window was showing on the Go), the hologram took about 43 s, and the app's first verdict at 48.5 s was "no fresh report of a working built-in camera", although camera and microphone read "running" by 09:35. The wait for the camera probably ran out while the hologram was still coming up.

A review of the whole project by the other AI is in `reports/HOLO-FRAME-PROJECT-REVIEW-2026-11-28.md` (41 findings, 9 shelf experiments). Its own first priorities: the close-the-lid message can say yes when power is unknown or stale, or when the page is on other inputs than the chosen pair (findings 05, 14, 33); two quick taps in Apple Home can leave paid AI on after an "off" (10); a healthy Camera tile can hide a failed vision model (06). None of these is fixed.

### The orchestrator's review of the other AI's work (28 Nov 2026, 10:07)

**The owner's verdict on the recording (10:04): "I really can't see much of a difference in terms of Ember 2 versus Ember 1."** The orchestrator cut the recording into frames and agrees: in the five things it shows (idle, paw wave, walk, float, wall hop) the two cats look almost the same. Why: the polish was held to a few percent everywhere (overshoot 3 to 6 %, squash 2.5 to 3.5 %, shoulder blades 0.2 cm on a 7 cm cat), and the only plainly new things, the idle moments of pass C, are not in the recording and were made rare on purpose. They can be seen in stills at `character-lab/captures/ember-2/idle-moments.png`. **`ember` stays the default.** No further polish passes of this kind; if the owner wants motion that reads as different, it needs bolder changes judged by eye on the Go, a few at a time.

**Pass D's code (read in full: 79 added lines in `acting.ts` and `brain.ts`, against the frozen pass C copy):** sound. A compression of about 3 % added through the existing squash channel for the float and the hops, paddling fore paws, a softer hand-over of carried paws, and a fix so an interrupted peek finishes its way back. The spring rate it sets on the squash channel is reset every update (`bank.rate.fill(1)`), so nothing leaks into other actions. Bench 57 pass, worst pop 6.71.

**The camera and microphone picker (read: `kiosk/lib/source.mjs`, the start, stop and source commands in `kiosk/frame.mjs`, all of `kiosk/lib/ready.mjs`'s checks, and every command `kiosk/dock/LivingFrame.js` can run):** sound, and working on this Mac since 09:29. The Dock app runs only `./frame ready --json`, `./frame source --json`, `./frame source laptop|aqara` and `./frame stop`. Kiosk tests 196 pass.

**Findings of the report confirmed by reading the code** (not by a test run):
- 10, money: `homekit/src/directorLink.ts`, `setAiMode` answers "done" at once when the request equals the last *confirmed* state. Off confirmed, On sent and not yet confirmed, then Off: nothing is sent, and AI ends up on. The window is the few milliseconds of a local round trip, and the daily caps still hold, but Off must mean off.
- 05, the lid: in `ready.mjs`, `powerCheck` returns a problem without `blocks` when the power state cannot be read, so the verdict is "ready" and the headline, with its chime, is "You can close the laptop now." while the detail says to make sure it is plugged in. This was in the Dock app as first built on 27 Nov, not something the picker added.
- 14, the lid: with the Aqara pair chosen, `cameraCheck` never compares the page's own `cameraSource` and `micSource` with the chosen pair.
- 04: `withFrameControl` in `frame.mjs` uses a lock file with no recovery, so a control command that dies leaves every later start, stop and switch refused until the file is removed by hand.
- 16: a switch stops the frame, saves the choice, then starts; a failed start leaves the frame stopped.
- 02: `installDockApp` removes the old app and then renames the new one into place; a failure between the two leaves no app.
- **New, from this morning's Dock log, not in the report:** the wait for the camera (`cameraGraceMs`, 45 s) counts from the start of the frame, not from when Chrome is up. At 09:29 Chrome needed two relaunches, the hologram came at about 43 s, and at 48.5 s the app reported "no fresh report of a working built-in camera" for a camera that was fine.

Not checked by the orchestrator: findings 06 to 09, 11 to 13, 15, 17 onward. They read as plausible; most are rare edge cases or shelf experiments.

**Done:** the owner said "Yes, do that" at 10:09; one Opus 5.5 builder made the six fixes with a test each (findings 10, 05 with 33, 14, 04, 02, and the camera wait), reviewed at 10:27. See the list at the top of this file. Finding 16 (a failed switch leaves the frame stopped) and everything else in the report are parked.

### Lid shut on battery: what was found (28 Nov 2026, 10:20), and the one test still needed

The owner, 10:09: "see if there's a way I can have this work while the Looking Glass Go is plugged into my laptop and the laptop is not plugged into power. It would be nice to not have to put a power cord to my laptop and just have it run off the laptop's battery while closed."

- **The official rule:** macOS keeps running with the lid shut and an outside display only on power (Apple's closed-display requirements, as quoted on Apple's community pages and by Macworld; Apple's own article could not be found any more). That is why `./frame ready` says "plug in the power adapter" on battery.
- **This Mac is already set to ignore the lid.** `pmset -g` shows `SleepDisabled 1`, the system-wide switch that stops sleep even when the lid closes. The cause is Amphetamine: it is running a session (awake 26 hours at the time of reading) with its setting "Allow Closed-Display Sleep" off, and it does not end a session on low battery. So on battery with the lid shut the Mac should stay awake today, for as long as that Amphetamine session lasts. Nobody has tried it.
- **Not known, and reports on the web disagree:** whether the picture on the Go stays lit in that state on an Apple silicon Mac, or goes dark while the Mac stays awake. Only a test on this Mac settles it: frame running, pull the power cord, shut the lid, watch the Go for a minute.
- **How long it would last:** the battery holds about 64 Wh (15-inch Air, 98 % health, 51 cycles). The Mac drew 33 to 38 W at 10:12 with the lid open, the frame running on the laptop camera, Safari playing video and a builder at work; the Go is fed from the same port. With the lid shut and nothing else running, the orchestrator's guess is 20 to 28 W, so **two to three hours a charge**, not a day. This must be measured, not trusted (the reading is `SystemLoad` in `ioreg -rn AppleSmartBattery`, in milliwatts).
- **If the test works, the software work is small:** `./frame ready` would accept battery when `SleepDisabled` is on (the launcher already reads it in `lib/power.mjs`), say roughly how long the charge will last, and warn or put the cat to sleep before the battery runs flat. A lighter drawing mode on battery (fewer views, a slower frame rate, slower camera reading) could stretch the time. Not started; it waits for the test.
- **Without closing the lid at all:** with the lid left open a finger's width and its screen dimmed, none of this applies and the frame runs on battery as it is today.
- **Care:** with `SleepDisabled` on, the Mac also stays awake shut in a bag. That is Amphetamine's doing and the owner's choice; the launcher must never switch it on by itself (it needs the owner's password, and it is a system setting).

## Camera and microphone picker (2026-11-28, 09:23 EST)

- The Dock app now offers the **Laptop** or **Aqara G100** camera and microphone pair at startup. Reopen it while the frame is running to see the source and switch to the other pair. The launcher saves your selection, keeps the active build and cat during later switches, and restarts briefly when you switch. Laptop mode requires an open lid.
- The source picker, page build and signed app passed checks in scratch. The frame that started at 08:56 with `cat=ember-2` still owns port 5180. The installed app is the 27 November build. From macOS Terminal, with the project open and during a planned stop, run `./frame stop && ./frame build && ./frame dock-app install`. Then open the same Dock icon and verify both input pairs. See `kiosk/HANDOFF.md` and `kiosk/README.md`.

## Pass D (2026-11-28 EST)

- The recovered session saved a Pass C snapshot and a review harness. It made no production animation changes for Pass D.
- The owner now wants GPT-6.2 Astra to plan and GPT-6.2 Sol to execute. Use `character-lab/entries/ember-2/PLAN-pass-D.md` as the working plan for Pass D.
- Pass D is scoped to `ember-2`. The approved `ember` remains the default, and the live frame configuration was left alone.
- The type check, 16 lab unit tests, and all 57 canonical bench checks passed, with zero bench warnings or failures. At 240 Hz, the largest frame-to-frame change in joint angular velocity fell from 7.90 to 6.71 rad/s. Sixteen grounded actions and 180 seconds of ordinary idle per mood matched the frozen Pass C version across all five moods.
- Pass D polishes the float and wall hop. All 148 stress cases passed across 60 and 120 Hz and cat heights of 5 and 7 cm. At a cat height of 5 cm, a held peek interrupted mid-action now completes its visible return, adding about 1.05 seconds before rest. An interruption at mid-rise can still be visible.
- A scratch production build loaded `ember` by default and `ember-2` at `?cat=ember-2`. All approved `ember` entry checksums matched.
- The 27.2-second side-by-side recording is `character-lab/captures/compare-ember-vs-ember-2/ember-vs-ember-2.mp4`. Float starts at 0:11.5, the exit at 0:15.7, and the return at 0:21.7. The owner's comparison on the Go is still pending.
- **Preview on the Go (28 Nov, 08:55 EST).** Double-click `Preview-Ember-2.command` at the project root from Finder with the Mac unlocked. It builds and checks a fresh production bundle before stopping the current frame, then starts `cat=ember-2` for this run and prints readiness, frame status and daily director usage. Check for `cat ember-2` and an active hologram. Director usage was 0 requests and $0 estimated before and after the scratch build. The existing launcher (PID 71976) was listening at port 5180. The work session could see the listener, but the sandbox blocked local socket access, so playback on the Go was not switched. A later normal start uses the production build with `ember` as the default.

## Earlier handoff (27–28 Nov 2026)

Claude Fable 5.2 wrote the handoff below on 27 Nov 2026 at 23:25 for an account switch and updated it on 28 Nov. `HANDOFF.md` has the longer history and measurements.

## Since this file was first written (28 Nov 2026, 00:09)

The owner's instructions for the session that followed (27 Nov, 23:33 and 23:44): "Continue working. Read and complete NEXT-SESSION.md in the project folder first. After you have finished everything already in there, consider planning refinements and polishing to the animations of the cat." Then, shown the plans: "Do whatever you think is best. Just keep working until you complete all your tasks. Do your best."

**1. The Dock icon is built, reviewed and installed.** Plan: `kiosk/PLAN-dock-app.md`. Owner's guide: `kiosk/README.md`, section "The Dock icon". Builder's notes: `kiosk/HANDOFF.md`.
- `~/Applications/Living Frame.app`, icon is the cat. **The owner still has to drag it to the Dock** (nobody else changes the Dock).
- A click: starts the frame if it is stopped, shows one progress line, then "You can close the laptop now." (gives up by itself after 20 s). If the frame is already running it says how it is doing and offers Stop the Frame or OK.
- New commands: `./frame ready` (can the lid be shut: exit 0 yes, 2 starting, 3 blocked, 4 stopped; `--json`, `--wait <s>`) and `./frame dock-app install | uninstall | status`. Install and uninstall refuse while the frame runs (see the next point).
- Reviewed by the orchestrator at 00:08: `node --test` in `kiosk/` 183 pass (148 before; no pattern needed any more); the applet's code read in full (`kiosk/dock/LivingFrame.js`); the log-masking change read (`kiosk/lib/redact.mjs`). **A real start from the installed app was tested** against a throwaway second instance (own folder, port 5197, no Chrome, director, HomeKit or camera): the app started the launcher, the launcher outlived the app, and its own stop ended it. The owner's frame was not touched.
- **Not yet done by anyone: a real start of the owner's frame from the icon.** The first time, macOS will very likely ask whether "Living Frame" may find devices on the local network; the owner must choose Allow, or the camera and Apple Home will not connect (System Settings, Privacy & Security, Local Network).
- Also fixed in the same pass: the log's over-eager password masking, the false test failure, one status sentence, the README's Camera and Microphone names. The masking fix takes effect at the next start of the frame.

**2. Installing the app cut the camera for about nine minutes. It came back by itself.** When the app landed in `~/Applications` (23:57:35), macOS rebuilt its network rules and began dropping the camera relay's connections to the G100 (system log: "reason: NECP"; the relay saw "no route to host"). From 23:57:37 to about 00:06:07 the frame had no camera or microphone; the hologram, director and Apple Home were unaffected. At 00:06:05 a connection test by the orchestrator from the Claude app's shell was dropped the same way; the system log shows macOS re-reading its app list in the same second, and from then on connections worked and the relay reconnected by itself. Whether that test caused the recovery is not known. The launcher had switched to the 360p stream (`ch3`) after the failures and goes back to `ch2` by itself 10 minutes later. Lesson: installing or removing an app on this Mac can cut the frame's camera for minutes; do it only while the frame is stopped.

**3. The cat's motion is being polished, in a copy.** Plan and progress log: `character-lab/entries/ember/PLAN-animation-polish.md`. Work happens in `character-lab/entries/ember-2/`; `ember` stays as the owner approved it and stays the default until they compare the two on the Go (`./frame start --page "cat=ember-2"`). The owner left the plan's three choices to the orchestrator: no mouth; a Fable 5.2 worker for passes A, C and D and Opus 5.5 for pass B; all four passes, each reviewed before the next. Read the plan's progress log and `entries/ember-2/HANDOFF.md` for where it stands. As of 28 Nov, 02:09, when the session stopped because the owner's usage limit was reached:
- **Pass A (timing and poses): built and reviewed, 00:44.** Gestures have their own silhouettes, quicker moves with a small overshoot and longer holds, eyes that jump and rest, a blink on big head turns, a way of holding the gaze per mood.
- **Pass B (the walk): built and reviewed, 02:07.** A real four-beat walk with even footfalls, shoulder blades, a steady head, a trailing tail, a gait per mood (walk, stalk, trot, heavy), sitting down in stages. The old kink in the walk is gone (worst pop 9.12 to 7.90, and that one is in a hop).
- **Pass C (idle life): built and reviewed, 07:46** (the owner said "Continue work that was not done" at 05:40). Eight new idle moments that take turns with the old six (grooming, a weight shift, a tail-tip watch with a bat, a foreleg stretch, kneading before the curl, an ear turn, and a drifting mote of light the cat watches and sometimes bats), with longer quiet between moments than before. The big moments were then made rare on purpose so that no mood moves more in total than it did (grooming about once in 48 minutes when calm). New file `entries/ember-2/idle.ts`; the mote has one off switch (`MOTE`).
- **Pass D (float and wall hop): started 07:48**, Fable 5.2 worker. If this file is being read after a sudden stop, look at the top of `entries/ember-2/HANDOFF.md` for a "Pass D" section and run the bench check before trusting the code.
- **Still owed to the owner after the passes:** the side-by-side comparison of `ember` and `ember-2` (still sheets exist in `character-lab/captures/compare-ember-vs-ember-2/`; the short recording the plan promised is not made), and the root `HANDOFF.md` log has no entry yet for this session (this file and the plan's progress log are current).
- The bench on `ember-2` at 07:46: 57 pass, 0 warn, 0 fail. `ember` is untouched (all 13 files match the checksums taken before the polish began).
- **To see `ember-2` on the Go** the scene has to be rebuilt and the frame restarted: `./frame stop`, `./frame build`, `./frame start --detach --page "cat=ember-2"`. Not done; the page built at 23:29 on 27 Nov does not contain `ember-2`. A restart is announced to the owner first.

## The task this file was written for (owner's words, 27 Nov, about 23:22). Done; see point 1 above

"the next task will to be to create a app icon I can put in my mac dock so that I can start up living frame just by clicking the icon in my dock. So, the idea is I click the icon in the dock, and then once it says I can close my laptop, I can and everything works."

## How the owner wants the work done

- **Roles.** Fable 5.2 (the main session) plans, reviews, advises and orchestrates. Opus 5.5 builds: every builder is an `Agent` call with `model: "opus"`. The one exception is the cat's own look and motion, which may be built on Fable.
- **Plan first.** Before a builder starts, the main session writes a plan in the project (tonight's are `kiosk/PLAN-pointer.md`, `homekit/PLAN-tiles.md`, `living-frame/PLAN-framerate.md`), shows the owner the short version, and the brief points at the plan. Skip it only for a small, obvious job, and say so.
- **Every builder leaves a handoff** (`HANDOFF.md` in the folder it worked in) and reports to the orchestrator, who re-runs the tests and reads the code before telling the owner anything.
- **Fewer controls first.** The owner cut the first Apple Home proposal down hard. Offer the small version.
- **Read the clock.** Use `date` for any time written into a file. Several times tonight were guessed and had to be corrected.

## Rules that must not be broken

- **Money.** `director/.env.local` holds the owner's real Cerebras key. Never open, read, print or copy it. Never run `npm run start:live` or `npm run bench` in `director/`. AI mode is switched on only by the owner, from Apple Home; builders and the orchestrator test it only against the fake model. Before and after any start, read `director/data/usage.json` (0 requests, $0 today so far). Caps: 300 requests and $0.25 a day.
- **Camera password.** `kiosk/camera.local.env` holds the G100's user name and password. Never open, read or print it. Checking it means counting lines only, for example `grep -c 'USERNAME:PASSWORD' kiosk/camera.local.env` (0 means filled in). Never write the credentials, or any part of them, anywhere.
- **Apple Home.** `homekit/.persist/` holds the pairing keys and the setup code. Never open it, never print a setup code, and do not run `./frame homekit` yourself (the owner runs it).
- **Processes.** Never kill by name. Stop only what you started. The owner's frame is stopped and started with `./frame stop` and `./frame start --detach`, and a restart is announced to the owner first.
- **The pointer.** Do not move the mouse pointer by script while the owner is at the Mac (a trial tonight fought their hand).
- **Privacy.** The owner's email and personal details never go to outside services.

## What is running right now

Started 23:29:12 with `./frame start --detach` (launcher pid 71976 at the time of writing; pids change at every start). `./frame status` gives the truth at any moment.

- **Hologram:** the cat `ember` on the Looking Glass Go (`LKG-E00000`), full screen, pixel exact, in front.
- **Camera and microphone:** the real Aqara G100 over the network (`ch2`, 1280 x 720 at 20 frames a second, sound converted to Opus). Both read "running" in the page.
- **Director:** AI-ready, AI mode off (it is off at every start).
- **Apple Home:** "Living Frame", paired with 2 Home apps. One tile that opens to four switches: AI Mode (the only real switch), Hologram, Camera, Microphone (statuses that snap back when tapped).
- **Keep-awake:** on, so the Mac does not lock itself while the frame runs.
- Also still open from the Claude app: dev servers on 5173 (scene) and 5175 (bench). They stop when the Claude app closes and are not needed by the frame.

## Confirmed by the owner tonight

- **Lid shut works.** 22:47: "the cat did come back" (3 s after the lid closed). 23:19, after the pointer change: "Yes the pointer is gone now".
- **Apple Home:** "the home app looks good now" (23:19, with the four-switch tile).
- **The cat:** "I like this most recent iteration." The calmer playful idle stayed: "It's all good, so long as it was intended behavior."

## Result of the measurement build (reviewed 23:28, live since 23:29)

Step 1 of `living-frame/PLAN-framerate.md` is built, reviewed and running. Tests re-run by the orchestrator: `living-frame` type-check clean and 132 pass; `kiosk` 148 pass. `homekit` 52 and the cat's 57 were run earlier tonight and those folders were not touched since.

- `./frame status` has two new lines: "Camera reading" (who is in view, how often each model runs and how long a run takes, and drawn-frame times) and "Page settings".
- Page settings can be passed without code edits: a `"page": { ... }` object in `kiosk/frame.config.json`, or `./frame start --page "poseHz=6&faceHz=0"`. Options: `poseHz`, `gestureHz`, `faceHz` (0 switches that model off), `senseDelegate` (`gpu` or `cpu`). None is set; the page runs on its defaults.

**The "20 frames a second" alarm was the orchestrator's misreading.** A quick script took the first "fps" in the status data, which is the camera's frame rate (20), not the hologram's. The hologram holds 60 with the real camera on. Measured at 23:30, nobody in view, cat asleep, GPU delegate:

| | |
|---|---|
| Hologram | 60 frames a second; frames 16.7 ms usual, 1 in 20 at 23 ms or more, slowest 25 to 28 ms |
| Pose model | 12 runs a second at about 19.5 ms each |
| Gestures, faces | idle (they run only with someone present, or near) |
| Time in models | about 230 ms of every second, on the drawing thread |

**Not measured: someone in view.** Then gestures (6 a second) and faces (5 a second, when near) run as well, which could roughly double the time in models and may cost frames. The check is free now: with a person in front of the camera, read the "Camera reading" line of `./frame status`.

## Open problems, most important first

1. **Frame rate with someone in view is unmeasured.** With nobody in view the hologram holds 60 (see the result above; the earlier "20 frames a second" was a misreading). The pose model alone already takes about 230 ms of every second on the drawing thread, and one frame in 20 runs long. Next step: read `./frame status` with a person in view. Only if frames are being lost, try the settings in `living-frame/PLAN-framerate.md` (lower rates, `senseDelegate=cpu`), and only if those are not enough, move the models into a Worker.
2. **The log's password masking was over-eager. Fixed in the code on 27 Nov; takes effect at the frame's next start.** `kiosk/lib/redact.mjs` now masks a secret only where it stands alone, not inside a longer run of letters or digits, and still masks the user part of any address by pattern. The frame started at 23:29 still runs the old code, so its log lines before the next start keep the old masking. Never write down what was masked.
3. **The pointer-mover has never run for real.** In the 23:18 lid test Chrome hid the pointer by itself the moment the kiosk came to the front. Why the pointer stayed visible at 22:47 is unknown. If the owner reports it again, the log lines with "pointer" and the next things to try are in `kiosk/PLAN-pointer.md`.
4. **The G100's field of view is a guess** (120 degrees). Until it is measured (`CAMERA_FOV_DEG` in the camera file, or `camFov=` on the page), the cat's sense of where a person stands is approximate.
5. **AI mode has never produced a model reply through this path.** It was on for 5 seconds at 22:55 (a tap in Home) with 0 requests. Only the owner switches it on.
6. **Long runs with the lid shut are untested** (heat on the fanless MacBook Air). The longest run so far was 5 hours with the lid open.
7. **The Dock icon has never started the owner's frame.** It was tested against a throwaway instance only. The first real click will bring macOS's Local Network question for "Living Frame" (the owner answers it), and the notification with its chime has not been seen or heard by anyone.
8. Small leftovers: `homekit/trial/` is unused and can be deleted once the owner says so; the login item (`./frame autostart install`) is written but not installed, and installing it is the owner's decision. (Fixed on 27 Nov: the README's Camera and Microphone names, and the false failure from plain `node --test` in `kiosk/`.)

## Notes for the Dock icon (the orchestrator's thoughts, none confirmed with the owner)

- **What it is.** A small Mac app (for example `Living Frame.app`) that the owner drags to the Dock. Clicking it starts the frame and then tells them, in plain words, when the lid can be closed.
- **What "you can close the lid" should mean.** From `./frame status --json` (or `http://127.0.0.1:5180/kiosk/status`): the hologram is active, pixel exact and in front on the Go; camera and microphone are running (or a clear sentence that the camera could not be reached, and that the cat still works without it); the Mac is on its power adapter, which lid-shut running needs. If the Go is not connected, say so instead of waiting forever.
- **Already running.** Decide with the owner what a click does then. Suggested: show the status and offer "Stop the frame".
- **Things that will bite.** A Dock app does not get the terminal's PATH, so call Node by its full path (`/opt/homebrew/bin/node`) or through `./frame`'s own shebang handling. The frame must outlive the app (`./frame start --detach` already detaches). A new app that reaches the camera on the home network can trigger macOS's "local network" permission prompt on first run; the owner has to be at the Mac to allow it. An unsigned app built on this Mac opens without Gatekeeper trouble; one copied from elsewhere would not.
- **Ways to build it.** An AppleScript applet made with `osacompile` (simplest; dialogs and notifications for the "you can close the lid" message), or a small Swift app if a real window with a progress list is wanted. The icon can be made from a capture of the cat (`character-lab/captures/ember/`) with `sips` and `iconutil`.
- **Related, and different:** `./frame autostart install` starts the frame at login. The Dock icon is the manual, one-click version.

## How to run things

```bash
./frame status            # what is running, in plain words
./frame stop              # stop the frame
./frame start --detach    # start it (camera included when kiosk/camera.local.env is filled in)
./frame logs frame -n 100 # the launcher's log
./frame doctor            # checks the setup
```

Tests: `kiosk/` `node --test test/*.test.mjs`; `homekit/`, `living-frame/`, `director/`, `perception/` `npm run typecheck && npm test`; the cat `npm --prefix character-lab run check -- ember`.

## Where the detail is

- `HANDOFF.md`: the whole project, and tonight's log at the top.
- `kiosk/README.md` (owner's guide to `./frame`), `kiosk/HANDOFF.md`, `kiosk/PLAN-pointer.md`.
- `homekit/README.md` (owner's guide to Apple Home), `homekit/HANDOFF.md`, `homekit/PLAN.md`, `homekit/PLAN-tiles.md`.
- `living-frame/HANDOFF.md`, `living-frame/PLAN-framerate.md`.
- `character-lab/entries/ember/HANDOFF.md` (the cat).
- Claude's memory for this project (`~/.claude/projects/-Users-you-holographic-frame/memory/`) holds the owner's standing preferences and saved ideas, including the magic-wand idea for later.
