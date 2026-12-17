# Handoff: the HomeKit service (`homekit/`)

Written 2026-11-27 by builder C (Opus 5.5), from `homekit/PLAN.md` Steps 1 to 3. Replaces the Step 0 trial handoff; the trial's lessons that still matter are kept below. Owner's guide: `homekit/README.md`.

## 2026-11-28, 12:21 EST | Lively: the activity level in Apple Home (PLAN-activity.md part 4, builder C)

Built by builder C (Opus 5.5) to the orchestrator's follow-up (review point 5 of `PLAN-activity.md`). Same accessory, no new pairing. Takes effect when the frame next starts; the running HomeKit service (pid 93340) was not touched or restarted. Nothing committed.

- **`src/rows.ts`:** new kind `level`, at most one (`checkRows` still requires exactly one `switch`, AI Mode, and now refuses a second level). New row `{ id: "lively", name: "Lively", kind: "level", shownAs: LIVELY_SHOWN_AS, source: { from: "director", field: "activity" } }`, second in the table. **The fallback constant:** `LIVELY_SHOWN_AS` = `"slider"` (default) or `"switch"`.
- **`src/accessory.ts`:** slider = `Service.Fan` (subtype `lively`, ConfiguredName "Lively", not primary) with `On` and `RotationSpeed` (`setProps({ minValue: 0, maxValue: 100, minStep: 50 })`); switch = `Service.Switch` (subtype `lively`). `LEVEL_SPEED` { low 0, moderate 50, high 100 } and `levelFromSpeed` (nearest place, halfway up: below 25 low, below 75 moderate, else high). Reads: the director's `activity` (moderate when it reports none); link down: -70402. Writes, slider: `On` false = low; `On` true from low = moderate, while on = unchanged; `RotationSpeed` = the nearest place. Writes, switch: on = high; off = moderate (low left as low, since it already reads off). Every write goes through `setActivity` and succeeds only on the director's confirming status; down, timeout or "unsupported" (an older director) = -70402, a director refusal = -70412. After every write (success or not) the confirmed level is pushed with `updateValue` on the next tick, because the library stores the raw written value (70) after the handler returns; so 70 shows 50 a moment later on every controller. `applyDirector` pushes On and the slider too, so `./frame activity` from Terminal moves the tile. `values().activity` and the state file's `director.activity` are additions.
- **`src/directorLink.ts`:** `DirectorView.activity?` (absent = not reported). `setActivity(level)`, built on one shared `request()` with `setAiMode`, so this morning's fix holds for both: every request is sent in order, each resolves on the status that shows its value, and the "already there" shortcut is taken only when no request of the same kind is waiting. Waiters are tagged `ai` / `activity`; `ai_unavailable` fails only AI waiters, the other refusals every waiter. New failure reason `unsupported` (no `activity` in the status: nothing is sent).
- **`src/main.ts`, `src/state.ts`, `package.json`:** wording; `director.activity` in `state.json`.
- **`kiosk/`:** "no link to the director (AI Mode and Lively show No Response)" in `lib/status.mjs` and `lib/ready.mjs`; the Activity line now says "Change it with Lively in the Home app or ./frame activity …"; `README.md` names Lively.

**Adding a service to the paired accessory (hap-nodejs 0.14.3, read in its code and tested with its own classes).** At `publish()` the library describes the accessory without values (services, characteristics, their types, perms and props such as `minStep`), hashes it, and if the hash differs from the one stored in `AccessoryInfo` it adds one to the configuration number (`c#` in the advertisement) and saves; pairings are not touched. Paired controllers see the new `c#` and read the accessory again. Instance ids come from the `IdentifierCache`, keyed by (service type, subtype, characteristic type), and a new key takes the next free id: every existing service and characteristic keeps its id (so scenes and automations on AI Mode keep working) and the fan gets new ones above them. Switching to the switch fallback is another configuration (+1 again; the `lively` switch gets new ids, as its service type differs). `validateAccessory` checks only the information service. Covered by `test/lively.test.ts` ("adding Lively to the paired accessory").

