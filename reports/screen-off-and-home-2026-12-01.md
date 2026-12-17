# Turning the Go's screen off, and controlling it from Apple Home

Research by Claude Opus 5.5, 1 Dec 2026, 15:54 to 16:05 EST (Go clock 20:55 to 21:05 UTC). Read-only: on the Go only `ls`, `cat`, `grep`, `find` and version flags were run, and no sudo was used. Nothing was written there (no scratch folder was needed). On the Mac, the only change is this file.

Tags: **[seen]** read on the Go or in the code. **[inference]** reasoned, not seen. **[unverified]** needs a test.

## Short answer

- **Linux cannot switch the Go's backlight itself.** No backlight, PWM or panel device is visible to Linux. **What it can do is switch the HDMI signal to the panel off**, using DPMS ("display power management") on the HDMI output. Only the program that holds the display (the player) can do that.
- **Whether the backlight goes dark when the signal stops is not proven.** That is decided by the Go's microcontroller and its HDMI-to-panel chip, whose firmware is closed. A two-minute test with the owner, using only software already on the Go, settles it (below).
- The older note "the Go cannot turn its screen off" is half right. Linux has no backlight control, but the signal-off route had not been looked at.
- **Recommended route:** first the test. If the backlight does go dark, add a small player patch 0004 that switches the signal off and on, driven by a state file the Mac writes over ssh. Then a separate HomeKit accessory on the Mac, shown as a **Television** whose power is the screen and whose inputs are the scenes.

## What was found

| Question | Finding | Evidence |
|---|---|---|
| Backlight class | `/sys/class/backlight` does not exist | [seen] |
| PWM | `/sys/class/pwm` is empty, and the H616 PWM node is `status = disabled` | [seen] device tree `soc/pwm@300a000` |
| Panel, bridge, backlight in the device tree | None. HDMI `port@1` goes straight to an `hdmi-connector` (type d) node | [seen] `/sys/firmware/devicetree/base/connector`, `soc/hdmi@6000000/ports` |
| I2C devices Linux knows | Only the AXP313A power chip (`0-0036`) and the HDMI DDC bus (`i2c-1`, "DesignWare HDMI"). The Toshiba bridge is on no Linux bus, so the microcontroller (or the bridge's own setup) drives it | [seen] `/sys/bus/i2c/devices` |
| Power rails | AXP313A: CPU, GPU, DRAM, 1.8 V, 3.3 V. No panel or backlight rail | [seen] `/sys/class/regulator` |
| GPIOs in the device tree | Power-off line and the green and red board LEDs only | [seen] `gpio-poweroff`, `leds` |
| DRM connector | `card0-HDMI-A-1`: `status` connected, `enabled` enabled, `dpms` On; the mode is 1440x2560. The kernel line forces it on (`video=HDMI-A-1:1440x2560@60e`) with a fixed EDID | [seen] sysfs, `/proc/cmdline` |
| `fb0/blank` | Reads `4` (powered down) while the player is drawing. The console framebuffer is not the real output, and writing it does nothing while another program holds the display | [seen] value. [inference] from the kernel's `drm_fb_helper` |
| Sysfs files Linux could write | `dpms` and `enabled` are read-only. `fb0/blank` is root-only and has no effect while the player holds the display. **No sysfs write turns the screen off** | [seen] permissions. [inference] effect |
| Player source (upstream `75ff77c` + our patches) | No DPMS or blanking anywhere. It uses legacy KMS: `drmModeSetCrtc` on the first frame (`renderer.c` L1685, flag `crtc_set`), `drmModePageFlip` after that, and `drmModeSetPlane` for the video layer | [seen] `go-player/upstream/lkg-player/src/renderer.c` |
| `--control-fd` | Accepts only `PLPA` (pause/resume, which shows a pause mark), `PREV`, `NEXT` and `LOOP`. It is a socketpair the menu creates (`gallery_playback.c` L110-170) and feeds only from the buttons and a USB keyboard (L280-310). **Nothing outside the menu can write to it.** `ptrace_scope` is 1, so even `lkg` cannot borrow the menu's end | [seen] |
| Menu | No sleep, screen-off or idle feature. Settings: Pre-render, Clear cache, Slideshow Duration, Button Direction, 3D Menu, Auto Play, Network, Volume, Info (`menu_model.c` L36-39). The main menu has "Desktop (Sway)" and "Return to TTY" | [seen] |
| Microcontroller (STM32 on `/dev/ttyS5`) | Linux sends only `CALI`, `PION`, `POWG`, `POWS` and `MODG`. No screen or brightness command is known. It was not probed: unknown commands to closed firmware are a risk | [seen] `lkg-mcu/src/main.c` |
| Tools on the Go | `sway` 1.10.1, `swaymsg`, `swaybg`, `python3` 3.13, `libdrm.so.2` are present. `modetest`, `i2c-tools` and `ddcutil` are not | [seen] |
| Where a state file can live | `/run/user/1000` is tmpfs owned by `lkg` (0700). `/tmp` is tmpfs and the menu unit has no `PrivateTmp`. Both are cleared at a restart | [seen] `/proc/mounts`, `systemctl cat lkg-menu.service` |

Web: Looking Glass's own pages describe power only through the LED (breathing white = standby). None of them says what the panel does without a signal, and no OpenGlass page mentions a screen-off feature. On similar Toshiba HDMI-to-panel boards with an STM32-type controller, the controller sets up the bridge and handles the panel's power sequencing. That makes "backlight off when the signal is lost" plausible, but it is not proven for the Go.

## What turns the screen off

The program holding the display sets the HDMI connector's DPMS property to Off. On this atomic driver that switches the display pipe (CRTC) off, and with it the HDMI transmitter [inference from the kernel's `drm_atomic_connector_commit_dpms` and dw-hdmi disable path]. Only the display holder can do this. Today the holder is `lkg-player`, under `lkg-menu`. So "off" has to come from one of these:

