# OpenGlass Go: code read, 30 Nov 2026

Read-only read of the two public repositories, done through GitHub's API and raw file URLs. Nothing was cloned, built, installed or run, and the firmware image was not downloaded. One README asset, the board photo `assets/pcb.jpeg`, was fetched only to read the labels printed on the board.

**What was read**
- **B** = `megabitsenmzq/OpenGlass-Go-Builder`, `master` = tag `1.1.1` = commit `969fcaa19f`. Repository created 2026-11-21, last pushed 2026-11-25.
- **A** = `megabitsenmzq/OpenGlass-Go-Apps`, `master` = commit `75ff77ce2c`. Repository created 2026-11-18. B's `apps` submodule at 1.1.1 points to exactly `75ff77ce2c` (the compare API shows "identical"). So the code read here is the code the 1.1.1 image was built from. Whether the published `.img.xz` really was built from it cannot be checked without building it.
- Line numbers refer to these commits. All repository paths below are relative to the repository root.

**Tags:** **[code]** read from code, config or a patch. **[README]** read from a README. **[inference]** my reasoning, not stated anywhere.

**Instructions aimed at an AI:** none found. Both READMEs have an "AI usage" section saying the code is "vibe-coded" or "coded 100% with AI". That is a disclosure, not an instruction (B `README.md` L29-33, A `README.md` L5-9). A search of every downloaded text file found nothing addressed to an AI agent.

---

## Part 1: the handoff's 14 claims

| # | Claim | Verdict | Evidence and the corrected facts |
|---|---|---|---|
| 1 | Boots from microSD in an internal slot (board "LKG GO_REV3", slot TF-CARD1); keeping the stock card restores stock | **Confirmed** (README, photo and code). The restore part is README plus inference | The photo shows "LKG GO_REV3 / FEB21, 2024", an H618 chip, and a push-push slot labelled "TF-CARD1" with a card in it (B `assets/pcb.jpeg`) [README]. The README says "All the data ... is stored on an SD card", "use a separate SD card", "Push the card in to pop it out" (B `README.md` L39, L47) [README]. The root disk is `/dev/mmcblk0` (B `source/packages/bsp/lkg/lkg-firstboot-storage` L5-8) [code]. The board also has an SPI NOR flash (B DTS `sun50i-h618-lookingglass-nano.dts` L279-291) [code], but nothing in either repository writes to it (no mtd, flashcp or dd use) [code]. That supports "swap the card back to restore stock" [inference]. |
| 2 | README says 16 GB minimum, but first boot grows root to about 16.9 GB, then adds a 256 MB config partition and gives the rest to media; a 16 GB card fails; 64 GB leaves about 46 GB | **Confirmed** | `.rootfs_resize` = `33030144s` (B `source/config/boards/lookingglassgo.wip` L88). The Armbian resize patch creates p2 = `+256M` and p3 = the rest (B `source/packages/bsp/lkg/armbian-resize-config-partition.patch` L6-8). `MIN_ROOT_BYTES=16890454016`, and the setup script exits with "Root partition is still smaller than the expected size" (B `lkg-firstboot-storage` L13-19) [code]. If p3 is never created, `lkg-menu` will not start, because of `ConditionPathIsMountPoint=/home/lkg/data` (B `lkg-menu-storage.conf` L4) [code]. So a real 16 GB card (about 15.9 GB) never gets a data partition or a menu [inference from code]. 64 GB card: about 64.0 − 16.9 − 0.27 ≈ **46.8 GB** (≈43.6 GiB) for media; a 32 GB card gives about 14.7 GB [inference, arithmetic]. The README's "at least 16 GB" (B `README.md` L55) is wrong. |
| 3 | First boot on the wall adapter; it sets up storage and lands on the main menu | **Confirmed, plus two facts** | README L59-61 [README]. Code: first boot formats p2 as ext4 `LKG_CONFIG` and p3 as exFAT `LKG_DATA`, creates `media/`, `apps/` and `cache/thumbnails/`, writes `overlayroot="tmpfs:recurse=0"`, then **reboots itself once** (B `lkg-firstboot-storage` L36-82) [code]. Why not use a computer: at every boot `lkg-usb-disk start` loads the USB mass-storage gadget, and if a USB host has configured it within 5 s it stays in USB-drive mode and **skips the menu** (B `lkg-usb-disk` L38-71; `lkg-menu-storage.conf` L3) [code]. |
| 4 | Plugged into a computer: an `LKG-XXXXX` drive (calibration) appears, then `LKG_DATA`; media goes in a `media` folder; "Pre-render All" is in Settings | **Confirmed** (README and code). The source of `LKG-XXXXX` is inference | README L75 [README]. `LKG_DATA` is partition p3 exported by `g_mass_storage` (B `lkg-usb-disk` L45-53) [code]. Nothing in either repository creates an `LKG-XXXXX` drive, so it must come from the device's own hardware or MCU [inference]. The media root is `/home/lkg/data/media` (A `lkg-menu/src/gallery_internal.h` L11). "Pre-render All" is in Settings (A `lkg-menu/src/menu_model.c` L36-38) [code]. **New fact:** while the Go is in this mode, Linux **unmounts** `/home/lkg/data` (B `lkg-usb-disk` L40-43) [code], so SSH cannot see the media folder then. |
| 5 | SSH is `lkg@lkg.local`, password `nano` | **Confirmed, and root is also `nano`** | Hostname `lkg` (B `lookingglassgo.wip` L78). `avahi-daemon` and `ssh` are enabled (L151). `chpasswd lkg:${LKG_USER_PASSWORD:-nano}` and **`root:${LKG_ROOT_PASSWORD:-nano}`** (L85-86) [code]. The login message says the same (B `50-lkg-default-password` L3) [code]. |
| 6 | System changes don't survive a reboot (read-only overlay); this can be switched off in `armbian-config` | **Confirmed**; the `armbian-config` part is README only | Overlay set at first boot (B `lkg-firstboot-storage` L69-72) [code]; README L97 [README]. Consequence: see the security section. **A password changed with `passwd` is lost at the next reboot** while the overlay is on [inference from how overlayroot works]. |
| 7 | Media in `/home/lkg/data/media`, cache in `/home/lkg/data/cache`, calibration at `/run/lkg/visual.json` | **Confirmed** | A `lkg-menu/src/gallery_internal.h` L11-15; B `lkg-mcu.service` L12 [code]. Media on a USB stick is cached in `cache/usb` (A `lkg-player/src/config.c` L14-24) [code]. |
| 8 | `lkg-player` runs from the command line and loops until stopped, e.g. `./lkg-player --calibration /run/lkg/visual.json '/path/Default Cube_qs8x6.png.json'` | **Confirmed, with two caveats** | A `lkg-player/README.md` L28-37; A `lkg-player/src/main.c` L51-77, L625-722 [code]. Caveat 1: the argument is always `<media>.json`, the sidecar path, even for flat media where that file does not exist (main.c L28-30). Caveat 2: the player must own the display, so it **cannot run while `lkg-menu` is running**; the menu gives the display up only while it is playing something itself (A `lkg-menu/src/gallery_playback.c` L272) [code, plus inference that a second process cannot take the screen]. |
| 9 | Quilt media needs a sidecar JSON such as `image_qs8x6.png.json`; the format is in `lkg-player/src/config.c` | **Confirmed, with a correction** | A `config.c` L244-356 [code]. **File names are not parsed**: `_qs8x6` means nothing to the code, and without a sidecar the file is shown flat (L261-285) [code]. **A quilt video's sidecar must contain `"movie": true`**; otherwise the player treats it as a still image and fails (L334-336, L351-354; A `media.c` L809-810) [code]. |
| 10 | Video extensions .mp4 .mov .mkv .webm .avi .m4v; plain H.264 plays in hardware; plain H.265 is transcoded to H.264 | **Confirmed, with limits** | Extensions: A `config.c` L169-182; A `lkg-menu/src/media_scan.c` L27-40 [code]. The hardware path is `qtdemux ! h264parse ! v4l2slh264dec` (A `lkg-player/src/gstreamer.c` L28-35), so only H.264 in MP4/MOV/M4V files plays in hardware [code]. Flat H.264 in MKV/WebM/AVI, and flat VP9 or AV1, would fail [inference: only the HEVC flag is checked, A `main.c` L347]. **Flat H.265 is rescaled during the transcode**: width capped at 1472 and rounded to a multiple of 64, height capped at 2560 (A `lkg-player/src/preprocess.c` L797-845) [code]. A 1440x2560 H.265 file therefore becomes **1408x2504** and is not pixel-exact [inference, arithmetic on that code]. |
| 11 | Quilt video is pre-rendered on the device into the interlaced picture with ffmpeg/libx264 `-preset ultrafast -crf 18`, saved as `<hash>.mp4` in the cache | **Confirmed, plus `yuv420p`** | A `preprocess.c` L215-323: `-vf format=yuv420p[,pad=1472:2560]`, `-c:v libx264 -preset ultrafast -crf 18 -pix_fmt yuv420p`, audio copied or AAC 192k [code]. File names are `%016llx.mp4` plus a `.mp4.meta` file (L626, L717-719) [code]. |
| 12 | The web file manager (dufs) only runs while the Go is on its File Manager screen | **Confirmed** | The menu starts and stops dufs according to the page (A `lkg-menu/src/main.c` L1144-1147, L950-989) [code]. `dufs.service` is installed but **not enabled** (B `lookingglassgo.wip` L151; B `scripts/verify-image.sh` L136-137) [code]. |
| 13 | `lkg-menu` runs as a system service | **Confirmed** | `lkg-menu.service`, `User=lkg`, **no `Restart=`** (B `source/packages/bsp/lkg/lkg-menu.service` L1-18). Enabled in B `lookingglassgo.wip` L151 [code]. |
| 14 | Release 1.1.0 added running external apps | **Confirmed** | Apps commit `c812013840` "New apps feature and SDK." (2026-11-23) adds `lkg-menu/sdk/*` and `apps_*.c`. It is part of B's 1.0.0→1.1.0 submodule bump (`df775577`→`0c9a226a`) [code, compare API]. |

