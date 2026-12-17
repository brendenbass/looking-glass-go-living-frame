# Plan: hide the pointer when the lid is shut

Written by the orchestrator (Fable 5.2), 27 Nov 2026, about 22:51. One builder (Opus 5.5).

## What the owner said

After the lid-shut test at 22:47 (the cat came back in 3 seconds):
"The only note I have (the cat did come back) is that the mouse showed up over the cat, so maybe make sure the mouse is hidden once the lid is closed."

## Why the pointer shows

The kiosk page already has `cursor: none` (`living-frame/src/style.css`, `html.kiosk`). Chrome only applies a page's cursor when the pointer moves over its window. When the lid shuts, macOS drops the pointer onto the Go and it sits still, so Chrome never hears about it and the last arrow stays on screen.

## What was measured (trial at about 22:50, lid open, kiosk Chrome pid 47385 on the Go)

Trial script: one `osascript -l JavaScript` call, no permission prompt.

- `CGWarpMouseCursorPosition({x, y})` (global coordinates, top-left origin) and `CGDisplayMoveCursorToPoint(displayId, {x, y})` both returned 0 and the pointer position read back correctly (`NSEvent.mouseLocation`, y flipped against the primary screen's height).
- `NSCursor.currentSystemCursor` reads the pointer the whole system is showing. Over the laptop screen it was the arrow: image 28 x 40 points, hot spot 5, 5 (the owner uses a large pointer). As soon as the pointer was moved onto the kiosk window it became a 1 x 1 image with no solid pixel: Chrome had hidden it, and it stayed hidden when moved on to the Go's right edge (x = width - 1). That trial activated the kiosk Chrome just before moving.
- **Corrected after the build (two more trials, about 23:05, kiosk not activated first):** no scripted move hid the pointer: not straight to the right edge (either call, read for 2 s), not from the edge to 60 points inside. The builder's own live move saw the same. So Chrome hides the pointer only while it is the app in front; macOS lets only the front app set the pointer. An earlier version of this line said "this held with another app frontmost"; that was wrong (the trial's own reading of the front app was stale). With the lid shut the kiosk is the app in front before any move is made, so the design stands. With the lid open, a pointer the owner moves onto the Go shows as an arrow; that is left alone.
- Not measured: a move straight to the edge while the kiosk is in front, and a move that starts and ends on the Go (the lid-shut case). The design below checks the result and tries again. If the owner's lid test shows "POINTER SHOWING", the next things to try, in this order: move to a place well inside the window first (for example 48 points in from the right edge) and only then to the edge; activate the kiosk again just before the move; as a last resort, send the page a mouse event through Chrome's debugging pipe.
- Do not run pointer trials while the owner is at the Mac: the third trial fought their hand on the mouse.
- This Mac: Dock at the bottom with auto-hide; hot corner bottom-right is set (Quick Note); the other three corners are unset. So the parking place avoids the bottom edge and the bottom-right corner.

## The change

Lid shut means the Go is the only screen (`onlyScreen`). With the lid open nothing changes: the owner's pointer is theirs, and Chrome already hides it when it crosses the Go.

1. **Read** (`kiosk/lib/screens.mjs`, the existing check script, same single `osascript` call): add
   - `pointer: { x, y }` in global top-left coordinates (rounded), or null;
   - `cursor: { w, h }` (image size in points of `NSCursor.currentSystemCursor`), or null when it cannot be read.
   Do not loop over pixels on every check. "Hidden" is worked out in Node: `cursor` known and both sides 2 points or less.
