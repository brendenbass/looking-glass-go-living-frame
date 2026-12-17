# Plan: new features for the Go's slideshow (repeat counts and more)

Written on 01 Dec 2026, 07:40 EST, by Claude Opus 5.5 (the owner switched this session to Opus 5.5 and asked for Opus 5.5 to do the work). **Status: a plan for the owner; nothing is built, installed or changed.** It follows `PLAN-clean-clip-changes.md`, which showed that quilt clips change with no black screen.

## What the owner asked (01 Dec, morning)

"Why can't you just loop a short sleeping clip of like 15 seconds and just loop it like 20 times and then go to the next clip instead of producing a 3-minute long sleep clip?" and then "Can you change that? The slideshow? Can you add features? Can you explore that?"

## The answer: yes, the slideshow can be changed

- The Go's player is open code (GPL version 3; private changes are fine). It is one program, `/home/lkg/bin/lkg-player`, owned by the `lkg` user.
- **Trying a changed player is safe:** a copy put there over SSH lives in the Go's memory layer, so restarting the Go brings back the original.
- **Keeping it needs one command** that the owner runs on the Go with their password. The original is kept beside it.
- **The Go cannot build programs,** because it has no compiler. The Mac can build for it inside a small Linux container (Debian 13 for ARM, the same system as the Go's firmware "trixie"). That needs `colima` and `docker` from Homebrew, about 1.5 GB with the Linux image, and is removable later. **Needs the owner's yes.**

## The features, most useful first

### 1. A repeat count for each clip (the owner's ask)

The clip's small settings file (its sidecar) gets one more line, for example `"repeat": 20`.

**How the code works today:**
- When a clip starts, the slideshow sets a deadline: start time plus the one global time setting (`slideshow.c` L705, L775, L919, L972, L1012).
- When a video ends before its deadline, it is rewound and played again (L941). This is the same clean rewind as today's loop.

**The change, about 30 lines in 3 files:**
- `config.c` reads `repeat` from the sidecar into the clip's settings (`player.h` L40-46).
- The clip loader keeps it with the playing clip (`slideshow.c` L33-41).
- The end-of-clip test at L941 also replays while repeats remain.

**What else stays the same:**
- Clips without `repeat` behave exactly as now.
- The menu reads only `viewX`/`viewY` from sidecars, for thumbnails (`lkg-menu/src/gallery.c` L1517), so it ignores the new line.

**What it gives:**
- **The short sleeping clip is prepared once:** a few minutes, instead of about 1.5 hours for a 3-minute file.
- **Changing how long the cat sleeps means editing one number** in a text file. No new render. *Corrected 1 Dec: the clip IS prepared again after such an edit, because the prepared-file key also hashes the sidecar's contents (`lkg-menu/src/cache_key.c` L93-97); about 4 min for an 8-second clip. See the progress log.*
- **The show becomes four clips:** `01-sleep` (8 to 15 s, repeat 20), `02-wake` (repeat 1), `03-weather` (repeat 3), `04-return` (repeat 1). The global slideshow time stays at 1 s.

### 2. Changing the daily weather clip without a progress bar on screen

**The problem:** today the Go prepares a new clip when the slideshow reaches it, showing a progress bar for about 15 minutes instead of the show.

**First try, with no code change:**
- **Why it may work:** the running slideshow's list is fixed when the menu starts (`gallery_playback.c` L121-132), so a new file name in `media/` is not shown until the menu restarts.
- **The daily job:**
  1. Copy in `03-weather-<date>.mp4`.
  2. Prepare it in the background with the player's own `--prerender-item` option (`main.c` L69-70, L227-229).
  3. Move yesterday's clip to `held/`.
  4. Restart the menu once. That is a few seconds of menu, once a day, and the show then starts again from the sleeping cat.
- **Unknown:** whether `--prerender-item` can run while the slideshow is using the screen. Step 4 tests it.

**If that fails, a code change:** the slideshow skips a clip that is not ready and prepares it in the background.

### 3. Keep the Go's SSH identity across restarts

- **Seen again this morning:** after the power-on the Mac refused to connect, because the Go had new SSH host keys. They are made fresh at each start in the memory layer.
- **Why it matters:** every restart needs the old key removed by hand, and a real impostor would look exactly the same.
- **The fix:** copy the keys to the permanent layer, in the same owner-typed command as step 5.
- I did not accept the new key this morning; the next builder will, once, with the owner's yes.

### Possible later, not planned

- Clips by time of day, for example a dim night show between 22:00 and 06:00.
- Switching shows from the Mac or from Apple Home. The player already takes next, previous and pause commands, but the menu offers no way in.
- **Not possible:** turning the screen off. The firmware has no backlight control. Powering off works over SSH, but powering on needs the button.

## The steps (Opus 5.5 builder)

1. **The owner's yes.** Then install `colima` and `docker` with Homebrew. The living frame is stopped, which is the rule for installing.
2. **Build the unchanged player** from commit `75ff77ce2c` in a Debian 13 ARM container. Put it on the Go (memory layer only), restart the menu, and confirm the test still plays. This proves the tools and the library versions before anything is changed.
3. **Add `repeat`.**
   - Test on the Go: an 8-second clip with `repeat` 3, then another clip.
   - Count the plays from the player's status file, as in Stage 0.
   - The owner looks once.
   - Keep the change in this repository as a patch file against `75ff77ce2c`.
4. **Try the daily swap by hand** (feature 2) with existing clips.
5. **Make it permanent.** The owner runs one command on the Go with their password. It copies the changed player and the SSH host keys to the permanent layer and keeps the original as `lkg-player.stock`.

## Risks

- **Until step 5, a restart brings back the stock player.** It would ignore `repeat`, so the sleeping clip would play once. That is a safe fallback.
- **A firmware update would replace the player.** The patch is then applied again.
- **The Mac cannot show the Go's video.** Each try means copying to the Go and restarting the menu.
- **Library versions may differ** from the Go's. Step 2 would show that before any change is made.

## Cost

- **Money:** none.
- **Builder work:** one session for steps 1 to 4.
- **The owner:** one yes now, one look at step 3, and one command at step 5.

## Decision for the owner

- **May `colima` and `docker` be installed on the Mac with Homebrew** (about 1.5 GB, removable), so the builder can start steps 1 to 4?
- **Repeat count, not seconds:** I chose this because it is exact and matches how the owner described it. Seconds per clip would be the same size of change, if the owner prefers it.

## Progress log

### 01 Dec 2026, 07:44-08:08 EST (Go clock 12:44-13:08 UTC): steps 1 to 4 done, step 5 prepared (Opus 5.5 builder)

Details and numbers: `go-player/HANDOFF.md`. How to build, test and go back: `go-player/README.md`.

- **Step 1.** `colima` 0.10.3 and `docker` 29.10.1 installed with Homebrew (plus `lima`); about 3.6 GB on disk in all, more than the 1.5 GB estimated (the VM disk is 3.1 GB). The Go's new SSH key was checked (`SHA256:XIJaAJ…AeWA8`, as expected) and accepted. `colima stop` at the end.
- **Step 2.** The unchanged player built from `75ff77ce2c` in Debian 13 ARM; same 16 libraries and identical library package versions as the Go. On the Go it played the Stage 0 test exactly as before (8.46 s per clip).
- **Step 3.** `"repeat": N` works: `patches/0001-per-clip-repeat.patch`, 3 files, +16 −1 lines. Clip A with `repeat` 3 played 3 times (25.24 s and 25.34 s), then B once (8.47 s). Bad values are ignored with a warning (tested on the Go).
  - **Correction to this plan:** editing the sidecar *does* change the prepared-file key. `cache_key.c` hashes the sidecar's whole contents (L93-97), not only its name. Adding the line made the Go prepare A again (about 4 min 20 s). The menu uses the same key to delete unused files, so the player alone cannot change this. Three options are in `go-player/HANDOFF.md`: patch the key in both programs, keep the count in a separate file, or accept one preparation per edit. **The owner decides.**
- **Step 4.** `--prerender-item` works while the slideshow is on screen. It took 5 min 48 s for an 8.3 s clip, with at least 1,055 MB of memory still available. The show kept changing clips throughout, but each cycle ran about 1.5 % slow while the clip was being prepared. After a menu restart the new clip played at once, with no new preparation. So the daily swap needs no code change.
- **Step 5, not run.** Armbian's first-run script runs at every start, because it is enabled in the permanent layer and disables itself only in the memory layer. With `OPENSSHD_REGENERATE_HOST_KEYS=true` it deletes the SSH host keys and makes new ones. `go-player/install-permanent.sh` (also in `held/` on the Go) saves the player, saves the keys, and sets that line to `false`. The owner runs: `ssh -t -i ~/.ssh/living_frame_go lkg@lkg.local 'sudo bash /home/lkg/data/held/install-permanent.sh'`.
- **On the Go now:** our player (memory layer only). The show is A three times, then B, then C (C is a copy of A), about 42 s per loop. Nothing is committed in git.

### 01 Dec 2026, 08:09 EST: orchestrator review (Opus 5.5)

- Checked on the Go: the running player and `/home/lkg/bin/lkg-player` are the patched build (sha256 `06bc62d2…`); `media/` holds A (with `"repeat": 3`), B and C; `slideshow_duration=1`.
- Read the patch: it is small and keeps every clip without `repeat` on the old rule. It applies cleanly to a clean copy of `75ff77ce2c`.
- Corrected my earlier claim (above, and in `PLAN-clean-clip-changes.md`): the prepared-file key hashes the sidecar's contents, so editing `repeat` makes the Go prepare that clip once more. For a short clip that is about 4 minutes, and the count rarely changes. Decision for now: accept it. If the count is changed often, move it to a separate file read only by the player.
- `install-permanent.sh` read in full. One change: if `/media/root-ro` cannot go back to read-only at the end ("busy", as happened on 30 Nov), it now says so plainly instead of failing; the copy on the Go was updated (`bash -n` passes on both). Still untested; the owner runs it with their password.
- Waiting on the owner: look at the show (A three times, then B, then C, about 42 s a round; watch the joins), then run step 5 if it looks right.

### 01 Dec 2026, 08:14 EST: step 5 run by the owner

- The owner ran `install-permanent.sh` on the Go with their password; it finished without errors. The permanent layer now holds the changed player (`06bc62d2…`), with the original kept as `lkg-player.stock` (`f3fdfabd…`). It also holds the current SSH host keys (ED25519 `SHA256:XIJaAJ…`), with the old ones in `/media/root-ro/root/living-frame-stock/ssh/`, and `OPENSSHD_REGENERATE_HOST_KEYS=false`. `/media/root-ro` stayed writable until the next power-on (mount busy), which is harmless.
- This also confirms the Go's new `lkg` password works with `sudo` (open since flash day).
- Not yet checked: that both survive a restart of the Go.

### 01 Dec 2026, 08:27 EST: restart test passed

- The owner restarted the Go with `sudo reboot` (a restart as `lkg` without a password is refused; only power-off is allowed).
- After the restart, checked over SSH with strict host key checking:
  - The Mac connected with no warning; the ED25519 key is unchanged (`SHA256:XIJaAJ…`) and its file still dates from 12:34 UTC.
  - `OPENSSHD_REGENERATE_HOST_KEYS=false` is in effect, and `/media/root-ro` is read-only again.
  - The show started by itself within about a minute, with the changed player (`06bc62d2…`), playing A's prepared file (`58fdc619…`, the one with `repeat`) with no new preparation.
- Step 5 is done. Open: the owner's look at the show (A three times, then B, then C).

### 01 Dec 2026, 08:28 EST: owner's look

- Owner, watching the show after the restart: "Looks right". A plays three times, then B, then C, with clean joins. **Steps 1 to 5 are done.** Next: the weather show (`PLAN-weather-show.md`), now built as separate quilt clips with `"repeat"` in each sidecar.

### 01 Dec 2026, 09:18 EST: proposed feature 4, finished clips from the Mac with no preparing on the Go (not started)

- **The owner asked:** "Wasn't there a thing where the mac could pre-render it or something".
- **What the code shows:**
  - The Go's "preparing" turns a quilt clip into a finished, interlaced 1:1 video.
  - It then plays that file with drawing mode 4: graphics, which holds the last frame (`slideshow.c` L636-648).
  - A finished 1440x2560 clip sent straight from the Mac is the same kind of video, but it is played with mode 5: the video layer, which flashes black at a change (`slideshow.c` L513).
- **The change:** play finished clips with mode 4 as well. That is a few lines in `current_load_plain` (`slideshow.c` L486-523).
- **What it gives:**
  - The Mac makes the finished picture, as on the first night (66 views, with the Mac's calibration).
  - The Go prepares nothing, and a new clip plays as soon as it is copied.
  - Clip changes should hold the last frame, as quilt clips do [inference, to be seen on the Go].
- **Order:** test it in the Go's memory layer after the step 1 builder has finished with the Go. The owner runs `install-permanent.sh` again, with its new checksum, to keep it.
- **Unchanged either way:** both routes end as 4:2:0 video on the Go, so this does not by itself answer the fault the owner saw "on the screen in front of the cat".

- **01 Dec 2026, 09:19 EST:** the owner approved feature 4 ("Yes, add it"). It starts after the step 1 builder has finished with the Go.

### 01 Dec 2026, 09:20-09:40 EST (Go clock 14:20-14:40 UTC): feature 4, phase A (Opus 5.5 builder)

Details: `go-player/HANDOFF.md` (last section) and `go-player/README.md`. Nothing on the Go was changed; nothing committed.

- **Patch** `go-player/patches/0002-finished-clips.patch` (on top of 0001; `config.c`, `slideshow.c`; +78 −14):
  - A plain H.264 video exactly 2560 high and 1440 to 1472 wide is drawn with mode 4, like prepared clips. Other plain videos, HEVC and stills are unchanged. If mode 4 refuses the first frame, that clip falls back to mode 5.
  - A sidecar with `"finished": true` is treated exactly like no sidecar, except that `"repeat"` is read.
- **Build** [verified]: sha256 `0e5ee2b983f1a789…`; no new warnings (the stock build has the same two). Sidecar parsing tested in the build container.
- **Menu** [verified by reading]: unchanged and not rebuilt. Such a sidecar gives the same thumbnail as none, starts no preparing and deletes nothing.
- **Calibration** [verified]: the Mac's saved calibration and the Go's `visual.json` are the same device (LKG-E00000) with the same values to 32-bit precision (pitch, slope, center); all other fields are equal.
- **Open** [inference, to see in phase B]: whether the Go's GPU takes the 1440-wide frames on the graphics route (prepared files are always 1472 wide). If not, the fallback gives today's behaviour and the next step is a 1472-wide copy from the Mac.
- **Phase B is prepared** but not run: test clips, a watcher script and a plan, in the builder's scratch folder. `install-permanent.sh` now expects the new checksum and is safe to run again over 0001.

### 01 Dec 2026, 09:37-09:55 EST (Go 14:37-14:55 UTC): feature 4, phase B on the Go (Opus 5.5 builder)

Details: `go-player/HANDOFF.md`, "Feature 4, phase B". Nothing was committed and nothing was written under `/media/root-ro`; the only sudo was one menu restart.

- **Installed** [verified]: build `0e5ee2b9…` in the memory layer. Test clips `98-finished-a` (sidecar `"finished": true, "repeat": 2`) and `99-finished-b` (no sidecar) are added after the weather files. `held/install-permanent.sh` is updated (`bash -n` passes; not run).
- **Works** [verified]:
  - A plays exactly twice (16.9 s), then B (twice, under the 10 s rule).
  - No preparing: one player process, `cache/` unchanged.
  - The weather stills and both films play as before (round 162.9 s).
- **Not achieved** [inference from GPU memory and buffer measurements; the player's log line was not seen, the journal is root-only]:
  - The graphics route refused the 1440-wide frames (decoder stride 1440). The player fell back to the video layer for A and B.
  - So the black flashes at 98→99 and 99→01 are probably still there, as today [inference].
  - Likely cause: the GPU needs a 64-byte row pitch. The Go's own prepared files are 1472 wide.
- **Stopped there, as told.** The padded-1472 test needs the coordinator's yes.

### 01 Dec 2026, 09:55-10:06 EST (Go 14:55-15:06 UTC): feature 4, padded-1472 test (Opus 5.5 builder, coordinator's yes)

- **Made on the Mac** [verified]: the cat clip at 1472x2560, from the 4:4:4 reference, with 32 black columns on the right. Same settings as the Mac's main encode; the picture has the same quality as the 1440 clip (27.64 dB against 27.65 dB).
- **On the Go:**
  - A and B were replaced by the padded clips; the 1440-wide ones are in `held/feature4-1440/`. Then one menu restart.
  - **Graphics route: yes** [verified]. A's and B's frames are imported into the GPU exactly like a prepared clip's (12 × 5,520 KiB, 7 references each).
  - A plays twice (17.0 s), B twice; no preparing; one process; round 163.2 s.
- **Open: the owner's look** at the 07→98, 98→99 and 99→01 changes, at +129.2 s, +146.6 s and +163.2 s into a round. Rounds start at 15:03:13.7 UTC + k × 163.2 s.
- **For the Mac:** finished clips must be 1472 wide, padded on the right; `loops/make-loop.mjs` still makes 1440. Not changed here (the other builder's file).

### 01 Dec 2026, 10:17 EST: owner's look at feature 4 (1472-wide finished clips)

- The owner, watching the changes into, between and out of the two finished cat clips: "I don't think I see any black". **Feature 4 works:** finished clips from the Mac, 1472 wide, change with no black, need no preparing, and take `"repeat"` through a `"finished": true` sidecar.
- The loop maker now also writes this file (`--interlaced` gives `<name>-interlaced-<views>v-go-1472x2560.mp4`).
- Next: the owner runs `install-permanent.sh` again (already on the Go, checksum `0e5ee2b9…`) to keep the build across restarts.

- **01 Dec 2026, 10:20 EST:** the owner ran `install-permanent.sh` again. The permanent layer now holds the 0001+0002 build (`0e5ee2b9…`); `lkg-player.stock` (`f3fdfabd…`) and the host key are unchanged; `/media/root-ro` is read-only again. Not yet checked across a restart.

## Feature 5: double-wide finished clips, to stop the ghosting (plan, 01 Dec 2026, 13:15 EST, orchestrator Fable 5.2)

**The owner, after watching the reworked weather show:** "It looks pretty good but I am still getting some ghosting / tearing on the video". This is the fault noted on 30 Nov ("artifact almost like on the screen in front of the cat").

### What was found (Mac simulation and a read-only probe of the Go)

- **Cause: the video's colour format.** Every clip the Go can decode stores colour at half resolution (4:2:0). After weaving for the lens, the red, green and blue of one pixel belong to views about 3.6 views apart, and one pixel step is 10.7 views (6.15 pixels per lens, 66 views). So halving colour across 2 pixels shares it over about a third of the view cone.
- **Measured** on a test frame (number turned 30 degrees, clear, 66 views; `loops/tools/unweave.mjs`, which un-weaves a 1440x2560 picture into what one view sees and was checked against the quilt: 2.1 levels mean error, against 24 to 32 for the wrong formula variants): against the full-colour still, the video frame's sub-pixels are off by 6.8 levels on average; among bright sub-pixels by 15.1, and 13 % of them by more than 32.
- **What it looks like:** `reports/ghosting-2026-12-01/`. Through the full-colour still a view is clean. Through today's video the centre view has colour fringes on the digits' edges, and a side view (12 of 66) has plain ghost copies and dark ghost shadows beside the digits. Parts off the glass plane and side views are worst; a cat sitting at the glass is least affected.
- **The fix simulated:** a clip **2880 wide, every pixel column written twice**. Its colour plane is then 1440 wide: full colour resolution across, halved only down the rows, where neighbouring rows are 1.6 views apart. Un-woven, the ghost copies and fringes are almost gone (`view12-still-video-doublewide.png`: still | today's video | double-wide). Sub-pixel error falls to 4.4 on average, 8.8 among bright ones, 5.3 % over 32.
- **The Go can decode it:** a 10 s 2880x2560 H.264 clip (level 5.1, one reference frame, no B-frames, 51 Mbit/s) decoded on the Go's hardware at about 27 frames a second **while the player was decoding the show at the same time** (300 frames in 11.1 s, pipeline start included). A first try with three reference frames failed for memory only: the Go's video memory pool is 256 MB, each 2880x2560 buffer is 11 MB, and the running player held part of the pool. So reference frames must stay few.

### The change

1. **Sidecar:** `{"finished": true, "repeat": N, "wide": 2}`. Without `wide` nothing changes.
2. **Player (patch 0003):** a finished clip with `"wide": 2` is 2880x2560 and is drawn with its whole width squeezed onto the 1440-wide panel on the graphics route, each panel pixel sampled at the middle of its column pair (plain pixel-centre mapping does this). No other change in behaviour: repeat, no black between clips, 1472-wide finished clips as today.
3. **Encoding:** from the lossless woven picture, `scale=2880:2560:flags=neighbor`, then 4:2:0, H.264 High, BT.601 limited like today's clips, 30 frames a second, keyframe every 60, **few reference frames** (start with one and no B-frames; more only if the Go's memory allows), no padding (2880 is 45 x 64).

### Phase A (one Opus 5.5 builder): prove it on the Go, nothing permanent

- Build the player with patch 0003 and run it on the Go **without the permanent install** (as phases A and B of feature 4 did; `go-player/HANDOFF.md`). The installed player and `lkg-player.stock` stay as they are; after a restart of the Go the installed one is back.
- Render the weather clip twice (one turn, 14 s, 66 views, clear): **"72" in today's format** (1472 wide) and **"73" as double-wide**, so the owner can tell them apart. Put the pair on the Go alternating, each `repeat` 2. The six show clips move to `held/` right before the menu restart, and the way back is written down.
- Measure on the Go: frames shown a second for the wide clip (it must hold 30), memory (video pool and available), one player process, nothing prepared, no black at the change of clip.
- Not in phase A: the loop maker option, re-rendering the show, the permanent install. Those follow the owner's verdict.

### Risks

- The player may not hold 30 frames a second when it also has to draw the larger picture; then try H.265, or say so.
- Memory: 2880x2560 buffers are 11 MB each in a 256 MB pool.
- Files grow about 2.5 times (the show from 279 MB to roughly 700 MB; copying runs at about 1 MB/s).
- The simulation assumes the Go smooths colour between rows; if it does not, the result is the same or slightly better. Only the owner's eyes on the Go settle it.
- "Tearing" may also mean something this does not touch (a tear line during motion). If it remains after this, it is a separate fault.

### Correction, 01 Dec 2026, 13:33 EST: the fault the owner sees is mostly a decoder fault, not the colour format

The owner sent a film of the Go (7 s, the cat's jump through the wall): "You can see an example of it as it jumps in this video. It appears to be on the front surface of the screen. Not in any place in 3d space." Frame by frame it shows square blocks scattered over the lower picture as the cat launches, and bright specks that stay where the cat passed. That is damaged video, not smeared colour.

- **Reproduced on the Go without the owner.** The jump was cut out of `loops/out/weather-show/02-wake.mp4` without re-encoding (122 frames), decoded by the Go's hardware (`gst-launch-1.0 filesrc ! qtdemux ! h264parse ! v4l2slh264dec ! video/x-raw,format=NV12 ! filesink`) and compared frame by frame with a software decode. The first 15 frames are identical; from the jump on, the hardware's picture is wrong in the lower 45 % (values off by up to 211 of 255) and stays wrong until the next keyframe.
- **Cause: B-frames.** The same two seconds encoded five ways, frames the Go decodes wrongly out of 122: today's settings 79; `weightb=0` 95; `weightb=0:weightp=0` 105; `b-pyramid=none` 25 (the damage no longer spreads, the B-frames are still wrong); **`-bf 0` (no B-frames): 0.** Which part of B-frame decoding fails (the Go's GStreamer element or the Cedrus driver) was not looked into. The Go's own prepared clips use `-preset ultrafast`, which has no B-frames, which is why step 1's films were clean and why the fault came back with clips encoded on the Mac. This also explains the fault of 30 Nov ("almost like on the screen in front of the cat"): those were Mac-encoded clips too.
- **Fix:** every clip the Go decodes in hardware is encoded with `-bf 0` (about 14 % larger). No player change is needed for this.
- **Feature 5 (double-wide) is now the second, smaller matter.** The colour smearing is real in simulation and may be the coloured fringes the owner's film also shows round the cat, but it is not what they were pointing at. Phase A carries on with both test clips encoded without B-frames, so the owner compares colour only; whether to keep going with it is theirs to say after seeing the show without the decoder fault.
- **Lesson for the orchestrator:** the first diagnosis was made from the owner's words alone and a builder was started on it. A film of the fault came first in value and should have been asked for first.

### Feature 5, phase B: double-wide becomes the way the show is made (plan, 01 Dec 2026, 14:32 EST, orchestrator)

**The owner, after watching a round on the Go (the fixed show, then 72 and 73):** "Jump clean, 73 better". So the B-frame fix is confirmed by eye, and the double-wide format is wanted.

**Steps, one Opus 5.5 builder:**
1. **Loop maker, wide finished clips.** An option on both the timeline take (`--timeline`) and `--interlaced` that encodes the Go's clips double-wide from the take's lossless master, the way 08 was made: luma columns doubled (`neighbor`), colour planes taken at full width with rows averaged in pairs, 4:2:0, H.264 High, `-bf 0`, one reference frame, keyframe every 60, BT.601 limited, 2880x2560, sidecar `{"finished": true, "repeat": N, "wide": 2}`. Pure parts tested (arguments, sidecar, refusal of a lossy source). The 1472-wide output stays the default until the permanent install is done; say in `loops/README.md` when to use which.
2. **Choose the quality by measurement on the Go.** The busiest clip, `02-wake`, at CRF 14, 17 and 20 (or as many as needed): frames shown a second with our test-build method. Use the best quality that holds at least 29.0 a second (today's 1472 clips run 29.2 to 29.4), for all six clips. If none holds 29.0, report and use CRF 20.
3. **Re-render the show double-wide** (same timeline, `weather-show/show-timeline.json`) and put it on the Go as 01 to 06. 07 and 08 come off. Old clips to `held/` right before the menu restart. Check every clip's busiest 2 seconds on the Go for wrong frames (frame grabs, since a second decoder cannot run beside the player), joins and loop closure on the Mac, and one round's timing.
4. **Make the permanent install ready, but do not run it.** `go-player/install-permanent.sh` expects the 0003 build (`ec0486b9…`) instead of 0002; the old checks and the stock backup stay; a line in `go-player/README.md` says what it changes. Copy the script to `/home/lkg/data/held/` on the Go. The owner runs it with their password (as on 1 Dec); until then a restart of the Go brings back 0002, which draws wide clips wrongly, so the 1472-wide show must be kept in `held/` as the fallback, with the one command to swap it back written down.

**Done means:** loop maker tests pass; the quality table from step 2; the six wide clips on the Go and measured; sizes, copy time and one round's timing; the install script ready on the Go and not run; `go-player/HANDOFF.md` and `weather-show/HANDOFF.md` dated sections; nothing committed by the builder.

**Rules as before:** nothing permanent on the Go, the menu restart is the only sudo, colima stopped at the end, no commits, never open the secret files, tight report.