**Tests.** `npm run typecheck` clean; `npm test` 74 pass (54 before). New `test/lively.test.ts` (19): the fan and its props; a warning-free build and controller description for both presentations (the description says Fan `40` with Rotation Speed `29`, `minStep 50`); reads at each place; writes 0, 50, 100; off; on from off; on from off together with 100 (the speed wins); 70 snaps to 50 and is pushed back (change events `write 70`, then `update 50`), 80 to 100, 20 to off; the director's status moving the tile; an unreachable director; an older director (moderate shown, write -70402, nothing sent); timeout and refusal; the switch presentation; through the real `DirectorLink` with a fake socket: two quick opposite writes (100 then 0) sent in order, both resolve, tile ends off; the shortcut; `unsupported`; refusal kinds; down; and the configuration number. `test/integration.test.ts` +1 against the real director code (reads moderate, 100 sets high, 70 moderate, off low, `activity.json` written, AI mode untouched, a change from the director's side moves the tile). Three existing assertions changed on purpose for the new table: `log.test.ts` "the owner's list" (Lively added) and the refusals test (a second level refused), `accessory.test.ts` service count and ConfiguredName list. `test/helpers.ts` `fakeAi` gained `setActivity` and reports `activity: "moderate"` unless told otherwise.

**Live check, scratch only (12:20).** A mock director on 8797 with its scratch data folder (level high), and this service with `HOMEKIT_PERSIST_DIR=<scratch>/hk HOMEKIT_NAME="Living Frame Test" HOMEKIT_PORT=51836 HOMEKIT_DIRECTOR_PORT=8797 HOMEKIT_LAUNCHER_PORT=5197` (a new made-up identity; nothing paired; the setup code never printed). It published and advertised with no library warning; the log said "director link up: … activity level high"; `state.json` had `director.activity: "high"`, `values.activity: "high"`. `./frame activity low --director-port 8797` and `state.json` followed to low. Stopping the director gave "AI Mode and Lively answer No Response". Both stopped by their recorded pids ("stopped (no longer advertised)"); 8797 and 51836 free. "Living Frame Test" was advertised on the home network, unpaired, for about 37 s.

**Only the owner's Home app can show:** how Home lays out a fan tile beside the four switches (and in the grouped "Living Frame" tile); whether the slider shows three stops or a smooth bar that jumps back; what the fan's icon and wording look like (Home calls it a fan); whether Siri accepts "set Lively to 50 percent" for a fan named Lively; and whether the paired phones pick up the new service by themselves after the restart (the configuration number says they should). If the slider sits badly: set `LIVELY_SHOWN_AS = "switch"` in `src/rows.ts` and restart the frame.

## 2026-11-28, 10:25 EST | Off must mean off (review finding 10, `kiosk/PLAN-review-fixes.md`)

Builder: Opus 5.5. `src/directorLink.ts` `setAiMode`: the shortcut "already in that state, done at once" is now taken only when no other request is waiting for its confirmation. Before, with Off confirmed and an On sent but not yet confirmed, an Off answered "done" without sending anything, and AI ended on. Now every request is sent, in the order it came, each call resolves when a status shows its value, and the Home tile follows the director's statuses (`applyDirector`), so it ends on the state the director confirms.

- Tests: `test/directorLink.test.ts` +2 (On then Off before the first confirmation: both sent in order, both resolve, ends off; Off then On while on: ends on). Both failed on the old code (only the first command was sent). `npm run typecheck` clean; `npm test` 54 pass (52 before).
- Takes effect at the frame's next start; the running HomeKit service was not restarted.
- Unchanged, noted for later: a director refusal still fails every waiting request at once (`failWaiters`), so with two requests in flight a refusal of the first also rejects the second, though the director still receives it. And a status that already shows a waiting request's value resolves it, even if the director sent that status before handling the request; the request has still been sent, so the final state is right.

