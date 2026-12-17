# Plan: separate clips on the Go with no black screen between them

Written by the orchestrator (Claude Fable 5.2) on 30 Nov 2026, 22:40 EST. **Status, 1 Dec: answered by Stage 0. Quilt clips already change with no black screen; no player change is needed (see the progress log at the end).** Roles: Fable 5.2 plans and reviews, Opus 5.5 builds. It replaces decision 1 in `PLAN-weather-show.md` if the owner chooses it; the joined film stays as the fallback.

## What the owner asked (30 Nov)

"I really think we need the ability to have separate clips so we can determine that this clip needs to play for 3 minutes. This clip plays once, maybe. And then there's no black screen between videos. So look at the code and see if it's possible. Make a plan if so, and then tell me what you find."

## What the code says

Read from the saved source of the Go's player (`lkg-player`, commit `75ff77ce2c`, the one firmware 1.1.1 was built from) and checked against the Go itself over SSH (read-only).

**Why there is black between clips.** Our ready-to-show clips are drawn by the video chip straight onto a video layer that sits over a black background (`renderer.c` `overlay_draw`, L2400-2470). When the player changes clip it does this, in order (`slideshow.c` L938-960, `current_switch` L675-695, `current_load_plain` L486-523):

1. stops the old clip's decoder;
2. **switches the video layer off** (`renderer_release_dma` L2499-2503 and again `renderer_reconfigure` L2140, both call `overlay_disable` L2487-2497) and throws away the old clip's last picture (`dma_images_destroy` L2291);
3. starts a decoder for the new clip and waits for its first picture;
4. switches the video layer back on.

Between 2 and 4 only the black background shows. Nothing about the hardware requires step 2 to come before step 3: the black is an ordering choice in the program, not a limit of the Go. **So it can be removed by changing the player**: keep the old clip's last picture on the video layer until the new clip's first picture is ready, then swap. A clip repeating itself never goes through this path (it rewinds the open decoder, L941-957), which is why the loop is clean today.

**"This clip plays 3 minutes, this one plays once" needs no code change.** With the slideshow time set to 1 second, every video plays exactly once, to its end, and then the next one starts (L940-958: a video always finishes its current play before moving on). So each clip plays for its own length. A clip that should last three minutes is made three minutes long; the Go can make that from the 8-second sleeping piece in seconds by repeating it without re-encoding. Clips play in file-name order (`01-…`, `02-…`), all of this from the menu's normal slideshow, which already starts by itself at power-on.

**One thing in the code that may already work, untested.** Quilt clips (the many-views format, with a sidecar file) are drawn by a different route that does not use the video layer. Reading that route, a change of clip should hold the last picture rather than go black [inference, not seen]. It costs a one-time preparation of each clip on the Go with a progress bar, and the picture has been encoded twice. Worth one free test before changing any code.

**What the Go allows.**
- The player is `/home/lkg/bin/lkg-player`, owned by the `lkg` user. A replacement copied there over SSH lives in the Go's memory layer: **it is gone after a restart, and the original is untouched on the card.** So trying a changed player is safe and needs no password.
- Making it permanent means one copy into the card's permanent layer, which needs the owner's `sudo` password on the Go, typed by the owner (as with the SSH key). The new password is still unverified.
- The Go has no compiler and 2 GB of memory. The Mac has no container tool installed, but it has Homebrew and the same kind of chip as the Go (ARM), so the player can be built on the Mac inside a Debian 13 container at full speed.
- The player's code is under the GPL version 3. Private use is fine; if a changed player were ever shared, the change would have to be shared too.

## The plan, in stages, each ending in something the owner looks at

**Stage 0. A free test, no code changed (about 15 minutes).** Put two quilt clips (already rendered, in `loops/out/cat-calm/`) on the Go under two names, set the slideshow time to 1 second, and watch the change between them: black, or a held picture? Also note how the quilt clip looks compared with tonight's clip, including the fault the owner saw "on the screen in front of the cat". If the change is clean and the picture is good, there may be nothing to build.

