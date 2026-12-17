# Plan: a livelier cat when someone is there, an activity level in Apple Home, and an easier wave

Written by the orchestrator (Claude Fable 5.2) on 28 Nov 2026 at 11:29 EST. **Status: reviewed and go-ahead given.** The owner, 11:38: "Review your plan, and then once done, execute the final reviewed plan with any changes". The review is the next section; where it differs from the text further down, the review wins. Decisions (the owner did not object to the defaults put to them): one slider in Apple Home, Moderate as the default, wall hops out-and-back.

## Review of this plan (orchestrator, 28 Nov 2026, 11:42), and what changed

Checked against the code after writing. Six changes:

1. **"Engaged" is now defined from what the director is really told.** The director never sees where a person is looking from moment to moment; it gets events. But every `person_lingering` event (8 s after someone appears, then every 60 s per person) carries a snapshot with `facing` and `distanceM`. So a person counts as **engaged** at: `person_entered`, `person_approaching`, any `gesture`, `heard`, and a `person_lingering` whose snapshot says `facing: true`. **Sounds do not count**, or a television in the room would keep the cat performing all evening. These events count as engagement when they *arrive*, even when the repeat rules give them no answer.
   - The taper: full rhythm for 5 minutes after the last engagement, gaps times 2.5 from 5 to 15 minutes, times 5 after that (about the alone rhythm at Moderate).
2. **The shorter repeat limits apply only with company.** Alone, the 12-minute rule stays as it is, so sounds in an empty room are answered as rarely as today.
3. **The wave will get easier near the frame, less so far away, and the plan now says so.** With the G100's wide lens a person 4 m away is about 37 pixels across the shoulders, and the pose model's jitter is around 5 pixels a frame, so a swing threshold below roughly 12 to 14 pixels would count jitter as waving. The builder sets the pixel floor from the existing jitter tests, not from the plan's guess of 6, and reports how small a wave is caught at 1, 2, 3 and 4 m on each camera.
4. **A wave that arrives while the cat is busy is held for up to 6 seconds**, not 3: a walk or a hop takes 5 to 9 seconds, and a wave answered as the cat sits down still reads as an answer.
5. **The Home control is one tile named "Lively":** off is Low, half is Moderate, full is High. That gives "off" a meaning that reads right and avoids a fourth state. Built as a fan-type service (the kind Apple Home draws with a stepped slider). **Not knowable without the owner's Home app:** how Home lays the new control out beside the four switches; if it spoils the tile they said "looks good now", the fallback is one "Lively" switch (off Moderate, on High).
6. **Two builders work at the same time, on separate folders**, and meet at one agreed shape (below). Builder W: `perception/` and `living-frame/`. Builder C: `director/`, `shared/`, `kiosk/`, then `homekit/`.
   - The page's heartbeat gains `senses.wave`, which builder W writes and builder C reads for `./frame status`:
     `{ arms: <raised-arm episodes since the page loaded>, waves: <how many counted>, palms: <open-palm hellos>, held: <waves answered late>, last: { agoMs, swingSW, swings, shoulderPx, counted: true|false, why: "<short reason>" } | null }`.
   - `shared/protocol.ts` changes are additions only (a new command, a new status field), so the page's type-check is not disturbed.

Left as it was after review: the three levels and their numbers, the kinds of thing the cat does with company, alone behaviour unchanged, no paid calls, `ember` stays the cat. The frame rate with a person in view (43 a second) is still a separate job.

**To make it live:** the page must be rebuilt and the frame restarted, in that order with the frame stopped (`./frame stop`, `./frame build`, start). That is done only on the owner's word, because it blanks the Go for about a minute and switches AI mode off.

## What the owner asked (28 Nov, about 11:20)

"whenever it recognizes that someone has entered the scene, assuming that the camera is on and it can recognize someone in the scene, that it does a little bit more activities maybe. Right now it mostly sits, doesn't do a whole lot, and I think that's fine for when no one's present ... In the home app you can switch on where it's like a high activity, moderate activity, or low activity, and that determines all the different things it does in a given amount of time. So like jumping through the walls, doing different like waving, all that kind of stuff. And if it does detect someone, I feel like the wave should be more sensitive. It's hard to get it to do it sometimes. ... You can push back on me if you want".

