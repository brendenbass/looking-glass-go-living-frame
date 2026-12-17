# go-player: our build of the Looking Glass Go's slideshow player

The Go runs the OpenGlass community firmware. Its slideshow is one program,
`/home/lkg/bin/lkg-player`, open code (GPL-3.0) from
https://github.com/megabitsenmzq/OpenGlass-Go-Apps. This folder rebuilds it on
the Mac with our changes, kept as patches against upstream commit
`75ff77ce2c1d5e7bb9bd60211efffee0801ccad8` (25 Nov 2026, 14:28 UTC). The
Go's own player is very likely built from this commit [inference: its file is
dated 25 Nov 14:48 and is 681,008 bytes; our unchanged build is 681,000 bytes
and links the same 16 libraries].

| File | What it is |
|---|---|
| `Dockerfile` | Build environment: Debian 13 "trixie" for ARM64, the Go's own system, with the libraries the player links to. |
| `build.sh` | One command: clone upstream (if needed), take a clean copy of the pinned commit, apply `patches/*.patch`, `make` inside the container (no network). |
| `patches/0001-per-clip-repeat.patch` | Adds `"repeat": N` to the clip's sidecar (see below). |
| `patches/0002-finished-clips.patch` | Finished clips from the Mac: drawn like the Go's own prepared clips (no black at a change), and `"finished": true` sidecars that carry `"repeat"` (see below). Needs 0001. |
| `patches/0003-double-wide-finished-clips.patch` | `"wide": 2` in a finished clip's sidecar: a 2880x2560 clip squeezed onto the 1440-wide screen, so its colour keeps full resolution across (see below). Needs 0002. `install-permanent.sh` expects this build (not yet run by the owner). |
| `patches/0004-screen-off.patch` | Screen off and on from a state file, `$XDG_RUNTIME_DIR/lkg-screen` (see below). Needs 0003. Tried on the Go and made permanent by the owner on 3 Dec 2026 (`HANDOFF.md`). |
| `patches/0005-hevc-finished-clips.patch` | Finished H.265 clips decoded in hardware and drawn like finished H.264 clips, never prepared (see below). Needs 0004. Tried on the Go and made permanent by the owner on 3 Dec 2026: the Go's permanent player is this build (`6235bd95…`). |
| `patches/0006-play-list.patch` | Play requests from a file, `$XDG_RUNTIME_DIR/lkg-play` (play a clip and stay on a range, the whole round, pause, resume), and what plays now in `$XDG_RUNTIME_DIR/lkg-playing`, for the Apple Home player (see below). Needs 0005. Built and tested in the container on 15 Dec 2026, **not yet tried on the Go**; `install-permanent.sh` is prepared for it but not run. |
| `test/` | Tests run in the build container by `build.sh --test`: `screen_state_test.c` (0004's state file), `hevc_check_test.c` with `hevc_check_vectors.h` (0005's H.265 stream check), `play_request_test.c` (0006's request and state files). |
| `install-permanent.sh` | For the owner, run on the Go with their password: makes the changed player and the SSH host keys permanent. |
| `HANDOFF.md` | What was done and verified on 01 Dec 2026. |
| `upstream/`, `out/` | The clone and the build output. Not in git (`.gitignore`). `out/lkg-player-0003` is the 0001-0003 build (`ec0486b9…`), kept when 0004 was built; `out/lkg-player-0005` (`6235bd95…`) and `out/lkg-player-0006` (`3a4ccce2…`) in the 0006 builder's worktree. |

## The change: a repeat count for each clip

A video clip's sidecar (`<clip>.mp4.json`) may hold, at the top level:

```json
{ "movie": true, "quilt_settings": { ... }, "repeat": 20 }
```

- The clip then plays exactly 20 times in a row (rewinding the open clip, no
  black frame) and the slideshow moves on, whatever the global slideshow time is.
- Without `repeat`, nothing changes. Still images ignore it. Manual mode is unchanged.
- A bad value (0, negative, a fraction, text) is ignored, with a line in the
  player's log (`journalctl -u lkg-menu`, needs the password) saying so.
- **Changing the number makes the Go prepare that clip again** (about 30 s of
  preparing per second of video), because the Go's cache key hashes the whole
  sidecar file, not just its name (`lkg-menu/src/cache_key.c` L93-97). The
  menu uses the same key to delete unused prepared files, so this cannot be
  changed in the player alone. See `HANDOFF.md`.

## The change: finished clips from the Mac (0002)

A finished clip is a video already interlaced for this Go, 1440x2560 H.264, as
`loops/make-loop.mjs --interlaced` makes it. The Go prepares nothing for it.

- **Drawing.** A non-HEVC video exactly 2560 high and 1440 to 1472 wide is now drawn
  like a prepared clip: through the graphics route (mode 4), one video pixel per
  screen pixel, so the last frame stays on screen at a change of clip. Before, it
  went to the video layer (mode 5), which is switched off between clips (black).
  Other plain videos (any other size, HEVC) still use the video layer, scaled as before.
  If the graphics route refuses a video, the player falls back to the video layer for
  that clip and logs `graphics route failed`.
- **Sidecar.** `{ "finished": true, "repeat": 2 }` beside `clip.mp4` makes the clip play
  exactly as with no sidecar (no preparing, no quilt settings read), but `"repeat"` counts.
  `"finished"` counts only at the top level. A clip with no sidecar needs no change.
- **The menu is unchanged.** It reads only `viewX`/`viewY`/`aspect`/`duration` from a
  sidecar for thumbnails (absent here, so the defaults give the same thumbnail as with
  no sidecar), and its cache clean-up keeps nothing for such a clip because nothing is prepared.
- Changing `"repeat"` in a finished clip's sidecar costs nothing: there is no prepared file.

## The change: double-wide finished clips (0003)

H.264 on the Go stores colour at half resolution (4:2:0), which smears colour across about a third
of the lens's view cone (the ghosting, `PLAN-go-player-features.md`, Feature 5). A double-wide clip
is the finished picture at 2880x2560, every column written twice, so its colour plane is 1440 wide:
one colour sample per screen column.

- **Sidecar:** `{ "finished": true, "repeat": 2, "wide": 2 }`. `"wide"` counts only in a finished
  sidecar, at the top level; 1 is the same as no key; any other value is ignored with a log line.
- **Drawing:** a non-HEVC video exactly 2880x2560 with `"wide": 2` takes the graphics route (mode 4).
  The shader's one-to-one mapping is given the width in screen columns (2880 / 2), so each screen
  pixel samples the middle of its pair of video columns and its own colour sample. If the graphics
  route refuses it, the video layer squeezes the whole width onto the screen (untested). A clip with
  `"wide": 2` of any other size is played as without it, with a log line.
- **Encoding:** no B-frames (the Go's decoder mis-decodes them) and **one reference frame**: the
  decoder's buffers are 11 MB each at this size, in a 256 MB pool (CMA) shared with the screen.
- Clips without `"wide"` take exactly the old code paths (the new value is 0 there, and every
  change multiplies or divides by 1).
- **The installed (permanent) player ignores `"wide"`.** After a restart of the Go it would show a
  2880-wide clip on the video layer, centre-cropped (the wrong picture), so take such clips out of
  `media/` before the Go restarts, until 0003 is made permanent. The 1472-wide show is kept on the
  Go for that (`HANDOFF.md`, Feature 5 phase B, the swap-back command).

## The change: screen off (0004)

The Go's backlight goes dark when the HDMI signal stops (tested 1 Dec 19:33,
`reports/screen-off-and-home-2026-12-01.md`). With 0004 the player switches the signal itself,
driven by a state file, so the Mac can turn the screen off and on over ssh
(`PLAN-screen-switch.md`, "The contract between the two parts").

- **The file:** `$XDG_RUNTIME_DIR/lkg-screen`, on the Go `/run/user/1000/lkg-screen` (the menu
  service sets the variable). First word `off`: dark. Anything else, an empty file or no file: on.
  Only the first 64 bytes are read; a folder, FIFO or unreadable file counts as on. Writers replace
  it whole (a hidden temporary file in the same folder, then `mv`). Without `XDG_RUNTIME_DIR` the
  feature is off.
- **When it is read:** right after the first frame is on screen, then about once a second.
- **Off:** the clip is held as the play/pause button holds it, but with no pause mark and without
  touching the user's own pause. Nothing is shown any more (no page flip, no mode set, no video-layer
  update, no progress-bar or error frame), then the connector's `DPMS` property goes to Off.
  A clip being prepared goes on preparing.
