# Go Frame accessory: builder's handoff

## 01 Dec 2026, 22:12 EST. Built and tested; not installed, not paired, never published

Builder: Claude Opus 5.5, from `PLAN-screen-switch.md` ("The contract between the two parts", "Part 2"), approved by the owner at about 21:55.

### What was built (new files only; no existing file in `homekit/` changed)

`homekit/src/goFrame/`
- `settings.ts`: env settings (`GO_FRAME_NAME`, `_PORT`, `_PERSIST_DIR`, `_HOST`, `_USER`, `_KEY`). Defaults: "Go Frame", port 51827, `~/Library/Application Support/living-frame/go-frame-home/`, `lkg@lkg.local`, `~/.ssh/living_frame_go`. Name, port and folder go through the existing `config.ts` `loadSettings` (the same name, port-range and absolute-path rules; messages renamed to `GO_FRAME_*`). Also refused: a pairing folder inside the repository, a host or user outside a safe charset (nothing that could become an ssh option), a relative key path. Timing: a read every 30 s; 10 s per read; 8 s per switch.
- `goLink.ts`: the two fixed scripts, their strict parsers, the ssh transport (`/usr/bin/ssh -i <key> -o BatchMode=yes -o ConnectTimeout=5 lkg@lkg.local "bash -s"`, script on stdin, a time-out on every call, no ControlMaster option), and `GoLink` (switches run one at a time).
  - Status prints exactly `GOFRAME-STATUS v1` / `FILE off|on|empty|missing|other` / `DPMS On|Off|Standby|Suspend|unknown` / `PLAYER running|stopped|unknown` / `GOFRAME-END`; the parser takes exactly one such block and rejects anything else in it.
  - Switch: the first word goes to a hidden temp file in `/run/user/1000`, then `mv`; then `dpms` is checked every 0.2 s, 21 checks over 4 s. If it never matches, `on` is written back. One result line: `WRITE-OK` (exit 0), `WRITE-NOMATCH … reverted|revert-failed` (exit 5) or `WRITE-FAIL no-runtime-dir|could-not-write` (3, 4).
  - Both scripts are one `{ … }` group with `trap '' HUP PIPE`. The switch script is chosen from a two-entry table; nothing from Home is interpolated.
- `screen.ts`: `ScreenMonitor`. It keeps the last reading: at start, every 30 s, and right after every switch. Home's reads answer from it. `setScreen` succeeds only on `WRITE-OK`. A read that overlaps a switch is dropped, so a stale "On" cannot overwrite a confirmed "Off". Logs: one line per change, per lost or regained contact, and per switch; nothing while all stays the same.
- `accessory.ts`: `GoFrameAccessory`, published alone (not bridged), category Television (31).
  - Television service (primary): `Active` comes from `dpms` (On = active); before the first read, while the Go is unreachable, or while `dpms` is unknown, a read answers "No Response" (`HapStatusError` -70402). A write fails with -70402 unless confirmed, and the tile is then put back to the truth. `ActiveIdentifier` is 1; any other value is refused with -70410. `ConfiguredName` is "Go Frame". `SleepDiscoveryMode` is always discoverable.
  - `RemoteKey` is required by the Television service in hap-nodejs (added automatically); keys are accepted and ignored.
  - One linked InputSource "Show": identifier 1, `ConfiguredName`, `IsConfigured` configured, `CurrentVisibilityState` shown, `InputSourceType` APPLICATION. The inputs come from `goFrameInputs()`, so scenes can be added later.
  - Reuses `HAP_STATUS` from `../accessory.ts` and the same const-enum workaround.
- `main.ts`: the LaunchAgent's entry. The existing pattern: umask 077; the redacting logger with the identity as secrets; `console.*` routed through it; `applyResetIfRequested`, `loadOrCreateIdentity` and `securePersistDir` from `../identity.ts`; publish via ciao; `unpublish` on stop, never `destroy`. It writes a non-secret `state.json` (`kind: "go-frame"`) for `show-code.sh`. It runs only as the entry point (`import.meta.main`).
- `cli.ts`: `status|off|on` through the same `ScreenMonitor`/`GoLink` code. Exit 0 done; 1 unreachable or not confirmed; 2 wrong use or settings.
- `pairing.ts`, `showCode.ts`: what `show-code.sh` prints. The code is printed only when stdout is a terminal, the accessory exists, the library reports 0 pairings and no reset is waiting. Otherwise it says why, or what to do if the helper has not started.

