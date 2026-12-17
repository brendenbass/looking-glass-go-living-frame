# perception: handoff

## 2026-11-28, about 12:00 (floor revised 12:08; jitter figure 12:45): an easier wave, with a pixel floor, and a record of near misses (builder W)

From `PLAN-activity.md`, part 3 and review points 3, 4 and 6 (Opus 5.5), then two follow-ups from
the orchestrator: the floor set for 2 px of jitter and made a page setting (12:08); after the
owner's first real numbers, the shoulder-width threshold made a page setting too and the record
taught to report jitter and back-and-forth (12:45). Only `perception/` and
`living-frame/` were edited. Nothing was built, started or restarted; type-check and unit tests
only.

**Detector** (`src/core/wave.ts`, defaults in `src/core/config.ts`):

| | before | now |
|---|---|---|
| wrist above the elbow by | 0.15 SW | 0.05 SW (level with it, or a little above) |
| swing between turning points | 0.40 SW | 0.28 SW, **and at least 16 px** (new `minSwingPx`) |
| reversals | 3 | 2 |
| within | 1.6 s | 1.6 s (unchanged, see below) |

- **Why 16 px.** The floor keeps landmark jitter from counting where 0.28 SW is only a few pixels
  (far away, and more so with the G100's wide lens). It is set for **2 px** of per-frame jitter:
  a still raised hand gives no wave in 40,000 synthetic seconds from 16 px up (15 px: 10). 16 px
  is the first value with none, kept without a further margin because 17 px would make a 2.5 Hz
  wave on the G100 at 4 m larger than before (14 cm against 13).
- **Why not 5 px of jitter**, as the first version (40 px) assumed: holding 5 px needs 38 px, which
  made waves on the G100 at 2 to 4 m larger than before (22 to 45 cm). The old settings never met
  5 px there either (5 to 22 false waves per 400 s), and a false wave is cheap: the detector
  disarms after firing until the hand has been lowered, so a person gets at most one per raise.
  The owner accepted more false waves. At 5 px the 16 px floor gives a false wave in some raises
  far away (test/wave.test.ts documents the counts).
- **The window stayed 1.6 s**, not the plan's 2.0 s: with two reversals the window only limits
  how far apart they are, so 2.0 s adds only "waves" slower than 0.3 Hz (and slow arm sways).
- The floor binds beyond about 2.4 m on the G100 (120°) and 6 m on a 70° camera. Measured smallest
  wave caught on the G100: about 9 to 11 cm side to side at 2 m, 10 to 12 cm at 3 m, 12 to 15 cm
  at 4 m (before: 15 to 19, 14 to 20, 13 to 21).
- **Both thresholds are settings**: `core.wave.minSwingPx` and `core.wave.minSwingSW`; the living
  frame passes them from `?waveMinPx=` and `?waveMinSW=` (the launcher's
  `--page "waveMinPx=10&waveMinSW=0.15"`). The library defaults stay 16 px and 0.28 SW.
  **Tuning from real numbers**: (1) hold a raised hand still for a few seconds at the usual
  distance and read the last record's `jitterPx` in `./frame status` (heartbeat
  `senses.wave.last.jitterPx`); set `waveMinPx` to about 6.5 × that, rounded up (the synthetic
  ratio: 16 px for 2.45, 38 px for 6.1). (2) Set `waveMinSW` a little below the `swingSW` of the
  owner's near misses that show a real back-and-forth (`swingsAtHalf` of 2 or more). (3) Check
  the distance: the larger of `waveMinSW` and `waveMinPx / shoulderPx` is what decides there.
  Note that `swingSW` is the largest excursion of the whole episode (it includes the arm going up
  and coming down, and the jitter's own spread), so it reads high for small swings.

**Near misses** (numbers only): `ArmEpisode` per raised-arm episode (arm up to arm down, a stall,
or the person leaving): `swingSW` (largest swing between turning points), `swings` (most
reversals inside the window at once), `shoulderPx` (mean while up), `neededSW` (the larger of
minSwingSW and minSwingPx / shoulderPx), `counted`, `why` ("" when counted; otherwise one of
"swing 0.21 of 0.28", "too far: shoulders 35 px" (big enough in SW, under the floor), "1 swing of
2", "arm not above elbow long enough" (under 0.6 s), "just counted a wave" (the other arm, or again
within the cooldown)). Raises under 0.25 s are not reported. Added at 12:45:
- `jitterPx`: x = the wrist's horizontal position relative to the shoulder midpoint, in pixels
  (the signal the detector thresholds); samples within 0.3 s of the episode's first and last
  raised sample are left out; `jitterPx = 1.4826 × median(|x[i] − x[i−1]|) / √2` over the
  consecutive remaining samples (at most the latest 256), i.e. the median absolute frame-to-frame
  difference scaled to the standard deviation of one sample for Gaussian noise. NaN when fewer
  than 3 differences remain (an episode under about 0.85 s at 12 results a second). A still hand
  reads the camera's jitter: in the synthetic tests 1.22 × the per-landmark jitter (the wrist's
  plus the shoulder midpoint's); a moving hand adds its motion (an under-threshold wave reads
  about 3 to 4 px at 60 px shoulders).
- `swingsAtHalf`: like `swings` (most reversals inside the rolling window at once, same 120 ms gap
  rule) but counted by a second zig-zag at half the threshold in use. The detector's own count and
  what fires are untouched. `CoreSinks.onArmEpisode`, and
`Perception.onArmEpisode(cb)` in the browser layer; the type is exported from `src/index.ts`. The
engine marks one arm's episode counted per wave event.

**Tests**: 150 -> 173 (12:45: the jitter figure for a still hand at 0, 2 and 5 px on both cameras,
the 0.3 s trims, NaN for a short episode, `swingsAtHalf` for a near miss, a single movement and a
counted wave, and `minSwingSW` as a setting). `test/wave.test.ts`: smaller, shorter and lower waves now caught, and a 12
cm wave on the G100 at 2 and 3 m (each checked against the old settings in the same run); the
16 px floor (through the core, in the detector, and as a setting); no wave from a still raised
hand with **2 px** of jitter at 1 to 4 m on both cameras (and the laptop 4 m test, formerly 5 px,
now 2 px); one test that documents what 5 px does (counts in its comment) and checks only that a
person never gets more than one wave per raise; seven episode tests (each reason, the blip, both
arms, leaving with the arm up). Two unit tests that encoded "3 in 1.6 s" now pin their own config
or follow the defaults. `test/browser.test.ts`: `onArmEpisode` delivers. Test helpers: `synth.ts`
gains a free arm pose (`kind: "at"`), `harness.ts` collects `episodes`.

Found on the way, not changed: under 5 px of jitter on a small person (the G100 at 3 m) the tracker
sometimes splits one person into two tracks (extra `person_entered`), and each can wave once.

Synthetic sweeps (before and after tables, false-wave runs, the floor sweep) are scripts in a
scratch folder that may be cleared:
`/tmp/scratchpad/wave/`
(from that folder: `SWEEP=sweep/after.test.ts /Users/you/holographic-frame/perception/node_modules/.bin/vitest run --config vitest.config.ts`;
`before.test.ts` runs the same against a copy of the code from before this change, and
`floor.test.ts` the floor sweep with `NOISE=2`; results land there as JSON).

**Not verified**: nothing with a person in front of a camera. The real jitter of the G100, and
what real waves look like in these numbers, will show in the page's heartbeat (`senses.wave`)
once the page is rebuilt and the frame restarted with the owner's go-ahead.
