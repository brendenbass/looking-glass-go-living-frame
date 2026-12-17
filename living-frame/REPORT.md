# living-frame: version 3 and the code-built cat — report (2026-11-26)

(Saved by the orchestrator from the worker's final message: the worker's own write of this file was refused by the harness, so it returned the text instead. The text below is the worker's, unedited. The orchestrator's review notes are in the root `HANDOFF.md`.)

## Results
| | Before | After |
|---|---|---|
| Tests | living-frame 77 | living-frame 55 (7 files), director 155, perception 150; all type-checks and the build pass |
| Draw calls per view (plain view, page stats) | 16 (cat puppet alone, the default) | 7 lights on (shelf 4, example cat 2, contact shadow 1); 6 lights off; 4 with the black backdrop |
| Draw calls per frame at 66 views | 1,056 | 462 |
| Room behind the glass, example cat, 12 actions | — | 0.45 cm (furthest forward is `curl_sleep`, at z = −0.45 cm) |

- **Tests that went:** 37 of the old 77 tested the deleted puppet code and were removed with it.
- **Furthest forward point per action** (z in cm, setback −1.5): idle −1.48, look_around −1.45, acknowledge −1.49, paw_wave −1.34, lean_in −0.58, head_tilt −1.47, startle −1.51, stretch −1.52, curl_sleep −0.45, wake −0.61, hide −0.64, peek −0.71.
- **Lowest point:** 0.08 cm above the board.
- **How it was measured:** on the CPU-skinned mesh, by `test/reach.test.ts` and by `__frame.actions.reach()` in the page.

## What changed
**Added in `living-frame/src`:**
- `cat/entries.ts`: lazy glob over `../character-lab/entries/*/index.ts`.
- `cat/host.ts`: builds the bench `EntryContext` with `makeEntryContext(SEED, canvas)`, places the cat in a holder that is only translated, and steps it either fixed at 1/60 s or stepped. After every update it applies the bench light clamp and moves the contact shadow under `body_1`. It also handles switching.
- `cat/bounds.ts`: CPU bounds of everything the cat draws, plus the 12-action reach sweep.
- `scene/lighting.ts`: the bench's renderer settings and both presets, imported from `character-lab/src/viewer/stage.ts`.
- `behaviour/`: `beatPlayer.ts`, `stage.ts`, `gaze.ts`, `conductor.ts`.
- `director/validate.ts`: replaces `validateBeat.ts`; validates beat, stage, status, error and hello, with no repairs.
- `viewer/senses.ts`: replaces `camera.ts`; camera and microphone share one perception instance.
- Tests: `validate`, `player`, `stage`, `reflexes`, `reach`, plus the helper `fakeCat.ts` (a fake `CharacterInstance`).

**Rewritten:** `main.ts`, `living.ts`, `config.ts`, `contract.ts`, `director/client.ts`, `director/samples.ts`, `scene/shelf.ts`, `scene/bubbles.ts` (now one optional cat bubble), `ui/panel.ts`, `debug.ts`.

**Adapted:** `viewer/reflexes.ts`, `viewer/simulator.ts`, and `vite.config.ts` (allows `../character-lab`, adds `resolve.dedupe: ["three"]` and `worker.format: "es"`).

**Removed:**
- `scene/character.ts`, `placeholders.ts`, `toon.ts`, `face.ts`, `lights.ts`.
- The whole `motion/` folder; nothing else used `spring.ts`.
- `director/beatPlayer.ts`, `forScreen.ts`, `validateBeat.ts`, `viewer/camera.ts`.
- Tests `actions`, `spring`, `beatPlayer`, `validateBeat`.

**Step 13, outside living-frame:**
- Deleted `shared/protocol.ts` and renamed `protocol.v3.ts` to `protocol.ts`; its header comment now says it replaced version 2.
- Pointed `director/src/protocol.ts`, `director/tsconfig.json` and `perception/src/protocol.ts` at the new name.
- Changed one line each in `director/README.md` and `perception/README.md`.

