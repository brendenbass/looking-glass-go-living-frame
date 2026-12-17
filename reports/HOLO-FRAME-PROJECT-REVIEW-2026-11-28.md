# Holo Frame project review

November 28, 2026 · Review of the local project

This is a working record of observations from source, configuration templates, tests and project handoffs. “Code finding” means the behavior follows from the implementation. “Field check” means the answer depends on the Mac, camera, display, room or owner. “Experiment” describes a possible improvement with a way to judge it. Incident and benchmark numbers are identified as historical where used.

## Where I would start

| Priority | Findings | Reason |
|---|---|---|
| 1. Make the lid message trustworthy | 05, 14, 33 | Two independent fixture cases produced a confident “close the lid” verdict with missing or contradictory evidence. The owner acts immediately on that message. |
| 2. Make Off mean Off | 10, then 09 | A reproduced Home command sequence left AI on after Off succeeded. The ledger also needs to keep its limit when two authorized processes use it concurrently. |
| 3. Show whether the cat can actually see and react | 06, 07, 08, 15, 27 | A green indicator or requested cat name can outlive the capability it describes. These failures look like a cat ignoring someone. |
| 4. Protect the working installation | 02, 04, 11, 12, 16, 25 | A failed switch, update or interrupted control command should leave a working frame or a straightforward recovery. |
| 5. Prove the everyday experience on the shelf | 22, 23, 32, 48, 49 | The available evidence does not yet settle which cat reads better on the Go, how smoothly it runs with people nearby, or how the installed picker handles both real pairs. |

For the separate LiteForms app, review credential storage in **37** before using it with valuable provider keys.

## Observations in discovery order

### 01. Keep one authoritative snapshot of what is installed

**Handoff improvement.** The opening of `NEXT-SESSION.md` records that the new input picker passed scratch checks and the installed app was older. Farther down, the previously installed app is described as current, and an earlier list still says the completed comparison video is owed. The chronology is labeled, but someone searching for “installed” or “still owed” can land directly on the obsolete answer. Put a small dated table at the top with separate fields for source, built page, installed app, live run and owner acceptance. Link the historical entries from there. A new maintainer should be able to answer “what happens if I click the Dock icon?” without reconstructing a timeline. Evidence in `NEXT-SESSION.md:3-17,27-44`.

### 02. An interrupted Dock update can remove the working app

**Code finding.** The installer builds and verifies the new app in the destination directory, then removes the existing bundle before renaming the new one into place. If the rename fails or the process dies in that gap, the Dock icon loses its target. Keep the previous managed bundle until replacement succeeds, with recovery on the next install. Exercise the rename-failure case and confirm that one usable signed app remains. Evidence in `kiosk/lib/dockapp.mjs:126-140`.

### 03. The Ember preview script assumes the default port

**Code finding, conditional on a nondefault setup.** The script checks for a listener on port 5180 and separately checks whether the recorded frame is running. Those checks can both succeed for different processes. With the frame on a custom port and an unrelated listener on 5180, the script can stop the frame and then abort. Use the effective configured port and match the listener to the intended instance before stopping it. A two-listener test can verify both processes survive a mismatch. Evidence in `Preview-Ember-2.command:54-69` and `kiosk/frame.mjs:359-366`.

### 04. Losing the launcher control lock can block recovery

**Code finding.** Start, stop, source selection and managed installation share an exclusive PID file. Its normal cleanup runs in a `finally` block. A hard kill between creation and cleanup can leave every later operation reporting another command in progress. Even writing the PID and creating the file are separate steps. Prefer an automatically released OS lock, or design stale-lock recovery around verified process identity and concurrent acquisition. Verify with an isolated instance whose control process terminates during an operation. `kiosk/frame.mjs:139-155`.

### 05. Unknown power can trigger the close-lid chime

**Code finding, high priority.** In Aqara mode a confirmed battery reading blocks lid closure. After the power-reading grace period, an unknown result becomes informational, so an otherwise healthy frame can declare the lid safe to close. The owner could close the laptop precisely when power could not be verified. Keep the hologram available, withhold lid confirmation until AC is established, and have a later known-good reading restore it. Check unknown, battery, and unknown-to-AC transitions with the same healthy display fixture. `kiosk/lib/ready.mjs:225-235,263-275,343-364`.

### 06. A working camera stream can conceal a failed vision model

**Code finding, high priority.** The perception layer catches a pose model or WASM startup failure and can complete initialization with camera inference off. The scene interprets completed initialization as a running camera. The heartbeat distinguishes a stalled stream, but that condition does not cover failed model initialization. A household can see a healthy Camera tile while a person in front of the frame gets no visual reaction. Report fresh video and usable inference independently, surface the model error, and retry it without replacing a healthy stream. One test should inject a model-load rejection and follow the result all the way to the Dock and Home. `perception/src/browser/perception.ts:363-392`, `living-frame/src/viewer/senses.ts:294-314,520-535`, `living-frame/src/kiosk.ts:248-263`, `homekit/src/launcherPoll.ts:35-52`.

### 07. A hidden page can lose its only scheduled camera recovery

