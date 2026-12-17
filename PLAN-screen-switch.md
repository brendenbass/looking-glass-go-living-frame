# Plan: the Go's screen on and off, from Apple Home

Written 01 Dec 2026, 21:50 EST, by Claude Opus 5.5. Background: `reports/screen-off-and-home-2026-12-01.md` (the research and the test of 19:33: cutting the HDMI signal really darkens the glass, and it comes back).

## For the owner, in short

- **What you get:** a "Go Frame" tile in Apple Home, shown as a TV. Tap it: the Go's screen goes dark (really off, not black). Tap again: the show comes back where it stopped. Home automations can use it ("off at 23:30", "off when everyone leaves").
- **Two parts:** a small change to the Go's player (patch 0004), and a small always-on helper on the Mac that Home talks to.
- **Pressing a Go button while it is dark lights it again** (and Home shows it on). That press does nothing else. Say if you would rather the buttons do nothing while dark.
- **Your steps, later:** say yes to a trial on the Go (a menu restart; you watch the glass); later, if you like it, the permanent install with your password (as for 0003); install the Mac helper and add it in Home with its setup code. Builders never see that code.
- **Limits:** the Mac must be on and at home for Home to reach the Go. A restart of the Go always comes back with the screen on. While the screen is dark, a menu restart (later: a scene change) shows the menu for a few seconds before it goes dark again.
- **Not now:** scenes as the TV's inputs. The tile starts with one input, "Show", so scenes can be added later without pairing again.

## The contract between the two parts

| | |
|---|---|
| State file on the Go | `/run/user/1000/lkg-screen` (the menu service sets `XDG_RUNTIME_DIR` to that folder, owned by `lkg`). It lasts until the Go restarts: `lkg` has permanent tty1 and ttyS0 sessions, and the menu unit wants `user@1000.service` [seen 21:49]. |
| Contents | First word `off`: screen off. Anything else, empty or missing: on. Writers replace it whole (write a hidden temp file, then `mv`). |
| The real state | `/sys/class/drm/card0-HDMI-A-1/dpms` reads `Off` or `On`. Home shows this, never the file alone. |
| Who writes the file | The Mac helper (`off`/`on`), and the player (`on`, after a button wake). |

## Part 1: player patch 0004 (`go-player/patches/0004-screen-off.patch`)

Only the slideshow path changes (`slideshow_run`, the one the menu uses with `--control-fd`); other modes are untouched.

1. **Reading the file:** at start and about once a second in the slideshow loop (the loop already wakes at least every 50 ms). Path from `XDG_RUNTIME_DIR`; if unset, the feature is off and nothing changes. The parser is a small separate function with a test.
2. **Going dark:**
   - Pause the clip the way `PLPA` does (decoder paused, timing shifted on resume), but with **no pause mark** and **without touching the user's own pause state**.
   - Stop presenting: no page flip, no `drmModeSetPlane`, no progress-bar frame while dark. A page flip on a switched-off display fails, and today the player exits on that. Put the gate where every frame goes out (`present()` and the video-layer calls), so no path is missed. Wait for a pending flip first.
   - Then set the connector's `DPMS` property to Off with `drmModeConnectorSetProperty` (property id looked up by name). Log one line.
3. **Coming back:** DPMS On (the last frame reappears), then resume, timing shifted. A clip that was preparing (progress bar) continues.
4. **A button while dark:** any control command (`PLPA`, `PREV`, `NEXT`, `LOOP`) wakes the screen and is otherwise swallowed. The player writes `on` to the file so the Mac sees it.
5. **Starting while the file says off** (menu restart): the first frame is set up as today, then the screen goes dark straight away.
6. **Leaving** (exit, SIGTERM, error): DPMS back On before the display is handed back, so the menu is never left dark.
7. **Errors:** if the DPMS property cannot be found or set, log it, stay on, and keep playing. The player must never exit because of this feature.
8. **Tests:** a C test of the file parser, built and run in the build container (`go-player/test/`, run by `./go-player/build.sh --test` or a sibling script). The DRM part can only be tested on the Go.
9. **Keep the 0003 binary:** before building, copy `out/lkg-player` (`ec0486b9…`) to `out/lkg-player-0003` with its `.info`.
10. `install-permanent.sh` is changed to expect the 0004 checksum **only after the trial passes and the owner wants it**.

## Part 2: the "Go Frame" accessory (Mac)

Lives inside the existing `homekit/` package, so it shares `hap-nodejs` 0.14.3, the type-check and the tests, **as new files only**: `homekit/src/goFrame/`, `homekit/test/goFrame/`, and `homekit/go-frame/` (plist template, install/uninstall scripts, code script, README, HANDOFF). No existing homekit file changes.