## 2026-11-27, late evening: statuses as tiles (`homekit/PLAN-tiles.md`)

After pairing, the owner found the three statuses only under the accessory's settings, and the AI switch called "Switch". Changed (builder, Opus 5.5):

- New row kind `status` in `src/rows.ts`: a `Service.Switch` (subtype = row id) whose `On` reads `readings.ok && reading`. A write from Home succeeds, changes nothing, logs `Home tried to switch "<name>"; it is a status and cannot be switched`, and `TIMING.statusSnapBackMs` (300 ms) later pushes the true value with `updateValue`. No StatusFault and no "No Response" on a status. The three statuses use it; the sensor kinds still build (one-line change per row to go back).
- Every row's service gets `ConfiguredName` = row name (declared with `addOptionalCharacteristic` first, so the library prints no "not in required or optional" warning). A write to it from Home is accepted in memory and logged (`Home renamed ...`); it is not stored, so the table's name is offered again after a restart.
- Names: "Camera Input" -> "Camera", "Microphone Input" -> "Microphone". Ids unchanged. The AI switch's write path is untouched.
- The state file keeps its shape: `values.sensors[id] = { name, active, fault }` for each status (`fault` = `!readings.ok`).
- Library facts checked in hap-nodejs 0.14.3's code: (1) a controller read refreshes the stored value through `onGet`, so a read during the 300 ms already answers the truth; (2) `updateValue` with no originator is sent to every connection that registered for events, the writer included, batched up to 250 ms, and only if the value changed; (3) `publish()` hashes the accessory's description without values and raises the configuration number (`c#` in the advertisement) by one when the hash differs; pairings are not touched. Ids are cached per (service type, subtype, characteristic type): AI Mode's `On` keeps its id, the three status switches get new ids. A name change alone does not move the number. (3) is also covered by a test that runs the same library calls in memory (`test/accessory.test.ts`, last block; it imports `IdentifierCache` from `hap-nodejs/dist/lib/model/IdentifierCache.js`, which the package's index does not export).
- Not proven: how the Home app on the owner's phone draws any of this, whether it picks up the new names by itself, whether it re-reads the accessory after the number goes up, and what it does with a rename after a restart. Only the owner's phone can show that.
- `kiosk/README.md` (line about the three statuses) and `kiosk/lib/status.mjs` ("the three sensors show a fault") still use the old words; not changed here (another builder owns `kiosk/`).

## What it is

One HomeKit accessory, "Living Frame" (category Switch), published with `hap-nodejs` 0.14.3 on Node 26.3:

| Row (service) | HomeKit type | Value from |
|---|---|---|
| AI Mode | Switch, primary service | the director's `status.aiMode`, over its WebSocket as `role: "tool"` |
| Hologram | Switch, read-only in effect (kind `status`) | launcher `GET /kiosk/status`: fresh heartbeat, `hologram === "active"` and `window.pixelExact === true` |
| Camera | Switch, read-only in effect (kind `status`) | fresh heartbeat and `camera === "running"` |
| Microphone | Switch, read-only in effect (kind `status`) | fresh heartbeat and `mic === "running"` |

Every service also carries `ConfiguredName`. The table is `src/rows.ts` (`ROWS`); a row, a name or a kind (`status`, or the sensors `occupancy`, `contact`, `motion`) is a one-line change there. Keep each row's `id` fixed once paired (it is the service subtype Home uses).

```
Home app <--HomeKit, home network--> homekit (port 51826) --ws://127.0.0.1:8787 (tool)--> director
                                                         --http://127.0.0.1:5180/kiosk/status--> launcher
```

## Files