1. **Inside our player (patch 0004).** This is the clean route.
2. **Whoever holds the display instead of the player:** Sway (`swaymsg output HDMI-A-1 power off`), or a small script started after the menu is stopped.

## Does the backlight go dark? The test (not run; it needs the owner at the Go)

This test uses only software already on the Go, needs no password and changes nothing permanent. It takes about 3 minutes, best in a dim room, with a phone photo at fixed exposure for each step. A USB-C power meter on the Go's cable would also help: the backlight should be the largest single draw.

1. **Owner, with the buttons:** leave the show (back), then choose **Desktop (Sway)** from the main menu.
2. **Mac:** `ssh -i ~/.ssh/living_frame_go lkg@lkg.local 'S=$(ls /run/user/1000/sway-ipc.*.sock); swaymsg -s $S bar mode invisible; swaymsg -s $S "output HDMI-A-1 bg #000000 solid_color"'`. This is **black with the signal on**. Owner: photo.
3. **Mac:** `... swaymsg -s $S output HDMI-A-1 power off; cat /sys/class/drm/card0-HDMI-A-1/dpms`. It should read `Off`. This is **no signal**. Owner: photo (and the meter reading), wait 30 s.
4. **Mac:** `... swaymsg -s $S output HDMI-A-1 power on`. Owner: does the desktop come back?
5. **Mac:** `... swaymsg -s $S exit`, then `sudo -n systemctl restart lkg-menu.service`. The show starts again.

**Reading:** if the glass in step 3 is clearly darker than in step 2 (no grey glow), or the meter drops by roughly a watt or more, the backlight goes off with the signal. If steps 2 and 3 look the same, the backlight stays on, and "off" saves nothing over a black clip.

**Risks:**
- If the panel does not come back in step 4 or 5, the fallback is `systemctl poweroff` (allowed without a password), then a press of the power button.
- While Sway runs, its VNC server listens on the home network with the fixed password `nano`. Keep the test short.

## Recommended route, if the backlight does go dark

