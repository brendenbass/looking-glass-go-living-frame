# Plan: a morning show on the Go with no cable, on OpenGlass firmware

Written by the orchestrator (Claude Fable 5.2). First draft 30 Nov 2026, 18:30; **rewritten 30 Nov 2026 at 18:45 EST** after the owner pasted their own research (kept word for word in `reports/OpenGlass handoff from the owner 2026-11-30.md`). The first draft's guess (a Raspberry Pi in the Go's USB port) is now only the fallback. Roles as the owner set them: Fable 5.2 plans, advises and orchestrates; Opus 5.5 builds.

**Status:** two pieces of work are running, neither touches the Go or the card: (1) a read of the OpenGlass source to check the handoff's facts; (2) the Mac-side loop maker. Everything marked "to be confirmed by the code read" below is from the handoff and is not yet verified by this project.

## The owner's rules for this work (30 Nov)

- "Ask me before opening the case, flashing, stopping the live frame, or doing anything that can't be undone."
- The orchestrator adds: the firmware image is not downloaded, and no disk is erased, re-formatted or written with an image, by anyone but the owner or on the owner's explicit word for that one step.
- "Skip headline text. Small text reads badly on the Go." Big bold numerals are wanted ("in a big bold font, so it comes through").

## What the owner wants

A second way of running the Go beside the living frame: the Mac renders short quilt video loops and sends them to the Go over Wi-Fi; the Go plays them as a playlist with no cable to the Mac. In their words: "when I get up in the morning and I go to the bookshelf or I walk past it, I'll see these animations playing". A daily job gathers the weather and the day's items and makes the videos. Later an Everything Presence Lite radar says whether anyone is in the room, "so the display turns off ... if no one's in the room". "But initially we could just do a timer where like it only turns on at like 6 a.m. and then turns off".

**Scenes chosen by the owner (30 Nov, 18:50):**
- **Weather**, presented by the cat: "the cat ... clicks a button and a hologram pops up, and that's what shows the high and low weather ... in a big bold font". The shelf itself has the weather (rain, snow, frost, a sunbeam).
- **A countdown** (days until a trip, birthday or holiday): "could be fun".
- **Tonight's moon**: "could be fun".
- **A snow globe** (and other seasonal dioramas): "would be pretty cool".
- Also liked: what to bring (umbrella, scarf, sunglasses, with no words), welcome home, trash day and parcel cues, a photo memory in 3D, a dim sleeping loop at night.
- **Not wanted: the calendar scene** ("I just don't think the calendar thing would be useful for me").

## The firmware: what is known

Checked by the orchestrator on 30 Nov 2026 from GitHub's public record:
- Latest release **1.1.1**, published 25 Nov 2026. Image `OpenGlassGo-1.1.1-trixie-current-6.18.63-overlay-data.img.xz`, 594.8 MB compressed, SHA-256 `c8c9347e35a21dcdcb792a69d2aaf92ac2d7bec6b14444123775d23d1f9d31fd`. Release notes: "Add menu animations. Fix some minor bugs." (1.1.0, 24 Nov: "Allow running external apps.")
- **The project is nine days old** (builder repository created 21 Nov 2026), has one author, three stars, no reported issues, and the 1.1.1 image had been downloaded twice. Nobody else has vetted it. Its default SSH password is published. Treat the code as untrusted until read.

From the owner's handoff, to be confirmed by the code read: the Go boots from an internal microSD; the original card kept aside restores stock firmware; a 64 GB card leaves about 46 GB for media; SSH as `lkg@lkg.local`; media in `/home/lkg/data/media`; `lkg-player` loops a file from the command line; quilt media needs a sidecar JSON; quilt video is pre-rendered on the device into the interlaced picture with libx264 and cached.

**Questions the code read must answer before flash day:**
1. Does the Go still work as the Mac's display (Desktop Mode) under OpenGlass? If not, going back to the reacting cat means swapping cards, which means opening the case each time.
2. How to stop what is playing and start a named file over SSH while the menu runs; whether there are playlists.
3. Whether the display can be blanked and woken by a script or a timer (night, and later the radar).
4. Whether the Mac can do the interlacing itself and send a ready-to-show file, skipping the slow on-device step, and whether the cached video keeps full colour detail (the lens sheet assigns views to single colour sub-pixels, so a video format that halves colour resolution would soften the 3D).
5. What listens on the network, default accounts, and whether anything phones home or fetches code.
6. Whether the owner's own small program can live on the device (for the radar).

