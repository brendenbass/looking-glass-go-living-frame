# Reviewing a scene for the Go

Use this when a scene's stills or clips come back from a builder, and again after each round of changes. The worked example is `PLAN-nativity-review.md`: the plan of the review, the one list N1 to N26 built from three reports, and how each number was checked off. Bound numbers (W4, V1 ...) are in `bounds.md`.

## Rules for a reviewer

- **Change nothing:** no edits to code or notes, no commits. **Never the Go,** never the secret files (`NEXT-SESSION.md`, "Rules that must not be broken"), no paid calls.
- **You may** read everything, run the tests, cut frames out of the finished clips and make extra stills. A still is a render: one at a time, under the main checkout's render lock (`RENDER_LOCK=/Users/you/holographic-frame/loops/out/.render.lock`), on your own ports, written only under your own folder (for the nativity it was `loops/out/nativity/review/<reviewer>/` in the builder's worktree).
- **Say for every finding whether it was seen** (which picture, where in it) **or worked out** (file and line). Ask the same of the builder's claims: check them from the files, not from the handoff.

## If there are three reviewers

The owner's way for the nativity (6 Dec): three reviewers on different models, each alone, each with all the material but one first duty, so every kind of detail has someone answerable for it. It found what one builder and one orchestrator had passed (LESSONS, Owner, 6 Dec).
1. **The picture and the telling:** depth, light, the story, the whole.
2. **The build:** geometry from the code as well as the pictures, the clips from the files, cost and safety, the record.
3. **The inventory:** every item one line; counts; every close picture region by region; motion frame by frame.

A reviewer alone takes all three, in that order.

## What to look at

- **The large centre view** (1440 x 2560): the composition, and brightness measured with `node snow-globe/tools/region-light.mjs <png> "name:x,y,w,h"`.
- **Views 0, 8, 33, 57 and 65**, each at its own size (372 x 682) and enlarged x3: what each view keeps of every figure, the window's edges, specks and dashes. The centre view hides these faults: the side groups were lost only in the side views, and the polygon offset's dashes were about four times worse at a view's own size (L8).
- **The woven picture** only to see the whole. Never judge sharpness or brightness from it: its wide footprints are depth, not blur (LESSONS, Rendering, 6 Dec).
- **Motion:** the staying loop every 2 s; arriving and leaving every 0.5 s. Frames cut from a finished clip are woven pictures: use them for timing, pops and joins, and single views for everything else.
- **Before and after** for each change: `node snow-globe/tools/pair.mjs <before.png> <after.png> <out.png> "before" "after"` (a gamma above 1 shows a faint edge; say so if used).

## The checklist, piece by piece

