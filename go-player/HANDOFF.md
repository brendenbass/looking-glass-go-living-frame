# go-player handoff: steps 1 to 4 of PLAN-go-player-features.md

Builder: Claude Opus 5.5, 01 Dec 2026, 07:44 to 08:10 EST (Go clock 12:44 to 13:10 UTC).
Brief: `PLAN-go-player-features.md`, owner's yes of 01 Dec 07:4x ("Yes, go ahead").
Marked **[verified]** = measured or seen in output; **[inference]** = reasoned, not seen.

## What was done

1. **Tools.** `brew install colima docker` (pulled `lima` 2.3.0 as their only
   dependency; colima 0.10.3, docker CLI 29.10.1). `colima start --cpu 4 --memory 3 --disk 20`
   (aarch64 VM). Nothing else installed. The living frame was stopped
   (`./frame status`: "The frame is not running") [verified].
2. **Go's SSH host key.** Removed the old `lkg.local` entry (`192.168.1.20` had
   none), scanned the Go's key: `SHA256:PUT-YOUR-OWN-GO-KEY-FINGERPRINT-HERE`,
   exactly the expected one, then added it to `~/.ssh/known_hosts` [verified].
3. **Unchanged player built and run on the Go.** Clone at
   `go-player/upstream/`, commit `75ff77ce2c1d5e7bb9bd60211efffee0801ccad8` [verified].
   Built in `debian:trixie` arm64 with `go-player/build.sh --no-patches`
   (sha256 `c3e42d13…a87d3f1b`, 681,000 bytes). Installed, menu restarted at
   12:48:16 UTC; the running player's `/proc/<pid>/exe` had that checksum and the
   two clips alternated every 8.46 to 8.47 s (Stage 0 measured 8.45 s) [verified].
4. **`repeat` added** (`patches/0001-per-clip-repeat.patch`, 3 files, +16 −1 lines),
   built with `go-player/build.sh` (sha256 `06bc62d2…a8628a1`), installed, and
   `"repeat": 3` added to clip A's sidecar. Menu restarted at 12:51:10 UTC [verified].
5. **Daily swap without a progress bar** tried with `--prerender-item` (below).
6. **Step 5 prepared, not run:** `go-player/install-permanent.sh`.

## Library check [verified]

- The Go: `Armbian-unofficial 26.11.0-trunk trixie`, Debian 13, glibc 2.41-12+deb13u4.
  Build container: Debian 13, glibc 2.41-12+deb13u5.
- Our build and the Go's own player need the same 16 libraries (`readelf -d`, both
  binaries): libgbm.so.1, libEGL.so.1, libGLESv2.so.2, libpng16.so.16, libjpeg.so.62,
  libheif.so.1, libgstapp/allocators/video/gstreamer-1.0.so.0, libdrm.so.2,
  libgobject/glib-2.0.so.0, libswscale.so.8, libm.so.6, libc.so.6. Highest glibc
  symbol version needed: GLIBC_2.38 (both).
- Package versions of all 11 library packages are identical in the container and
  on the Go (libgbm1 25.0.7-2+deb13u1, libgstreamer1.0-0 1.26.2-2, libheif1
  1.23.6-2~deb13u1, libswscale8 7:7.1.5-0+deb13u1, …).
- `ldd` on the Go for both builds: 45 libraries resolved, none "not found".

## Step 3 results: repeat

**Plays [verified, `/proc/<pid>/fdinfo` read position of the open prepared file, polled every 50 ms].**
A "rewind" is the read position jumping back to the start of the same file.

| | A play 1 | A play 2 | A play 3 | A total | then B |
|---|---|---|---|---|---|
| Cycle 1 (12:55:31) | 8.48 s | 8.38 s | 8.47 s | **25.34 s** | 8.48 s |
| Cycle 2 (12:56:05) | 8.40 s | 8.45 s | 8.39 s | **25.24 s** | 8.47 s |

So A plays exactly 3 times (2 rewinds, then a change to B's file and index 1), B
once, and so on. The global slideshow time is still 1 s.

**Bad values [verified on the Go].** Sidecars in `/tmp` with no media beside them,
fed to the installed player's `--prerender-item` (it parses the sidecar, then stops
at "media not found"; nothing prepared, 0 files written):
- warning printed for `0`, `-2`, `2.5`, `"3"`, `true`, `null`:
  `lkg-player: ignoring invalid repeat in <path> (must be a whole number of at least 1)`;
- no warning for `3`, `1`, `1e1`, no `repeat`, or `repeat` inside `quilt_settings`
  (ignored: only the top level counts).
- In the slideshow the warning goes to the menu service's journal, which only
  root can read (`lkg` is not in `systemd-journal`).

**Not as planned: editing the sidecar DOES change the cache key [verified].**
- Adding `"repeat": 3` made the Go prepare clip A again: new prepared file
  `58fdc61958352233.mp4` (12:51:11 to about 12:55:30 UTC, **about 4 min 20 s**,
  progress bar on screen [inference from code]). The old `16a5eee697c0d1d5.mp4` is now unused.
- Cause: `lkg_cache_media_hash()` hashes the media path, size and time, the
  sidecar's path **and the sidecar's whole contents** (`lkg-menu/src/cache_key.c`
  L93-97, `cache_hash_file(&hash, json_path)`). The plan read only L78-80.
- **It cannot be fixed in the player alone:** the menu computes the same key to
  decide which prepared files to keep (`gallery.c` L1217-1225) and deletes the rest.
  A player-only change would make the menu delete the player's files.
- Options (not done; need a decision):
  1. Change `cache_key.c` to leave the top-level `repeat` out of the sidecar hash,
     and install a rebuilt `lkg-menu` too (same build, one more file; the owner's
     yes covered `lkg-player` only).
  2. Keep the count in a separate small file beside the clip (for example
     `01-sleep_….mp4.repeat`), read by the player only. Player-only, but not the
     "line in the sidecar" the owner was told about.
  3. Accept it: each change of the number costs one preparation of that clip
     (about 30 s per second of video; about 7.5 min for a 15 s sleep clip).

## Step 4 results: preparing a new clip in the background

Clip C = a byte copy of A, `media/03-quilt-c_qs8x6a0.5625.mp4`, with B's sidecar
(no `repeat`), both copied under a temporary name and renamed (12:57:27 UTC). The
running slideshow did not notice it: same player process, playlist still A and B [verified].

Then, on the Go, detached:
`/home/lkg/bin/lkg-player --prerender-item /home/lkg/data/media/03-quilt-c_qs8x6a0.5625.mp4.json --calibration /run/lkg/visual.json --cache-dir /home/lkg/data/cache`

- **It works while the slideshow has the screen [verified].** Exit 0; wrote
  `cache/1e7fa7f4ddfc5039.mp4` (37,170,474 bytes, the same size as the others)
  and the thumbnail.
- **Time: 5 min 48 s** (12:57:42.7 to 13:03:30.5 UTC) [verified]. Slower than the
  4 min 7 s to 4 min 21 s when the slideshow prepares a clip itself with the
  progress bar up (Stage 0, and A this morning). The player's own report: 343 s,
  0.73 fps, of which 327 s is reading pixels back from the GPU.
- **Memory [verified, `free -m` every 5 s, 68 samples]:** before 351 MB used,
  1,628 MB available (of 1,979). During: at most 924 MB used, at least 515 MB free
  and 1,055 MB available. Load average peaked at 3.64. No swapping problem seen.
- **The slideshow kept changing clips throughout [verified].** 8 full cycles
  (A three times, then B) during the preparation, none skipped, no stall, no
  progress bar state (same player, index kept moving).
  - A cycle took **34.2 to 34.4 s** during the preparation against **33.7 to 33.8 s**
    without it: about 0.5 s (1.5 %) longer, single plays 8.4 to 8.75 s instead of
    8.38 to 8.48 s. So some frames were shown a little late [inference]. Whether that
    is visible (a small stutter) needs the owner's eye; it only happens while a clip
    is being prepared.
- **After a menu restart (13:04:17 UTC), C plays straight away [verified]:**
  the playlist lists A, B, C; at index 2 the player opened `1e7fa7f4ddfc5039.mp4`
  directly (13:04:54.9); C played 8.49 s and 8.47 s; no second `lkg-player`
  process in 77 checks over 45 s; no new or temporary cache files.
  - Measured cycle after the restart: A 25.25 s (3 plays), B 8.48 s, C 8.49 s;
    42.2 s in all.
- So the daily swap needs **no code change**: copy in, `--prerender-item` in the
  background, move yesterday's clip to `held/`, restart the menu once.

## Step 5: prepared, NOT run

**What makes the SSH host keys change at every start [verified by reading, nothing changed]:**
- `armbian-firstrun.service` is enabled in the permanent layer
  (`/media/root-ro/etc/systemd/system/multi-user.target.wants/armbian-firstrun.service`).
- `/etc/default/armbian-firstrun` line 6 says `OPENSSHD_REGENERATE_HOST_KEYS=true`,
  so `/usr/lib/armbian/armbian-firstrun` L109-113 runs `rm -f /etc/ssh/ssh_host*`
  and `dpkg-reconfigure openssh-server` (new keys).
- At its end it runs `systemctl disable armbian-firstrun` (L290), but that only
  removes the link in the memory layer, so it runs again at the next start.
  It ran this boot (its log says "Recreated SSH keys"); the keys in `/etc/ssh`
  are dated 12:34 UTC today, while the permanent layer still has keys from 1 Nov.
- `sshd-keygen.service` (`ssh-keygen -A`, first boot only) did not run this boot.

**`go-player/install-permanent.sh`** (copy also at `/home/lkg/data/held/install-permanent.sh`
on the Go, checked with `bash -n`, not run). The owner runs:

```
ssh -t -i ~/.ssh/living_frame_go lkg@lkg.local 'sudo bash /home/lkg/data/held/install-permanent.sh'
```

It checks first that the running player is our build (`06bc62d2…`) and the
host key is `SHA256:XIJaAJ…AeWA8`, and stops if not (a restart before step 5
brings back the stock player and new keys; then reinstall the build, accept the
new key, and update `KEY_FP` in the script). It then remounts `/media/root-ro`
read-write (and back to read-only on exit), keeps the original player as
`/media/root-ro/home/lkg/bin/lkg-player.stock`, installs ours, keeps the old keys
and the original `armbian-firstrun` defaults in `/media/root-ro/root/living-frame-stock/`,
copies the current host keys in, and sets `OPENSSHD_REGENERATE_HOST_KEYS=false`.
Each step checks before acting, so it is safe to run twice. **Not tested** (it
needs the password); the remount method is an inference from how overlayroot
works and from the owner's earlier write of `authorized_keys` there.

## The Go now (13:07 UTC)

- Running our patched player (`/home/lkg/bin/lkg-player`, sha256 `06bc62d2…`),
  memory layer only. A restart of the Go brings back the stock player (and new SSH keys).
- `media/`: `01-quilt-a` (sidecar with `"repeat": 3`), `02-quilt-b`, `03-quilt-c`
  (C is a copy of A). `slideshow_duration=1`, unchanged.
- **What the owner should see, in a loop of about 42 s:** the cat clip three times
  in a row (about 25 s, two rewinds with no black), then once (B, 8.5 s), then
  once more (C, 8.5 s), then back to three times. All three are the same cat clip,
  so the screen shows the same 8.3 s loop throughout; the only thing to check by
  eye is that nothing flashes or stutters at the rewinds and changes.