**Stage 1. A way to build the player (Opus 5.5 builder; needs the owner's yes to install).** Install `colima` and `docker` on the Mac with Homebrew (no admin password, about 1.5 GB, running only during a build; the frame is stopped, which is the rule for installing). Build the **unchanged** player from the exact commit, copy it into the Go's memory layer, restart the menu (no password needed), and confirm the cat plays as before. This proves the tools before anything is changed.

**Stage 2. The change: hold the last picture (Opus 5.5 builder).** In the plain-video route only: when the next clip is also a plain video of the same size, do not switch the video layer off and do not free the picture that is on screen; set the new clip's first picture on the layer, then free the old one. The player writes the time each change took to its log. Three clips on the Go, slideshow time 1 second; the owner watches. Expected result: no black, but possibly a short freeze on the last picture while the next decoder starts. How long that freeze is cannot be known until it runs on the Go.

**Stage 3. Only if the freeze shows: start the next clip early.** Start the next clip's decoder, paused, shortly before the current clip ends (the player already has a paused start, `gstreamer.c` L80), so the change is from one frame straight to the next. This needs the Go's video chip to hold two decoders at once, which is not known. A larger change; a second builder session.

**Stage 4. Make it permanent.** The owner runs one command on the Go that copies the changed player into the permanent layer and keeps the original beside it as `lkg-player.stock`. The change is kept in this repository as a patch file against commit `75ff77ce2c`. A later firmware update would replace the player, and the patch would be applied again.

Optional and small, any time after stage 2: a repeat count in the file name (for example `01-sleep@22.mp4` plays 22 times), so a clip's time can be changed by renaming it.

## What this means for the weather show

The show becomes four files in the Go's media folder, played in order, each for its own length: `01-sleep.mp4` (about 3 minutes), `02-wake.mp4` (once), `03-weather.mp4` (about 30 seconds), `04-return.mp4` (once). The daily job replaces only `03-weather.mp4`. Nothing else in `PLAN-weather-show.md` changes; its step 1 (the look, as stills) does not depend on this.

## Risks, plainly

- The video part of the player cannot be tried on the Mac. Every try is: build, copy to the Go, restart the menu, the owner looks.
- This firmware is nine days old, by one author, written with AI. We would be keeping our own version of one of its programs.
- Until stage 4, a restart of the Go undoes everything. That is the safety net.
- If stage 2 fails or the freeze is ugly and stage 3 is not possible, the fallback is the joined film, which needs none of this.

## Cost

No money. Stage 0 is mine and small. Stages 1 and 2 are one Opus 5.5 builder session, reviewed. Stage 3, if needed, is another.

## Decisions for the owner

1. Run stage 0 now? It needs the owner to watch the Go for a few minutes.
2. May `colima` and `docker` be installed on the Mac with Homebrew for stage 1?
3. Go ahead with stages 1 and 2 as a bounded try, with the joined film as the fallback?

## Progress log

### 30 Nov 2026, 22:41-22:53 EST (Go clock 03:41-03:53 UTC, 1 Dec): Stage 0 set up and running (Opus 5.5 builder)

**What was done.** Nothing installed, no code changed, nothing deleted.
- Clip used: `loops/out/cat-calm/cat-calm-h264_qs8x6a0.5625.mp4` (18.3 MB, H.264 High, 2976x4092, 250 frames at 30 fps, 8.33 s) with its sidecar (8x6, 48 views, aspect 0.5625, `movie: true`). Chosen over 11x6 (25.1 MB, 4092 wide) and the H.265 versions (H.264 is the safer decode; 8x6 is the smallest H.264 and stays under a 4096 texture limit on both sides).
- Copied once to the Go under a temporary `.part` name (21 s, about 0.87 MB/s; checksums match), duplicated on the Go, then renamed into place as `01-quilt-a_qs8x6a0.5625.mp4` and `02-quilt-b_qs8x6a0.5625.mp4`, each with its own `.json` sidecar.
- `01-cat-calm.mp4` moved to `/home/lkg/data/held/`. The menu settings file was copied there first as `lkg-menu.conf.before-stage0`.
- `slideshow_duration=3600` changed to `slideshow_duration=1` (that line only), then `sudo -n systemctl restart lkg-menu.service` at 03:42:28 UTC.

**Preparing (measured on the Go).** Each name is prepared separately (the cache key includes the file's path), so the same clip was prepared twice.
- Clip A: 03:42:32 to 03:46:53, **4 min 21 s**. Cache `16a5eee697c0d1d5.mp4`, 37.2 MB, 1472x2560, 30 fps, 250 frames, no audio.
- A then played once, and at 03:47:03 the playlist moved to B, which was prepared from 03:47:03 to 03:51:10, **4 min 7 s**. Cache `4d283334dd08c292.mp4`, same size.
- During each preparation the screen should show the progress bar [inference from code].

**Clip changes (measured on the Go, 03:51:25 to 03:52:55).** I polled every 50 ms which cache file the player had open and its `.current` status file.
- The player alternates between the two cache files and the index alternates 0, 1, 0, 1: these are real changes of clip, not a rewind.
- 10 changes in 84.53 s, so **8.45 s per clip against 8.33 s of video**. That leaves about **0.12 s per change** (about 4 frames at 30 fps) during which the screen shows something other than a new frame. This is an inference from the timing; it also includes any timing slack in the player.
- Twice, the poll caught a moment of about 0.1 s with no cache file open (old decoder closed, new one not yet opened).
- The player has the video chip's decoder (`/dev/video0`, `cedrus`) open. So the prepared clips are decoded by the video chip, not in software.
- What the screen shows during that 0.12 s (black, or the last picture held) **cannot be told from the logs. The owner must look.**

**On the Go now.** The slideshow loops `01-quilt-a` and `02-quilt-b`, one play each (8.3 s), and changes clip every 8.45 s. `held/` holds `01-cat-calm.mp4` and `lkg-menu.conf.before-stage0`. Nothing has been restored.

**To put the Go back** (one SSH session as `lkg`):
```
M=/home/lkg/data/media; H=/home/lkg/data/held; C=/var/lib/lkg/config/menu/lkg-menu.conf
mkdir -p $H/stage0 && mv $M/01-quilt-a_qs8x6a0.5625.mp4* $M/02-quilt-b_qs8x6a0.5625.mp4* $H/stage0/
mv $H/01-cat-calm.mp4 $M/
sed 's/^slideshow_duration=1$/slideshow_duration=3600/' $C > /tmp/c && cat /tmp/c > $C && rm /tmp/c && cat $C
sudo -n systemctl restart lkg-menu.service
```
The two cache files (37 MB each) will probably be deleted the next time a gallery page opens, because no media file matches them any more [inference from the code notes]. Moving the clips back from `held/stage0/` keeps the old cache only if each file's path and modification time are unchanged; `mv` within the card keeps both.

### 30 Nov 2026, 22:55 EST: checked, and the Go powered off for the night (orchestrator)

- Checked on the Go what the builder reported: the two quilt clips and sidecars in `media/`, the cat clip and the settings backup in `held/`, `slideshow_duration=1`, `auto_play=on`, both prepared files in the cache, the player running with `--image-duration 1`. All as reported.
- The owner asked for the Go to be turned off. Sent `systemctl poweroff` as `lkg` over SSH (no password needed). The Go answered 2 of 20 pings and then stopped answering. Whether the screen is dark was not seen.
- **Waiting on the owner:** press the power button, let the slideshow start by itself, and say whether the change between the two clips (every 8.45 s) is black or a held picture, and how the quilt clip looks next to last night's clip. Not checked: whether the test starts by itself after a power-on.
- Not done, on purpose: Stage 1 (installing `colima` and `docker` on the Mac needs the owner's yes, and Stage 0 may make it unnecessary).

### 01 Dec 2026, 07:36 EST: result of Stage 0. Quilt clips change with no black screen (orchestrator, now Opus 5.5)

- **Owner, watching the Go after power-on: "I don't see a black screen."** The test started by itself after the power-on.
- **Conclusion: separate clips with no black works today, with no change to the player.** Use quilt clips with a sidecar and `slideshow_duration=1`; each clip plays once, for its own length, in file-name order. Stages 1 to 4 (build tools, changed player) are **not needed**, and `colima`/`docker` will not be installed.
- **Why (code, now confirmed by eye):** quilt clips are drawn by the graphics route (`direct` = 4 in `renderer.c`), which keeps the last frame on screen until the next one is ready. Plain 1440x2560 clips use the video layer route (`direct` = 5), which is switched off between clips, so they flash black.
- **Cost of the quilt route:**
  - The Go prepares each new file once. Measured 4 min 21 s for 8.33 s of film (250 frames), so about 1 s per frame [inference that it scales with length]. A 3-minute sleep clip would take about 1.5 h once; a 30-second weather clip about 15 min each day.
  - The prepared file is about twice the size of the original. Space is not a problem (about 46 GB free).
  - The prepared-file key includes the file's path, size and modified time (`lkg-menu/src/cache_key.c` L62-90) and the sidecar's contents (L93-97; corrected 1 Dec), so a replaced daily clip is always prepared again and never shown stale.
- **Open for the weather show:**
  - While the Go prepares a clip it shows a progress bar instead of the show. The daily clip must be prepared before it is due (for example overnight); `slideshow.c` has a prepare-ahead mode (`prerender_run`, L261) that may allow this. To check when the daily job is built.
  - Not yet compared: whether the quilt clip shows the fault the owner saw "on the screen in front of the cat".
  - Later, only if preparation time becomes a problem: make the prepared file on the Mac instead.
