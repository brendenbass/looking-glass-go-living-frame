# Plan: a nativity scene (a view for the programme)

Written by the orchestrator (Claude Fable 5.2) on 06 Dec 2026, 21:28 EST. An Opus 5.5 builder makes it in its own worktree. **A new scene beside the programme's views; it changes nothing in the daily programme until the owner says so.**

## What the owner asked

- 4 Dec: "We're going to do a nativity scene. Remember that".
- 6 Dec: "plan a nativity scene with fable 5.2, create it with opus 5.5, and then have fable 5.2 plan a review with attention to detail in the scene, and then have 3 agents (fable 5.2, opus 5.5, and sonnet 5.5) do the review and then have opus 5.5 make any changes they find are needed."

## What it is

The night of the Nativity as a crib scene inside the unchanged bookshelf box: the red book on the left, the green on the right, the wooden back and board, as in every view. Built from code with simple shapes, in the mountainside village's style. One version, at night. It is a scene view like the village: it arrives from the empty shelf (Home 1), stays as a loop, and leaves back to the empty shelf.

It is a devotional scene. Nothing comic, no cartoon faces, no jokes in the details.

## What this display asks for (from `LESSONS.md` and the owner's words)

- **Depth, used on purpose.** The owner on 6 Dec, of the countdown: "appears too flat. Doesn't take enough advantage of the holo display." Every main thing here sits at its own depth, and something turns.
- **The tall window.** The owner on the village: "a better way to make use of our vertical space." The scene is built up a hillside, with the star at the top.
- **Sharp only near the glass.** Small things 0.9 cm behind the glass smeared (4 Dec). Fine detail stays within about 1 cm of the glass; farther back, only big plain shapes.
- **Light that makes sense** (the owner, 1 Dec): every glow has a source that can be seen, light shows where it lands on surfaces, shadows fall away from it. No rays or shafts drawn in the air, not even from the star.
- **Small moving things cost video bits; a big still scene is cheap.** Nothing walks.
- **No words.** Small text reads badly on the Go.

## The picture (bounds for the builder; cm, the glass at z = 0, minus is behind it)

**The ground:** a sandy, rocky hillside rising from just behind the glass to the back wall, banked against the two book walls, shaped like the village's near slope. A strip of the wooden board shows in front, and the wooden back shows above the hill.

**At the glass, the sharp zone (z 0 to -1.5): the stable and the Holy Family.**
- An open-fronted timber shelter with a sloping plank or thatch roof, about 4 cm wide and 3.2 cm tall, a little left of the middle.
- **The manger** in its middle, with hay, and **the Child** in it, wrapped in white.
- **Mary** kneeling at its left, turned toward the Child: a blue mantle over a lighter robe.
- **Joseph** standing at its right, turned toward the Child: brown and ochre, a staff in one hand, **a lantern** in the other or hung from the post beside him.
- **The ox and the donkey** behind the manger, in the stable's shadow, heads toward the Child.

**In front of the glass (z 0 to +0.8), away from the window's edges:** one lamb lying before the manger. Nothing in front of the glass may reach the outer fifth of the window on either side, or the frame would cut it.

**Left, on the first rise (z -1.5 to -3):** two shepherds, one standing with a crook and one kneeling, and three sheep.

**Right, on a path coming down the hill (z -1 to -3.5):** the three wise men in file toward the stable, each in a different rich colour with a crown, each carrying one gift: a gold casket, a censer of frankincense, a jar of myrrh. One camel behind them, higher on the path.

**Over the stable roof (z about -0.5):** the angel, white and gold, wings open, arms open, hovering.

**High in the window, at or just in front of the glass (y about 11, z 0 to +0.5):** the star. A solid, faceted star with eight points, the brightest thing in the picture, with real thickness so it shows its sides as the viewer moves. It is the scene's main light.

**Far back, on the hilltop against the back wall (z -5 to -8, allowed to be soft):** Bethlehem. A few flat-roofed and domed houses with two or three warm windows, and two palm trees. Big plain shapes only.

**The figures** are crib figures: smooth, simple, robed forms about 1.6 to 2.0 cm tall standing (about 1.2 kneeling), with hands and heads but no drawn faces. Each must be told apart by shape and colour alone, from the centre view and from the outermost views.