**`__frame` changes:**
- Character arguments are gone: `playAction(action)`, `setMood(mood)`, `playSampleBeat(action?, mood?)`, `say(text?)`.
- `characters` is now `cat`.
- Removed with the puppets: `setWho`, `cycleWho`, `setDepthScale`, `setOutlineWidth`, `setLookMode`, `snapPose`.
- New: `setCat`, `listCats`, `reach`, `setLighting`, `toggleLighting`, `setBubbles`, `applyStage`, `startMicrophone`, `stopMicrophone`, `toggleMicrophone`.

**URL parameters:** added `cat`, `lights`, `mic`, `sway`; removed `who`, `relief*`, `outline`; `charZ` now sets the cat's setback.

## Decisions where you left room
1. **Default lighting is "lights on".** It keeps the current look: shelf pixels are within 1–4 levels of before. The cat gets the bench rig it is judged under. "Lights off" (`/` or `?lights=off`) may suit the dark recess better; the owner should compare both on the Go.
2. **How the shelf takes the cat's light:**
   - The shelf is now Lambert, lit per fragment by the cat's PointLight. Its old baked room light is added as irradiance in "lights on" and turned off in "lights off".
   - It ignores the bench rig. The rig alone would light the back panel 2.4× brighter than the bake and flatten the depth falloff.
   - It is not tone mapped, so its colours stay as they were. The cat is tone mapped (Neutral), as on the bench.
   - The rig is excluded by a checked `onBeforeCompile` edit to three's lights chunk. If that chunk ever changes, the shelf takes every light and logs a warning.
   - Reflectance is doubled and the bake halved. "Lights on" looks identical, and the board now catches the cat's light about as strongly as the bench floor (the old colours were about 4 % reflectance).
3. **Contact shadow:** the bench's values (radius 2.1 cm, opacity 0.45), lights on only, following `body_1`.
4. **Key-light sway kept** (±9° over 73 s around the bench key direction) as the image-retention guard. `?sway=0` gives exactly the bench rig.
5. **Stepped animation is now off by default.** The bench judges cats at 1/60 s and says on-twos stepping reads as pops. M, `?anim=stepped` and `?fps=` (clamped to 2–60) still work; dt never exceeds 0.5 s.
6. **Setback keeps the face-plane meaning:** the front of the cat at rest sits at −1.5 cm.
   - After an entry loads, a hidden second instance plays all 12 actions, spread over several tasks.
   - If any action would come within 0.05 cm of the glass, the cat is moved back just enough and the panel says so.
   - The example cat needed no correction.
7. **Step timing:**
   - Resting actions hold idle 2 s, curl_sleep 3 s, hide 1.2 s. These are the director's own playback estimates, so `beat_done` lands when the director expects it.
   - A one-shot step ends when `currentAction()` leaves the action after reporting it.
   - If the cat never reports the action but is resting again after 0.5 s, the step ends then. This covers wake-first lead-ins and entries that ignore an action.
   - No step lasts more than 10 s.
8. **A beat arriving mid-beat replaces the current one** (as version 2 did); both get `beat_done`. The choice lives in one `ArrivalPolicy` function, and a one-slot queue already exists and is tested, so the `interrupt` flag will be a one-line change.
9. **Reflexes vs beats and sleep:** reflex actions don't interrupt a beat in progress (version 2 behaved the same). While asleep and not woken, the reflex gaze is released too, so the sleeping cat doesn't follow people with its head.
10. **Resting behaviour by energy:** asleep curls up; drowsy, awake and lively idle in the stage's mood. The page adds no fidgets of its own; the director has optional unprompted beats.
11. **Presence follows the camera side only.** With just the microphone on, the overall status is "ok", but the page treats presence as unknown.
12. **`heard` is excluded from test events.** Speech to text is never switched on.
13. **Speech bubbles:** one bubble from the cat's `head` bone, created only from the panel switch.
14. **Panel:**
    - A Cat list (ids only) and a Lights on/off control.
    - A Stage line (energy, mood, reason, source, and "woken" when the waking rule applies).
    - Readouts for placement and room behind the glass, the current beat and the gaze.
    - A Microphone switch and chip.