---

## Part 2: questions the plan depends on

### 2.1 The Go as a computer's display ("Desktop Mode")

- **How the panel is driven under OpenGlass:** the H618's **HDMI** output runs at 1440x2560@60 with a forced EDID: `drm.edid_firmware=edid/LCD_0598AUOQHM01.bin video=HDMI-A-1:1440x2560@60e` (B `source/config/bootscripts/boot-lookingglass-go.cmd` L27; DTS L35-44, L144-153) [code]. The EDID blob (256 bytes) parses as maker "LKG", name "LKG-EX00X000", 1440x2560 at a 277.39 MHz pixel clock, with a CEA extension [code: blob read as data]. B `third_party/README.md` L14 says it was extracted from Looking Glass's own GPL compliance kit [README]. A chip marked TOSHIBA (U19) on the board is probably an HDMI-to-MIPI bridge in front of the panel [inference from the photo].
- **What happens on a power-button press after boot:** the STM32 microcontroller sends `USBD` on `/dev/ttyS5`. `lkg-menu` exits and runs `lkg-usb-disk desktop` (A `lkg-menu/src/main.c` L823-826, L915-918, L1329-1333; A `gallery_playback.c` L295-299) [code]. That script restarts `lkg-usb-disk.service`, which unmounts p3 and exports it as a USB drive. It then starts `lkg-usb-mode-watch.service` = `lkg-mcu watch` (B `lkg-usb-disk` L21-36, L38-53; B `lkg-usb-mode-watch.service` L8) [code]. `lkg-mcu watch` asks the MCU for its mode (`MODG`) every second. When the mode is **6 ("standalone")** it remounts the data and starts the menu again. A `SHUT` from the MCU powers off (A `lkg-mcu/src/main.c` L382-434) [code].
- **Who switches the video source:** **nothing in Linux does.** No code sends a mode-set command to the MCU, touches a video switch or turns HDMI off for this mode. The only MCU commands in the code are `CALI`, `PION`, `POWG`, `POWS` and `MODG` (A `lkg-mcu/src/main.c` L247-309, L384) [code]. So the switch to USB-C DisplayPort input, if it happens, is done by the MCU firmware and the hardware, which are not in these repositories [inference].
- **Does the Go still work as the Mac's display?** The code cannot settle this. The README calls this mode "**external display mode**" and says "press again after booting to **toggle external display mode**" (B `README.md` L67, L75) [README]. At boot, if the Go is plugged into a computer, the code goes straight into USB-drive mode and skips the menu (B `lkg-usb-disk` L55-61) [code]. That matches stock "connected mode". **Likely yes, but not proven** [inference]. It must be tested on flash day with the living frame (Bridge must see the Go and the picture must be correct).
- **Choosing the mode from the menu or over SSH:** the menu has no "display mode" item (A `menu_model.c` L26-62) [code]. Over SSH, `sudo -n /usr/local/sbin/lkg-usb-disk desktop` is allowed without a password (B `lkg-menu.sudoers` L2) [code]. It only changes the Linux side (USB drive plus watcher) and does not tell the MCU to switch video [inference]. **No remote way to enter or leave display mode was found.**
- While in display mode, Wi-Fi and SSH stay up, but `/home/lkg/data` is unmounted, so no pushes are possible [code: B `lkg-usb-disk` L40] [inference about SSH].

