# Plan: how the views follow each other on the Go

Written by the orchestrator (Claude Fable 5.2) on 04 Dec 2026, 09:50 EST. **Adopted by the owner on 4 Dec ("I think that's fine"), after asking what the two home pictures meant.** It would guide the hologram, snow globe and countdown work.

## What the owner said (04 Dec)

"One thing we'll have to think about is how we transition between all these clips. I'm almost thinking about getting rid of the cat and just doing like informational holograms. And so I think the thing that would stay the same is even for like the Christmas village and the snow globe, that the background of like the bookshelf should stay. So the green book on the right, the red one on the left, and the wooden background, all that kind of stuff, that whole box should stay, and all these things should be inside of it. But just consider how you would transition between these clips."

## What the Go allows

- It plays clips in name order, each a set number of times, round and round.
- At every change of clip it holds the last picture for a moment (0.15 to 0.4 s, measured). On a still picture that cannot be seen; in the middle of a movement it shows as a hitch.
- So a change of clip must fall on a picture that is not moving, and the last picture of one clip must be exactly the first picture of the next.

## The idea: two "home" pictures that every view starts from and returns to

- **Home 1, the empty shelf:** the bookshelf box and nothing else. The red book on the left, the green on the right, the wooden back and board, lit as always, nothing moving.
- **Home 2, the projector ready:** the same box with the metal projector up and its beam open and steady, showing nothing.

Every view is three short clips:

1. **Arriving,** once: from a home picture to the view.
2. **Staying,** repeated as long as wanted: the view itself, looping without a visible join.
3. **Leaving,** once: back to the same home picture.

**Why this works:**
- **Any view can follow any other,** in any order, because they all meet at the same still picture. No special clip is needed for each pair.
- **A view can be added or dropped** without re-making the others.
- **Each view is rendered once and stored.** Only the views whose numbers change are re-made each day.
- **How long a view stays** is its repeat count, a number in a small file.

## How each kind of view would arrive and leave

- **Holograms** (the temperatures, the rain chance, the countdown): from Home 2. The picture scans in at the top of the beam with a flicker of scan lines, and scans out the same way. Between two holograms the beam is empty for about a second.
- **The projector itself:** one clip brings it up from the board and opens the beam (Home 1 to Home 2), and one takes it down. They play once at the start and end of a run of holograms, so the projector does not go up and down for every one.
- **The snow globe or village:** from Home 1. It should arrive in a way that suits it. My suggestion: the first flakes begin to fall in the empty shelf, then the village rises gently out of the board, its lights coming on last. It leaves in reverse. The builder is asked for other ideas too.
- **Day and night** of the village are two views. Changing from one to the other is the same leave and arrive, or a slow change of light inside one longer clip if that looks better.

## The cat

The owner is "almost thinking about getting rid of the cat" in this show.

- **What the cat costs here:** its three clips (sleep, wake and tap, return) are about 64 of the show's 100 seconds and about 70 % of its file size. They are the reason the show had to be filmed as one take with careful joins.
- **What it gives:** it is the character the whole project began with, and it is what makes the weather feel like something a creature does and not a display.
- **My advice: do not delete it; make it one more view.** A cat view would start and end at Home 1 like any other: it comes in through a wall, naps or looks around, and leaves. It can be in the programme or not, by a line in a file. The weather no longer depends on it, and nothing is lost. The living frame on the Mac, where the cat reacts to the room, is untouched either way.
- If the owner prefers holograms only for now, the cat view simply is not made yet.

## A programme file

One small file on the Mac lists the views in order, how long each stays, and when it applies. For example:

- the temperatures: every day;
- the rain chance: only at 30 % or more;
- the countdown: only within 30 days of the date;
- the village: December, and night or day.

The daily job reads it, re-makes only what changed, and sends the clips with names that put them in order.

## Day and night, and choosing from Apple Home (later)

The helper that now runs on the Go has a clock and may restart the Go's menu without a password. So it could switch between a day programme and a night programme at set times, and offer the programmes in Apple Home as the tile's inputs, with no Mac involved. That is a possible later step with its own plan; nothing here depends on it.

## What must be true for the joins to be exact

- The home pictures are the same in every view, to the last dot: the shelf's own light does not drift, and the beam's shimmer is at one fixed point of its cycle whenever a clip starts or ends there.
- Each clip is checked against the home picture frame for frame when it is made, as the clip store already checks stored clips.

## What it would change in the work under way

- **Hologram:** each hologram is made as arriving, staying and leaving clips from Home 2. The work on the cat's wake clip (the beam's fixed width) is on hold, because it matters only if the cat stays in this show as it is.
- **Snow globe:** it sits inside the unchanged shelf box, and is built so it can arrive and leave.
- **The daily job:** it would assemble the day's programme from stored views. This is a larger change than Group 1's and gets its own steps after the looks are approved.

## Decisions for the owner

1. **Adopt the two home pictures** as the rule for every view?
2. **The cat:** holograms only for now, or the cat as one optional view?
3. **Is "snow first, then the village rises from the board"** the right kind of arrival for the village, or would a plainer fade suit better?

## Progress log

### 04 Dec 2026, 09:53 EST: adopted (orchestrator)

- **The owner agreed to the two home pictures** as the rule for every view: "I think that's fine."
- **The cat:** not answered directly. Taken as "holograms only for now": no cat view is made yet, and nothing of the cat's is deleted or changed. The owner's earlier words: "I'm almost thinking about getting rid of the cat and just doing like informational holograms."
- **The village's arrival:** not answered directly; the snow globe builder is asked for its idea and a plainer alternative, to be judged from clips.
- **Passed to the builders:**
  - **Hologram:** the old step 3 (the cat's wake clip) is dropped. New: the projector's "up" and "down" clips between Home 1 and Home 2, each hologram as arriving, staying and leaving, and a separate programme script, with today's daily show left working.
  - **Snow globe:** first pass unchanged; its scene, when out, must draw Home 1 exactly.
- **Home 1 is defined as** what the page draws with the cat hidden and no scene settings (the loop maker's `--still --no-cat --action none`).
- **Later, its own steps:** the programme file and the daily job assembling a day's programme from stored views.
- **4 Dec 11:41: the programme file and the assembling tool are in `main`** (`69391f6`, `7a90ce9`): `weather-show/programme.json` lists the views in order with each one's stay and when it applies; `weather-show/programme/assemble.mjs` picks the day's views, films only the takes its store lacks, refuses a join off its home picture, and writes the clips in playing order. Run on `main` at 11:46 with the village's night clips: 14 clips, a round of 219 s, all from the store. Known small things: only the four hologram joins are compared by md5 (a scene's clips are trusted to their own report), and a scene's clip names repeat the view's name (`12-mountain-mountain-night-arrive.mp4`).
- **4 Dec 11:46: the first assembled programme is on the Go for the owner,** 20 clips (`p01` to `p20`, 965 MB, a round of about 4.5 minutes): the holograms from and to the projector, then the village at night and by day from and to the empty shelf (staying twice each for the look; made as four). The day's show is in `held/aside-show/`. **It must come off before the 05:00 job:** `node tools/go.mjs aside "p*" --as first-look`, then `node tools/go.mjs back show`.
- **Still a later step:** the daily job assembling the day's programme (after the owner approves the programme).