**Code finding.** When a reconnect timer fires while the page is hidden, the code drops that timer. The detector normally announces a given stall once. If video remains frozen when the page returns, there may be no new transition to trigger recovery. On return to visibility, reevaluate the current stall and whether a reconnect is due. Extend the existing hidden-page test through the return to visibility and a fresh video frame. `living-frame/src/viewer/senses.ts:544-564`, `perception/src/browser/perception.ts:539-546`, `living-frame/test/networkSenses.test.ts:336`.

### 08. A preview can report the requested cat when a different cat is still visible

**Code finding.** If loading or constructing a recognized entry fails, the previous character can survive while the host records the requested ID. On first load there may be no character to keep. The kiosk heartbeat includes the ID and the surviving instance's state, so a preview check can appear to confirm Ember 2 incorrectly. Expose requested ID, successfully mounted ID and load error separately. Use the approved default on a failed cold start and verify both cold and replacement failures with a deliberately rejected loader. `living-frame/src/cat/host.ts:172-210`, `living-frame/src/kiosk.ts:731`.

### 09. The director's shared spending limit has a concurrent-writer gap

**Code finding, conditional on two processes using the same ledger.** Each reservation and settlement reads a JSON snapshot and renames a process-specific temporary file over it. Renaming prevents a torn file. Two processes can still read the same balance, both reserve the final allowance, and overwrite one another. The code specifically describes a server and benchmark sharing one budget. Serialize the entire balance check and write, or use a transactional store. A two-process fake-provider test with one request left should permit exactly one reservation and retain both processes' settlements correctly. The normal one-director, AI-off startup already limits exposure. `director/src/ledger.ts:84-92,135-155,268-275`, `director/src/modelClient.ts:129-145`.

### 10. Two quick Home commands can leave paid AI on after an off request

**Code finding, timing dependent.** The HomeKit link immediately succeeds when the new request matches the last confirmed state. If an On request is in flight while the last confirmed state is Off, a second Off request can therefore succeed without sending anything. The later On confirmation can become the final state. Serialize or coalesce desired state with pending commands, and confirm the final requested state. Reproduce with a fake link that delays the first acknowledgment and two clients requesting opposite values. The normal switch already waits for a confirmation when the cached state differs. `homekit/src/directorLink.ts:120-150,195-213`.

### 11. Stop can report success before every helper is confirmed gone

**Code finding.** The Dock discards the stop command's exit code and checks launcher state. The launcher can exit while cleanup reports a failure. Some child supervisors also clear the tracked handle after a stop attempt with an unsuccessful result. Retain the verified child identity until shutdown is confirmed and report partial shutdown through the Dock. Test a helper that outlives its parent and preserve the existing ownership safeguards. `kiosk/dock/LivingFrame.js:265-269`, `kiosk/frame.mjs:257-275`, `kiosk/lib/supervisor.mjs:212-221`, `kiosk/lib/chrome.mjs:870-882`.

### 12. The default build modifies the site a running kiosk is serving

**Code finding, conditional on building against the active default site.** The build writes the normal Vite output directory, which is also the launcher's default site. During replacement an already-open page can request an older lazy chunk that has just disappeared. Publish each verified build to its own directory and switch the selected version on a controlled restart, or guard builds that target a live site's directory. Exercise a lazy asset request during a replacement. The Ember scratch preview uses a separate directory. `kiosk/frame.mjs:559-565`, `kiosk/lib/config.mjs:31`, `living-frame/package.json:8`.

### 13. Laptop diagnostics can steer the owner toward an unrelated repair

**Code finding.** Doctor checks the network-camera configuration, network-camera tools and battery power even when the Laptop pair is selected. Open-lid Laptop mode explicitly supports battery operation. Someone following the Dock's diagnostic advice can spend time repairing an unused relay. Base required checks on effective inputs and expose optional checks as such. Try a healthy laptop-only setup on battery with no Aqara configuration. `kiosk/lib/doctor.mjs:85,112-130`, `kiosk/lib/ready.mjs:225-233`, `kiosk/dock/LivingFrame.js:238-248`.


### 14. Dock lid advice trusts the selected pair more than the actual inputs

**Reproduced with the existing status fixture.** I set the selected pair to Aqara, kept its relay healthy, and changed the fresh page heartbeat to report device camera and microphone. Readiness returned `ready`, an OK camera and `canCloseLid: true`. The scene's own controls can change the active inputs. Compare both effective sources with the fresh heartbeat before confirming lid closure. With an older page that cannot report the sources, communicate the uncertainty. Test mismatches in both directions and a mixed-source run. `living-frame/src/ui/panel.ts:250-253`, `living-frame/src/kiosk.ts:727-729`, `kiosk/lib/ready.mjs:152-215`, `kiosk/frame.mjs:308-317`.

### 15. Home can say the hologram is showing while the Dock knows it is covered

**Reproduced with the existing status fixture.** Changing only the launcher's `inFront` flag to false made Dock readiness return `blocked`. Home still computed Hologram as on. The tile promises that the cat is showing, but checks only the page's active and pixel-exact flags. Share an explicit “visible on the Go” predicate across the Dock and Home, with a compatibility decision for older launchers. Keep camera and microphone health independent. `homekit/src/rows.ts:29-37`, `homekit/src/launcherPoll.ts:35-52`, `kiosk/lib/ready.mjs:105-139`.