`homekit/test/goFrame/`: `fakeGo.ts` (a pretend Go behind a fake transport), and seven test files.

`homekit/go-frame/`:
- `com.livingframe.go-frame-home.plist`: a template with `__NODE__`, `__HOMEKIT__` and `__LOG__`; KeepAlive and RunAtLoad.
- `install.sh`:
  - checks Node 26 or newer, `node_modules`, the key, and whether port 51827 is free;
  - fills the plist with sed, checks it with `plutil -lint` and for leftover placeholders;
  - `bootout`, then `bootstrap gui/$UID`;
  - creates `~/Library/Logs/living-frame/`.
- `uninstall.sh`: stops it, removes the plist, keeps the pairing and the log.
- `show-code.sh`: runs `showCode.ts`.
- `README.md`: for the owner.

### Results

- `npm test` in `homekit/`: **14 files, 166 tests, all pass** (the existing 7 files with 74 tests, and the new 7 with 92: goLink 33, settings 19, accessory 15, pairing 8, screen 7, cli 7, secrets 3).
- `npm run typecheck`: clean.
- The real switch scripts were run by bash on the Mac against a scratch folder:
  - a confirmed switch, with a stand-in player that follows the file;
  - a switch that is not confirmed: the file reads `on` afterwards, and no temp file is left;
  - the full 4 s wait: measured between 3.8 and 7 s;
  - a missing run folder: refused, nothing written;
  - a script cut in half does nothing;
  - file contents such as `$(touch pwned)` and `*` are not executed.
- Scratch folders are under `homekit/.tmp-test` (removed after each test) and `os.tmpdir()` (for the settings, which refuse a folder inside the repository). The real pairing folder was never created, opened or listed. Nothing was published.
- `bash -n` passes on all three scripts. `plutil -lint` passes on the template and on a filled copy made in the scratchpad (not installed).

### The real read (once, read-only)

22:11:47 EST, `node homekit/src/goFrame/cli.ts status`: `screen on; state file missing (on); player running`, exit 0, 0.63 s in all. So:
- the ssh key, `lkg.local`, `/sys/class/drm/card0-HDMI-A-1/dpms` and `pgrep -x lkg-player` all work on the Go;
- the state file does not exist yet, as expected before patch 0004.

`off` and `on` were **never run** against the Go.

### Not verified

- **How the tile looks and behaves in the Home app:** the TV icon, the input picker with one input, whether iOS offers the Remote (keys are ignored), and the time a tap takes. The "slow" library warning at 3 s may appear in the log on some switches.
- **A real switch on the Go:** it needs patch 0004 (the trial in the plan, step 4). Until then `off` will time out on the Go after 4 s, put `on` back, and answer "No Response".
- **Two HomeKit processes on one Mac**, each with its own ciao advertiser (ports 51826 and 51827): expected to work, not tried.
- `main.ts` was never run (it would advertise). It loads under plain node without starting anything (tested). Its wiring mirrors the existing `src/main.ts`.
- `install.sh`, `uninstall.sh` and `show-code.sh` were never run.

### Open points for the orchestrator

- `config.ts` keeps its port rule and name pattern private. Rather than change it, `settings.ts` calls `loadSettings` with mapped variables (described above). A small export from `config.ts` would be cleaner, but nothing needs it.
- `weather-show/daily/lib/go.mjs` cannot be imported from the type-checked TypeScript (no types, no `allowJs`). So `goLink.ts` has its own small typed `spawnCollect`, modelled on it.
- With KeepAlive, a settings error or a busy port makes launchd restart the helper about every 10 s, with one log line each time. The log has no rotation; in normal use it grows by a few lines a day.
- Two switches sent close together (off, then on at once) run one after the other. If the second waits longer than hap-nodejs' 9 s, Home sees a time-out, but the switch still happens, and the next read shows the truth.
- `LESSONS.md` got two dated entries under "Apple Home and the standalone Go": the 9 s write limit, and the 0.6 s read-only status command.