1. **Player patch 0004, "screen off/on" (builder; colima build).**
   - The player reads `/run/user/1000/lkg-screen` (`off` or `on`; a missing file means on) at start and about once a second.
   - **Off:** pause the clip as `PLPA` does, but without the pause mark, and stop presenting frames (a page flip on a switched-off pipe fails, and the player would exit). Then set the connector's `DPMS` property to Off with `drmModeConnectorSetProperty`.
   - **On:** set DPMS On (the last frame comes back), then resume. Timing shifts like `PLPA`.
   - Optional: any button press while off wakes the screen. The menu forwards button presses to the player, so this costs nothing.
   - Because the state is in a file, a menu restart (a scene change) keeps the screen off, and a restart of the Go always comes back on.
2. **Trial install** (memory layer, **no password**): as for 0003 (`go-player/README.md`, "Install for a test"). Then from the Mac: `ssh … 'echo off > /run/user/1000/lkg-screen'` and `echo on`. **No root is needed for switching.**
3. **Permanent install: needs the owner's password.** Update `install-permanent.sh` to expect the 0004 checksum, and the owner runs it, as on 1 Dec 15:44.

**Cheapest route with no build at all** (works today, but not recommended):
- **Off:** stop the menu (the player dies with it), then run a small Python script from `/home/lkg/data` that takes the display and holds DPMS Off.
- **On:** stop the script, then `sudo -n systemctl restart lkg-menu.service`.
- No password and nothing permanent are needed.
- Costs: the Go's buttons are dead while it is off (the menu reads them, including the power button's shutdown press). The show restarts from clip 1. The text console may flash between the steps.

**If the backlight stays on:**
- "Off" can be a scene: one black finished clip. That needs no player change, but the backlight stays on.
- A true off is power only. `systemctl poweroff` works over ssh, but power-on needs the button.
- A smart plug helps only if the Go starts by itself when power returns. That is still untested (an open item since 30 Nov).

## How it would look in Apple Home