| Path | What |
|---|---|
| `src/main.ts` | entry: umask 077, reset marker, identity, storage path, accessory, links, publish, SIGTERM -> unpublish |
| `src/rows.ts` | THE table, and `checkRows` |
| `src/accessory.ts` | `FrameAccessory`: builds the accessory from the table, the onGet/onSet handlers, confirm-before-success, the statuses' snap-back, ConfiguredName, sensor fault flags |
| `src/directorLink.ts` | `DirectorLink`: WebSocket client, hello as tool, reconnect forever (1, 2, 5, 10, 30 s), `setAiMode` that resolves only on a confirming status |
| `src/launcherPoll.ts` | `readingsFromStatus` (pure) and `LauncherPoll` (every 3 s, 2 s timeout, stale after 20 s) |
| `src/identity.ts` | identity made once (accessory id, setup code, serial), 0700/0600, reset marker |
| `src/state.ts` | `state.json` in the pairing folder (no secrets) for `./frame homekit` and `./frame status` |
| `src/log.ts` | redacting logger (setup codes, MAC ids, 12-hex ids, long hex, setup URIs) |
| `src/config.ts` | settings from env; the director and launcher are only ever reached on 127.0.0.1 |
| `test/*.test.ts` | 52 tests (vitest), including an integration test against the real director code |
| `trial/` | the Step 0 throwaway scripts; not used, not type-checked. Delete when you like (my delete was refused by the permission system). |

Settings (the launcher sets them): `HOMEKIT_PORT` (51826), `HOMEKIT_NAME` ("Living Frame"), `HOMEKIT_PERSIST_DIR` (`homekit/.persist`), `HOMEKIT_DIRECTOR_PORT` (8787), `HOMEKIT_LAUNCHER_PORT` (5180).

## Behaviour that matters

