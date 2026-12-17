# Plan: a Dock icon that starts the frame

Written by the orchestrator (Claude Fable 5.2) on 27 Nov 2026 at 23:40. Builder: Opus 5.5. Read `NEXT-SESSION.md` in the project root first, above all "Rules that must not be broken".

## What the owner asked for (their words, 27 Nov, about 23:22)

"create a app icon I can put in my mac dock so that I can start up living frame just by clicking the icon in my dock. So, the idea is I click the icon in the dock, and then once it says I can close my laptop, I can and everything works."

## The small version (what gets built)

A Mac app, `Living Frame.app`, installed in `~/Applications`. The owner drags it to the Dock themselves. One click:

1. **Frame not running:** the app starts it (`./frame start --detach`), shows a small progress window with one plain line that changes as things come up, and then says **"You can close the laptop now."** The message goes away by itself after 20 seconds and the app quits. The frame keeps running.
2. **Frame already running:** the app says in one or two sentences how it is doing (the same verdict as above) and offers two buttons: **Stop the Frame** and **OK** (the default). Nothing else.
3. **Something stops the lid from being shut safely:** the app says what, in plain words, and what to do: the Looking Glass Go is not connected; the Mac is on battery; the hologram did not come up. The camera or microphone not arriving is not a blocker: the app says the cat will not see or hear anyone and that the laptop can still be closed.

No settings, no menus, no window that stays open. This is the owner's "fewer controls first" rule.

## Design

Two pieces. All the judgement lives in the launcher, where it can be tested; the app is a thin shell.

### Piece 1: `./frame ready` (in `kiosk/`, plain Node, no new dependencies)

A new subcommand that answers one question: can the lid be shut?