- **Its own process and pairing:** LaunchAgent `com.livingframe.go-frame-home` (KeepAlive, RunAtLoad), HomeKit port **51827** (the Living Frame service uses 51826; both can run at once). Pairing folder **outside the repo**: `~/Library/Application Support/living-frame/go-frame-home/` (0700, files 0600, via the existing `identity.ts` helpers), so it can never be committed. Logs to `~/Library/Logs/living-frame/go-frame-home.log` through the existing redacting logger.
- **Not bridged:** published on its own, category Television (iOS shows only one TV per accessory).
- **Services:** Television (`Active` = the screen; `ActiveIdentifier`; `ConfiguredName` "Go Frame"; `SleepDiscoveryMode`), linked to one InputSource "Show" (identifier 1, `ConfiguredName`, configured, shown). The input list comes from one function, so scenes can be added later.
- **Talking to the Go:** one `ssh` per action, as the daily weather job does (`-i ~/.ssh/living_frame_go`, `BatchMode=yes`, `ConnectTimeout=5`, `lkg@lkg.local`), scripts sent with `bash -s`, wrapped in `{ … }` with `trap '' HUP PIPE` (LESSONS). Fixed scripts only; nothing from Home is pasted into a command.
  - **Status:** file contents, `dpms`, whether `lkg-player` runs. Every 30 s, and right after a write.
  - **Switch:** write the file, then on the Go wait up to 4 s for `dpms` to match. Matched: the write succeeds. Not matched (for example the player is not running, the menu is on screen): put `on` back in the file and answer Home "No Response", so file and screen never disagree.
- **Home shows:** `Active` from `dpms`. While the Go cannot be reached: reads and writes answer "No Response".
- **Owner-only scripts:** `homekit/go-frame/install.sh` (fills the plist with the absolute `node` path, as `weather-show/daily/install.sh` does; `launchctl bootstrap`), `uninstall.sh`, and `show-code.sh`, which prints the setup code to the owner's own terminal. Builders and the orchestrator never run `install.sh` or `show-code.sh`, and never open the pairing folder.
- **A by-hand tool:** `node homekit/src/goFrame/cli.ts status|off|on`, the same code path without Home, for the trial and for the owner.
- **Tests (vitest, fake ssh):** status parsing; a write confirmed; a write not confirmed is reverted and fails; the Go unreachable gives "No Response"; only input 1 is accepted; nothing secret in logs; settings checks. Publishing is tested only with a scratch pairing folder and a test name, if at all, as the existing tests do.

## Order of work

1. This plan, shown to the owner. **Wait for the yes.**
2. Two Opus 5.5 builders in parallel (separate files): the player patch, the accessory. Each appends a handoff (`go-player/HANDOFF.md`, `homekit/go-frame/HANDOFF.md`). The player builder may only read on the Go (`ls`, `cat`, no writes, no sudo); it installs nothing.
3. Review by the orchestrator: read the diffs, rerun the builds and tests.
4. **Trial on the Go, with the owner's yes and the owner at the Go** (one menu restart):
   - Save the running player to `/home/lkg/data/held/lkg-player-0003` (checksum `ec0486b9…`), install 0004 as in `go-player/README.md`, check the running checksum.
   - From the Mac (`cli.ts`): off, `dpms` reads `Off`, the owner sees it dark; on, `dpms` `On`, the show moves again.
   - Ten off/on cycles during a wide clip and across a clip change; the player's pid must not change.
   - A button press while dark: lights it, the file reads `on`.
   - Optional, a second yes: a menu restart while dark (the menu shows, then it goes dark).
   - Leave the screen on at the end.
   - **Way back:** `echo on` to the file; else copy `held/lkg-player-0003` back and restart the menu; else a Go restart (the permanent 0003 returns).
5. Notes (`LESSONS.md`, `NEXT-SESSION.md`, handoffs) and a local commit of only these paths. No push.
6. **The owner's, later:** the permanent install (`install-permanent.sh`, updated to 0004, with their password); `homekit/go-frame/install.sh`; adding "Go Frame" in Home with the code from `show-code.sh`.

## Risks

- **Driver behaviour on the Go** (this kernel's atomic DRM): whether the legacy DPMS property call works while the player is master, and whether the last frame comes back on DPMS On. Sway's test suggests yes; only the trial proves it.
- **The video layer** (clips that are not finished, mode 5) is gated too; the show's clips use the graphics route, so mode 5 may stay untested on the glass.
- **mDNS:** two HomeKit processes on one Mac each advertise; Homebridge child bridges do the same, so this is expected to work [inference].
- **Live-frame mode** (the Go as the Mac's display): the Go may not answer ssh then; the tile shows "No Response". Not handled further.
