# Handoff: Looking Glass Go, Wi-Fi video loops, and OpenGlass on a new microSD

*Pasted into the session by the owner on 30 Nov 2026 at about 18:35 EST. It comes from their research with another agent. Kept here word for word as the source of `PLAN-standalone-loops.md`. Anything it marks "unverified" is a guess to check.*

I'm the owner. I have a Looking Glass Go (serial LKG-E00000) and a coding project that drives it from my MacBook Air (Apple silicon, 16 GB). I want to add a standalone mode. My Mac renders a quilt video loop and pushes it to the Go over Wi-Fi when something happens. The Go plays it with no cable to the Mac. I already researched this with another agent, and this is what we found. Anything marked "unverified" is a guess to check, not a fact.

## The project
- It's at `~/holographic-frame` on my Mac, under git. Read `NEXT-SESSION.md` (start here) and `HANDOFF.md` before touching anything. They have the current state and the project rules.
- `living-frame/` is a three.js page (three r184, `@lookingglass/webxr` 0.6.0) that renders a code-built cat as a full quilt. The default preset is 66 views (11x6 quilt, 4092x4092).
- `kiosk/` is the launcher (`./frame start|stop|status|build`). It runs the page full screen on the Go in Desktop Mode over USB-C.
- There's also `director/` (AI behavior), `homekit/` (Apple Home tiles) and `perception/` (MediaPipe camera and mic).
- My Go's saved calibration is in `living-frame/src/calibration/saved-calibration.json`.
- The frame may be running live. Don't stop or rebuild it without asking me.

## Stock firmware
- The latest official firmware is v1.1.0 (Sept 1, 2026).
- The Go app and Blocks only sync still images to the Go. Video sync isn't supported yet.
- Standalone video works, but it has to be H.265 quilt video and it goes on over the USB-C cable (Studio 2 alpha does local sync). It doesn't go over Wi-Fi.
- `@lookingglass/blocks.js` (0.2.0, 2023) can upload holograms with a token. Changing the Go's playlist through the API isn't documented.
- The USB-A port loads playlists, but the docs say quilt images only. If the Go is on Wi-Fi, a Blocks playlist takes priority over local content.
- So stock firmware can't take video over Wi-Fi.

## Running it long, and turning it on at 6 AM
- Looking Glass warns about burn-in and image retention from static images. There's no official heat or burn-in data for the Go. Keep loops moving and go dark at night. Nobody's done a week-long soak test yet.
- The 6 AM plan is a HomeKit smart plug plus Studio 2 alpha's "Automatic power-on" setting, so the Go turns on when power comes back. Unverified: whether that setting shows up for the Go. The docs read like it's for other displays.

## The plan: OpenGlass firmware on a new microSD
OpenGlass Go is a community firmware that runs Armbian Linux on the Go. It's unofficial and mostly AI-written. Opening the case may void the warranty. The latest release we saw was 1.1.0 (Nov 24, 2026), which added running external apps.
- Builder repo: https://github.com/megabitsenmzq/OpenGlass-Go-Builder
- Apps repo: https://github.com/megabitsenmzq/OpenGlass-Go-Apps (`lkg-menu`, `lkg-player`, `lkg-mcu`)

Hardware:
- The Go uses microSD. The README's board photo shows "LKG GO_REV3" with a push-to-eject slot labeled TF-CARD1 near the bottom of the board. I haven't opened mine yet, so confirm that.
- The card can't be flashed inside the Go. The Go only shows the Mac an MTP file connection. Stock updates are RAUC bundles, normally signature-checked. A blank card has nothing to boot. So flash it on the Mac with Balena Etcher and a USB-C microSD reader. Any reader that handles SDXC is fine.
- Card size: the README says 16 GB minimum, but that looks wrong.
  - First boot grows the root partition to about 16.9 GB (`MIN_ROOT_BYTES=16890454016`, `.rootfs_resize` = 33030144 sectors).
  - Then it adds a 256 MB config partition and gives the rest to media.
  - A 16 GB card likely fails. 32 GB leaves about 14 GB for media, 64 GB about 46 GB.
  - I'm getting a name-brand 64 GB card rated A1 or A2.