### Owner's install and pairing (after the trial of patch 0004 passes)

1. In Terminal, from the repository: `bash homekit/go-frame/install.sh`.
2. If macOS asks whether `node` may accept incoming connections: Allow.
3. About ten seconds later: `bash homekit/go-frame/show-code.sh`. Then in the Home app: **+**, **Add Accessory**, **More options...**, **Go Frame**, **Add Anyway**, type the code shown, and pick a room.
4. Check:
   - a tap off darkens the glass, and a tap on brings it back;
   - the log `~/Library/Logs/living-frame/go-frame-home.log` shows `confirmed`;
   - `show-code.sh` now says "Paired: yes".
5. Undo: `bash homekit/go-frame/uninstall.sh` (it keeps the pairing). The README says how to start over with a new code.

## 03 Dec 2026, 11:56 EST. Installed, paired and working

- **Install:** the owner ran `install.sh` at 11:45. The helper started with pid 75265, reached the Go (screen on, file on, player running) and advertised. Started by launchd, `node` needed no Local Network prompt.
- **Pairing:** the owner ran `show-code.sh` and added "Go Frame" in Home; logged "paired with a Home app" at 11:47:55.
  - Right after pairing, Home writes back both names unchanged, logged as "renamed … to …". This is harmless log noise.
- **Use:** a tap off at 11:56:26 was confirmed in 0.4 s, and a tap on at 11:56:30 in 0.2 s. Owner: "It worked". The Go read `dpms` On and file `on` afterwards.
- **Patch 0004** has been permanent on the Go since 11:33, so the tile survives a restart of the Go.

## 15 Dec 2026, 11:36 EST. The player in Home: the Go's playlist as the tile's inputs (built and tested; not on the Go)

Builder: Claude Opus 5.5, from `PLAN-home-player.md` (half 2, "How it works"). Nothing was sent to the Go, nothing published, no pairing folder opened.

### What it does

