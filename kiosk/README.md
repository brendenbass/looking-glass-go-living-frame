# The frame launcher

One command starts the whole living frame and keeps it running. You do not need the Claude app, a Terminal window that stays open, or any clicks.

It does this:

- serves the cat's page on this Mac only (at http://localhost:5180),
- starts the director (the part that tells the cat what to do) with AI mode off, unless one is already running,
- starts the HomeKit service, so the frame shows up in your Apple Home app (see "The frame in Apple Home"),
- brings in the Aqara G100's picture and sound over your home network,
- keeps the display and the Mac awake while it runs,
- opens its own copy of Chrome, full screen on the Looking Glass Go, with the hologram on,
- and restarts any part that stops.

It never changes your Mac's settings. It uses its own Chrome profile, so your normal Chrome is left alone.

## What must be true

- The Looking Glass Go is plugged in.
- Power. On the power adapter it always works. On battery it works only when the Mac is set not to sleep with the lid shut: on this Mac that is Amphetamine's closed-display setting (a session with “Allow Closed-Display Sleep” off). The frame only reads that setting; it never changes it. Expect about two and a half hours from a full charge. With that setting on, the Mac also stays awake with its lid shut in a bag. (With the lid shut a MacBook also needs an external display: the Go.)
- The Mac is logged in and unlocked. A locked Mac shows the lock screen on every display, the Go included.
- The page is built. If `./frame doctor` says it is not, run `./frame build`.
- For the camera: the camera file is filled in (next section).

Run `./frame doctor` at any time. It checks all of this and says in plain words what is missing.

## Setting up the camera (once)

1. In the Aqara Home app, open the G100, go to its settings and turn on **RTSP LAN Preview**.
2. The app then shows three stream addresses, a username and a password. You want the **720p** one. Its address ends in `/ch2`. (The 360p one ends in `/ch3` and can be a fallback. Do not use the 1080p one: it is reported to fail on some cameras.)
3. In the `kiosk` folder, make a copy of `camera.example.env` and name the copy `camera.local.env`.
4. Open `camera.local.env` in a text editor. Put the address in, with the username and password, like this:

   ```
   CAMERA_RTSP_URL=rtsp://USERNAME:PASSWORD@192.168.1.50:8554/ch2
   ```

   Use the camera's own address and port from the app.
5. Save it. Optional, but a good idea: in Terminal, run `chmod 600 kiosk/camera.local.env` so that only you can read it.

The password stays in that file. The frame never shows it: logs and status show `rtsp://***@192.168.1.50:8554/ch2` instead. The camera is only ever reached from this Mac, and nothing the frame runs is offered to the rest of your network except the HomeKit port (below).

## Start, check, stop

Open Terminal in the project folder (`holographic-frame`) and use:

| What | Command |
|---|---|
| Start it in the background (it keeps running after you close Terminal) | `./frame start --detach` |
| Start it in this window instead (Ctrl-C stops it) | `./frame start` |
| See what is running, in plain words | `./frame status` |
| Can I close the lid now? | `./frame ready` (add `--wait 120` to wait while it starts) |
| Stop it | `./frame stop` |
| See the end of its log | `./frame logs` (add `-f` to keep watching) |
| Check that everything is in place | `./frame doctor` |
| Build the page after it has been changed | `./frame build` |
| The frame in Apple Home: paired or not, the setup code and how to add it | `./frame homekit` |
| Forget every pairing with Apple Home (asks first) | `./frame homekit reset` |
| How lively the cat is while someone is there | `./frame activity` (to change it: `./frame activity low`, `moderate` or `high`) |

`./frame stop` only stops what the frame started. It never touches your own Chrome or any other program.

### How lively the cat is with company (the activity level)

When someone is there (the camera sees a person), the cat does things of its own for them: small gestures toward you, a walk to another spot and back home, a float, and now and then a hop out through a wall that comes straight back (gone for about 10 seconds, never minutes). It is busiest in the first minutes after you arrive, come closer, face it, wave or speak, and settles to about its usual pace when you are there but not paying attention (after about a quarter of an hour; sounds such as a television do not count as attention). It also answers the same thing again sooner while someone is there. Alone it behaves exactly as before, at every level.

- In the Home app it is **Lively**: off is low, the slider at half is moderate, full is high (Siri understands "set Lively to 100 percent"). See `homekit/README.md`.
- `./frame activity` says the level. `./frame activity low`, `moderate` (the default) or `high` changes it at once in the running director, which keeps it across restarts (AI mode, on purpose, is not kept). The frame must be running; nothing is changed otherwise.
- Low: small gestures only, about every 2 to 4 minutes. Moderate: something about every 45 to 90 seconds. High: about every 20 to 45 seconds, with more walks and wall hops. The numbers are starting values in `director/src/activity.ts`; `director/README.md` has the whole table.
- None of it costs money: the cat's own moves never use the paid model.
- `./frame status` shows the level on its **Activity** line. A frame started before 28 Nov says "not reported" there until it is next started.
- When the page reports its wave record, `./frame status` also has a **Waves** line: raised arms seen, how many counted as a wave, open-hand hellos, waves answered late, and the last raised arm (counted or not, and why). It helps tell whether the wave detection is too strict.