## What happens today (read from the code and from today's log)

**The cat is busiest when nobody is watching, and stillest when someone is.** That is the opposite of what is wanted, and it is how the director was built:

- **Alone:** after two quiet minutes the cat does something of its own every 3 to 6 minutes while awake (a small gesture, a walk to another spot, a float, leaving through a wall): `director/src/roam.ts`. Today's log has 91 of these.
- **With someone there:** those unprompted moves are switched off completely (`if (!gap || input.someoneAround) return null`). The cat then only *answers* things, and each kind of answer is rationed: the same kind of event gets one answer per **12 minutes** (`dedupWindowMs`), one per person per 2 minutes, and nothing within 25 seconds of the last one (`director/src/config.ts`). Today the director threw away 109 "someone is lingering" events, 749 sounds and 30 gestures as repeats.
- So a visit goes: a greeting, perhaps two or three more answers in the first minute, then close to nothing for ten minutes except blinks and ear flicks.

**The wave.** A wave is found from the body-pose model, not from the hand (`perception/src/core/wave.ts`): the wrist has to be above the elbow and swing sideways by at least 0.4 of the person's shoulder width (about 16 cm) three times within 1.6 seconds. That means:
- a wave made with the hand alone, turning at the wrist, is invisible to it (the wrist hardly moves);
- a small or slow forearm wave falls short;
- with the G100's wide lens a 16 cm swing at 3 m is about 20 pixels, close to the model's own jitter.
- When a wave *is* seen, the page waves back at once by itself, unless the cat is walking or in the middle of something, in which case the wave is dropped. The director then usually ignores it as a repeat (12 minutes).
- What is not known: which of these is why the owner's waves fail. The detector keeps no record of near misses.

**One more fact that matters here.** With a person in view the hologram is not holding 60 frames a second: 43 at 11:27 today on the G100 (the three vision models took 827 ms of every second), with nothing else heavy running. More motion while someone watches will be shown at that rate until the vision work is lightened (`living-frame/PLAN-framerate.md`).

## The proposal

### 1. Company behaviour: the cat does things for an audience

With someone around, the cat keeps doing unprompted things, chosen for a watcher, in place of going quiet:

- **What it does:** mostly small things aimed at the person (looks at them, head tilt, lean in, stretch, paw wave), sometimes a walk to another spot and back, sometimes a float, sometimes **a hop out through a wall and straight back in** (gone for 6 to 15 seconds, coming back by the other wall or with a peek). It does not wander off for minutes while someone is there.
- **It performs for attention and settles when ignored.** This is the push-back on "more whenever someone is in the scene": a person can sit in view of the camera for two hours reading, and a cat doing something every minute for two hours is the "why is it moving so much" complaint again. So the rhythm is liveliest in the first minutes after someone arrives or engages (comes closer, faces the frame, waves, speaks), and stretches out step by step when they stay without engaging, down to about the alone rhythm after a quarter of an hour. Any engagement brings it back up.
- **Answers are rationed less.** With company the 12-minute rule drops to a few minutes (and to seconds for a wave), by level (table below).
- **Alone: unchanged**, as the owner said it is fine.
- The time of day still colours everything as today (sleepy at night, livelier in the early evening); an asleep cat stays asleep until someone arrives.

### 2. The activity level

One setting, three values. It changes only how the cat behaves with company:

| | An unprompted thing, while someone is engaged | What it picks from | The same answer again after | A wave answered again after |
|---|---|---|---|---|
| **Low** | every 2 to 4 minutes | small gestures only | 6 minutes | 60 s |
| **Moderate** (default) | every 45 to 90 seconds | gestures 60 %, a walk 25 %, a float 8 %, a wall hop 7 % | 3 minutes | 30 s |
| **High** | every 20 to 45 seconds | gestures 40 %, walks 30 %, a float 12 %, wall hops 18 % | 90 seconds | 15 s |

