# Plan: what is left of the speed review

Written by the orchestrator (Claude Fable 5.2) on 04 Dec 2026, 09:44 EST. Roles, as the owner set them: Fable 5.2 plans and reviews; Opus 5.5 builders do the work, each in its own git worktree. The owner said to start.

## What the owner asked (04 Dec)

"plan out what's left of the speed review list. Use work trees where it makes sense. Plan this out with Fable 5.2. Execute it with Opus 5.5." And, for all of today's plans: "you can go ahead and start work on that."

The list is `reports/speed-review/SUMMARY.md`. Group 1 (the four safe changes) is done and running.

## What is left, and what happens to each

| Item | Decision | Where |
|---|---|---|
| **Quick-look command:** a still or a few seconds of a scene on the Go in about a minute, then the show back | **Build now** | worktree "tools" |
| **One Go toolbox:** a command each for status, putting a clip on, setting the show aside and back, what is playing, the frame check, trying a player | **Build now** | worktree "tools" |
| **Builders' tools kept in the project,** out of the scratch folders a restart clears | **Build now** | worktree "notes" |
| **Short "state now" page,** with the history moved to an archive | **Build now**, from the draft `reports/speed-review/proposed-STATE.md` | worktree "notes" |
| **The beam's width,** so the wake clip can be stored | **Build now**, as part of the new hologram (same code) | `PLAN-hologram-v2.md` |
| **Live preview page:** play and scrub a scene on the Mac | **Build now**, with the snow globe, whose builder needs it first | `PLAN-snow-globe.md` |
| **The Mac's built-in encoder chip** | **Wait for the owner's ten minutes.** Its test clips are ready (`loops/out/speed-review/go-test-clips/`); the check needs the Go's show stopped | the "tools" builder, on the owner's word |
| **Rendering the evening before** | **Not now.** With Group 1 the 05:00 run takes 6 to 11 minutes and nobody waits for it. Tomorrow's forecast also shifts overnight | |
| **Slow filming under the scheduler** | **Not now.** About 100 s at 05:00. Finding the cause needs a temporary scheduled job on the Mac, which is the owner's to allow | |
| **The Go as the Mac's display, showing the preview live** | **Later, one test with the owner.** Unproven on this firmware | |

## The quick-look command, in a little more detail

- **What it does:** `look still`, `look clip` and `look clear`.
  - **A still:** any scene at any moment.
  - **A clip:** a few seconds of any scene.
  - **Clear:** takes the look off and leaves the day's show as it was.
- **On the Go:** a look sits in front of the day's show as `00-look…` and repeats until cleared. The daily 05:00 swap clears a forgotten look by itself.
- **It never runs beside a render,** and it never touches the day's show files.
- **Built from what exists:** the loop maker, and the daily job's copy, check and swap (`weather-show/daily/lib/go.mjs`).

## How the work is split

Four Opus 5.5 builders at once, each in its own worktree and its own part of the project:

| Worktree | Its part | Renders? | Uses the Go? |
|---|---|---|---|
| **tools** | `loops/`, the daily job's Go code, a new `tools/` folder | yes | **yes, the only one** |
| **notes** | the notes files and the kept tools | no | no |
| **hologram** | the weather hologram's code and the show's script | yes | no |
| **globe** | a new snow globe scene and the live preview | yes | no |

**Rules they share:**
- **One render at a time on this Mac.** A builder takes a lock folder before any render and gives it back straight after.
- **`main` changes only when the orchestrator merges reviewed work.** The 05:00 job runs from `main`, so nothing half-done reaches it.
- **Looks for the owner** are collected in `loops/out/` in the main project. The orchestrator puts them on the Go together, so the owner is interrupted once, not once per builder.

## What the owner will notice, and what is needed

- **Today:** the Go's show restarts a few times while the quick-look command is tried.
- **Needed:** ten minutes with the show stopped, at a time the owner picks, for the encoder check.
- **Then:** one sitting to look at the new hologram layouts and the snow globe on the Go.

## Progress log