**Additional fixture results for observations 05 and 10.** For 05, changing only power to unknown returned a problem for the power check and simultaneously returned `ready` and `canCloseLid: true`. For 10, I sent On then Off through the unmodified HomeKit link with an in-memory director. Only On was transmitted, the Off call reported success, and the final confirmed state was On. These probes used synthetic inputs with no hardware, live connections or paid requests.

### 16. A source switch can leave a previously working frame stopped

**Code finding.** The switch validates the arguments and checks for built-in support before stopping. Saving the new preference and starting the replacement happen afterward. A failed preference write or failed new start can strand the owner with a stopped frame. Stage the preference safely and retain the previous source and launch options until the replacement confirms basic readiness. Expose a recovery choice if the original source has also become unavailable. Test both a failed preference write and a failed replacement in an isolated launcher. `kiosk/frame.mjs:326-349`.

### 17. Cold-start offline behavior depends on the browser cache

**Deployment finding.** The installed JavaScript and WASM version agree, but the defaults retrieve WASM and models from external hosts. The owner guide says internet is required once. That describes a warm, preserved profile. A fresh Mac, deleted profile or cache eviction can bring that dependency back. If offline recovery matters, provision pinned local assets with a checked manifest or add an explicit model-availability check and recovery message. Verify a cold, disconnected launch separately from a warm one, including both sound and vision. `perception/src/config.ts:9-45`, `kiosk/README.md:153-156`.

### 18. Sensor startup can hold an unrelated input or its off switch

**Code finding.** A serialized queue spans asynchronous device selection, permission prompts and model startup. A person can leave a permission prompt unanswered. If it stays pending, later microphone or sensor-off work can remain queued behind it. Let an off action invalidate an unfinished start, and stop tracks that resolve after cancellation. A deferred-promise test should show that canceling camera startup does not strand the microphone. On the network-camera path, the equivalent case is a model request that never completes. `living-frame/src/viewer/senses.ts:228-295,619`, `perception/src/browser/perception.ts:363-392`.

### 19. The camera handshake can outlast its timeout

**Code finding, lower priority for the normal local relay.** The WHEP client clears the response timer after receiving headers, before consuming the answer or error body. A partial response can leave a camera connection pending. Include body consumption in the deadline and verify that a header-only mock eventually retries and releases the peer. The ordinary local proxy buffers the answer, reducing the likelihood in the installed setup. `living-frame/src/viewer/whep.ts:223-253`, `kiosk/lib/webserver.mjs:244-279`.

### 20. Match the display calibration to the physical Go

**Code finding for replacement or multiple displays.** Screen selection uses the first display matching LKG. The renderer can use a saved calibration for one serial, a live Bridge assignment, or simulated values. Pixel-exact verifies geometry, while kiosk telemetry omits the calibration source and device identity. A replacement with the same resolution could receive the wrong optical alignment and still look healthy in status. Include calibration source and a locally matched panel identifier. Surface a mismatch or simulated mode explicitly, and preserve deliberate simulation for preview. `kiosk/lib/screens.mjs:233`, `living-frame/src/lookingGlass.ts:167-208`, `living-frame/src/kiosk.ts:52,159,223`, `living-frame/README.md:29-47`.

### 21. Preserve the interruption tests that caught the difficult animation cases

**Coverage finding.** The polished cat's handoff records 148 interruption cases at 5 and 7 cm, while the work plan used scratch evidence. The scene accepts heights down to 4 cm. Keep a small deterministic regression set covering minimum height, both wall directions, early rise, held peek, rapid second command and uneven render timing. Drive at least one case through the real fixed-step host. Judge the visible return, contact and wall crossing as well as numeric motion. Pass D still records an occasional conspicuous mid-rise interruption. `character-lab/entries/ember-2/HANDOFF.md:54-66`, `character-lab/entries/ember-2/PLAN-pass-D.md:20`, `character-lab/checks/run3.ts:622,684`, `living-frame/src/config.ts:85`, `living-frame/src/cat/host.ts:344`.

### 22. An optical A/B can answer what the animation metrics cannot

**Field check.** The comparison capture uses ordinary perspective views. A perfect pixel-size check says little about ghosting, whether the eyes still read off-axis, whether paws look planted, or whether the wall glow separates from the cat. On the same shelf, repeat idle, float and wall return with both cats at the same size, brightness and 66-view preset. Watch from center and both normal seating positions under daylight and evening light. Record the preferred cat and the moments where the illusion breaks. Change one optical setting only after that first pass. This gives the owner a decision about keeping Ember or adopting Ember 2. `character-lab/src/viewer/capture.ts:159`, `living-frame/src/kiosk.ts:52`, `living-frame/REPORT.md:129`, `NEXT-SESSION.md:8-17`.

### 23. Measure the workload when the frame has someone to react to

**Field check.** The historical 60 FPS measurement had nobody in view. It recorded approximately 230 ms of pose work per second on the drawing thread. Near a person, gesture and face work can join it. Use the existing metrics for an empty room, one seated person, two people crossing, and sustained near-field gestures. For both source pairs record display FPS, p95 frame time, camera frame rate, inference time per task, and time from wave to visible response. Keep the source resolution and view count alongside the numbers. Tune frequency or move inference off-thread only if the occupied run identifies a real bottleneck. `NEXT-SESSION.md:85-103`, `living-frame/PLAN-framerate.md`, `perception/src/browser/perception.ts:405-463`.

