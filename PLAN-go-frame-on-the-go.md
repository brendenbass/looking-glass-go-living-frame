# Plan: the Apple Home tile served by the Go itself

Written by the orchestrator (Claude Fable 5.2) on 04 Dec 2026, 08:19 EST. **Status: a plan for the owner. Nothing is built, downloaded or changed.** Roles: Fable 5.2 plans and reviews; an Opus 5.5 builder does the work.

## What the owner asked (04 Dec)

"Can you make a plan on how you would perhaps install the connection on the Go itself so that the Mac doesn't have to be on for Apple Home?"

Why it came up: on 4 Dec the "Go Frame" tile showed no response while the Go was on, because the Mac was asleep with its lid shut from 06:50 to 08:06 (`LESSONS.md`, Apple Home section).

## How it works today, and how it would work

- **Today:** Apple Home talks to a small helper program on the Mac. The helper reaches the Go over the network and switches its screen. Two machines must be awake.
- **After:** the same helper runs on the Go. Apple Home talks to the Go directly, and the helper switches the screen from inside. The tile works whenever the Go is on.

## What I found on the Go (read-only, 4 Dec)

- **Nothing to run the helper is there yet.** The helper is written for Node, and the Go has no Node. It has Python 3.13 but none of the extra pieces a Python version would need.
- **Room is not a problem:** 13 GB free on the permanent layer, 43 GB on the data partition, about 1.5 GB of memory free while the show plays.
- **The Go already announces itself on the network** (the avahi service is running), which Apple Home needs to find the tile.
- **Starting at power-on** needs one small service file on the permanent layer, the same kind the menu uses. That is an owner step with the password, like the player installs.
- **Switching the screen from inside the Go is simple:** the player already reads `off` or `on` from a file (patch 0004). No network call, so no time-outs.

## The design

1. **The program that runs it:** Node's official build for the Go's kind of processor, the same version the Mac runs (26.3.0), so the helper's code runs unchanged. It is one file.
   - **Trial:** it sits in the Go's memory layer, gone at a restart.
   - **Permanent:** the owner's install copies it to the permanent layer.
2. **The helper:** today's code (`homekit/src/goFrame/`, about 1,260 lines) with one new piece: a link that reads and writes the screen locally, beside the existing link that goes over ssh. Everything Apple Home sees stays the same code.
   - It lives on the Go's data partition, `/home/lkg/data/go-frame-home/`, so later updates are a copy over Wi-Fi with no password.