**Depth and the window** (the owner's rule of 15 Dec comes first: `SKILL.md`, "Depth comes first")
- What is the nearest thing and what is the farthest, in cm? The rule asks for about +5 to -8 (W0).
- How many separate layers are there, with real gaps between them? A continuous slope counts as one.
- What slides past what between views 8 and 57? Ask the builder for a table: each layer's depth and its travel relative to the subject over views 8 to 57 (travel per depth in `bounds.md`, W6; two layers move by the difference of their signed travels, so one in front and one behind add up).
- Is anything in front cut by any edge of the window, in any view from 0 to 65 (W4, W5)? Check the outermost views, not the centre.
- Behind: each figure's head and upper body seen in views 8 to 57 (W8), counted with `viewRaster.ts`. Asking more (every figure whole from every view) is the fault that stacked the nativity's side figures into steps (W9).
- Only what must be read sharp (numbers, faces) at the glass (W1). Judge depth on single views and on the Go, never by "no smear in the woven picture".

**Ground and surfaces**
- Every vertex of every figure on or above the drawn ground, not only its lowest point at its centre: overlapping level patches let the first one win and sank two sheep (N2).
- Nothing floating, sunk or passing through something else; no two faces in one plane (the manger's boards, N19); no one-sided face turned away (a mirrored corner order hides it silently; LESSONS, Rendering, 4 Dec).
- No polygon offset on a merged mesh: compare views 0 and 65 with it forced on and off (N4, L8).
- Nothing thinner than S1; no crack that opens in the outermost views.

**Light**
- Every lit surface traced to a source that can be seen; shadows fall away from it (L1); nothing glows without a source.
- No shadow on the ground before its caster arrives or after it leaves (N8).
- Faces under a high light not left dark (bounce light, N11); nothing buried in the dark or washed out, measured on a single view.
- Each glow: centred on its source in views 0 and 65 (N6); no rim at its quad's edge; no dark ring between the source and its halo; not washing its own source to white (L5); an emissive solid shows its facets (L4).
- A beam or glow no brighter than about 40 % of what it shows (L3).

**The story and the inventory**
- Every item of the plan's picture: there or not, its place in depth and in the window, its size inside the bounds, its colours, told apart by shape and colour from the centre view and from views 0 and 65.
- The counts. Anything a person who knows the subject would find wrong, odd or careless; anything comic in a devotional scene.
- Every close picture at full size, region by region: broken shapes, missing hands or heads, stray dots, hard edges where things meet, parts unlit or overlit.

**Motion**
- Each thing arrives and leaves in the plan's order, keeping its proportions; nothing pops, jumps, flickers or hangs in the air; glows wait for their object.
- The order makes sense backwards too: leaving in exact reverse took the Child from the manger first (N17).
- Nothing walks or falls fast unless its cost was measured (V3).

**The clips, from the files**
- Home 1 to the byte at both ends; the frame after the loop equal to its first; the joins ordinary steps (`<out>/<name>-report.json` from `film-view.mjs`, or `node snow-globe/tools/nativity-check.mjs --set nativity --out <file.json>` for the nativity).
- Format and bit rate, read from the clip itself:
  `ffprobe -v error -select_streams v -show_entries stream=codec_name,width,height,nb_frames,pix_fmt -show_entries format=bit_rate,duration -of default=nw=1 <clip>` (want hevc, 2880 x 2560, yuv420p, within V1) and
  `ffprobe -v error -select_streams v -show_entries frame=pict_type -of csv=p=0 <clip> | sort | uniq -c` (no B frames). The sidecar beside it: `{"finished":true,"repeat":N,"wide":2}`.

**Cost and safety**
- Draw calls a view within C1; a modelled figure within C3.
- The tests hold the plan's bounds, not only that the code runs: in the nativity they test every vertex against the ground, the bottom edge, what each view shows (`living-frame/test/viewRaster.ts`), each glow on its source. Run them: `cd living-frame && npx vitest run` and `npx tsc --noEmit`; `node --test snow-globe/tools/test/film-lib.test.mjs`.
- With the scene off, Home 1 unchanged; the other views unchanged (`nativity-check.mjs --set before`, on this checkout and with `--tree <base checkout>`). A case that differs once is drawn again alone (`--only <name>`) before it is called a change: long runs have given one-off differences twice (LESSONS, Rendering, 6 and 7 Dec).
- The programme's line for the view is `"on": false` in `weather-show/programme.json`.
- Nothing committed that should not be: no `node_modules` links, nothing secret (`git status` in the worktree).

**The record**
- Every claim in the builder's handoff checked against the files; anything in the plan not built, or built differently without saying so.

## What a reviewer hands back

- **Findings, most serious first,** each with: a short name; how serious (must fix, should fix, could be better); what and where (the object; the picture and the place in it, or the frame, or the file and line); the evidence; a suggested change if there is an obvious one.
- **Checked and found right:** a short list, so the orchestrator knows what was covered.
- **For the owner:** at most three lines on choices of the plan the reviewer would make differently.
- No praise, no summary of the scene.

## After the reports (the orchestrator)

1. **One list:** the same finding from two reviewers becomes one entry, with who found it.
2. **Each entry checked** against the picture or the code before it goes further; one that does not hold is struck out with the reason.
3. **Needed or not.** Needed: it departs from the plan, is a visible flaw, breaks a rule of this display (light, depth, cost, joins), is wrong about the subject, or the owner would notice it. A change of taste beyond the plan goes on the owner's list instead.
4. **Each bound with a number** and weighed against the others before it is sent (W9).
5. **The same builder** makes the changes, films again, and answers each number with what changed, where (file and line), the measured bound and a before-and-after picture.
6. **Each number checked off** against the new pictures, then **the whole picture looked at again**: a fix checked only by its own measure left a dark ring round the star that no test looked for (LESSONS, Rendering, 7 Dec).
7. **The owner sees it on the Go** before its programme line is switched on; a merge keeps the line `"on": false` until their word.