## What the code read found (30 Nov 2026, 19:20; Opus 5.5 reader; notes in `research_notes/OpenGlass code read 2026-11-30.md`)

Read from the source through GitHub's public pages only: nothing cloned, built, run or downloaded. The source read is the commit release 1.1.1 was built from; whether the published image matches it cannot be checked. Nothing in either repository tried to instruct the reader. Of the handoff's 14 claims, 11 hold as stated and 3 hold with a detail corrected. The answers to the six questions:

1. **The Go as the Mac's display: probably kept, not provable from the code.** A short press of the power button puts the Go in "external display mode" (blue LED): the microcontroller and hardware switch the panel, Linux only stops the menu and hands the data partition to the computer as a USB drive. If the Go boots with a computer plugged in it goes straight into that mode. **It has to be tried on flash day with the living frame.** While in that mode the Go cannot take files over the network.
2. **Stopping, starting, playlists.** The menu has no remote control. Two workable ways, both over SSH:
   - *Simple:* switch "Auto Play" on once (it is remembered). Copy clips into `media/`, then `sudo -n systemctl restart lkg-menu.service` (needs no password). The menu plays everything in `media/` in a loop, folders first, then files in name order, one shared duration for stills. New files need only that restart, no reboot. At power-on it starts the same slideshow by itself.
   - *Full control:* stop the menu and run the player with a playlist file and a control pipe (next, previous, pause, quit). Needed only if clips must be switched on demand.
3. **Blanking the display: nothing exists.** No backlight, brightness or sleep control anywhere in the firmware, and no such command to the microcontroller. Choices: a black still (the backlight stays on), or cutting the Go's power with a smart plug, which is also the handoff's 6 AM idea. Whether the Go starts by itself when power returns is in the microcontroller and is not known.
4. **The Mac can skip the on-device preparation. Colour resolution is halved in every video path.** A 1440 x 2560 H.264 MP4 that the Mac has already interlaced, sent with no sidecar, is shown pixel for pixel by the Go's video hardware with no preparation and no cache. But the hardware decoder only handles the ordinary video colour format (4:2:0), and the Go's own prepared videos use it too, so colour is shared between neighbouring pixels after interlacing, which can smear colour between neighbouring views. Stills keep full colour. **How visible this is can only be judged on the Go**; the loop maker produces a full-colour still as the reference. Plain H.265 files are rescaled by the device and must not be sent.
5. **Security.**
   - Published default passwords: user `lkg` and user `root`, both `nano`, and `lkg` has full administrator rights.
   - **A changed password does not survive a reboot** unless the system's read-only overlay is switched off first: the order is overlay off, reboot, change both passwords, add an SSH key and switch password logins off.
   - An open file server with no password (port 5000) runs only while the File Manager screen is showing; a remote-desktop server with the fixed password `nano` (port 5900) runs only while the Desktop screen is showing. Keep off those two screens.
   - No firewall. The Wi-Fi password is kept in plain text on the card (readable by the administrator only).
   - **No phone-home, update check or telemetry was found in the device's code.** At build time two files are fetched from GitHub with pinned checksums. Armbian's own defaults were not read.
6. **The owner's own program on the device:** Python 3 is there (no Node). A program can live on the data partition; starting it at boot needs the overlay switched off once to install it. Nothing on the device speaks to a sensor today.

Also learned: the chip is an Allwinner H618; the card ends up as a 16.9 GB system partition (a 32 GB card is the true minimum), a 256 MB settings partition and the rest (about 46.8 GB on a 64 GB card) for media; Wi-Fi is joined from Settings, Network on the Go's own menu, or by one command over SSH; a quilt video's sidecar must say `"movie": true` and give `quilt_settings` (`viewX`, `viewY`, `aspect`), and the `_qs8x6` in a file name means nothing to this player; removing a clip from `media/` lets the Go clean its cached copy itself; 1.1.1 changed only the menu.

## Flash-day checklist (the owner's hands; the orchestrator stands by)