### 2.2 Playing and switching

**`lkg-player` command line** (A `lkg-player/src/main.c` L51-77, L187-250) [code]:
`lkg-player [--calibration FILE] [--drm-device PATH] [--cache-dir PATH] [--once] [--image-duration S] [--no-restore] [--playlist FILE] [--start-index N] [--manual] [--control-fd FD] [--prerender] [--prerender-item PATH] [--progress-fd FD] [--snapshot FILE] [--parent-pid PID] <media.json>`
- Calibration lookup order: `--calibration`, then `$LKG_CALIBRATION`, then `/run/lkg/visual.json`, then `<media dir>/LKG_calibration/visual.json` (L92-111). Default cache: `$HOME/data/cache` (L113-120) [code].
- **Single file:** a video loops forever. In hardware playback, end of file triggers a flushing seek back to 0 (L681-693; A `gstreamer.c` L398-404) [code]. A small pause at the loop point is possible [inference]. `--once` plays once and exits. A still stays up until killed, unless `--image-duration S` is given (L654-664, L677-680) [code].
- **Signals:** SIGINT, SIGTERM or SIGQUIT stop the player; **SIGUSR1 toggles pause** (L259-273) [code]. There are no keys, socket or watched file in single-file mode [code].
- **Playlist mode:** `--playlist FILE` **requires `--control-fd FD`** (L292-297) [code]. The file has one `<media path>.json` per line (A `lkg-player/src/slideshow.c` L61-101) [code]. The control fd accepts newline-terminated `PLPA` (pause or resume), `PREV`, `NEXT` and `LOOP` (quit). **End of file on the control fd also quits** (L814-889) [code]. Watch out: in the player, **`PREV` moves to index+1 and `NEXT` to index−1** (L853-855) [code]. The player writes the current index to `<playlist>.current` (L103-115, L781-784) [code].
- **Who owns the display:** the player opens `/dev/dri/card0` and takes over the CRTC. `--parent-pid` sets PDEATHSIG=SIGKILL, so a player started by the menu dies with the menu (A `lkg-player/src/process.c` L7-15) [code].

**Remote control of the menu:** **none.** The menu reacts only to the MCU serial port (`/dev/ttyS5`) and to a USB keyboard found by scanning `/dev/input` (A `lkg-menu/src/main.c` L1136-1212; A `usb_keyboard.c` L47-79). There is no socket, FIFO, HTTP, signal handler beyond SIGINT/SIGTERM, or watched file, and no inotify or `listen(` anywhere (search of A) [code]. Keyboard mapping: arrows = PREV/NEXT, Enter = PLPA, Esc = LOOP/back (A `usb_keyboard.c` L165-179, L231-249) [code]. A virtual uinput keyboard created as root would therefore drive the menu, since the menu rescans `/dev/input` every second when no keyboard is open (L198-208) [inference].

**Clean SSH routes, as user `lkg`** (all [inference] built on the code facts cited):
1. **Hand the screen to your own player.** `lkg-menu.service` runs as `lkg` and has no `Restart=`, so `pkill -TERM -x lkg-menu` from an `lkg` SSH session stops it cleanly (SIGTERM handler: A `main.c` L1130-1133) and it stays stopped. Any player it started dies with it (PDEATHSIG). Then start `XDG_RUNTIME_DIR=/run/user/1000 /home/lkg/bin/lkg-player --cache-dir /home/lkg/data/cache --calibration /run/lkg/visual.json ...` detached from the SSH session, for example with `systemd-run --user` or `setsid`. To give the screen back: kill the player, then `sudo -n systemctl restart lkg-menu.service`, which needs no password (B `lkg-menu.sudoers` L1; the wrapper `/usr/local/bin/lkg-menu` does the same, B `lkg-menu` L8-9).
2. **Playlist under remote control:** run the player in playlist mode with a FIFO as the control fd, opened read-write so it never sees end of file: `mkfifo $XDG_RUNTIME_DIR/lkgctl; lkg-player ... --playlist show.txt --image-duration 30 --control-fd 3 3<>$XDG_RUNTIME_DIR/lkgctl`. Then `echo LOOP > fifo` to quit, and `PLPA`/`NEXT`/`PREV` (remember the reversal) to steer.
3. **No custom player at all:** set **Auto Play = On** in Settings (stored in `/var/lib/lkg/config/menu/lkg-menu.conf`, which persists, A `main.c` L177-214). Copy the files into `media/` and run `sudo -n systemctl restart lkg-menu.service`. The menu restarts and plays **every media file under `media/`, recursively** (A `gallery.c` L1901-1906; `gallery_playback.c` L249-276). Writing `auto_play=on` into that file over SSH would do the same; the file is on the root-owned config partition, but its `menu/` folder is owned by `lkg` (B `lkg-wifi-restore` L14) [code].