- **On:** `DPMS` On (if that fails, a mode set with the last frame), then the current picture is
  drawn again and the clip goes on from where it stopped, its clock moved on by the time it was dark.
- **A button while dark** (play/pause, previous, next) only lights the screen, and the player writes
  `on` to the file, so the Mac sees it. The back button is handled by the menu, not the player:
  it leaves the show, and the menu appears lit.
- **Leaving** (end, SIGTERM, error): `DPMS` On first, so the menu is never left dark. The file is
  left as it is: after a menu restart while it says `off`, the first frame shows, then it goes dark.
- **Errors:** if `DPMS` cannot be found or set, one line in the log, the screen stays on and the show
  goes on. A failed wake is retried every second while the file says `on`.
- **Log lines** (`journalctl -u lkg-menu`): `lkg-player: screen switch reads …` at the start, then
  one line per change: `screen off (state file: off)`, `screen on (state file: on)`,
  `screen on (button)`, `screen on (leaving)`, or `screen stays on …` / `screen did not come back …`.
- **The real state** is `/sys/class/drm/card0-HDMI-A-1/dpms` (`Off`/`On`). Its `enabled` file stays
  `enabled` while dark (it read `disabled` in the Sway test, which removes the output altogether).
- Other modes (single clip, `--prerender`) are unchanged.