### 24. The Dock's 20-second timeout also applies to a required choice

**Accessibility finding.** Startup source selection and passive result dialogs inherit the same timeout. An owner reading with VoiceOver or navigating slowly by keyboard can lose the picker before choosing. Keep the explicit source-choice dialog available until an action or cancellation, and keep short timeouts for dismissible status notices. Test keyboard-only choice, VoiceOver reading order and Escape on the actual Mac. The native controls, remembered source and safe cancel are worth retaining. `kiosk/dock/LivingFrame.js:46,178-189,284-299`.

### 25. A clean restore has no single, reproducible installation path

**Documentation and recovery finding.** The Dock instructions assume a working build environment. The scene imports source from the character lab, shared contract and perception package, and several services have their own lockfiles and toolchain requirements. The project root has no Git repository. Dated pre-change archives exist, and LiteForms has its own Git history. Provide a tested, versioned source snapshot or private repository plus a cold-start checklist for one complete release, including Node, locked dependency installation, native programs, build, calibration, and the first Dock start. Keep credentials, Home pairings and browser profiles out of a portable source bundle. Verify a clean restore with fake inputs before asking the household to rely on it. `HANDOFF.md:121,173-188`, `living-frame/README.md:10-26`, `kiosk/README.md:17-25,94-100`, `director/package.json`, `homekit/package.json`, `backups/`.

### 26. The preview's usage diagnostic can prevent a clean first launch

**Code finding.** The preview runs with shell exit-on-error, reads the director usage ledger before startup and treats failure as fatal at that point. A missing or malformed generated ledger can block a successfully built preview before the director itself handles first-run state. Treat the diagnostic as unavailable and preserve the director's existing fail-closed behavior for paid requests. Separately, preview bundles are retained after any attempted start. Keep the active bundle, and give abandoned and superseded preview directories a defined lifetime. `Preview-Ember-2.command:3,9-30,51-73`, `director/src/ledger.ts:208-231,244-265`.


### 27. A presence event lost during reconnect can change behavior for the rest of a session

**Code finding.** The director remembers how many people it last heard about. A page that loses its socket drops events and sends its sensor health on reconnect. Health alone carries no occupancy count. If someone leaves during that gap and the room stays empty, the director can retain “someone here” and keep suppressing unprompted roaming. An already-occupied room when the director restarts creates the reverse ambiguity. Include a fresh, anonymous count or occupied/empty/unknown snapshot on reconnect. Preserve the existing rule that a failed camera cannot prove the room is empty. `director/src/director.ts:177-184,203-212,484-499`, `living-frame/src/director/client.ts:83-104,133-140`, `shared/protocol.ts:237`.

### 28. Opening a second scene can mix two rooms' worth of state

**Code finding for development and preview.** The launcher filters kiosk heartbeats to the Chrome instance it started. The director accepts perception status, events and completed beats from multiple connected clients. The last status sender becomes the current source. A debug page or simulator attached to the live director can change the live cat's notion of who is present or complete its beat early. Give previews an isolated director by default, or let the director explicitly select one active scene and give observers a read-only role. Test two connected scenes with opposite sensor states and overlapping beat acknowledgments. `kiosk/lib/launcher.mjs:199-205`, `director/src/server.ts:80-92,155-178`, `living-frame/src/director/client.ts:83-98`.

### 29. Bad helper configuration can stop startup instead of yielding an actionable warning

**Reproduced in memory.** Passing a service with `env: null` to the production config parser throws a generic TypeError during value enumeration. The parser documents that it skips invalid entries while retaining good ones. Validate null before enumeration and cover a valid and invalid entry in the same file. A second probe parsed the distributed example and returned an enabled `example-helper` with an always-restart policy. Keep illustrative helpers disabled until a real command and working directory are supplied. `kiosk/lib/services.mjs:113-136,146-166`, `kiosk/frame.config.example.json`.

### 30. Autostart can report success after launchd fails

**Code finding.** Install with immediate loading prints the load failure but returns success. Removal with immediate unloading records whether bootout worked, removes the plist and then discards the unload outcome. Status checks the file and its contents. A script or owner can consequently conclude that the running login job has changed when only its on-disk definition has. Report both states and use a nonzero exit when the requested immediate change fails. Test rejected loading and unloading with a fake launchctl. `kiosk/frame.mjs:583-605`, `kiosk/lib/autostart.mjs:71-103`.

### 31. The exact Laptop picker depends on a small list of English device names

**Compatibility finding.** The picker correctly refuses ambiguous matches and requests the final device by exact ID. Its allowlist recognizes a limited set of camera and mic labels. A different model, language or driver can make a valid built-in device appear unavailable. If all labels are hidden, its generic permission probe can briefly open the system default, possibly an external input, before stopping its tracks and selecting the exact one. The probe does not feed perception. Test a MacBook with an external mic, Continuity Camera, denied permission and a non-English device name. If needed, offer a clearly identified, locally remembered choice and retain fail-closed behavior for ambiguous devices. `living-frame/src/viewer/senses.ts:119-147,292-300,377-384`.

### 32. Tracking geometry needs one calibration per physical setup