**External apps (since 1.1.0)** (A `lkg-menu/sdk/README.md` L1-53; A `apps_scan.h` L8; A `apps_host.c` L1098-1429) [code]:
- Each app lives in `/home/lkg/data/apps/<app>/` with an `app.json` (`name`, `exec` as a relative path, `render` = `"hosted"` or `"drm"`, optional `font`, `api_version`). The binary may be mode 0644 on exFAT; the menu then copies it into a memfd and runs it with `fexecve` (L233-280) [code].
- Apps are **started only when chosen in the Apps menu** with the buttons; there is no autostart [code: menu_model.c L30-31, L73-75]. An app runs as `lkg` with the menu's groups, in its own folder, with `LKG_APP_FD`, `LKG_APP_DIR`, `LKG_APP_NAME`, `LKG_DATA_DIR` and `LKG_CALIBRATION` set (L1203-1218) [code].
- While the app runs, the menu forwards buttons and keys to it as events. `SHUT`/`USBD` send it QUIT and the menu kills it. Five `LOOP` (back) presses within about 4 s kill it (L1287-1321, L32-33) [code].
- A `"drm"` app gets the display: the menu drops DRM master (L1146-1158) [code]. Such an app could run `lkg-player` itself [inference].
- Shell scripts as `exec` probably fail on exFAT, because `fexecve` of a script from a close-on-exec memfd does not work [inference]. Use an ARM64 binary, or `chmod`, which exFAT does not support.

