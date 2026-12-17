# Bounds: every number, with its source

Written 15 Dec 2026 from the files named in each row; each number was checked in its source that day.

**Kinds.** *measured*: on the Go, on the Mac or in the files. *worked out*: from geometry or code, not measured on the Go. *owner*: the owner's word after seeing it on the Go. *plan*: a bound a plan or review set from the findings (advice, not a law of the display). *maker*: Looking Glass's own guidelines.

**Units.** cm in the scene; the glass at z = 0, minus behind it, plus in front; y up from the shelf board; x from the window's middle.

**LESSONS.md** entries are named by section and date ("Rendering", "The Go", "Owner" for "Rendering clips on the Mac", "The Looking Glass Go and its video", "Working with the owner"). Read the entry for the story; this file holds only the number.

**N1 to N26** are the items of the nativity's review list (`PLAN-nativity-review.md`, "The one list", 6 Dec).

Rows marked * are repeated in `SKILL.md` (its table, its display paragraph or "Depth comes first"). Change both when one changes.

## The display

| # | Number | Kind | Source |
|---|---|---|---|
| D1* | Window 7.449 x 13.243 cm: the panel's 1440 x 2560 px at 491 DPI | worked out | `living-frame/src/config.ts` (header, `GO_WINDOW`); `calibration/bridge-output-devices.json` (DPI, screenW, screenH) |
| D2 | Box: book walls at x = +-3.725, board at y = 0, back panel at z = -8 | code | `config.ts` `box.depth` 8; `living-frame/src/scene/mountainLayout.ts` `BACK_Z` -7.98 |
| D3* | 66 views (quilt 4092 x 4092, 11 x 6), each view 372 x 682 px | worked out (4092/11, 4092/6) | calibration file `defaultQuilt`; `config.ts` preset "66"; `research_notes/OpenGlass code read 2026-11-30.md` |
| D4* | View cone 54 degrees; view 0 seen from the left | measured (the Go's saved calibration) | calibration file `viewCone` 54; `living-frame/src/scene/nativityLayout.ts` `VIEWS` |
| D5 | The virtual eye 53.93 cm in front of the glass, at mid-height (y 6.62), field of view 14 degrees | worked out | `config.ts` header ("53.9 cm"); `nativityLayout.ts` `EYE`; LESSONS Rendering, 4 Dec ("about 54 cm") |
| D6 | View v's eye sits 53.93 x tan(54 degrees x ((v + 0.5)/66 - 0.5)) cm to the side: -26.99 cm (view 0), -19.68 (8), +0.39 (33), +19.68 (57), +26.99 (65) | worked out (node, 15 Dec) | `nativityLayout.ts` `viewEye` |
| D7 | 1 cm of depth shows about 1 cm sideways across the whole cone (1.001 from D5, D6); about 175 px per cm in the woven picture | worked out; measured in the woven picture | LESSONS Rendering, 6 Dec ("A wide footprint ... is depth, not blur") |
| D8 | One pixel step in the woven picture is about 10.7 views apart | worked out | LESSONS The Go, 1 Dec (halved colour) |
| D9 | The Go draws 28.3 to 29.7 frames a second, never quite 30 | measured, 1 to 4 Dec | LESSONS The Go ("does not quite play 30", "H.265 rain plays at full speed", "20-clip programme") |
| D10 | It holds the last frame 0.11 to 0.17 s at each repeat and 0.15 to 0.4 s at each change of clip | measured (corrected 1 Dec, 15:40) | LESSONS The Go, 1 Dec |
| D11 | Video memory is a 256 MB pool; one 2880 x 2560 frame is 11 MB; keep reference frames few | measured, 1 Dec | LESSONS The Go |

## Depth and the window

| # | Number | Kind | Source |
|---|---|---|---|
| W0* | Use the whole depth: from about 5 cm (two inches) in front of the glass to the wooden back at -8 cm (the "fake wall"), in separate layers with gaps, so near things slide past far ones. It wins over the maker's advice to stay behind the glass and over the older habit here of keeping everything within about 1 cm of it | owner, 15 Dec | LESSONS Owner, 15 Dec (first entry); `PLAN-nativity.md` ("The depth pass") |
| W0b* | Still things in front at most about +3 cm; farther out only what moves there slowly and comes back. A still star at +4.2 and angel at +3.4 read "a bit soft", not doubled | owner on the Go, 17 Dec | `PLAN-depth.md` (17 Dec) |
| W1* | Only what must be read sharp (numbers, faces) belongs at the glass, where the Go is sharpest. The cat moved 1.9 cm back read as blurry | plan, with the owner's rule of 15 Dec; owner on the Go, 1 Dec | LESSONS Owner, 15 Dec; LESSONS Rendering ("The cat stays near the glass") |
| W2 | Fine detail within about 1 cm of the glass; farther back, big plain shapes; far scenery may be soft. Plan advice about detail only: it is no reason to keep a scene shallow (W0) | plan | `PLAN-nativity.md` ("What this display asks for") |
| W3 | Snow 0.8 cm deep (0.6 the fallback) went up as a look on 6 Dec; the owner had not answered by 7 Dec | open | `NEXT-SESSION.md`; `PLAN-countdown.md` |
| W4* | In front of the glass at depth z, a point stays inside the window's bottom and top edges from every view only if 0.123 z <= y <= 13.243 - 0.123 z (6.62 / 53.93 = 0.1228; views differ only sideways). The nativity adds a 0.03 margin at the bottom | worked out (node, 15 Dec) | LESSONS Rendering, 6 Dec; `nativityLayout.ts` `FRONT_BOTTOM`, `seenFrom` |
| W5* | In front, nothing may be cut by any edge of the window, from any view: a thing cut by the edge while it stands before it stops looking solid. With D = 53.93, E the eye's offset (26.99 for all views, 19.68 for views 8 to 57), k = D / (D - z): abs(x) <= (3.725 - E (k - 1)) / k. Values in W6 | plan, 15 Dec; geometry worked out (node, 15 Dec) | `PLAN-nativity.md` ("The depth pass"); `nativityLayout.ts` `viewEye`, `seenFrom` |
| W6 | What fits at each depth (table below) | worked out (node, 15 Dec, closed form and a brute-force check over the views with `seenFrom`) | `nativityLayout.ts` `EYE`, `VIEWS`, `viewEye`, `seenFrom` |
| W7* | Behind the glass at depth d, a point stays inside the window's sides from every view only if abs(x) + (26.99 - abs(x)) x d / (53.93 + d) <= 3.725 (the same formula as W5 with z = -d). Behind, the edge may cut background, as a real window does; for figures W8 applies | worked out (node, 15 Dec) | `nativityLayout.ts` `EYE`, `viewEye`; LESSONS Rendering, 6 Dec (see the disagreements below) |
| W8* | The default for figures behind the glass: each figure's head and upper body seen in views 8 to 57. The nativity's first version asked every person whole in views 8 to 57 and head and upper body in views 0 and 65; that caused the steps (W9) | plan, 15 Dec; the first version plan, 6 Dec | `PLAN-nativity.md` ("The depth pass", item 5); `PLAN-nativity-review.md` N5; count it with `living-frame/test/viewRaster.ts` |
| W9 | The trade-off found on 7 Dec: beside a stable at the glass, the strip to a book wall was about 1.0 cm (left) and 1.4 cm (right). Two figures fill it, so asking every side figure to be whole from every view put the rest on steps above them | measured in the layout, 7 Dec | LESSONS Rendering, 7 Dec ("Asking for every side figure ...") |
| W10 | Figures at least 0.4 cm from a book wall in the centre view | plan | N5; `nativityLayout.ts` `WALL_GAP` |
| W11 | "Nearer and lower, not deeper and higher" (side figures between z -0.4 and -2.2) was the nativity's first answer to losing figures at the sides, and it caused the steps. Replaced by W0 and W8 | plan, 6 Dec; superseded 15 Dec | N5; `PLAN-nativity.md` ("The depth pass") |

**W6, what fits at each depth.** z in cm, plus in front of the glass. Half-widths are how far from the middle a point may be and stay inside the window's sides; travel is how far a point moves on the glass between the outermost views compared (in front and behind move opposite ways, so two layers slide past each other by the sum); pixels are a view's own (50 per cm), averaged over the 65 steps between neighbouring views.

| z | half-width, all views | half-width, views 8 to 57 | lowest and highest point (in front) | travel, views 0 to 65 | travel, views 8 to 57 | px between neighbouring views |
|---|---|---|---|---|---|---|
| +5 | 0.88 | 1.55 | 0.61 to 12.63 | 5.52 | 4.02 | 4.2 |
| +4 | 1.45 | 1.99 | 0.49 to 12.75 | 4.33 | 3.15 | 3.3 |
| +3 | 2.02 | 2.42 | 0.37 to 12.87 | 3.18 | 2.32 | 2.4 |
| +2 | 2.59 | 2.86 | 0.25 to 13.00 | 2.08 | 1.52 | 1.6 |
| +1 | 3.16 | 3.29 | 0.12 to 13.12 | 1.02 | 0.74 | 0.8 |
| 0 | 3.72 | 3.72 | 0 to 13.24 | 0 | 0 | 0 |
| -1 | 3.29 | 3.43 | - | 0.98 | 0.72 | 0.8 |
| -2 | 2.86 | 3.13 | - | 1.93 | 1.41 | 1.5 |
| -4 | 2.00 | 2.54 | - | 3.73 | 2.72 | 2.9 |
| -6 | 1.14 | 1.95 | - | 5.41 | 3.94 | 4.2 |
| -8 | 0.27 | 1.36 | - | 6.97 | 5.08 | 5.4 |

Formulas, with D = 53.93 cm (the eye's distance) and E the eye's offset (26.99 for views 0 and 65, 19.68 for views 8 and 57): in front, abs(x) <= (3.725 (D - z) - E z) / D and 0.123 z <= y <= 13.243 - 0.123 z; behind (z = -d), abs(x) <= (3.725 (D + d) - E d) / D; travel between the views at -E and +E is 2 E abs(z) / (D - z). So at +5 the step between neighbouring views (4.2 px) is smaller than the back wall's at -8 (5.4 px): by that measure the front is no softer than the wall [worked out, not yet seen on the Go].

**History.** Until 15 Dec the bounds in front were the nativity's first ones: nothing in the window's outer fifths (abs(x) <= 2.23) and z at most +0.8 (built: +0.45 for the lamb's straw, +0.482 for the star's tip). W5 and W6 replace them.

## Size and detail

| # | Number | Kind | Source |
|---|---|---|---|
| S1* | Nothing thinner than 0.25 mm, about 1.2 px of a view (372 px over 7.45 cm is 50 px per cm); it holds for colour bands as well as for geometry (the orchestrator, 15 Dec) | plan; px worked out | `PLAN-nativity-review.md` N19; `PLAN-scene-tools.md` step 3 |
| S2 | Figures 1.6 to 2.0 cm tall standing, about 1.2 kneeling; a face is then about 10 px at the Go's own size | plan; measured in pictures | `PLAN-nativity.md` ("The figures"); `snow-globe/HANDOFF-nativity.md` ("Known flaws") |
| S3 | Two things that must read as apart: at least 0.15 cm of dark between them in the centre view | plan | N1 (the animals' muzzles and the Child) |
| S4 | Small text reads badly; prefer big shapes and numbers | owner, 30 Nov | LESSONS The Go |
| S5 | The board is seen almost edge-on: snow or shadow lying on it shows as a thin strip; light has to show on upright surfaces | seen in stills, 4 Dec | LESSONS Rendering |
| S6 | The shelf is 7.45 cm wide | measured | LESSONS Rendering ("The shelf is 7.45 cm wide") |

## Drawing cost

| # | Number | Kind | Source |
|---|---|---|---|
| C1* | At most about 12 draw calls a view; the nativity uses 2 of its own (6 with the box), the village 6 or 7 | plan; measured | `PLAN-nativity.md` ("Limits", log 6 Dec); `PLAN-snow-globe.md` (log 4 Dec) |
| C2 | Every mesh is drawn once per view, 45 to 66 times a frame, so draw calls matter more than triangles | worked out | LESSONS Rendering ("Nothing computed in screen space") |
| C3* | A modelled figure (Blender, Meshy) at most 10,000 triangles, no new draw call | plan, 15 Dec | `PLAN-scene-tools.md` step 3 |
| C4 | The nativity's own mesh: 46,885 triangles, 29,418 vertices, light baked in about 180 ms | measured, 7 Dec | `snow-globe/HANDOFF-nativity.md` ("Measurements") |
| C5 | Filming a frame of 66 views takes about 0.055 s; 48 or 45 views save only 11 to 12 %; 45 views breaks the timeline's quilt checks | measured, 3 Dec | LESSONS Rendering |
| C6 | A take peaks at about 2 to 2.5 GB on this 16 GB Mac: one render at a time | measured | LESSONS Rendering ("One render at a time") |
| C7 | Filming the nativity's three clips takes about 2.5 min | measured, 7 Dec | `snow-globe/HANDOFF-nativity.md` ("How to run it") |

## Video cost and format

| # | Number | Kind | Source |
|---|---|---|---|
| V1* | Staying clip at most 50 Mbit/s (never over 70); arriving and leaving at most 65 | plan | `PLAN-nativity.md` ("Limits"); `snow-globe/tools/film-lib.mjs` `CLIP_LIMITS` |
| V1b | Since 17 Dec the limit for a staying clip is 110 Mbit/s: a 190.6 Mbit/s H.265 clip (the temperatures on a rain day) drew 29.7 frames a second on the Go | measured, 15 Dec; plan, 17 Dec | `PLAN-home-player.md` (15 Dec, the player's trial); `PLAN-depth.md` (17 Dec) |
| V2 | Why that margin: H.265 programme clips of 10 to 77 Mbit/s all drew 29 to 30 frames a second on the Go; an H.264 clip of 229 Mbit/s decoded at 24.5 and stretched from 14 s to 17.2 s | measured, 3 and 4 Dec | LESSONS The Go ("20-clip programme"); LESSONS Rendering ("Fast particles") |
| V3* | Moving things cost: each falling flake about 1.3 Mbit/s; skiers and lift 12 to 17; rain's streaks 224; 34 slow flakes 35 in all; the nativity's staying loop (only lights and small parts moving) 16.1 | measured, 1 to 7 Dec | LESSONS Rendering (1 Dec, 4 Dec); `snow-globe/HANDOFF-nativity.md` |
| V4 | Turning costs more than swaying: the pair of numbers 77 Mbit/s turning, 58 swaying | measured, 4 Dec | LESSONS Rendering ("A plain pair of numbers") |
| V5* | A 2 s cost take predicted the film within about 4 % (313 against 325 Mbit/s); calibrated against a view already filmed (76.3 against 74.2), a new view's 52.5 came out 52.3 | measured, 1 and 6 Dec | LESSONS Rendering ("Check a new effect's bit rate", "Calibrate a 2 s cost take") |
| V6 | Clip format: H.265, double-wide 2880 x 2560 (each column twice, so halved colour stays full width), no B-frames, sidecar `{"finished": true, "repeat": N, "wide": 2}` | measured; owner chose double-wide, 1 Dec | LESSONS The Go, 1 Dec; made by `snow-globe/tools/film-view.mjs` |

## Timing and joins

| # | Number | Kind | Source |
|---|---|---|---|
| T1 | Arriving about 8 s; staying 16 s (12 to 20 allowed) repeated 4 times; leaving about 7 s | plan, as built | `PLAN-nativity.md`; `snow-globe/HANDOFF-nativity.md` |
| T2* | Arriving starts and leaving ends on Home 1 to the byte; the frame after the loop equals its first; with the scene off the page draws Home 1 in all 66 views | plan; checked by the tools | `PLAN-nativity.md` ("Limits"); `film-view.mjs`; `snow-globe/tools/nativity-check.mjs` |
| T3 | A hologram view meets the next at Home 2, which is one picture only at the first frame of each 14 s turn of the beam, so its arriving and leaving add up to 14 s | measured, 4 Dec | LESSONS Rendering ("The beam shimmers") |

## Light and brightness

| # | Number | Kind | Source |
|---|---|---|---|
| L1* | Light from one direction, cast on surfaces; every glow has a visible source; no streaks, shafts in the air or visible sun discs | owner, 1 Dec | LESSONS Rendering ("Light must make sense") |
| L2 | Day light from straight left looked flat; from the left and a little in front works | seen in stills, 4 Dec | LESSONS Rendering ("The shelf board is seen almost edge-on") |
| L3* | A beam or glow beside what it shows at most about 40 % of its luminance, no white core (the second pass measured 27 %) | plan; measured, 4 Dec | LESSONS Rendering ("A beam as bright", "A look asked for in words") |
| L4 | An emissive solid: its darkest facet at least about 0.4 of the brightest (built 0.43), or it reads as a flat cut-out | plan; measured, 7 Dec | N9; `PLAN-nativity-review.md` log 7 Dec |
| L5 | Glow shaders add their light after the screen's gamma: a linear 0.13 at a glow's middle added about 0.4 of the screen's range | measured, 7 Dec | LESSONS Rendering ("A glow drawn over a bright surface") |
| L6 | The scene's light reaches the box a little: book walls about grey 35 to 40 in the centre view (built 36 and 39) | plan; measured | N24; `snow-globe/HANDOFF-nativity.md` |
| L6b* | What glows lights the shelf: each source throws its colour on the books, the back wall and the board, and the light moves with its source. At the brightest spot on the book beside it about grey 60 to 90 (it replaces L6's 35 to 40), red and green still reading as themselves | owner, 17 Dec; the numbers are the plan's | `PLAN-depth.md` (17 Dec) |
| L7 | A lit path no lighter than about 1.3 times the ground beside it | plan | N14 |
| L8 | A polygon offset's dashes are about four times worse at a view's own size (372 px) than in the large centre picture | measured, 6 Dec | LESSONS Rendering (the nativity's review) |

## Looking Glass's own numbers

| # | Number | Kind | Source |
|---|---|---|---|
| K1 | Keep frame rates above 30 a second | maker | lfdocs, 3D Design Guidelines, Performance |
| K2 | "45 simultaneous views per frame"; ours are 66 (D3), the Go's default from Bridge | maker | Performance page |
| K3 | 200k to 300k polygons as the upper range on a high-end gaming computer | maker | Performance page |
| K4 | The Go: aspect 0.56, quilt 4092 x 4092, display 1440 x 2560 | maker | lfdocs Key Concepts, Quilts; Looking Glass Studio, Exporting Holograms; Bridge, Display Settings |

## Disagreements and gaps found while checking (15 Dec 2026)

- **W7.** LESSONS (Rendering, 6 Dec) first gave the side formula with 52.97 for the eye's distance and worked values 3.27, 2.83, 2.38. The code uses 53.93 (`config.ts`, `nativityLayout.ts`); 52.97 is 26.99 / tan 27 degrees, the cone's edge rather than view 65's centre. That formula gives 3.29, 2.85, 2.41, so the worked values matched neither. The entry is corrected in `LESSONS.md` with this skill (15 Dec). The gaps are under 0.05 cm, and the old values were on the safe side. Check real figures with `living-frame/test/viewRaster.ts`, not the formula.
- **W1, W2.** No sharpness bound has been measured on the Go. "0.9 cm behind the glass smears" (LESSONS, 4 Dec) was judged from the woven picture, and the 6 Dec entry corrects how it was used. On the Go there is only the cat at 1.9 cm (blurry). Since 15 Dec the owner's rule (W0) settles depth; sharpness at +5 and -8 is worked out, not seen.
- **The nativity's path** is given as 1.12 times the sand (`PLAN-nativity-review.md`, 7 Dec 01:30) and 1.20 (`snow-globe/HANDOFF-nativity.md`, stage 4). Both are under L7.
- **The Child's wrap against the lantern's glass** is 0.54 against 0.30 in the review log and 0.54 against 0.24 in the handoff (probably stages 3 and 4).