**Field check.** The scene assumes a 70° horizontal view for Laptop and estimates 120° for the G100. The code itself flags the G100 lens as a poor pinhole match near the edges. Human-size defaults also assume adult dimensions. Swapping to a camera off to one side of the Go can change where the cat looks even when the device switch is correct. Mark center, left and right positions at two distances from the actual shelf, including a seated or shorter viewer. Compare direction and near/far behavior with both cameras, including the laptop's normal lid angle. Save per-source yaw, pitch and FOV only where measured. Consider a modest edge correction only if a central calibration still leaves a repeatable edge error. `living-frame/src/config.ts:54-66`, `perception/src/core/geometry.ts:20-46`, `perception/src/core/config.ts:30-37,215`.

### 33. Power readings can be old at the moment the owner reaches for the lid

**Code finding.** The launcher refreshes power immediately and then once per minute, retaining the previous reading on an exception. Readiness consumes the snapshot without its age. Even after fixing unknown readings, disconnecting AC immediately after a successful poll leaves a window in which the old reading can authorize closure. Record the power sample time and require a fresh confirmation at the moment of the Dock action. Compare recent AC, expired AC, and an unplugged adapter between two polls. `kiosk/lib/launcher.mjs:344-357`, `kiosk/lib/power.mjs:27-29`, `kiosk/lib/ready.mjs:222-235`.

### 34. Apply retention rules to the files that bypass the rotating logger

**Maintenance finding.** The main logger rotates and redacts. The Dock app appends directly to its log, detached startup opens a separate append-only stdout file, and the login item directs stdout and stderr to a file. The director separately appends time-stamped event metadata, reads its whole JSONL file at pruning, and retains a configurable number of days. Inventory which outputs can grow, bound the append-only paths, and make optional event retention easy to understand. Test pruning with synthetic high event volume and low disk space. Household activity can be inferred from time-stamped events even though heard phrases are reduced to character counts. No private log or recording was examined. `kiosk/lib/log.mjs:19-69`, `kiosk/dock/LivingFrame.js:81-101`, `kiosk/frame.mjs:209-216`, `kiosk/lib/autostart.mjs:62-65`, `director/src/memory.ts:8-25,64-101`.

### 35. Test recovery of both the software and the household installation

**Recovery improvement.** The archives in `backups/` carry dates and component names. I found no adjacent restore-order or checksum manifest in that directory. The handoff ties keeping some of them to a project milestone. Inventory the intended scope of each snapshot, the exact revisions of related components, and the restore process for calibration, source preferences and app identity. Document the separate owner-controlled approach for recovering a paired accessory. Validate an isolated restore that neither publishes a second accessory nor touches the live frame. Archive contents and existing off-machine backups were outside this review. `HANDOFF.md:121,132,188`, `backups/`, `homekit/src/main.ts:155-160`.

### 36. The research report describes an earlier, materially different product

**Documentation finding.** The main research report describes two-way speech bubbles, generated puppets and sending a camera image for visually novel events. The current project centers on a silent, code-built cat, and the director explicitly disables its image route. Someone reading the research first could misstate what the household camera sends or plan unnecessary purchases. Put a dated research/prototype label and a short decision index at its entry point. Preserve the original research as the rationale and link to the current protocol and privacy behavior. `reports/Looking Glass Go reactive characters.md:3-24`, `shared/protocol.ts:32-34,168,219`, `director/src/imageRoute.ts:6-26`, `living-frame/README.md:3-8`.

### 37. LiteForms persists raw provider credentials in two different places

**Code finding in the separate LiteForms reference app.** Onboarding places a provider credential in session configuration, which is serialized to localStorage. The settings panel separately writes the raw input to IndexedDB under the name `encryptedValue`. That panel lists labels but does not expose the repository's update or delete operations. Onboarding copy also leaves the scope of “store” unclear. Use a single credential lifecycle, default to session-only use, make persistence explicit, and give the owner one way to remove copies created by earlier versions. Test with a synthetic key. The deployed frame director has a separate credential path. `liteforms-web/components/onboarding/OnboardingModal.tsx:462-477`, `liteforms-web/app/page.tsx:139-147`, `liteforms-web/lib/storage/sessionConfig.ts:14-29`, `liteforms-web/components/settings/CredentialSettingsPanel.tsx:43-59,86-93`, `liteforms-web/lib/storage/indexedDbCredentialRepository.ts:38-72`.

### 38. LiteForms onboarding can fail with restricted storage or lose keyboard focus

**Reference-app usability findings.** The configuration helpers catch unavailable browser storage, but the onboarding page reads and writes localStorage directly. Its dialogs declare themselves modal while the chat UI remains mounted, with no corresponding focus trap or restoration in the component. Let setup continue in memory if storage is blocked. Use a native modal or tested focus management, and verify Tab, Shift+Tab and focus return. Mark downloads as cache-dependent in the introduction. `liteforms-web/app/page.tsx:49-56,112-116,139-147,175-205`, `liteforms-web/components/onboarding/OnboardingModal.tsx:313-328`, `liteforms-web/lib/storage/sessionConfig.ts:14-29`, `liteforms-web/workers/transformers-cache.ts:29-60`.

### 39. Give the LiteForms provider patch its own recoverable revision