### Page settings

To change how the cat's page runs (for example how often it reads the camera), put the settings in `kiosk/frame.config.json`, such as `{ "page": { "poseHz": 6, "senseDelegate": "cpu" } }`, or give them for one run with `./frame start --detach --page "poseHz=6&faceHz=0"` (these win over the file). The page's own list of settings is in `living-frame/README.md`; names and values may only use letters, digits, dots and dashes, and a bad one is refused with a sentence saying why. `./frame status` shows the settings in use, and the change takes effect when the frame is started again.

## The Dock icon

`Living Frame` is a small app with the cat as its icon. Open it from the Dock to choose the frame’s camera and microphone and check the Looking Glass Go.

**What a click does**

- **When the frame is stopped**, select **Start with Laptop** for the MacBook’s built-in camera and microphone or **Start with Aqara** for the Aqara G100. The picker defaults to Aqara the first time and highlights the saved choice thereafter. Normal starts, including at login, also use the saved choice. **Cancel** or waiting 20 seconds leaves the frame stopped.
- **When the frame is running or starting**, reopen the icon to see the active source and readiness. Choose **Switch to Laptop** or **Switch to Aqara** to save the choice and restart the frame briefly. **Stop the Frame** ends the session. **OK** or waiting 20 seconds dismisses the dialog. If you are watching the startup progress window, dismiss it and reopen the icon to switch.
- **With Laptop**, keep the lid open while using the Go. The app reports when the Go is usable and flags problems with either built-in input. There is no close-lid chime.
- **With Aqara**, wait for **“You can close the laptop now.”** and the chime before shutting the lid. On battery it adds how long the charge will last, for example “It is on battery: about 2 h 20 min left.” The readiness message dismisses itself after 20 seconds and the frame keeps running.
- **Something must be fixed first,** it says what, and you keep the lid open until it is fixed:
  - "Do not close the laptop yet: plug in the power adapter." (on battery, when the Mac is not set to stay awake with the lid shut: plug in, or turn on Amphetamine's closed-display setting)
  - "Do not close the laptop yet: the battery is at 8 %: plug in the power adapter." (at 10 % or less, whatever the setting)
  - "Do not close the laptop yet: the Looking Glass Go is not connected." (plug it in; the frame notices within a few seconds)
  - "Do not close the laptop yet: the hologram did not come up." (stop the frame and start it again)

  If you connect the adapter or the Go while the progress window is open, the app checks again. It waits up to two minutes.
- **The Aqara stream does not arrive** within about 45 seconds. The cat can still show and move on the Go. If the app reports that you can close the laptop, you can keep using the Go without the Aqara inputs. See “The first click” below for local network permissions.

No message stays on the screen: when the lid shuts, the Go becomes the Mac's only screen, and a message left open would sit on top of the cat.

**The first click**

- macOS will probably ask: "Living Frame would like to find and connect to devices on your local network." Choose **Allow**. The frame needs it to reach the camera and to show up in Apple Home. If you missed it or chose Don't Allow: System Settings, Privacy & Security, Local Network, switch on **Living Frame**, then stop the frame and start it again (click the icon, Stop the Frame, click the icon again).
- With **Laptop**, allow the camera and microphone when Chrome asks. If either is blocked, allow it for the kiosk site in Chrome’s site settings and check Google Chrome under **Camera** and **Microphone** in macOS **System Settings > Privacy & Security**. Then restart the frame.
- macOS may also ask whether Living Frame may send notifications. **Allow** gives you the chime when the lid can be closed.

**Installing or updating the Dock app**

1. If you want to keep the current session running, wait until its next planned stop. The installer requires a stopped frame because macOS refreshes network rules during installation and can interrupt the Aqara connection. To stop the frame, click **Stop the Frame** or run `./frame stop`.
2. From the project folder in Terminal, run `./frame build && ./frame dock-app install`. This builds the page with built-in input support and updates **Living Frame** in your home folder’s Applications directory. Run `./frame dock-app status` to verify the project folder and installation.
3. If you already have **Living Frame** in the Dock, click the same icon. For a first install, choose **Go > Home** in Finder, open **Applications**, and drag **Living Frame** onto the Dock.

**Good to know**

- If the project folder moves or is renamed, the icon cannot find the frame and says so. Run `./frame dock-app install` again from the folder's new place (with the frame stopped).
- `./frame dock-app status` says whether it is installed and for which folder. `./frame dock-app uninstall` removes it (only the app this launcher built; with the frame stopped); then drag the icon out of the Dock.
- Each click is written to `kiosk/logs/dock-app.log` (what it saw and what it showed).
- In Terminal, choose a source with `./frame source laptop` or `./frame source aqara`. If an older running launcher cannot switch in place, this saves the choice for the next normal start and keeps the current session running. An older preview build needs a rebuild before it can select a built-in laptop input.
- From Terminal or over SSH, `./frame ready` gives the same answer as the icon, with a short checklist. Use `./frame ready --json` to see the lid requirement and whether the Go is usable.

## Shutting the lid

Before you shut the lid:

1. Make sure the Go is plugged in, and that the Mac is on the power adapter, or on battery with Amphetamine's closed-display setting on (see “What must be true”).
2. Choose **Start with Aqara** in the Dock app and wait for “You can close the laptop now.” (From Terminal, run `./frame source aqara`, then `./frame ready --wait 120`.)
3. Shut the lid.

What happens: the laptop screen goes off and the Go becomes the Mac's only screen. macOS rearranges things when this happens, and the Go may show your desktop and the laptop's windows for a moment instead of the cat. The frame checks the screens every 5 seconds. When it sees the change, it waits two seconds for things to settle, then brings the cat's window back to the front.

How long it takes:

- Usually the cat is back within about 10 seconds.
- If bringing it to the front does not work, the frame tries again every 5 seconds. About 10 seconds after the first try it closes its Chrome and opens it again. Then the cat is back within about half a minute.
- If the window is not exactly full screen after the move, the frame reopens Chrome too. This can take up to about a minute.

With the lid shut, the Mac's own camera and microphone are off, so the cat sees and hears only through the G100.

When the lid shuts, macOS can leave the mouse pointer sitting over the cat. The frame notices this and moves the pointer to the right edge of the Go, where Chrome hides it; `./frame status` then says "pointer hidden" (or "POINTER SHOWING" if it could not hide it).

To check while the lid is shut (with Screen Sharing or SSH from another computer), `./frame status` should say:

- `Looking Glass Go: LKG-E00000, 1440 x 2560 at 0, 0.` (0, 0 because it is now the only screen)
- `Chrome on the Go: running ..., full screen, pixel exact, in front, pointer hidden`. "NOT in front" means the Go is showing something else; that should only last a few seconds.
- `Camera: pictures arriving from rtsp://***@...`

When you open the lid again, the screens move back. The frame checks once more that the cat is still showing on the Go. If it is not, it brings it back and then gives the keyboard back to the app you were using. With the lid open it never takes the keyboard away from you on its own, except right after it opens Chrome and right after the screens change.

If the cat does not come back within a minute:

1. Open the lid and run `./frame status`.
2. Restart the frame: `./frame stop`, then `./frame start --detach`.
3. If it keeps happening, keep the file `kiosk/logs/frame.log`. Every check after the lid moves is written there (lines starting with "front check"), which shows what macOS was showing and what the frame did.

Good to know:

- While the frame runs, the display never goes to sleep, so the Mac does not lock by itself. If it does lock (you lock it, or it restarts), the Go shows the lock screen until someone unlocks the Mac. With the lid shut you need an external keyboard to do that, or open the lid.
- Apple's guide to closed-lid use also mentions an external keyboard and mouse. You may not need them to keep the frame running, but you need one to wake or unlock the Mac with the lid shut.

## Starting by itself when you log in (optional)

`./frame autostart install` adds a login item. From the next time you log in, the frame starts by itself. `./frame autostart remove` takes it away again. `./frame autostart status` tells you whether it is there.

Add `--now` to either command to start or stop it right away instead of at the next login.

This only works once you are logged in. If the Mac restarts and waits at the login screen, the frame waits too. Starting fully unattended after a power cut would need automatic login, which is your choice (and is not possible with FileVault on).

## The first time

- The first run needs the internet once. The page downloads its vision and sound models then. After that they are kept in the frame's own Chrome profile.
- macOS may ask once whether a program may "find and connect to devices on your local network". Say **Allow**. Without it the frame cannot reach the camera. If the camera works when you start the frame from Terminal but not from the login item, check System Settings > Privacy & Security > Local Network. Started from the Dock icon, the question names **Living Frame** (see "The Dock icon").

## The frame in Apple Home, and AI mode

The frame shows up in your Home app as one accessory, **Living Frame**: one switch, **AI Mode**; **Lively**, a slider for how lively the cat is with company (off low, half moderate, full high); and three statuses, **Hologram**, **Camera** and **Microphone**. The full guide, with the steps to add it to the Home app, is `homekit/README.md`. In short:

- Run `./frame homekit` with the frame running. It shows the setup code and the steps (Home app, +, Add Accessory, More options..., Living Frame, Add Anyway, type the code). Your iPhone must be on the same Wi-Fi.
- `./frame homekit reset` forgets every pairing after asking "are you sure"; then remove the old tile in the Home app and add it again.
- "No Response" in the Home app means it cannot reach the frame: the Mac is off, asleep or off the Wi-Fi, or the frame is not running.

**AI mode costs money; off costs nothing.**

- The frame always starts the director with **AI mode off**, and AI mode is off again after every restart, crash or power cut. Off means the cat runs on its rules and routine, nothing is sent to any AI service, and nothing costs money.
- You switch AI mode on and off with the **AI Mode** switch in the Home app. On, the director may send questions to Cerebras using your API key; **every call costs money**, within the director's own daily limits: at most 300 calls and $0.25 a day (one call is about $0.0004).
- `./frame status` says whether AI mode is on, whether it can be switched on, and today's calls and estimated cost.
- The activity level (how lively the cat is with company) is the **Lively** slider in the Home app, or `./frame activity`; see "How lively the cat is with company". It does not change what AI mode costs per call, but with company answers are rationed less, so with AI mode on a busy day can use a few more of the 300 daily calls.
- The old `./frame start --live` option is gone: AI mode is switched from the Home app, not at start.
- If there is no API key in `director/.env.local`, AI mode cannot be switched on (the switch goes back to off).

The HomeKit service is the only part of the frame that listens on your home network, on port **51826** (HomeKit needs that). Its pairing data, including the setup code, is in `homekit/.persist/`, readable only by you; never copy or share it. If `homekit/node_modules` is missing, the frame runs without it and `./frame status` says so (install it with `cd homekit && npm install --ignore-scripts`).

If a director is already running when the frame starts (for example one started from the Claude app), the frame leaves it alone and says "already running, not started by me". AI mode can be switched from the Home app only if that director was started the frame way (`npm run start:frame`); `./frame status` tells you.

## When something is wrong

| You see | What to do |
|---|---|
| `./frame status` says "The frame is not running" | Start it: `./frame start --detach`. If it stops again, look at `./frame logs`. |
| "Looking Glass Go: NOT FOUND" | Plug the Go in (USB-C and power). The frame checks every few seconds and opens Chrome on its own. |
| "Screen: LOCKED" | Unlock the Mac. Nothing can show on the Go while it is locked. |
| "ON BATTERY" | Connect the power adapter. To run on battery with the lid shut instead, turn on Amphetamine's closed-display setting (a session with “Allow Closed-Display Sleep” off); the line then reads "on battery …; the Mac is set to stay awake with the lid shut". |
| "no camera set up" | Fill in `kiosk/camera.local.env` (see "Setting up the camera"). |
| "the camera refused the username or password" | Copy the username and password from the Aqara Home app again. |
| "the camera has no stream at that address" | Check that the address ends in `/ch2` (or `/ch3`). |
| "the camera did not answer in time" or "refused the connection" | Is the camera on? Is RTSP LAN Preview still on? Is the address (and port) right? Aqara may change the address after a firmware update. |
| "macOS may be blocking local network access" | System Settings > Privacy & Security > Local Network: allow it. |
| The Dock icon says "The camera could not be reached" | System Settings > Privacy & Security > Local Network: Living Frame must be on. Then click the icon, Stop the Frame, and click the icon again. |
| "The page is not built" | `./frame build` |
| "Port 5180 is already in use" | Something else uses that port. Stop it, or start the frame with `--port 5181`. |
| The Go shows a small window, not the full screen | Wait a minute: the frame relaunches Chrome when the window is not exact. If it keeps happening, look at `./frame logs` and `./frame logs chrome`. |
| The Go shows the desktop or other windows instead of the cat | With the lid shut the frame brings the cat back within seconds. With the lid open it waits for you (it does not take your keyboard on a timer): restart it with `./frame stop` and `./frame start --detach`, or shut and open the lid. `./frame status` says "NOT in front" while this is the case. |
| The Home app says "No Response" | Start the frame (`./frame start --detach`) and check `./frame status`. The AI Mode switch also says it for a few seconds while the director restarts. |
| AI Mode will not switch on | `./frame status` says why: usually no API key in `director/.env.local`, or a director that was not started the frame way. |
| "HomeKit: not started: homekit/node_modules is missing" | `cd homekit && npm install --ignore-scripts`, then restart the frame. |
| Anything else | `./frame doctor`, then `./frame logs`. Each part has its own log: `./frame logs director`, `./frame logs homekit`, `./frame logs camera-relay`, `./frame logs camera-worker`, `./frame logs chrome`. |

Logs are in `kiosk/logs/`. They are kept small (about 5 MB each, three old copies) and never contain the camera password.

## For testing without the camera

`./frame start --fake-camera` uses a test picture with a beeping tone instead of the G100. It is how this launcher was tested.
