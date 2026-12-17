# Plan: the four safe speed changes in the daily job (Group 1)

Written by the orchestrator (Claude Fable 5.2) on 03 Dec 2026, 17:12 EST. **Approved by the owner: "Yes, do Group 1".** It carries out Group 1 of `reports/speed-review/SUMMARY.md`. An Opus 5.5 builder does the work; Fable 5.2 reviews, merges and runs the last check.

## What changes

All four leave the picture as it is. Each has its own on/off line in `weather-show/daily/lib/config.mjs`, so any one can be switched back to today's behaviour by editing one line.

1. **Faster encoding and cutting.** The daily render passes `--x265-threads 10,2` and `--seek-cut` to the loop maker.
2. **The clip store.** The daily render passes `--clip-store`. The store lives in `weather-show/daily/store/` (not in git), with a size limit of 5 GB. Sleep and return are re-used every day; a forecast already rendered re-uses everything.
3. **The limited copy.** Apply `reports/speed-review/go-transfer-capped-socket.patch` (send buffer 256 KB, with the fall-back to plain ssh).
4. **Copy only what changed.** Before copying a file over Wi-Fi, the job asks the Go whether a file with the same md5 is already there (in `media/` or `held/show-prev/`). If so, the Go copies it locally into `held/show-next/`. Everything after that stays as today: every md5 is checked in `show-next`, then the same swap.

## Where the work happens

- **On the review's branch** (`worktree-agent-a56b6c3e4a7b7127a`, in its worktree), which already holds the loop maker's options. First merge `main` into it.
- **`main` is not touched by the builder.** The 05:00 job runs from `main`, so `main` changes only when the orchestrator merges the reviewed branch.

## How it is proved, in order

**On the branch, by hand (the builder):**
1. **Tests:** the loop maker's and the daily job's all pass; new logic has tests (the on-Go re-use, the config switches, the fall-backs).
2. **Run A, a first day:** `node weather-show/daily/run.mjs --force` from the worktree. The store is empty, so all six clips are rendered, with the faster encoding. The copy is limited. Record every stage's time.
3. **Run B, a different forecast:** the same job with a made-up forecast, fed in by a small driver script in scratch that calls the job with a stand-in forecast. No test switch goes into the job itself. Expect: sleep and return come from the store and are copied on the Go, not over Wi-Fi; four clips are rendered and sent.
4. **Run C, a repeat:** the real forecast again. Expect: everything comes from the store, and only files the Go lacks are sent.
5. **After each run, from the Go:** all 12 md5s match, the show plays, and each clip draws at its usual rate (the read-only watcher; no show stop).
6. **Same picture:** quality of the new encodes against today's settings on the same frames (PSNR within 0.1 dB, size within 2 %).

**On `main`, under the real scheduled job (the orchestrator, after review and merge):**
7. **Run D:** start the installed job once with `launchctl kickstart`, while the Go still shows run B's made-up forecast, so the job has real work to do. This is the first run of the limited copy and the store under the scheduler. Read its log, check the Go.

## What the owner will notice

- The Go's show restarts four times this evening, about four seconds each.
- For some minutes between runs B and D, the Go shows a made-up temperature. Run D puts the real one back.

## If something is not right

- **A stage fails:** that change's line in `config.mjs` goes back to off, and the report says so.
- **By 22:00 EST:** either run D has passed, or `main` is left exactly as it was, so the 05:00 run is today's proven job. Nothing half-checked runs overnight.
- **Going back later:** one line per change in `config.mjs`, or `git revert` of the merge.

## Not in this plan

Group 2 (the beam's width, the built-in encoder, the evening-before render), the quick-look command, the state page and the toolbox. Each waits for the owner.

## Progress log

### 03 Dec 2026, 18:16 EST: built, merged, run D done (orchestrator)

- **The builder's runs on its branch all passed** (steps 1 to 6): A first day 524 s, C repeat 72 s, B new forecast 388 s. Quality against today's settings: within 0.003 dB and 0.4 % in size. Tests: loop maker 72, daily job 59.
- **Reviewed and merged into `main`** (`52a210d`); tests re-run on `main`, same counts. The job's record was carried across so the Go's show was recognised.
- **Run D (step 7), 17:59 to 18:14, under the scheduler: the real show is back on the Go** (79 / 64 / cloudy), all 12 md5s matched, swap and restart fine, 890 s in all.
  - **Slower than expected:** the render took 861 s, about twice run A's 441 s. The Mac was not the cause (the same encode by hand ran at full speed right after). The scheduler throttles the job; see `LESSONS.md`. Not fixed.
  - **The limited copy was not exercised:** the freshly rendered clips were byte-identical to the ones already on the Go, so all 12 files were copied on the Go in 14 s and nothing went over Wi-Fi.
- **Left on:** all four switches. The 05:00 run is safe either way: a failed limited copy falls back to plain ssh.
- **Open:** the scheduler's throttling (owner's reinstall after a one-line plist change); the first limited copy under the scheduler (read the next log with a new forecast).

### 04 Dec 2026, 06:06 EST: the first 05:00 run (orchestrator)

- **643 s in all** for a new forecast (82 / 69 / partly): render 571 s, 8 of 12 files copied on the Go, 316.9 MB over Wi-Fi in 54 s at 5.9 MB/s. The limited copy ran under the scheduler with no fall-back.
- **The clip store re-used 0 of 6 clips:** Chrome had updated itself overnight and the store's key holds its full version. The six entries from run D were deleted and six new ones stored. A fix is proposed to the owner, not made.
- **The scheduler finding of 3 Dec is corrected:** encoding ran at full speed this time (02-wake in 108 s against 223 s in run D). Filming was slow in both scheduled runs (about 0.10 s a frame). The `ProcessType` change was not prepared.

### 04 Dec 2026, 08:24 EST: the store fix, proved by a by-hand run (orchestrator)

- **The fix** (commit `a337fde`, Opus 5.5 builder, reviewed): the store's key counts Chrome without its patch number. Tests: loop maker 74, daily job 59.
- **Run E, by hand with `--force`, 08:15 to 08:24: 530 s.** The store was emptied once more, because the loop maker's own code had changed, so all six clips were rendered (452 s) and stored under the new keys. The forecast had moved to 81 / 69 / cloudy, so four clips went over Wi-Fi (297.3 MB in 56 s) and eight files were copied on the Go. All 12 md5s matched; the Go shows the new show.
- **Next 05:00 run:** the first that should re-use sleep and return from the store under the scheduler, if no code or tool changes before then.