**Maintenance finding in the reference checkout.** The local Cerebras source and test changes are uncommitted. The checkout and its locally recorded upstream reference agree on the base commit. A fresh clone would omit those working-tree changes. Save the patch on its own revision, name the upstream base, and keep the model-specific reasoning-parameter tests with it. Record provider compatibility as last tested on a date. This review did not contact a provider or fetch a newer upstream revision. `liteforms-web/lib/llm/adapters.ts:110-130`, `liteforms-web/lib/llm/providerOptions.ts:217-225`, `liteforms-web/lib/llm/adapters.test.ts`.


### 40. Discarded events can still keep the cat from roaming

**Code finding.** Handling an event updates the director's last-activity time and people estimate before checking age or confidence. A stream of low-confidence background sounds can keep restarting the quiet period, and an expired arrival can affect occupancy even when its beat is rejected. Some valid events should affect attention even when a cooldown suppresses a repeated animation. Distinguish those from invalid or stale observations. Feed the mock director a quiet room plus below-threshold events and verify that an unprompted move is eventually allowed. `director/src/director.ts:417-435,484-497`, `director/src/gating.ts:80-94`, `director/src/roam.ts:335`.

### 41. A resident app should report which build each part is actually using

**Operational improvement.** The launcher exposes its own version and selected site, the Dock has its bundle version, and the page has a built-in-source capability marker. Those help one compatibility case but do not identify the exact renderer, character or calibration revision serving a particular run. Put short build IDs in the scene manifest and heartbeat, expose the installed Dock and running launcher versions together, and include the active cat's revision in comparison exports. A support snapshot should make it possible to explain how a working scratch preview differs from the version opened from the Dock. `kiosk/lib/launcher.mjs:20,259-284`, `kiosk/lib/source.mjs`, `kiosk/lib/dockapp.mjs`, `living-frame/index.html`, `NEXT-SESSION.md:3-17`.

## Experiments worth trying on the actual shelf

These are product and hardware questions. Each has an observable outcome so an unsuccessful idea can be dropped cheaply.

| Experiment | What to do | What would justify keeping the improvement |
|---|---|---|
| 42. Map where the illusion and the sensors agree | Mark the usual chair, standing spot and a shorter viewer's eye height. At each, ask someone to look at the cat and wave once. Record whether the eyes are legible, the wave is noticed and the cat looks back at the right person. Repeat for Laptop and G100. | A small camera angle or shelf-position change improves all three outcomes without sacrificing the everyday seat. |
| 43. Listen to the room as the installed frame hears it | Compare quiet speech and a clap with ordinary TV dialogue, music, a door closing and steady fan noise. Include the laptop chime once. Count intended and accidental reactions per input pair using labels and times only. | Per-source tuning reduces unsolicited startles while preserving deliberate cues. The existing audio floor, transient and classifier thresholds provide specific controls. See `perception/src/core/audio/config.ts:129-184`. |
| 44. Try a guest mode that actually releases both inputs | Prototype one reversible “Display only” choice in the Dock. The cat still idles. Verify release of the frame's camera and microphone subscriptions and that returning to interactive mode restores the previous pair. Explain that the independent G100 hardware has its own settings. | A guest can tell how to pause the frame's sensing without stopping the art or mistaking the Home camera status tile for a privacy control. See `homekit/src/rows.ts:7-16`, `living-frame/README.md:101-108`. |
| 45. Watch what a first-time viewer understands without coaching | Observe a short visit in daylight and in the evening. Include an intentionally away cat, a sleeping cat and one subtle response. Ask what the person thought happened and what they would try next. | Someone can distinguish sleep or an intentional exit from a broken display. If a cue is needed, test a brief wall shimmer or a soundless movement before adding text to the artwork. See `director/README.md:88-98,123-132`. |
| 46. Test attention with two people sharing the shelf | Have two people cross, alternate waves, then stand still. Include someone seated and someone moving behind them. Note incorrect turns, focus ping-pong and a deliberate gesture that gets ignored. | Tune focus hysteresis only when it corrects an observed problem. Preserve calm behavior when nobody actively engages. See `perception/src/core/focus.ts:55-74`. |
| 47. Compare the cost of the sleeping cat with the cost of the awake cat | Record current draw or host energy, temperature if available, and frame-time percentiles over the same interval. Compare empty-room, occupied and asleep states. If the baseline warrants it, try the existing 48- and 66-view presets, which keep nominal tile dimensions equal. | A lower-work setting saves measured energy while keeping optical quality at the normal chair and prompt wake-up. The result also informs any future choice of a dedicated host. See `living-frame/src/config.ts:125-132`, `living-frame/PLAN-framerate.md`. |
| 48. Rehearse a full unattended evening | During an owner-selected test window, start Aqara from the installed Dock app, close and reopen the lid, briefly interrupt Wi-Fi, and reconnect the Go. Record recovery time by component and whether normal keyboard focus returns. Include a separate login-after-reboot check, since the login item starts in a GUI session. | The owner knows which failures self-heal, when the cat becomes interactive again, and which require a person to unlock or reopen the app. Prior short lid-close successes provide the baseline. See `NEXT-SESSION.md:78-83`, `kiosk/README.md:122-149`, `kiosk/lib/autostart.mjs:29-59`. |
| 49. Make the first Dock switch its own acceptance test | On the installed build, start from stopped with each source, switch both directions while Ember 2 is active, and reopen the Dock app after each switch. Check the actual incoming picture and sound separately with a harmless visual cue and a hand clap. Repeat once with an unavailable source. | The chosen pair, selected cat, source label, failure message, restart behavior and lid guidance all agree. This is the check that most directly answers the owner's original request. See `kiosk/HANDOFF.md:5-13`. |
| 50. Replay a difficult minute without recording the household | Build a short synthetic fixture with anonymous presence, gaze angles, a wave, a freeze and a reconnect. Replay it at a deterministic simulation clock against both cats and the page/director boundary. Use real-room observations only to design the sequence. | A change to timing, focus or recovery can be compared side by side without a webcam recording, a paid call or someone repeatedly performing the same gestures. See `shared/protocol.ts:124-169`, `living-frame/src/director/samples.ts`, `character-lab/entries/ember-2/HANDOFF.md:58-68`. |

