# Plan: would Gaussian splats make this faster or better? (research only)

Written by the orchestrator (Claude Fable 5.2) on 03 Dec 2026, 14:48 EST. **Research only: nothing is installed, bought, downloaded to run, or changed on the Go or in the project's code.** An Opus 5.5 researcher carries it out; Fable 5.2 reviews the report before the owner sees it.

## What the owner asked (03 Dec)

"One other thing I was considering was like Gaussian splats. Instead of doing like a video with a quilt, maybe we look at that, and maybe that would be faster or better. I'm not sure." And: "the Gaussian splat thing could be a separate agent that works in the background to research that and how that would work on this display."

## The question, made exact

A Gaussian splat is a way of storing a 3D scene as millions of soft coloured blobs instead of surfaces. It could enter this project in three different places, and each needs its own answer:

1. **As what the Mac draws.** The scene or parts of it become splats, drawn by the same page, and still filmed, woven and sent to the Go as video. This changes how scenes are made, not how they reach the Go.
2. **As what the Go draws, live.** The Go would hold the splat and draw every view itself, with no video at all. This is the "instead of a video" idea.
3. **As a way to make scenes quickly.** Capture a real thing with a phone, or generate a scene from text or a picture, instead of hand-coding it.

For each: **is it possible on this hardware, is it faster than today, and does it look as good on this display?**

## What the researcher must know first

- **The project's own facts:**
  - `LESSONS.md`, all of it;
  - the newest block of `NEXT-SESSION.md`;
  - `PLAN-speed-review.md`, the timing table.
- **The Go:**
  - a 1440x2560 lens display that needs 45 to 66 views woven into one picture;
  - an Allwinner H618 with a Mali-G31 graphics chip (open "panfrost" driver), 2 GB of memory and 256 MB of video memory;
  - OpenGlass firmware, with our own build of its player (`go-player/`).
- **How it plays today:** 2880x2560 H.265 clips at about 29 frames a second.
- **The Mac:** an M5 MacBook Air. The page is three.js r184, with the cat as a moving, glowing shape drawn from code.

## Questions to answer

**A. Drawing splats for a lens display**
1. What does it cost to draw a splat scene 45 to 66 times a frame? Splats must be sorted by depth for each viewpoint; can neighbouring views share one sort?
2. Which three.js splat libraries are current and maintained (for example Spark, GaussianSplats3D, gsplat.js, PlayCanvas's)? Do they work with three.js r184 and with a page that draws many views itself?
3. Does Looking Glass support splats in its own software (Studio, Bridge, the WebXR library, the Go's stock firmware)? What does it say about quality and limits? Use the Looking Glass documentation tool if this session has one.

**B. The Go drawing splats itself**
4. Can a Mali-G31 class chip draw a useful splat scene at this resolution, with this many views, at a steady rate? Find measured figures from phones or boards of the same class, not guesses. State the largest scene that could plausibly work.
5. What would have to be built: a splat renderer inside our player, weaving on the Go, a file format? Size it roughly.
6. If full scenes cannot work, could a small splat or mesh object (the number) be drawn live over a playing clip?

**C. Motion**
7. The show is animation. What exists for moving splats (4D or "dynamic" splats, rigged splats)? File sizes, tools, and playback cost against a still scene.
8. Could the cat be a splat? It is a soft glowing shape animated from code; say plainly whether splats would help or hurt.

**D. Making scenes faster**
9. Capture: phone apps and tools that turn a real object or room into a splat. What quality, how long, and what does it cost?
10. Generation: tools that make a splat or a 3D scene from text or a picture. Which are free, which are paid, and what do the results look like on a display like this?
11. Editing and cleaning splats (for example SuperSplat). How much hand work?

**E. On this display**
12. How do splats look on Looking Glass displays in practice? Look for owners' reports and Looking Glass's own material.
13. Known weak points to check against this project's needs:
    - blur away from the glass;
    - dark scenes with glow;
    - see-through and additive effects like the hologram's light.

**F. Against today's numbers**
14. For each of the three uses, which stage of today's 19 minutes (filming 147 s, encoding 750 s, copying 190 s) would it shorten, lengthen or remove? Be honest where the answer is "none".

## What comes back

- **`reports/Gaussian splats on the Go 2026-12-03.md`**, decision first:
  - a verdict for each of the three uses: worth a trial, not worth it, or not possible, with the reason in a sentence;
  - the evidence behind each verdict, with sources and their dates;
  - the smallest trial that would settle each "worth a trial", with what to measure, how long it would take and what it would cost;
  - what is still unknown.
- **Notes** in `research_notes/gaussian-splats/`: sources read, figures found, dead ends.
- **Every claim is marked:** read in a source (with the link and date), measured by the researcher, or the researcher's own reasoning.

## Limits

- **Research only.**
  - Reading web pages and public code is fine.
  - No installs and no purchases.
  - No accounts, trials or sign-ups.
  - No running downloaded programs.
  - No Meshy or other paid calls.
- **The Go:** read-only looks over SSH are allowed (what graphics driver and limits it reports). Nothing that stops or slows the show, and no second decoder beside it.
- **The project:** only the report and the notes are written. No code changes and no commits.
- **Privacy:** the owner's name, email and address never go into a search or a web form.
- **Usage:** the owner is short of usage. Aim for one focused session; stop when the verdicts are supported, not when every source is read.

## Result (03 Dec 2026, 15:00 EST)

- The Opus 5.5 researcher finished (about 13 minutes, 194,000 tokens). Report: `reports/Gaussian splats on the Go 2026-12-03.md`; notes: `research_notes/gaussian-splats/`.
- **Verdicts:**
  1. The Mac draws splats and the Go plays video as today: worth one small free trial, for looks only. It makes filming slower.
  2. The Go draws splats itself: not possible at a useful size.
  3. Splats as a quick way to make a still object: worth a trial, folded into trial 1.
- **None shortens the daily 19 minutes.**
- Reviewed by the orchestrator: the verdicts follow from the evidence, and the uncertain figures are marked as such in the report. The trial waits for the owner's yes (it needs a library installed in a scratch copy and an object scanned with the owner's phone).
