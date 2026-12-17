# director/: handoff

Owner-facing behaviour is in `director/README.md`. Newest section first.

## 2026-11-28, 12:21 EST | With company, never quieter than alone (builder C, the orchestrator's cap)

Deviation 6 below is replaced: the company gap is now capped at the alone gap for the same stage energy and mood. One place, `companyGapS(level, taper, stage, gapScale)` in `src/roam.ts`: each end of `[level gap x taper x energy]` is capped at `ROAM_GAP_S[energy] x ROAM_GAP_MOOD[mood] x ROAM_GAP_SCALE`; `companyDue()` draws from that range (then halves it away from home, as before). The drawn gap's key now includes the mood. Nothing else in the director changed; the empty-room baseline (`test/alone.test.ts`) is still identical.

- Effect: at low, once the taper sets in (5 min after the last engagement), the gap is the alone one (awake calm 180-360 s), not 300-600 s or 600-1200 s. In a lively playful stage low is capped even while engaged (96-192 s becomes 67.5-135 s). High after the taper (100-225 s) and moderate after it (225-450 s, now capped to 180-360 s) as shown in the table.
- **Two hours, never engaging** (lingering not facing, TV talk every 15 s; unprompted things per 10 min, first 5 min / 5-15 min / after; 10 seeds): low 2.4 / 2.0 / 2.1 (before the cap 2.4 / 1.1 / 0.6); moderate 8.2 / 3.8 / 2.5 (was 1.9 after); high 16.6 / 8.2 / 4.3 (unchanged). Answers unchanged (low 1.5, moderate 1.6, high 2.6 per 10 min after 15 min). The 10-minute engaged visit is unchanged (low 2.8, moderate 8.3, high 16.4).
- Test: `company.test.ts` "never quieter than alone" (the cap at each level, taper, energy and mood, and `ROAM_GAP_SCALE`); the TV test now asserts the settled rate is at least about the alone one (1.8 per 10 min) and keeps "busiest first" for moderate and high only (at low the cap makes the two nearly equal). `npm run typecheck` clean, `npm test` 231 pass.
- `README.md`: "When" says the cap; the replay figures are the new ones.

## 2026-11-28, 12:03 EST | Company behaviour and the activity level (PLAN-activity.md parts 1 and 2, builder C)