**The light:**
- **The star,** cool white-gold, from above and a little in front: it lights the roof, the tops of the figures and the hillside, and throws their shadows down and back.
- **The lantern,** warm, lighting Joseph's side and the inside of the stable.
- **The manger,** a small soft warm glow that lights Mary's and Joseph's faces and the animals' muzzles. Its source is the Child. Keep it modest: it must not wash the Child out to a white blob.
- **Bethlehem's windows,** warm and small.
- Everything else is deep blue night. No light without one of these sources.

## What moves (the staying loop, 16 s, closing exactly)

- **The star turns slowly** (by one point's spacing over the loop, so it closes) and swells gently a whole number of times.
- **The lantern and the manger's glow** breathe slowly, a whole number of times.
- **The angel** rises and sinks a little, wings in a slow beat.
- **Small life:** one sheep lowers and lifts its head; the donkey's ear flicks once; Bethlehem's windows twinkle slowly.
- **Nothing walks,** and nothing falls through the air.

**Arriving** (about 8 s, from the empty shelf): the star comes up first and its light lands on the empty board; the hillside and Bethlehem rise; the stable; then the figures in the story's order: the ox and donkey, Mary and Joseph, the Child (the manger's glow comes on), the angel, the shepherds and sheep, the wise men last. **Leaving** (about 7 s): the reverse, the star last. The builder may simplify how things come and go, but the order stays, and both clips end or start exactly on Home 1.

## Limits

- **Video cost:** the staying clip at most 50 Mbit/s (never over 70); arriving and leaving at most 65. A two-second cost take before any filming.
- **Drawing cost:** at most about 12 draw calls a view (the village has 6 or 7). Shapes merged into few pieces.
- **Nothing computed across the screen** (no bloom, no screen-space outlines): it shimmers between views.
- **With the scene off, the page draws Home 1 exactly,** byte for byte in all 66 views, and the village and every hologram draw as before.

## How it is built

- **As the village was:** `scene=nativity` in the offline page. Pure layout with tests in a new `living-frame/src/scene/nativityLayout.ts`; drawing in a new `nativity.ts`. The village's files are read for the pattern and changed as little as possible.
- **The live preview** (`?offline=1&preview=1&scene=nativity`) for arranging and timing.
- **Filmed with `snow-globe/tools/film-view.mjs`,** made to take this scene if it needs it, with the village's own clips left as they are. Clips and their reports go to `loops/out/nativity/view/`.
- **The programme:** one line for the view in `weather-show/programme.json`, after the village, with `"on": false`.

## The steps

1. **The builder: layout, scene and stills.** The centre view, the leftmost and rightmost views, and the woven picture, with the preview page working. **It hands back the stills before filming anything.** The orchestrator looks, puts one on the Go and says so.
2. **The builder: motion, the cost take, the three clips,** with their reports (Home 1 exact at both ends, the loop closing exactly), and a review pack of pictures.
3. **The orchestrator plans the review** (`PLAN-nativity-review.md`), with attention to the scene's details.
4. **Three reviewers at once, each working alone:** Fable 5.2, Opus 5.5 and Sonnet 5.5.
5. **The orchestrator gathers what they found** into one checked list of needed changes; the same Opus 5.5 builder makes them and films again; the orchestrator checks each one off.
6. **Merge into `main`** after the tests pass, and a clip on the Go for the owner. The programme's line stays off until the owner's word.

## Choices made in this plan (the owner can change any of them)

- A hillside crib, not a flat stable on the board.
- Night only.
- Figures without drawn faces.
- The manger glows softly.
- The star is a solid star inside the box, lighting the scene, with no rays in the air.
- Nothing walks.

## For the owner, after it has been seen on the Go

Whether it joins the daily programme, and when.

## Progress log

### 06 Dec 2026, 22:29 EST: stage 1 back; eight corrections; stage 2 under way (orchestrator)

