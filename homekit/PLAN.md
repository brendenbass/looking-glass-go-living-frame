# Plan: the frame in Apple Home

Written 2026-11-27 by the orchestrator (Fable 5.2), before any builder starts. Second version, the same day, rewritten after the owner said what they want. Builders: read all of this, then the files named in your brief. If something here turns out to be wrong, say so in your report; do not quietly do something else.

## What the owner asked for (their words, 2026-11-27)

First: "Perhaps to allow for easy control of the cat while my laptop is closed, you could plan and create some sort of homekit accessory control for it that I could connect to my apple home?"

Then, after seeing a longer list of switches from the orchestrator: "it should show a status, either like active or like available, not available, basically. And then it should have a no AI mode, which is the default mode. And then I can click a button [...] in Apple Home, and then it should be able to go into AI mode. And then perhaps it could also show status for camera input, mic input, those kinds of things. But just kind of basic stuff. I don't want to have any switches to make it go to sleep. I would like it to do its own like routine, pretty much. Obviously, depending on what time of day and all that kind of stuff. But then I just want to be able to turn AI mode on or AI mode off."

So: **one control (AI mode) and a few statuses.** No sleep switch, no action buttons, no power or brightness, no camera switch. The cat keeps its own routine. Do not add controls beyond this list.

## What the owner gets in the Home app

One accessory, "Living Frame", shown as one tile. It holds:

