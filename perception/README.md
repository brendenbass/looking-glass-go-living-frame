# Living-frame perception

Camera and microphone perception for the living frame, entirely in the browser. It turns a
webcam (or any `MediaStream`) into:

- a continuous **`ViewerState`**: where people are (angle, elevation, rough distance, facing,
  approach speed, held-through-dropout) and who the cat should attend to, plus, with the
  microphone on, a smoothed sound **level** and a **speaking** flag; this is for reflexes and
  stays in the page;
- discrete **`PerceptionEvent`s** for the director: `person_entered`, `person_left`,
  `person_lingering`, `person_approaching`, `gesture`, `sound`, and (optional, off by default)
  `heard`;
- a **`PerceptionStatus`** that says whether the camera and microphone are actually working, so
  "nobody is here" can be told apart from "the camera stopped".

The types are the shared contract, `../shared/protocol.ts` (imported, not copied).

## Privacy

- No camera frame and no audio is stored, copied out of the page or sent anywhere. MediaPipe
  reads the `<video>` element directly; audio exists only in short in-memory buffers (the
  AudioWorklet's 21 ms hops, a ~1 s rolling window, and the copy handed to the classifier).
- What leaves the module: landmark-derived numbers, the sound level and speaking flag, sound
  labels, and, only if `audio.heard.enabled` is set, short text recognised **on the device**.
- The microphone is never opened unless `audio.enabled` is true. `stop()` (and
  `setAudioEnabled(false)`) stop the microphone track, releasing the device (set
  `audio.releaseMicrophoneOnStop: false` if your page wants to keep it).
- Network traffic: only the model and WASM downloads listed under "Models" below. No
  analytics, no telemetry.
- Speech to text never uses a cloud mode; see "On-device speech to text".
- A network camera (the living frame's Aqara G100, see below) is no different for this library:
  its picture and sound reach this computer over the home network, are handed to the library as
  an ordinary `MediaStream`, and from then on stay in the page exactly like a webcam's. Nothing is
  stored, and nothing is sent back out or anywhere else.

## Network cameras

The library takes any `MediaStream`, so a camera on the home network works as well as a webcam
once its stream is in the page. The living frame (`../living-frame`, `src/viewer/whep.ts`)
receives the G100's stream over WebRTC from a relay on the same computer (WHEP) and passes the
video track as `source` and the audio track as `audio.source`; no change to this library was
needed. Three things differ from a webcam:

- **Field of view.** Measure it with the camera where it will stay (the demo page's helper takes
  the width between two objects at the picture's edges and their distance from the camera). The
  G100 is sold as a 140 degree lens, probably measured corner to corner and with fisheye-like
  distortion; the geometry here assumes a plain (pinhole) lens, so angles near the picture's
  edges will be less accurate than near the middle.
- **Sound in Chrome.** A remote WebRTC audio track gives silence to Web Audio unless the stream
  is also playing in a media element. The living frame keeps it in a muted `<audio>` element
  (nothing is heard); without that, this library's level meter reads silence (checked in Chrome
  156: peak 0.000 without the element, 0.365 with it).
- **Stalls.** A network stream can freeze. The camera side reports `stalled` as for a webcam;
  the living frame then opens a fresh connection after about 5 s.

## Run the demo

```sh
cd perception
npm install
npm run dev          # http://localhost:5174 (strictPort)
npm test             # unit tests (synthetic landmarks and audio, MediaPipe mocked)
npm run typecheck
npm run build        # builds the demo into dist/
```

Open the page in Chrome, tick Camera and/or Microphone, press Start, and work through the two
checklists on the page (also below).

## Use it from another Vite project

The library is consumed as TypeScript source; there is no separate library build.

1. Install this folder's dependencies once: `cd perception && npm install`. Imports such as
   `@mediapipe/tasks-vision` inside `perception/src` are resolved from `perception/node_modules`.
2. Import the entry by relative path:

   ```ts
   import { createPerception, type ViewerState, type PerceptionEvent } from "../perception/src/index";
   ```

3. In the consuming project's `vite.config.ts`, let the dev server read the two sibling folders,
   and bundle workers as ES modules (the sound classifier runs in a module Worker):

   ```ts
   export default defineConfig({
     server: { fs: { allow: [".", "../perception", "../shared"] } },
     worker: { format: "es" },
   });
   ```

4. TypeScript: the sources compile under `strict` plus `noUncheckedIndexedAccess`, with
   `moduleResolution: "bundler"`. If your tsconfig turns on stricter flags that this code does
   not use (for example `exactOptionalPropertyTypes`), the imported files are checked with them
   too.

Minimal use:

```ts
const camera = await navigator.mediaDevices.getUserMedia({ video: { width: 1280, height: 720 } });
const mic = await navigator.mediaDevices.getUserMedia({
  audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
});

const perception = createPerception({
  source: camera,                    // or a playing <video>; omit for microphone only
  cameraHorizontalFovDeg: 70,        // measure it (helper on the demo page)
  audio: { enabled: true, source: mic },
});

perception.onViewerState((s) => reflexes.update(s)); // same object every time; copy to keep it
perception.onEvent((e) => director.send(e));
perception.onStatus((st) => director.sendStatus(st));
await perception.start();
// ...
perception.stop();     // reports "off", then person_left for anyone present, releases the mic
perception.dispose();  // also closes the models
```

## Options (`createPerception`)

| Option | Default | Meaning |
|---|---|---|
| `source` | none | Camera: `MediaStream` or `<video>`. Without a video track the camera side is off. |
| `cameraHorizontalFovDeg` | 70 | Horizontal field of view of the frames. Needed for angles and distance. |
| `mirrored` | false | True if the frames are already mirrored. `getUserMedia` frames are not. |
| `cameraYawOffsetDeg` / `cameraPitchOffsetDeg` | 0 | Camera axis relative to the display's centre line (pitch positive = tilted up). |
| `delegate` | "GPU" | MediaPipe vision delegate; falls back to CPU if the GPU cannot start. |
| `pose` | on, 12/s, lite | `{ enabled, hz, model: "lite" \| "full" \| "heavy", ...confidences }` |
| `gestures` | on, 6/s, 2 hands | Runs only while someone is present. |
| `faces` | on, 5/s | Runs only while someone is within 2.5 m; used for `facing` and distance. |
| `audio.enabled` | **false** | Microphone side. Nothing is heard unless true. |
| `audio.source` | from `source` | Stream with the microphone track (can be separate from the camera). |
| `audio.classifier` | on, Worker | `{ enabled, useWorker, windowMs: 975, scoreThreshold: 0.02 }` |
| `audio.heard` | **off**, "en-US" | `{ enabled, lang }`, on-device speech to text (see below). |
| `audio.releaseMicrophoneOnStop` | true | `stop()` stops the microphone track. |
| `models` | Google hosting | Override any URL to self-host (see "Models"). |
| `core` / `audio.core` | see source | Every threshold, with its reason: `src/core/config.ts`, `src/core/audio/config.ts`. |

Run-time controls: `setTaskEnabled`, `setTaskRate`, `setCamera`, `setAudioEnabled(on, stream?)`,
`setHeardEnabled(on)`, `speechAvailability()`, `installSpeechPack()` (call from a click).

## Outputs

**ViewerState** (published after every pose result, about 12/s; with only the microphone, at
the same cadence from the audio side). The object and its people are reused, not reallocated;
copy with `cloneViewerState` if you keep one. `sound` is present only while the microphone side
is running, so a stalled microphone is never latched.

**Events**

| Event | When |
|---|---|
| `person_entered` | A new person seen in 3 consecutive pose results (about 0.25 s). `count` is after the event. |
| `person_left` | Not seen for 2 s, or the camera stalled, or `stop()`. `visitSeconds` runs from arrival to last detection. |
| `person_lingering` | After 8 s present, then every 60 s. |
| `person_approaching` | Approach speed of 0.35 m/s or more for 0.5 s, within 8 m; re-armed after stopping. |
| `gesture` | `wave` from the pose (wrist level with the elbow or above it, swinging sideways back and forth twice within 1.6 s by at least 0.28 shoulder widths and at least 16 px, `core.wave.minSwingPx`; once per raise of the arm); `thumbs_up`, `thumbs_down`, `point` (pointing up), `open_palm` (held still 0.7 s), `victory` from MediaPipe's gesture recogniser. |
| `sound` | A classified sound (table below) or `loud_noise`. Each label has a threshold, a minimum duration, a re-arm-after-absence time and a cooldown, so a long laugh or a song is one event. `speech` fires once when someone starts talking after 4 s of quiet. |
| `heard` | Only if enabled and on-device recognition is available: a short phrase (at most 8 s, after at least 1 s of quiet), trimmed to 120 characters at a word boundary. |

**Raised-arm episodes** (`onArmEpisode`, not part of the director contract): when an arm that was
up comes down, its numbers only: largest swing (shoulder widths, including the arm's travel going
up and coming down), reversals counted (`swings`) and how many there would have been at half the
threshold (`swingsAtHalf`: several means a real back-and-forth that fell short on size, 0 or 1 a
single movement), shoulder width in pixels, the swing that was needed at that size, a jitter
figure (`jitterPx`, below), whether it counted as a wave, and if not, why ("swing 0.21 of 0.28",
"1 swing of 2", "too far: shoulders 37 px", "arm not above elbow long enough", "just counted a
wave"). Raises shorter than 0.25 s are not reported. For counting near misses; nothing else is
kept.

`jitterPx`: x is the wrist's horizontal position relative to the shoulder midpoint, in pixels
(the signal the detector thresholds); samples within 0.3 s of the episode's first and last raised
sample are left out; then `jitterPx = 1.4826 × median(|x[i] − x[i−1]|) / √2` over consecutive
remaining samples (the median absolute frame-to-frame difference, scaled to the standard deviation
of one sample for Gaussian noise; at most the latest 256 samples). NaN when fewer than 3
differences remain (an episode under about 0.85 s at 12 pose results a second). For a still hand
it is the camera's jitter: with independent per-landmark jitter of σ pixels it reads about
1.22 σ (the wrist's σ plus the shoulder midpoint's σ/√2). A moving hand adds its motion.

**The wave's pixel floor** (`core.wave.minSwingPx`, default 16): far from the camera 0.28 shoulder
widths is only a few pixels, the size of the pose model's own jitter, so a swing must also be this
many pixels. 16 px is what 2 px of per-frame landmark jitter needs (no false wave from a still
raised hand in 40,000 synthetic seconds; 5 px of jitter would need 38 px). It binds beyond about
2.4 m on a 120° camera. To tune it for a real camera: hold a raised hand still for a few seconds
at the usual distance and read that episode's `jitterPx`; set the floor to about 6.5 × `jitterPx`
(rounded up). That ratio is what the synthetic sweeps show: zero false waves needed 16 px at a
`jitterPx` of 2.45 (2 px landmark jitter) and 38 px at 6.1 (5 px). The threshold in shoulder
widths (`core.wave.minSwingSW`, default 0.28) can be set too; a wave must clear both, so at a given
distance the larger of `minSwingSW` and `minSwingPx / shoulderPx` decides. The living frame
passes them as `?waveMinPx=` and `?waveMinSW=`.

**Status**: each side (camera, microphone) is `starting`, `ok`, `stalled` or `off`. The overall
state is the worst of the sides that are on, and `off` only when both are. The note always says
what each side is doing, for example `camera running; microphone stalled (no microphone audio
for 1.5 s)`. A camera stall is reported before the `person_left` events it causes.
`sensorStatus` gives each side separately.

**Stats** (live object): per vision model the inference ms, achieved rate and errors; source fps,
dropped frames and deferred runs; and `stats.audio` with the level, noise floor, silent flag,
classifier location (Worker or main thread), model size, inference ms per window, achieved rate
and the number of runs skipped because the room was silent.

## Sound labels

Classification uses YAMNet (521 AudioSet classes) through `@mediapipe/tasks-audio`. Several
YAMNet classes map to one contract label; matching ignores case and punctuation.

| Contract label | YAMNet classes | Notes |
|---|---|---|
| `speech` | Speech; Child speech, kid speaking; Conversation; Narration, monologue; Babbling; Whispering | Shouts and a TV crowd ("Hubbub") are deliberately not speech. |
| `laughter` | Laughter; Baby laughter; Giggle; Snicker; Belly laugh; Chuckle, chortle | |
| `singing` | Singing; Choir; Yodeling; Chant; Mantra; Child singing; Synthetic singing; Rapping; Humming | |
| `music` | Music; Musical instrument; Song; Background music; Theme music; Jingle (music); Lullaby | One event per song (15 s re-arm, 60 s cooldown). |
| `clap` | Clapping; Applause; Hands | |
| `finger_snap` | Finger snapping | Short and quiet: often missed. |
| `whistle` | Whistling; Whistle | |
| `kiss` | none | **Not produced.** AudioSet has no kiss class. |
| `meow` | Meow; Cat; Caterwaul; Purr | |
| `dog_bark` | Bark; Dog; Yip; Bow-wow; Howl; Canidae, dogs, wolves | |
| `doorbell` | Doorbell; Ding-dong | Electronic chimes may score as "Chime"/"Ding" instead (not mapped: too generic). |
| `knock` | Knock | Quiet knocks may not open the silence gate. |
| `loud_noise` | from the level meter | A sudden jump at least 20 dB above the noise floor that the classifier does not name within 1.5 s. |

The level meter is relative to the room: the noise floor is the quietest moment of the last 8 s
(talking has gaps, so it does not lift the floor; a fan does), and the level is 0 within 3 dB of
the floor and 1 at 43 dB above it. `speaking` is voice-band activity (250 Hz to 3.5 kHz, on after 120 ms,
off after 500 ms), vetoed when the classifier clearly says the sound is not speech. The
classifier runs at most every 0.5 s and never while the room is silent.

## On-device speech to text (`heard`, optional)

Off by default. When enabled it uses Chrome's Web Speech API **only in its on-device mode**:

- The session sets `processLocally = true`. The specification requires that recognition "MUST
  be performed locally" in that mode, and that it fails (`service-not-allowed`) rather than
  using a server; current Chromium disables cloud fallback when the flag is set and reports
  `language-not-supported` if the local engine is unavailable.
- A session is started only if the browser has the `processLocally` attribute and
  `SpeechRecognition.available({ langs, processLocally: true })` answers `"available"`. In any
  other browser the feature stays off. (Chrome's default mode sends audio to Google; it is never
  used.)
- The on-device language pack (about 60 MB, shared by all sites) is installed once with
  `installSpeechPack()`, which must be called from a click.
- Chrome's on-device engine reports a fixed confidence of 1, so text is also dropped unless the
  sound classifier agreed it was speech, the utterance was short and followed a pause, and the
  text has letters.

Not verified on hardware here. Test it with Wi-Fi off.

## Models and network

| File | Host | Size |
|---|---|---|
| Pose landmarker lite (full, heavy optional) | storage.googleapis.com | 5.8 MB (9.4, 30.7) |
| Gesture recogniser | storage.googleapis.com | 8.4 MB |
| Face landmarker | storage.googleapis.com | 3.8 MB |
| YAMNet audio classifier | storage.googleapis.com | 4.1 MB |
| tasks-vision WASM 1.2.3 | cdn.jsdelivr.net | 14.7 MB |
| tasks-audio WASM 1.2.3 | cdn.jsdelivr.net | 22.0 MB |

Everything is fetched at run time (and cached by the browser), never stored in this folder.
All URLs are in `DEFAULT_MODEL_URLS` (`src/config.ts`); to self-host, copy the files (the WASM
is also in `node_modules/@mediapipe/*/wasm`) and pass `models: { ... }`.

## Threads and cost

- Vision models run synchronously on the main thread, scheduled after the animation frame, at
  most one per frame, at throttled rates, and only when useful. The demo shows the
  milliseconds per run.
- Audio level and voice band are computed per sample in an **AudioWorklet** (audio thread).
- The sound classifier runs in a **module Worker** (MediaPipe's loader supports workers), on
  ~1 s windows, at most twice a second, and not at all while the room is silent. If the Worker
  cannot start it runs on the main thread; `stats.audio.classifier.where` says which.
- YAMNet: 3.7 M weights, 69.2 M multiplies per 0.96 s window (TensorFlow's YAMNet README); the
  measured time per window is in `stats.audio.classifier`.

## Owner checklists

Camera:

1. Turn macOS Center Stage off (it crops and pans, which breaks the angle).
2. Start the camera. Pose should go ready within a few seconds and its achieved rate should be near the target.
3. Walk into view: one `person_entered` with `count: 1`. Stand still 8 s: one `person_lingering`.
4. Stand centred: `angleDeg` near 0. Step to your right: it goes positive and your dot moves right on the map.
5. At a measured 1 m and 2 m, `distanceM` should be within about 20% (it assumes adult shoulders).
6. Look at the screen: `facing: true`. Turn your head well away: false.
7. Wave: exactly one `wave`. A still raised hand: nothing. Thumbs-up: one `thumbs_up`.
8. Walk toward the screen from the back of the room: one `person_approaching`.
9. With two people, focus should not flip back and forth; it moves to whoever waves.
10. Leave: `person_left` about 2 s later, with a sensible `visitSeconds`. Step half out of view: `coasting` then recovery with the same id.
11. Tick "Freeze video": the pipeline turns stalled ("no camera frames") before the `person_left` lines. Untick: ok. Stop: off.
12. Crouch and stand: `elevationDeg` goes down and up.
13. Compare CPU and GPU, and lower rates, against Max ms and inference ms per second.

Microphone:

1. Tick Microphone (with or without Camera) and Start. The note should say "microphone running".
2. Stay quiet for 10 s: the floor settles, the meter sits near zero, "silent: classifier idle" shows, classifier runs stay flat, and no events appear.
3. Clap once: one `sound: clap`, and not also `loud_noise`. Snap: `finger_snap` if YAMNet catches it.
4. Laugh for several seconds: exactly one `sound: laughter`.
5. Whistle a tune: one `sound: whistle`.
6. Start talking after a quiet spell: one `sound: speech` and the speaking pill lights. Keep talking with short pauses: no more speech events. Be quiet 5 s and talk again: one more.
7. Play a song: one `music` (maybe one `singing`) for the whole song, and speaking stays off.
8. A sudden bang (drop a book, slam a door): one `loud_noise` about 1.5 s later.
9. Turn on a fan: after about 10 s the floor rises and the room reads silent again.
10. Untick Microphone or press Stop: the macOS microphone indicator goes off and the note says "microphone off".
11. Optional: tick "On-device speech to text"; install the pack if asked; after a pause say a short phrase: one `heard` event. A long monologue gives none.

## Code layout

- `src/core/`: pure logic, no DOM and no MediaPipe (tracker, geometry, wave, gestures, facing,
  focus, events engine; `audio/` level meter, labels, transcript gate, audio engine; status).
  All of it is unit-tested with synthetic input.
- `src/browser/`: MediaPipe and browser glue (vision tasks, video source, scheduler; audio
  input and worklet, classifier Worker, on-device speech, audio pipeline; `createPerception`).
- `src/demo/`: the demo page.
- `test/`: synthetic people and audio, and the tests.