- **The list:** `media/`'s names (the menu's order: strcasecmp, visible media files) grouped into views (`src/goFrame/views.ts`). Arriving, staying and leaving are one view; `…-projector-up/-down` are not views. The programme's views by id whatever their number: Temperatures, Rain chance, Countdown, Village, Nativity (and "Temperatures swaying" if switched on); others from `held/names.json`, else the file name tidied (`00d-nativity-deep`: "Nativity deep"). Names are made Home-safe (letters, digits, spaces, apostrophes; start and end with a letter or digit; at most 40) and unique, any case; files whose names the contract cannot carry (spaces, quotes) are left out of the list.
- **Inputs:** Play all is the first version's service (`input-show`, identifier 1), renamed from "Show". Each view gets an identifier for good in `go-frame-views.json` beside the pairing folder (on the Go `/var/lib/lkg/config/go-frame-home/go-frame-views.json`), service subtype `input-v<id>`. `DisplayOrder` gives Home the playlist's order. At most 50 inputs.
- **How the list changes on a paired tile, and why (from `node_modules/hap-nodejs/dist/lib/Accessory.js`):** `addService`/`removeService` on a published accessory that is not bridged call `enqueueConfigurationUpdate()`; one second later the layout (values left out) is hashed, and if it changed the configuration number goes up, is saved with the pairing and announced again over Bonjour: that is how controllers learn to read the layout again. A removed service's iids are also purged from the identifier cache. Values, by contrast, are events, sent at once. **So a view that leaves `media/` is hidden (CurrentVisibilityState HIDDEN, IsConfigured NOT_CONFIGURED), not removed**, and shown again in the same place when it comes back (tomorrow's rain chance, a look put up again): no new layout. Only a view never seen before adds a service (one new layout); hidden views are removed, longest gone first, only to stay under the cap. With an older player nothing is added. Shown in `test/goFrame/accessory.test.ts` with the library's own AccessoryInfo: hiding leaves the configuration number alone; a new view raises it once and announces it.
- **The tick:** `lkg-playing` read every second on the Go (a file in memory; `src/goFrame/player.ts`), every 30 s over ssh. A projector clip counts as the view after it. With an older player the tick stays on Play all.
- **Choosing:** a view writes `play <first> <from> <to>` (arriving clip, then its staying clip); Play all writes `all`. The answer waits for the player to remove `lkg-play` and for `lkg-playing` to show it done, up to 2.5 s (hap-nodejs warns at 3 s, answers by itself at 9 s); not done: "No Response" and the tick put back. With the screen off, the existing switch turns it on in parallel. A command left unread is taken back, so a player started later does not act on it.
- **The remote:** right/left and next/previous track: the next or previous view (held), answered at once, quick presses step on from the one just asked; play/pause pauses and resumes; select and the rest do nothing.
- **An older player** (no `lkg-playing`, or one that left a command unread until `lkg-playing` changes): Play all only, choosing it changes nothing, keys do nothing; on and off as before. A vanished `lkg-playing` still counts as the new player for 20 s (a menu restart).
- **Reading cheaply:** each read opens and closes at once; `media/` every 10 s and at once when the player names a file the list does not know; `names.json` only when its size or time changes. Nothing stays open on the data partition. The on/off code is unchanged.
- **cli.ts:** `list | play <name> | all | next | previous | pause | resume` beside `status | off | on`, the same code (ssh scripts from the Mac, plain files on the Go with `GO_FRAME_LINK=local`). It never switches the screen on.
- **Titles (tools):** `look.mjs still|clip --title`, `go.mjs put --title` (one for all files put, or one per file in order) write `held/names.json` with python3 on the Go; every put, aside, back, look and clear keeps only titles of files in `media/`; aside/back carry titles in `held/aside-<label>/.names.json`. Without python3 the command goes on and says so. The daily job never touches the file (`tools/README.md`).
- **The kit:** `on-go/stage.sh` lists the four new sources; a local staging run loads on its own (718 files).

### Tests

- `homekit`: 19 files, **251 tests** (180 before), `tsc` clean. New: `views` 14, `viewIds` 9, `showFiles` 18 (both ways, the scripts run by bash against stand-in folders), `player` 9, accessory 27 (rewritten), cli 14, secrets 4. A stand-in player that obeys the contract: `test/goFrame/standInPlayer.ts`.
- `tools`: **34 tests** (26 before), `titles.test.mjs` 8. The daily job: 108, unchanged.

### Not verified (only the owner's iPhone can show)

- The order Home lists the inputs in (DisplayOrder), and whether hidden entries disappear from the list and the TV's settings.
- Whether a new entry appears at once after the new layout, or only after Home is closed and opened; whether input 1 shows "Play all" or keeps "Show".
- Whether tapping the view already ticked sends anything (to hold the view playing in the round).
- Which remote buttons Control Center offers for this tile.
- Whether Home writes ActiveIdentifier when the TV is switched on from the tile (that would hold a view at every switch-on: watch the log for `view "…" from Home` right after `screen on from Home`).

### Put it on the Go (orchestrator), and back

1. After review and merge: `bash homekit/go-frame/on-go/push.sh` (no password; about 10 s "No Response" while the helper restarts). With today's player the tile shows Play all only, on and off as before; the log says "no lkg-playing … Play all only".
2. The trial player (patch 0006) in the Go's memory layer: `node tools/go.mjs player try <the build>`. Within a second the log says "the player writes lkg-playing" and "Home's list: added …".
3. Check from the Mac: `node homekit/src/goFrame/cli.ts list`, then `play Village`, `next`, `all`. Then the owner's iPhone.
4. **Back:** the player: `node tools/go.mjs player back`, then `ssh -i ~/.ssh/living_frame_go lkg@lkg.local 'rm -f /run/user/1000/lkg-playing /run/user/1000/lkg-play'` (a stale `lkg-playing` would make the list show views until the first unread command). The helper: run `push.sh` from a checkout of the previous `main` (`bc4917b`, with `homekit/node_modules` linked); the old helper ignores `go-frame-views.json` and `names.json` (both may stay or be deleted). Home then reads the old layout (one input "Show").