Nothing here is done without the owner starting it.

**Before opening anything**
1. Download `OpenGlassGo-1.1.1-trixie-current-6.18.63-overlay-data.img.xz` from the builder repository's Releases page. Tell the orchestrator where it landed: it will check the file's SHA-256 against `c8c9347e35a21dcdcb792a69d2aaf92ac2d7bec6b14444123775d23d1f9d31fd` (reading the file only).
2. Flash it to the **new 64 GB card** with Balena Etcher. Check the target is the 63.9 GB card and nothing else. This erases the card.
3. Stop the living frame from the Dock icon.

**Opening the Go**
4. Unplug it. Take a photo of the back and of the board once open. Back screws out, cover off slowly: thermal pads hold it; put them back where they were.
5. Push the original card to eject it. Straight into a labelled bag. **Do not put the original card into the Mac** (macOS writes small files to any card it mounts).
6. New card in until it clicks. Rest the cover on without screwing it down yet.

**First boot**
7. Wall adapter, not the Mac. Tap the power button. The first start is slow (it resizes the card). Wait for the menu.
8. On the Go: Settings, Network, join the Wi-Fi. Stay off the File Manager and Desktop screens.

**Lock it down (the orchestrator gives each command; the owner types the new passwords)**
9. Over SSH: switch the overlay off, reboot, change the passwords of `lkg` and `root`, add the Mac's SSH key, switch password logins off, reboot, check the key still works.

**Three tests before the screws go back**
10. *The living frame:* plug the Go into the Mac, short press, blue LED. Start the living frame. Does the cat show as before?
11. *One loop:* back on the wall adapter. The orchestrator copies the test loops, switches Auto Play on, restarts the menu, and times everything (handoff unknowns 1 to 3).
12. *Power:* pull the power and put it back. Does the Go start by itself, and does it go straight to the slideshow?

**If anything is wrong:** power off, original card back in, and the Go is as it was.

## Progress log

- **30 Nov 2026, 19:20: image and tool on the Mac.** The owner downloaded the 1.1.1 image and Balena Etcher. The orchestrator checked the image: SHA-256 `c8c9347e…1f9d31fd`, exactly the published one (proof the download is intact, not that the firmware is trustworthy). Etcher is in `/Applications`. The card is still `/dev/disk4`, 63.9 GB, empty exFAT. **Not flashed yet.** The owner flashes (the orchestrator does not download from unvetted sources and never types the Mac's password).
- **30 Nov 2026, 20:05: work A, the loop maker, is built (Opus 5.5) and reviewed.** `loops/` (`node loops/make-loop.mjs --name cat-calm --seconds 10 --fps 30 --views 66 --interlaced`); the page gained an offline mode behind `?offline=1` that changes nothing when absent. Re-run by the orchestrator: `loops` 33 tests pass, `living-frame` type-check clean and 179 pass; no process left behind; the contact sheet looked at (still, a blink, a paw wave at 3 to 4 s, settled); two videos probed. Test loops are in `loops/out/cat-calm/` (not in git):
  - the main candidate: `cat-calm-interlaced-66v-1440x2560.mp4` (already interlaced for this Go, H.264, 21 MB, no sidecar), a higher-quality twin (`-hq`, 53 MB), and a full-colour interlaced still (`-frame0.png`);
  - quilt videos for the device's own preparation path: 66 views (4092 x 4092) and 48 views (2976 x 4092), each as H.264 and H.265, each with its sidecar in the player's form.
  - Builder's numbers, not re-measured: the loop is **8.33 s, not 10**, because the cat breathes every 4.17 s and a loop has to hold a whole number of breaths; the seam between last and first frame is as small as an ordinary frame step, so no cross-fade was needed; the views match the live page (centre view against the page's own, and the cat's shift across the 66 views follows the library's formula); a full 66-view run takes under 7 minutes and peaks at 2.5 GB after a memory fix (the first run used about 11 GB and was noticed by the owner).
  - **What halved colour costs, measured on the Mac:** against the full-colour interlaced still, the 4:2:0 video's first frame differs by about 5 levels in 255 on average in red and blue and 3 in green, and raising the quality setting barely helps, so the loss is the colour format itself. How it looks through the lens sheet is still only knowable on the Go.
  - Not known until the Go is flashed: whether its graphics chip accepts a 4092-wide quilt, and whether its video hardware keeps up with 21 and 54 Mbit/s.