| Name in Home | HomeKit type | Meaning |
|---|---|---|
| AI Mode | Switch (the tile's main control) | Off, the default: the cat runs on its built-in rules and its daily routine; nothing is sent to any AI service and nothing costs money. On: the director also uses the paid model, inside the existing daily limits. |
| Hologram | Sensor (read only) | Detected: the picture is showing on the Go right now. Not detected: the frame's programs are running but the hologram is not showing. |
| Camera Input | Sensor (read only) | Detected: picture is arriving from the camera and being read. |
| Microphone Input | Sensor (read only) | Detected: sound is arriving and being read. |

How the owner's three states map:
- **Not available:** the Home app shows "No Response" by itself whenever the Mac is off, asleep, off the network, or the frame's programs are not running.
- **Available:** the tile responds, and Hologram reads "not detected".
- **Active:** Hologram reads "detected".

Honest limit: Apple fixes the words each tile type shows. A read-only status has to borrow a sensor type, so the Home app will say something like "occupancy detected" rather than "active". Start with occupancy sensors (they can also send a phone notification when a status drops, if the owner switches that on in Home). The sensor type is one entry per row in a table in the code, so it can be changed to the "open / closed" kind after the owner has seen it on their phone.

## The decisions in this plan

1. **AI mode is off every time the director starts.** The owner said no-AI is the default, and confirmed this rule on 2026-11-27 when asked ("Yes, reset to off"). So a restart, a crash or a power cut can never leave paid use switched on by accident. Do not persist the setting.
2. **AI mode on means the same thing the director's "live" mode means today**, with the same limits (300 requests and $0.25 a day, in `director/README.md`). At the measured $0.0004 or so a beat, the daily cap is the most a day can cost.
3. **The switch shows the owner's setting.** If the daily limit is reached the switch stays on and the cat carries on by its rules until the next day; the director's own status says why. If AI mode cannot be used at all (no key in `director/.env.local`), switching it on fails and the switch falls back to off.
4. **No message-version bump.** The additions are additive and the page's validator already ignores fields it does not know (`living-frame/src/director/validate.ts`, line 4). If a builder finds a reason a bump is needed, stop and report.

## Pieces, and who owns which files

One builder (C), after the launcher and the page work are reviewed, in this order. A short library trial runs first and may run earlier (it touches only `homekit/`).

```
Home app  <--HomeKit, home network-->  homekit service --WebSocket, this Mac--> director   (AI mode)
                                                       --HTTP, this Mac------->  launcher   (hologram, camera, microphone status)
```

Only the HomeKit service listens on the home network, and only on its HomeKit port. The director and the launcher stay on 127.0.0.1.

Files: `homekit/**` (new, except this file), `director/**`, `shared/protocol.ts`, the launcher addition in `kiosk/**`, and one small status label in `living-frame/**`.

## Step 0: trial of the library

- The library is `hap-nodejs` 0.14.3 (Apache-2.0, github.com/homebridge/HAP-NodeJS, the core of Homebridge). Its package says Node 18, 20, 22 or 24. This Mac has only Node 26.3. That is the biggest unknown in this plan.
- Trial: in `homekit/`, a `package.json` with `hap-nodejs` pinned to exactly `0.14.3`, installed with `npm install --ignore-scripts`. A throwaway script publishes one accessory with a switch and an occupancy sensor. Pass means: it starts on Node 26 without errors or deprecation failures, it is advertised on the network (`dns-sd -B _hap._tcp local.` lists it), its port answers, and it shuts down cleanly. Pairing cannot be tried by a builder; only the owner's phone can.
- If it fails on Node 26: stop and report. Do not install another Node or another library. The fallbacks to weigh then are a Matter bridge (Apple Home accepts Matter accessories) or a second Node version; the orchestrator asks the owner.
- macOS may show "allow incoming connections" or a local-network question the first time. A builder cannot answer it. Report exactly what appeared and whether advertising worked anyway.

### Step 0 result: passed (2026-11-27)

A builder ran the trial; the orchestrator re-checked the pin, the import on Node 26.3 and that nothing was left running. Details and the installed package list are in `homekit/HANDOFF.md`. In short: `hap-nodejs` 0.14.3 installs on Node 26 with an engine warning only, runs with no errors, is advertised and withdrawn correctly, answers on its port, and the cryptography pairing relies on passes when run by hand. Not tested, because only the owner's phone can: pairing itself, and whether another device on the Wi-Fi can reach it.

What the trial taught, which the later steps must follow:
- **Storage:** set the library's storage path before the first publish, or it writes to `./persist` in the working directory. Its file holds the setup code in plain text and the signing secret, and the library creates it readable by others. Make the directory 0700 and the files 0600 yourself.
- **Shutdown:** call `unpublish()`. Never `destroy()`: it deletes the pairing data.
- **Name:** set `addIdentifyingMaterial: false`, or the library adds four characters to "Living Frame".
- **Advertiser:** set `advertiser: "ciao"` explicitly.
- **Types:** the library's enums are ambient `const enum`s, which the project's strict type-check rejects as values. Use typed numbers and string event names (examples in `homekit/HANDOFF.md`). The "no response" error path was not exercised in the trial; test it.
- **The accessory id is not a secret.** HomeKit broadcasts it to the home network by design. The secrets are the setup code and the pairing keys. Still keep the id out of chat and reports; there is no need for it there.
- **Dev tools:** `typescript`, `@types/node` and `vitest` may be added to `homekit/` as devDependencies, pinned to the exact versions `director/package.json` uses, for type-checking and tests. `hap-nodejs` stays the only runtime dependency.
- The Mac's firewall is off, so no "incoming connections" question comes from it. Whether macOS asks about local-network access when the service runs under the launcher or a login item is not known.

## Step 1: the director learns to switch AI mode while running

Today the mode is fixed when the director starts: `npm start` is mock (free, no network), `npm run start:live` is live (paid). `director.ts` already has a "model off" state (`modelAvailability()`, `modelDisabledReason`).

- A new way to start, for example `npm run start:frame`: **AI-ready, AI off.** It loads the key the way live mode does (never logging it), but makes **no request of any kind to the model service while AI mode is off, including at start**. If there is no key it still starts, AI mode simply cannot be switched on.
- Additions to `shared/protocol.ts` (exact):

```ts
/** What a local tool (the HomeKit service) may ask of the director. */
export type DirectorCommand = { type: "ai"; on: boolean };

// added to WireMessage:
//   | { kind: "command"; command: DirectorCommand }   tool -> director

// added to DirectorStatus (both optional, so older readers are unaffected):
//   /** The owner's AI mode setting. Absent means false. */
//   aiMode?: boolean;
//   /** Whether AI mode can be switched on at all (a key is present and the director was started AI-ready). */
//   aiAvailable?: boolean;
```

- Rules:
  - `command` is accepted only from a connection whose `hello` said `role: "tool"`. From anyone else: an `error` with a new code, nothing done.
  - Validated as strictly as events. Nothing in a command is free text; nothing from Apple Home can reach a prompt.
  - `ai: true` when `aiAvailable` is false: an `error` saying why, nothing changes.
  - `ai: false` takes effect at once: no new model request starts. One already in flight may finish or be dropped; its result must not restart anything.
  - Every change is followed by a `status` broadcast, which is how the HomeKit service learns the truth.
  - AI mode is off at every start (decision 1). It is not written to disk.
  - With AI mode on, everything behaves exactly as live mode does today, spending limits included. With it off, exactly as mock mode does today (same rule beats, same roaming, same daily routine), except that beats are marked as the project's convention requires for rule-made beats.
  - `npm start` (mock) and `npm run start:live` keep working unchanged.
- Tests (with the model client faked; **no test may make a real request**): no model request while off, including at start and during an hour of simulated events; on then off stops requests at once; a non-tool role is refused; switching on without a key is refused with a plain reason; `status` carries `aiMode` and `aiAvailable`; the daily limits still hold while on; the existing 182 tests stay green.
- `director/README.md`: the Modes table gains the new start, in plain words, with what can and cannot cost money.

## Step 2: the HomeKit service (`homekit/`)

- Node, TypeScript run directly (as the director does). One dependency: `hap-nodejs` at exactly 0.14.3. Node's built-in `WebSocket` and `fetch`, so nothing else.
- **AI Mode** comes from the director: connect to `ws://127.0.0.1:8787` as `role: "tool"`, reconnect forever with backoff, read `status`. A write from Home sends `command`, and reports success only when the next `status` shows the new `aiMode` (short timeout); otherwise it reports an error so Home puts the switch back.
- **Hologram, Camera Input, Microphone Input** come from the launcher: read `GET http://localhost:5180/kiosk/status` every few seconds (the page's heartbeat is in there: `hologram`, `window.pixelExact`, `camera`, `mic`). Hologram is "detected" only when the heartbeat is fresh, `hologram` is `"active"` and the window is pixel exact. Camera and Microphone are "detected" only when their state is `"running"` and the heartbeat is fresh.
- Home must never show something untrue. While the director link is down, AI Mode answers with HomeKit's "no response" error. While the launcher cannot be read or the heartbeat is stale, the three sensors report not detected and set their fault flag.
- One table in the code drives the rows above (name, HomeKit type, where the value comes from), so a row or a sensor type is a one-line change.
- Identity made once, at first run, and kept: accessory id, setup code (random, 8 digits, avoiding the trivial codes HomeKit forbids), serial. Saved with the library's pairing data in `homekit/.persist/` (directory 0700, files 0600; see the Step 0 result for why you must set that yourself). **The setup code and the pairing keys are secrets.** Never log them, never copy them into a handoff, a report, a backup or a chat message. The setup code is shown only by an explicit owner command (step 3).
- A fixed HomeKit port, so a firewall choice sticks.
- Tests: the table against a fake director and a fake launcher; confirm-before-success; "no response" and fault flags when a link is down or the heartbeat is stale; identity made once and reused; nothing secret in the log output.

## Step 3: the launcher (`kiosk/`) and the page label

- The launcher starts the director the new way (AI-ready, AI off) instead of mock, and drops its `--live` flag: AI mode is now switched from Home, not at start. `./frame status` says whether AI mode is on and whether it is available.
- `homekit` joins the supervised services (after the director; restarted if it stops; skipped with a plain note when `homekit/node_modules` is missing).
- `./frame homekit` shows: paired or not, and, when not yet paired, the setup code and the steps for the Home app. `./frame homekit reset` forgets all pairings after asking "are you sure".
- `kiosk/README.md` gains a HomeKit section in plain words, including what AI mode costs.
- Page: the director status label reads "AI off" or "AI on" from `aiMode` when the field is present. Nothing else in the page changes.

## Safety while building (added 2026-11-27, before the build started)

- **Never run the new AI-ready start against the real `director/.env.local` while building.** Give the director a way to read its settings from another file (an `--env-file <path>` option is enough) and, for every manual run, point it at a scratch file holding a made-up key, on a port other than 8787. A mistake in new code then cannot spend money.
- **AI mode on is exercised only inside tests, against a fake model client.** Never switch it on in a manual run, even with a made-up key: that would still send a request to the model service.
- Do not add any setting that could send the real key to a different host. A test-only way to swap the model client in code is fine.
- Manual runs of the HomeKit service use a scratch folder for its pairing data and a test name ("Living Frame Test"), are short, and are stopped afterwards. The real `homekit/.persist/` is first created by the owner's own first start.
- The owner's director on 8787 (started from the Claude app, mock mode) and the owner's frame, if they have started it, are not to be stopped. If a running frame blocks a test, test another way and say so.
- The first real start in the new mode, with the real key present and AI mode off, is done by the orchestrator after reading the code path that guards requests.

## What only the owner can do

- Add it in the Home app (Add Accessory, More options, choose "Living Frame", accept "uncertified accessory", type the code from `./frame homekit`), with the phone on the same Wi-Fi as the Mac.
- Answer any macOS question about incoming connections or the local network, once, with the lid open.
- Switch AI mode on for the first time. Nobody else spends their money: builders and the orchestrator test AI mode only against a fake model.
- Say whether the sensor wording reads well enough.
- Remote use and automations need a home hub (Apple TV or HomePod). Without one the tile still works at home.

## Risks

- **Node 26 against a library that lists up to Node 24.** Step 0 settles it before real work.
- **AI mode spends real money.** Off at every start; switched only by the owner; the existing daily limits apply; a test proves nothing is requested while it is off.
- **A HomeKit service is reachable from the home network.** It accepts only paired controllers (HomeKit's own pairing and encryption), its only command is AI on or off, and the director refuses commands from anything but a local tool connection.
- **Home showing stale state.** Confirm-before-success, "no response", and fault flags.
- **Wording:** Apple's fixed sensor words may read oddly. One line per row to change.

## How the orchestrator will check it

1. All suites, type-checks and the page build, re-run by the orchestrator, not taken from reports.
2. Read the diff of the protocol, the director's switch and the "no request while off" test.
3. Run it for real: `./frame start`, then a small tool-role script reads the director's status and confirms AI mode is off and whether it is available. Switching it on is checked only against the fake model in tests; with the owner's real key the orchestrator does not switch it on.
4. `dns-sd` shows the accessory advertised; `./frame status` shows the service up.
5. Then the owner pairs it and tries it. Nothing counts as working in Apple Home until they have.

## Later, not now

The owner, 2026-11-27: "Perhaps we let the cat control the home lights, and like it pulls out a magic wand and something sparkles, and then the whole like light splash or something in the house. That's something to remember, put it somewhere, but not right now."

Orchestrator's note on how it could work, not checked: a HomeKit accessory cannot command other accessories. The cat's spell would show up in Home as a trigger (a button-press event), and a Home automation the owner makes would answer it with a light scene. Automations need a home hub. A "someone is at the frame" sensor for automations was also offered and not asked for; it belongs with this idea.