- The original card stays untouched in a labeled bag. Swapping it back restores stock firmware.

Flash steps (from the README):
1. Unplug the Go, take out the back screws and pry off the cover. Thermal pads stick it down. Put them back where they were.
2. Pop out the original card, flash the release image to the new card with Etcher, and put it in.
3. Do the first boot on the wall adapter, not the Mac. Tap power. It's slow the first time because it's setting up storage, then it lands on the main menu.
4. Plug it into the Mac (blue LED). An `LKG-XXXXX` drive shows up first. That's calibration, and it looks like it lives off the card. Then `LKG_DATA` shows up. Media goes in a `media` folder.
5. Run "Pre-render All" in Settings.
6. SSH is `lkg@lkg.local` with default password `nano`. Change it.

More notes on the flash:
- Backing up the original card's holograms needs Windows. macOS can't read the Go's storage for that, even with OpenMTP.
- System changes don't survive a reboot by default because of a read-only overlay. Turn that off in `armbian-config` if a push script needs to install anything.
- Future OpenGlass updates mean reflashing, which means opening the case again. A microSD extension ribbon out the back might avoid that (unverified on the Go).

Playback, from reading the apps repo:
- Media goes in `/home/lkg/data/media` and the cache in `/home/lkg/data/cache`. Calibration is at `/run/lkg/visual.json`.
- `lkg-player` runs from the command line and loops videos until it's stopped. Example: `./lkg-player --calibration /run/lkg/visual.json '/path/Default Cube_qs8x6.png.json'`
- Quilt media needs a sidecar JSON like `image_qs8x6.png.json`. The format is in `lkg-player/src/config.c`.
- Video extensions: .mp4 .mov .mkv .webm .avi .m4v. Plain H.264 plays in hardware. Plain H.265 gets transcoded to H.264.
- Quilt video gets pre-rendered on the Go into the interlaced picture. It uses ffmpeg with libx264, `-preset ultrafast -crf 18`, and saves `<hash>.mp4` in the cache.
  - That means each clip is stored twice, and the cached copy is probably bigger than the original.
  - Old clips and their cache files need pruning.
- The web file manager (dufs) only works while the Go is on its File Manager screen. Automated pushes should use SSH or scp.
- `lkg-menu` runs as a system service.

## Still unknown
1. Does a file copied over SSH play without a reboot? What's the clean way to stop what's playing and start `lkg-player` on the new file while `lkg-menu` is running?
2. How long does on-device pre-render take for a 10 to 30 second loop, and how big is the cached file?
3. Will the player take my quilt videos the way I'd encode them? That means H.264 vs H.265 originals, quilt size and the sidecar JSON.
4. Does auto power-on work, and does OpenGlass go straight to playback when power comes back?
5. Heat and burn-in over a week of running.

Backup idea if OpenGlass falls through (all unverified): a Raspberry Pi Zero 2 W in the USB-A port, acting as a Wi-Fi USB drive. The risks:
- The port may only take quilt images.
- The Go may only scan it at boot.
- The port may not supply enough power for the Pi.

Already ruled out:
- Using the Go as a card reader.
- Wireless screen sharing to the Go. The hologram needs every pixel exact.
- The stock app or Blocks for video.

## What I want from you
1. Check the latest OpenGlass release: the image name, its size and what changed since 1.1.0. Also check whether anything above has changed.
2. Give me a short checklist for flash day.
3. Once it boots, prove one loop works end to end:
   - Render a short quilt video from the living-frame page on the Mac.
   - Copy it to the Go over SSH and start it.
   - Answer unknowns 1 to 3 with real numbers.
4. Then sketch the full pipeline: an event (Apple Home, weather, time of day) triggers a render on the Mac, the Mac pushes the clip and the Go plays it. Include cache cleanup and a night mode.

Ask me before opening the case, flashing, stopping the live frame, or doing anything that can't be undone.

Loop ideas I liked:
- A 6 AM weather loop: rain, sun or frost on the shelf.
- A welcome loop when someone gets home.
- Holiday props.
- A dim sleeping loop at night.

Skip headline text. Small text reads badly on the Go.
