# Plan: better tools for making scenes (a skill, Blender, two test figures)

Written by the orchestrator (Claude Fable 5.2) on 15 Dec 2026, 09:33 EST. Opus 5.5 does the making; Fable 5.2 plans, reviews and advises (the owner, 15 Dec: "Use fable 5.2 to plan and review and advise. Use opus 5.5 to execute").

## What the owner agreed to (15 Dec)

Asked "look at any type of skills or plugins that might make better scenes or provide better context or some sort of skill for this work", and reminded the orchestrator of Meshy's animation limits against code. Then "yes, go ahead in that order":
1. write our own skill for hologram scenes;
2. install Blender and the skill pack `EL4CTEO/blender-skills`, after its code is read;
3. make Mary twice, once in Blender and once with Meshy, at most **25 Meshy credits** in all.

**What moves is animated in code** (decided 26 Nov for the cat, `reports/Looking Glass Go reactive characters.md` line 142). Blender and Meshy supply shapes only.

## Step 1: the skill `hologram-scene`

- **Where:** `.claude/skills/hologram-scene/`, in git, so every session and builder in this project has it.
- **What it is for:** anyone planning, building or reviewing a scene or a figure for the Go. It must save them from reading 60 KB of lessons to find the twenty facts that matter, and stop the faults already found once.
- **Files:**
  - `SKILL.md` (at most about 150 lines): when to use it; the display in one paragraph; the order of work; the bounds in one table; the ten faults most worth checking; pointers to the two files below.
  - `references/bounds.md`: every number, each with its source (file and date) and whether it was measured, worked out, or is the maker's advice.
  - `references/review.md`: the checklist for a review, piece by piece, with which views to look at and what evidence to ask for.
- **Sources:** `LESSONS.md`, `PLAN-nativity-review.md`, `snow-globe/HANDOFF-nativity.md`, `PLAN-snow-globe.md`, `tools/README.md`, and Looking Glass's 3D design guidelines (scene composition, lighting, materials and textures, post-processing, performance).
- **Where the maker's advice and our findings differ, say both and which to follow here:**
  - in front of the glass: they allow only small things, briefly; **the owner wants the full depth used in every scene, from two inches in front to the fake wall** (15 Dec; `LESSONS.md`, "Working with the owner"; the limits in `PLAN-nativity.md`, "The depth pass");
  - bloom and other screen effects: they recommend them; here they shimmer between views, so never;
  - backdrops: they advise light and textured; ours are dark;
  - detail: they praise fine materials; a view here is 372 by 682 pixels, so outline and colour come first.
- **It points to the lessons, it does not copy them.** A number that changes is changed in one place.

## Step 2: Blender and the skill pack

- The orchestrator reads the pack's code at tag `v2.0.0` (commit `4f39969`) before anything is installed, and writes what it does here.
- Blender from Homebrew's cask (5.3.1). Nothing of either goes into the page or the daily job.

## Step 3: the two Marys

- **One reference picture for both,** so the comparison is of the method, not of the design. Kneeling, turned to the Child, blue mantle over a lighter robe, hands together, head bowed; a calm crib figure; no drawn face.
- **Same place, size, pose direction and light as today's Mary** (about 1.2 cm tall), each brought into the nativity's one merged mesh with its colours on the vertices, so the scene's own baked light falls on all three alike.
- **A page setting `mary=code|blender|meshy`,** default `code`, which draws today's scene byte for byte.
- **Bounds:** at most 10,000 triangles a figure; no new draw call; nothing thinner than 0.25 mm; the nativity's tests pass for each.
- **Stills before anything else,** three pictures from each of views 0, 33 and 65, then on the Go for the owner. No clips are filmed.
- **The question for the owner:** can you see a difference on the Go, and which do you prefer? If there is none, Meshy is dropped and nothing more is spent.

## Progress log

### 15 Dec 2026, 09:34 EST: the skill is being written; the Blender pack's code is read (orchestrator)