## Design choices worth retaining

- Ember remains the approved default, with an opt-in candidate and a recorded comparison. This gives the owner a reversible artistic decision. `living-frame/src/config.ts:71-76`, `NEXT-SESSION.md:8-17`.
- In normal frame mode the director starts with AI off, has a rule-based fallback, reserves estimated spending before a request, and can cancel a request on switch-off. Keep those properties when addressing overlapping Home commands and concurrent ledger writers. `director/src/director.ts:60-65,264-330`, `director/src/modelClient.ts:129-175`.
- The shared contract keeps continuous viewer state local, and the director reduces a heard phrase to its length in event memory. The current camera-image route is disabled. These boundaries make it possible to improve behavior without building a household recording archive. `shared/protocol.ts:124-169`, `director/src/memory.ts:8-16`, `director/src/imageRoute.ts:6-26`.
- The launcher checks process ownership before acting, the Dock installer checks its ownership marker, and the selector rejects ambiguous built-in inputs. Preserve those checks when improving recovery and convenience. `kiosk/frame.mjs:132-135,240-252`, `kiosk/lib/dockapp.mjs:117-125`, `living-frame/src/viewer/senses.ts:129-143`.

## Review scope and evidence

I examined the launcher and Mac integration, source switching, network relay client and status paths, scene and render configuration, character lab and Ember handoffs, perception and audio, director and spending controls, shared protocol, HomeKit, selected LiteForms provider/storage/UI paths, calibration and physical-display documentation, research notes, and the backup inventory. Generated dependencies, the entire upstream LiteForms codebase and archive contents were outside this source review. Historical measurements come from the cited project documents.

I ran the existing read-only readiness and redaction suites. All **28 tests passed**. Additional in-memory probes reproduced the power verdict, actual-input mismatch, Home/Dock foreground disagreement, overlapping Home AI commands, and the null helper configuration. The parser also confirmed that the example helper is enabled. The report was the only project file written. Physical acceptance, native accessibility, fresh installation, optical performance, offline cold boot and long-duration behavior remain field checks. I did not run hardware services, install a build, contact a model provider, or inspect credentials, pairing data or private activity logs.


## Follow-up results from the wave, ordinary-hour, AI and chair review

### A wave during a wall hop can produce two different answers

Both input pairs feed the same perception code. Laptop supplies a browser camera stream. The G100 supplies WebRTC tracks from the relay. The wave detector uses pose landmarks and counts wrist reversals relative to shoulder width. Once it recognizes a wave, the page calls the local reflex first and separately forwards the event to the director.

A synthetic viewer at 2 m raised a hand at 1.500 s and waved at 1.6 Hz, with 0.12 m amplitude and 1.5 pixels of landmark noise. The production detector emitted one wave at 2.833 s, **1.333 s after the arm rose**. In this trace the result was the same at 12 and 6 pose samples per second. A stationary raised palm yielded an open-palm event, and an empty scene yielded no event. The probe began with landmarks. Camera exposure, G100 transport delay, real landmark errors and the wait for a visible display frame are additional, unmeasured parts of the experience.

| Ember 2 state at detection | Local response | Response in an eligible rules-only director run |
|---|---|---|
| Awake and idle | Played a paw wave, including with the director disconnected | Also selected a paw wave |
| Leaving through the left wall after a manual action, crossing progress 0.679 | Suppressed the reflex as walking | Still believed Ember was home and sent a paw wave. The reported action changed on the next simulation tick. |
| Finishing a director-initiated exit, crossing progress 1 with glow still visible | Suppressed the reflex because a beat was playing | Considered Ember away. Sent peek followed by a paw wave, replacing the exit. The next reported action was peek. |

These were isolated runs with the 5 cm Ember 2 instance at 120 Hz, a stub canvas and no prior arrival cooldown in the director. A wave does not get the special repeat-gate bypass reserved for arrivals. The return sequence is possible, not guaranteed. **The design decision is whether a friendly gesture received mid-hop should wait for landing.** A short-lived pending acknowledgment could preserve the hop and still let Ember answer a viewer who remains present. The tests measured action state. Whether the interruption is visibly jarring on the glass remains open.

