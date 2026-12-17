# Handoff: the weather show on the Looking Glass Go (paused 01 Dec 2026, 11:46 EST)

Written by the orchestrator (Claude Opus 5.5) when the owner said "pause the agent and write a handoff md". The step 3 builder was stopped in the middle of a rework. Nothing it did after the last commit is committed.

Read first: `NEXT-SESSION.md` for the standing rules (money, camera password, Apple Home, processes, the pointer, privacy). The plans are `PLAN-weather-show.md`, `PLAN-go-player-features.md` and `PLAN-clean-clip-changes.md`; the end of each holds a dated progress log.

## What is done (all committed, 24 commits on 01 Dec)

**The Go's player: our own build, permanent.**
- The Go runs OpenGlass 1.1.1 with our build of its player, `lkg-player` 0001+0002 (sha256 `0e5ee2b9…`). The original is kept as `lkg-player.stock` (`f3fdfabd…`). The owner installed it with `go-player/install-permanent.sh`.
  - **0001:** a per-clip `"repeat": N` in the clip's sidecar.
  - **0002:** finished clips made on the Mac play like the Go's own prepared clips. They need no preparing on the Go and have no black between clips. They must be **1472 wide** (picture in columns 0-1439, black on the right) and carry a sidecar `{"finished": true, "repeat": N}`. A 1440-wide clip falls back to the video layer and flashes black between clips (measured).
- **Build recipe:** `go-player/` (`build.sh`, `Dockerfile`, `patches/`, `README.md`, `HANDOFF.md`). It builds in Debian 13 arm64 under colima.
  - `colima` and `docker` are installed with Homebrew, about 3.6 GB in all.
  - Colima is stopped.
- **SSH host keys are now permanent**, so the Mac connects after a restart with no warning. Tested across a restart.

**The loop maker** (`loops/make-loop.mjs`).
- `--interlaced` now also writes `<name>-interlaced-<views>v-go-1472x2560.mp4`, the file for the Go.
- New options: `--page`, `--no-cat`, `--action none|tap`, `--still`, `--codecs`, `--repeat`.

**The weather hologram** (step 1, approved by the owner).
- **The look:** a metal projector puck, a cone of cyan light, and a two-digit 3D temperature with scan lines, turning slowly. The high is on the front, the low on the back.
- **Weather:** rain, snow, and clear.
  - **Clear** is sunlight cast from the top left through the open top: the right wall lit, the left wall in shade, and a soft shadow line from the left wall's top edge.
  - **Not wanted by the owner:** a visible sun disc, streaks across every wall, or 3D shafts in the air.
- **Where the code is:** `living-frame/src/scene/weather.ts`. It is offline only (`weather=1&hi=&lo=&wx=&turn=`), and the live frame is unchanged.

**The cat** (step 2, approved by the owner).
- **The shoulder tear is fixed.** Cut-outs keep the elbow and knee from bridging. The wave also holds the paw nearer the cheek.
- **The tap:** a new offline action, `--action tap --page button=1`. It is 3.6 s long and starts and ends sitting.
- **Notes:** `character-lab/entries/ember/HANDOFF.md`.
- **The live frame** on the Mac is stopped. It gets the repair at its next restart; nobody has checked it there.

## What is on the Go now

- **The first version of the six-clip show** (step 3), from the stopped builder, playing with `slideshow_duration=1`:

  | Clip | Repeat |
  |---|---|
  | `01-sleep` | 4 (about 27 s) |
  | `02-wake` | 1 |
  | `03-digits-on` | 1 |
  | `04-weather` | 2 |
  | `05-digits-off` | 1 |
  | `06-return` | 1 |

- **The owner watched it:** "the cat has been moved farther away from the front of the screen, which makes it more blurry". The hologram number "looks pretty good". This version is to be replaced.
- **`held/` on the Go:** step 1's show (`held/step1-show/`), older tests, `lkg-player.stock`, and the settings backups (`lkg-menu.conf.before-step3` and others). To put step 1's show back, see the end of `weather-show/HANDOFF.md`.
- **Go facts:**
  - Reach it with `ssh -i ~/.ssh/living_frame_go lkg@lkg.local`.
  - The menu restart is the only sudo that needs no password: `sudo -n systemctl restart lkg-menu.service`.
  - `systemctl poweroff` works without a password; a restart needs the owner's password (`sudo reboot`, typed by the owner).
  - Copying runs at about 1 MB/s.

## The paused work: step 3 rework (uncommitted)

**What the owner asked for**, in order (also in `PLAN-weather-show.md`, "the owner's changes to step 3"):
1. **The cat stays at its normal home depth, near the glass**, the same as in the live frame and the tap clip. Never push it back to make room.
2. **The tap and the projector:** the cat taps the button, and the projector rises **beside** the cat, near the centre. The owner said "next or in front"; I chose beside, because in front would stand between the cat and the glass.
3. **While the cat is there:** only a small, gently pulsing "loading" light at the emitter.
4. **Once the cat has gone through the wall:** the light expands into the full cone. Then the digits scan in (clip 03).
5. **The number and the full cone stay as they are.**