- **30 Nov 2026, 20:15: ready for the owner's hands.** On the owner's word ("Do whatever you can do next"): a login key for the Go was created on the Mac (`~/.ssh/living_frame_go`, no passphrase, never leaves the Mac) and the living frame was stopped (`./frame stop`; it had been running without the Go since the owner unplugged it). Looking Glass Bridge was quit earlier to free memory; the living frame does not need it. **Next is the owner's: flash the card in Etcher, then the checklist from step 4.** After first boot and Wi-Fi, the one command the owner runs (it asks for the published password once) is `ssh-copy-id -i ~/.ssh/living_frame_go.pub lkg@lkg.local`; from then on the orchestrator can work on the Go without passwords. The owner is short of usage: keep further work small.

- **30 Nov 2026, about 22:00: the Go runs OpenGlass and plays our loop.** The owner flashed the card, fitted it, booted and joined Wi-Fi; the Go is `lkg.local` (192.168.1.20 that evening). Key login works (`ssh -i ~/.ssh/living_frame_go lkg@lkg.local`). Seen on the device: root is the temporary overlay (so **the installed key, like any password change, is lost at the next reboot** until it is written to the lower layer at `/media/root-ro`); `overlayroot-chroot` is not installed, `armbian-config` is; 43 GB free for media; idle temperature 32 to 36 °C; only SSH listens. The ready-to-show loop (`01-cat-calm.mp4`, 21 MB) copied over Wi-Fi in 27 s; `auto_play=on` was set in `/var/lib/lkg/config/menu/lkg-menu.conf` (writable by `lkg`, persistent) and the menu restarted without a password; the player started on the slideshow with no reboot (handoff unknown 1: answered yes). **Still open:** what it looks like (the owner's eyes), the lock-down (needs the owner to type passwords), the living-frame display test, the power test, the quilt-format tests.

- **30 Nov 2026, late: the black screen at the loop.** The owner: "when the video loops, it goes completely black and then loops". Cause: in the menu's slideshow each clip plays for the "Slideshow Duration" (it was 5 s, so once) and the player then opens the next item, which shows black; with the duration long, a video repeats by seeking back to its start. Done: the second test clip removed, `slideshow_duration=3600` (the menu accepts only 1 to 10, 30, 60, 300, 600, 1800, 3600; 86400 was silently ignored), menu restarted; the player now runs with `--image-duration 3600`. **Awaiting the owner's eyes:** whether the repeat is now clean or still has a short pause at the seek. **Consequence for the morning show:** render the whole show as one video file and loop that, because every change of clip shows black.

- **30 Nov 2026, about 23:00: restart test passed.** The owner confirmed the loop repeats with no black screen ("It's gone now, great"), then restarted the Go with `sudo reboot` typed on the Go. After the restart: the Go played the loop again by itself (owner: "its back to playing the video"); the key login still works; `auto_play=on`, `slideshow_duration=3600` and the clip were kept; the permanent layer is read-only again; 41 °C. Two things learned: (1) before the restart `sudo` on the Go still took the old password, because a change written to the permanent layer does not show through the running system until a restart; **whether the new passwords are now in force has not been checked** (only the owner can, by typing one); (2) the Go's SSH identity changed across the restart, so the Mac's saved entry had to be cleared (`ssh-keygen -R lkg.local`); the permanent layer holds three host keys, which may be the ones shipped in the image and so the same on every OpenGlass device (not verified). **Still open:** the living-frame test over the cable, whether the Go starts by itself when power returns after being unplugged, the quilt-format tests, the screws.

## The work, in order

**A. Mac-side loop maker (started 30 Nov; Opus 5.5 builder; needs no Go).** A tool that renders the cat's scene off the screen, frame by frame on its own clock, into an exact loop: a quilt video in the sizes and formats worth testing (66 views at 4092 x 4092 and 48 views at 2976 x 4092; H.264 and H.265), its sidecar file, a still, and a contact sheet to look at. As an option, the same loop already interlaced for this Go's calibration at 1440 x 2560. First loop: the cat as it is, calm, about ten seconds, no new art. Brief and details: section "Loop maker" below.

**B. Flash day (the owner's hands; a checklist follows the code read).** In outline, from the handoff: download the image and check its SHA-256 against the one above; flash the **new** card with Balena Etcher; open the Go, keep the original card in a labelled bag, fit the new one; first boot on the wall adapter; then join Wi-Fi and change the SSH password before anything else.

**C. Prove one loop end to end (orchestrator and builder, with the owner at the Go).** Copy the loop from A to the Go over SSH, start it, and answer the handoff's unknowns 1 to 3 with numbers: does it play without a reboot; how long the on-device preparation takes and how big the cached file is; which of the test formats the player accepts and which looks best.

**D. The first real scene: the weather card.** The cat walks to a button, taps it, and the high and low rise in big numerals, with the day's weather in the shelf. Stills go to the owner before any long render (lesson of 28 Nov: show visible things early). Then the countdown, the moon, the snow globe.

**E. The daily show.** A plain scheduled program on the Mac (not dependent on a Claude session being open, and spending no AI usage by itself): fetch the weather (a free public forecast service, given a location as rough as the owner chooses), write the day's "show sheet", render each scene from its template, push the set, remove yesterday's files and their cached copies on the Go. Claude, when connected, can add the fuzzy items (a parcel from email, the photo of the day). The Go keeps a generic loop for mornings when the Mac was asleep.

**F. When it shows.** First a timer on the Go: on at 6:00, the show once or twice, then a calm loop, dark after a set time, dark at night. Later the Everything Presence Lite: someone near, the show plays; room empty, dark. Under OpenGlass the Go is a small Linux computer on the home network, so it may be able to listen to the sensor by itself (question 6).

**Fallback if OpenGlass disappoints:** the stock firmware with still holograms, or the Pi-in-the-USB-port idea (all unverified; see the handoff).

## Loop maker (the brief for work A)

- **Where:** a new folder `loops/` at the project root for the tool, its README and HANDOFF; outputs in `loops/out/` (kept out of git). Any hook the page needs goes in `living-frame/src/` behind an address parameter that changes nothing when absent.
- **Exactness:** frames are rendered on a clock the tool steps, never the wall clock, so the same command gives the same file; the clip must loop without a visible jump (measure the difference between the last and first frames; use a short cross-fade only if needed, and say so).
- **Same picture as live:** the views must be the ones the live page draws (same camera maths from the Looking Glass library, same scene, same cat `ember`), laid out as a standard quilt (view 0 at the bottom left).
- **No disturbance:** the owner's frame is running and must not be stopped, restarted or rebuilt (`./frame build` and `npm run build` in `living-frame/` are forbidden: the running frame serves `living-frame/dist`). The tool uses its own dev server on its own port and its own headless Chrome with a throwaway profile, both stopped by process number when done. Rendering will slow the live hologram for a few minutes; keep runs short.
- **Encoding:** `ffmpeg` is installed. Produce, for one ten-second loop at 30 frames a second: H.264 and H.265 versions at both quilt sizes, each with a sidecar in the form the handoff describes (to be corrected when the code read reports), and report file sizes and render times.
- **The interlaced option:** capture the page's own interlaced output for this Go's calibration (`living-frame/src/calibration/saved-calibration.json`) at exactly 1440 x 2560, and encode it twice: once in the ordinary colour format and once keeping full colour resolution, so the two can be compared on the Go.
- **Evidence:** a contact sheet (centre view, one frame a second), the loop-seam measurement, `ffprobe` output for each file, and a check that neighbouring views differ the way parallax should.

## Costs and risks

- Money: nothing in A to C. No paid AI use. A weather service would be a free one.
- The warranty may be void once the case is opened (handoff). Future firmware updates mean opening it again.
- A nine-day-old firmware by one author on the home network: the code read looks for anything that phones home; the SSH password is changed at first boot; the Go can be kept off the network until then.
- If OpenGlass cannot act as the Mac's display, the owner has to choose which mode the Go lives in, or swap cards.
- Image retention on the panel (Looking Glass's own warning): loops keep moving and the display is dark at night and, later, when the room is empty.