## The change: finished H.265 clips (0005)

The Go decodes H.265 in hardware faster than H.264 and frame for frame the same as the Mac
(`reports/h265-decode-test-2026-12-03.md`). Without 0005 the player treats every H.265 clip as a
phone video: it prepares it (decodes and re-encodes it to H.264, minutes per clip) before showing
it. With 0005 a finished H.265 clip is played as it is, like a finished H.264 clip.

- **Which clips:** a finished sidecar (`"finished": true`), and an MP4 whose `hvcC` box says
  Main profile, 4:2:0, 8-bit, no frame reordering (`sps_max_num_reorder_pics` 0, so no B-frames)
  and a coded picture exactly the sample entry's size (no conformance-window cropping), and of a
  finished clip's size: 1440 to 1472 x 2560, or 2880 x 2560 with `"wide": 2`. The loop maker's
  `--hevc` makes such clips. They take the graphics route (mode 4) through the same DMA-BUF import
  as H.264; the pipeline is `h265parse ! v4l2slh265dec` in place of `h264parse ! v4l2slh264dec`.
- **Anything else is unchanged:** any other H.265 clip (a phone video, a clip with B-frames, Main
  10, 4:4:4, a cropped or other-sized picture) is prepared as before, with one log line saying why
  (`lkg-player: <file> is H.265 but <reason>; it is prepared as before`). H.264 clips take exactly
  the old paths.
- **The decoder:** GStreamer's `v4l2codecs` plugin registers `v4l2slh265dec` from the video
  device when it is scanned. The registry cache in the Go's read-only layer was written without
  that device and lists no hardware decoders; each boot the first GStreamer user rescans the plugin
  into the memory layer, and the decoders appear (seen on 3 Dec 2026). As a backstop, if
  `v4l2slh265dec` is missing, the player loads `v4l2codecs` itself (`gst_plugin_load_by_name`),
  which registers what the device offers whatever the cache says, and logs it. If the decoder
  is still missing, the clip fails with "The hardware H.265 decoder (v4l2slh265dec) is not
  available" and the show goes on with the next clip.
- **Log lines** (`journalctl -u lkg-menu`): `Finished video through the graphics route (mode 4,
  double-wide, H.265): …` and `lkg-player: H.265 decoded in hardware (level 5.0, 3 pictures held,
  mode 4): …`; on a failure `lkg-player: H.265 hardware decoding failed for …`.
