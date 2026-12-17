# Plan: a player for the Go in Apple Home

Written by the orchestrator (Claude Fable 5.2) on 15 Dec 2026, 11:00 EST. Opus 5.5 builds; Fable 5.2 plans and reviews.

## What the owner asked (15 Dec)

"I want you to make me like a almost like a music player, but for the Hollow app, and it should be accessible through the Home app, through Apple Home. So right now I can turn the screen on and off, which is great. But I also want to have a thing in Apple Home where I can go in and advance ... the videos and then be able to see like each video's name, so I can clearly distinguish one from the other. Perhaps it even shows the whole playlist. I can click on the playlist. ... I still want to have the ability to turn the screen on or off ... this will help me test this easier."

This settles the earlier cut to fewer controls for this one tile: the owner asks for the list.

## What Apple Home allows

- The tile "Go Frame Direct" is already a **television**, served by the Go itself. A television has on/off and a list of **named inputs**; pressing and holding the tile shows the list, and a tap chooses one. **That list is our playlist.** At most about 95 entries.
- The **remote in Control Center** sends arrow and play/pause presses to a television.
- It shows **names only: no pictures, no progress bar.** A page with pictures would be a separate thing, not part of this.
- No new pairing: entries can be added to the paired tile.

## What the owner gets

- **On and off,** as now.
- **The list,** one entry per view, not per clip (arriving, staying and leaving are one view): *Play all*, Temperatures, Rain chance, Countdown, Village, Nativity, and then any test looks, each with its own name (*Countdown, deeper*; *Mary, Meshy*; *Nativity, deeper*).
- **The tick is on what is playing now,** and moves as the show goes on.
- **Tap a view:** it starts at once (within about a second) **and stays on that view** until another is chosen: it arrives, then its staying clip repeats. That is what testing needs. **Play all** goes back to the round, from that view on.
- **Remote:** right and left for next and previous view; play/pause holds the picture.
- **Tapping a view with the screen off** turns it on.
- **The 05:00 run, and any restart of the menu, goes back to Play all.** Nobody has to remember to undo a choice.

## How it works (the contract between the two halves)

All in `/run/user/1000/`, as the screen switch is; every file replaced whole (hidden temporary file, then rename).
- **`lkg-play`, written by the helper, read by the player** about four times a second, then removed by it. One line, one of:
  - `play <first> <from> <to>`: start clip `<first>` now, then stay within `<from>`..`<to>` (file names in the playlist). For a view: first is its arriving clip, from and to its staying clip. For a still: all three the same.
  - `all <first>`: start `<first>` now and play the whole round on from there; `all` alone: carry on from the clip playing, the round unlocked.
  - `pause`, `resume`.
  - An unknown word or name: ignored, with one line in the log, and the file removed.
- **`lkg-playing`, written by the player** at every change: one line, `<file name> playing|paused all|held`. Written "all" at its start.
- **The playlist's order** is the file names in `media/` in name order, as the menu makes it.
- **Names:** `/home/lkg/data/held/names.json`, `{ "version": 1, "titles": { "<file name without .mp4>": "<title>" } }`, optional, read when the list changes and closed at once. The tools write it: `--title` on `look.mjs` and `go.mjs put`. Without it a name comes from the file name (`00d-nativity-deep`: "Nativity deep"); the programme's views have fixed names in the helper.
- **An older player** that does not know these files: `lkg-playing` is missing, the list shows *Play all* only, and nothing else changes.

## The halves

1. **The player (patch 0006),** on top of 0005: reads `lkg-play`, writes `lkg-playing`. The buttons on the Go keep working; a button press while held moves by one clip and unlocks the round. Tried first as a build in the Go's memory (no password, gone at a restart). **Making it permanent needs the owner and their password.**
2. **The helper and the tools:** the list, the tick, the remote; `--title`; the names. Sent with `push.sh`, no password.
3. **The orchestrator** reviews both, puts the trial build on the Go, pushes the helper, and the owner tries it on the iPhone.

## Not sure until it is tried on the owner's iPhone

- Whether Home shows new and removed entries at once, or only after the app is closed and opened.
- The order of the list, and whether the first entry keeps its old name "Show".
- Which remote buttons Control Center offers for this tile.

## Progress log

### 15 Dec 2026, 11:30 EST: the player's half works on the Go (orchestrator)