## 17 Dec 2026, 08:35 EST. Two faults from daily use put right (not on the Go)

Builder: Claude Opus 5.5, at the orchestrator's request after the owner's "This Apple Home update works now". `main` merged first.

1. **The screen flashed at 23:00.** The owner's automation turns the TV off with ActiveIdentifier 1 (*Play all*; it was saved when "Show" was the only input). hap-nodejs starts every write of one request at once, in the request's order (`Accessory.js` `handleSetCharacteristics`), so the choice lit the dark screen before "off" was done. Now (`accessory.ts`):
   - *Play all* never lights the screen; it only unlocks the round.
   - A view is sent to the player at once and Home has its answer as soon as the player has it. If the screen was dark it is lit `SAME_BREATH_MS` (1 s) later, unless Home writes Active within 1 s before or after (either order, one request or two): then Active decides.
   - The 05:30 automation (on, with *Play all*) lights the screen through Active, as before. The remote's next/previous still light a dark screen at once (no scene sends keys).
2. **The same title under a new file name gave two entries.** A view in `media/` now takes, in order (`viewIds.ts` `planInputs`): its own entry; but a hidden entry with the same name (a " 2" added only for uniqueness does not count) and an older identifier wins, and the view's own newer entry is dropped; else a hidden entry of the same name; else a spare place; else a new identifier. **In the views file the record moves to the new key with its identifier** (`file:00-look` becomes `file:00e-countdown-deeper`, id 2); a dropped record's identifier is never given again (`next` only grows). A hidden entry whose name a shown one has takes the name its file gives ("Look").
   - **The file on the Go, as described (ids to 12, `file:00-look` hidden as "Countdown deeper 2", `file:00e-countdown-deeper` id 12):** at the first read after the push, 00e moves into id 2, shown at once as "Countdown deeper"; id 12's service is removed; "Countdown deeper 2" is gone. Tested on that shape.
3. **New views and the iPhone:** hap-nodejs can only announce a new configuration number; Home reads the layout when it chooses to. So three **spare places** are kept hidden (named "Spare N"): a view never seen takes one and is shown at once by events, and a new spare replaces it in the same change, which Home learns before it is needed. Spares are made only while the new player runs and go first under the cap. The first push adds three spares (one new layout).

**Tests:** homekit 262 (251 before): viewIds 13 (the log's order replayed; the Go's file repaired; spares; names), accessory 34 (the Go's file through a restart of the helper; the 23:00 automation replayed through hap-nodejs's own request handler in both orders, one request or two, with *Play all* and with a view; a view tapped in the dark; the 05:30 automation). tools 34. `tsc` clean.

**Put it on the Go:** after merge, `bash homekit/go-frame/on-go/push.sh`; the log should then say `shown at once "Countdown deeper" in the place of the hidden "Countdown deeper 2" (#2)` and `removed "Countdown deeper" (#12); added 3 spare places`. Back: `push.sh` from the previous `main`; the views file stays valid for it (the spares are hidden entries it shows as hidden services).

## 17 Dec 2026, 09:53 EST. Places the phone shows: new views reuse them; the list says which (not on the Go)

Builder: Claude Opus 5.5, at the orchestrator's request: entries added after the first day never showed on the owner's iPhone, spare places included. `main` merged first.