**Playlists:**
- The player's playlist is an ordered list file and loops the whole set (`(index+1) % count`) [code: slideshow.c L940, L999].
- There is **one global duration** (`--image-duration`, or the menu's Slideshow Duration of 1, 2 ... 10, 30, 60, 300, 600, 1800 or 3600 s; A `menu_model.c` L54-62). **No per-clip durations or repeat counts.**
- Stills stay up for the duration. A video replays until the duration has passed and moves on only at the end of a loop, so it always plays at least once (slideshow.c L938-958) [code].
- **Stills and videos can be mixed** [code].
- Repeat counts can be faked by listing a clip several times with a short duration [inference].
- The menu's own slideshow order: folders first, then files, case-insensitive name order (`strcasecmp`), recursing into folders (A `media_scan.c` L62-69; A `gallery_playback.c` L51-108) [code]. Name files `01-…`, `02-…` to set the order [inference].
- New quilt files without a cache entry are pre-rendered when the playlist reaches them, with a progress bar on screen (slideshow.c L759-766) [code].

**Power-on and after a power cut:**
- The menu starts at boot. With Auto Play **on** it goes straight into the recursive slideshow of everything in `media/`; with it **off** (the default) it shows the main menu (A `main.c` L1043-1044, L1139-1140; L184-187 for the defaults) [code].
- There is **no "resume last item"**: the `.current` file sits in the cache and is deleted after each run (gallery_playback.c L324-336) [code].
- Power button, from the README: press to boot, press again to toggle external display mode, long-press to shut down (B `README.md` L67) [README].
- In code, a long press makes the MCU send `SHUT`, which leads to `systemctl poweroff`. At final shutdown `lkg-mcu poweroff` sends `POWS false` so the MCU cuts power (A `main.c` L1324-1327; B `lkg-mcu-poweroff-shutdown` L3-5; A `lkg-mcu/src/main.c` L260-277) [code].
- Whether the Go powers on by itself when power returns, without a button press, is MCU firmware and **cannot be determined**. The README says to "Press the power button to turn it on" (L59) [README].

**New files:**
- Nothing watches the media folder. The gallery rescans when a gallery or folder page opens, and a slideshow collects its list when it starts (A `gallery.c` L1894; `gallery_playback.c` L249) [code].
- A file copied in is picked up at the next slideshow start or menu restart; **no reboot is needed** and there is no rescan command [inference from code].
- When a gallery opens, an automatic **cache cleanup deletes cache files that no longer match any media file** (A `gallery.c` L1330-1409, L1907). It can also be run by hand: `/home/lkg/bin/lkg-menu --cache-cleanup` (A `main.c` L1027-1028) [code].

### 2.3 Formats

**Sidecar JSON** (A `lkg-player/src/config.c` L244-356) [code]. The sidecar is named `<full media file name>.json`, for example `loop.mp4.json`:

| Field | Where | Rule / default |
|---|---|---|
| `quilt_settings.viewX` | inside `quilt_settings` | **required**, integer 1-1024 (columns) |
| `quilt_settings.viewY` | inside `quilt_settings` | **required**, integer 1-1024 (rows) |
| `quilt_settings.viewTotal` | inside `quilt_settings` | optional, 1..viewX·viewY, default viewX·viewY |
| `quilt_settings.aspect` | inside `quilt_settings` | optional, > 0, default **0.5625** (1440/2560) |
| `zoom` | top level | optional, (0, 1], default 1 |
| `position_x`, `position_y` | top level | optional, default 0 |
| `focus` | top level | optional, default 0 (shifts views horizontally in proportion to the view phase) |
| `invertViews` | **top level** (not inside `quilt_settings`) | optional boolean, reverses the view order |
| `viewOrderReversed` | top level | optional boolean, XOR with `invertViews` |
| `movie` | top level | boolean, **must be `true` for a quilt video**. It also turns off edge-clamping, so a mismatched aspect gives black bars instead of a crop (L336) |

Other facts about the sidecar and quilt layout [code]:
- Only keys at the right nesting level are read (`json_key` follows nesting depth, L98-127).
- View 0 is at the **bottom left**, rows counted from the bottom (A `renderer.c` L339-348).
- For an 11x6 quilt drawn for this display, use `"aspect": 0.5625` so the views fill the panel [inference: with aspect 0.545 and `movie: true` the shader leaves about 1.5 % black at each side, renderer.c L398-414].

**Layouts and sizes:**
- Quilt video is decoded in **software** (GStreamer `decodebin`, hardware decoders explicitly skipped: A `gstreamer.c` L90-105, L128-133) into I420 when the width and height are even (A `media.c` L655-667; main.c L457-459) [code].
- It is then drawn in GPU mode 8, which **requires the quilt width and height to be at most `GL_MAX_TEXTURE_SIZE`**, with even dimensions (A `renderer.c` L969-976) [code]. The value of that limit on this Mali-G31 is not in the code.
- 4092x4092 (11x6) and 2976x4092 (8x6) are both even, and 4092/11 = 372, 4092/6 = 682, 2976/8 = 372, so tiles divide exactly. They are fine **if** the GPU limit is ≥ 4096 [inference].
- Quilt stills can be larger: they are split into up to 8 texture chunks (renderer.c L1025-1043; `LKG_MAX_CHUNKS 8` in player.h L9) [code].
- Frame rate is taken from the file and kept through the cache; no fixed rate is imposed (preprocess.c L657-660) [code]. The panel runs at 60 Hz (boot.cmd L27) [code].
- **Audio is used:** it plays through PipeWire (`pulsesink`) and is kept in the cache (gstreamer.c L33-35; preprocess.c L271-311) [code].
- MP4/MOV files are probed by a built-in parser that accepts `avc1/avc3/hvc1/hev1` video tracks; anything else falls back to `ffprobe` (media.c L194-233, L465-485) [code].

**"Plain" (non-quilt) video — no sidecar file:**
- **H.264 in MP4:** hardware decode to NV12, shown on a **DRM overlay plane**. The source rectangle is a centred crop to the panel's 9:16 shape, scaled to fill 1440x2560 (A `main.c` L342-359; A `renderer.c` L2400-2485, crop math L2432-2440) [code]. For a **1440x2560 source the crop is exactly 1440x2560 at offset 0,0, so pixels map 1:1 with no scaling and no interlacing** [inference, arithmetic on L2432-2440].
- Colour: the YUV→RGB conversion and chroma upsampling are done by the display engine's own converter. The code sets no `COLOR_ENCODING`/`COLOR_RANGE` plane property (L2301-2368) [code]. The kernel default is BT.601 limited range [inference].
- **H.265:** transcoded and rescaled (see claim 10). **Do not send flat H.265.**
- **Plain still image:** drawn with the interlacing shader using 1 view and crop-to-fill. For an exact 1440x2560 PNG that should be a 1:1 RGB copy [inference from renderer.c L398-447 with views=1, zoom=1, aspect=0.5625].

**Hardware decode path:**
- Allwinner **Cedrus** video engine through V4L2 stateless decoding (`v4l2slh264dec`, `v4l2slh265dec`) with DMA-BUF NV12 output (gstreamer.c L28-35; preprocess.c L923-926) [code]. The player README requires Cedrus, `v4l2codecs` and `cma=256M`; the boot line sets `cma=256M` (A `lkg-player/README.md` L39; boot.cmd L27) [code].
- Kernel patches: maximum decode height raised from 2304 to **4096**, so the limit is 4096x4096 (B `source/patch/kernel/archive/lookingglass-go-6.18/0003-media-cedrus-Allow-portrait-4K-decoding.patch` L18-23). Linear output aligned to 32 px (patch 0005) [code].
- **4:4:4:** the hardware pipeline asks only for NV12 (4:2:0), and Cedrus H.264 decodes 4:2:0 only [inference from general knowledge of Cedrus]. A 4:4:4 H.264 file sent as flat video would go down the hardware path and almost certainly fail. A 4:4:4 quilt source would decode in software, but is converted to I420 first (gstreamer.c L131-133) [code], so its extra colour is thrown away.

### 2.4 Pre-rendering

**Pipeline for a quilt video** [code]:
1. Software decode to I420 (A `media.c` L845-856; A `gstreamer.c` L121-175).
2. GPU interlacing in a GLSL shader on Mali-G31, offscreen through GBM/EGL on `/dev/dri/card0`. Size = the display mode, 1440x2560 (A `renderer.c` L368-447, L2114-2120; slideshow.c L183-185).
3. Readback as BGRA.
4. Piped to `ffmpeg -f rawvideo -pix_fmt bgra -s 1440x2560 -framerate <source fps>` with `-vf format=yuv420p,pad=1472:2560:0:0 -c:v libx264 -preset ultrafast -crf 18 -pix_fmt yuv420p` (preprocess.c L215-323; padding to a multiple of 64 px at L210-213).

The result is `cache/<16-hex>.mp4` plus `.mp4.meta` with the text "1472 2560 fps frames has_audio" (L717-719; media.c L669-697) [code]. Playback of the cache is GPU mode 4: Y and UV planes sampled **nearest-neighbour** with fixed BT.601 limited-range coefficients, cropping the 1472 back to 1440 (renderer.c L381-393, L2583-2586) [code].

**Colour subsampling:**
- **The cached interlaced picture is 4:2:0**, so colour detail is halved in both directions after interlacing (L228-231, L300-301) [code].
- The code does nothing to protect sub-pixel colour.
- Because the lens sends R, G and B of each pixel to different views, halving chroma mixes colour between neighbouring views and pixels. Brightness stays sharp; colour edges soften and cross-talk [inference].
- **Interlaced stills keep full colour:** the still cache is raw RGB24 with an `LKGRGB01` header (preprocess.c L1196-1355) [code].

**Cache key** (A `lkg-menu/src/cache_key.c` L15-18, L62-108) [code]: 64-bit FNV-1a over the version string `lkg-player-v13-portrait-aligned-video-cache`, the realpath of the media, of the sidecar and of the calibration file, the media size, the media mtime (seconds and nanoseconds), the sidecar contents (or the string `no-sidecar`), and the calibration file contents. Flat H.265 transcodes add the extra tag `plain-h264-aligned-v1`.

**Supplying a pre-rendered file from outside:**
- Possible in principle: compute the same hash after copying (it needs the exact mtime and the on-device paths), write `<hash>.mp4` with width padded to 1472, plus `<hash>.mp4.meta`. The player would then use it (preprocess.c L116-147; main.c L390-404) [inference from code].
- It is fragile: any touch of the media, sidecar or calibration changes the key, and the cleanup deletes unmatched files.
- **Better route:** send the Mac's own interlaced 1440x2560 H.264 MP4 **with no sidecar**. It plays directly through the overlay plane with **no pre-render and no cache** (main.c L342-359) [code]. Colour is still 4:2:0, the same as the device's own cache [inference].
- **Pre-render over SSH**, with keys identical to the menu's: `/home/lkg/bin/lkg-player --cache-dir /home/lkg/data/cache --calibration /run/lkg/visual.json --prerender --playlist <file of '/home/lkg/data/media/x.mp4.json' lines>`. This is what the menu's Pre-render All runs (A `gallery_prerender.c` L52-54) [code]. Whether it can run while the menu is drawing is untested [inference: offscreen rendering does not need display ownership].

**Calibration:**
- `/run/lkg/visual.json` is written at every boot by `lkg-mcu init`. It reads `serial`, `pitch`, `slope` and `center` from the STM32 (`CALI` command; `pitchslope` = two little-endian float32 values, `center` = one, base64-encoded) and fills them into `/etc/lkg/visual-template.json` (B `lkg-mcu.service` L12; A `lkg-mcu/src/main.c` L105-130, L534-547) [code].
- The template has fixed values: `fringe` 0, `viewCone` 54, `invView` 1, `verticalAngle` 0, `DPI` 491, `screenW` 1440, `screenH` 2560, all flips 0 (B `source/packages/blobs/lkg/visual.json` L1-43) [code].
- **Fields the shader uses:** `pitch`, `slope`, `center`, `fringe`, `DPI`, `screenW`, `screenH`, `invView`, `flipImageX`, `flipImageY`, `flipSubp` (A `config.c` L364-418) [code].
- Effective pitch = pitch·screenW/DPI·sin(atan|slope|); tilt = screenH/(screenW·slope); per sub-pixel phase = (x + subpixel/(3W) + y·tilt)·pitch − center + fringe + 0.5/views (renderer.c L1451-1455, L418) [code].
- **Adjacent views are blended linearly** by the fractional phase (L421-443) [code]. `viewCone` and `verticalAngle` are not used [code].
- **Against the project's `saved-calibration.json`:** the field names and fixed fields are identical (viewCone 54, invView 1, DPI 491, 1440x2560, flips 0, fringe 0). The project's device values are pitch 80.72966854674557, slope −6.623988462067681, center 0.5643844339360533 (from Bridge). OpenGlass reads its values from the same MCU as float32 and writes them with `%.9g` (lkg-mcu L509) [code], so it should agree to about 7 significant digits [inference]. Check by reading `/run/lkg/visual.json` on flash day.

### 2.5 Display on and off

- **No backlight, DPMS, blanking or brightness control exists anywhere in either repository** (searched for dpms, backlight, blank, brightness) [code].
- The DTS has no backlight or panel node; the panel sits behind the HDMI output and a bridge (DTS L35-44) [code].
- The MCU protocol in the code has no brightness or screen command [code].
- The menu has no sleep or screen-off state; the Settings items are listed in A `menu_model.c` L36-39 [code].
- Ways that might work, all **untested** [inference]:
  1. Play an all-black flat 1440x2560 PNG. The backlight stays on, so it is "dark", not "off".
  2. Stop the menu and player, then blank the console as root (`echo 1 > /sys/class/graphics/fb0/blank`) or turn the HDMI connector off with a small DRM program. What the bridge and panel do when HDMI disappears is unknown.
  3. Any of these from a systemd timer would need the overlay turned off to persist (see 2.7).
- **Blanking without stopping the player is not possible from outside**, because the player owns the display. The playlist control fd can pause it (`PLPA`), but that freezes the picture; it does not blank it [code].

### 2.6 The system

- **Board and chip:**
  - Software: Armbian board `lookingglassgo` ("Looking Glass Go", family `sun50iw9`, `.wip`), kernel branch `current`, Linux **6.18.63** (kernel.org stable commit `1cdda838e8`), U-Boot **v2026.10** with a board defconfig derived from the Orange Pi Zero 3, TF-A `lts-v2.14.11`, Debian **trixie**, Armbian build commit `8ddeef322b` (B `lookingglassgo.wip` L1-15; `versions.lock` L1-25; u-boot patch 0001) [code].
  - Device tree: `sun50i-h618-lookingglass-nano.dts`, model "Looking Glass Nano". Hardware listed in it and the patches: AXP313A PMIC, RTL8723DS Wi-Fi/Bluetooth over SDIO/UART, SPI NOR flash, LPDDR4 RAM [code].
  - Display: `sun4i-drm` with the DE33 mixer; patch 0002 enables NV12 scaling on the video planes. GPU: Mali-G31; the menu's Info page reads the `renderD128` driver name, which is likely Panfrost [code, inference for the name]. CPU: 4× Cortex-A53, as the Info page assumes (A `main.c` L400-421) [code].
- **Wi-Fi:**
  - Joined from the menu: Settings → Network, with an on-screen keyboard or a USB keyboard. The menu calls `sudo -n /usr/local/sbin/lkg-wifi connect <SSID in hex>` with the password on stdin (A `wifi_control.c` L356-359, L422; B `lkg-wifi` L495-537) [code].
  - Saved as netplan YAML `/etc/netplan/30-lkg-wifi.yaml`. That folder is bind-mounted from the **persistent `LKG_CONFIG` partition** (`/var/lib/lkg/config/netplan`) (B `lkg-wifi-restore` L5-23) [code]. **The Wi-Fi password is stored in plain text there** (mode 0600, root) [code: lkg-wifi L151-172, L204-206].
  - Same command over SSH: `printf '%s\n' "$PSK" | sudo -n /usr/local/sbin/lkg-wifi connect $(printf %s "$SSID" | xxd -p)` (passwordless, B `lkg-wifi.sudoers` L1) [inference on usage].
  - **There is no NetworkManager and no `nmcli`**: networking is netplan + systemd-networkd + wpa_supplicant, in a minimal build (`BUILD_MINIMAL=yes`, B `scripts/build-linux.sh` L154-164) [code; absence of nmcli is an inference from the package list].
  - **There is no Wi-Fi config file on the data partition.** `config/wifi.conf` appears only in B's `.gitignore` and nothing uses it [code].
  - The USB gadget is mass storage only, so there is no USB-network SSH for first setup [code: lkg-usb-disk L45].
- **Partitions:**

| Partition | Format and label | Size | Mount and role |
|---|---|---|---|
| p1 | ext4 root | image 3072 MiB, grown at first boot to ~16.9 GB (`33030144s`) | `/`, read-only lower layer with a tmpfs overlay after first boot |
| p2 | ext4 `LKG_CONFIG` | 256 MiB | `/var/lib/lkg/config`: netplan, menu settings |
| p3 | exFAT `LKG_DATA` | rest of the card | `/home/lkg/data` with `uid=1000,gid=1000,fmask=0133,dmask=0022`: media, apps, cache |

  Sources: B `versions.lock` L23; `lookingglassgo.wip` L88; resize patch L6-8; `lkg-firstboot-storage` L36-82; `home-lkg-data.mount` L10-14 [code].
- **Network services after boot** [code unless marked]:
  - `sshd` on port 22 (enabled, `lookingglassgo.wip` L151).
  - `avahi-daemon`, mDNS on UDP 5353 (L151).
  - The systemd-networkd DHCP client [inference].
  - Only on demand: `dufs` on **0.0.0.0:5000** while the File Manager page is open, with **no authentication** and upload, delete, search and archive allowed over `/home/lkg/data` (A `main.c` L950-958).
  - Only on demand: `wayvnc` on **0.0.0.0:5900** while Desktop (Sway) runs, user `lkg`, **password `nano` hard-coded in `~/.config/wayvnc/config`**, `relax_encryption=true` (B `lkg-sway-setup` L152-215, L272-283, L337-339).
  - No firewall is installed or configured by this repository (B `lookingglassgo.wip` L15 package list) [code / inference that the Armbian base adds none].
  - Bluetooth firmware is installed (L65-68), but no BlueZ package is listed [code]. Whether Bluetooth is active is unknown.
- **Accounts and sudo:**
  - `lkg` / `nano`, member of `sudo`, so **full root with the password** (L81-86). `root` / `nano` (L86) [code].
  - Autologin as `lkg` on the console and serial console (L89) [code].
  - Passwordless sudo for `lkg`: `systemctl restart lkg-menu.service`, `lkg-usb-disk desktop`, and `lkg-wifi` with any arguments (B `lkg-menu.sudoers` L1-2; `lkg-wifi.sudoers` L1) [code].
  - Polkit lets `lkg` power off with no password (B `50-lkg-menu.rules` L1-7) [code].
  - Whether `sshd` permits root password login depends on Armbian's default sshd_config, which is not in these repositories [could not determine].
- **Anything that phones home:**
  - **Runtime: none found.** The menu, player, MCU tool, BSP scripts and Python helper contain no HTTP, no outbound sockets (only Unix sockets to wpa_supplicant, A `wifi_control.c` L60-72, L110-125), no update check and no telemetry (search of every file for URLs, curl, wget, AF_INET, connect, update) [code].
  - **Build time**, i.e. only for someone building the image:
    - `git clone https://github.com/armbian/build.git` at a pinned commit (B `scripts/build-linux.sh` L125-127). The Armbian framework then fetches its own toolchains, kernel, U-Boot and packages, which is outside this repository.
    - Debian packages from `deb.debian.org` plus `security.debian.org` (B `scripts/build-apps.sh` L29-34; `versions.lock` L21-22).
    - **`dufs` v0.47.0 as a prebuilt musl binary from GitHub releases**, SHA-256 pinned (B `versions.lock` L16-19; `scripts/fetch-deps.sh` L31-46). It is installed as `/usr/local/bin/dufs` and **not built from source here**.
    - **RTL8723DS Bluetooth firmware** (proprietary blob) from `armbian/firmware`, SHA-256 pinned (B `versions.lock` L3-7).
    - An Ubuntu 26.04 cloud image for the macOS Lima build VM, digest-pinned (B `lima/lkg-build.yaml` L3-5).
    - `update-image-apps.sh` can `apt-get install` missing packages into the image when used with `--apps-only` (L120-138).
  - **Binary files committed to the repositories:**
    - `source/packages/blobs/lkg/LCD_0598AUOQHM01.bin`: a 256-byte EDID, read as data above, SHA-256 `68efab9b…` (B `third_party/blobs.sha256` L1).
    - JPEG screenshots in `assets/`.
    - No executables.
  - **Package sources that are not Debian's:** none added by this repository. Armbian images normally carry Armbian's own apt source [could not determine from this code].
  - **The released `.img.xz` is a binary built by the author.** Nothing allows checking that it matches this source, and the build log says "Static verification does not replace on-device testing" (B `README.md` L159) [README].
- **Running the owner's own program:**
  - Persistent writable places are `/home/lkg/data` (exFAT, no exec bits, *not* mounted `noexec`) and `/var/lib/lkg/config` (root-owned, except `menu/`) [code].
  - **Python 3 is present** (`lkg-wifi` is `#!/usr/bin/python3`, and `python3-yaml` is installed: `lookingglassgo.wip` L15). **Node is not in the package list** [code]. Also present: `ffmpeg`, GStreamer tools, `openssl` and `busybox-static` [code].
  - **Nothing on the device speaks MQTT or ESPHome**; the only HTTP is dufs, on demand [code].
  - A sensor listener could be `python3 /home/lkg/data/apps/radar/listen.py` using only the standard library (UDP/HTTP), started over SSH [inference].
  - Making it start at boot needs a systemd unit in `/etc`, which is **lost at reboot unless the overlay is disabled** (or written via `overlayroot-chroot`). The External Apps feature cannot autostart anything [inference from code].
  - A `"drm"` external app could take the screen and run `lkg-player` itself, but only after someone picks it in the Apps menu [inference].
- **Temperature:** no code reads temperature [code]. The H618's thermal sensor is normally exposed by the mainline kernel at `/sys/class/thermal/thermal_zone*/temp` [inference].
- **The microcontroller (STM32):**
  - Serial link: `/dev/ttyS5` (uart5), 115200 8N1. Messages are framed as `\x07` + JSON + `\r` (A `lkg-mcu/src/main.c` L132-238) [code].
  - Linux→MCU commands: `CALI` (calibration), `PION` (Linux online), `POWG` / `POWS` (power state / power off), `MODG` (get mode; 6 = standalone) [code].
  - MCU→Linux events: `PREV`, `NEXT`, `PLPA`, `LOOP`, `SHUT`, `USBD`, plus long-press `LOGD` / `BBTN` (A `serial_parser.c` L96-108; A `main.c` L823-826) [code].
  - U-Boot drives PC11 low ("H618 active"), lets PC14 (`STM32_RST`) float, holds PC15 (`STM32_BOOT0`) low and reads PC8 as the orientation jumper (B u-boot patch 0002) [code].
  - The menu keeps `/dev/ttyS5` open all the time. A second program talking to the MCU at the same moment would steal its bytes [inference].
  - `lkg` is in `dialout`, so it can open the port [code: `lookingglassgo.wip` L81].

### 2.7 Security findings (summary)

1. **Default passwords are published:** `lkg`/`nano` (full sudo) and `root`/`nano` [code]. **Because of the tmpfs overlay, `passwd` changes, `~/.ssh/authorized_keys` and any edits to `/etc` disappear at reboot** unless the overlay is disabled. The SSH password is therefore `nano` again after every power cycle [inference from overlayroot plus first-boot code]. Disable the overlay first (README: `armbian-config`), then change both passwords and set up key login.
2. **dufs:** no authentication, read/write/delete on all of `/home/lkg/data`, but only while the File Manager page is open [code].
3. **wayvnc:** fixed password `nano`, separate from the system password, on all interfaces, only while Desktop (Sway) runs [code].
4. **No firewall** in the repository [code].
5. **Passwordless sudo is narrow** (restart the menu, USB-disk mode, Wi-Fi helper). The `sudo` group gives everything with the password [code].
6. **No runtime phone-home found.** One prebuilt third-party binary (`dufs`) and one firmware blob come from GitHub at build time, hash-pinned [code].
7. **The Wi-Fi passphrase is stored in plain text** on `LKG_CONFIG` (root-only file) [code].
8. Serial console autologin as `lkg` gives a shell to anyone with physical access to the board's UART [code: L89].

### 2.8 What changed from 1.1.0 to 1.1.1

- **Builder**: 3 commits. They change only the `apps` submodule pointer (`0c9a226a`→`75ff77ce`) and `IMAGE_VERSION` (B compare 1.1.0...1.1.1) [code].
- **Apps**: 4 commits on 2026-11-25:
  - `d40da5656d` "Add inverted cutout buttons and 3D depth transition animations across menus"
  - `b7502a968d` "Improve animation fps."
  - `fc54ec1aca` "Add GPU scrolling for hosted app animations", which adds the app-protocol messages `LKG_MSG_ANIM_PRESENT` and `LKG_MSG_ANIM_SCROLL_PRESENT`
  - `75ff77ce2c` "Optimize Gallery animation rendering"
- Files touched in Apps: `lkg-menu` only (`apps_host.c`, `depth*`, `gallery*`, `main.c`, `menu_view`, `wifi_ui`/`wifi_view`, the SDK files and tests).
- **No changes** to `lkg-player`, `lkg-mcu`, the kernel, the services or the scripts. The playback, pre-render and security behaviour described above is the same in 1.1.0 [code].

---

## Could not determine from the code

1. Whether the Go really works as the Mac's display in OpenGlass's "external display mode". The video switch is in the MCU and hardware, not in this code. **Test on flash day.**
2. What creates the `LKG-XXXXX` calibration drive (MCU or hardware, not Linux).
3. Whether the Go powers on by itself when power returns (the 6 AM smart-plug plan). That is MCU firmware.
4. Any way to turn the backlight or panel off, or how the panel reacts when HDMI is turned off.
5. `GL_MAX_TEXTURE_SIZE` on this GPU, which sets the largest quilt video (4092 needs at least 4096).
6. RAM size; pre-render time and cache file size for a 10-30 s loop.
7. The display engine's default YUV matrix and range for the overlay plane (BT.601 limited assumed), and whether its chroma upsampling is smooth.
8. Armbian base defaults: the apt sources (an Armbian repo), the sshd root-login setting, any Armbian services that contact the network, and whether BlueZ is present.
9. Whether `/dev/uinput` is usable (for a virtual-keyboard remote), and whether a pre-render can run over SSH while the menu is drawing.
10. Whether the published 1.1.1 image matches this source.