## Verified in the browser (own tabs, `?directorPort=8788`)
- **Clean load:** no console errors in a fresh tab, one copy of three, and only `_example` fetched. The other two entry ids are listed but never loaded.
- **Both presets:** the cat stands in the box in each. With lights off the board picks up its cyan light, faintly (front-edge floor pixels about rgb 9,12,7), as on the bench, because the example entry asks for only 3.2 cd.
- **Bench comparison:** where the views agree the colours are the same (face 155,176,178 vs 154,176,177; eyes 245,242,211 vs 245,241,208). The remaining differences come from the viewpoint:
  - The scene looks from eye level 54 cm away with a 14° field of view; the bench looks from 8° above with 30°. The lower body is about 7 % darker as a result.
  - The background is the dark recess instead of the bench's lit back panel.
  - The contact shadow is hard to see from eye level.
  - The key light sways.
- **Actions and moods:** all 12 actions and all 5 moods play through `__frame`.
- **Director:**
  - The chip shows mock, hello protocol 3 is accepted, and the stage arrives on connect.
  - A simulated person triggered the acknowledge reflex and gaze, then the director's beat, then `beat_done`.
  - A simulated wave triggered `paw_wave`.
  - `npm --prefix director run sim -- sound clap --port 8788` produced a startle + peek beat that played, then `beat_done`.
- **Stage and waking rule:**
  - Asleep: the cat curls up and the wave reflex is suppressed.
  - A wake beat keeps it awake afterwards; a curl_sleep beat puts it back down.
  - A repeated stage message ends the override, drowsy idles in its mood, and an invalid stage is rejected.
- **Camera stall:** no false "left", the gaze is released, the person isn't greeted again when picked back up, and a real departure sends the cat back to rest.
- **Microphone:**
  - A refused or missing microphone shows its banner and chip while the scene carries on.
  - A synthetic 440 Hz tone standing in for a microphone gave sound level and speaking in `living.sound` and loaded the classifier.
  - Turning it off released everything.
- **Other controls:** cat switching (dispose and recreate), `?cat=bogus` falling back with a banner, bubbles adding one draw call, test chart, stepped mode (12 updates/s vs 61), A/B flip, quilt presets, `exportQuery`.

## Not verified
- **Hardware:** the Go, frame rates and draw calls inside a session, a real camera, a real microphone.
- **XR session:** not entered, because it would open a popup in the shared browser pane. Benchmark and soak were not run; their code is unchanged.
- **Bake-off entries:** entry-a and entry-b were never loaded.

## Problems noticed elsewhere
1. **The scene dev server is still on its old config.**
   - What happens: Vite's 403 page lists only living-frame as allowed, so files outside the module graph aren't served. The classifier Worker (`perception/.../audio-worker.ts`) gets a 403 and runs on the main thread.
   - `vite.resolveConfig` shows the new config is correct. Restart the server.
2. **The page's type-check already failed before this work** (`viewer/camera.ts`, v2 vs v3 types). It's fixed.
3. **Director, sleeping and waking (not changed):**
   - The first arrival does wake the cat.
   - Further arrivals get no beat, and so no `wake`, if they fall within 12 min of the last arrival that got a beat, 2 min of the same person, or 25 s of the last beat. The page then keeps the cat asleep with its reflexes suppressed, as the brief requires.
   - Its "asleep again after 10 quiet minutes" sends neither a stage nor a curl_sleep.
   - Its settle-to-sleep beat on the last departure is also de-duplicated over 12 minutes.
   - Result: a woken cat can stay awake until the next scheduled stage change.
4. **The director's `unsupported_protocol` error text** (`director/src/validateEvent.ts:187`) still names `shared/protocol.v3.ts`. It's a runtime string, not a comment, so it was outside what I may edit.
5. **Port 8787 still runs the old version 2 director,** and the page now rejects its messages. Restart it with the current code.
6. **Perception with only the microphone running** reports overall status "ok" while the camera is off. It's harmless today, and per-sensor status will make it explicit.

## What the owner should try on the hardware
1. Restart the scene server and the 8787 director, then open the page and press L.
2. Compare lights on and off (`/`) on the Go, then set `lighting.preset`.
3. Compare `?cat=entry-a` and `?cat=entry-b`, watching the Placement line for any push-back. Then set `DEFAULT_CAT_ENTRY` to the winner.
4. Check the glow pool from the side views, and the setback (`?charZ=`).
5. Run the camera and microphone checklists, including a late-night `STAGE_SCHEDULE`.
6. Run the preset sweep (K) with the hologram on.