**What the builder had done before it was stopped** (files dated about 11:24 to 11:44 EST):
- A timeline mode for the loop maker: `loops/lib/timeline.mjs`, `weather-show/show-timeline.json`, `living-frame/src/scene/showTimeline.ts`.
- Show motion for the cat (`character-lab/entries/ember/acting.ts`, `brain.ts`, `index.ts`) and for the hologram (`weather.ts`, `weatherLayout.ts`, `tapButton.ts`, `offline.ts`, `main.ts`, `cat/host.ts`).
- Tests (`showTimeline.test.ts`, `showCat.test.ts`, `timeline.test.mjs`).
- Notes at the end of `weather-show/HANDOFF.md`.
- The first version already had a loading light and a projector "parked" behind the cat that glides to the middle.
- **Its last words:** "Now the timings with the cat back at the glass, and clearance for candidate parking places behind it (scratch simulation)."

**State of the code now:**
- The loop maker's tests pass (47).
- The page's tests: 210 pass, but **one test file fails to load**: `test/showTimeline.test.ts` stops with "hologram.loading must be [from, to) whole frames". `weather-show/show-timeline.json` has not yet been updated to match the changed `showTimeline.ts`.
- The cat bench was not re-run after the rework started.
- `git status` lists 14 changed and 6 new files. None is committed. Review them before committing.

**The first version's outputs** are in `loops/out/weather-show/` (git-ignored): the six clips with sidecars, `weather-show-joins-centre.png`, `weather-show-checks-views.png`, `weather-show-manifest.json` and the report.

**Known issues from the builder's notes:**
- In view 0, the parked beam passes in front of the sitting cat's tail.
- The awake cat breathes at the doze's slower rhythm.
- A faint pulse every 2 s is possible in the still doze, from keyframes every 60 frames. If it shows, use a longer keyframe interval for still clips.
- The cat's random idle moments change the leave and return timing slightly between renders.

## Next, in order

1. **Finish the step 3 rework** as above, with one Opus 5.5 builder. Brief it to read this file, the step 3 sections of `PLAN-weather-show.md` and the end of `weather-show/HANDOFF.md`.
   - **Before it leaves the Go:** it should move old clips out of `media/` only right before it restarts the menu. Moving them earlier makes the Go show a yellow warning sign until the restart (seen on 01 Dec).
   - **The sleep clip:** keep it short (one breath, 4 to 8 s), so that a future presence wake can jump in at any repeat.
2. **Review:** the join sheet, centre and outer views, all tests and the bench. Then the owner watches the show on the Go.
3. **Step 5, the daily job on the Mac:**
   - Fetch New York's forecast in Fahrenheit (a free public service; no paid or AI calls).
   - Render clips 03, 04 and 05 with the day's numbers, copy them to the Go and restart the menu.
   - If the Mac was asleep, do not show stale numbers. That needs a fallback; it is not designed yet.
4. **Later, when the owner has the Everything Presence Lite:**
   - a "wake now" command in our player, finishing the current sleep repeat and then going to `02-wake`;
   - a small listener on the Go (installed once with the owner's password);
   - the sensor's ESPHome set up to message the Go over Wi-Fi.
   - The same signal could switch to a dim sleeping clip when the room is empty; the Go cannot turn its screen off.
5. **Still to check, from 30 Nov:** the owner's "artifact almost like on the screen in front of the cat" (`NEXT-SESSION.md`, "DO NOT FORGET" item 2). Not seen since the switch to quilt and finished clips. Ask the owner whether it is still there.

## Owner preferences learned today

- **Show visible changes early** (stills on the Go, then films). The owner judges on the Go itself.
- **Light must "make sense"** physically: from one direction, cast on surfaces, with no decorative streaks or shafts in the air.
- **The cat must sit near the glass,** where the Go is sharp. Depth comes from the projector, the cone and the walls, not from moving the cat back.
- **Models:** Opus 5.5 does the building; the owner switched this session to Opus 5.5 and asked for Opus 5.5 throughout. The owner is short of usage: keep briefs and reports tight.

## Update, 01 Dec 2026, 12:33 EST: the paused rework is finished (orchestrator, Fable 5.2)

The step 3 rework described above was finished by one Opus 5.5 builder, reviewed and committed as `323e95a`. The new six clips are on the Go. "The paused work" and item 1 of "Next, in order" are done; the state and what the owner still has to judge are at the top of `NEXT-SESSION.md`. One departure from the owner's wording: the projector rises on the cat's left once the cat has stepped away, not while it sits, because the sitting cat and its tail leave no room for the 2.6 cm puck at the glass.
