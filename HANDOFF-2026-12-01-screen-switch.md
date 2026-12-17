# Handoff: the Go's screen on and off from Apple Home

01 Dec 2026, 22:18 EST, Claude Opus 5.5. Plan: `PLAN-screen-switch.md`. Research and the 19:33 test: `reports/screen-off-and-home-2026-12-01.md`.

## Trial result, 03 Dec 2026, 11:27 EST

**Passed on the Go, with the owner** (detail: `go-player/HANDOFF.md`, newest section):
- switches confirmed in 0.2 to 1.0 s;
- ten fast cycles with no player restart;
- 29½ minutes dark, then a button press brought the show back;
- a menu restart while dark lights the screen for about 2.6 s, then it goes dark again by itself.

**Left for the owner:**
- making 0004 permanent;
- installing the Go Frame helper and pairing it in Home;
- the back-button choice (default: keep it).

## For the owner, in the morning (01 Dec, superseded by the trial result above)

- **The Go was switched off for the night** (`systemctl poweroff` at 22:19; by 22:19:37 it no longer answered). Press its power button to start it. It comes back with the permanent player (0003) and today's weather show, screen on.
- **Both parts are built, reviewed and committed. Neither is on the Go or installed on the Mac.**
- **What is needed from you:**
  1. **A yes for the trial, with you at the Go** (about 15 minutes, one menu restart). I put the new player on the Go for a test only (a restart of the Go undoes it), switch the screen off and on from the Mac, and you say what you see on the glass. You also press a button while it is dark; it should light up.
  2. **One choice, about the back button:**
     - **What happens now:** if you press back while the screen is dark, the menu shows, lit. The screen file still says "off", so if you then start the show from the menu, it goes dark again at once. The back button is handled by the menu, which the player cannot tell apart from a menu restart.
     - **Default: keep it as is.** Turn the screen on from Home before using the menu.
     - **Or:** the Mac helper notices this case and switches the file back to "on".
- **Later, only if the trial goes well:**
  - the permanent install with your password, as for 0003;
  - installing the Mac helper: `bash homekit/go-frame/install.sh`;
  - adding "Go Frame" in Home with the code from `bash homekit/go-frame/show-code.sh`.
  - Steps: `homekit/go-frame/README.md`.

## For the next session

**State**
- **Player patch 0004** (`go-player/patches/0004-screen-off.patch`): build `edb7f2b5…` (`go-player/out/lkg-player` and `out/lkg-player-0004`).
  - The orchestrator rebuilt it at 22:18 and got the same checksum. The parser test passes: 95 checks, 0 failed.
  - Saved alongside: 0003 `ec0486b9…` (`out/lkg-player-0003`), which is also the Go's permanent player.
  - Detail, the kernel reasoning, and the trial's 10 checks: `go-player/HANDOFF.md`, newest section.
- **Go Frame accessory** (`homekit/src/goFrame/`, `homekit/test/goFrame/`, `homekit/go-frame/`): a Television on port 51827. Its pairing folder is outside the repo, at `~/Library/Application Support/living-frame/go-frame-home/`; never open it.
  - `npm test` in `homekit/`: 166 pass. Typecheck clean.
  - One real read-only status read worked at 22:11.
  - Never published, installed or paired.
  - Detail: `homekit/go-frame/HANDOFF.md`.
- **`build.sh` change:** it now sends the source into the container through a pipe, not colima's shared folder, which showed stale files. The unpatched build is byte-identical to before.

**The trial (only with the owner's yes and the owner at the Go)**
1. Check that the Go is free: no `make-loop.mjs` or `run.mjs` process on the Mac. The weather session asked for this.
2. Back up the running player:
   ```
   cp /home/lkg/bin/lkg-player /home/lkg/data/held/lkg-player-0003
   ```
   Check the copy's sha256 is `ec0486b9…`.
3. Install `out/lkg-player-0004` as in `go-player/README.md` ("Install for a test"). This is one menu restart. Check that `sha256sum /proc/$(pgrep -x lkg-player)/exe` gives `edb7f2b5…`.
4. Switch with `node homekit/src/goFrame/cli.ts off` and `on`. These use the same code as the Home tile and confirm against `/sys/class/drm/card0-HDMI-A-1/dpms`.
5. Then go through checks 2 to 10 in `go-player/HANDOFF.md`: ten cycles, a button while dark, the user's pause, a long dark of at least 10 minutes, and optionally a menu restart while dark.
6. Leave the screen on.
7. **Way back:** `echo on` into `/run/user/1000/lkg-screen`. If that fails, copy `held/lkg-player-0003` back and restart the menu. If that fails, restart the Go.

**After the trial:**
- `LESSONS.md`: what the glass did, how fast it came back, and the long dark.
- Update `install-permanent.sh` to expect `edb7f2b5…` (only if the owner wants it permanent), copy it to `held/`, and the owner runs it.

**Not verified:**
- anything on the glass;
- the Home tile's look;
- two HomeKit processes on one Mac;
- whether a launchd-started `node` needs macOS's Local Network permission (the README says what to do).

**Rules:** as in `NEXT-SESSION.md`. Never open `homekit/.persist/` or the new pairing folder. Never run `install.sh` or `show-code.sh` for the owner.