2. **Move** (`kiosk/lib/screens.mjs`): `movePointer({ x, y, method, displayId? })`, one `osascript` call. `method: "warp"` uses `CGWarpMouseCursorPosition`; `method: "display"` uses `CGDisplayMoveCursorToPoint` (needs the Go's display number from `NSScreen.deviceDescription["NSScreenNumber"]`; coordinates relative to that display). Resolves to `{ ok, error }`.
3. **Decide** (`kiosk/lib/chrome.mjs`, pure, exported, beside `decideFront`):
   ```
   parkingSpots(go) -> [A, B]   // A = (go.left + go.width - 1, go.top + go.height - 160), B = same x, 40 higher
   decidePointer(s, t = POINTER_TIMING) -> { action: "none" | "move", to, method, reason }
   s: { now, locked, running, go, onlyScreen, inFront, pointer, cursorHidden, lastMoveAt, tries }
   ```
   Rules, in order:
   - "none" when locked, not running, no Go, not `onlyScreen`, `inFront !== true`, or the pointer position is unknown;
   - "none" when `cursorHidden === true`;
   - when `cursorHidden === null` (cannot be read): move once if the pointer is not within 2 px of A or B, otherwise "none";
   - "none" when the last move was less than 5 s ago (60 s ago once `tries` has reached 4);
   - otherwise "move": to A, or to B when the pointer is already within 2 px of A (the move must change the position); method "warp" on even tries, "display" on odd tries.
4. **Act** (`ChromeController`): after `keepInFront` in the tick, run `keepPointerHidden(now)` from the last check's data. Count tries; reset the count when the pointer reads hidden. Log, at info: "the pointer was showing on the Go: moved it to the right edge (try N, warp|display)" and, when a later check reads hidden, "the pointer is hidden". Warn once when the fourth try has not hidden it: "the pointer is still showing after 4 tries; it is parked at the right edge of the Go". Add `pointer x,y hidden yes|no|unknown` to the trace line.
5. **Status** (`ChromeController.status().front` and `kiosk/lib/status.mjs`): `pointerHidden: true | false | null`. In the text status, on the "Chrome on the Go" line and only while the Go is the only screen: "pointer hidden" or "POINTER SHOWING".
6. **Small fix in the same pass**: started with `--no-camera`, `./frame status` says "no camera set up (kiosk/camera.local.env does not exist ...)" although the file exists. It must say the camera was switched off for this run (`--no-camera`). Find out why `fileExists` is false there and fix the wording at its source; never open or print `kiosk/camera.local.env` (check for its existence only).

## Tests

- Unit tests for `parkingSpots` and every rule of `decidePointer` (in `kiosk/test/chrome.test.mjs`), for "hidden" from a cursor size, and for the status wording (pointer and `--no-camera`).
- `node --test` in `kiosk/` must stay green (111 tests before this change).
- Live: the builder may run the new move once by hand to show the `osascript` call works, and must put the pointer back. The real proof is the owner shutting the lid; the orchestrator restarts the frame after review.

## Safety while building

- Do not stop, restart or signal the owner's running frame (launcher pid 47367) or anything it started. Do not start a frame instance that opens Chrome on the Go. A test instance with `--no-chrome` or `--headless`, its own `FRAME_INSTANCE_DIR` and test ports is fine.
- Never open, read, print or copy `director/.env.local` or `kiosk/camera.local.env`. Never run `./frame homekit`, `npm run start:live` or `npm run bench`. No paid calls of any kind.
- Files this job owns: `kiosk/lib/screens.mjs`, `kiosk/lib/chrome.mjs`, `kiosk/lib/status.mjs`, whatever file holds the `--no-camera` cause, `kiosk/test/*`, `kiosk/README.md` (one or two lines for the owner), `kiosk/HANDOFF.md`. Nothing outside `kiosk/`.

## Risks

- A move inside the Go may not make Chrome update. Covered by checking the result, alternating the two calls and the two places, and by the parking place itself: at the right edge only a sliver about 6 px wide could show.
- Reading the system pointer may fail on some macOS version (`cursor` null). Then the pointer is parked once by position and the status reads "unknown".
- A real mouse used with the lid shut: Chrome hides the pointer itself when it moves, so nothing fights the hand.