Source trail: `living-frame/src/viewer/senses.ts:284-312,469-531,589-619`, `perception/src/core/engine.ts:266-272,333-346`, `perception/src/core/config.ts:255-269`, `living-frame/src/living.ts:145-148`, `living-frame/src/viewer/reflexes.ts:97-101`, `living-frame/src/behaviour/conductor.ts:173-184`, `director/src/roam.ts:131-149`.

### Ember 2 is quieter over an hour. Repetition persists.

We ran the actual entries for four simulated calm hours each, one hour per seed (2002, 7, 99 and 31337), at 7 cm and 60 Hz. Both cats sat at home with no viewer target, ambient sound, or director commands. A “moment” is a named idle event. Background breathing and other continuous motion are outside that count.

| Measure | Original Ember | Ember 2 |
|---|---:|---:|
| Moments per hour, in seed order | 613, 616, 611, 611 | 348, 341, 342, 344 |
| Median quiet gap, range across runs | 4.90–4.92 s | 8.57–8.72 s |
| Time in a named idle moment | 16.1–16.5% | 11.4–11.8% |
| Consecutive transitions repeating the previous label | 457 of 2,447 (18.7%) | 249 of 1,371 (18.2%) |
| Longest streak of one label | 5 | 5 |

Ember 2 scheduled **44% fewer moments**. It produced six mote appearances in each hour, while grooming occurred one, one, three and zero times. The candidate gives the eye more quiet time, but the chance that the next label repeats barely moved. A repeat can still differ in pose or side. Before adding new gestures, watch repeated sequences at chair distance and see which ones actually look alike. The existing all-mood benchmark uses frozen Pass B as its baseline. The table above compares the approved original directly with Ember 2. Ordinary television dialogue and night-time director behavior were outside the simulation. Sources: `character-lab/entries/ember/acting.ts:189-239`, `character-lab/entries/ember-2/idle.ts:80-112`, `character-lab/entries/ember-2/HANDOFF.md:186-247`.

### What paid AI can contribute to a silent cat

We exercised the production director and model client with a scripted fake provider, an in-memory ledger and a fresh director per cue. With the shipped defaults, enabling AI changed the sequence for a wave and for lingering. Entry, a clap, and an already-supplied heard event used local rules in both modes. The microphone path also disables transcription by default. For a sleeping cat, waking came first with either setting. Going back to sleep incurred no extra provider request.

For one wave, local rules chose a playful paw wave toward the viewer. The scripted reply chose a curious head tilt toward the viewer followed by a calm paw wave looking away. Both draw from the same 22 animations, five moods and two gaze choices, in sequences of up to three steps. Invalid output fell back to the local paw wave. A forced 45 ms timeout fell back after 46 ms in this mock. The shipped timeout is 3 seconds per attempt. **Local rules are sufficient for the ordinary greeting.** AI's plausible benefit is picking a better combination for a particular moment. These probes establish what it can change. They tell us nothing about whether a real provider usually makes a better choice or how quickly it responds. Sources: `director/src/config.ts:111-118`, `director/src/director.ts:595-645`, `director/src/schema.ts:3-27`, `director/src/rules.ts:389-399`, `living-frame/src/viewer/senses.ts:591-604`.

### A camera can see the chair and still point Ember's gaze beside it

The saved panel calibration has a nominal 54° horizontal view cone. The scene assumes 70° horizontally for Laptop and 120° for the G100. The production geometry places the estimated viewer relative to the middle of the display. It accepts camera yaw and pitch, but has no translation for a lens mounted beside the glass.

In a worked example, the viewer sat directly in front of the glass and the camera was 25 cm to one side, pointing straight ahead. With exact camera-range input, the production geometry placed the gaze target **25 cm beside the viewer**. That corresponds to an angular error of 18.4° at 0.75 m, 9.5° at 1.5 m, and 4.8° at 3 m. A yaw adjustment that centers the gaze from one chair therefore leaves some error at other distances. At 1.5 m the nominal optical cone spans about 76 cm either side of center. This is a geometric envelope, not a measured comfort zone on this shelf.

The wider lens also spreads a gesture across fewer pixels. Under the project's pinhole approximation, a 16 cm sideways hand movement at 3 m spans about 49 pixels at 1280-wide Laptop input versus 20 at 1280-wide G100 input. At 640-wide G100 input it is about 10. Those are projected sizes, not detection rates. A separate launcher probe confirmed that an explicit G100 `camFov=120&camYaw=9` override survives a switch to Laptop, where the page applies it to the newly selected camera. The stock presets avoid that carryover when there is no override. Keep any measured calibration with its corresponding input pair.

**First field check:** from the usual chair, look at Ember and wave once with each pair. Have someone watch where the cat looks and whether the paw response finishes. Repeat from the next seat. That single comparison tests optical legibility, camera alignment and response together. Actual chair position, lens offset and perceived gaze were not measured during this review. Sources: `living-frame/src/calibration/saved-calibration.json:15-17`, `living-frame/src/config.ts:54-66,683-686`, `perception/src/core/geometry.ts:20-48`, `living-frame/src/viewer/viewerPoint.ts:45-58`, `kiosk/lib/source.mjs:39-52`.

Only this review document was updated. The follow-up used synthetic inputs, existing source and project measurements. It involved no change to the installed app, running frame or camera settings and no paid model calls.
