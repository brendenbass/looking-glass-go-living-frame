# Speed review: what would make it faster, ranked

Written by the orchestrator (Claude Fable 5.2) on 03 Dec 2026, 16:59 EST, from the four Opus 5.5 reports of 3 Dec. Plan: `PLAN-speed-review.md`. **Nothing here is switched on. Every item waits for the owner's yes.**

Marks: **measured** = timed on this Mac or the Go today; **re-checked** = I ran it again myself; **estimate** = worked out, not timed.

## The short version

- **The daily wait can go from about 19 minutes to about 8 with three safe changes** that leave the picture exactly as it is. Two more changes, which need the owner's eye and a check on the Go, could take it to 2 to 4 minutes.
- **A repeat of a forecast already rendered needs about 2 minutes,** almost all of it the copy.
- **The "show me" wait** is best cut by a quick-look command: a still on the Go in about 20 seconds, a few seconds of motion in about a minute (estimates).
- **Gaussian splats do not help speed.** They could add a scanned real object for looks.

## Where today's 19 minutes go

The 14:03 run on 3 Dec took 1,116 s: filming 147 s, encoding 750 s, copying 190 s, the rest about 30 s. That run was on a busy Mac; the same render took 734 s instead of 901 s later in the day (measured), so timings swing by a quarter with what else the Mac is doing.

## What I expected, and what was found

| Suspect in the plan | Found |
|---|---|
| Encoding is held back | **Yes.** Using every processor core is 1.75 times faster at the same file size (measured, re-checked). |
| Half the clips need not be re-made | **Only partly.** Sleep and return are identical every day (measured, frame by frame). Wake is not: the light beam's width follows the number. So a quarter of the frames are reusable, not two-thirds, unless the beam's width is fixed. |
| The copy is held back | **Yes.** Too much data is sent at once and queues on the way to the Go. Limiting it triples the speed (measured, re-checked). |

## Ranked for the daily wait

### Group 1: safe, the picture does not change

| # | Change | Saves | State | Risk |
|---|---|---|---|---|
| 1 | **Encoder on every core, and faster clip cutting** | about 240 s of a 734 s render (measured; the core part re-checked) | built, off | low: more memory (about 230 MB), same quality |
| 2 | **Clip store:** reuse sleep and return; a repeat forecast re-uses everything | about 230 s on an ordinary day; a repeat day renders in 38 s (measured) | built, off; the daily job must be taught to use it | low: each stored clip is checked frame for frame before reuse |
| 3 | **Limited copy** | about 114 s of the 190 s copy (measured on 60 MB files, re-checked; a whole show not yet copied this way) | patch ready, not applied | low: falls back to today's way if it cannot connect |
| 4 | **Copy only the clips that changed** | about 20 s more with #3 | not built | low |

**All four together, an ordinary day:** about 30 s of checks, 364 s rendering (measured), about 55 to 77 s copying (estimate): **about 7½ to 8 minutes.** On a busy Mac, about 9.
**A repeat forecast:** about 2 minutes.
**A rain day** is heavier: its weather clip is three times the size, so about 11 minutes (estimate).

### Group 2: needs the owner's eye, or a check on the Go

| # | Change | Saves | What it needs | Risk |
|---|---|---|---|---|
| 5 | **Fix the beam's width,** so wake can be stored too | 170 to 245 s of rendering and about 30 s of copying (estimate) | a small page change; stills for the owner, because the beam's top would no longer match each number's width | low; the picture changes slightly |
| 6 | **The Mac's built-in encoder chip** | encoding about nine times faster (624 s to 68 s for a whole show, measured) | a ten-minute check on the Go with the show stopped; the test clips are ready | **high until checked:** files grow by about half, the dozing cat is slightly softer at the same size, and its video asks the Go for more video memory |
| 7 | **Rendering the evening before** | the 05:00 wait becomes a copy only | a change to the daily job | medium: tomorrow's forecast can shift overnight |

**With 5 and 6 as well:** about 2 to 4 minutes on an ordinary day (estimate).

### Not worth doing

- **Fewer views (48 instead of 66):** saves 14 s and changes the picture.
- **Two clips encoded at once:** no gain once the encoder uses every core.
- **Coarser quality on the calm clips:** under 10 s.
- **Every temperature rendered in advance:** over 8,000 combinations, about a terabyte, more than a month of rendering.
- **The day's number laid over stored clips:** saves about a minute for two or three sessions of work.
- **The Go drawing the number itself:** four to eight sessions and a high risk of lost frames. Not now.

## Ranked for the "show me" wait and for sessions

| # | Change | What it shortens | Effort |
|---|---|---|---|
| A | **Quick-look command:** a still or a few seconds of a scene on the Go, then the show back | a try on the Go: 2 to 19 minutes by hand, to 20 s for a still and about a minute for motion (estimate) | one builder session; it uses #1 and #3 |
| B | **Short "state now" page,** history moved to an archive | every session and builder starts with about 15,000 tokens less | under an hour; a draft exists (`proposed-STATE.md`) |
| C | **One Go toolbox, and builders' tools kept in the project** | 5 to 15 minutes and tens of thousands of tokens for each builder that uses the Go | one session |
| D | **Live preview page** that plays and scrubs the show on the Mac | a timing or placement try: a 7 to 15 minute take, to seconds | one or two sessions; a flat screen is not the Go |
| E | **The Go as the Mac's display over the cable,** showing D live | seconds, on the real panel | one test with the owner first; unproven on this firmware |

For new scenes later: cat moves with settings, props loaded from 3D files, and draft props from the Meshy service (credits, the owner's yes each time).

## What I would do, in order

1. **Group 1, all four, in one builder session.** Then one full run started by hand while the owner is at the Mac, before the 05:00 job uses it.
2. **B and C,** because they make every later session cheaper.
3. **The Go check for the built-in encoder, and stills of the fixed beam,** in one visit with the owner (about fifteen minutes, the show stopped for ten).
4. **A, the quick-look command.**
5. D, E and the evening-before render, if still wanted.

## Not yet seen

- A whole 411 MB show copied the limited way, and the limited copy under the 05:00 job.
- The clip store running inside the daily job.
- ~~Anything from the built-in encoder playing on the Go.~~ **Seen 5 Dec 2026:** the Go check for item 6 passed, frame check and player test (`PLAN-speed-leftovers.md`, 5 Dec entry). Still not seen: a whole show from it, and its picture beside x265's to the owner's eye.
- How a quick look really times, end to end.
- By the code, the number covers rain and snow even where they pass in front of it. Nobody has checked this on the Go.

## The four reports

- `render-side.md`: what is re-made, filming, encoding. Its code is on the branch `worktree-agent-a56b6c3e4a7b7127a`, not in `main`.
- `go-transfer.md`: the copy, with the patch `go-transfer-capped-socket.patch`.
- `workflow-and-scenes.md`: looks, scenes, sessions, the larger ideas.
- `../Gaussian splats on the Go 2026-12-03.md`: the splat research.
- Test clips for the Go check and the views comparison: `loops/out/speed-review/`.
