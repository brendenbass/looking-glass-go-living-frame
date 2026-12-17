# Plan: the hologram drops to 20 frames a second with the real camera

Written by the orchestrator (Fable 5.2), 27 Nov 2026, 23:16. Step 1 goes to one builder (Opus 5.5). Step 2 is decided after step 1's numbers.

## Correction (orchestrator, 23:31): the alarm was a misreading

The readings of "19.7 to 20.2" below were the camera's frame rate, not the hologram's: the sampling script took the first "fps" in the status data. With the real camera on and nobody in view the hologram holds 60 frames a second (measured 23:30 with Step 1's new numbers: frames 16.7 ms usual, 1 in 20 at 23 ms or more, slowest 25 to 28 ms; pose 12 runs a second at about 19.5 ms on the GPU; gestures and faces idle; about 230 ms of every second in models). The theory below about load with a person in view is still untested. Step 1 is built and live. Step 2 should start only if `./frame status` shows lost frames with someone in view.

## What was seen

- 23:11: the frame was restarted with the owner's real camera for the first time (G100, `ch2`: H.264 Main 1280 x 720 at 19.9 frames a second, AAC 16 kHz mono; picture copied, sound converted to Opus). Camera and microphone both read "running".
- From then on the kiosk page's heartbeat reported 19.7 to 20.2 frames a second, eight readings over 40 s. The first reading, 26 s after the start and before the camera was being read, was 47.9.
- Before, with the camera off (`--no-camera`) the page held 60, and with the stand-in camera (a 1280 x 720 test pattern at 15 frames a second, nobody in it) it held 60 as well (16:59 to 17:04, 29 of 30 readings).
- So it is not the video itself: the stand-in had the same size. The difference is what is in the picture.

## Working theory (not confirmed)

`perception/src/browser/perception.ts` runs MediaPipe on the main thread: at most one model per animation frame, queued with `setTimeout(0)` after the frame, and only on a new video frame. Rates: pose 12 a second always; gestures 6 a second only while someone is present; faces 5 a second only while someone is near. With a person in view that is up to 23 runs a second, capped by the camera's 20 new frames a second: about one run after every drawn frame. Each run is synchronous and uses the GPU, which is already busy drawing 66 views at 1440 x 2560; a GPU model run has to wait for the queued drawing to finish. If a run then costs 30 ms or more, every drawn frame carries one, and the page settles at one frame per camera frame: 20 a second. With the test pattern only the pose model ran, found nobody quickly, and nothing else ran.

Nobody has measured a single run on the Go. That is step 1.

## Step 1 (this builder): measure, and make it adjustable without code edits

No change to what the page does by default. Three parts:

**1a. The page reports what its camera reading costs** (`living-frame/src/kiosk.ts`, `living-frame/src/viewer/senses.ts`, `living-frame/src/main.ts` as needed). The heartbeat (still `v: 1`) gains two optional objects; older launchers ignore them:

```ts
senses?: {
  people: number;                 // people currently tracked
  sourceFps: number;              // camera frames a second as the page sees them
  inferenceMsPerSecond: number;   // main-thread time spent in models, per second
  deferredRuns: number;           // runs that had to wait for a later frame (total)
  delegate: "GPU" | "CPU" | "";   // what the models actually run on
  tasks: { [name in "pose" | "gestures" | "faces"]?: { status: string; targetHz: number; rateHz: number; avgMs: number; maxMs: number } };
} | null;                          // null: no camera reading in this page
frame?: { avgMs: number; p95Ms: number; worstMs: number } | null;   // drawn-frame times over the last 5 s
```

Take the numbers from perception's existing status (`stats`, per-task `rateHz`, `avgMs`, `maxMs`, `delegate`, `inferenceMsPerSecond`, `sourceFps`, `deferredRuns`); do not add new timing inside perception unless a number above does not exist. `frame` comes from the render loop's own frame times (the benchmark code already computes a 95th percentile; reuse it, do not write a second one).

**1b. The launcher shows it** (`kiosk/lib/launcher.mjs`, `kiosk/lib/status.mjs`): keep both objects in the summarised heartbeat (`/kiosk/status`, `./frame status --json`), and add one plain line to the text status when `senses` is there, for example:

`  Camera reading: 1 person; pose 12/s at 31 ms, gestures 6/s at 28 ms, faces idle (GPU); 540 ms of every second. Frames: 50 ms usual, 62 ms slowest.`

**1c. Page settings from the launcher, and the missing knobs** (`living-frame/src/config.ts`, `kiosk/lib/*`):
- Page options that must exist (add the missing ones beside `poseHz`, same clamp style, each documented in `living-frame/README.md`): `poseHz` (exists), `gestureHz`, `faceHz` (0 switches that model off; otherwise 1 to 30), `senseDelegate` (`gpu` or `cpu`).
- The launcher appends owner-chosen page settings to the kiosk address: a top-level `"page": { "poseHz": 6, "senseDelegate": "cpu" }` object in `kiosk/frame.config.json` (same file as `services`; add it to `frame.config.example.json`), and a `--page "poseHz=6&faceHz=0"` option on `./frame start` that wins over the file. Only letters, digits, dots and dashes in names and values; anything else is refused at start with a plain sentence. `kiosk=1` cannot be overridden. `./frame status` shows the settings in use.

## Step 2 (after the numbers; not this builder)

Candidates, to be chosen by measurement on the Go with someone in view:
1. Lower rates and switch off what the cat does not use (cheap; does not remove long frames).
2. CPU delegate, so model runs stop waiting on the GPU (one setting once 1c exists).
3. Run the models in a Worker (`perception/src/browser/tasks.ts` describes the path): the only option that takes the work off the drawing thread. Bigger job.
4. Read the 360p stream (`ch3`) instead of 720p (less decode and upload work; the models scale the picture down anyway).

## Tests

- `living-frame`: unit tests for the heartbeat body with and without `senses` / `frame`, for each new page option (range, 0 = off, bad values ignored the way other options are), and that the options reach `createPerception`. Type-check clean; existing 118 tests keep passing.
- `kiosk`: tests for the page-settings reader (file, `--page`, precedence, refusals, `kiosk=1` protected), for the address Chrome is launched with, for the status line, and that an old heartbeat without the new fields still renders. Existing 130 keep passing (`node --test test/*.test.mjs`).
- `perception`: no change expected; if anything is touched, its 150 tests keep passing.

## Safety while building

- The owner's frame is running (launcher pid 69493) and the owner is about to test it with the lid shut. Do not stop, restart or signal it or anything it started. Never kill by name.
- **Do not write into `living-frame/dist`**: the running kiosk page is served from it, and a reload would pick up half-tested code. For a build check use another output folder (`vite build --outDir <scratch folder>`), and remove it afterwards.
- No frame instance that opens Chrome on the Go. A test instance must use its own `FRAME_INSTANCE_DIR` and test ports with `--no-chrome` or `--headless`, `--no-camera` or `--fake-camera`, `--no-homekit`; stop only what you started. Do not connect anything to the G100 (it takes one client, and the owner's frame is that client).
- Never open, read or print `director/.env.local`, `kiosk/camera.local.env` or anything in `homekit/.persist/`. Never run `./frame homekit`, `npm run start:live` or `npm run bench`. No paid calls. Do not move the mouse pointer by script.
- Files this job owns: `living-frame/src/**` and its tests and README/HANDOFF, `kiosk/lib/**`, `kiosk/frame.mjs`, `kiosk/test/**`, `kiosk/frame.config.example.json`, `kiosk/README.md`, `kiosk/HANDOFF.md`. `perception/**` only if a number or option is truly missing. Nothing in `director/`, `homekit/`, `character-lab/`, `shared/`.

## How the orchestrator checks

All suites and type-checks; read the heartbeat and settings code; rebuild `living-frame/dist` and restart the frame once the owner's lid test is done; read the new status line with the real camera and someone in view; then try the settings one at a time (defaults, `senseDelegate=cpu`, lower rates) and write the numbers here before choosing step 2.