- **Never untrue.** Director link down: AI Mode reads and writes answer `-70402` (SERVICE_COMMUNICATION_FAILURE, Home shows "No Response"). Launcher unreadable or heartbeat older than 20 s: all three statuses read off (with the sensor kinds: "not detected" with `StatusFault = 1`).
- **Confirm before success.** A write from Home sends `{kind:"command",command:{type:"ai",on}}` and resolves only when a later `status` shows that `aiMode` (2.5 s timeout, under hap-nodejs's 3 s slow-write warning). Timeout or lost link: `-70402`. A refusal (director `ai_unavailable`, or the last status said `aiAvailable: false`): `-70412` (NOT_ALLOWED_IN_CURRENT_STATE). After a failure the switch is pushed back to the true value. A request for the current state succeeds at once without a command.
- The director tells the truth about availability: `aiAvailable` false without a key, in mock mode (field absent) and in live mode (`aiMode: true, aiAvailable: false`). An older director without the fields reads as off and not available.
- Only the HomeKit port (TCP *:51826, dual stack) and mDNS (UDP 5353, which advertising needs) face the network. Measured with `lsof` in the test run below.

## Lessons from the Step 0 trial that still apply

- `hap-nodejs` 0.14.3 lists Node 18 to 24; on 26.3 it installs with only npm's EBADENGINE warning and runs cleanly. `@homebridge/ciao` needs Node >= 22.
- **Storage:** `HAPStorage.setCustomStoragePath()` before the first publish (else `./persist` in the working directory). The library's `AccessoryInfo.<id>.json` holds the setup code in plain text and the signing secret, and it writes with the default umask. The service sets `process.umask(0o077)` first thing and runs `securePersistDir` (dir 0700, files 0600) at start, after publish, on pair/unpair and at stop. The library storage is the `hap/` subfolder: node-persist loads every file in its folder, so our own `identity.json` and `state.json` must not share it.
- **Shutdown:** `unpublish()`, never `destroy()` (it deletes the pairing data).
- **Name:** `addIdentifyingMaterial: false`. **Advertiser:** `"ciao"` explicitly (keeps the id out of the hostname).
- **Types:** the library's enums are ambient `const enum`s that `tsc` with this project's settings refuses as values: typed numbers (`8 as Categories`, `-70402 as HAPStatus`, `"ciao" as MDNSAdvertiser`) and string event names. The "no response" throw path is now tested through `handleGetRequest`/`handleSetRequest` (they reject with the status number).
- The accessory id is broadcast in the TXT record by design; it is still kept out of logs (the library prints it with `console.warn` when an event notification fails, so `console.*` is routed through the redacting logger).

## Tests and checks

- `npm test` in `homekit/`: 52 pass (43 before the tiles change). `npm run typecheck`: clean (TypeScript 6.0.3, strict, same settings as the director).
- Dev dependencies added on 2026-11-27 with `npm install --ignore-scripts`: `typescript` 6.0.3, `@types/node` 26.6.6, `vitest` 5.1.0 (exactly the director's pins; 39 packages with their dependencies). `hap-nodejs` stays the only runtime dependency. The only package in the tree with an install script is `fsevents` (an optional vitest dependency), skipped.
- `test/integration.test.ts` imports the director's own `createApp` (`../../director/src/app.ts`, resolving `ws` from `director/node_modules`) with a made-up key and a fetch that refuses everything; AI mode is switched on and off there with no event sent, so no model request can happen. `test/setup.ts` also blocks any fetch to a host other than 127.0.0.1.

## The real run (2026-11-27, 17:39 to 17:42), a separate test instance

Started through the launcher as a second, separate frame (see `kiosk/HANDOFF.md`, "A second instance for tests"): page server 5190, director 8797 with a scratch settings file holding a made-up key and its own data folder, HomeKit "Living Frame Test" on 51836 with a scratch pairing folder, no camera, no Chrome. Every child also had `NODE_USE_ENV_PROXY=1` and `HTTPS_PROXY`/`HTTP_PROXY` pointing at a local trap that records any connection and forwards nothing (`NO_PROXY=127.0.0.1,localhost`). AI mode was never switched on.

- Advertised: `dns-sd -B _hap._tcp local.` listed "Living Frame Test"; `dns-sd -L` gave port 51836, TXT `sf=1` (not paired) `ci=8`.
- Port: `GET /accessories` on 127.0.0.1 and on the LAN address answered HTTP 470 `{"status":-70401}` (pairing required).
- Sockets (`lsof`): homekit TCP *:51836 LISTEN, UDP *:5353, and outgoing 127.0.0.1 connections to 8797 and 5190 only; director 127.0.0.1:8797 only; launcher 127.0.0.1:5190 only.
- AI Mode read off, with "can be switched from Home" (made-up key present); a second run with no key read off, "cannot be switched on".
- Statuses followed heartbeats posted to the test launcher: all detected; then hologram not pixel exact and mic off; then hologram idle and camera stalled; then 25 s with no heartbeat: all not detected with the fault flag.
- Director stopped (SIGTERM to its node): AI Mode answered "no response" at once; the launcher restarted the director 1 s later and AI Mode read off again.
- `./frame homekit` (code masked in my output) and `./frame homekit reset` while running (new identity confirmed; answering "no" changed nothing).
- No setup code or accessory id in any log or in `state.json`; the pairing folder 0700 with every file 0600.
- The trap saw 0 connections over both runs; the director logged no model request.
- Stopped cleanly: "stopped (no longer advertised)", `dns-sd` no longer listed it, no listener left on 5190, 8797, 51836.

## Not tested (only the owner can, or not tried)

- Encrypted sessions and event notifications reaching the Home app, what the Home app actually shows for `-70412` on a refused switch, and how it draws the status tiles and their snap-back. (Pairing with the owner's phone worked on 2026-11-27; the phone showed "Switch" for AI Mode, which is why every service now carries `ConfiguredName`.)
- Whether another device on the Wi-Fi can reach port 51826 (tested only from this Mac, which uses `lo0` for its own address).
- Whether macOS asks a local-network question when the service runs under the launcher or the login item.
- Sleep and wake, network changes, long runs (runs were minutes long).
- The real `homekit/.persist/` now exists and is paired with the owner's Home: never open, copy or change it.