- **Built** by the Opus 5.5 builder on branch `worktree-agent-aa6a27323f5c5012d` (commit `0eaf45b`; not merged): `scene=nativity` in the offline page (`nativityLayout.ts`, `nativity.ts`), everything in the plan's picture, the live preview, two tools (`snow-globe/tools/nativity-stills.mjs`, `nativity-check.mjs`), 31 new tests (355 in `living-frame`), the type check clean.
- **Cheap to draw:** 2 draw calls of its own a view (6 with the box), 44,627 triangles.
- **Proved by the builder:** with the scene off, Home 1 is byte-identical; a whole take starts and ends on Home 1; the staying loop closes; 18 pictures of the other views have the same md5s as before.
- **Its departures from the plan, accepted:** the stable's back wall a little behind the sharp zone (room for the ox and donkey); side knolls so the shepherds and wise men stand higher; two olive trees and rocks; its own hill profile.
- **The orchestrator's look at the stills** (`loops/out/nativity/stills/` in that worktree; the large centre view was sent to the owner): the stable with the Holy Family is the best part. Eight corrections sent back before any filming: the kneeling shepherd lost against the hill; two sheep cut by the stable; Bethlehem too light; the glows' round rims; the plain hill face (a path and terraces); the wise men stacked against the wall; heads that read bald or black; the donkey's loose shape.
- **Not on the Go yet.** The countdown's look was up for the owner, and the 05:00 run clears any look. To put it up when the owner is at the frame: a still with `node tools/look.mjs still --no-script --no-cat --page "scene=nativity" --at 0` (the builder's handoff; only its dry run has been tried), or the three finished clips with `node tools/go.mjs put` under names that sort before the show (`00a-…`, `00b-…`, `00c-…`), which the 05:00 run does not clear, so they must be taken off by hand before it.
- **Stage 2 under way:** the corrections, the motion, the cost take, the three clips, the programme's line (off), and a review pack for the three reviewers.

### 07 Dec 2026, 02:03 EST: built, reviewed by three, changed, merged; its line is off (orchestrator)

- **Steps 2 to 6 are done.** The record of the review, the one list of 26 changes, the check of each and the last pass is `PLAN-nativity-review.md` (its log).
- **In `main` since 02:02** (`0b7266e`): `scene=nativity` in the offline page; `living-frame/src/scene/nativity.ts`, `nativityLayout.ts`; 43 tests of its own; the tools `snow-globe/tools/nativity-stills.mjs`, `nativity-check.mjs`, `film-view.mjs --scene nativity`; the builder's handoff `snow-globe/HANDOFF-nativity.md`.
- **The clips:** `loops/out/nativity/view/` (arriving 8 s at 21.4 Mbit/s, staying 16 s at 16.1 made to repeat four times, leaving 7 s at 19.9). Home 1 exact at both ends; the loop closes.
- **Changed from this plan's picture, and why:**
  - The shepherds stand side by side at the foot of the left rise and the wise men at the foot of the right, near the glass, with the sheep and the third wise man on rock steps above them. Farther back and higher, they were lost from the side views.
  - The camel stands on a ledge behind the stable's right end.
  - The lamb lies on a raised straw heap, so the window's bottom edge does not cut it.
  - Leaving: the Child, Mary and Joseph leave together, not the Child first.
- **Not on the Go yet.** The countdown's look was up for the owner, and the 05:00 run clears any look. To put it up: `node tools/look.mjs clip --no-script --no-cat --page "scene=nativity&nativityIn=1" --from 240 --to 720` was not tried; the tried way is the finished clips with the toolbox (`node tools/go.mjs put` under names that sort before the show, taken off again before 05:00).
- **The programme's line** (`weather-show/programme.json`, `"id": "nativity"`) is `"on": false` until the owner's word.

### 15 Dec 2026, 09:46 EST: in the daily programme; and the owner asks for depth (orchestrator)

- **Switched on** in `weather-show/programme.json` (`6fad165`), after the village: the owner, "put the nativity scene up that you already had built".
- **The owner, on every scene:** "we need to make good use of the depth, two inches in front of the glass and the depth all the way back to the fake wall so we can get good parallax. Otherwise it feels very flat." The nativity uses only 0.45 cm in front, and its hill is one slope from the glass to the wall, which gives little parallax. Hence the pass below.

## The depth pass (planned 15 Dec 2026, 09:46 EST; an Opus 5.5 builder makes it)

**Aim:** from the same seat, moving the head makes near things slide clearly past middle things, and those past far things. The telling, the figures and the light stay; where things stand changes.

