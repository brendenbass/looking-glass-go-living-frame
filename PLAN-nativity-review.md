# Plan: the review of the nativity scene

Written by the orchestrator (Claude Fable 5.2) on 06 Dec 2026, about 22:25 EST (the commit's time; first written as 22:30 from memory), while the scene is being built. It is step 3 of `PLAN-nativity.md`. The paths of the pictures and clips are filled in under "The material" when the builder hands them over.

## What the owner asked (6 Dec)

"have fable 5.2 plan a review with attention to detail in the scene, and then have 3 agents (fable 5.2, opus 5.5, and sonnet 5.5) do the review and then have opus 5.5 make any changes they find are needed."

## What the review is for

To find everything in the scene that is wrong, missing, careless or unconvincing before the owner sees the finished view. The scene was judged so far by one builder and one orchestrator; three more pairs of eyes go over it piece by piece.

It is not a second design. The plan's choices stand (a hillside crib, night only, no drawn faces, the manger's glow, a solid star, nothing walks). A reviewer who thinks a choice is wrong says so in one line under "for the owner", and reviews the scene as planned.

## The three reviewers

Each works alone and sees none of the others' findings. Each gets all of the material and may report anything, but each has a first duty, so that every kind of detail has someone answerable for it.

**1. Fable 5.2: the picture and the telling.**
- **Depth:** what sits at which depth, and whether the depth is used. Anything that would read flat on the Go. Anything in front of the glass that the frame or a book wall cuts.
- **Light:** every lit surface traced to one of the four sources (the star, the lantern, the manger, Bethlehem's windows). Shadows fall away from their source. Nothing glows without a source. Nothing is buried in the dark or washed out; brightness is measured on a single view, not judged from the woven picture.
- **The story and its tradition:** who is there, where each one looks, what each one carries, the colours, the order in which they arrive. Anything a person who knows the Nativity would find wrong, odd or careless. Anything not reverent.
- **The whole:** balance, what the eye goes to first, whether it belongs beside the village, whether any motion distracts.

**2. Opus 5.5: the build.**
- **Geometry, from the layout and the code as well as the pictures:** feet on the ground (each figure's base against the hill's height at its place), nothing sunk, floating or passing through something else, no two surfaces in the same plane, no one-sided face turned the wrong way, no gap or crack that opens in the outermost views.
- **The clips:** Home 1 exact at both ends, the loop closing exactly, the joins, the bit rates against the limits, every clip's format. Checked again from the files, not taken from the builder's report.
- **Cost and safety:** draw calls, the tests (do they hold the plan's bounds, or only that the code runs?), the other views and Home 1 unchanged, the village's filming untouched, the programme's line off.
- **The record:** every claim in the builder's handoff checked against the files; anything in the plan that was not built, or built differently without being said.

**3. Sonnet 5.5: the inventory, piece by piece.**
- **Every item in the plan's picture, one line each:** there or not; where the plan says, in depth and in the window; its size inside the plan's bounds; its colours; told apart by shape and colour from the centre view and from both outermost views.
- **The counts:** the Child, Mary, Joseph, the ox, the donkey, the lamb, two shepherds, three sheep, three wise men, three different gifts, three crowns, one camel, the angel with two wings, the star's eight points, Bethlehem's houses and windows, two palms; the staff, the lantern, the crook, the manger, the hay.
- **Every close picture, region by region at full size:** broken or odd shapes, missing hands or heads, stray dots, hard edges where things meet, parts unlit or overlit, anything that looks unintended.
- **Every 2 s of the staying loop and every half second of arriving and leaving:** each thing arrives in the plan's order; nothing pops, jumps, flickers or hangs in the air on the way.

## Rules for the reviewers

- **They change nothing:** no edits to code or notes, no commits.
- **Never the Go,** never the secret files, no paid calls.
- **They may:** read everything, run the tests, cut frames out of the finished clips, and make extra stills with the builder's still tool. A still is a render: one at a time, under the main checkout's render lock, each reviewer on its own ports, written only under its own folder in `loops/out/nativity/review/`.
- **Seen or inferred:** every finding says whether it was seen in a picture (which one, where) or worked out from the code (file and line).

## What each reviewer hands back

- **Findings,** most serious first, each with: a short name; how serious (must fix, should fix, could be better); what and where (the object, the picture and the place in it, the frame, or the file and line); the evidence; a suggested change if there is an obvious one.
- **Checked and found right:** a short list, so the orchestrator knows what was covered.
- **For the owner:** at most three lines on choices of the plan the reviewer would make differently.
- No praise and no summary of the scene.

## After the three reports (the orchestrator)

1. **One list.** The same finding from two reviewers becomes one entry, with who found it.
2. **Each entry checked** against the picture or the code before it goes further. A finding that does not hold is struck out, with the reason.
3. **Needed or not.** Needed: it departs from the plan; it is a visible flaw; it breaks a rule of this display (light, depth, cost, joins); it is wrong or careless about the Nativity; the owner would notice it. Not needed: a change of taste beyond the plan, which goes on the owner's list instead.
4. **The needed changes go to the same Opus 5.5 builder,** as one numbered list. It makes them, films again, and answers each number with what it changed and a picture.
5. **Each number checked off** by the orchestrator against the new pictures. The list, with its outcome, is this file's log.

## The material

Handed over by the builder at 23:06 on 6 Dec; filled in at 23:08.

- **The builder's worktree:** `/Users/you/holographic-frame/.claude/worktrees/agent-aa6a27323f5c5012d`, branch `worktree-agent-aa6a27323f5c5012d`, commits `0eaf45b` (stage 1) and `c83e8fe` (stage 2). Not merged.
- **The review pack:** `loops/out/nativity/review-pack/` in that worktree; `INDEX.md` lists its 101 files and ends with the commands for an extra still. In it: the staying picture (centre, both outermost views, woven), close crops of the five groups from three views, the staying loop every 2 s, arriving and leaving every 0.5 s, the three clips with their report, the inventory, `MOTION.md`, the proofs, and before-and-after pictures of the orchestrator's eight corrections.
- **The code:** `living-frame/src/scene/nativityLayout.ts` and `nativity.ts`, `living-frame/test/nativity.test.ts`, `snow-globe/tools/` (`film-view.mjs`, `film-lib.mjs`, `nativity-stills.mjs`, `nativity-check.mjs`, `region-light.mjs`), the line in `weather-show/programme.json`.
- **The builder's handoff:** `snow-globe/HANDOFF-nativity.md` in that worktree.
- **Each reviewer's own folder and ports** (in that worktree): Fable 5.2 `loops/out/nativity/review/fable/`, ports 5231 to 5233; Opus 5.5 `loops/out/nativity/review/opus/`, 5241 to 5243; Sonnet 5.5 `loops/out/nativity/review/sonnet/`, 5251 to 5253.

## Progress log

### 06 Dec 2026, 23:08 EST: the three reviewers start (orchestrator)

- The scene as filmed at stage 2: arriving 25.8 Mbit/s, staying 17.8, leaving 23.6; Home 1 exact at both ends, the loop closing exactly (the builder's report; the Opus reviewer checks it again from the files).
- Three reviewers started at once, each alone: Fable 5.2 (the picture and the telling), Opus 5.5 (the build), Sonnet 5.5 (the inventory).

### 06 Dec 2026, 23:42 EST: the three reports are in; the one list (orchestrator)

- **The reports:** Sonnet 5.5 (the inventory; 12 findings, S1 to S12), Fable 5.2 (the picture and the telling; 19 findings, F1 to F19), Opus 5.5 (the build; 9 findings, O1 to O9). Each worked alone. Their evidence is in `loops/out/nativity/review/{fable,opus}/` in the builder's worktree; Sonnet made no extra stills.
- **Found right by all who looked:** every figure, gift, crown and star point is there and counted; the sizes are inside the plan's bounds; the order of arriving and leaving is the plan's; the three clips' format, bit rates and sidecars; Home 1 exact at both ends and the loop closing exactly (Opus ran the check again and decoded every frame); the tests (360); 2 draw calls; the programme's line off; the other views unchanged; nothing committed that should not be.
- **Checked by the orchestrator before anything went on the list:** the code lines cited for N4 and N6 (`nativity.ts` 931 to 933 and 753); the A/B picture for N4 (`review/opus/offset-ab/view0-AB-roof-kings.png`: the dashes on the roof and the purple king's mantle are there with the offset and gone without it); the measured report for N2 (`review/opus/geo-report.txt`: sheep-a and sheep-c 0.64 and 0.81 cm inside the ledge, the crook 0.52 cm in the air); the stable crop for N1, N3, N10 and N11; the arriving sheet for N7 and N8.

#### The one list (for the same Opus 5.5 builder)

**A. Must be put right**

- **N1. The animals' muzzles on the Child** (F1, S6). The donkey's muzzle lies on the Child's feet and the ox's sits right behind the Child's head. Raise and draw back both heads: in the centre view at least 0.15 cm of dark between each muzzle and the Child; heads over the manger's rim, not in it.
- **N2. Two sheep half inside the shepherd's ledge; his crook in the air** (O2). Level patches overlap and the first one wins. One shared terrace for a group, or no overlapping patches; every vertex of every figure on or above the drawn ground; the crook's foot on its ground.
- **N3. The lamb is cut by the window's bottom edge** (O3). It stays in front of the glass, raised on a small heap of straw: everything in front of the glass at height y at least 0.123 times its z, plus 0.03 cm. The straw is ragged, not a straight bar with square ends, and ends by z +0.45 (F19).
- **N4. Dashes and specks on layered surfaces** (O1, S9, S10, F12). The polygon offset on the solid mesh pulls edge-on triangles in front of nearer surfaces. Keep the offset only while the hill is squashed onto the board, or drop it and lift the squashed hill 0.01 cm.
- **N5. The side groups are lost from the side views** (F2, S4). The plan asked that every figure be told apart from the outermost views; the tests looked at the centre view only. The target, set here: **every person whole in views 8 to 57; head and upper body in views 0 and 65; the camel's head and hump in every view.** The centre-view rules stay (no figure overlapping another, none within 0.4 cm of a book wall, all three sheep whole). The way: nearer and lower, not deeper and higher. The side figures may stand between z -0.4 and -2.2, and the camel no deeper than about -3.5, turned to come down toward the viewer. This replaces the plan's depth bands for the two side groups and undoes the stack of ledges on the left.
- **N6. The glows slide off their sources in the side views** (F3, O4). The halo is moved along the camera's axis; move it toward the eye instead, so it stays centred on the star, the lantern, the Child and the windows in every view.
- **N7. The lantern hangs in the air beside the half-grown stable** (S1, F16). It takes the stable's base, or lights only when the stable is up.
- **N8. Shadows lie on the hill before their casters arrive and after they leave** (F4). A second star share without the figures' shadows, blended by each caster's stage; the same for the stable's shadow.

**B. Should be put right**

- **N9. The star reads as a flat white cut-out** (F10). Its body is clipped to white, so the facets and the thickness cannot be seen. Lower its emission and deepen the facet term until the darkest facet is near 0.4 of the brightest. Its front tip no farther forward than z +0.5 at full swell (O8).
- **N10. The Child** (S2, F9). No skin shows and the head does not read. A skin-toned face, the head about 0.10 in radius, the wrap a warm cream. The Child may be a little larger than life, up to 0.8 cm long, as crib figures are. The lantern's glass amber, so the Child is the brightest thing in the stable (F19).
- **N11. Heads and faces** (S3, F5). Mary's and Joseph's heads are split down the middle into two colours: the veil or hair wraps the head and the face is a rounded patch on the side the figure looks toward. Faces are lit only from straight above: add the star's light bounced off the ground for surfaces that face down. The angel's head bowed toward the Child. No drawn faces: the plan stands.
- **N12. The kneeling shepherd is still as dark as the rock round him** (F8). A lighter tunic and an open place (with N5). The shepherds' head bands above the brow, where they do not read as a blindfold (F19).
- **N13. The far wise men** (S5, F6, F19). The myrrh jar pale, about 0.3 cm tall with a neck and stopper, held above the hands. The purple and green kings' crowns broader and a lighter gold. The dark king's skin a step lighter. Their robes lighter values of the same hues, so they are not darker than the hill behind them. The censer's chain at least 0.25 mm thick.
- **N14. The path** (F7, S10). Its top reach is the brightest ground in the picture and reads as a smear of light. No lighter than about 1.3 times the sand, narrower, a darker uphill edge, and carried visibly down to the stable's corner.
- **N15. Bethlehem** (F11, S10, O5). The haze by membership, so all six houses sit back alike. House 6 moved clear of house 3.
- **N16. The animals** (F12, F14, F15, O6). The camel's cloth a real draped cloth with a straight gold edge, clear of the hump; its legs about 1.5 times as thick. The sheep on shorter, thicker legs with dark brown-grey faces, not black stilts. The donkey's ears shorter, splayed and laid back, and no eye dots. The ox's tail inside the stable.
- **N17. The leaving order** (Fable, for the owner; adopted by the orchestrator as a correction to the plan). Leaving in exact reverse takes the Child from the manger first and leaves Mary and Joseph at an empty crib. The Child, Mary and Joseph leave together, the manger's glow going with them; then the animals, the stable, the land, the star last. Arriving stays as planned.
- **N18. Tests that hold the bounds** (O8). Every vertex on or above the drawn ground; no overlapping patches; the bottom edge for things in front of the glass; N5's views; each glow centred on its source in views 0 and 65; the star's tip; the star's eight-fold symmetry; the filming tool says so when a clip is over its limit. The reviewer's own tests are in `review/opus/test/`.

**C. Small things, each done unless it puts something in A or B at risk**

- **N19.** Nothing thinner than 0.25 mm anywhere (the lantern's rod, the plank gaps, the hay); faces that share a plane pulled apart (the manger's boards, the parapets) (F12, O7).
- **N20.** Chance meetings: the olive whose trunk shows under the angel's hem from the side; the camel's head on the palm's trunk; the rocks at the angel's hands and the standing shepherd's shoulder (F13).
- **N21.** Figures arrive and leave keeping their proportions and coming up out of the dark, not out of a flat disc; rocks and shrubs not squashed into pits while the hill rises (S8, S12, F16).
- **N22.** The gold sliver of the roof left at 4.5 s of leaving (S11).
- **N23.** Mary's mantle a lighter blue (F19).
- **N24.** The star lights the box a little: the book walls beside it at about grey 35 to 40 in the centre view, no more (F17).
- **N25.** The angel's wings with an arched top edge and feathers hanging, as a bird's (F19, S7).
- **N26. The record** (O9): the handoff's known flaws brought up to date; what a merge needs (the page's code changes, so the next 05:00 run films every take once; the clips must be copied to main's `loops/out/nativity/view`; the links stay uncommitted).

#### Not on the list, and why

- **The hill lit less toward its foot, and the star's light moon-cold blue** (F18 and Fable's note): a change of the picture's mood beyond the plan. For the owner.
- **The stable's group a third larger, with fewer figures at the sides** (Fable's note): a different composition. For the owner.
- **The lamb moved behind the glass** (Opus's note): it stays in front, raised (N3), because depth in front of the glass is what this display is for.
- **A drawn face on each figure** (Sonnet's note): the plan's "no drawn faces" stands; N11 makes the heads read.

### 07 Dec 2026, 01:30 EST: stage 3 is back; each number checked off; a last short pass (orchestrator)

- **The builder's stage 3** (branch `worktree-agent-aa6a27323f5c5012d`, commits `9b5678d`, `6072e01`, `23a5f5c`, `81f1909`, `79fc8ff`; not merged): all 26 answered in `loops/out/nativity/review-pack-2/ANSWERS.md` in its worktree, each with file and line, the measured bound and a before-and-after picture.
- **Checked by the orchestrator** against the pictures (the large centre view; views 0, 8, 33, 57, 65; the N4 A/B; the arriving and leaving sheets; the stable, shepherds, kings, star, Mary's head and Bethlehem pairs), the suites re-run in the builder's worktree (`living-frame` 366, the snow-globe tools 5, programme tool 16, tools 26, loop maker 81; type check clean), and the changes to shared files read (`config.ts`, `main.ts`, `offline.ts`, `preview.ts`, `globeLayout.ts`, `film-view.mjs`: additions only; with the scene off nothing of the nativity is loaded).
- **The outcome, number by number:**
  - **A, all done.** N1 the muzzles clear of the Child (ox 0.159 cm, donkey 0.209; 0.15 asked). N2 no figure sunk more than 0.019 cm, the crook's foot on the board, no overlapping patches. N3 the lamb whole on a ragged straw heap. N4 no dashes (the A/B: 3,831 pixels differ in view 0 with the old offset forced on, none as built). N5 every person at least 99 % seen in views 8 to 57, head and upper body at least 98 % in views 0 and 65; **done differently:** the left strip is about 1.0 cm wide, so the shepherds stand side by side at the foot and the sheep on two steps above them; the third wise man on a step behind the other two; the camel behind the stable's right end. N6 glows centred on their sources from every view. N7 the lantern comes up with the stable. N8 no shadow before its caster.
  - **B, all done.** N9 the star's facets show (darkest over brightest 0.43). N10 the Child has a face and is the brightest thing in the stable (wrap 0.54 against the lantern's glass 0.30). N11 hoods with a face opening, bounce light, the angel's head bowed. N12 the kneeling shepherd lighter. N13 jar, crowns, robes, chain. N14 the path 1.12 times the sand. N15 Bethlehem hazed alike. N16 the animals. N17 the Child, Mary and Joseph leave together. N18 the tests (42 for the nativity; `test/viewRaster.ts` counts what each view shows).
  - **C, all done:** N19 to N26.
- **The clips at stage 3:** arriving 21.7, staying 16.7, leaving 20.4 Mbit/s; Home 1 exact at both ends; the loop closes.
- **Three visible things remain, sent back as stage 4 (01:30), the last pass:**
  - **P1 (must). A dark gap between the star and its glow.** The fix for N9 starts the glow past the star's points, so the halo is hollow. Measured on the large centre view between the points: grey 23 to 39 just outside the star, 60 to 76 farther out, 14 to 20 far away. A faint ring also shows at 0.5 s of arriving before any star.
  - **P2 (should). The camel reads as standing on the stable's roof** from the centre and the left; from the right it reads well.
  - **P3 (should). The left steps read as shelves,** the sheep stacked over the shepherds' heads on legs like stool legs.
  - The builder leaves P2 or P3 if either cannot be done simply inside the N bounds, and hands back by 04:00 so the Mac is free for the 05:00 job.
- **An open observation, not explained:** the builder's proof that the other views are unchanged (18 pictures, md5 by md5 against commit `6df0cc9`) gave 16, 16, 18 and 18 of 18 over four full runs on the branch; the two short runs each differed in one village-by-night case, a different one each time, and each matched when drawn again alone. The base gave 18 of 18 twice. The village's drawing code is not changed by the branch, and the village's clips are not filmed again by a merge. [inference: a load-time race in a long run, there before this branch; two runs of the base are too few to say.] Evidence: `review-pack-2/checks/before-summary-stage3.json`.

### 07 Dec 2026, 02:03 EST: stage 4 back and checked; merged into `main` (orchestrator)

- **Stage 4** (commits `283d1ba`, `336b493`; filming finished 01:57), answered in the "Stage 4" section of `ANSWERS.md`, pictures in `review-pack-2/stage4/`:
  - **P1, done.** The star's glow sits just behind the star on the line from the eye, so the star's own faces hide its middle. Checked by the orchestrator on the new large centre view, between the points: grey 120, 113, 103, 92 going outward (it was 23 to 39, then 60 to 76). The lantern had the same gap and is put right. At 0.5 s of arriving no ring shows. A test holds that the brightness never rises outward from the star's edge.
  - **P2, done.** The camel stands on its own rock ledge behind the stable's right end, turned three-quarters; its hooves are seen from views 0, 8 and 33. It reads as a camel from every one of the five views.
  - **P3, done in part.** The ledges' edges are uneven and the risers sloped and rock-toned; the sheep's legs are short. The left side still reads as steps with the sheep above the shepherds: the strip between the book wall and the stable is 1.0 cm wide and holds two shepherds side by side (N5).
- **The clips:** arriving 21.4, staying 16.1, leaving 19.9 Mbit/s (limits 65, 50, 65); Home 1 identical at both ends; the loop closes (`loops/out/nativity/view/nativity-report.json`, read by the orchestrator; the clips probed: H.265 2880x2560, 240, 480 and 210 frames, no B-frames).
- **The other views:** 18 of 18 pictures identical to the base at the final code (the fifth full run; the count over all runs is 16, 16, 18, 18, 18).
- **Merged into `main`** at 02:02 (`0b7266e`). On `main`: `living-frame` 367 tests, daily job 108, tools 26, programme tool 16, loop maker 81, snow-globe tools 5; type check clean. The one conflict, in `LESSONS.md`, kept both sides' entries. The clips are copied to `loops/out/nativity/view/` (not in git). The programme's line is `"on": false`; the daily job's dry run on `main` says "left out: nativity: switched off".
- **Known flaws, as they stand** (also in `snow-globe/HANDOFF-nativity.md`): the left side reads as steps; the star's halo is strong (about grey 120 at its edge); in the centre view the camel's rump comes within about 0.1 cm of the purple king's jar; the hoods' round face openings look a little like helmets when enlarged; where two groups' shadows fall on one point, only the darker comes and goes with its caster.
- **For the owner, from the review** (not changed, their choice): the hill lit less toward its foot with a colder, bluer starlight; the stable's group a third larger with fewer figures at the sides. And whether and when the nativity joins the daily programme.