- `./frame ready` prints a headline and a short checklist in plain words. `./frame ready --json` prints one JSON object. `--wait <seconds>` keeps checking (about once a second) until the verdict is no longer "starting" or the time is up.
- It reads the same data as `./frame status --json` (the running launcher's `/kiosk/status`) and must work against the launcher that is running now, which was started before this change. Use only fields that status already has; if a field is missing, treat it as "not known yet", never as a crash.
- JSON shape (version it): `{ v: 1, running, verdict, canCloseLid, headline, detail, checks: [{ id, label, state, text }], sinceStartMs }`.
  - `verdict`: `"stopped"` (no frame running), `"starting"`, `"ready"`, `"ready_without_camera"`, `"blocked"`.
  - `canCloseLid`: true for `ready` and `ready_without_camera` only.
  - `checks[].state`: `"ok"`, `"waiting"`, `"problem"`, `"skipped"`.
- The checks, in this order:
  1. `go`: the Looking Glass Go is connected. Missing is a blocker.
  2. `hologram`: the kiosk Chrome is running, its last heartbeat is fresh (a few seconds), the page says the hologram is active, and the window is full screen and pixel exact on the Go. Use the launcher's own existing notion of "in front"; do not invent a second one. Waiting while young, a blocker once it has had long enough (pick the time from how long starts really take in `kiosk/logs/frame.log`, and say what you picked).
  3. `camera`: pictures are arriving and the page says the camera is running. `skipped` when no camera is set up or it was switched off at start. After a grace period (camera pictures arrived 12 s after the start on 27 Nov; allow about 45 s) it becomes a `problem` that does **not** block: verdict `ready_without_camera`.
  4. `microphone`: the page says the microphone is running. Same rule as the camera.
  5. `power`: on the power adapter. On battery is a blocker for shutting the lid (the frame itself keeps running): say "plug in the power adapter".
  6. `home`: Apple Home and the director, for information only. Never a blocker.
- Headlines are short and final-sounding, for example: "You can close the laptop now." / "Starting: waiting for the hologram." / "You can close the laptop now. The camera could not be reached, so the cat will not see or hear anyone." / "Do not close the laptop yet: plug in the power adapter." / "The frame is not running."
- Exit codes: 0 when `canCloseLid`, 2 starting, 3 blocked, 4 stopped. Document them in `./frame help` and the README.
- The decision is a pure function of (status object, now) so it can be unit-tested with made-up status objects. Tests go in `kiosk/test/ready.test.mjs`: every verdict, the grace periods, missing fields, a status from before this change (copy the real shape from the running frame's `./frame status --json`, with the camera address already masked as status prints it).

### Piece 2: the app (source in `kiosk/dock/`)

- An AppleScript or JavaScript-for-Automation applet compiled with `/usr/bin/osacompile`. Pick whichever makes the code shorter and say which. It needs no Xcode and no signing beyond an ad-hoc `codesign -s -` (do that, so macOS keeps one identity for it across rebuilds).
- It calls only `./frame ready --json`, `./frame start --detach` and `./frame stop`, by absolute path, with `PATH` set to `/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin`. A Dock app does not get the terminal's `PATH`. (`env -i HOME=$HOME PATH=/usr/bin:/bin:/usr/sbin:/sbin ./frame doctor` already passes; checked by the orchestrator at 23:37.)
- The project folder's absolute path is written into the app when it is built. If the folder moves, the app is rebuilt; the app must say so plainly if `frame` is not where it expects.
- Flow: as in "The small version". While waiting, the progress line is the `headline` or the first waiting check's `text`. Poll once a second, give up waiting after about 120 s and show whatever the verdict is then.
- The final message must not stay on screen: when the lid shuts, the Go becomes the only screen and a leftover dialog would land on top of the cat. Use a dialog that gives up after 20 s, then quit. Also post one notification with a sound at the moment the verdict becomes ready, so the owner hears it.
- Output from `start` goes to `kiosk/logs/dock-app.log` (append, with a time stamp per run). Never write the camera address or anything from `kiosk/camera.local.env` or `homekit/.persist/` there; the launcher's own redaction applies to what it prints, and the app adds nothing of its own beyond verdicts.
- A way to test without touching the owner's frame: the app reads an optional override for the `frame` command from an environment variable (for example `LIVING_FRAME_CMD`), and a dry-run switch that writes what it would have shown to the log instead of putting up dialogs. Ship a stub `frame` under `kiosk/dock/test/` that plays scripted sequences of `ready` answers (starting, then ready; starting, then blocked; already running; stopped after stop).

### Installing it: `./frame dock-app install | uninstall | status`

- `install` builds the app into `~/Applications/Living Frame.app` (replacing an older build of ours, never anything else), signs it ad hoc, and prints the one thing the owner has to do: drag it to the Dock. **It does not touch the Dock** (no `defaults write com.apple.dock`, no `killall Dock`): changing the Dock is the owner's move.
- `uninstall` removes only an app it built (check a marker it wrote into the bundle). `status` says whether it is installed, where, built when, and for which project folder.
- `./frame doctor` gains one line about it.

### The icon

- A 1024 px macOS-style icon: a dark rounded square (the standard icon grid: the shape about 824 px wide on a 1024 px canvas) with the glowing cat on it. Take the cat from `character-lab/captures/ember/turnaround.png` (the "lights off, front" tile) or render it fresh from the bench (`http://localhost:5175/?entry=ember&lights=off`); do not use any other entry.
- Compose it with a small Swift script (`swift`, CoreGraphics; the Command Line Tools are installed: Swift 6.3) or with `sips`; there is no Pillow. Make the `.iconset` sizes and run `/usr/bin/iconutil`. Look at the result with the Read tool at 1024 px and at 32 px: the cat's eyes and ears must still read at Dock size. Keep the source PNG and the script in `kiosk/dock/`.

## macOS permissions: what to expect and what to tell the owner

- The launcher's screen checks use `osascript` with JavaScript and call `NSRunningApplication` and `CGWindowListCopyWindowInfo` directly. They send no Apple events to other apps, so there should be **no Automation prompt**. Confirm by reading `kiosk/lib/screens.mjs`; if any call does need a permission, stop and report it.
- **Local Network.** The camera relay talks to the G100 on the home network and the HomeKit service advertises itself with Bonjour. Until now the frame was started from a terminal or from the Claude app, which already hold that permission. Started from the new app, macOS will very likely ask once: "Living Frame would like to find and connect to devices on your local network." The owner must be at the Mac and choose Allow. Until they do, the camera will not arrive and Apple Home may show the frame as not responding.
  - So the app's waiting line for the camera, after about 15 s without pictures, adds: "If macOS asks about devices on your local network, choose Allow."
  - If the camera still has not arrived at the end, the final message says where the switch is: System Settings, Privacy & Security, Local Network, Living Frame.
  - The README gets a short "The first click" section saying this.
- You cannot test the prompt: answering it is the owner's. Do not try to grant it by script, and do not open or change any privacy setting.

## Small fixes to do in the same pass (all in `kiosk/`, each with a test where it is code)

1. **The log's password masking is over-eager.** `kiosk/logs/frame.log` shows the Go's size as "1*** x 2560": `kiosk/lib/redact.mjs` replaces a camera secret wherever those characters occur, also inside other numbers, which hints at the secret. Mask a secret only where it stands alone (not inside a longer run of letters or digits), and keep masking the user part of any `rtsp://user:pass@` address by pattern. Never write, print or put in a test what was masked: tests use made-up secrets. Do not open `kiosk/camera.local.env`.
2. **`node --test` with no pattern** picks up `kiosk/test/stub-site/stub.js` and reports one false failure. Move the stub site out of `test/` (for example to `kiosk/fixtures/stub-site/`) and fix the paths that use it, so that plain `node --test` in `kiosk/` is clean.
3. **Status wording:** with `--no-camera`, status says the camera file "does not exist" when it does. Make the sentence true in both cases.
4. **README:** near line 113, "Camera Input" and "Microphone Input" are now called "Camera" and "Microphone" in Apple Home.

## Rules for this work

- **Do not stop, start or restart the owner's frame.** It is running now (started 23:29) and must be left alone. `./frame ready` and `./frame status` only read it. Everything that starts or stops something is tested against the stub `frame`, or against a throwaway second instance on other ports if the launcher's test instance option makes that possible without touching the owner's ports, profile or HomeKit identity. If in doubt, use the stub.
- Never open `director/.env.local`, `kiosk/camera.local.env` or `homekit/.persist/`. Never run `start:live`, `bench` or `./frame homekit`.
- Never kill by name. Stop only what you started.
- Do not move the mouse pointer by script, do not change the Dock, do not change any system setting, do not put up a dialog that needs a click to go away (test dialogs give up after 2 or 3 seconds, and say in your report when you showed any, because the owner may be at the Mac).
- Work only in `kiosk/` (and the new app under `~/Applications`, only through `./frame dock-app install`, and only at the very end). Nothing installed globally, no new npm packages, no git.
- Use `date` for any time you write down.

## Done means

- `node --test` in `kiosk/` passes with no pattern needed, including the new tests; say the count before and after (148 before).
- `./frame ready` and `./frame ready --json` give a correct verdict against the frame that is running now (expected tonight: ready, with the laptop on its adapter and the real camera arriving).
- The app is built and installed in `~/Applications`, its icon shows, and a dry run against the stub walks through all four scripted sequences with the right words in the log.
- One real, harmless launch of the installed app against the running frame (it is already running, so the app only reads and shows the "already running" message; it must give up by itself with no click, and it must not stop anything). Say what happened.
- `kiosk/README.md` has an owner's section for the Dock app (what a click does, the first click and the Local Network question, how to rebuild it, how to remove it). `kiosk/HANDOFF.md` is brought up to date. Report to the orchestrator: what was built, test counts, the exact words the app shows in each case, anything not verified.

## Not in this plan

- A richer window with a checklist (a small Swift app). Only if the owner asks after using this one.
- Installing the login item (`./frame autostart install`). The owner's decision.
- Putting the icon in the Dock. The owner's move.