**What fits, worked out from the views' geometry** (eye 54 cm away, views 27 cm to either side, window 7.45 x 13.2 cm):

| cm from the glass | half-width seen from every view | from views 8 to 57 | lowest height | sideways travel over all views | pixels between neighbouring views |
|---|---|---|---|---|---|
| +5 | 0.9 | 1.5 | 0.64 | 5.5 cm | 4.2 |
| +4 | 1.4 | 2.0 | 0.52 | 4.3 | 3.3 |
| +3 | 2.0 | 2.4 | 0.40 | 3.2 | 2.5 |
| +2 | 2.6 | 2.8 | 0.28 | 2.1 | 1.6 |
| 0 | 3.7 | 3.7 | 0 | 0 | 0 |
| -4 | 2.0 | 2.5 | - | 3.7 | 2.9 |
| -8 | 0.3 | 1.4 | - | 7.0 | 5.4 |

- **Five centimetres in front shifts as much between views as six behind,** and less than the wall at -8. So it should look no softer than the back does now [worked out, not yet seen on the Go].
- **In front, nothing may be cut by the frame:** a thing cut by the window's edge while it stands before it stops looking solid. Behind the glass the edge may cut background, as a real window does.

**Where things go (a start; the builder may shift them and says why):**
1. **Nearest, +4 to +5:** the star, at its present size, high and in the middle. It stays the main light, now from well in front.
2. **+2.5 to +3.5:** the angel, flying out over the stable toward the viewer, the whole wingspan inside the limit.
3. **+1 to +3, low and in the middle:** the lamb and one or two sheep on a tongue of rock or path that comes out of the scene and narrows toward the viewer. Nothing there is taller than about 0.9 cm, so the Child stays in view from every view.
4. **At the glass, 0 to -1.5:** the stable and the Holy Family, where it is sharpest. Unchanged.
5. **-1.5 to -5:** the hill broken into two or three separate ridges with real gaps between them, each overlapping the one behind. Shepherds, wise men and camel spread over these depths where N5's reason allows. **N5's exact bound may be relaxed** (it forced the figures into stacked steps): each person's head and upper body seen in views 8 to 57 is enough.
6. **-6 to -8:** Bethlehem close to the wall, with open space before it.

**Stills first, then one on the Go for the owner. No clip is filmed before the owner has seen it.**


### 15 Dec 2026, 10:41 EST: the depth pass's first stills; one is on the Go for the owner (orchestrator)