### 04 Dec 2026, 09:52 EST: three builders at a time; the notes builder stopped with a handoff (orchestrator)

- **The owner's limit (04 Dec):** "Only do 2 or 3 agents at a time. if more than that are going, make them stop and write a handoff md". Four were running, so the notes builder was asked to stop gracefully.
- **Notes builder, stopped:** branch `worktree-agent-af1dc20960ab667e5`, commit `5981dd1`, worktree `.claude/worktrees/agent-af1dc20960ab667e5`. Its handoff is `HANDOFF-notes-builder.md` at that worktree's root.
  - **The short state page: not started.** `NEXT-SESSION.md` is unchanged. The handoff holds the checked facts and the contradictions it found in the old notes.
  - **The kept tools: mostly done.** 56 scripts in `tools/kept/` in 8 folders, byte-identical copies, none run, none with secrets. The index (`README.md`) is not written; the handoff has its table. Many scripts still point at scratch paths.
- **Still running:** tools, hologram, snow globe.
- **To resume the notes work:** when one of the three finishes, a builder continues from that handoff: write the index, then the state page.

### 04 Dec 2026, 10:02 EST: a usage limit stopped two builders; two resumed, one held back (orchestrator)

- **At about 09:55 the account's five-hour usage limit stopped the tools and hologram builders** in mid-work. It reset at 10:00. Their worktrees hold their work, uncommitted (tools 8 files, hologram 1, snow globe 6).
- **Nothing was left stuck:** the render lock was free, no render was running, and the Go was playing the day's show with no look left on it.
- **Resumed at 10:02: hologram and snow globe,** each with its instructions restated in one message, since queued messages may not have arrived.
- **Held back: the tools builder,** to keep the load at two for now and make a second stall less likely. It resumes from its worktree (`.claude/worktrees/agent-abdab46d508da889c`, branch `worktree-agent-abdab46d508da889c`) when one of the two finishes. The notes work waits behind it (its handoff is above).
- **Until the quick-look command exists,** the orchestrator puts looks on the Go by hand, as before.

### 04 Dec 2026, 10:48 EST: the quick-look command and the Go toolbox are built (orchestrator)

- **Built by the tools builder** on branch `worktree-agent-abdab46d508da889c` (six commits, `9856abd` to `85876dd`; not merged). Tests: loop maker 81, daily job 67, tools 18.
- **The quick-look command, `tools/look.mjs`:** `still`, `clip` and `clear`. A look is one finished clip, `media/00-look.mp4`, in front of the day's show.
  - **Measured from command to playing on the Go:** a still in **10.5 s**, five seconds of motion in **43.5 s**, clearing in 3.6 s.
  - The still is exactly the show's frame (same hash as the 05:00 take's).
  - It refuses to run beside a render or the daily job, or between 04:45 and 05:45.
- **The Go toolbox, `tools/go.mjs`:** `status`, `playing`, `put`, `aside`, `back`, `restart`, `player try` and `back`, `framecheck` (needs `--yes-the-show-stops`). Tried on the Go against a stand-in folder; `framecheck` and the player commands were not run for real.
- **Loop maker additions,** all defaults unchanged: `--at`, `--from`/`--to`, `--hold-seconds`, `--quick`; and `--no-cat` now films the empty shelf without the hologram switched on.
- **Daily job:** a new switch, `CLEAR_LOOK`, takes a forgotten `00-look` off at the 05:00 swap. It does not touch other files.
- **To know at merge:** the clip store empties once (its key includes the loop maker's code), so the next 05:00 run renders all six clips.
- **An integration builder is now merging the three finished branches** (tools, snow globe, hologram) onto one branch, with every test and three "nothing that runs today changed" proofs, for review before `main` moves.
- **Running now:** the notes builder (resumed from its handoff) and the integration builder.

### 04 Dec 2026, 11:02 EST: the three finished pieces are merged into `main` (orchestrator)

- **The integration builder merged tools, snow globe and hologram** with no conflicts, took out one `node_modules` link that had been committed by mistake, and proved three things: the daily job's command and encoder settings are unchanged; the offline page draws the same picture as before (same hash for a frame of today's show); the empty shelf is the same picture by all three ways of filming it.
- **`main` was fast-forwarded to it** (`279aa95`). Tests re-run on `main` by the orchestrator: `living-frame` 305, loop maker 81, daily job 67, tools 18, `homekit` 180. The daily job's read-only check against the Go runs with the merged code.
- **Before 05:00, to know:**
  - The clip store empties once, so the run renders all six clips (about 10 minutes).
  - `CLEAR_LOOK` is on: at the swap the job also removes a forgotten `media/00-look*`. Tested with stand-ins only, not on the real Go's swap. Setting it to `false` in `weather-show/daily/lib/config.mjs` gives the old job back.