- **Patch 0006** (`3a4ccce2…`, merged) read through and tried on the Go from 11:26 to 11:30, in its memory only; the permanent build is still 0005.
- **All passed:** a view chosen starts within about 1.2 s, arrives, then stays held (watched for 80 s); a still held for 25 s without its file being opened again; `all <name>` plays on; pause and resume; a choice made while the screen is dark, then the screen on; seven wrong requests ignored with the show going on; twelve jumps 1.6 s apart with the same player running and the heaviest clip (190 Mbit/s) at 29.7 frames a second after; a menu restart goes back to "all".
- **Not seen yet, for the owner's eye:** a flash of the old picture when the screen comes on after a choice made in the dark; the Go's own buttons while a view is held.
- **Waiting for:** the Apple Home half.
### 15 Dec 2026, 11:39 EST: half 2 built (the helper and the tools), not on the Go (builder, Opus 5.5)

- **Built** on branch `worktree-agent-a2faad938cabc62cc`: the list, the tick, choosing, the remote, the older player, `--title`, and `cli.ts list|play|all|next|previous|pause|resume`. Detail and the steps to put it on the Go and back: `homekit/go-frame/HANDOFF.md` (15 Dec entry).
- **How the list follows `media/` on the paired tile:** a view that leaves is hidden (a value, sent to Home at once), not removed; only a view never seen before adds a service, which raises the configuration number once (from hap-nodejs's code; `LESSONS.md`, 15 Dec). Each view's identifier is kept in `go-frame-views.json` beside the helper's settings.
- **The contract is unchanged.** The helper sends `play <first> <from> <to>`, `all` (alone, for Play all), `pause`, `resume`, and counts a command done when the player has removed `lkg-play` and `lkg-playing` shows it, within 2.5 s. It accepts a path or the playlist's `….mp4.json` form in `lkg-playing`. Files whose names the contract cannot carry (spaces, quotes) stay in the round but are not listed.
- **Choices made:** during a projector clip the tick is on the view after it; in the round the tick moves from view to view, so Play all is ticked only with an older player; names keep letters, digits, spaces and apostrophes only ("Mary, Meshy" shows as "Mary Meshy").
- **Tests:** homekit 251 (180 before), tools 34 (26), daily job 108 unchanged; type check clean.

### 15 Dec 2026, 12:58 EST: both halves merged; waiting for the Mac to be home (orchestrator)

- **The Apple Home half** read through and merged: homekit 251 tests, tools 34, type check clean. It is **not on the Go yet:** the owner is out with the Mac, and the Go answers only on the home network.
- **The Go at home** still runs the trial player 0006 and today's tile (on and off), with the test stills up.
- **When the Mac is home, in this order (the orchestrator):**
  1. `node tools/go.mjs status`: the trial player is still the one running (a restart of the Go would have brought 0005 back; then `node tools/go.mjs player try go-player/out/lkg-player-0006`).
  2. Titles for what is up: `held/names.json` with 00-look "Countdown deeper", 00a-mary-today "Mary today", 00b-mary-blender "Mary Blender", 00c-mary-meshy "Mary Meshy", 00d-nativity-deep "Nativity deeper".
  3. `bash homekit/go-frame/on-go/push.sh` (no password; about 10 s of "No Response").
  4. `node homekit/src/goFrame/cli.ts list`, then `play Village`, `next`, `pause`, `resume`, `all`; read the helper's log for a view held when the TV is only switched on.
  5. The owner's iPhone: the list and its order, the first entry's name, the tick, the remote, one scene with Siri.
- **Siri (asked 15 Dec):** Siri does not change a TV's input when asked (others' reports); one Home scene per view does it. A link for Apple's Shortcuts ("next hologram", "what's on the hologram") is offered, not yet agreed.

### 15 Dec 2026, 15:40 EST: on the Go; the iPhone sees the new names (orchestrator)

- **The Mac came home at about 15:38.** Trial player 0006 still running; the helper pushed at 15:39 (no password); the titled stills put up again (the old ones are in `held/aside-looks1/`); `00d-nativity-deep` is now the second depth pass.
- **The list on the Go:** Play all, Countdown deeper, Mary today, Mary Blender, Mary Meshy, Nativity deeper, Temperatures, Rain chance, Countdown, Village, Nativity.
- **Choosing, next, previous, pause, resume and Play all** tried from the Mac with the helper's own code. The log shows the iPhone answering with the new names within seconds.
- **The owner's screenshot of 15:38, before the push,** showed the old tile: one button, "Show". In Home the inputs are behind that button.
- **For the owner now:** the list on the iPhone, the tick, the remote, Siri with a scene. Then whether 0006 is made permanent (their password).