- **The installed (permanent) player does not have 0005.** After a restart of the Go it would
  prepare each H.265 clip (minutes each, a cache file of about the clip's size in H.264), so take
  H.265 clips out of `media/` before the Go restarts, until 0005 is made permanent.
- Single-clip mode takes the same rule (the video layer, as for H.264 there). `--prerender` and
  `--prerender-item` skip such clips, as there is nothing to prepare.

## The change: play requests (0006)

For the Apple Home player (`PLAN-home-player.md`, "How it works"): the helper on the Go chooses
what plays through one file, and reads what plays from another. Both are in `$XDG_RUNTIME_DIR`,
on the Go `/run/user/1000/`, as the screen switch's file is. Without `XDG_RUNTIME_DIR` the feature
is off.

- **`lkg-play`, written by the helper:** one line, replaced whole (a hidden temporary file in the
  same folder, then `mv`). The player looks about four times a second, also while the screen is
  dark or paused, takes the file (renames it to `.lkg-play.<pid>.taken`, reads it, removes it), then
  carries it out. The words:
  - `play <first> <from> <to>`: change to `<first>` now, then stay within `<from>`..`<to>`: when
    `<to>` has ended (all its repeats), `<from>` follows. A view: its arriving clip, then its staying
    clip twice. A still: the same name three times. A range may wrap past the end of the list. After
    `<first>`, if it lies outside the range, `<from>` follows directly (clips between are skipped).
  - `all <first>`: change to `<first>` now, the round unlocked. `all`: the round unlocked, from the
    clip playing.
  - `pause`, `resume`: the user's pause, as the play/pause button makes it (the pause mark).
  - `play` and `all <first>` leave the clip playing: a pause is lifted, as when a track is chosen in
    a music player. `all` alone does not touch the pause.
  - Naming the clip already playing does not load it again: it goes on from where it is, now held
    (or unlocked). Naming one that failed to load loads it again.
- **Names** are the media files' names as the menu lists them: the last part of a playlist entry,
  without the `.json` the menu adds (`03-temps-stay.mp4`; `03-temps-stay.mp4.json` is accepted
  too). Exact bytes, case counts. Names are separated by one space. **A name may contain spaces:**
  the request is split where all three parts are names in the playlist; if no split fits, or more
  than one does, it is refused. If the exact text fits nothing, it is tried again without blanks at
  its ends. With the same name in two folders, the first in the list counts. A name ending in a
  carriage return, or containing a line end, cannot be named.
- **Refused** (one log line, the file removed, nothing else changes): an unknown word (`PAUSE`,
  `next`), a name not in the playlist, words after `pause`/`resume`, a NUL byte, no line end within
  the first 1,024 bytes, a FIFO, socket or device, a link to nothing, an unreadable file. Only the
  first 1,024 bytes are ever read, and only the first line counts. A half-written file (written in
  place rather than replaced) is read as it stands, which at worst is refused. **A folder** at that
  name is left alone (logged once). A link to a request is read through, as 0004 reads `lkg-screen`;
  the link is removed, not what it points to.
- **At the start** a `lkg-play` left from before is removed, not obeyed, so a menu restart (the
  05:00 run, the village's switches) goes back to the whole round.
- **`lkg-playing`, written by the player** (replaced whole, mode 0644) at its start (after the first
  clip is set up) and at every change of clip, pause or hold, and again after every request carried
  out: `<name> playing|paused all|held`, one line. The name may contain spaces: the last two words
  are the state. `paused` is the user's pause (button or request), not the screen switch. The file
  is left as it is when the player leaves (so a menu restart does not make it vanish); after the
  back button it is out of date until the show starts again. A failed write is logged once and
  tried again a second later.
- **The buttons work as before.** Previous/next while held move one clip and unlock the round;
  play/pause pauses and keeps the hold. While the screen is dark a button only lights it (0004).
- **A change of clip by request is the buttons' own change** (one function, `change_clip`): the
  background worker and the decoder are stopped, then the new clip is loaded, so no two decoders
  are open at once. A held one-clip range is played again as a sidecar repeat is: rewound, not
  loaded again, so it is exactly as smooth as `"repeat"`. A held still stays without being loaded
  again.
- **With the screen dark** (0004) a request is carried out and the screen stays dark: a new clip is
  loaded held; the helper wakes the screen through `lkg-screen`. Pause and resume while dark keep
  the clip's clock right (`play_pause_start`).
- **Log lines** (`journalctl -u lkg-menu`): `lkg-player: play requests read from …, state written
  to …` at the start; `a play request left from before the start was removed, not obeyed`;
  `play request "<line>": changing clip` / `: that clip is playing already` / nothing more for
  `all`, `pause`, `resume`; `play request ignored (<reason>): "<line>"`; `could not write …`.
- **Without any request** the player behaves as 0005, but for the start line in the log, one look
  at a missing file four times a second, and `lkg-playing`.
- **The installed (permanent) player does not have 0006.** After a restart of the Go nothing reads
  `lkg-play` and `lkg-playing` is gone (`/run` is emptied), which the helper reads as an older
  player.

## Build

Needs `colima` and `docker` (Homebrew). From the repository root:

```sh
colima start --cpu 4 --memory 3 --disk 20   # once per session; about 30 s
./go-player/build.sh                         # -> go-player/out/lkg-player (+ .info with sha256)
./go-player/build.sh --no-patches            # the unchanged player, for comparison
./go-player/build.sh --test                  # the tests in test/, against the patched source
colima stop                                  # frees the VM's memory
```

The first build pulls `debian:trixie` and installs the build packages (about a
minute); later builds take about 20 s.

Since 1 Dec 2026 (0004) the source goes into the container through a pipe and the
program comes back the same way, not through a shared folder: colima's shared folders
can show a folder that was just deleted and made again in its old state (builds and
tests failed with "No such file" when run one after the other). The program is byte for
byte the same (the unchanged build still gives `c3e42d13…`). `out/src` is still the
prepared source, for reading; make's output is in `out/build.log`.

## Install for a test (memory layer only; a restart of the Go undoes it)

```sh
K="-i $HOME/.ssh/living_frame_go"
scp $K go-player/out/lkg-player lkg@lkg.local:/home/lkg/bin/.lkg-player.new
ssh $K lkg@lkg.local 'cd /home/lkg/bin && chmod 755 .lkg-player.new &&
  ! ldd .lkg-player.new | grep "not found" &&
  mv .lkg-player.new lkg-player && sudo -n systemctl restart lkg-menu.service'
```

`mv` over the running file is safe. The menu restart is the only sudo command
that needs no password. Check the running player is the new one:
`sha256sum /proc/$(pgrep -x lkg-player)/exe` against `out/lkg-player.info`.

## Go back to stock

- **Without a password:** a backup of the original is at
  `/home/lkg/data/held/lkg-player.stock` (that disk cannot run programs, so copy it back):

  ```sh
  ssh $K lkg@lkg.local 'cp /home/lkg/data/held/lkg-player.stock /home/lkg/bin/.lkg-player.new &&
    chmod 755 /home/lkg/bin/.lkg-player.new && mv /home/lkg/bin/.lkg-player.new /home/lkg/bin/lkg-player &&
    sudo -n systemctl restart lkg-menu.service'
  ```

  Stock checksum: `f3fdfabd04658f53427596873975a9058e5b6c58973df6601873eae45fb0fea3`.
- **Or restart the Go,** before `install-permanent.sh` has been run.
- **Back to the 0005 build** (the permanent player since 3 Dec, before the play requests) after a
  0006 trial, without a password: the install commands above with `go-player/out/lkg-player-0005`
  (sha256 `6235bd95…`, in the main checkout's `out/`), then remove the play files so the Home
  helper sees an older player:
  `ssh $K lkg@lkg.local 'rm -f /run/user/1000/lkg-playing /run/user/1000/lkg-play'`.
  Or restart the Go (the owner), which does both.
- **Back to the 0003 build** (before the screen switch) without a password: the same commands with
  `go-player/out/lkg-player-0003` (sha256 `ec0486b9…`), or on the Go copy
  `/home/lkg/data/held/lkg-player-0003` in place of the `scp`.
- **Back to the 0001 build** (repeat only) without a password: the same commands with
  `go-player/out/lkg-player-0001` (sha256 `06bc62d2…`, also the permanent player since 01 Dec 08:14 EST).
- **After `install-permanent.sh`:** the original is kept as
  `/media/root-ro/home/lkg/bin/lkg-player.stock`; putting it back needs the
  password (remount `/media/root-ro` read-write, copy it over `lkg-player`).

## Make it permanent (owner only, with the password)

```sh
scp -i ~/.ssh/living_frame_go go-player/install-permanent.sh lkg@lkg.local:/home/lkg/data/held/
ssh -t -i ~/.ssh/living_frame_go lkg@lkg.local 'sudo bash /home/lkg/data/held/install-permanent.sh <sha256> <fingerprint>'
```

`<sha256>` is your build's, in `go-player/out/lkg-player.info`. `<fingerprint>` is your Go's:
`ssh -i ~/.ssh/living_frame_go lkg@lkg.local 'ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub'` (the `SHA256:…` part).

It stops without changing anything if the running player or the SSH host key
is not the one it expects (for example after a restart). Safe to run twice, and
safe over an earlier permanent build: it keeps the existing `lkg-player.stock`
and only replaces `lkg-player`.

**Since 15 Dec 2026 the script in git expects the 0001 to 0006 build (`3a4ccce2…`): prepared, not
run.** Copy it to the Go only after the 0006 trial has passed and the owner agrees.
- The 0005 build (`6235bd95…`) was made permanent by the owner on 3 Dec, 13:17, with the version
  before this one; the 0004 build (`edb7f2b5…`) on 3 Dec, 11:33; the 0003 build (`ec0486b9…`) on
  1 Dec, 15:44.
- The other checks (host key, overlay) and the stock backup are unchanged.
- The copy in `held/` on the Go is the 0005 version, as far as the notes say (not looked at on
  15 Dec: the 0006 builder did not connect to the Go).