These are starting numbers to be tuned on the shelf by the owner's eyes, in one table in `director/src/`. The level is kept across restarts (unlike AI mode, which is off at every start on purpose). It is set from Apple Home (part 4) and from Terminal (`./frame activity low|moderate|high`).

None of this costs money: unprompted moves and the rule-based answers never use the paid model. With AI mode on, shorter rationing means more questions to the model on a busy day, still inside the daily limits (300 requests, $0.25; today's two requests cost $0.0008).

### 3. An easier wave

In this order, smallest first:

1. **Loosen the detector now:** swing 0.40 to 0.28 shoulder widths (about 11 cm), two swings back and forth in place of three, within 2.0 seconds in place of 1.6, wrist level with the elbow or higher. A floor in pixels (the swing must also be at least 6 pixels) keeps far-away jitter from counting. The existing tests with synthetic jitter must still show no wave from a raised, still hand at 4 m.
2. **A raised open hand counts as hello.** The hand model already recognises an open palm held for 0.7 s when the person is near; today the page ignores it. It will wave back to it as it does to a wave. This catches the wave made with the hand alone.
3. **A wave is not thrown away when the cat is busy:** it is held for up to 3 seconds and answered when the cat is free (it lands from a hop, finishes a step).
4. **Keep a record of near misses** (numbers only, never pictures): for each raised arm, how far it swung, how many swings were counted, how big the person was in the picture, and whether it counted. Shown in `./frame status`. After a day the owner's real waves say whether the numbers in step 1 are right, in place of guessing.

The price is more false waves (someone scratching their head, talking with their hands). The cost of a false wave is a cat lifting its paw at you, which fits a livelier cat.

### 4. The control in Apple Home

Apple Home has no three-way picker for this kind of accessory. The honest choices:

- **A. One "Activity" tile with a slider that stops at three places** (recommended): low, moderate, high. Home will draw it as a fan or a light, because those are the kinds that have a slider; the name says what it is. One tile, and Siri understands "set Activity to 50 percent".
- **B. Three switches** (Low, Moderate, High) where switching one on switches the others off. Clear words, but three more tiles next to the four that are there.
- **C. One switch, "Lively"**: off is Moderate, on is High. The smallest, and no Low.

Same accessory, no new pairing (as with the tiles change on 27 Nov).

## Push-back, in short

- "More when someone is in the scene" is right, but tie it to attention, not to mere presence (part 1), or the cat will fidget at someone who has been on the sofa for an hour.
- Wall hops with someone watching should be out-and-back, not leaving.
- Loosen the wave and measure it, in place of loosening it blind (part 3, step 4).
- This will be seen at about 43 frames a second with a person in view until the vision work is lightened. That job is planned separately and would be worth doing next to this one.
- The polished copy of the cat, `ember-2`, has more to show an audience than `ember` (grooming, batting its tail, watching a mote, smoother hops). If a livelier cat is the aim, it may be worth another look once this is in. Not part of this plan.

## Order of work

1. **The wave** (page and perception): part 3. Smallest, and felt at once. One Opus 5.5 builder; tests in `perception/` and `living-frame/`.
2. **Company behaviour and the level** (director): parts 1 and 2, with `./frame activity`. One Opus 5.5 builder; the director's tests run on a fake clock, so an hour with a visitor can be replayed in a second and counted.
3. **The Home control** (HomeKit service): part 4, after the owner's choice.
4. **The owner tries the three levels on the shelf** and the numbers are tuned.

Each step is reviewed by the orchestrator (tests re-run, code read) before the next, committed to git, and takes effect at a restart of the frame, which is announced first. The page needs a rebuild for step 1.

## Decisions for the owner

1. **The Home control:** A (one slider, recommended), B (three switches) or C (one "Lively" switch)?
2. **Wall hops while someone watches:** yes as out-and-back (recommended), or never while someone is there?
3. **The default level:** Moderate (recommended)?
4. **Go-ahead** for steps 1 and 2 now, which do not depend on the answers to 1 to 3 except the default.