Built by builder C (Opus 5.5) to `PLAN-activity.md` ("Review of this plan" points 1, 2 and 6 win over the text below them). The launcher side (`./frame activity`, the Activity and Waves lines) is in `kiosk/HANDOFF.md`. Nothing was committed. Takes effect when the director next starts (the owner's frame still runs the old director).

### What changed

- **`src/activity.ts` (new):** the one table, `ACTIVITY` (below); `taperFactor` (1 up to 5 min after the last engagement, 2.5 up to 15 min, 5 after, and 5 when nobody has engaged yet); `isEngagement` (`person_entered`, `person_approaching`, any `gesture`, `heard`, `person_lingering` with `person.facing === true`; never a sound); `companyWindows(level, taper, gating)`; `readActivityLevel` / `writeActivityLevel` for `data/activity.json` (`{"v":1,"level":…}`, temp file renamed into place; missing, unreadable or odd means `moderate`, odd ones logged and left).
- **`src/roam.ts`:** `RoamInput.company = { level, engagedAgoMs }`. With someone around, `due()` goes to `companyDue()` in place of returning null: gap = level gap x taper x energy (drowsy 1.5, awake 1, lively 0.8, asleep none) x 0.5 away from home, measured from the end of the last unprompted beat or from when the company came (answers do not push it back); nothing while the cooldown in force runs. `chooseCompanyMove()`: at home by the level's picks x `ENERGY_MOVE`; away from home go home 4 : gesture 1. Gestures look at the viewer, never the same twice in a row. A hop is `leave_*` with plan kind `hop` and away reason `hop`: back `COMPANY_AWAY_S` = 6 to 10 s after the exit's expected end (no `ROAM_AWAY_SCALE`), via the existing return step. **Away cap:** while someone is around, any away spell ends at most 10 s after `max(goneAt, companyAt)` (`away` gained `goneAt` and `companyAt`). `companySince` / `companyAt` are noted at the top of `due()`, before the beat-playing check. The alone path is unchanged and draws the same random numbers.
- **`src/gating.ts`:** `RepeatWindows`, `aloneWindows(cfg)` (the configured values, as before), `WAVE_KINDS` (`gesture:wave`, `gesture:open_palm`). `check()` takes optional `windows`; `cooldownRemainingMs(globalMs?)`. Pruning still uses the configured (longer) windows.
- **`src/director.ts`:** `lastEngagedAt` (set on arrival of an engagement, before any gate); `repeatWindows()` (alone: configured; with company: the level's, tapered, capped at the alone ones) used by both gate checks and by `roamTick`; `activity()`, `setActivity(level)` (writes the file, logs, broadcasts; a write failure is logged and the level holds until restart); `status().activity`; `roamTick` passes `company` and lets an away cat come back to someone even while an event waits for the cooldown (otherwise a held answer could keep it out past 15 s). Constructor options `activityFile` (createApp: `data/activity.json`) and `activity` (tests).
- **`src/server.ts`:** `command` of type `activity` calls `setActivity`; same tool-only rule; the tool gets the status after. **`src/validateEvent.ts`:** `validateCommand` accepts exactly `{ type: "activity", level }` with a known level. **`src/app.ts`:** passes `activityFile`.
- **`shared/protocol.ts`** (additions only): `ACTIVITY_LEVELS`, `ActivityLevel`, `DirectorStatus.activity?`, `DirectorCommand` gains `{ type: "activity"; level }`. `homekit/`, `living-frame/` and `perception/` still type-check (`tsc --noEmit`, exit 0, 12:01).

### The table as built (`ACTIVITY` in `src/activity.ts`)

| Level | Gap while engaged | Picks at home (gesture / walk / float / hop) | Same kind again | Wave or open hand again | Same person again | Global cooldown |
|---|---|---|---|---|---|---|
| low | 120-240 s | 100 / 0 / 0 / 0 | 6 min | 60 s | 60 s | 25 s |
| moderate | 45-90 s | 60 / 25 / 8 / 7 | 3 min | 30 s | 30 s | 20 s |
| high | 20-45 s | 40 / 30 / 12 / 18 | 90 s | 15 s | 15 s | 12 s |

Per-person and global cooldowns (alone 2 min and 25 s): per person equal to the wave window, because a longer one would swallow the second wave the plan wants answered (a wave 30 s after a lingering answer at moderate); global shorter than the wave window so it never blocks it, and low keeps today's 25 s. Neither tapers. All company windows are `min(level value [x taper], alone value)`, so a gate set to 0 stays 0 and none is ever longer than alone.

### Evidence (fake clock; `PRINT_COMPANY_COUNTS=1 npx vitest run test/company.test.ts --silent=false` prints it)

- **10-minute engaged visit** (arrives, lingers facing every 60 s, waves at 3:00 and 7:00), mean (min-max) of 20 seeds, awake calm: low 2.8 (2-4) unprompted, all gestures; 5 answers; longest with nothing 166 s (121-226). Moderate 8.3 (7-10): gesture 4.0, walk 1.9, walk home 1.1, float 0.3, hop 0.6, hop return 0.5; 6 answers; longest 75 s (60-93). High 16.4 (15-18): gesture 5.2, walk 4.0, home 3.0, float 0.9, hop 1.8, return 1.6; 7 answers; longest 42 s (33-49).
- **2 hours, never engaging** (arrival, lingering `facing: false` every 60 s, TV `speech` every 15 s), unprompted per 10 min in the first 5 min / 5-15 min / after, 10 seeds: low 2.4 / 1.1 / 0.6; moderate 8.2 / 3.8 / 1.9; high 16.6 / 8.2 / 4.3. Answers per 10 min, first 15 min / after: low 3.3 / 1.5, moderate 4.7 / 1.6, high 6.7 / 2.6 (TV talk after 15 min: 0.8, 0.9, 1.3).
- **Empty room:** `test/alone.test.ts` + `test/fixtures/alone-baseline.json`, recorded at 11:44 from git a6aee67 before any source change (`RECORD_ALONE_BASELINE=1`): 9 scenarios (five seeded awake hours, 14:00-20:00 on the default schedule, 21:00-00:00 into asleep, a lively hour, an hour of sounds in an empty room). The new code gives identical beats, moments, steps, delays, notes and places at all three levels.
- **Hop and away:** 480 away spells with someone around over 20 seeds x 3 levels (an engaged lively hour, and 20 min of TV): 427 hops came back on their own, gone 9-14 s (mean 10.1); 53 were turned round sooner by an answer. Longest gone of any spell 14 s; longest "away" in the director's belief (exit sent to return sent) 20 s. A fright with someone around while a wave waits for the cooldown: back at the first tick after gone + 10 s (test).
- **Energy** (engaged half hour, moderate, 8 seeds): lively 264, awake 213, drowsy 135, asleep 0 company things.

### Tests

`npm run typecheck && npm test` in `director/`: typecheck clean; 230 pass, 0 fail (201 before). New: `test/alone.test.ts` (9), `test/company.test.ts` (14: engagement, taper, a skipped engagement still counts, windows alone and with company, talk in an empty room once per 12 min at every level, wave and same-kind windows per level, the visit, the TV stay, energy, mostly home first, never starts while a beat plays / cooldown / pending, hops and away spells, the fright with a held wave, alone away times unchanged), `test/activity.test.ts` (6: command validation; tool sets it and pages see the status; refused from a page, no hello, a browser claiming tool, and a bad level; survives a restart while AI mode does not; odd files mean moderate and are logged; with AI mode on and every event allowed to use the model, only answers call it, never company moves). `test/replay.ts` is the shared replay helper. Four existing tests changed on purpose: `director.test.ts` mock status now includes `activity: "moderate"`; its skip reason reads "19s left" (the company cooldown at moderate) not "24s"; `roam.test.ts` "someone around: no unprompted wandering" became "the company rhythm instead"; and "gap 1: twelve minutes are not needed either" now expects a full greeting opening with `wake` (the visitor never left, so the 3-minute company window applies, not 12).

### Where this differs from the plan, or goes beyond it

1. **The taper also stretches the repeat windows** ("same kind" and wave), capped at the alone 12 minutes. The review applies it to gaps only. Without it a television would be answered every 3 minutes (moderate) for the whole evening. Engagement events reset the taper before their own check, so waves, arrivals and facing lingering always get the full window; only sounds, not-facing lingering, objects and departures are stretched. To undo: pass `1` for the taper in `Director.repeatWindows()`.
2. **The gap runs from the last unprompted thing (or the arrival), not from the last answer.** Measured from any beat, answers pushed unprompted things back and low gave about 1 per engaged visit, below the table's "every 2 to 4 minutes".
3. **Any time away with someone around is capped**, frights included (normally 30-75 s): back within about 15 s.
4. **Hop timing is lumpy**: company moves start on the 5 s tick, so a hop that returns on its own is gone 9 s (most) or 14 s, inside 6-15 s. A precise one-shot timer would spread it; not done (more machinery, timer hygiene in tests).
5. **An answer during a hop's exit turns the cat round** before it is out (the page replaces the playing beat; arrivals already did this to walks).
6. ~~Low after the taper is slower than alone~~: replaced at 12:21 by the cap (section above). **High after the taper** still answers the same kind every 7.5 min (90 s x 5), not 12.
7. `open_palm` uses the wave window (the page treats an open hand as hello). `ROAM=off` stops company moves too; `ROAM_GAP_SCALE` / `ROAM_AWAY_SCALE` do not touch them. The level works in mock and live mode too, not only the frame start.

### Not done

- The Home control (part 4). `homekit/` untouched; its `directorLink.ts` ignores the new status field.
- Not seen on the shelf: the numbers are starting values. The owner's frame runs the old director until its next start (a restart switches AI mode off; announced by the orchestrator).