3. **The pairing secret** (Apple Home's keys for this tile) lives on the Go, in `/home/lkg/data/go-frame-home/pairing/`. No session ever opens or prints it, as with the Mac's.
4. **The service:** `go-frame-home.service`, running as the `lkg` user, started at power-on after the network is up, restarted if it stops.
5. **A new pairing.** A tile on a new device is a new accessory to Apple Home. The owner pairs it once, with a code shown by a command the owner runs; no session sees the code.
6. **The old tile** on the Mac stays until the new one is proven. Then the owner removes it in Home and runs the Mac's `uninstall.sh`.

## The steps

1. **Prepare on the Mac (Opus 5.5 builder).**
   - Add the local link and its tests.
   - Work out exactly which library files the helper needs on the Go, and check none needs building for the Go's processor.
   - Changes nothing on the Go.
2. **Trial on the Go, nothing permanent (builder, with the owner for ten minutes).**
   - Put Node in the memory layer and the helper on the data partition; start it by hand.
   - **The owner pairs it in Home** and taps the tile off and on.
   - **Measure:** the helper's memory and processor use, and that the show still draws at its usual rate.
   - **The real test:** the Mac asleep with its lid shut, and the tile still working.
3. **Make it permanent (the owner, one command with the password).**
   - A script copies Node and the service file to the permanent layer and switches the service on. It checks everything before it changes anything and is safe to run twice, like `install-permanent.sh`.
   - Then a restart of the Go, to see the tile come back by itself.
4. **Retire the Mac's helper** (the owner): remove the old tile in Home, run `bash homekit/go-frame/uninstall.sh`.

## What it does not change

- **The daily weather show still needs the Mac awake at 05:00.** That is a separate matter.
- **A Go that is powered off shows "No Response".** Home cannot switch the Go on; that is its power button.
- **Using the tile away from home, or in automations,** needs an Apple TV or HomePod as a home hub, as for any Home accessory.

## Risks, plainly

- **Untried on this hardware.** Nobody has run this helper, its Apple Home library or this Node on the Go. The trial is there to find out before anything is permanent.
- **One more program beside the player.** It should sit idle, but the Go's video memory and timing are tight, so the trial measures the show.
- **Two announcers.** The helper's library and the Go's own network service can both announce the tile; the trial picks whichever works cleanly.
- **A firmware re-flash removes it.** The install script would be run again.
- **The pairing secret sits on the data partition,** readable by anyone logged in to the Go. Only `lkg` and the administrator exist there.

## What it costs

- **Money:** none.
- **Builder work:** one session for steps 1 and 2; a short one for step 3's script.
- **The owner:** about ten minutes at the Go for the trial; one command for the install; a few taps in Home.

## Decisions for the owner

1. **Go ahead with steps 1 and 2?** Nothing permanent happens in them.
2. **May the builder download Node for the Go?**
   - **File:** `node-v26.3.0-linux-arm64.tar.xz`.
   - **From:** nodejs.org, the official site.
   - **Size:** about 30 MB.
   - **Check:** its checksum is compared against the site's published list before use.

## Progress log

### 04 Dec 2026, 08:49 EST: steps 1 and 2 done up to pairing (orchestrator)

- **The owner approved the trial and the Node download** ("Yes, run the trial").
- **Built by an Opus 5.5 builder, reviewed and merged into `main`:** a local screen link (`homekit/src/goFrame/localLink.ts`), settings to choose it, and the kit in `homekit/go-frame/on-go/`. The Mac's installed helper keeps its defaults. Tests: homekit 180 (166 before).
- **The download:** `node-v26.3.0-linux-arm64.tar.xz`, SHA-256 matched nodejs.org's list; kept in `homekit/go-frame/on-go/dist/` (not in git).
- **Running on the Go since 08:46:** "Go Frame Direct", unpaired; Node in the memory layer, the helper on the data partition. Checked by the orchestrator at about 09:05: helper running (94 MB), log clean with no code-shaped text, show playing.
- **Measured by the builder:** about 1 % of one core, 95 to 109 MB; the show at 29.6 to 29.7 frames a second, as before.
- **Waiting on the owner:** pair it, tap it, then try it with the Mac asleep. After that: the permanent install (`install-on-go.sh`, untested), then retiring the Mac's helper.
- **Open risk found:** if the Go's USB disk mode hands the data partition to a computer, the helper's files would vanish from under it [inference, untested].

### 04 Dec 2026, 09:08 EST: the trial passed; a fault found in the install before it was run (orchestrator)

- **The owner paired "Go Frame Direct" and tapped it, then turned the Mac's Wi-Fi off and it still worked** ("Yes, it seemed to work. I actually turned the Wi-Fi off on my Mac and it still worked."). The Go's own log agrees: paired at 09:04:20 EST; off and on confirmed at 09:04:43 and 09:04:45, and again at 09:05:30 and 09:05:32, each in 0.2 to 0.8 s.
- **Review of `install-on-go.sh` and the service file, before the owner ran them:** as written, the helper would live on the data partition (working folder, log, pairing). The Go's `/usr/local/sbin/lkg-usb-disk` does a plain `umount` of that partition when the Go changes into its USB-disk / computer-display mode and refuses the change if the unmount fails. A helper holding files there would block that mode.
- **The running trial has the same hold** (its working folder and log are on the data partition), until it is stopped or the Go restarts.
- **The fix, being built by an Opus 5.5 builder:** the installed helper lives on the Go's settings partition, `/var/lib/lkg/config/go-frame-home/` (ext4, always mounted, proper file permissions), with the pairing carried across so the owner does not pair again.

### 04 Dec 2026, 09:33 EST: installed permanently; the tile came back by itself after the restart (orchestrator)

- **The builder's redesign** (commit `c544756`): the installed helper lives in `/var/lib/lkg/config/go-frame-home/` on the settings partition, Node and the service file in the permanent layer, nothing on the data partition. Reviewed line by line; `--check` passed on the Go as `lkg`.
- **The owner ran the install with a restart** (about 09:29, one password): every step reported success. The trial helper was stopped, Node installed, the new home made (`lkg`, 0700), 715 files copied and checked, the pairing carried across (4 files, not shown), the service installed and switched on, the permanent layer read-only again.
- **After the restart (checked 09:32:57, the Go up one minute):**
  - `go-frame-home.service` active and enabled;
  - the helper runs `/usr/local/lib/go-frame-home/node` with its working folder in the new home, 111 MB;
  - it holds 0 files on the data partition;
  - its log says: advertised as "Go Frame Direct" (paired);
  - the show is playing, the screen on, the player still `6235bd95`.
- **Steps 1 to 3 of the plan are done.** Left: the owner's tap on the installed tile; step 4, retiring the Mac's helper (owner: remove the old "Go Frame" tile in Home, then `bash homekit/go-frame/uninstall.sh`); removing the trial's folder on the data partition, which still holds a copy of the pairing (`rm -rf /home/lkg/data/go-frame-home`; `push.sh` makes the staging folder again when needed).
- **Not tested:** the Go's change into USB-disk / computer-display mode with the helper running (by inspection it holds nothing on the data partition).

### 04 Dec 2026, 09:34 EST: the Mac's helper retired by the owner (step 4)

- The owner ran `bash homekit/go-frame/uninstall.sh`. Checked: no `go-frame-home` job is loaded on the Mac, its plist is gone, and no helper process runs there. The Mac's old pairing folder and log are kept, as the script says; the folder stays unopened.
- The Go's helper is active. Its log shows no tap from Home since the restart yet, so the installed tile's first tap is still to be seen.
- Left: that tap; removing the old "Go Frame" tile in the Home app, if not done; the trial's folder on the Go's data partition.

### 04 Dec 2026, 09:35 EST: finished

- **The owner tapped the installed tile after the restart:** "Yes go frame direct works". The Go's log shows the taps (see `/var/lib/lkg/config/go-frame-home/helper.log`).
- **The trial's leftover folder is deleted at the owner's word** ("Yes, delete it"): `/home/lkg/data/go-frame-home` (135 MB: the staged helper, the Node archive, the trial's log and its copy of the pairing). Checked first: the installed helper runs from its own home, held no file there, and its own pairing is in place (4 files). The trial's Node in the memory layer went with the restart.
- **All four steps of the plan are done.** The Node archive for the Go is kept on the Mac in `homekit/go-frame/on-go/dist/`; `push.sh` stages the kit on the Go again whenever an update or `--remove` is wanted.
- **Still untested:** the Go's change into USB-disk / computer-display mode with the helper running.
