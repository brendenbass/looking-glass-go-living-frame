# Plan: the frame with the lid shut on battery

Written by the orchestrator (Claude Fable 5.2) on 28 Nov 2026 at 10:19 EST.

## What the owner asked, and what happened

10:09: "see if there's a way I can have this work while the Looking Glass Go is plugged into my laptop and the laptop is not plugged into power. It would be nice to not have to put a power cord to my laptop and just have it run off the laptop's battery while closed."

10:17, after trying it: "So I just tried it with the power disconnected and the lid shut. It seems to still work."

What the launcher's log and the battery's own readings show for that test:
- 10:17:03 the lid closed (the Go became the only screen); 10:17:06 the launcher had the cat in front again; the page kept reporting the hologram active; 10:17:20 the lid opened. So the test lasted 17 seconds with the lid shut.
- The Mac was on battery during it: the battery's telemetry sample from that time has no power coming in and **23.0 W** going out (`SystemLoad`, `ioreg -rn AppleSmartBattery`). The launcher's own log has no "on battery" line because it reads the power state only once a minute.
- The Laptop pair was the chosen input, so the camera stopped when the lid shut ("no camera"), as expected. With the lid shut the Aqara pair is the one to use.

Why it works on this Mac: `pmset -g` shows `SleepDisabled 1`. The owner's Amphetamine app sets it (a running session with "Allow Closed-Display Sleep" off). Without it, macOS sleeps when the lid closes on battery. The launcher already reads this switch (`settings.sleepDisabled` in `kiosk/lib/power.mjs`) but does not use it.

How long a charge lasts: the battery holds about 64 Wh. At 23 W that is about 2 hours 45 minutes from full to empty; with the Aqara camera and the vision models running it will be somewhat less. Not yet measured over a long run.

## The change (the small version)

The frame stops telling the owner to plug in when the Mac is set up to run shut on battery, and tells them how long the charge will last instead. Nothing here changes a system setting: the launcher only reads.

1. **`kiosk/lib/power.mjs`:** `parseBatt` also returns the time macOS itself estimates (`remainingMin`, from "2:31 remaining"; null for "(no estimate)" or when charging). No other change to what is read.
2. **`kiosk/lib/ready.mjs`, `powerCheck`** (the one place for the rule), when the chosen inputs allow the lid to be shut:
   - on the adapter: as today;
   - on battery with `settings.sleepDisabled === true`: **ok**, not a blocker. Text: "On battery (87 %), about 2 h 20 min left. This Mac is set not to sleep with the lid shut, so the frame keeps running until the battery is low." Without an estimate, leave the time out;
   - on battery with sleep not disabled: blocked as today, and the sentence gains the way out: plug in the power adapter, or use an app such as Amphetamine with its closed-display setting so the Mac stays awake shut on battery;
   - on battery at or below 10 %: blocked, "the battery is at 8 %: plug in the power adapter";
   - power unknown: whatever the six-fixes job (`PLAN-review-fixes.md`, fix 2) made of it. Do not weaken it.
3. **The headline when ready on battery:** "You can close the laptop now. It is on battery: about 2 h 20 min left." (or "It is on battery (87 %)." without an estimate). The Dock app shows the headline as it is, so it needs no change; check that its chime still plays in this case and that nothing in `kiosk/dock/LivingFrame.js` assumes the adapter.
4. **`kiosk/lib/status.mjs`, `powerLine`:** on battery with sleep disabled, a calm line: "on battery (87 %), about 2 h 20 min left; the Mac is set to stay awake with the lid shut". On battery without it, today's capitals stay.
5. **`kiosk/lib/launcher.mjs`:** the start-up problem "The Mac is on battery. Connect the power adapter…" (near line 249) follows the same rule. The launcher reads the power state every 20 seconds while on battery (once a minute on the adapter, as today), and logs one line at each of 20 %, 10 % and 5 % ("battery at 20 %, about 25 min left").
6. **`kiosk/lib/doctor.mjs`:** on battery with sleep disabled it is a note, not a failure.
7. **`kiosk/README.md`:** the three places that say the adapter is required (near lines 20, 77, 110 and the table row "ON BATTERY") say what is true now: on the adapter always works; on battery it works when the Mac is set not to sleep with the lid shut, which on this Mac is Amphetamine's closed-display setting; expect about two and a half hours a charge; with that setting on, the Mac also stays awake shut in a bag.

Tests (`kiosk/test/ready.test.mjs`, `status.test.mjs`, and a `parseBatt` case): battery with sleep disabled gives `ready`, `canCloseLid: true` and the battery headline; battery without it gives `blocked` with the new sentence; battery at 8 % with sleep disabled gives `blocked`; adapter unchanged; the Laptop pair unchanged; `parseBatt` on real `pmset -g batt` text for charging, discharging with an estimate, and "(no estimate)".

## Not in this job (offered to the owner afterwards)

- The battery level as a status in Apple Home, so a phone shows it and warns when it is low while the lid is shut.
- Putting the cat to sleep, or stopping the frame, when the battery is nearly flat.
- A lighter way of drawing on battery (fewer views, a lower frame rate, slower camera reading) to stretch a charge.
- A long run on battery with the lid shut, to measure the real time and the heat.

## Limits

The same as `PLAN-review-fixes.md`: the owner's frame is running and in use, so nothing is stopped, started, rebuilt or installed; tests use a separate instance; every save in `kiosk/` is live for the next click of the Dock icon, so each edit is complete in one save and the tests run straight after. Never change a power setting (`pmset` is only ever read). Read the clock with `date`.

## Done means

`node --test` in `kiosk/` all pass; a dated section at the top of `kiosk/HANDOFF.md`; a report to the orchestrator with what changed per point, the tests, and the exact sentences the owner will now read on battery.