- **Step 1** is with an Opus 5.5 builder, in its own worktree.
- **`EL4CTEO/blender-skills`, tag `v2.0.0` (commit `4f39969074a7f2dd922f90c2b055eba7bbc80e61`, MIT), searched in full and read in part** (the program that starts Blender in full; the shared helper's first half; the instructions of core, sculpting, clothing, export and asset checks):
  - the skills' scripts import only Python's own library, `numpy` and Blender's; no network call, no secrets read, no hooks, no background server;
  - the only programs they start are Blender itself and, on Windows, a path converter;
  - they write where `--save`, `--out` or `--out-dir` says; Blender starts with factory settings, so nothing of the Mac's Blender settings changes;
  - the 31 copies of the shared helper are identical to the original; no hidden characters in the text.
- **How it goes in:** not as a plugin, which could update itself to code nobody here has read. Nine of the 32 skills are copied as they stand into `.claude/skills/` with the licence and the commit named: `blender-core`, `-sculpting`, `-clothing`, `-retopology-uv`, `-game-optimization`, `-export-pipelines`, `-asset-qa`, `-interchange-qa`, `-texture-baking`. The other 23 would only lengthen the list every session reads.

### 15 Dec 2026, 09:40 EST: step 2 is done and merged (orchestrator)

- **Blender 5.3.1** from Homebrew's cask (`/opt/homebrew/bin/blender`; signed and notarised by the Blender Foundation). Homebrew's own clean-up after the install removed old download caches only.
- **The nine skills** are in `.claude/skills/`, compared file by file with the copy that was read: identical. Where they came from and how to update them: `.claude/skills/BLENDER-SKILLS.md`.
- **Proved from Blender to three.js** with a small test shape: size and place arrive right (Blender's up becomes up, its front faces the viewer, one unit is one centimetre here); vertex colours arrive as linear values. **Trap:** with a material that does not use the colours, the figure arrives all white.
- **For step 3:** colours as a float colour attribute wired into the material's Base Color, which gives the same form as the nativity's own colours.

### 15 Dec 2026, 09:52 EST: step 1 is done and merged (orchestrator)

- **The skill `hologram-scene`** (`.claude/skills/hologram-scene/`, 104 lines and two reference files) is in `main`, and `CLAUDE.md` tells every session to use it before scene work. Reviewed twice: the first draft was written before the owner's depth rule, which now comes first in it.
- **Found while checking:** the side-view formula in `LESSONS.md` used the wrong eye distance (52.97 for 53.93 cm); corrected there.
- **Step 3 starts** with the reference picture only. The orchestrator looks at it before a model is bought. Credits: 4,200 on the account at 09:26 today; at most 25 to be spent (a picture 6, a textured model 15).

### 15 Dec 2026, 09:59 EST: the reference picture is approved; Meshy's budget raised by the owner (orchestrator)

- **The reference picture** (6 credits, first try) is approved and was sent to the owner. Both Marys are being made from it, with the same four colours and the same shading in the folds.
- **The owner:** "I have a bunch of meshy credits. It is fine to use them." So the 25-credit limit is lifted. This test may use 100 more, for up to four tries at the model. Balance now [private].

### 15 Dec 2026, 10:27 EST: both Marys are made; all three are on the Go for the owner (orchestrator)

- **Built** on branch `worktree-agent-a04432358967d0c55` (`5e655c5`; not merged): `mary=code|blender|meshy`, default today's, proved unchanged. Re-run by the orchestrator: 462 tests, type check clean. The changes to shared code are small.
- **Meshy:** 15 credits, first try; 21 used in all; balance [private]. [private] triangles; Blender's 6,268. No new draw call.
- **The orchestrator's view of the stills:** both are clearly better than today's, whose hood reads as a helmet; Meshy's is best (she kneels, bows to the Child, has real folds). At a view's own size the two new ones are close.
- **On the Go:** `00a-mary-today`, `00b-mary-blender`, `00c-mary-meshy`, about 20 s each, after the countdown's look. **The 05:00 run does not clear these: take them off by hand before it** (`node tools/go.mjs aside '00a-*' '00b-*' '00c-*' --as mary`).
- **Not merged until the owner has chosen;** then the choice goes into the depth pass, so the page's code changes once.

### 17 Dec 2026, 08:21 EST: the owner chose Meshy's Mary; four more figures made; the rest ordered (orchestrator)

- **The owner, on the Go:** "Mary meshy is the best Mary version."
- **The Child, Joseph and both shepherds** on the same branch (to `d7a5182`, 517 tests; not merged): 84 credits, no retries, balance [private] (105 used in all). Two draw calls as before; 69,131 triangles in the scene.
- **The orchestrator's look:** Joseph is the best figure in the scene; the five read as one carved set. Weak: the shepherds against the hill, Joseph's face in shadow. Sent to the nativity builder as light, not colour.
- **Ordered next, at most 260 credits:** the three wise men, the angel (body and one wing as parts, beaten by the code), the ox, donkey, camel, sheep and lamb.