**The dependable way (`viewIds.ts`).** A place is known to the phone if Home has chosen it (any write of that identifier: a tap, or a scene made with it) or it was made on 15 Dec (2 to 11). The record carries `phone` (the time of the first choice, or "made 15 Dec 2026"); a file without the new `marks` field (the Go's) is marked once on load, 2 to 11. A view takes, in order:
1. its own place if the phone knows it (programme views always keep their own, and nobody takes theirs);
2. a hidden known place of the same name;
3. **a hidden test view's known place** (a `file:` entry not in `media/`), oldest identifier first;
4. its own place even if unknown;
5. a hidden place of the same name;
6. a spare;
7. its old identifier again, or a new one.

A view that leaves its own (unknown) place for a known one leaves it behind as a spare, so there is no new layout. **No spares are made any more** (`SPARES = 0`); #15 to #17 stay as a last resort. Hidden names are cleaned: a name ending in " 2", or one a shown view has, becomes the name its file gives, else "Spare N". Tested on the Go's file as the orchestrator described it at 09:35 (#12 to #14 with " 2" names, #15 to #17 spares). Nothing moves; the hidden entries become "Look", "Spare 13" and "Spare 14"; nothing is added.
- A shown view in a place the phone is not known to show is logged as a warning ("… is in a place the phone has not been seen to show").
- `cli.ts list` reads the helper's views file (over ssh: `/var/lib/lkg/config/go-frame-home/go-frame-views.json`, beside the settings; never `pairing/`). It prints each view's place and "yes" or "NOT SEEN", with one line saying not to send the owner to a NOT SEEN entry.

**What is proved, and what is a guess:**
- Proved from hap-nodejs's code:
  - A place added later is sent to Home exactly like a first-day one: the same characteristics in the same order, the same permissions, linked from the TV, in DisplayOrder. Only the numbers and names differ (new test "what hap-nodejs sends").
  - The configuration number is raised, saved, and announced again through ciao (`Advertiser.js` `updateTxt`).
  - HAP has no other message for a changed layout.
  - Hidden/not configured are only values; the service is in `/accessories` either way.
- Proved from the code and the order of events: places 2 to 11 were themselves added about a second after the helper published on 15 Dec at 15:39 (its views file did not exist before then). So adding after publishing is not in itself what fails.
- From the log, as the orchestrator read it: some controller read the layout with #13 (it wrote the name back two seconds after the change), yet the phone's list lacked #12 to #14.
- Guesses, the leading ones:
  - (a) Home on the phone keeps the TV's input list from when it last fully reread the TV. On 15 Dec that was forced by the TV service itself changing (DisplayOrder added, "Show" renamed) with the phone at home at the restart.
  - (b) The phone never rereads the layout after a configuration number change while it keeps its connection, and only the hub did.
  - A place first seen hidden being left out for good does not explain #12, which was added shown.
- New log lines to settle it next time:
  - `a controller read the tile's layout (from <address>): configuration N, inputs …` at every full read;
  - the writer's address on renames;
  - DisplayOrder writes from Home, decoded;
  - `place #N ("…") was chosen in Home (from <address>): the phone shows it` the first time a place is chosen.
  - The phone's address is the one that makes choices while the owner is at home.
- **A test on the phone that takes under a minute** (before or after the push, with a look in a NOT SEEN place, held with `cli.ts play`):
  1. Force-quit Home and reopen it. Long-press Go Frame Direct and open the input list. Is the look there?
  2. If it is, tap it; it is then marked known for good. That means the phone only reads new places when Home starts, and "close and reopen Home" is the remedy.
  3. If it is not, the phone does not take new places at all (guess a). Reuse is then the only way, short of removing and re-adding the tile, which needs a new pairing.
  4. Either way the helper's log shows whether the phone's address read the layout after reopening.

**Tests:** homekit 268 (262 before), tools 34, `tsc` clean, the staged kit loads on its own.

**Push:**
1. After merging, run `bash homekit/go-frame/on-go/push.sh`.
2. The log should say `the views file: places 2, 3, 4, 5, 6, 7, 8, 9, 10, 11 marked as shown on the phone`. A rename of the hidden " 2" entries follows, then nothing new.
3. Then run `node homekit/src/goFrame/cli.ts list`.
4. **Back:** run `push.sh` from the previous `main`. The old helper reads the file, keeps the ids and drops the new fields.