- **Done from this plan:** the quick-look command, the Go toolbox, the kept tools, the short state page, the live preview page. **Left:** the Mac's encoder-chip check (the owner's ten minutes).
- **4 Dec 11:57: the clip store refilled after the day's merges.** The merges of 11:41 and 11:48 change the page's code, so the store's key changed and the 05:00 run would have rendered all six clips. The job's own loop maker command, run by hand into `loops/out/integration/daily-check/` (render only; nothing sent to the Go, the job's state untouched): 477 s, six clips, `01-sleep`, `02-wake` and `06-return` the same sizes as the morning's. It also serves as the check that the merged code renders the daily show. Not yet seen: a 05:00 run re-using sleep and return.

### 05 Dec 2026, 08:02 EST: the Mac's encoder-chip check is done on the Go; both parts passed (orchestrator)

- **The owner gave the time** (5 Dec, 07:53: "Just let me know when you want me to stop the show. Or I guess you can stop it") and pressed the Go's back button at about 07:57; nothing on the Mac can stop the player. The orchestrator ran the check itself with the toolbox (no builder).
- **Frame check: all six clips IDENTICAL** to the Mac's decode, frame for frame: the hardware encoder's four (wake's busiest 2 s and 4 s of weather, each at q 80 and q 85) and the two x265 controls. `node tools/go.mjs framecheck … --yes-the-show-stops --wait 1800`, its first real run: copy 44 s (227 MB), decode 95 s (about 5.6 frames a second), the show back by itself. The show was stopped for about two minutes.
- **Player test: every clip started and drew at full speed, in front of the day's show.** Five clips in `media/` as `00a` to `00e` (2 s clips at repeat 8, 4 s clips at repeat 4), read with `go.mjs playing --seconds 100`:

  | Clip | Mbit/s | frames drawn a second |
  |---|---|---|
  | wake busiest 2 s, x265 CRF 18 (control) | 134 | 29.3 |
  | the same, hardware q 80 | 161 | 29.0 |
  | the same, hardware q 85 | 212 | 29.0 |
  | weather 4 s, x265 CRF 18 (control) | 53 | 29.5 |
  | the same, hardware q 85 | 85 | 29.5 |

  The show's own clips after them drew 29.5 to 30. The kernel's messages show no failed video-memory request; `CmaFree` read 41 MB during the test. So the stream's 5 declared frame buffers did not stop it starting beside the show.
- **Off the Go again at 08:01:** the five clips moved out with one restart and deleted; `status` says the Go shows what the 05:00 job pushed, and `held/` is as before.
- **What this does not show:** a whole programme from the hardware encoder; a 14 s clip at these bit rates; how its picture looks to the owner next to x265's (nobody was asked to compare); today's programme scenes (the test clips are the old cat show's).
- **Nothing is switched on.** The daily job still encodes with x265. Using the hardware encoder is the owner's decision.
- Evidence: `reports/speed-review/go-check-2026-12-05/framecheck.log` and `player-test.log`.

### 06 Dec 2026, 21:20 EST: the encoder chip waits, at the owner's word (orchestrator)

- **The owner:** "Wait on the encoder chip." Nothing is switched on and nothing more is tried; the daily job keeps encoding with x265.
- Do not raise it again; the owner will. If it comes back, the small next step is still one take encoded both ways and shown on the Go for their eye.
