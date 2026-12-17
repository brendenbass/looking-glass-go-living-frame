# Plan: statuses the owner can see at a glance in Apple Home

Written by the orchestrator (Fable 5.2), 27 Nov 2026, about 22:59. One builder (Opus 5.5). Adds to `homekit/PLAN.md`; where the two differ, this one wins.

## What the owner said

The frame was paired at about 22:55 (the launcher's status: "paired with 2 Home apps"). The owner then sent three screenshots (iPhone, the new Home app) and said:

"I was hoping the status information would be more readily accessible. This is all I see and I don't see most of the status until I go to accessories in the settings for living frame"

What the screenshots show:
- On the Home tab the frame is one tile: "Living Frame, Off". That "Off" is the AI Mode switch, but it reads as if the frame were off.
- Tapping the tile opens one big switch, titled "Living Frame, Off". No status in sight.
- Only under the gear, then Accessories, are the four rows: "Camera Input", "Hologram, Triggered", "Microphone...", and "Switch, Off". The AI switch is called "Switch", not "AI Mode".

## Why

- The Home app gives tiles only to things that can be switched (switches, outlets, lights and so on). Sensors, which the three statuses are today, are listed only inside the accessory's settings.
- iOS shows a service's own name only when the service carries the `ConfiguredName` characteristic; otherwise it shows the type's word ("Switch"). The sensors' names came through, the switch's did not.
- An accessory with several switchable services shows as one tile that opens to all of them, and its settings offer "Show as Separate Tiles", which puts each one on the Home tab.

## The change

Every row becomes something Home gives a tile to. Still one accessory, still paired: no new pairing is needed.

| Row id (unchanged) | Name in Home | Kind | Shows |
|---|---|---|---|
| `ai-mode` | AI Mode | `switch` (as now) | On / Off; the owner switches it |
| `hologram` | Hologram | `status` (new) | On while the cat is showing on the Go |
| `camera` | Camera (was "Camera Input") | `status` | On while picture is arriving and being read |
| `microphone` | Microphone (was "Microphone Input") | `status` | On while sound is arriving and being read |

Short names, because a tile cuts a name at about 12 characters.

1. **`src/rows.ts`**: add the kind `"status"` (a read-only On/Off tile, source `{ from: "launcher", reading }`). The table uses it for the three statuses. Keep the three sensor kinds working in the code, so going back is a one-line change per row; update the header comment to say what Home does with each kind. `checkRows` still requires exactly one `switch`.
2. **`src/accessory.ts`**:
   - A `status` row is a `Service.Switch` with the row id as its subtype. Its `On` reads true only when the launcher's readings are good and that reading is true; otherwise false (no "No Response" for a status: Off already means "not running, or not known").
   - A write from Home changes nothing. It succeeds, and the true value is pushed back after about 300 ms (`updateValue`), so the tile snaps back. Log it at info, in words the owner could read: `Home tried to switch "Hologram"; it is a status and cannot be switched`.
   - Every service, the AI switch included, gets `ConfiguredName` set to its row name (add the optional characteristic, set the value). The AI Mode switch stays the primary service and keeps its confirm-before-success behaviour exactly as it is.
   - Keep the state file's shape (`values.sensors[rowId] = { name, active, fault }`): the launcher reads it. For a `status` row, `fault` is `!readings.ok` as before.
3. **Tests** (`test/accessory.test.ts`, `test/integration.test.ts`, others as needed): a status row reads on/off from the readings; reads off when the readings are not good; a write succeeds, changes nothing and is pushed back; every service carries `ConfiguredName` equal to its row name; the table has exactly one `switch` and three `status` rows with the names above; the sensor kinds still build. All existing tests keep passing or are updated to the new table (43 pass before this change).
4. **`README.md`** (the owner's guide): rewrite "What the tile shows" for the four On/Off rows; say that the three statuses look like switches but snap back when tapped; add how to get all four on the Home tab (the accessory's settings, "Show as Separate Tiles") and that after this update the Home app may keep an old name, which the owner can change in the tile's settings. Remove the "Detected / Not detected" explanation.
5. **`HANDOFF.md`**: a short dated section.

## Not in this job

- Nothing in `kiosk/` (another builder is working there right now). One sentence in `kiosk/lib/status.mjs` still says "the three sensors show a fault"; the orchestrator changes it afterwards.
- No change to the director, the protocol, the pairing files or the setup code.

## Safety while building

- The owner's frame is running (launcher pid 47367) and its HomeKit service (pid 47373) is paired with the owner's Home. Do not stop, restart or signal either. Do not touch `homekit/.persist/` at all: it holds the pairing keys. Never print a setup code or anything from that folder.
- Tests and any trial run must use their own pairing folder, the test name and the test port (the existing test helpers do this; a hand-run instance needs `--homekit-dir`, `--homekit-name`, `--homekit-port`, or the service's own options, never the defaults).
- Never open `director/.env.local` or `kiosk/camera.local.env`. Never run `./frame homekit`, `npm run start:live` or `npm run bench`. No paid calls. AI mode is only ever tested against the fake model.

## Risks

- **How the Home app draws it can only be judged on the owner's phone.** Unknown until then: whether an already-paired Home picks up the new names by itself, and how the grouped tile words its state.
- **A tap on a status tile** flips it for a moment before it snaps back. If that reads badly, the alternative is to refuse the write with an error; decide after the owner has seen it.
- **"Turn everything on" in the room** (Siri or a scene) would also switch AI Mode on. That was already true with one switch. The daily cap ($0.25, 300 requests) and "off at every restart" still hold.

## How the orchestrator checks

Type-check and all tests in `homekit/`; read the write path of the status rows and the `ConfiguredName` code; restart the frame once both builders are done; confirm from `./frame status` that the service is running and still paired; then the owner looks at the Home app.