- `held/`: `lkg-player.stock` (the original player), `01-quilt-a…json.before-repeat`
  (A's sidecar before the change), `install-permanent.sh`, plus Stage 0's
  `01-cat-calm.mp4` and `lkg-menu.conf.before-stage0`.
- `cache/`: prepared files for A (new), B, C, and A's old one
  (`16a5eee697c0d1d5.mp4`, unused now; the menu will probably delete it at its
  next cache clean-up [inference from code]).
- No reboot, nothing under `/media/root-ro` written, no packages installed, only
  sudo use was `systemctl restart lkg-menu.service` (4 times).

**Back to stock without a password:** see `README.md` ("Go back to stock"), then
optionally `mv` C to `held/` and restore A's sidecar from `held/…before-repeat`
(A is then prepared again, about 4.5 min, because its sidecar changes back).

## The Mac

- Installed: colima 0.10.3, lima 2.3.0, docker CLI 29.10.1 (Homebrew, +146 MB).
- Colima VM (`~/.colima`, 3.1 GB on disk, of which the build image is about 1.2 GB)
  and its download cache (`~/Library/Caches/colima`, 321 MB). **About 3.6 GB in all**
  (free space went from 165.9 GB to 162.2 GB). `colima delete` frees the 3.1 GB.
- `colima stop` was run at 08:07 EST; colima and docker stay installed.
- `~/.ssh/known_hosts`: old `lkg.local` key replaced by the new one
  (`known_hosts.old` is ssh-keygen's backup).

## Left to do

- **Owner:** look at the Go (the loop above), and decide on the cache-key
  issue (options 1 to 3 under step 3) before the four-clip cat show is built.
- **Owner, step 5:** run `install-permanent.sh` with the password (after that,
  a restart keeps our player and the SSH key). Then confirm after one restart.
- Not verified: anything on screen (this builder cannot see the Go); the player
  log line in the journal (root only); `install-permanent.sh` itself.

---

# Feature 4, phase A: finished clips from the Mac (patch 0002)

Builder: Claude Opus 5.5, 01 Dec 2026, 09:20 to 09:40 EST (Go clock 14:20 to 14:40 UTC).
Brief: feature 4 of `PLAN-go-player-features.md` (owner's yes, 09:19 EST). Phase A only:
nothing on the Go was changed. Marked **[verified]** / **[inference]** as above.

## The patch (`patches/0002-finished-clips.patch`, on top of 0001; 2 files, +78 −14)

- `config.c`: the sidecar is read first. No sidecar, or a sidecar with top-level
  `"finished": true`, takes the old no-sidecar route unchanged (plain media, 1x1,
  no preparing); only `"repeat"` is read from it. The repeat check from 0001 moved
  into `config_read_repeat()` (same rule, same warning), used by both routes.
- `slideshow.c` `current_load_plain`: a plain video that is not HEVC (and not an HEVC
  transcode), not rotated, not stereo, exactly the screen's height (2560) and 1440 to
  1472 wide is drawn with mode 4 and the same 1x1 `QuiltConfig` as prepared clips.
  Everything else keeps mode 5. If the first frame cannot be drawn with mode 4, the clip
  falls back to mode 5 (logged: `graphics route failed … using the video layer`).
  Stills and the HEVC path are untouched.

## What was checked in the player code [verified by reading]

- Mode 4 and mode 5 get the same frames: one pipeline for both, `qtdemux ! h264parse !
  v4l2slh264dec` to DMA-BUF NV12 (`gstreamer.c` L28-35); `decoder_configure_nv12` sets
  the NV12 size to the video's size in both routes.
- **Width and stride.** Prepared files are 1440 columns padded to 1472
  (`preprocess.c` L210-229; the Go's `.meta` files say `1472 2560` [verified on the Go]).
  The mode 4 shader samples `screen_uv * resolution / source_size` with nearest filtering
  (`renderer.c` L381-392, L2584), so 1472 shows columns 0-1439 one to one, and 1440 shows
  all of them one to one. The decoder's stride is passed to the GPU import as the pitch
  (`import_dma_plane`, L2517-2531), so the stride itself is handled.
  **Not known:** whether the Go's GPU (panfrost, Mali on an Allwinner H616) accepts a
  1440-byte pitch; prepared files always have 1472. If it refuses, the fallback above
  shows the clip on the video layer as today [inference; phase B shows which].
- **Colour.** The mode 4 shader converts with fixed BT.601 limited-range numbers. The
  Mac's clip is tagged `smpte170m`, `tv` (BT.601 limited) [verified, ffprobe], and the
  Go's prepared files are made by ffmpeg's default RGB-to-YUV, also BT.601 limited
  [inference from `preprocess.c` L290-301]. The video layer sets no colour property, so
  it uses the plane's default (likely the same) [inference].
- **Flips.** Mode 4 applies the calibration's `flipImageX/Y`; mode 5 does not. Both are 0
  on this Go [verified], so no difference.
- `renderer_release_dma` is called before every video load in both routes; with mode 4 it
  frees GL textures only, and the last presented frame stays on screen (as for prepared clips).
- The menu always starts the player with `--playlist` (`gallery_playback.c` L146-157),
  i.e. `slideshow_run`; the single-file routes in `main.c` are not used by the menu and
  were left alone.

## What was checked in the menu code [verified by reading; menu not changed]

- Preparing: the menu never decides it; it runs the player (`--prerender`, `--playlist`),
  and the player's worker returns "nothing to do" for plain non-HEVC video (`slideshow.c`
  L149-152). With `"finished": true` the player takes that same route.
- Thumbnails (`gallery.c` L1492-1535, L1598-1619): reads `viewX`, `viewY` (default 1),
  `duration`, `aspect` (default 0.5625) by text search. A `{"finished": true, "repeat": 2}`
  sidecar gives 1x1 and 0.5625, so the crop is the whole frame and the scale is a no-op
  for 1440x2560: the same thumbnail as with no sidecar. The thumbnail cache key
  (`thumbnail.c` L28-49) uses the sidecar's size and time, so editing it remakes the thumbnail only.
- Cache clean-up (`gallery.c` L1217-1240, L1242-1291; `cache_key.c` L62-108): for each
  media file it adds that file's own keys to the keep-list; anything else in `cache/` is
  deleted. A finished clip adds keys for files that never exist. It does not change any
  other clip's keys, so it causes no deletion. The clean-up runs only when the slideshow
  is left for the gallery (`gallery.c` L1901-1907). **Note:** when it next runs, it will
  delete the four prepared files of the old cat test clips (`16a5ee…`, `1e7fa7…`,
  `4d2833…`, `58fdc6…`, about 150 MB), whose media are no longer in `media/`. That is the
  menu's normal behaviour and not caused by this patch.

## Build [verified]

- `colima start` 09:30, `./go-player/build.sh` 09:30, `colima stop` 09:31 EST.
- `out/lkg-player`, patches 0001 + 0002: **sha256 `0e5ee2b983f1a7895623a440c3b8c956d7d77e3744d03ba0339c58768b6b6379`**,
  the same 16 libraries. The previous build was kept as `out/lkg-player-0001` (`06bc62d2…`).
- Warnings: the same two as the stock build and no others (`renderer.c:447`
  overlength string; `lkg-menu/src/thumbnail.c:335` volatile qualifier). The stock build
  was rebuilt for the comparison and came out byte-identical to the earlier one (`c3e42d13…`).
- Sidecar parsing tested in the build container with `--prerender-item` on the Mac's
  clip (the worker stops before any drawing for plain video): no sidecar, `{"finished":
  true}`, `{"finished": true, "repeat": 2}` exit 0, nothing written; `repeat` 0 or `"3"`
  with `finished` give the warning and exit 0; `{"repeat": 2}`, `"finished": false`, and
  `finished` inside `quilt_settings` still take the quilt route (exit 1: no quilt settings).
  The 0001 build exits 1 on `{"finished": true, "repeat": 2}`.

## Calibration: the Mac's interlacing against the Go's `/run/lkg/visual.json` [verified]

| | Mac `saved-calibration.json` | Go `visual.json` |
|---|---|---|
| serial | LKG-E00000 | LKG-E00000 |
| pitch | 80.72966854674557 | 80.7296677 |
| slope | -6.623988462067681 | -6.62398863 |
| center | 0.5643844339360533 | 0.56438446 |
| viewCone, invView, DPI, screen | 54, 1, 491, 1440x2560 | same |
| fringe, verticalAngle, flipImageX/Y, flipSubp | 0 | 0 |

The three small differences vanish at the player's precision: each pair rounds to the
same 32-bit float (the Go's file holds the float values; the player reads them into
`float`). So clips interlaced on the Mac use this Go's calibration. Whether the Mac
page's interlacing formula equals the player's shader was not compared here; the
make-loop report records the calibration it used (`source: saved`, same values).

## Prepared for phase B (on the Mac, not on the Go)

Folder `/tmp/scratchpad/player4/phaseB/`:
`98-finished-a.mp4` + `98-finished-a.mp4.json` (`{ "finished": true, "repeat": 2 }`),
`99-finished-b.mp4` (no sidecar), both the 66-view cat-calm interlaced clip
(`c71ca9b6…`, 21 MB, 8.33 s); `measure-go.sh` (read-only watcher: index, open file,
rewinds, worker count, panfrost shared memory as a mode 4 indicator; dry-run on the Go
for 10 s, read-only); `phase-b-plan.txt` (commands, pass criteria, back-out).

`install-permanent.sh`: new checksum only. Traced for a second run over 0001: the
`lkg-player.stock` step is skipped, `lkg-player` is replaced, the key and setting
steps report "already". `bash -n` passes. Not run.

## The Go now (14:35 UTC), unchanged by this builder

0001 player running and permanent (`06bc62d2…`); `--image-duration 10`; media 01-05
weather stills, `06-wx-spin` and `07-wx-sway` quilt clips (repeat 3 each).

---

# Feature 4, phase B: on the Go (01 Dec 2026, 09:37 to 09:55 EST; Go 14:37 to 14:55 UTC)

Coordinator's "go ahead on the Go" after commit 748398b. Steps as in phase A's
`phase-b-plan.txt` (scratch folder `…/scratchpad/player4/phaseB/`, with the logs
`measure.log`, `sample-ab.log`, `snap-dmabuf.log`, `before.txt`, `after.txt`).

## What was done [verified]

- 14:37:56 to 14:38:24 UTC: copied under dot names, checked on the Go (clips `c71ca9b6…`
  twice, player `0e5ee2b9…`, no library "not found"), renamed (sidecar first), player
  moved into `/home/lkg/bin/` (memory layer).
- `held/install-permanent.sh` replaced by the repo's version (dot name, `bash -n` OK,
  `mv`; sha256 `bb5ef9a7…`, the same as the repo file). Not run.
- 14:38:39 UTC: `sudo -n systemctl restart lkg-menu.service` (the only sudo).
- Playlist after the restart: 0-4 weather stills, 5 `06-wx-spin`, 6 `07-wx-sway`,
  7 `98-finished-a` (sidecar `{ "finished": true, "repeat": 2 }`), 8 `99-finished-b`.
  `--image-duration 10`.

## Timings [verified; read-only watcher polling about every 50-150 ms, file read positions]

| | Round 1 (UTC) | Round 2 (UTC) |
|---|---|---|
| A opens (07 → 98) | 14:40:52.35 | 14:43:35.46 |
| A rewind | +8.44 s | +8.46 s |
| B opens (98 → 99) | +8.44 s (A: 16.87 s, 2 plays) | +8.45 s (A: 16.90 s, 2 plays) |
| B rewind | +8.47 s | +8.46 s |
| B ends, still 01 | +8.40 s (B: 16.86 s, 2 plays) | +8.14 s (B: 16.60 s, 2 plays) |

- A plays twice (its `repeat`); B, with no sidecar, plays twice under the 10 s rule. Both
  open the media file itself, not a `cache/` file.
- A whole round (index 0 to index 0): **162.87 s**. Stills 9.97 to 10.37 s each;
  `06-wx-spin` 3 plays (42.3 s, 42.1 s); `07-wx-sway` 3 plays (36.2 s, 36.6 s); as before.
- **No preparing:** one `lkg-player` process throughout 420 s; `cache/` unchanged
  (no new or changed file, no `.prerender-*`, `thumbnails/` untouched). Only `media/`
  (+ the 3 files) and `held/install-permanent.sh` changed.

## The graphics route was refused for the 1440-wide clips [inference from measurements]

The player's log goes to the journal, which `lkg` cannot read, so the line
`lkg-player: graphics route failed for … using the video layer` was **not seen**.
What was measured (read-only, `/proc/<pid>/fd` and `fdinfo`):

| | `07-wx-sway` (prepared, mode 4) | `98`/`99` (finished) |
|---|---|---|
| Decoder buffers (videobuf2_dma_contig) | 10 × 5,652,480 B (1472 × 2560 NV12) | 14 × 5,529,600 B (1440 × 2560 NV12, so the stride is 1440) |
| References per buffer | 7 on 8 buffers | 3 on all of them |
| GPU (panfrost) shared memory | 87,720 KiB = base + 8 × 5,520 KiB | 49,080 KiB = base + 5,520 KiB |

- Drawing with mode 4 imports each decoded buffer into the GPU (8 of them for sway).
  None of A's or B's 1440-wide buffers is in the GPU. The single extra 5,520 KiB is the
  size of a 1472-wide frame: most likely sway's last frame, still held because no GL
  drawing happens during A and B. It is freed when the next still is drawn.
- So A and B are on the video layer (mode 5). By the code, mode 4 was chosen (1440 × 2560,
  H.264, not rotated) and the first frame's GPU import failed; the patch then fell back.
- Most likely cause: the GPU driver (panfrost) needs the row pitch to be a multiple of
  64 bytes. 1440 is not; 1472 is. That is probably why the Go's own prepared files are padded.
- The padded-1472 idea was **not tried** (the coordinator's rule).

## What the owner sees now [inference from the code, not seen]

- **07 → 98 (sway to the cat):** likely no black. The last sway frame stays on screen
  while the cat loads; then the video layer is switched on and the picture above it
  is cleared in the same step.
- **A's rewind and B's rewind:** no black (the video layer stays on).
- **98 → 99 and 99 → 01:** a short black flash, probably under half a second (from
  the measured load times). This is today's behaviour for plain clips: the video layer
  is switched off before the next clip is ready.

## The Go now (14:55 UTC)

- Our build `0e5ee2b9…` is running from the memory layer. The permanent layer is still
  0001 (`06bc62d2…`), so a restart of the Go brings back 0001.
- Rounds start (still 01) at about 14:52:18 UTC plus multiples of 162.9 s.
- `media/`: the weather files plus `98-finished-a.mp4`, `98-finished-a.mp4.json` and
  `99-finished-b.mp4` (44 MB).

**Back out without a password:** `scp` `go-player/out/lkg-player-0001` to
`/home/lkg/bin/.lkg-player.new`, then `chmod 755`, `mv` it over `lkg-player`, move
`media/98-*` and `media/99-*` to `held/`, and restart the menu. The full commands are in
`phase-b-plan.txt`.

## Padded-1472 test (coordinator's yes; 09:55 to 10:06 EST, Go 14:55 to 15:06 UTC)

**The clip** [verified]:
- Made on the Mac from `loops/out/cat-calm/cat-calm-interlaced-66v-1440x2560-444-reference.mp4`, padded with 32 black columns on the right.
- The command used the make-loop "main" settings: `scale=flags=accurate_rnd+full_chroma_int,format=yuv420p,pad=1472:2560:0:0:color=black,setparams=…smpte170m…tv`, libx264 `-preset slow -crf 14 -profile:v high -g 60`, 2 threads, `rc-lookahead=10`, BT.601 tags, `+faststart`.
- 16 s, at most 553 MB of memory.
- ffprobe: H.264 High, level 5.0, **1472x2560** (1472 = 23 × 64), yuv420p, smpte170m/tv, 30 fps, 250 frames, 8.33 s, 20,876,897 B, sha256 `7b87e704…`.
- **Right side checked.** The mode 4 shader samples `direct_uv * 1440/source_w` (`renderer.c` L383), so only columns 0-1439 are shown. The Go's own prepared files pad the same way (`pad=W:H:0:0`, `preprocess.c` L229).
- The left 1440 columns of frame 0 against the interlaced still PNG, decoded as BT.601 limited: PSNR **27.64 dB**, against 27.65 dB for the original 1440-wide clip. Shifted by 32 columns: 17.9 dB, so the picture sits at the left. Luma in the padding is at most 16-19 (black).
- Scratch copy: `…/scratchpad/player4/phaseB/1472/`.

**On the Go** [verified]:
- Copied as dot files and checked (`7b87e704…` twice).
- A hard link into `held/` was refused (`Operation not permitted`), so nothing was swapped at that point.
- At 14:57:43 UTC, while a still was showing, the 1440-wide `98-finished-a.mp4` and `99-finished-b.mp4` were moved to `held/feature4-1440/` (plus a copy of A's sidecar). The padded files were then moved into their place. A's sidecar in `media/` is unchanged.
- Menu restarted at 14:57:43 UTC.

**Graphics route: yes** [verified by the same measurements as above]:

| | 07-wx-sway (prepared) | 98 / 99 padded |
|---|---|---|
| Decoder buffers | 10 × 5,652,480 B; 8 with 7 references | 14 × 5,652,480 B; 12 with 7 references |
| GPU shared memory | 73,200 KiB = 29,040 base + 8 × 5,520 | 95,280 KiB = 29,040 base + 12 × 5,520 |

The frames are imported into the GPU like a prepared clip's. After B, the memory goes back to the 29,040 KiB base at the still.

**Timings** [verified, watcher 420 s]:

| | Round 1 (UTC) | Round 2 (UTC) |
|---|---|---|
| A opens (07 → 98) | 14:59:56.57 | 15:02:39.64 |
| A rewind | 15:00:05.25 | 15:02:48.61 |
| B opens (98 → 99) | 15:00:13.56 (A 16.99 s, 2 plays) | 15:02:57.05 (A 17.42 s from file open; 16.91 s from its index change) |
| B rewind | 15:00:22.25 | 15:03:05.46 |
| Still 01 | 15:00:30.49 (B 16.93 s, 2 plays) | 15:03:13.66 (B 16.61 s, 2 plays) |

- One round takes **163.18 s**. Stills about 10 s each; 06 three plays (about 42 s); 07 three plays (about 36 s).
- One `lkg-player` process throughout. `cache/` is unchanged (no new file, no `.prerender-*`).

**Black at the changes:** not visible to this builder. By the code, changes between mode-4 clips keep the last frame, as between prepared clips [inference]. This needs the owner's eye.

**The Go now (15:05 UTC):**
- Build `0e5ee2b9…` in the memory layer.
- `media/`: the weather files plus the padded `98-finished-a.mp4` (sidecar `"finished": true, "repeat": 2`) and `99-finished-b.mp4`.
- `held/feature4-1440/`: the 1440-wide pair and a copy of A's sidecar.
- Rounds start (still 01) at 15:03:13.7 UTC + k × 163.2 s. Within a round:
  - 07 → 98 at +129.2 s;
  - A rewind at about +138 s;
  - 98 → 99 at +146.6 s;
  - B rewind at about +155 s;
  - 99 → 01 at +163.2 s.

**Back out:** as above, except the 1440-wide clips are now in `held/feature4-1440/`. To remove the test clips, move `media/98-*` and `media/99-*` to `held/`.

**Finding for the Mac:** finished clips must be **1472 wide**, the picture in columns 0-1439 and black padding on the right. `make-loop.mjs --interlaced` still makes 1440. Changing it is for the loop-maker owner, not done here.

---

# Feature 5, phase A: double-wide finished clips (01 Dec 2026, 13:16 to 14:25 EST; Go 18:16 to 19:25 UTC)

Builder: Claude Opus 5.5. Brief: `PLAN-go-player-features.md`, Feature 5, phase A, plus the
orchestrator's change of scope at about 13:35 EST (no B-frames for the Go; the show re-rendered and
back on the Go; the A/B pair after it). Nothing committed; nothing written under `/media/root-ro`;
the only sudo was `systemctl restart lkg-menu.service` (three times).

## The patch (`patches/0003-double-wide-finished-clips.patch`, on top of 0002; 4 files, +60 −15)

- `player.h`: `QuiltConfig.wide` (video columns per screen column; 0 means 1).
- `config.c`: a finished sidecar's top-level `"wide"` is read (1 or 2; anything else is ignored
  with a log line). Other sidecars never read it.
- `slideshow.c`: `screen_sized_video` takes `wide`: with `"wide": 2` the clip must be exactly
  2880x2560 (H.264, not HEVC); it then takes mode 4 with `.wide = 2`. Otherwise `wide` is cleared and
  the clip plays as before (with a log line if the sidecar asked for `wide`).
- `renderer.c`: for mode 4 the shader's `u_source_size.x` is `source_w / wide`, so the existing
  one-to-one mapping spans the whole 2880 width: each screen pixel samples the middle of its column
  pair (the GPU picks the pair's second column, measured) and its own sample of the 1440-wide colour
  plane. `same_quilt` compares `wide`. The video-layer fallback squeezes a wide clip (crop width
  counted in screen columns × wide) [not tested: the graphics route never refused it].
- **Clips without `"wide"` are unchanged** [verified]: every new expression multiplies or divides by
  1 or is skipped when `wide` is 0; the container test below gives the same exit codes as the 0002
  build; on the Go the 1472-wide clips' frame grabs match the expected drawing to 1 level, and their
  GPU memory pattern is as before (95,280 KiB, 14 × 5,652,480 B decoder buffers).

## Builds [verified]

- `out/lkg-player`, patches 0001-0003: **sha256 `ec0486b97b6fb1dfed0519a5b3bf5f04b2febd997e706ba7c7fb7a5169839f80`**,
  built twice with the same result; the same two warnings as the stock build and no others.
- `out/lkg-player-0002`: a copy of the 0001+0002 build (`0e5ee2b9…`, the permanent player).
- Test build, not for keeping: `out/lkg-player-f5debug` (`7e58620f…`) = 0003 plus a frame grab
  (frames 0 and 150 after each change of width, `glReadPixels`) and a frames-a-second log, written
  only when `/home/lkg/data/held/f5-grab/` exists. Its diff: `out/f5debug-on-top-of-0003.diff`.
- Sidecar parsing in the build container (`--prerender-item`, the Go's `visual.json`, a 2880x2560
  test clip): `{"finished":true,"repeat":2,"wide":2}`, `"wide":1`, no sidecar, `wide` nested in
  `quilt_settings`: exit 0, no message; `"wide":3` and `"wide":"2"`: exit 0 with the "ignoring
  invalid wide" line; `{"wide":2}` without `finished`: exit 1 (quilt route, as before). The 0002
  build gives the same exit codes. `cache/` stayed empty.

## The clips

- **Source of the wide clip:** the take's own lossless master (`libx264rgb -qp 0`, RGB), not the
  `-444-reference.mp4` (4:4:4 YUV at CRF 14, lossy). Take: `make-loop.mjs --timeline
  weather-show/show-timeline.json --page hi=73 --keep-masters` (`loops/out/weather-show-73/`, master
  2.7 GB in `work-66v/`; the six clips there are the old B-frame encoder's and are not used).
- **Wide encode (73):** RGB → yuv444p (BT.601 limited, as today) → planes split: luma
  `scale=2880:2560:flags=neighbor`; U and V `scale=1440:1280:flags=area` (rows averaged in pairs) →
  `mergeplanes` to yuv420p. Checked on a frame: every luma column exactly twice, every colour sample
  exactly its pixel's colour (rows averaged, rounding only). libx264 `-preset slow -crf 14 -profile:v
  high -level 5.1 -g 60 -bf 0 -x264-params rc-lookahead=10:ref=1`, BT.601 tags, faststart. 420 frames,
  14.0 s, **127.9 MB, 73.1 Mbit/s** (`max_dec_frame_buffering` 1).
- **72 in today's format:** the re-rendered show's `04-weather.mp4` (1472x2560, CRF 14, `-bf 0`,
  preset slow's 5 references): **76.1 MB, 43.5 Mbit/s**.
- **Same frame against the lossless picture** (frame 0 of the turn, RGB sub-pixels): today's format
  27.84 dB (simulated shader on a 1472 encode of the same master frame); double-wide **34.09 dB**
  (the Go's own frame grab).
- A CRF 20 copy of the wide clip (69.5 MB, 39.7 Mbit/s) was tried for speed; it is in
  `held/f5-ab/08-wx73-wide-crf20.mp4`.

## B-frames (orchestrator's change of scope) [verified]

- `loops/lib/ffmpeg.mjs`: `NO_B_FRAMES = ["-bf","0"]` in `clipEncodeArgs` and the `main`, `hq` and
  `go` interlaced encodes (not `444`, not quilt clips); tests fail without it (loop maker 48 pass).
- Hardware against software decode on the Go (`gst-launch … v4l2slh264dec ! NV12`, md5 per frame,
  cuts made with `-c copy`): old show's `02-wake` at 14-18 s (the hop): **76 of 122 wrong** (control);
  new `02-wake` at 14-18 s: **0 of 120**; each new clip's busiest 2 s: 01, 02, 03, 04, 05, 06 **0 of
  60** each.
- The wide clip cannot be decoded by a second process while the player runs ("Not enough memory to
  allocate source buffers": 10 × 11 MB do not fit beside the player's buffers; the orchestrator's
  earlier 2880 probe file fails the same way now). Its decoding is checked by the frame grabs below.

## Drawing checked on the Go (test build's frame grabs) [verified]

Against the Mac's software decode of the same frame passed through the shader's formula:

| Grab | Matches | Mean / max difference | If drawn as 0002 would (left half) |
|---|---|---|---|
| 08 wide, 1st frame | frame 0 | 0.03 / 1 level (2nd column of each pair) | 49 levels mean |
| 08 wide, 150th drawn frame | frame 176 | 0.04 / 1 level | 53 levels mean |
| 01 (1472), 1st frame | frame 0 | 0.01 / 1 level | |
| 01 (1472), 150th drawn frame | frame 167 | 0.01 / 1 level | |

The drawn frame numbers show frames skipped while a clip catches up after its load (26 for the wide
clip, 17 for 01 at the player's start).

## Playback measured on the Go [verified]

Exact counts from the test build (frames presented, per second); decoder interrupts
(`1c0e000.video-codec`) and GPU jobs (`panfrost-job`, 2 per frame) from `/proc/interrupts` with the
kept build `ec0486b9…`:

| Clip | Test build: frames shown/s | Kept build: decoded/s, drawn/s | One play (14.0 s) takes |
|---|---|---|---|
| show clips 01-06 (1472) | 28.9-29.4 | 29.5-30.0, 29.2-29.4 | 04: 13.9-14.5 s |
| 07, 72 (1472) | 29.23 | 29.4, 29.2 | 13.9-14.4 s |
| **08, 73 wide (CRF 14)** | **28.56** (gaps 44-68 ms, one 115 ms) | **28.6, 28.6** | **14.3-15.0 s** |
| 08 variant, CRF 20 | | 29.2, 29.2 | 14.1-14.8 s |

- **The wide clip does not hold 30:** 28.6 frames a second at 73 Mbit/s, about 2 % below today's
  clips (which hold about 29.2-29.4, not 30.0, on this player either). It is decoder-bound (the
  decoder's own rate falls); at 40 Mbit/s (CRF 20) it matches today's clips. References are already
  1. H.265 was not tried: the player sends HEVC through preparing (a transcode), which is what
  finished clips avoid.
- **Memory while the wide clip plays:** decoder buffers 10 × 11,059,200 B = 110.6 MB (today's clips
  14 × 5,652,480 B = 79.1 MB) of the 256 MB pool; `CmaFree` 0-4 MB (the kernel also lends free CMA
  to the page cache, so this is not all pinned); MemAvailable at least 1.48 GB.
- **Graphics route for both:** GPU shared memory 115,440 KiB for the wide clip (29,040 base +
  8 × 10,800 KiB frames), 95,280 KiB for 1472 clips. All changes are mode 4 to mode 4, which keep the
  last frame (no black) [inference from feature 4's look; not seen by this builder].
- One `lkg-player` process throughout; nothing prepared (no new file and no `.prerender-*` in
  `cache/`).

## The Go now (19:20 UTC)

- Player `ec0486b9…` (0001-0003) in the memory layer; the permanent layer is still 0001+0002
  (`0e5ee2b9…`). A copy of that build: `held/lkg-player-0002`.
- `media/`: the re-rendered show (no B-frames) 01-06, then `07-wx72-today` (`{"finished": true,
  "repeat": 2}`) and `08-wx73-wide` (`{"finished": true, "repeat": 2, "wide": 2}`).
- `held/show-step3-v2-bframes/`: the previous show (B-frames). `held/f5-ab/`: the CRF 20 variant.
- Removed: the orchestrator's `held/tmp-decode-check/`, `/tmp/v.mp4`, `/tmp/hop.mp4`; this
  builder's `held/f5-grab/` and its `.part` files in `/home/lkg/bin`.
- A round is about 158.8 s (157.3 and 160.4 measured). Rounds start (01 opens) at **14:19:25 EST +
  k × 158.8 s**; within a round 72 plays at +102.8 s (twice, about 28 s), 73 at +131.1 s (twice,
  about 29 s), then 01 again.

**A restart of the Go** brings back the 0001+0002 player, which ignores `"wide"`: it would play 08 on
the video layer, centre-cropped (the wrong picture) and with black at its changes. After a restart,
take 07 and 08 out (first command below).

## Going back

```sh
# 1. Take the A/B pair out (the show stays):
ssh -i ~/.ssh/living_frame_go lkg@lkg.local 'M=/home/lkg/data/media; mv $M/07-wx72-today.mp4* $M/08-wx73-wide.mp4* /home/lkg/data/held/f5-ab/ && sudo -n systemctl restart lkg-menu.service'
# 2. Player back to the permanent 0001+0002 build without a restart of the Go (after step 1):
ssh -i ~/.ssh/living_frame_go lkg@lkg.local 'B=/home/lkg/bin; cp /home/lkg/data/held/lkg-player-0002 $B/.lkg-player.new && chmod 755 $B/.lkg-player.new && mv $B/.lkg-player.new $B/lkg-player && sudo -n systemctl restart lkg-menu.service'
# 3. Only if wanted: the previous show (with the B-frame fault) instead of the new one:
ssh -i ~/.ssh/living_frame_go lkg@lkg.local 'M=/home/lkg/data/media; H=/home/lkg/data/held; mkdir -p $H/show-step3-v3 && mv $M/0[1-8]-* $H/show-step3-v3/ && mv $H/show-step3-v2-bframes/* $M/ && sudo -n systemctl restart lkg-menu.service'
```

---

# Feature 5, phase B: double-wide is how the show is made (01 Dec 2026, 14:34 to 15:40 EST; Go 19:34 to 20:40 UTC)

Builder: Claude Opus 5.5. Brief: `PLAN-go-player-features.md`, "Feature 5, phase B". Nothing
committed; nothing under `/media/root-ro`; `install-permanent.sh` not run; the only sudo was
`systemctl restart lkg-menu.service` (six times: measure, meantime, three for the decode check,
final). Colima was not started (no build needed).

## Loop maker [verified: `cd loops && node --test`, 52 pass]

`--wide` (with `--timeline` or `--interlaced`) and `--wide-crf <n>` (default `WIDE_CRF` = 17).
`lib/ffmpeg.mjs`: `wideFilter`, `wideEncodeArgs` (the phase A recipe: 4:4:4 BT.601 limited, luma
`neighbor` to 2880, U/V `area` to 1440x1280, `mergeplanes` yuv420p; High, level 5.1, `-bf 0`,
`ref=1`, `-g 60`), `wideSidecar`, `wideSourceCheck` + `readEncoderSettings` (refuses anything but
RGB at x264 `rc=cqp qp=0`, e.g. the `-444-reference.mp4`), `wideShownFilter` (joins as played).
On a master frame the filter output has every luma column exactly twice and each colour sample the
mean of its two rows (max 0.5 off). 1472-wide stays the default; `loops/README.md` says when to use which.

## Quality: 02-wake at three CRFs [verified]

Take frames 200-795 of the 73 take's lossless master (the same frames as the show's 02-wake, no
digits). Test build `f5debug` (`7e58620f…`), media = the three clips, repeat 2, two rounds;
frames shown a second leaving out the second of each change of clip (as phase A's figures):

| CRF | MB | Mbit/s | Shown/s, run 1 / run 2 | With the change seconds | Sampler decoded / drawn |
|---|---|---|---|---|---|
| 14 | 237.8 | 95.9 | 28.65 / 28.72 | 28.52 | 29.1 / 28.6 |
| 17 | 175.3 | 70.7 | **29.05 / 29.09** | 28.88 | 29.6 / 29.0 |
| 20 | 123.8 | 49.9 | 40.71 / 29.37 | 29.14 | 29.7 / 29.3 |

**Chosen: CRF 17**, the best that held 29.0 (by a thin margin). Frame grabs of the CRF 20 clip
(frame 0, and the 150th drawn = source frame 177) match the expected drawing: 0.014 / 0.018 levels
mean, max 1.

## The wide show [verified]

`node loops/make-loop.mjs --name weather-show-wide --views 66 --timeline weather-show/show-timeline.json --wide --no-psnr --no-live-status --work-dir <scratch>`
(414 s; peak 1.8 GB). `loops/out/weather-show-wide/`, 2880x2560, CRF 17:

| Clip | Frames | s | Repeat | MB | Mbit/s |
|---|---|---|---|---|---|
| 01-sleep | 200 | 6.67 | 4 | 11.2 | 13.5 |
| 02-wake | 595 | 19.83 | 1 | 175.3 | 70.7 |
| 03-digits-on | 90 | 3.0 | 1 | 17.3 | 46.2 |
| 04-weather | 420 | 14.0 | 2 | 95.4 | 54.5 |
| 05-digits-off | 180 | 6.0 | 1 | 21.1 | 28.2 |
| 06-return | 515 | 17.17 | 1 | 113.4 | 52.8 |

434 MB (the 1472 show: 343 MB); copied in 719 s (0.6 MB/s, partly beside other copies).
- **Joins and closure** on the lossless picture: identical to the 1472 show (same take). As played
  (encoded clips, squeezed): 0.95 to 2.90 levels mean (1472 show: 0.76 to 2.58; encoding noise).
- **Wrong frames** (each clip's busiest 2 s, cut with `-c copy`, hardware decode on the Go against
  the Mac's software decode, md5 per frame): 01, 02, 03, 04, 05, 06 **0 of 60** each. This needed
  a second decoder beside the player: it worked only with a 1472 clip playing and soon after a menu
  restart (two cuts per restart, during the 1472 02-wake); later it failed with "Not enough memory to
  allocate source buffers".
- **On the Go, kept build `ec0486b9…`, one round (20:31:55 to 20:33:38 UTC): 102.7 s** (nominal
  100.7). Drawn a second (GPU jobs / 2): 01 29.5, 02 28.8, 03 27.3 (3 s, includes its change),
  04 29.6, 05 29.9, 06 29.3. One player; decoder buffers 10 × 11 MB; MemAvailable ≥ 1.55 GB;
  nothing prepared.

## Install script [not run]

`install-permanent.sh` now expects the 0001+0002+0003 build (`ec0486b9…`) instead of `0e5ee2b9…`;
the stock backup, the host-key and overlay checks are unchanged. Copied to
`/home/lkg/data/held/install-permanent.sh` (md5 checked). The owner runs it as before:
`ssh -t -i ~/.ssh/living_frame_go lkg@lkg.local 'sudo bash /home/lkg/data/held/install-permanent.sh'`.

## The Go now (20:40 UTC)

- Player `ec0486b9…` (0001-0003) in the memory layer; a copy in `held/lkg-player-0003`. The
  permanent layer is still 0001+0002.
- `media/`: the wide show 01-06 (`{"finished": true, "repeat": N, "wide": 2}`).
- `held/show-1472-nobf/`: the 1472 show without B-frames (the fallback). `held/show-wide/`: empty
  (the swap below parks the wide show there). `held/f5b-crf/`: the three 02-wake test clips.
  `held/f5-ab/`: 07 (72) and 08 (73) from phase A. Removed: `held/f5-grab/`, the cuts, the `.part`
  builds in `/home/lkg/bin`.

**After a restart of the Go** (0002 comes back and draws wide clips wrongly), the 1472 show back:

```sh
ssh -i ~/.ssh/living_frame_go lkg@lkg.local 'M=/home/lkg/data/media; H=/home/lkg/data/held; mv $M/0[1-6]-* $H/show-wide/ && mv $H/show-1472-nobf/*.json $M/ && mv $H/show-1472-nobf/*.mp4 $M/ && sudo -n systemctl restart lkg-menu.service'
```

Forward again (0003 into the memory layer, then the wide show):

```sh
ssh -i ~/.ssh/living_frame_go lkg@lkg.local 'M=/home/lkg/data/media; H=/home/lkg/data/held; B=/home/lkg/bin; cp $H/lkg-player-0003 $B/.lkg-player.new && chmod 755 $B/.lkg-player.new && mv $B/.lkg-player.new $B/lkg-player && mv $M/0[1-6]-* $H/show-1472-nobf/ && mv $H/show-wide/*.json $M/ && mv $H/show-wide/*.mp4 $M/ && sudo -n systemctl restart lkg-menu.service'
```

# Patch 0004: screen off and on (01 Dec 2026, 22:15 EST)

Builder: Claude Opus 5.5. Brief: `PLAN-screen-switch.md`, "The contract between the two parts" and
"Part 1" (owner's yes about 21:55 EST). Nothing committed; nothing written on the Go (only `uname`,
`cat` of the `card0-HDMI-A-1` files and the menu unit, `ls /run/user/1000`); `install-permanent.sh`
not changed. Colima was started for this work (it was not running) and stopped at the end.

## What changed, file by file

- `patches/0004-screen-off.patch` (new; on top of 0003; 4 files, +420 −4; sha256 `36700a0e…`):
  - `lkg-player/src/screen_state.h` (new, no DRM, so it can be tested): `screen_state_parse` (first
    word exactly `off`; whitespace is space, tab, CR, LF, VT, FF; a NUL ends the word),
    `screen_state_join` (`$XDG_RUNTIME_DIR` + `/lkg-screen`; unset, empty or relative = feature off),
    `screen_state_read` (first 64 bytes; opened `O_NONBLOCK`, only a regular file counts, so a FIFO
    cannot hang the player), `screen_state_write_on` (`.lkg-screen.<pid>.tmp` in the same folder,
    mode 0644, then `rename`; nothing left behind on failure), `screen_next_action` (go dark once per
    `off` written; wake retried at every read while the file says on and the screen is dark),
    `screen_hold_delay` (the clock shift: from the later of "went dark" and "clip started").
  - `renderer.c`: `Renderer` gets `screen_off`, `overlay_owed`, `dpms_property`.
    `renderer_set_screen(r, 0)`: waits for a pending flip, looks up the connector's `DPMS` property by
    name (`drmModeObjectGetProperties`, cached), `drmModeConnectorSetProperty(… DRM_MODE_DPMS_OFF)`,
    then sets `screen_off`. `renderer_set_screen(r, 1)`: DPMS On; if that fails, `drmModeSetCrtc`
    with the last scanned-out framebuffer; then `crtc_set = 0`, so the next frame goes out with a
    mode set like the very first frame (works however the driver brought the display back).
    Gates: `present()` while dark swaps and drops the frame (`eglSwapBuffers`, lock, release: the GL
    side stays normal) and never flips or sets the CRTC; `renderer_progress_internal` returns before
    drawing (the values are kept, the bar is drawn at wake); `overlay_draw` (video layer, mode 5)
    does nothing and sets `overlay_owed`. Error frames and snapshots go through `present()`.
    `overlay_disable` (a plane *disable*, mode 5 only) is still allowed while dark. `renderer_destroy`
    lights the display first if it is still dark (a backstop).
  - `slideshow.c` (`slideshow_run` only): reads the file at the top of each loop pass, first right
    after the first frame is set up, then once a second. `screen_go_dark`: `renderer_set_screen(0)`,
    then `gstreamer_pause(1)` unless the user already paused; one log line. `screen_wake`:
    `renderer_set_screen(1)`, clock shift (`started`, `image_deadline`) unless the user's pause holds
    the clip (the user's own PLPA shift then covers the dark time; PLPA code untouched), the owed
    video-layer frame drawn, then `apply_pause(paused)`, which draws the current picture (with the
    pause mark only if the user paused) and resumes the decoder. `apply_pause` pauses the decoder
    when `paused || dark`, so a clip that finishes preparing while dark is loaded held. The frame loop
    and the poll timeout treat "dark" like "paused". Any control command while dark wakes and is
    swallowed (with the rest of that read), then `on` is written (only if the wake worked; if the
    write fails, the remembered file state stays `off`, so the next read does not darken it again).
    `cleanup:` lights the display before the worker, decoder and renderer are torn down.
  - `player.h`: the three new renderer functions.
- `test/screen_state_test.c` (new): 95 checks of the header (below).
- `build.sh`: `--test` (compiles each `test/*_test.c` with `-Wall -Wextra -Wpedantic -Werror` against
  the patched source and runs it in the container, as my user, no network). **And the build no
  longer uses a shared folder:** the source goes in through `tar` on a pipe, the program comes back
  on stdout, make's output goes to `out/build.log`, and `readelf` gets the program on stdin. Reason:
  colima's shared folder showed a just-recreated `out/src` stale: from 22:11, with builds and tests
  run right after each other, `--test` failed twice with "screen_state.h: No such file" and
  `build.sh` at least twice with "build failed" (out of about a dozen runs). Paths in the
  container are the same (`/src/lkg-player`). Nothing is written back through a folder any more,
  so make now runs as the container's root (no folder mounted, no network).
  **Same bytes:** `--no-patches` gives `c3e42d13…`, the reference from 09:30 (the reference files
  were put back afterwards), and 0004 gives `edb7f2b5…` both ways. Then 3 × (test, build)
  alternating: all passed, same checksum each time.
- `README.md`: table rows (0004, `test/`, `out/lkg-player-0003`), "The change: screen off (0004)",
  `--test` and the pipe in "Build", "Back to the 0003 build".
- `out/` (not in git): `lkg-player-0003` + `.info` (copied before the first build, sha256 checked:
  `ec0486b97b6fb1dfed0519a5b3bf5f04b2febd997e706ba7c7fb7a5169839f80`); `lkg-player` is now 0004.

## Build [verified]

- `out/lkg-player`, patches 0001-0004: **sha256 `edb7f2b57be23e6e322a10b7de3de9de07733a57aa65a8825c78813db4cdbe40`**,
  704,016 bytes, built 5 times with the same result (2 with the old shared-folder method, 3 piped);
  the same two warnings as the stock build and no others; the same 16 libraries.

## Tests [verified]

`./go-player/build.sh --test`: `screen_state: 95 checks, 0 failed`. They cover: the parser (`off`,
`off\n`, `off\r\n`, leading blanks, `off on`, against `on`, empty, `OFF`, `Off`, `offx`, `offline`,
`xoff`, `on off`, quotes, NUL bytes); the path (unset, empty, relative, trailing slashes, `/`, too
long); reading (missing, empty, off, on, other text, the 64-byte limit at both edges, unreadable
file, a folder, a FIFO with a 3 s alarm against blocking); writing `on` (no file, over `off`, a stale
temporary file of the same pid, a missing folder, the target being a folder: never a temporary file
left behind); the decision (start with off, retry rules, the button cases); the clock shift (clip
loaded while dark, never negative). A deliberately broken copy of the header (`>= 3` in the parser,
no wake retry) made the test fail 3 checks, so it does catch such mistakes.

Nothing of the DRM side can run on the Mac.

## Kernel behaviour (Linux 6.18.63-current-sunxi64; read in upstream v6.18, which Armbian's
"current" follows for these files)

1. **Legacy DPMS set on this atomic driver** — **settled from the source.** `DRM_IOCTL_MODE_SETPROPERTY`
   (DRM_MASTER, `drm_ioctl.c` L678; the player is master while it shows, it already uses SetCrtc and
   PageFlip with the same flag) → `drm_mode_obj_set_property_ioctl` → `set_property_atomic`
   (`drm_mode_object.c` L533) → `drm_atomic_connector_commit_dpms` (`drm_atomic_uapi.c` L943-995):
   sets `connector->dpms`, then the CRTC's `active` false and a **blocking** commit; the same value
   twice is skipped. The `DPMS` property is attached to every connector (`drm_connector.c` L301).
   sun4i uses `drm_atomic_helper_commit_tail_rpm` (`sun4i_framebuffer.c` L40). `active` false goes
   through the same disable path as Sway's `power off` in the 19:33 test [inference: same helpers;
   Sway also drops the mode]. Xorg's modesetting driver uses this same legacy call for DPMS [from
   memory, not checked].
2. **Page flip / SetPlane on an inactive CRTC** — **settled for the flip:** a flip asks for an event,
   and `drm_atomic_crtc_check` refuses an event on a CRTC that is off and stays off (`-EINVAL`,
   `drm_atomic.c` L417-433), so today's player would have exited; hence the gate. A video-layer
   SetPlane passes the check (only `enable`, which DPMS keeps, is tested: `drm_atomic_helper.c` L922)
   and would probably succeed, but it is gated anyway. A plane *disable* while dark (mode 5 only) is
   allowed: no event, and commits on an off CRTC complete at once [inference].
3. **Does the last framebuffer come back on DPMS On** — **for the trial.** From the source it should:
   the primary plane keeps its framebuffer while off; `active` changing makes a modeset, which adds
   the CRTC's planes (`drm_atomic_helper.c` L773) and `commit_planes(ACTIVE_ONLY)` updates them once
   the CRTC is on. The player does not depend on it: right after DPMS On it draws the current frame
   again, sent with a SetCrtc of the same mode, which is not a modeset (modes compared with
   `drm_mode_equal`, L667), so no blink is expected [inference].
4. **`/sys/class/drm/card0-HDMI-A-1/dpms`** — **settled from the source, confirm in the trial.**
   `dpms_show` prints `connector->dpms` (`drm_sysfs.c` L242-252), which the DPMS commit sets: `Off`
   / `On`. **`enabled` stays `enabled` while dark** (it prints whether the connector has an encoder,
   which DPMS keeps; it read `disabled` in the Sway test because Sway removes the output). Read `dpms`.
5. Backstops [inference from the source]: a legacy SetCrtc forces `active` true (`drm_atomic.c`
   L1746) and sets `connector->dpms` On (`drm_atomic_helper.c` L1386-1394). So if the player is
   killed with SIGKILL while dark (the menu does that 2 s after SIGTERM), the menu's own first draw
   after it takes the display back (`depth_gpu.c` L877, SetCrtc) lights the screen again.

## What the on-device trial must check

Install as in `README.md` (memory layer), then `sha256sum /proc/$(pgrep -x lkg-player)/exe` =
`edb7f2b5…`. `F=/run/user/1000/lkg-screen; D=/sys/class/drm/card0-HDMI-A-1/dpms`.

1. Start: `cat $D` = `On`; the show plays as with 0003 (wide clips, repeat, no black at changes).
2. `printf 'off\n' > $F.t && mv $F.t $F`: within about 1.5 s `cat $D` = `Off` and the owner sees the
   glass dark; the player's pid is unchanged.
3. `on` the same way: `On` within about 1.5 s; **does the picture come back at once (point 3 above)
   or after a moment?**; the clip goes on from where it stopped (not from its start) and moves
   smoothly again.
4. Ten off/on cycles, some during the busiest wide clip (02-wake), one just before a change of clip;
   pid unchanged; afterwards one round of the show still takes about 102.7 s (plus nothing).
5. A button while dark: play/pause lights it **without** a pause mark and keeps playing; `cat $F` =
   `on`; `ls -a /run/user/1000` shows no `.lkg-screen.*.tmp`. Then previous/next while dark: lights,
   the clip does not change.
6. The user's pause, then off, then on: still paused with the mark; play/pause resumes normally.
7. **A long dark, at least 10 minutes:** the screen comes back, the clip resumes. Unknown: what the
   Go's microcontroller and the HDMI-to-panel bridge do after minutes without a signal (the Sway test
   lasted about 30 s).
8. Optional, second yes: a menu restart while `off`: the menu, then the show's first frame, then dark
   within about a second; then `on`.
9. Optional: the back button while dark: the menu appears lit (the menu handles that button, see
   below); `cat $F` still says `off`.
10. Leave `on` at the end and `cat $D` = `On`. Log lines need `journalctl -u lkg-menu` (password):
    if the owner shows them, expect the lines listed in `README.md`.

Way back: `echo on` to the file; else `held/lkg-player-0003` (`ec0486b9…`) back and a menu restart;
else a restart of the Go.

## Unsure, or for the orchestrator

- **The back button (LOOP) never reaches the player:** the menu itself stops the player on LOOP
  (`lkg-menu/src/gallery_playback.c` L289-305: SHUT, USBD and LOOP). Pressed while dark, the player leaves,
  lights the screen and the menu shows, but the file still says `off`, so starting the show again
  from the menu goes dark at once. The player cannot tell this SIGTERM from a menu restart's (which
  should keep `off`). Options: accept it; or the Mac helper puts `on` back when `dpms` reads `On`
  while the file says `off` and no player runs; or a menu change. Decision needed.
- The hold during a long dark relies on GStreamer's PAUSED state, as PLPA does; a pause of hours has
  never been tried with PLPA either (trial point 7).
- `apply_pause` failing at wake (the decoder refusing to resume) ends the slideshow, exactly as a
  failing PLPA does today; drawing the owed video-layer frame failing shows the error sign instead.
  Neither is caused by DPMS itself; I kept today's behaviour rather than invent a new error path.
- The DPMS On commit and the extra SetCrtc add one modeset and one vblank to leaving while dark;
  the menu waits 2 s before SIGKILL, which should be plenty [inference, not measured].
- Mode 5 (the video layer) and "dark while a clip is being prepared" will probably stay untested on
  the glass: the show uses finished clips (mode 4) and needs no preparing.
- For `LESSONS.md` (not added; this builder may only touch `go-player/`): "colima's shared folder can
  show a just-recreated folder stale; build.sh now pipes the source (1 Dec 22:11, this section)", and
  "while the screen is dark, `card0-HDMI-A-1/enabled` stays `enabled`; read `dpms`".

## 03 Dec 2026, 11:27 EST. Patch 0004 trial on the Go: passed

The orchestrator (Claude Opus 5.5) ran it with the owner at the Go and the owner's yes ("Yes, run the trial").

**Setup**
- **Before:** the running player was the permanent 0003 (`ec0486b9…`), and `held/lkg-player-0003` was already there with the same checksum.
- **Install:** `out/lkg-player-0004` went into `/home/lkg/bin` (the memory layer) with a menu restart at 10:51:35. The running player read `edb7f2b5…`.
- **How it was switched:** `node homekit/src/goFrame/cli.ts off|on` from the Mac. It writes the file, then waits for `dpms` to confirm.

**Results.** The Go's readings are below. The owner reported only the button-wake result; they did not say how the darkness and the return looked.

| Check | Result |
|---|---|
| 1. 15 s dark (10:52:01 to 10:52:18) | `dpms` Off after 1.0 s, On after 0.8 s; same pid |
| 2. Ten off/on cycles (10:52:32 to 10:53:37), 2 s off, across clip changes (index 1 → 2 → 3, i.e. during 02-wake) | all 20 switches confirmed, 0.2 to 1.0 s; same pid; no `.lkg-screen.*` temp file left |
| 3. Long dark plus button wake (10:53:51 to 11:23:25, 29½ min) | the owner pressed play/pause: "Yes, it came back". The player wrote `on` to the file (mtime 16:23:25 UTC); `dpms` On; same pid (43993 since the install) |
| 4. Menu restart while dark (11:26:41, the owner's yes) | `dpms` Off before. The old player left and lit the screen (On at +0.1 s). The new player started at +1.7 s and set Off at +2.6 s. The file still said `off`. Then `on` from the Mac: confirmed in 1.0 s |

**Not checked**
- the user's own pause across a dark (check 6 in the list above);
- the back button while dark (check 9);
- `enabled` while dark;
- whether the picture returned at once or after a moment (the owner did not say);
- one show round's length after the cycles;
- mode 5 and preparing while dark.

**State at 11:27**
- The screen is on. The trial copy of 0004 runs until the Go's next restart. Making it permanent is the owner's call.
- **Way back without a restart:** copy `held/lkg-player-0003` back and restart the menu.

## 03 Dec 2026, 11:34 EST. Patch 0004 made permanent by the owner

The owner ran `held/install-permanent.sh` (md5 `a80ae1c8…`, expecting `edb7f2b5…`) with their password at about 11:33. Its output:
- "installed the changed player";
- "host key regeneration was already off";
- "player: edb7f2b57be23e6e stock: f3fdfabd04658f53";
- "/media/root-ro is read-only again".

Checked at 11:34: the permanent layer reads `edb7f2b5…`; it is mounted `ro`; the running player is `edb7f2b5…`. A restart of the Go now keeps 0004.

# Patch 0005: finished H.265 clips (03 Dec 2026, 10:40 to 12:47 EST; Go 15:40 to 17:47 UTC)

Builder: Claude Opus 5.5. Brief: `PLAN-h265.md`. Branch `worktree-agent-ae055a4fa6a7f15c4`.
On the Go only reading and copies into `/home/lkg/data/held/h265-*/`; no player installed, no menu
restart, no sudo, `media/` untouched, `install-permanent.sh` untouched. Colima was started for
this work (it was not running) and stopped at the end. From 10:52 to 11:27 EST another session's
trial had the Go: no GStreamer runs on the Go then.

## What changed, file by file

- `patches/0005-hevc-finished-clips.patch` (new; on top of 0004; 7 files, +341 −15; sha256 `97db4664…`):
  - `lkg-player/src/hevc_check.h` (new, plain C, so it can be tested): reads the MP4's `hvcC`
    box and its first sequence parameter set (emulation-prevention bytes removed; profile, tier and
    level including sub-layers; chroma format; size and conformance window; bit depths; the
    sub-layer ordering info `sps_max_dec_pic_buffering` and `sps_max_num_reorder_pics`). Every read
    is bounds-checked; a short or broken box counts as "not read". `hevc_finished_refusal()` gives
    NULL for Main (or Main-compatible) profile, 4:2:0, 8-bit, no reordering, and a coded picture
    exactly the sample entry's size with no cropping; otherwise the reason, for the log.
  - `media.c`: the MP4 probe keeps the `hvcC` result (`Decoder.hevc_info`).
  - `config.c`: an H.265 clip with a finished sidecar that passes the check is marked
    `hevc_direct`, and its prepared copy is not looked for. The clip is still probed once (a flag
    stops the old second probe). A refused clip gets one log line and goes on exactly as before.
  - `slideshow.c`: `hevc_direct_clip()` adds the size rule (1440 to 1472 x 2560, or 2880 x 2560
    with `"wide": 2`) through `screen_sized_dims()`, the same test the H.264 graphics route uses,
    so the two cannot drift apart. Such a clip is never prepared (not by the background worker,
    not by `--prerender`, not at load) and takes the graphics route (mode 4) like a finished H.264
    clip. Log lines as in `README.md`.
  - `gstreamer.c`: `h265parse ! v4l2slh265dec` for H.265, with the same
    `video/x-raw(memory:DMABuf),format=DMA_DRM` caps and appsink as H.264. Before the pipeline is
    built, if `v4l2slh265dec` is not in the registry the player loads `v4l2codecs` itself
    (`gst_plugin_load_by_name`) and logs it; if it is still missing, a clear error and the next clip.
  - `main.c` (single clip): the same rule, on the video layer as for H.264 there.
  - `player.h`: the new fields.
- `test/hevc_check_test.c`, `test/hevc_check_vectors.h` (new): 72 checks (below).
- `README.md`: rows, "The change: finished H.265 clips (0005)".
- Loop maker (`loops/`): `--hevc` and `--hevc-crf` (`loops/README.md`), and a PSNR fix (below).

## Build [verified]

- 0004 first, with 0005 set aside: `edb7f2b57be23e6e322a10b7de3de9de07733a57aa65a8825c78813db4cdbe40`,
  the same bytes as the main checkout's `out/lkg-player-0004`; kept as `out/lkg-player-0004` here.
- `out/lkg-player`, patches 0001-0005: **sha256 `6235bd957a0da26d27f4d0735fa117ba11c994c25522c7dc90ecf87d9e748e0a`**,
  736,232 bytes (built 11:16 EST); the same two warnings as the stock build and no others; the same
  16 libraries.

## Tests [verified, in the container]

`./go-player/build.sh --test`: `hevc_check: 72 checks, 0 failed` and `screen_state: 95 checks,
0 failed`; the H.265 tests also passed once built with `-fsanitize=address,undefined`. Vectors
(`test/hevc_check_vectors.h`): the `hvcC` boxes of real x265 encodes, their fields read
independently with ffmpeg's `trace_headers`: the loop maker's 2880x2560 02-wake cut (accepted;
refused at 1440x2560 or 2880x2558), Main 64x64 (accepted), B-frames (refused: reorders, DPB 5),
Main 10 (refused: profile; depth 10 read), 4:4:4 (refused: profile; chroma 3 read), 100x100 coded
as 104x104 with a crop window (refused), three temporal sub-layers (the fields after the
sub-layer part come out right). Every shortened box (each length from 0 to full) is refused
without reading past its end; 40,000 corrupted or random boxes never crash; emulation-prevention
and ue(v) cases. Nothing of the decoding can run on the Mac.

## The decoder and the GStreamer registry [verified by reading the Go]

- The Go's root is an overlay: a read-only layer and a memory layer that a restart empties. The
  registry cache in the read-only layer (`/media/root-ro/home/lkg/.cache/gstreamer-1.0/registry.aarch64.bin`,
  25 Nov 14:48 UTC, from the image build) lists **no** V4L2 stateless decoders: it was written
  where the video device was missing.
- `v4l2codecs` asks GStreamer to rescan it when the `/dev/media*` devices change, so at each boot
  the first GStreamer user rescans it into the memory layer. Today (boot 12:57:37 UTC) the cache
  was rewritten at 12:58:10 and lists `v4l2slh264dec`, `v4l2slh265dec`, `v4l2slmpeg2dec` and
  `v4l2slvp8dec`. A rescan started from a copy of the image's cache found the same decoders in
  0.5 s (`held/h265-registry/`). So the "missing H.265 decoder" in the decode-test report was not
  reproduced; the report's run may have caught a cache from before the rescan [inference].
- The player does not depend on it: if `v4l2slh265dec` is missing it loads `v4l2codecs` in its own
  process, which registers the decoders the device offers now whatever the cache says
  [from GStreamer's plugin loading; the backstop itself is not tried on the Go].
- **Video memory** [from the GStreamer 1.26.2 source, `sys/v4l2codecs`, not measured]: the
  decoders allocate their picture buffers once, H.264 `DPB + min + 4`, H.265 `DPB + min`
  (`min` at least 2, from the downstream allocation query). Today's H.264 clips signal a DPB of 1
  (`max_dec_frame_buffering` 1); x265 always signals 3 without B-frames
  (`sps_max_dec_pic_buffering` = reorder + 2 + 1). So an H.265 clip should take about two 11 MB
  buffers fewer than the same clip in H.264.
- A second decoder beside the playing show failed for memory today, as `LESSONS.md` says:
  `Not enough memory to allocate source buffers` from `v4l2slh265dec` (CmaFree 0.4 MB before,
  24 MB after), at 16:28 UTC with the 0004 trial player showing the H.264 show.

## Keyframes: why no level is named in the x265 settings [verified on the Mac]

The plan asked for level 5.1. With `level-idc=5.1`, x265 also caps the bit rate at level 5.1's
limit (its settings record in the stream says `vbv-maxrate=160000 vbv-bufsize=160000`), and
02-wake's busiest seconds need more. Measured per frame on 02-wake (YUV PSNR against the
uncompressed double-wide picture; frame before / keyframe / frame after):

| Keyframe | H.264 CRF 17 | x265 CRF 17, level 5.1 named | x265 CRF 18, no level (final) |
|---|---|---|---|
| 300 | 43.3 / 47.0 / 44.4 | 45.1 / **39.1** / 45.4 | 42.5 / 47.5 / 45.3 |
| 360 | 44.4 / 48.3 / 46.4 | 47.1 / **38.5** / 47.6 | 42.7 / 49.6 / 47.6 |
| 420 | 43.3 / 47.0 / 44.5 | 45.4 / **38.2** / 45.6 | 42.4 / 47.7 / 45.4 |

With the cap, every keyframe in the busy part was a soft frame (7 to 9 dB worse), repaired by a
large P-frame after it: a visible pulse every 2 s [inference]. The cap stayed whatever else
changed (1 or 3 frame threads, lookahead 10, 25 or 30). Without a level x265 caps nothing and
writes level 5.0 (150), from the picture size and frame rate; the keyframes then jump up like
H.264's. The Go's decoder does not check levels [inference: the level is only a field of the
parameter sets passed to the driver; the Go has never been shown a 5.0 stream]. The earlier
decode-speed test (`reports/h265-decode-test-2026-12-03.md`) used capped level-5.1 files: its
rain file ran at 152 Mbit/s, the final one at 178 Mbit/s, so its 36 frames a second may not hold.

Two mistakes of mine on the way, both caught: a first set of keyframe tests was run on a short
cut (frames 440-680), where x265's results were partly chance; and zsh read `"$P:rc-lookahead=…"`
and `"$P:cutree=0"` as `$P` with the `:r` and `:c` modifiers, so several "variants" were in fact
other settings (seen in each file's x265 settings record). Only the full-clip runs above count.

## The PSNR pairing fix in the loop maker [verified]

ffmpeg's `psnr` pairs each frame with the reference frame at or before its time. The lossless
masters (Matroska) store times in whole milliseconds (frame 2 at 0.067 s), the MP4s exactly
(0.0667 s), so about a third of the frames were compared with the frame before. 02-wake, H.264
CRF 17 as shown against its lossless master: 30.6 dB average, 20.3 lowest with the old pairing;
32.3 and 28.5 with `psnr=ts_sync_mode=nearest` (`psnrGraph` in `loops/lib/ffmpeg.mjs`, used by
`psnrRgb`). PSNRs in loop-maker reports made before this are too low for moving clips (still
frames are unaffected). All numbers below are paired by the nearest time.

## CRF match and sizes [verified on the Mac]

Each clip was encoded from its lossless master with the loop maker's own argument builders
(H.264 CRF 17 as the wide clips are made today; x265 with the final settings). 02-wake: frames
200-795 of `loops/out/weather-show-73/work-66v/weather-show-73-66v-interlaced-master.mkv` in the
main checkout (595 frames, read only). Rain: the 14 s rain film's interlaced loop
(`loops/out/rain-hevc/work-66v/`, 420 frames). PSNR in dB, average / lowest frame, paired by the
nearest time. "As shown": the 2880-wide file brought back to the 1440-wide picture the Go shows
(`psnrRgb`), against the uncompressed double-wide picture and against the lossless 1440 master.
"YUV": the 2880-wide picture itself against the uncompressed one, brightness / colour.

| Clip | Codec, CRF | MB | Mbit/s | As shown vs uncompressed | As shown vs lossless | YUV Y / U / V |
|---|---|---|---|---|---|---|
| 02-wake | H.264 17 | 175.3 | 70.7 | 41.05 / 37.01 | 32.27 | 45.58 / 45.82 / 45.82 |
| 02-wake | x265 17 | 192.9 | 77.8 | 42.51 / 38.44 | 32.46 | 48.21 / 46.70 / 46.68 |
| 02-wake | **x265 18** | 173.0 | 69.8 | **41.72** / 37.58 | 32.35 | 47.38 / 45.82 / 45.79 |
| 02-wake | x265 19 | 154.1 | 62.2 | 40.92 / 36.75 | 32.22 | 46.55 / 44.94 / 44.91 |
| rain | H.264 17 | 401.1 | 229.2 | 37.54 / 36.30 | 29.79 | 41.93 / 41.99 / 41.92 |
| rain | x265 17 | 357.6 | 204.4 | 38.28 / 36.88 | 29.91 | 43.74 / 42.09 / 42.08 |
| rain | **x265 18** | 312.0 | 178.3 | **37.45** / 36.04 | 29.75 | 42.89 / 41.19 / 41.19 |
| rain | x265 19 | 270.6 | 154.7 | 36.64 / 35.22 | 29.56 | 42.06 / 40.31 / 40.33 |

**CRF 18 is the default** (`HEVC_CRF`): the highest CRF that matches H.264 CRF 17 as shown on
both clips. On 02-wake it is 0.7 dB better on average; on rain 0.09 dB lower on average and
0.26 dB lower on its worst frame (too little to see [inference]); CRF 19 is below H.264 on both.
CRF 17 would beat H.264 on both (by 1.5 and 0.7 dB) but makes 02-wake 10 % larger and the rain
film 204 Mbit/s, closer to the H.264 rain's 229 Mbit/s that the Go could not decode at speed.
x265 keeps brightness better (Y +1.8 and +1.0 dB) and colour equal (02-wake) or worse (rain, U/V
−0.8 dB). Rows made earlier with level 5.1 named (capped, level 153) are left out: one of them made
rain CRF 17 look smaller than CRF 18.

Today's show (page `weather=1&button=1&hi=76&lo=64&wx=cloudy&turnS=14&puckX=0&puckZ=-1.3`, 66
views), H.265 at CRF 18 in `loops/out/daily-20261203-hevc/` against the H.264 daily render
`weather-show/daily/renders/daily-20261203-080457/` (main checkout, read only). Same frames,
repeats (01-sleep 4, 04-weather 2) and round (100.67 s); the joins and views check images are
byte-identical to the daily render's, so the page drew the same picture.

| Clip | Seconds | H.264 MB | H.264 Mbit/s | H.265 MB | H.265 Mbit/s | Change |
|---|---|---|---|---|---|---|
| 01-sleep | 6.667 | 11.23 | 13.48 | 10.54 | 12.65 | −6.2 % |
| 02-wake | 19.833 | 175.31 | 70.71 | 173.04 | 69.80 | −1.3 % |
| 03-digits-on | 3 | 15.04 | 40.12 | 12.76 | 34.03 | −15.2 % |
| 04-weather | 14 | 97.32 | 55.61 | 94.37 | 53.93 | −3.0 % |
| 05-digits-off | 6 | 18.93 | 25.24 | 14.60 | 19.47 | −22.9 % |
| 06-return | 17.167 | 113.40 | 52.84 | 110.88 | 51.67 | −2.2 % |
| **Show** | | **431.24** | | **416.20** | | **−3.5 %** |

Rain film, H.265 at CRF 18: `loops/out/rain-hevc/rain-hevc-interlaced-66v-go-wide-hevc-2880x2560.mp4`,
311,998,404 bytes (178.3 Mbit/s), md5 `02d95727390dcaef0a09baccf61c6193`, level 150, sidecar
`{"finished":true,"repeat":1,"wide":2}`; the H.264 version at CRF 17 is 401 MB (229 Mbit/s). This
file replaced the first rain render of the afternoon (made with level 5.1 named: capped, 152
Mbit/s).

Making them: the show took 1515 s (encoding 1373 s) against the H.264 daily render's 464 s (315 s),
peak memory 1.8 GB. Both CRF sweeps (ffmpeg at `nice 10`, up to two x265 encodes) ran beside the
show render, so all three were slower than alone; an earlier 02-wake run went at 2.7 frames a
second in x265 against 5.5 in H.264, the rain film at 0.7 against 1.0.

## Frame-exact check on the Go [not done]

Tried once beside the playing show (16:28 UTC, the 0004 trial player showing the H.264 show) with
a 60-frame 2880x2560 x265 cut (`held/h265-check/builder-hevc.mp4`): `v4l2slh265dec` could not get
its buffers (`Not enough memory to allocate source buffers`; CmaFree 0.4 MB just before, 24 MB a
little after). Not retried, as asked: it needs the show stopped (`LESSONS.md`: a second decoder
"works only sometimes" and slows the player).

Everything is on the Go for that window (md5 of every file checked after copying):
`held/h265-show/` (the six clips, sidecars, manifest), `held/h265-rain/` (the rain clip and
sidecar), each clip with `<clip>.mac` beside it (the Mac's ffmpeg decode, one MD5 per frame,
NV12), and `held/h265-check/framecheck.sh` with a registry cache that lists `v4l2slh265dec`. With
the show stopped:

```sh
ssh -i ~/.ssh/living_frame_go lkg@lkg.local sh /home/lkg/data/held/h265-check/framecheck.sh \
  /home/lkg/data/held/h265-show /home/lkg/data/held/h265-rain
```

It writes only `<clip>.go` beside each clip. Expected: every clip `IDENTICAL`, with 200, 595, 90,
420, 180, 515 and 420 frames; about 2,420 frames at about 4.6 a second (`LESSONS.md`), so about
9 minutes. Its seconds include a copy of each frame to ordinary memory, so they are not playing
speed. The decode test this morning found H.265 frame-exact on its own test clips (made with
level 5.1 named), so a difference here would point at these clips' settings (level 5.0, the bit
rate) [inference].

## What the on-device trial must check

First, with the show stopped, the frame-exact check above. Then install as in `README.md` (memory
layer), with the H.265 show in `media/` in place of the H.264 one: only the six `.mp4` files and
their `.mp4.json` sidecars from `held/h265-show/` (not the `.mac`, `.go`, `registry.bin` or
manifest files); keep the H.264 show in `held/` to swap back. Then
`sha256sum /proc/$(pgrep -x lkg-player)/exe` = `6235bd95…`.

1. **Log lines** (owner, `journalctl -u lkg-menu`): for each clip
   `Finished video through the graphics route (mode 4, double-wide, H.265): …` and
   `lkg-player: H.265 decoded in hardware (level 5.0, 3 pictures held, mode 4): …`. Not expected:
   `… is H.265 but …; it is prepared as before`, `H.265 hardware decoding failed`, `v4l2slh265dec
   was not in the GStreamer registry` (if it appears, the backstop worked: note whether it says
   `found`).
2. **No preparing:** no progress bar, and no new file in the player's cache folder
   (`ls -la --time-style=full-iso` of it before and after one round).
3. **Frames drawn per second**, as measured for H.264 (GPU jobs / 2 and decoder interrupts), for
   02-wake and the rain film against H.264 (rain 24.5 a second in H.264, 14 s stretched to 17.2 s);
   and one round of the show: about 100.7 s if every clip runs at speed.
4. **Video memory:** `grep -i cma /proc/meminfo` during an H.265 clip and during the H.264 show.
   From the GStreamer 1.26.2 source (not measured): the H.264 decoder asks for DPB + 2 + 4 picture
   buffers, the H.265 one for DPB + 2, and x265 signals a DPB of 3 against H.264's 1, so H.265
   should need about two 11 MB buffers *fewer*. A second decoder beside the playing show failed for
   memory today ("Not enough memory to allocate source buffers", CmaFree 0.4 MB), as LESSONS says.
5. **Clip changes and repeats** with no black (01-sleep repeats 4 times, 04-weather twice); a
   whole round; the wake and rain clips by eye for a soft frame every 2 s (the keyframes: see
   "Keyframes" above), and against the H.264 show for colour fringes and blocks.
6. **The screen switch (0004) during an H.265 clip:** off, on, the clip goes on.
7. **Gallery thumbnails** of the H.265 clips in the menu (the menu makes them, not the player).
8. **Before any restart of the Go:** take the H.265 clips out of `media/` (the permanent player,
   0004 since this afternoon, would prepare each one for minutes), unless 0005 has been made
   permanent.

## The Go now (17:47 UTC), unchanged by this builder

- Player running: `edb7f2b5…` (0004), the same as the permanent one in `/media/root-ro` (0004
  became permanent while this work went on). The H.264 show plays from `media/`; CmaFree 26 MB.
- Added by this builder, all in `/home/lkg/data/held/`: `h265-registry/` (6 MB, the registry
  rescan), `h265-check/` (24 MB: the 60-frame cut, a registry cache, `framecheck.sh`),
  `h265-rain/` (300 MB), `h265-show/` (401 MB). `h265-test/` is the morning decode test's.
  Copying the show ran at about 1.3 MB/s (416 MB, 17:41 to 17:46 UTC, beside the playing show).

## Unsure, or for the orchestrator

- **Not tried on the Go at all:** the 0005 binary, a level 5.0 H.265 stream, the decoder backstop,
  the frame-exact check of these clips, and the decode speed of the uncapped rain clip
  (178 Mbit/s; the decode test's 36 frames a second were at 152 Mbit/s).
- **Rain at CRF 18 is 0.09 dB below H.264 CRF 17** as shown (0.26 dB on its worst frame). If the
  trial shows it softer than the H.264 rain, CRF 17 (204 Mbit/s) is the next step, if the
  decoder keeps up.
- **Colour:** x265 is up to 0.8 dB weaker in the colour planes on the rain film; worth a look on
  the glass for colour fringes on the rain (trial item 5).
- **Rule note:** the two CRF sweeps (ffmpeg encodes, not loop-maker renders) ran beside the show
  render, up to three x265 encodes at once; the Mac coped (show render peak 1.8 GB), but it was
  more than "one render at a time" means. No render ran near 05:00.
- `go-player/out/lkg-player-0004` (`edb7f2b5…`) kept in this worktree; the main checkout's
  `go-player/out/` was not touched.
- For `LESSONS.md` (not added here; see the builder's report): the PSNR pairing, x265's level
  cap, zsh's `$P:r`/`$P:c` modifiers, the registry rescan at boot, and x265 not giving the same
  bytes twice.

## 03 Dec 2026, 13:08 EST. Patch 0005 trial on the Go (orchestrator, Claude Opus 5.5, owner at the Go)

- **Frame check** (show stopped, 12:51 to 13:00 EST): all six show clips and the rain film IDENTICAL,
  Mac against Go, every frame (200, 595, 90, 420, 180, 515; rain 420).
- **Installed for trial:** the H.264 show moved to `held/show-h264-trial/`; the six H.265 clips and
  sidecars from `held/h265-show/` into `media/`, plus the rain film as `media/07-rain.mp4` (+ json);
  `lkg-player` = `6235bd957a0da26d…` (memory layer only); menu restarted 13:00:24 EST (18:00:24 UTC).
- **Speed** (GPU jobs / 2, two rounds): every clip drew 28.3 to 29.7 frames a second.
  **07-rain open 14.02 and 14.16 s, drawing 29.61 and 29.56** (H.264: 24.5, 17.2 s). Round about 116 s
  with the rain (show alone about 100.7 s as planned).
- **No preparing:** the cache folder changed only in the menu's own `.slideshow-*` playlist files.
- **Video memory:** `CmaFree` 0 to 25 MB, sampled every 5 s; it touched 0 several times with no
  failure and no slowdown.
- **No errors** reached the Mac's checks. **Not read:** the player's log lines (item 1); `lkg` cannot
  read the system journal. **Not yet checked:** the owner's view of the rain (item 5), the screen
  switch during an H.265 clip (item 6), gallery thumbnails (item 7).
- **State now:** trial player 0005 running with the H.265 show and rain in `media/`. The permanent
  player is still 0004 (`install-permanent.sh` still expects `edb7f2b5`), so before any restart of the
  Go the H.265 clips must come out of `media/` (or 0005 be made permanent). The 05:00 job would push an
  H.264 show and leave `07-rain.mp4` in `media/`.

## 03 Dec 2026, 13:18 EST. Patch 0005 made permanent by the owner; the show back to six clips

- Owner's verdict on the H.265 rain: "I think it looks better".
- `install-permanent.sh` now expects `6235bd957a0da26d…` (0005); the owner ran it about 13:17 EST:
  "installed the changed player", host keys unchanged, `/media/root-ro` read-only again. The
  permanent layer's player reads `6235bd95…`.
- Trial item 6 passed: the screen switch during an H.265 clip, off (dpms Off in 0.8 s) and on (1.0 s),
  the show drawing again after.
- `07-rain.mp4` went back to `held/h265-rain/` under its own name; menu restarted 13:17:55 EST; the
  show in `media/` is the trial's six H.265 clips. The daily job now renders H.265 (`--hevc`) and
  shows rain on rainy days (`weather-show/daily`).
- Still unchecked: the player's log lines (owner only) and the gallery thumbnails.

## 03 Dec 2026, 14:35 EST. Old clips deleted

At the owner's word, every test clip and show in the Go's `held/` was deleted, including `h265-*`, `show-h264-trial/` and the
trial show in `show-prev/`. Kept there: `lkg-player.stock`, `lkg-player-0002`, `lkg-player-0003`, `install-permanent*.sh`,
`lkg-menu.conf.before-*`, `show-next/`, `show-prev/` (empty). The Go's data partition has 43 GB free.

# Patch 0006: play requests for the Apple Home player (15 Dec 2026, 11:00 to 11:26 EST)

Builder: Claude Opus 5.5. Brief: `PLAN-home-player.md`, half 1 and "How it works" (the contract
with the helper, built at the same time by another builder). Branch `worktree-agent-a7a42fef7ec0cf6a9`.
**Nothing near the Go:** no ssh, no copies, no restarts. Colima was started for this work (it was
not running) and stopped at the end. `homekit/`, `tools/` and `weather-show/` untouched (only read).

## What changed, file by file

- `patches/0006-play-list.patch` (new; on top of 0005; 2 files, +751 −33; sha256 `9fd88776…`):
  - `lkg-player/src/play_request.h` (new, no DRM or GStreamer, so it can be tested): the names
    (`play_entry_name`, `play_names_fill`, `play_find`), the request (`play_request_parse`,
    `play_split3` for names with spaces), the hold (`play_in_range`, `play_next_index`), what a
    request does (`play_request_apply`), the clock for a pause while dark (`play_pause_start`), the
    files (`play_file_take`, `play_file_remove_stale`, `play_state_format`, `play_state_write`,
    replaced whole like `screen_state_write_on`), and `play_log_text` for the log.
  - `slideshow.c`: the previous/next buttons' change of clip moved, unchanged, into
    `change_clip()`, which a request uses too. `play_check_request()` (one look at `lkg-play`, about
    every 0.25 s at the top of the loop, after the screen switch's look) and `play_report()`
    (`lkg-playing`, at every change). The stale file is removed at the very start of
    `slideshow_run`, before the playlist is read. At a clip's end the next index comes from
    `play_next_index` (not held: `index + 1`, as before); a held one-clip range is rewound by the
    repeat code (`hold_again`, `plays` back to 1); a held still gets a new deadline instead of a
    reload. A button press (previous/next) sets the hold off.
- `test/play_request_test.c` (new): 461 checks (below).
- `README.md`: the 0006 row, "The change: play requests (0006)", the way back to 0005, the
  install-permanent section brought up to date (the 0004/0005 rows still said "not yet tried").
- `install-permanent.sh`: expects `3a4ccce2…` (0006). **Prepared, not run, not copied.**
- `out/` (not in git): `lkg-player-0005` copied from the main checkout (`6235bd95…`),
  `lkg-player-0006` + `.info`.

## Decisions the contract left open

- **"File name"** = the media file's name as the menu lists it: the last part of the playlist entry
  without the `.json` the menu appends (`gallery_playback.c` L130-131 writes `<path>.json` per
  line). So the helper writes and reads `03-temps-stay.mp4`; `03-temps-stay.mp4.json` is accepted.
- **Names with spaces:** no quoting. The request is split where all three parts are names in the
  playlist; none or more than one way: refused. `lkg-playing` puts the state in the last two words.
- **`play` and `all <first>` lift a pause** (music-player style; the plan says "it starts at once").
  The buttons in slideshow mode keep a pause across a change of clip; a request does not. One line
  (`*paused = 0` in `play_check_request`) if the orchestrator wants the buttons' way.
- **Naming the clip already playing** (as `<first>`) does not reload or rewind it: it goes on and is
  now held. A clip that failed to load is loaded again.
- **After `<first>` outside the range, `<from>` follows directly** (clips between are skipped). The
  other choice, "play on in list order until the range", would let `play 01-projector-up
  03-temps-stay 03-temps-stay` show up, in, stay; but a `<first>` after the range would then play a
  whole round first. With the contract's own uses (arriving clip right before the staying clip, or a
  still three times) both give the same result.
- **`lkg-playing` is left in place when the player leaves**, so it does not vanish at every menu
  restart (the 05:00 run, the village's switches) and make the helper think the player is old. After
  the back button it is out of date until the show starts again. A helper that must know whether a
  player runs can check `pgrep -x lkg-player`; the file is rewritten within about 4 s of a player's
  start, and after every request carried out (its mtime moves even when the line stays the same).
- **The hold is off at every start** (the stale request removed), as the plan wants.
- **Requests in manual mode** (a single folder from the menu) work, but there a clip repeats
  forever anyway, so `held` changes nothing.

## Build [verified]

- `out/lkg-player`, patches 0001-0006: **sha256 `3a4ccce2b76553f8f924dc06ada5732d9937ca8927a00bab31419e3419e81ad2`**,
  776,056 bytes, built three times with the same bytes; the same two warnings as the stock build
  and no others; the same 16 libraries.
- The toolchain check: with 0006 set aside the build gives `6235bd95…` again, byte for byte the
  stored 0005 (so the image has not drifted since 3 Dec).
- The series applies to a fresh copy of the pinned commit with `patch` (no fuzz, no offsets) and
  with `git apply --check`, and gives the same tree.

## Tests [verified, in the container]

`./go-player/build.sh --test`: `play_request: 461 checks, 0 failed`, `hevc_check: 72`,
`screen_state: 95`, all passing; also passing built with `-fsanitize=address,undefined` (which
found one length mistake in the test itself, fixed). They cover:
- names: the `.json` rule, exact case, no prefixes, no paths, the first of two equal names, an
  entry with no name;
- requests: every word, line ends (`\n`, `\r\n`, none), only the first line, blanks, tabs, names
  with spaces, ranges that wrap, ambiguous splits refused, unknown words and names, NUL bytes,
  requests cut short as by a writer that wrote in place;
- the worst case for the split (95 names built to match parts of a 1,024-byte line that never fits):
  about 0.3 ms here (1 ms with the sanitizers); the Go's cores are slower, est. a few ms;
- the hold: the next clip not held, one clip, three, wrapping, a clip outside the range;
- what a request does: jump or not, hold on/off, the pause;
- the clock across a pause or resume while dark, against 0004's `screen_hold_delay`;
- the file: none, read, empty, no line end, 1 MB with and without a line end, exactly 1,024 bytes,
  a link to a file (the target kept), a link to nothing, unreadable, a FIFO and a link to one (with a
  3 s alarm against blocking), a folder (left), a link to a folder, a request written right after one
  was taken (kept for the next look), nothing left behind each time;
- the stale file at the start (file, link, FIFO, folder); `lkg-playing` (format, 0644, replaced
  whole, a stale temporary file, a missing folder, a folder in the way); the log text.
- Seven deliberately broken copies of the header (the outside-range rule, no rename, words after
  `pause`, no ambiguity check, a FIFO read, a reload of the playing clip, the dark clock) each made
  the tests fail (1 to 4 checks, or a stop).

Nothing of the slideshow loop, the decoders or the screen can run on the Mac.

## What a change of clip by request costs [from the code, not measured]

- **The same as a button press**, because it is the same function: `worker_cancel` (nothing in the
  show), `decoder_stop` (the pipeline to NULL, its samples released), `current_switch` →
  `current_load_cached` → `config_load_media` (sidecar and MP4 header only) →
  `renderer_release_dma` (the up to 16 imported frames of the old clip released, so the old
  decoder's buffers are free) → `renderer_reconfigure` → `decoder_start` (the new decoder's
  buffers) → the first frame drawn. The old decoder is gone before the new one asks for memory, as
  at every natural change of clip in the show (that path also stops the decoder first). The screen
  keeps showing the last frame meanwhile (it is the renderer's own buffer, not the decoder's).
- **Time:** the held last frame of a change of clip, 0.15 to 0.4 s on the Go (`LESSONS.md`), plus
  the request itself: on tmpfs one `lstat`, `rename`, `open`, a read of at most 1 KB, `unlink`, and
  the parse, well under a millisecond in the normal case.
- **The held one-clip range** is the repeat code itself (`gstreamer_restart`, a flushing seek to 0):
  as smooth as a sidecar `"repeat"`, about 0.11 to 0.17 s at the loop (`LESSONS.md`), and the file is
  not opened again. The end of a longer range (`<to>` to `<from>`) is an ordinary change of clip.
- **When nothing is written:** one `lstat` of a missing file every 0.25 s, and one small tmpfs write
  per change of clip.

## What only the Go can show

- That a jump in the middle of a wide H.265 clip (decoder stopped mid-stream) is as clean as at a
  clip's end, and that many jumps in a row never run out of video memory. Previous/next presses
  take the same path, but the notes record no test of them on the wide H.265 show: in the 0004
  trial they were only pressed while dark (swallowed).
- Whether, when the screen comes back after a jump made while dark, the old picture flashes for a
  moment: DPMS On first brings back the last frame scanned out before the dark (the old clip), and
  the player draws the new clip right after (0004's wake path, unchanged). Probably too short to
  see behind the display's own wake-up [inference].
- The held repeat looking like a sidecar repeat; the timing of everything by eye.
- The log lines (the owner's password).

## Trial checklist (for the orchestrator; nothing of it has been run)

```sh
K="-i $HOME/.ssh/living_frame_go"; G=lkg@lkg.local; R=/run/user/1000
# A request, written whole as the Home helper will write it:
req() { ssh $K $G "printf '%s\n' \"$1\" > $R/.lkg-play.trial && mv $R/.lkg-play.trial $R/lkg-play"; }
st()  { ssh $K $G "cat $R/lkg-playing; ls -a $R | grep lkg-play | tr '\n' ' '; echo; pgrep -x lkg-player"; }
```

1. **Before:** `ssh $K $G 'sha256sum /proc/$(pgrep -x lkg-player)/exe; ls /home/lkg/data/media; ls -a /run/user/1000'`:
   `6235bd95…`, the names of today's clips (`NN-<view>-<part>.mp4`), no `lkg-play*`.
2. **Install** as in `README.md` ("Install for a test"), `out/lkg-player-0006`; the running player
   reads `3a4ccce2…`. Within about 4 s: `st` shows `<first clip> playing all`, then the name moves
   with the show (`for i in $(seq 12); do st; sleep 5; done`). The show plays as before (frame rate,
   no black at changes).
3. **A view, held:** `req "play 02-temps-in.mp4 03-temps-stay.mp4 03-temps-stay.mp4"` (names from
   step 1). Within about a second the arriving clip plays; `st`: `02-temps-in.mp4 playing held`,
   then `03-temps-stay.mp4 playing held` for at least three of its lengths; `lkg-play` gone. The
   repeat at the loop looks like a sidecar repeat; the clip file is not opened again:
   `ssh $K $G 'P=$(pgrep -x lkg-player); for i in $(seq 20); do find /proc/$P/fd -lname "*media*" -printf "%f %l\n"; sleep 1; done'`
   shows the same descriptor throughout.
4. **A still or a scene clip:** `req "play X X X"` with one name three times: it stays.
5. **The round again:** `req "all"`: after the staying clip ends, its leaving clip follows and the
   round goes on; `st` ends in `all`. Then `req "all 07-countdown-in.mp4"` (a real name): it jumps
   there and goes on.
6. **Pause:** `req "pause"`: the picture holds with the pause mark, `… paused all`; `req "resume"`:
   it goes on. Then `req "pause"` and `req "play …"`: the chosen view plays (the pause is lifted).
7. **The buttons (the owner):** while held, next: one clip on, `… all`; previous: one back. Play/pause
   while held: `paused held`, then `playing held`.
8. **With the screen dark:** `node homekit/src/goFrame/cli.ts off` (or write `off` to
   `$R/lkg-screen` whole), then `req "play <a view's in> <stay> <stay>"`: `dpms` stays `Off`
   (`cat /sys/class/drm/card0-HDMI-A-1/dpms`), `st` names the new clip. Then `cli.ts on`: the new view
   appears from its start. **Owner's eye: any flash of the old picture?**
9. **Wrong files** (after each: the show goes on, the pid is unchanged, `lkg-play` gone, a log line
   for the owner): `req "PAUSE"`, `req "all nope.mp4"`, `req "play 02-temps-in.mp4"`;
   in place, half-written: `ssh $K $G "printf 'all 0' > $R/lkg-play"`;
   large: `ssh $K $G "head -c 5000000 /dev/urandom > $R/.big && mv $R/.big $R/lkg-play"`;
   a FIFO: `ssh $K $G "mkfifo $R/lkg-play"` (removed within a second); a folder:
   `ssh $K $G "mkdir $R/lkg-play"` (left; the show goes on), then `rmdir $R/lkg-play`.
10. **Left from before:** `ssh $K $G "sudo -n systemctl restart lkg-menu.service; printf 'pause\n' > $R/.t && mv $R/.t $R/lkg-play"`:
    the new player (it starts about 1.7 s after the menu) removes it, and the show is not paused
    (`st`: `… playing all`). If it says `paused`, the player was already running when the file
    came; try again.
11. **Video memory:** ten jumps a second or two apart between views, several in the middle of the
    busiest wide clips: no error sign, the pid unchanged,
    `ssh $K $G 'grep -i cma /proc/meminfo; dmesg | tail -5'` shows no failed allocation (CmaFree
    touching 0 is normal, `LESSONS.md`).
12. **End:** `req "all"`. Keep the trial player for the helper's trial, or go back to 0005
    (`README.md`, "Back to the 0005 build"). Before the 05:00 run nothing needs undoing: its menu
    restart starts unheld. A restart of the Go brings back 0005 and empties `/run`.

**Way back at any point:** `README.md`, "Back to the 0005 build" (no password), or a restart of
the Go.

## Unsure, or for the orchestrator

- **Contract gap:** a stale `lkg-playing` (the player left, or 0005 put back without a restart)
  looks like a live one. Remove it when going back to 0005; the helper may check `pgrep -x lkg-player`.
- A request written during a menu restart (between the old player's end and the new one's start)
  is removed as stale. The helper can see it: `lkg-play` gone and `lkg-playing` saying `all`, newly
  written.
- Previous/next while dark only light the screen (0004) and leave the hold as it was.
- The owner may want a pause kept across a request (the buttons' way): one line, above.
- For `LESSONS.md` (added): the playlist's entries are media paths with `.json` appended, so the
  names in `lkg-play` and `lkg-playing` are the media files' names.