- **Not in the existing "Living Frame" accessory.** Its HomeKit service runs only as a child of `./frame start` (the live frame). In live-frame mode the Go is the Mac's display, and the OpenGlass player is not running at all.
- **A new accessory "Go Frame", category Television**, as its own small process on the Mac (a LaunchAgent, installed only with the owner's yes, like the planned daily forecast job):
  - Its own pairing folder (for example `homekit/.persist-go/`; builders never open it) and its own port (for example 51827). It reuses `hap-nodejs` 0.14.3 and the code patterns in `homekit/src/`.
  - The owner adds it in Home with a new setup code that the owner displays themselves.
  - It must be published on its own, not bridged: iOS shows only one TV per accessory [inference from Homebridge practice].
- **In the Home app** [inference from the HAP Television service; to be seen on the owner's phone]:
  - One tile with a TV icon. A tap switches the screen on or off.
  - Opening the tile shows a power button and an input picker listing the scenes. Inputs can be renamed or hidden in the tile's settings.
  - Both carry `ConfiguredName`, so the lesson about names showing as "Switch" is covered.
  - Home automations ("off at 23:30", "off when everyone leaves") can set TV power.
  - **Whether Home automations and scenes can also choose a TV input is doubtful** [unverified]. Homebridge TV plugins often add one switch per input for this reason. A Shortcuts automation may do it.
- **What the service does:**
  - It talks to the Go with the existing key (`ssh -i ~/.ssh/living_frame_go`, BatchMode, one persistent connection). Commands: write the screen state file, run the scene swap, and read a status line (screen, current scene, scene list, player running).
  - A write succeeds only once the Go reports the new state (the AI Mode pattern).
  - It polls about every 30 s. While the Go cannot be reached, Home shows "No Response".
- **Limit:** the Mac must be awake and at home. A self-contained alternative is a HomeKit server on the Go itself (Python HAP-python on the data partition, plus a systemd unit on the permanent layer with the owner's password). That is more work; consider it only if the Mac will not stay on.
- **Plain switch fallback:** one Switch "Go Screen" (category Switch) is simpler. Moving to a TV later would mean a new accessory and a new pairing [inference]. So if scenes are wanted at all, start with the Television and a single input.

## Scenes

- **Works today, no build:**
  - Each scene is a folder of finished clips (double-wide, with a `finished` sidecar) under `/home/lkg/data/scenes/<name>/`. It must sit outside `media/`, because Auto Play plays `media/` recursively.
  - A swap is a small script on the data partition, run with `sh`: move the current clips back to their scene folder, move the new scene's clips into `media/`, and restart the menu, **all in one ssh command**. Moving clips earlier shows the yellow warning sign.
  - Finished clips have no prepared cache, so moving them costs nothing. Quilt clips would be prepared again, because the cache key includes the file's path.
  - The menu restart shows a few seconds of menu or black, and the show starts from clip 1.
- **Better, later (patch 0005):** the player loads a named playlist on command, through the same state-file channel. It holds the last frame and starts the new scene with no menu restart.
- **The daily forecast job** must then write into the weather scene's folder, not into `media/` directly.

## Unverified, and the test for each

1. **Backlight off with no signal:** the Sway test above.
2. **Panel recovery after the signal returns:** steps 4 and 5 of the same test.
3. **How the Television tile, its inputs, and automations with inputs look and work:** only the owner's phone can show this. A test accessory under a test name, with a scratch pairing folder, paired by the owner once.
4. **Patch 0004 itself:** trial build, then switch off and on 10 times while a hardware clip plays and across a clip change. The player must not exit, the picture must resume, and frame timing must stay at 29 a second afterwards.
5. **Whether the Go powers on by itself when power returns** (only relevant if the backlight stays on): unplug and replug with the owner present.

## For LESSONS.md (proposed, not added)

- **The Go has no backlight control in Linux** (1 Dec): no `/sys/class/backlight`, the PWM is disabled, and the only I2C devices are the AXP313A and the HDMI DDC bus. The panel bridge belongs to the microcontroller. The only screen lever is the HDMI signal (DPMS), which only the display holder (the player) can switch. Evidence: this report.
- **Nothing outside the menu can send commands to the player.** `--control-fd` is a private socketpair fed only by the buttons, and `ptrace_scope=1`. A remote command needs a player change (a state file or a signal), not the control fd.
- **`/sys/class/graphics/fb0/blank` reads 4 while the show plays.** It is not the real screen state; read `card0-HDMI-A-1/dpms` instead.
- **The Apple Home service runs only with `./frame start`.** Anything for the standalone Go needs its own always-on process and its own pairing.

## Sources

- [Looking Glass Go: power and LED states](https://lfdocs.lookingglassfactory.com/getting-started/looking-glass-go/power-and-led-states)
- [Looking Glass Go: troubleshooting](https://lfdocs.lookingglassfactory.com/getting-started/looking-glass-go/troubleshooting)
- [Hackaday: MIPI-HDMI bridge board (TC358870 + STM32-type controller), board overview](https://hackaday.io/project/168212/log/170381-board-overview)
- Code: `go-player/upstream/` (OpenGlass-Go-Apps `75ff77c`): `lkg-player/src/slideshow.c` L720-890, `renderer.c` L780-840, L1660-1720; `lkg-menu/src/gallery_playback.c` L110-380, `main.c` L850-935, `menu_model.c` L26-60; `lkg-mcu/src/main.c`.

## The test, run with the owner (01 Dec 2026, 19:32 to 19:34 EST)

- 19:32:52 black desktop, signal on (no windows, bar hidden); `dpms` read `On`. Owner: photo 1.
- 19:33:31 `output HDMI-A-1 power off`: `dpms` read `Off`, `enabled` read `disabled`. Owner: photo 2, then about 30 s.
- 19:33:48 `power on`: `dpms` `On`, `enabled` `enabled`; the desktop set to plain blue so a returned picture is visible. **Owner: "Yes, blue". The panel comes back after the signal returns [seen].**
- 19:34:18 `swaymsg exit` (it prints "Unable to receive IPC response": harmless, Sway quits before answering), then `sudo -n systemctl restart lkg-menu.service`: the player runs again, `dpms` `On`, no VNC listener left.
- **Result (owner, 19:35): "Photo 2 was definitely darker. the display was actually off."** The backlight goes off with the HDMI signal, so a real screen-off is possible, and it comes back on with the signal. The recommended route stands: player patch 0004 (signal off/on from a state file), then the "Go Frame" Television accessory in Apple Home. Not measured: the power saved (no meter).
