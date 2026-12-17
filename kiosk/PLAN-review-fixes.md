# Plan: six small fixes from the review of 28 Nov 2026

Written by the orchestrator (Claude Fable 5.2) on 28 Nov 2026 at 10:10 EST. The owner said "Yes, do that" at 10:09 to "Shall I have a builder fix the six small faults?". Builder: one Opus 5.5 worker. The faults come from `reports/HOLO-FRAME-PROJECT-REVIEW-2026-11-28.md` (its numbers are given) and from this morning's Dock log; each was confirmed by the orchestrator by reading the code. The orchestrator's notes on them are in `NEXT-SESSION.md`, "The orchestrator's review of the other AI's work".

Nothing here changes what the owner sees when everything is healthy. Each fix is small, has a test that fails before it and passes after, and leaves the rest of the file alone.

## The six

1. **Off must mean off (report 10).** `homekit/src/directorLink.ts`, `setAiMode`. Today it answers "done" at once when the request equals the last state the director *confirmed*. With Off confirmed, an On sent and not yet confirmed, and then an Off, nothing is sent and AI ends up on.
   - Wanted: the last request always reaches the director, in order, and the Home tile ends on the state the director confirms. The shortcut "already in that state" may be taken only when no other request is waiting for its confirmation.
   - Test (in `homekit/test/directorLink.test.ts`, with the fake socket): On then Off before the first confirmation: both are sent, in that order, both calls resolve, the final confirmed state is off. The same for Off then On while on. The existing tests stay green.
2. **No "You can close the laptop now" when the power state is not known (report 05, 33).** `kiosk/lib/ready.mjs`, `powerCheck`; `kiosk/frame.mjs`, `readyOnce`.
   - Wanted, when the chosen inputs allow the lid to be shut: a power state that cannot be read after the short wait is a reason not to close the lid (verdict `blocked`, headline in the existing style, for example "Do not close the laptop yet: cannot tell whether the Mac is on its power adapter."), and a later good reading on the adapter clears it. The Laptop pair (lid stays open) keeps today's behaviour.
   - Wanted, freshness: `./frame ready` runs as a new process at every click of the Dock icon, so let it read the power state itself at that moment (`readPower` in `lib/power.mjs`) and judge with that reading in place of the launcher's, which can be a minute old. `judgeReady` stays a pure function of what it is given.
   - Keep everything about power in `powerCheck` and one helper, because the rule itself may change soon (the owner has asked whether the frame can run with the lid shut on battery; that is being looked into separately and is **not** part of this job).
   - Tests (`kiosk/test/ready.test.mjs`): with the healthy fixture, power unknown after the wait gives `blocked` and `canCloseLid: false`; unknown within the wait gives `starting`; adapter gives `ready`; battery gives `blocked` as today; the Laptop pair with unknown power is unchanged.
3. **The lid message checks which inputs the page is really using (report 14).** `kiosk/lib/ready.mjs`, the network pair's camera and microphone checks.
   - Wanted: with the Aqara pair chosen, when a fresh heartbeat says the page's `cameraSource` or `micSource` is `device`, that sensor's check is a problem with a plain sentence (the page is using the laptop's camera, which stops when the lid shuts; restart the frame to use the Aqara), the verdict is `ready_without_camera`, and the headline says the cat will not see or hear with the lid shut. A page that does not report its sources is judged as today.
   - Tests: mismatch on the camera, on the microphone, on both, and an older page with no source fields.
4. **A frame command that dies must not block every later one (report 04).** `kiosk/frame.mjs`, `withFrameControl`.
   - Wanted: when the lock file exists, read the process number in it. If that process is gone, or is alive but is not a frame command (check its command line the way `cmdStop` checks a helper's), remove the lock and take it. If the file is empty and older than 10 seconds, the same. A lock held by a live frame command is respected as today. Never remove a lock without one of those reasons.
   - Tests (isolated instance folder, `FRAME_INSTANCE_DIR`): a lock with a dead process number is recovered; a lock with this test's own live process number that is not a frame command is recovered; a lock held by a live frame command refuses with today's sentence.
5. **A failed Dock app update leaves the old app in place (report 02).** `kiosk/lib/dockapp.mjs`, `installDockApp`.
   - Wanted: move the old bundle aside under a hidden name in the same folder, rename the new one into place, then delete the old one. If the second rename fails, move the old one back and say so. At the start of every install, put back or clear what an interrupted earlier install left. Only bundles carrying our marker are ever moved or removed.
   - Tests (`kiosk/test/dockapp.test.mjs`, in a temp folder, with a rename that is made to fail): the old app is still there and still carries its marker; a leftover from an interrupted install is dealt with on the next one.
6. **The wait for the camera starts when Chrome is up, not when the frame starts (from the Dock log, 28 Nov, 09:29).** `kiosk/lib/ready.mjs`: `cameraGraceMs` (45 s) is counted from the start of the frame. This morning Chrome needed two relaunches, the hologram came up at about 43 s, and at 48.5 s the app said "The page has no fresh report of a working built-in camera" about a camera that was fine a moment later.
   - Wanted: for the camera and microphone checks of both pairs, count the wait from Chrome's latest launch when that is later than the frame's start (the hologram check already does this with `launchedAt`). 
   - Test: start at 0, Chrome launched again at 29 s, judged at 48.5 s with no camera report yet: `waiting`, verdict `starting`; judged at 80 s: `problem` as today.

## Limits

- **The owner's frame is running (started 09:29 from the Dock icon, launcher pid 54675 at 10:02) and is in use.** Do not stop, start, restart or rebuild it; do not run `./frame source`, `./frame stop`, `./frame start`, `./frame build` or `./frame dock-app install` against the main frame. Every test that needs a launcher uses a separate instance (`FRAME_INSTANCE_DIR` in the scratch folder, another port). `./frame status` and `./frame ready` (read-only) are fine.
- The Dock icon calls `./frame ready` and `./frame source` as fresh processes, so an edit to `kiosk/` is live for the next click. Make each edit complete in one save and run the kiosk tests straight after it; never leave a file half-edited.
- The HomeKit change takes effect at the frame's next start; do not restart the HomeKit service.
- Never open, read or print `director/.env.local`, `kiosk/camera.local.env` or anything in `homekit/.persist/`. Never kill a process by name. No paid calls, no installs, nothing moved or removed in `~/Applications`. Do not move the mouse pointer by script.
- Read the clock with `date` for any time written into a file.

## Done means

- `node --test` in `kiosk/`: all pass (196 today, plus the new ones). `npm run typecheck && npm test` in `homekit/`: all pass (52 today, plus the new ones).
- A dated section at the top of `kiosk/HANDOFF.md` and of `homekit/HANDOFF.md`: what changed, the test counts, anything not done or not verified.
- `kiosk/README.md` touched only where a sentence the owner reads has become untrue.
- A report to the orchestrator: per fix, what was changed and the test that covers it; the commands run and their results; anything that turned out different from this plan.