### 17 Dec 2026, 07:51 EST: the owner: "This Apple Home update works now" (orchestrator)

- The helper's log shows views chosen from the iPhone since 15 Dec, 15:41. The trial player 0006 is still only in the Go's memory; making it permanent waits for the owner's password.
- **Found in the log, to put right:** a Home automation at 23:00 turns the screen off but also carries "Play all" (it was saved when "Show" was the only input). Choosing Play all lights the screen, so on 16 Dec at 23:00 the dark screen came on for about a second. Play all should not light a dark screen; a view should.
- **The deeper countdown** was cleared by the 05:00 run, as looks are. It is back under `00e-countdown-deeper` (count 8), beside the Marys and the deeper nativity, all listed by name. **All five `00a` to `00e` come off by hand when the owner has judged them.**
- **The run of 16 Dec failed as on the 15th:** the Mac was on battery and slept while filming. 17 Dec was pushed at 06:25.
- **Asked of the owner:** Mary; the deeper nativity (depth, sharpness, anything disliked); the countdown; the village and the temperatures, if anything.

### 17 Dec 2026, 08:37 EST: the 23:00 flash and the twice-listed title put right (builder, Opus 5.5)

- **The 23:00 flash:** *Play all* no longer lights a dark screen. A view chosen in the dark is played at once and lights the screen a second later, unless Home switches the TV within a second before or after (a scene's Active and ActiveIdentifier come together, in either order: hap-nodejs starts them at once, `LESSONS.md`, 17 Dec). Then the switch decides. The 05:30 automation lights the screen through Active as before.
- **One title, one entry:** a view that comes back under another file name with a hidden view's title takes that view's identifier and service, shown at once; in the views file the record moves to the new key. The Go's file (the hidden "Countdown deeper 2", id 2; the new entry id 12) is repaired at the first read after the push: "Countdown deeper" in place 2, place 12 removed.
- **New views on the iPhone:** three spare places are kept hidden, so a view never seen before is shown at once instead of waiting for Home to read the tile again.
- **Tests:** homekit 262, tools 34, type check clean. Detail and the push: `homekit/go-frame/HANDOFF.md` (17 Dec entry).

### 17 Dec 2026, 09:53 EST: new views take places the phone shows; the list says which (builder, Opus 5.5)

- **Why the villages were not on the phone:** places added after 15 Dec (12 and up, spares too) never reached the owner's iPhone, though hap-nodejs sends them exactly like the first day's and announces the new configuration number (proved from the library's code; the reason on Apple's side is a guess). `LESSONS.md` corrected.
- **Now:** a new view takes a place the phone is known to show (made on 15 Dec, or chosen in Home since): the place of a test view set aside, oldest first. No spare places are made any more. Programme views keep theirs. The Go's file is cleaned (the " 2" names) and marked at its first read; nothing is added.
- **`cli.ts list`** shows each view's place and "yes" or "NOT SEEN" (the phone may not show it). Do not send the owner to a NOT SEEN entry: set a test view aside so the new one takes its place.
- **A one-minute test on the phone** (force-quit Home, reopen, look for a NOT SEEN entry) and the new log lines that tell phone from hub: `homekit/go-frame/HANDOFF.md` (17 Dec, 09:53).

### 17 Dec 2026, 09:56 EST: new looks take places the phone knows (orchestrator)

- **Pushed at 09:55** (`04e3dc0`, merged; homekit 268 tests). All nine entries in the list now are in places the phone is known to show; "Village lively night" was chosen from Home at 09:51.
- **Seen in the new log:** the layout is read by 192.168.1.20 and by 192.168.1.20, and the names are written back only by 192.168.1.20, which is this Mac. So the earlier notes that "the iPhone took the names" were a misreading by the orchestrator.
- **Why the phone does not show later places** is not proved. A test for the owner, only if it is ever needed: close Home completely, open it, look for an entry in a NOT SEEN place.