- **Built** on branch `worktree-agent-a9c3fafa032e5a869` (`c62c0bb`, `d4b2d8a`; not merged), behind `nativityDepth=full`; today's scene proved unchanged. Re-run by the orchestrator: 386 tests, type check clean. The write-up: `snow-globe/HANDOFF-nativity.md`, "The depth version", on that branch.
- **Star +4.2, angel +3.4, lamb +1.6 and a sheep +0.85 on a tongue of rock; the stable at the glass on a 0.7 cm rise; the hill in three ridges with gaps; the far king and the camel at -6.2; Bethlehem at the wall.** Things now move over 11 cm against one another across the views; today it is 6.
- **On the Go since 10:41** as `00d-nativity-deep` (about 40 s, after the three Marys; `00a-mary-today` shows today's layout for comparison). **Taken off by hand before 05:00,** with the Marys.
- **The orchestrator's look:** a clear gain. To put right: (1) **the purple king and the camel are as tall as the houses beside them**: smaller with distance, or nearer; (2) the angel's wing covers the camel's legs from the middle; (3) Bethlehem's hill is a broad plain grey face; (4) arriving and leaving are not designed yet: the tongue would be cut by the bottom edge while it rises.
- **Waiting for the owner's eye** before the next pass: is it deep enough, and are the star and the angel sharp enough that far out?

### 15 Dec 2026, 13:18 EST: the depth version's second pass (orchestrator)

- **On the same branch** (`dfae5bd`; not merged): 390 tests and the type check re-run by the orchestrator. Depths of the star, angel and lamb unchanged, for the owner to judge.
- **Put right:** the far king and camel at half size, at Bethlehem's gate, clear of the angel from views 8 to 57; the hill in two steps with olive trees and rocks; the lantern and the manger warmer; arriving and leaving made for this layout, nothing cut by the window's edges.
- **Still only in part:** the path to the stable reads in places; Mary's robe is near-white, not cream.
- **Not on the Go yet** (the Mac is at the owner's work). The still is ready: `loops/out/looks/depth2/00d-nativity-deep.mp4`; it replaces `00d-nativity-deep` when the Mac is home, with the title "Nativity deeper".

### 17 Dec 2026, 08:24 EST: the angel glides; the moving clip is on the Go (orchestrator)

- **The owner, 17 Dec:** slightly less deep than the second pass; the angel to move "slowly forward and backward in a slight sweeping motion".
- **Third pass** (same branch, `d004639`, `f79f68a`; not merged): the star at +3.1 and lower; the angel on one slow round of the 16 s loop from +0.8 to +2.8, turning and leaning; Mary from Meshy; filmed (26.4, 24.9 and 24.9 Mbit/s; Home 1 and the loop exact, read from the report by the orchestrator).
- **On the Go since 08:23** as `00d-nativity-deep`, titled "Nativity gliding angel", the staying clip only, 29.9 frames a second. The judged stills (the Marys, the second pass) are off, in `held/aside-looks2/`.
- **Next pass, once the whole Meshy cast is ready,** so it is filmed once: all the figures; light on Joseph's face and the shepherds; the far king's jar no longer in front of a lit window. The path stays as it is: it does not read on steep ground, and three tries are enough.

### 17 Dec 2026, 09:28 EST: the final depth version, with Meshy's whole cast, is on the Go (orchestrator)

- **Same branch** (`321c042`, `b9cc15d`, `1e4df2a`; not merged): every figure from Meshy but the ox and donkey, whose long necks put their muzzles on the Child; light on Joseph's face, the shepherds and the near wise men; the far king clear of a lit window. 570 tests by the builder; Home 1 and the loop exact (report read by the orchestrator). Arriving 26.6, staying 24.2, leaving 25.1 Mbit/s.
- **On the Go** as `00d-nativity-deep`, under the same title as before, "Nativity gliding angel"; the third pass is in `held/aside-looks3/`.
- **Waiting for the owner:** the angel's round (more, less, slower), the star, and whether it replaces the programme's nativity.
- **Open:** Meshy's ox and donkey with heads held high, if the owner minds the plain ones; a proof of today's take that gives one of two md5s by page-load timing (the picture drawn alone is identical).

### 17 Dec 2026, 10:32 EST: the light pass is on the Go, held on the screen (orchestrator)

- **Same branch** (`f8d705b`, `68eeb28`; not merged; 578 tests by the builder): the star still, with an uneven flicker of up to 13 % that its light follows, and a second wide glow; the angel with a soft glow of her own and a light that goes with her; every source lights the two books, the back wall and the board. Home 1 and the loop exact (report read by the orchestrator). Staying 23.4 Mbit/s.
- **On the Go** as `00d-nativity-deep`, "Nativity gliding angel", place 6; the version before is in `held/aside-looks4/`.
- **The limit found:** she is always in front of the glass, so her light is brightest at the books' front edge and swells as she nears it; it does not travel along the covers.
- **The orchestrator's look:** the books are the gain, from the side views most. The night is a little lighter over all; for the owner's eye.

### 17 Dec 2026, 14:14 EST: the nativity stands at the glass and is the daily one (orchestrator, at the owner's word)

- **Built** (`f663442`, `72ee22e`; 579 tests by the builder): no rise and no tongue; the stable's posts at z 0 and its thatch at +0.06; the stable and the Holy Family 1.2 times larger; the lamb and the sheep at the sides; the ridges and the town nearer; the angel, the star and the light on the books as the owner liked them. Staying 23.4 Mbit/s; Home 1 and the loop exact (report read by the orchestrator).
- **The orchestrator's look** (large centre view and five views, before and after): nothing stands before the family from any view, and they are the first thing seen.
- **Pushed 14:11,** chosen by name and playing at 29.8 frames a second; the six scene clips on the Go are the same files as on the Mac. The looks taken off. The code merged after the push.
- **Known:** the left strip (lamb, kneeling shepherd, sheep) is tight; the rock under the second wise man is dark.
