# AI-authored code characters: workflow, eyes, critics, appeal checks, model choice and a bake-off playbook (as of 2026-11-26)

Research date: 2026-11-26. This file sits on top of `code_built_characters_and_procedural_animation.md` (the "earlier notes"). That file covers the building blocks: geometry techniques, spring animation, IK, face atlases, draw-call structure, the ALIVE, Insect World and Miso cat showcases, `claude-animation-skills`, and the LLM-animation research (Keyframer, LogoMotion, MoVer, Animation2Code, LL3M). None of that is repeated here; it is referenced as "earlier notes §n". This file covers the *process* side: how practitioners structure AI builds, how they give the model eyes and a critic, which appeal rules can be written as checks, which models are strongest at visual and spatial code right now, and how to run a fair two-model bake-off. Model names are reproduced exactly as the cited pages print them. Anything seen only in a search snippet is marked as such.

## 1. Documented 2025–2026 workflows for AI-authored 3D characters and creatures in code

### Takeaway
In 2026 the most detailed public workflows are agent skills and code libraries, not diary-style blog posts. The main examples are img2threejs (reference image → pass-gated procedural three.js), threejs-procedural-animals (24 SDF-sculpted, auto-rigged species with render and compare tools), and smaller skills (ai-3d-animator-skill, ThreeJS-modeling-skill). They agree on five things:
- a written spec file before any geometry;
- building in a fixed order of passes;
- one standard review sheet per pass, compared against a reference;
- numeric gates enforced by scripts, with likeness judged by vision;
- hard caps on correction loops.

None of them publishes iteration counts or a before-and-after log for a *cartoon biped*.

### Cited Findings
**img2threejs** (GitHub; version badge 2.0.1, © 2026; the page showed 120 commits and 22.0k stars, but a skill directory lists it at 4.2k stars, so the count is unverified). It is an agent-agnostic skill for Hermes, Claude Code, Codex and OpenCode that rebuilds the object or character in one reference image as code-only three.js: a TypeScript `THREE.Group` factory plus a JSON spec. — [GitHub README](https://github.com/img2threejs/img2threejs); [skillsllm listing](https://skillsllm.com/skill/img2threejs)
- **Passes:** "blockout → structural → form → material → surface → lighting → interaction → optimization". Only the currently unlocked pass may be touched, and generation is fail-closed, returning `BLOCKED` when a gate fails. — [README](https://github.com/img2threejs/img2threejs); [SKILL.md](https://raw.githubusercontent.com/img2threejs/img2threejs/main/SKILL.md)
- **Intake:** a `detailInventory` of identity-defining details "blocks generation until the inventory is complete". At most 5 critical features overall and at most 3 important features per pass. Each small detail must map to a structured spec entry, "never prose only". — [README](https://github.com/img2threejs/img2threejs); [SKILL.md](https://raw.githubusercontent.com/img2threejs/img2threejs/main/SKILL.md)
- **Review:** the agent captures a turntable at 0, 90, 180 and 270 degrees, "not one frame", and packages one side-by-side reference-versus-render comparison sheet per pass. Non-planar forms must hold from at least two angles. — [SKILL.md](https://raw.githubusercontent.com/img2threejs/img2threejs/main/SKILL.md)
- **Division of labour:** "Scripts enforce; agent vision judges. Never let a script *score* visuals." Fidelity is scored 0–1. A failed identity-feature gate blocks `continue` even when the global score passes. — [SKILL.md](https://raw.githubusercontent.com/img2threejs/img2threejs/main/SKILL.md)
- **Loop caps:** by default 3 corrections per pass and 6 in total; reaching either limit is a hard stop. The loop also stops early on repeated defects, oscillation or plateau. Loop counts come from a recorded `reviewHistory`, "not memory". In its GLB route, corrections run one group per loop in the order camera → silhouette → face → clothing → accessory → materials → lighting, without combining groups. — [SKILL.md](https://raw.githubusercontent.com/img2threejs/img2threejs/main/SKILL.md)
- **Anti-patterns it lists:**
  - "One-shot mesh generation";
  - passing on the global score while an identity feature is wrong;
  - "Replacing a continuous face, cloth shell, or tail with floating primitives";
  - claiming "done" when the evidence only shows "improved";
  - keeping generated code as the only copy of design decisions (hand edits must be written back to the spec).

  — [SKILL.md](https://raw.githubusercontent.com/img2threejs/img2threejs/main/SKILL.md)
- **Self-description:** characters are "stylized reconstructions, not photoreal likeness". A single image cannot show hidden sides, so unseen regions are inferred and flagged. — [README](https://github.com/img2threejs/img2threejs)

**threejs-procedural-animals** (MIT; launch listed 2026-10-01). It builds 24 animals "generated entirely in code": SDF-sculpted bodies, auto-rigged with dual-quaternion skinning, IK gaits, and shell fur, feathers or scales. Quality tiers are low (11–15k vertices), medium (25–32k), high (65–80k) and hero (110–130k). The README does not say whether AI tools wrote it, but it has a "For AI agents" usage section and an `llms.txt`. — [GitHub](https://github.com/majidmanzarpour/threejs-procedural-animals); [Nicheloom launch](https://www.nicheloom.com/launches/37945/)
- **Authoring format:** each species is six modules: `index`, `rig`, `sculpt` (SDF primitives `ell`, `sphere`, `cone` and `lens`, each tied to a `bone` and `group`, with a blend radius `k`), `regions`, `coat` (palette hexes, each with its photo source) and `motion`. Units are metres; the bind pose stands on y = 0 facing +Z with left = +X. Every proportion number carries its source in a comment. — [AUTHORING.md](https://raw.githubusercontent.com/majidmanzarpour/threejs-procedural-animals/main/docs/AUTHORING.md)
- **Authoring workflow:**
  1. Check the bind pose in a side view against the reference before sculpting.
  2. Run tests, then metrics against `thresholds.json`: "Fix the cause and never loosen a threshold."
  3. Render the turntable, gait, face, action and tier sheets.
  4. Compare with reference photos using a silhouette overlay; "a 5% error in leg length or head size is visible".
  5. Test in the live showcase, because a species once lost all its fur in the live page while the harness looked fine.
  6. Render six seeds side by side.

  — [AUTHORING.md](https://raw.githubusercontent.com/majidmanzarpour/threejs-procedural-animals/main/docs/AUTHORING.md)
- **Lessons:**
  - Sculpt relative to joints, not absolute coordinates.
  - "A leg made of one cone per bone looks like a mannequin."
  - Blend limbs into the body over a wide region, or patterns tear at the hips and shoulders.
  - Model the head in head-local coordinates. "Wrong eyes kill a face faster than anything else", and eyeballs set too deep turn the lids into tunnels.
  - The cheetah, which "sets the quality bar", uses 128 primitives.

  — [AUTHORING.md](https://raw.githubusercontent.com/majidmanzarpour/threejs-procedural-animals/main/docs/AUTHORING.md)

**ai-3d-animator-skill** (GitHub, © 2026, 86 stars). Its phases are intake, art direction (14 "style bibles", including Cel/Anime with "toon bands, ink outline, smears" and Cartoon Bold with "saturated primaries, ink outlines"), storyboard, starting from an example model, build, animate, sound, a QA gate and delivery.
- It renders deterministically through `?still=1&t=1.0` and has an 11-point anti-pattern audit for "AI-looking" motion. The default failure it is written against is a "gray cube with linear easing".
- Every action gets anticipation, action and a settling overshoot.
- Overlap offsets: body at frame 0, head +2 frames, arms +4, tail +6.
- Its example cat is built from spheres only (a "zero sharp edges" rule), with volume-preserving squash and stretch and a tail that overlaps segment by segment.

— [GitHub README](https://github.com/matinsizen/ai-3d-animator-skill)

**ThreeJS-modeling-skill** v4.6.0 (for Codex, Claude Code, Gemini CLI, or a web chat):
- a three-item intake confirmation, then "one pure, seeded model", then verification;
- if a stage cannot be finished, it ends with a "Blocked" report;
- on polish passes, "Reopen the reference side-by-side with rendered previews";
- a 4-panel `review.png`, silhouette gates G1–G3 and a CIEDE2000 regional colour gate;
- motion contact sheets captured without VFX so particles do not hide joint or tail defects.

— [GitHub README](https://github.com/Luciansvon/ThreeJS-modeling-skill)

**Other examples:**
- A three.js skill set (targeting r185) names a `threejs-visual-validation` skill to "Prove visual, numerical, temporal, performance, and lifecycle claims". The README gives no capture details. — [GitHub](https://github.com/linegel/threejs-complete-set-of-skill)
- **Blender driven by a coding agent** (2026-09-05). `gpt-6-astra` in Codex drove a local Blender install through three plain prompts: "Use the already install /Applications/Blender to render a scene of a pelican riding a bicycle", then "OK add a background and a lot of flair", then "OK make it a whole lot better". The estimated API cost was $4.24. The author's verdict: "Modern frontier models have got *really good* at using Blender". The post does not say whether renders were fed back to the agent. — [Simon Willison TIL](https://simonwillison.net/2026/Sep/5/blender-coding-agents-macos/)
- **A commercial guide** advises having the agent run the capture script itself and open the PNGs: capture a few key frames at small size, list problems (clipping, flat lighting), fix them, then capture the full sequence. It comes from a vendor blog with some unfamiliar model names, so treat it with caution. — [apimodels.app](https://apimodels.app/claude-code-threejs)

### Inferences
**What the serious workflows share:**

| Practice | img2threejs | procedural-animals | ai-3d-animator | modeling-skill |
|---|---|---|---|---|
| Spec file before geometry | ✔ JSON spec, detail inventory | ✔ six modules, sourced numbers | ✔ style bible plus storyboard | ✔ intake |
| Fixed pass order | ✔ eight passes, gated | ✔ rig → sculpt → coat → motion | ✔ phases | partial |
| Standard multi-view sheet | ✔ 4-angle turntable plus side-by-side | ✔ turntable, gaits, face, actions | ✔ frame capture | ✔ 4-panel sheet |
| Reference comparison | ✔ image | ✔ photos plus silhouette overlay | — | ✔ reference |
| Numeric gates by script | ✔ ("scripts enforce") | ✔ thresholds, "never loosen" | ✔ QA gate | ✔ G1–G4 |
| Loop cap / stop rule | ✔ 3 per pass, 6 total | — | — | ✔ Blocked report |

- **Known conventions to adopt directly:** left = +X, facing +Z, bind pose on y = 0, joint-relative sculpting, and a deterministic `?still&t` capture mode. They are cheap, and two independent projects use them.
- **A pattern for this project's original characters:** with no reference photo, the written character sheet plus agent-drawn 2D silhouettes and turntable sketches (or human-approved image-model turnarounds; see §2 and §7) become the reference that every review sheet is compared against.

### Gaps
- I found no public write-up of an AI agent building a *cartoon biped* in code with its prompts and iteration counts. The closest are the skills above and earlier notes §1.
- img2threejs's GLB-route prompts and `self_correction.md` scoring scale were not read. Its star count conflicts between sources (22.0k vs 4.2k).
- Whether threejs-procedural-animals was built with AI agents is not stated.
- I found no Hacker News, Reddit or game-jam write-up from 2026 with process notes for an AI-built *character* (as opposed to whole games).

## 2. Staging: character sheet → blockout → refinement, versus asking for everything at once

### Takeaway
No controlled study compares "write a numeric character sheet first" with "build it in one go" for characters. But every serious workflow stages the work, and the evidence that exists all points the same way:
- img2threejs lists one-shot generation as its first anti-pattern.
- The provider guides tell agents to write a spec or rubric first, then build in a fresh context against it.
- 3D code benchmarks show models get the global shape right but miss exact parameters and part counts.
- Iterating fixes *execution* far more than *shape fidelity*.

So stage the work, put proportions in numbers and parts in a list, and treat the spec as the single source of truth that gets updated.

### Cited Findings
- **img2threejs** names "One-shot mesh generation. Build in passes." as an anti-pattern. A strict-quality spec must validate before code is generated, and hand edits must be written back to the spec. — [SKILL.md](https://raw.githubusercontent.com/img2threejs/img2threejs/main/SKILL.md)
- **threejs-procedural-animals:**
  - checks the bind pose in side view *before sculpting*;
  - sources every proportion number;
  - sculpts relative to joints;
  - keeps all species data in parametric modules, so `seed`, `sex`, `age` and `variant` change proportions without rewriting code.

  — [AUTHORING.md](https://raw.githubusercontent.com/majidmanzarpour/threejs-procedural-animals/main/docs/AUTHORING.md); [README](https://github.com/majidmanzarpour/threejs-procedural-animals)
- **Anthropic's Claude Code best practices** (current docs):
  - when requirements are fuzzy, have the model interview you and write `SPEC.md`, then "start a fresh session to build from it, so the build begins with a clean context and a written definition of done";
  - the spec is also what a reviewer checks against later;
  - the guide also says Claude "tends to read a request conservatively and build the smallest thing that satisfies it", and that saying "be ambitious" helps.

  — [code.claude.com best practices](https://code.claude.com/docs/en/best-practices)
- **OpenAI's GPT-5 coding cheatsheet**, for "zero-to-one" builds, has the model first write a private rubric of 5–7 categories in a `<self_reflection>` block and iterate against it. "If your response is not hitting the top marks across all categories in the rubric, you need to start again." — [OpenAI GPT-5 for coding cheatsheet (PDF)](https://cdn.openai.com/API/docs/gpt-5-for-coding-cheatsheet.pdf); [OpenAI community post](https://community.openai.com/t/prompting-tips-for-coding-with-gpt-5/1347782)
- **P3D-Bench** (Nanjing University and Envision, arXiv 2606.11152, 2026-06-09): models "often recover the global shape but not precise parametric geometry". On assemblies they misplace parts and get the number of parts wrong, with part-match F1 around 0.5 even for the best model. — [arXiv HTML](https://arxiv.org/html/2606.11152v1)
- **3DCodeBench** (arXiv 2606.01057, 2026-05-31; Blender code):
  - Multi-turn error feedback lifts executability from 0.702 to 0.974.
  - A coding-agent harness "addresses simple API usage errors" but barely changes shape quality on instances that already succeed.
  - Extra reference views (N = 4 vs N = 1) give "no consistent" shape-similarity gain.

  — [arXiv HTML](https://arxiv.org/html/2606.01057v1)
- **P3D-Bench multi-turn test** (OpenSCAD, image-to-3D): a multi-turn visual workflow lifted Gemini 3.1 Pro from 0.715 to 0.745, which "often kept revising". GPT-5.5 barely moved (0.720 → 0.722) because it "usually stopped after one turn". — [arXiv HTML](https://arxiv.org/html/2606.11152v1)
- **Supplying exact numbers alongside renders helps.** A 2026 study of frontier models reading multi-view crystal renders found that giving the exact 3D geometry closed up to 70.7% of the accuracy gap. — [arXiv 2609.00663 (via search summary)](https://arxiv.org/html/2609.00663)

### Inferences
- **Spec first, in numbers.** Proportions as ratios of head height, a parts list where every part names its parent joint and anchor offset, palette hexes, a silhouette intent per view, and at most 5 identity features per character (img2threejs's cap). Prose descriptions alone leave the model to fill in exactly the parameters the benchmarks show it gets wrong.
- **A reference image or turnaround helps identity more than proportions.** 3DCodeBench found that adding views did not improve shape similarity. img2threejs and procedural-animals use references for identity checks and silhouette overlays. For original characters, a human-approved front, side and three-quarter drawing (agent-drawn SVG, or an image model; see §7) gives the critic something concrete to compare against. Without one, "does it look right" has no anchor.
- **Parametric, tunable definitions:** expose every proportion as a named constant in one spec object, never as literals scattered through builders. That lets a reviewer say "head 8% bigger" and lets the owner nudge values (earlier notes §7 suggest `lil-gui`). It also fits the finding that models fix numeric discrepancies better than they invent geometry.
- **Name every part and joint**, and use left = +X. Two independent projects do this, and it makes left/right errors checkable (§6).
- **Ask for the ambitious version explicitly.** At least one provider documents that its models scope down by default.

### Gaps
- No controlled comparison of staged versus one-shot *character* builds, or of head-to-body rules with and without a numeric sheet.
- No evidence on whether an image-model turnaround as reference beats an agent-drawn SVG silhouette for code-built characters.

## 3. Giving the model eyes: render-and-look loops

### Takeaway
Vision models are useful but weak *defect detectors*. The best published judge pipeline for 3D defects (six oblique views tiled into one 512 px-per-view grid, RGB, with a rubric checklist) reaches only about 0.30 MCC for geometry defects, and it misses most small placement and texture errors. Render loops therefore work best when:
- the model checks against an explicit question list (floating parts, intersections, multiple faces, left/right) rather than "does this look good";
- every image comes with measured numbers;
- numeric scripts catch what eyes miss;
- the real page, not only a test harness, is checked.

Six views are enough; denser turntables add little.

### Cited Findings
- **3D-DefectBench** (Roblox, UC Berkeley, Stanford; arXiv 2607.10826 v2, 2026-10-06) compared 84 judge pipelines for defects in generated 3D assets. Variables were:
  - camera protocol: six-view oblique turntable, 14-view equatorial, or 14-view multi-ring, all packed into one grid image at 512×512 per view;
  - visual input: RGB, depth, normals or geometry;
  - prompt: binary, definition-guided, rubric-guided, or rubric checklist.

  Findings:
  - The six-view oblique RGB set with a rubric checklist is "near-optimal" and cheaper than 14 views. Denser views add little.
  - RGB is essential; geometry-only channels hurt.
  - A rubric gives a small, consistent lift on fused or incomplete parts, extra geometry, and form or surface defects.
  - Geometry MCC (expert labels): Gemini 3.1 Pro 0.298, Gemini 2.5 Pro 0.282, GPT-5.4 0.217, Claude Haiku 4.5 0.014. GPT-6 Astra scored 0.301 on the silver labels.
  - Misplaced or overlapping texture is badly under-called (recall 0.25 expert, 0.19 silver). Pose and placement errors had recall 0.05 and precision 0.00. Missing parts are over-called on silver labels (precision 0.14).
  - Averaged across judges, recall on severe defects was only 0.428.

  — [arXiv HTML](https://arxiv.org/html/2607.10826)
- **VLM3D** (arXiv 2511.14271, v2 2026-06-26) used a VLM critic on multi-view renders with a yes/no question that explicitly names geometric failure modes: multiple faces (Janus), broken surfaces, intersecting geometry, polygonal facets. "Without this query, VLM3D exhibits classic multi-face artifacts on a cat prompt", while "Including the geometric query substantially mitigates these errors". "Multi-view inputs are critical to enforcing 3D consistency." — [arXiv HTML](https://arxiv.org/html/2511.14271)
- **WorldBench** (arXiv 2610.10622, 2026-10-07), an automated judge of LLM-built three.js worlds:
  - visual and code-based judging disagree on 32% of required items, mostly code that no frame shows;
  - fixed camera views miss small close-up content;
  - code-only judging gave full credit for four of five features that had been deliberately removed.

  — [arXiv abstract](https://arxiv.org/abs/2610.10622)
- **3DCodeBench:** even renders that succeed "still suffer from disconnected or floating 3D geometric components", which the paper calls the main bottleneck once code executes. Its metrics render four canonical views (45°, 135°, 225°, 315°). — [arXiv HTML](https://arxiv.org/html/2606.01057v1)
- **Practitioner capture conventions:**
  - img2threejs: turntable at 0/90/180/270 plus one reference-versus-render sheet; fidelity measured on the visible footprint, not an isolated render. [SKILL.md](https://raw.githubusercontent.com/img2threejs/img2threejs/main/SKILL.md)
  - procedural-animals: turntable, gaits, face, actions and tiers sheets, a silhouette overlay against references, and a live-page check because "test renders aren't enough". [AUTHORING.md](https://raw.githubusercontent.com/majidmanzarpour/threejs-procedural-animals/main/docs/AUTHORING.md)
  - ThreeJS-modeling-skill: motion contact sheets without VFX. [README](https://github.com/Luciansvon/ThreeJS-modeling-skill)
- **Provider guidance on visual checks:**
  - Anthropic lists "A browser screenshot next to the mockup" as a check and says to ask for "*evidence*: the command it ran and its output, or the screenshot". It says `/verify`, which runs the app and looks at it, "catches the kind of problem that tests and typechecks miss". [code.claude.com](https://code.claude.com/docs/en/best-practices)
  - OpenAI's frontend instructions for GPT-5.5: "Before finishing, you verify with Playwright screenshots and canvas-pixel checks across desktop/mobile viewports". [OpenAI frontend prompt guide](https://developers.openai.com/api/docs/guides/frontend-prompt)
- **Spatial errors in drawings by top models.** Simon Willison's 2026 SVG tests note Kimi K3.1 Pro with "both legs on the same side of the frame", Mistral Large 4 with both pedals in front of the frame, and a GLM-5.4 frame he doubts "would steer". — [pelican tag page](https://simonwillison.net/tags/pelican-riding-a-bicycle/)

### Inferences
**A standard review sheet for this project (one PNG per character per check):**
1. **Six-view oblique turntable** (60° steps, camera about 15° above the waist) tiled 3×2 at 512 px per tile, fixed key light, toon material and outline on. This is the 3D-DefectBench sweet spot.
2. **Orthographic front and side silhouettes**, flat black on white, with the spec's proportion guides overlaid as lines (head top, eye line, chin, waist, knee). This compares the build with the numeric sheet the way procedural-animals overlays reference photos.
3. **Looking Glass extremes strip:** the leftmost, centre and rightmost shifted views (earlier notes §4 and §7) to catch faces floating or outlines tearing across the view cone.
4. **Detail crops:** head three-quarter at 1024 px, and hands or paws. Fixed cameras miss small close-up content (WorldBench).
5. **Pose sheet:** six to eight extreme poses (arms up, crouch, reach across body, look over shoulder, tail curled) to expose skinning and intersections.
6. **Motion:** onion-skin and contact strips as in earlier notes §3.

Print the measured numbers on or beside each tile: head height ÷ total height, eye-line height, triangle count, minimum part overlap. Models reason better with numbers attached to the image (crystal-render finding).

- **How to ask:** a checklist of yes/no questions naming specific failures ("Is any part floating or disconnected?", "Do any parts pass through each other?", "Is the left arm on +X?", "Does the face read from the 60° view?"), not "rate this". VLM3D and 3D-DefectBench both found explicit geometric questions or rubrics help.
- **What eyes miss and scripts must catch:** small placement errors, left/right, parts present in code but never rendered (WorldBench), texture mistakes, and "feel" over time (earlier notes §3). Use part-connectivity and overlap tests, bounding-box proportion checks, chirality checks, triangle and draw-call counts, and continuity tests.
- **How often:** one full sheet at the end of each pass, and a cheap three-view sheet after each correction. The full sheet at every edit wastes tokens without better detection (denser views added little).
- **Resolution:** 512 px per view in one grid is the tested default. Go higher only for face and hand crops.

### Gaps
- No study measured the most recent frontier models (e.g., Claude Fable 5.2, Gemini 4 family, GPT-6.2) as 3D defect judges. 3D-DefectBench's best published judges are a generation older, except GPT-6 Astra.
- 3D-DefectBench's taxonomy does not separate floating parts, interpenetration, proportion or symmetry errors, so detection rates for exactly those are unknown.
- No source tested silhouette-only, wireframe or normal-map renders for *stylized character* review. 3D-DefectBench found geometry-only channels worse than RGB for its asset defects.

## 4. Critic patterns: separate reviewer, rubric, pairwise, variants, human checkpoints

### Takeaway
A rubric-driven visual critic reliably improves visual quality, but most of the gain comes in the first one or two cycles, and the best result is often *not* the last one. Keep the best so far and stop on plateau. Unguided self-revision gives almost nothing. A fresh-context reviewer helps because it has not seen the builder's reasoning, but it will always find *something*, so scope it.
- Pairwise comparison is the most position-consistent judging format, but judges have position and self-preference biases.
- Never let one contestant judge the other.
- Keep humans for taste checkpoints (silhouette and colour approval, final on-device look).

### Cited Findings
- **Vision-guided iterative refinement for frontend code** (Amazon AGI, arXiv 2604.05839, 2026-04-07). Claude 4.5 Sonnet served as a fixed visual critic with a rubric, on 600 WebDev Arena test tasks:
  - Sonnet 4.5 as generator: 7.584 → 8.048 after three cycles (+6.1%); "Best" across the trajectory 8.402 (+10.8%).
  - Gains are largest in cycle 1 and flatten after that.
  - The best solution came from a refinement cycle for 86% of tasks.
  - "Refine w/o Critic" gained only +1.5%.
  - Code quality *declined* across cycles (about −3.2% by cycle 3) because the critic optimises for visuals.
  - A multi-dimensional judge agreed with humans 69.5% of the time, against 48.5% for a single-score judge.
  - There was no controlled self-critic versus separate-critic ablation and no independent best-of-N baseline.

  — [arXiv HTML](https://arxiv.org/html/2604.05839v1)
- **img2threejs:** 3 corrections per pass, 6 in total; stop on repeated defects, oscillation or plateau; one correction group per loop. Every decision is one of `continue | refine-spec | refine-code | request-input | stop`. — [SKILL.md](https://raw.githubusercontent.com/img2threejs/img2threejs/main/SKILL.md)
- **Anthropic's docs on reviewers:**
  - A reviewer in a fresh subagent "isn't swayed by the reasoning that produced the code".
  - "A reviewer that's asked to find problems will always find *something*. If you fix every finding, you end up with extra abstraction layers…", hence "skip style" in the review prompt.
  - Delegating to a same-model subagent gives "parallelism or a fresh pair of eyes… but not a smarter answer".
  - A second session is "the easiest independent reviewer you can get".

  — [code.claude.com](https://code.claude.com/docs/en/best-practices)
- **Judge biases:**
  - Position bias in LLM judges "largely varies by task and judge". Pairwise comparison outperforms other settings on position consistency. Repetition stability must be checked before blaming position bias. — [Judging the Judges, arXiv 2406.07791](https://arxiv.org/html/2406.07791v6)
  - MLLMs show "model-specific preference bias", favouring certain models' outputs. — [Philautia, arXiv 2604.11589 (via search summary)](https://arxiv.org/pdf/2604.11589)
  - P3D-Bench flags that its judge (Gemini 3.1 Pro) was also an evaluated model, which could bias results. — [arXiv HTML](https://arxiv.org/html/2606.11152v1)
- **3D-DefectBench:** a binary defect protocol "can catch severe defects but can't rank them", so grading severity needs a severity rubric. — [arXiv HTML](https://arxiv.org/html/2607.10826)
- **Self-consistency** (sample several, keep the consensus) is covered in earlier notes §3 (CVPR 2026, arXiv 2603.29301).

### Inferences
**What works:**
1. Builder renders the sheet.
2. A *fresh-context* critic (a second session or a read-only subagent) receives only the spec, the reference and the sheet, never the builder's chat. It answers a fixed rubric of 6–8 yes/no or 1–5 items (§5 checks) and lists at most 3 fixes, ranked.
3. Builder applies one fix group.
4. Pairwise check, new versus best-so-far, with left/right order swapped across two calls. Keep the winner.
5. Stop after 3 corrections per pass, or two non-improving rounds.

**What wastes effort:**
- Asking the critic to "find problems" with no rubric (it always finds some).
- Full-sheet re-renders at every micro-edit.
- Free-form 1–10 scores (low agreement with humans).
- More than three cycles per pass (gains flatten).
- Variants of the whole character late in the process. Generate 2–3 *blockout* variants early, where a pairwise pick is cheap and silhouette matters most.

**Human checkpoints with the best return:**
- (a) approve the character sheet and blockout silhouettes of both characters side by side;
- (b) approve face cells and palette;
- (c) final look on the device.

Everything else can be agent-run.

### Gaps
- No study isolates a same-model self-critic against a different-model critic for 3D or character code.
- No measurement of position bias in pairwise *image* judging by current multimodal models.

## 5. Appeal: character-design and animation principles written as checks

### Takeaway
A few appeal principles are stated concretely enough to test:
- **cuteness via "baby schema":** larger eyes, a larger forehead, a wider face, a smaller nose and mouth;
- **silhouette readability:** a solid-black fill must still identify the character;
- **shape language:** circles read as friendly, squares as sturdy, triangles as dangerous or dynamic;
- **avoid "twins":** left and right sides should not mirror exactly;
- **squash and stretch with constant volume;**
- **anticipation and overshoot;**
- **overlapping action with offset timing.**

Most of these can be turned into numeric or render checks. The sources give directions and conventions, not exact ratios, so the numbers below are starting values to tune, not sourced constants.

### Cited Findings
- **Baby schema** (Glocker et al., 2009). Infant photos were manipulated in face width, forehead height, and eye, nose and mouth size. High-baby-schema faces were rated cuter and raised caretaking motivation (n = 122). High-schema faces have larger face width, forehead-to-face-length ratio, and eye-width-to-face-width ratio. Later work found eye size alone affects cuteness across expressions, and adults with baby-schema features are also rated cuter. — [Glocker et al. 2009 (UPenn repository)](https://repository.upenn.edu/cog_neuro_pubs/11); [PDF](https://www.cceb.upenn.edu/csa/assets/user-content/documents/BabySchemainInfantFacesInducesCutenessPerceptionandMotivationforCaretakinginAdults.pdf); [Frontiers 2021 eye-size study](https://www.frontiersin.org/articles/10.3389/fpsyg.2021.674456/full)
- **The twelve principles** (Johnston and Thomas):
  - squash and stretch: volume "does not change";
  - anticipation prepares the audience;
  - follow-through and overlapping action: loose parts such as tails keep moving on different timing;
  - slow in and slow out;
  - arcs: "most natural action tends to follow an arched trajectory";
  - exaggeration;
  - solid drawing warns against "twins", characters whose sides mirror and "looked lifeless and dull";
  - appeal: likable characters often have "a symmetrical or particularly baby-like face".

  — [Wikipedia: Twelve basic principles of animation](https://en.wikipedia.org/wiki/Twelve_basic_principles_of_animation)
- **Shape language and the silhouette test:** circles suggest approachability and innocence, squares reliability and strength, triangles danger or dynamism. Fill the character as solid black; if it is not immediately identifiable, the design needs work. The Disney Family Museum's shape-language document calls these general guidelines. — [Fiveable list](https://fiveable.me/lists/character-design-elements); [Walt Disney Family Museum ShapeLang PDF](https://waltdisney.org/sites/default/files/2020-04/T&T_ShapeLang_v9.pdf); [3dsense blog](https://3dsense.net/blogs/shape-language-in-character-design-communicating-through-geometry)
- **Builder lessons:** "Muscle masses make the silhouette"; one cone per bone looks like a mannequin; eye placement matters most. — [AUTHORING.md](https://raw.githubusercontent.com/majidmanzarpour/threejs-procedural-animals/main/docs/AUTHORING.md)
- **Agent-skill motion rules:** anticipation → action → settle overshoot on every action; overlap offsets of head +2, arms +4 and tail +6 frames behind the body; linear easing only for turntables. — [ai-3d-animator-skill](https://github.com/matinsizen/ai-3d-animator-skill)

### Inferences
**Appeal checks an agent can run** (numbers are unsourced starting points):

| Principle | Check the agent can run | Starting threshold (tune) |
|---|---|---|
| Baby schema (child) | Head height ÷ total height from the bounding box; eye width ÷ face width; eye-line height on the head; nose and mouth widths small next to the eyes | Head ≥ 0.40 of height (2–2.5 heads tall); eye line at or below the head's vertical midpoint; each eye ≥ 0.18 of face width |
| Silhouette readability | Black-fill renders from front, side and three-quarter; the critic must name the character and pose from silhouette alone; head, tail and limbs separate from the torso in at least two views | Pass in 3 of 3 views |
| Contrast between the two characters | Overlay both silhouettes at the same scale: different height, mass distribution and dominant shape. Child: circles (round head, soft mitts). Cat: taller, with triangle accents (ears, tail tip, stripe shapes) and a longer vertical line | Silhouette IoU between characters < 0.5; height ratio ≥ 1.4 |
| Big, simple shapes | Count distinct parts visible at display size; flag details below about 2% of character height | Few primary masses; no detail smaller than the outline width |
| Avoid twins | Rest pose not mirror-symmetric: a head tilt of a few degrees, a weight shift onto one leg, an asymmetric hair tuft or ear, the tail off-centre | At least 3 asymmetries in rest pose |
| Face reads off-axis | The face cell is legible in the 60° view and at the Looking Glass extreme views | Eyes and mouth visible in 5 of 6 turntable views (not the back) |
| Squash and stretch | Product of scale factors per squashing bone stays about 1 | \|sx·sy·sz − 1\| < 0.05 |
| Overlap and follow-through | Phase lag measured between body, head, arms and tail peaks | Head lags body 2 frames, arms 4, tail 6 (at 30 fps) |
| Anticipation and overshoot | Each gesture has an opposite-direction pre-move and an overshoot before settling | Present in every authored action |
| Arcs | Onion skin of the hands, head and tail tip shows curved paths, not straight lines | The critic confirms arcs on the strip |

- **The "big round head" child** is the strongest baby-schema case. Over-symmetric faces read as "appealing" per the twelve principles, so keep the face nearly symmetric but the *pose* and *hair* asymmetric.
- **Line of action:** a single curve through the spine in key poses. It is a standard animator check, but I found no source that states it testably (see Gaps). It can be approximated by checking that the spine bones' rotations share a sign in key poses.

### Gaps
- I found no source giving numeric head-to-body ratios or eye placement for "cute" stylized 3D characters. The thresholds above are inferences.
- No primary source states "line of action" in a testable form. The shape-language sources are educational blogs and a museum PDF, not empirical studies.

## 6. Common failure modes of AI-built code characters and known fixes

### Takeaway
The recurring failures are well documented:
- code that runs against the wrong API version;
- floating or disconnected parts;
- the wrong number of parts or misplaced parts;
- left/right and depth confusion;
- mannequin limbs;
- features not bound to the surface;
- identity failing while global scores pass;
- generic linear motion;
- harness-only verification;
- runaway reasoning that returns nothing.

Each has a known detection and fix. Inverted normals and broken hull outlines are covered in earlier notes §1 (Insect World's single- versus double-sided silhouette diff).

### Cited Findings
- **API drift:** 3DCodeBench says "Failures mostly arise from API mismatches"; for two older models about 85% of failures were Blender 4.x → 5.0 API-drift errors. — [arXiv HTML](https://arxiv.org/html/2606.01057v1)
- **Floating parts:** disconnected or floating components persist in renders that succeed (3DCodeBench). VLM3D shows floating parts and broken surfaces when the critic lacks a geometric query. — [3DCodeBench](https://arxiv.org/html/2606.01057v1); [VLM3D](https://arxiv.org/html/2511.14271)
- **Wrong part count or placement:** P3D-Bench. — [arXiv HTML](https://arxiv.org/html/2606.11152v1)
- **Left/right and chirality:** img2threejs requires a left/right pair to be "a **reflection**, never a rotation", with left = +X and flipped triangle winding on mirrored sides. A `medial_lateral_bias` check is needed "since a pair wrong the same way on both sides still passes". — [SKILL.md](https://raw.githubusercontent.com/img2threejs/img2threejs/main/SKILL.md)
- **Left/right and depth slips in top-model SVGs:** "both legs on the same side of the frame"; both pedals in front of the frame. — [Simon Willison](https://simonwillison.net/tags/pelican-riding-a-bicycle/)
- **Features drifting off the surface:** img2threejs binds hair roots to the scalp as `(u, v)`, "never absolute positions", and says "Hair is rigidly parented, never smooth-skinned". It shapes the head before the hair and locks topology only after the silhouette review passes. — [SKILL.md](https://raw.githubusercontent.com/img2threejs/img2threejs/main/SKILL.md)
- **Shape checks that pass wrongly:** silhouette IoU "can pass a straight cone", so curved features need a separate arc gate. — [SKILL.md](https://raw.githubusercontent.com/img2threejs/img2threejs/main/SKILL.md)
- **Mannequin limbs, tearing joints and tunnel eyes:**
  - "A leg made of one cone per bone looks like a mannequin";
  - blend limbs over a wide region or patterns tear;
  - eyeballs too deep "turn the lids into tunnels".

  — [AUTHORING.md](https://raw.githubusercontent.com/majidmanzarpour/threejs-procedural-animals/main/docs/AUTHORING.md)
- **Harness-only verification:** a species lost all its fur in the live page while the test harness looked fine. — [AUTHORING.md](https://raw.githubusercontent.com/majidmanzarpour/threejs-procedural-animals/main/docs/AUTHORING.md)
- **Generic motion:** a "gray cube with linear easing" is the default the ai-3d-animator skill is written to avoid. — [README](https://github.com/matinsizen/ai-3d-animator-skill)
- **Code rot during visual iteration:** code quality falls about 3% over three visual-critique cycles. — [arXiv 2604.05839](https://arxiv.org/html/2604.05839v1)
- **Runaway reasoning:** at "max" reasoning effort, Claude Fable 5.2, Opus 5.5 and Sonnet 5.5 each exhausted a 128,000-token budget without returning an SVG. "xhigh" produced their best results. — [Simon Willison, Nov 9 and Sep 22/28 2026 posts via tag page](https://simonwillison.net/tags/pelican-riding-a-bicycle/)
- **Readability:** Insect World passed thousands of assertions while ten models did not read as insects (earlier notes §1). — [three.js forum](https://discourse.threejs.org/t/insect-world-63-insects-every-mesh-generated-in-code-at-runtime-no-model-files/93516)

### Inferences
| Failure | Detect | Fix |
|---|---|---|
| Wrong three.js API (pre-r184 habits, e.g., `Clock`, removed geometry helpers) | Console warnings and errors captured by the harness; grep for deprecated names | Pin `three@0.184` and give the agent the r184 API notes (earlier notes §1–3); fail the build on console warnings |
| Floating or disconnected parts | Per-part test: each part's mesh intersects or overlaps its parent's by ≥ a few % of the smaller part's size; the merged mesh has one connected visible component per intended blob | Anchor every part at a named joint with an overlap margin; SDF smooth-union at joints |
| Missing or extra parts | Spec parts list versus built parts (names) | The builder iterates over the spec list, never over prose |
| Left/right swaps, mirrored errors | Left = +X assertion; medial-lateral position of each pair versus the spec; reflection matrix determinant −1 with flipped winding | Build the left side, reflect for the right, flip the index order |
| Noodle or mannequin limbs | Elbow and knee present as joints; limb radius profile varies (thigh > calf; upper arm > forearm) | Tapered lathe or SDF profiles with muscle masses; pole vectors (earlier notes §2) |
| Features drifting off the surface | Distance from face shells, ears and hair roots to the head surface, at rest and in extreme poses | Attach in head-local or surface (u, v) coordinates; rigid-parent to the head bone |
| Faces that only work from the front | Face legibility in the 60° and Looking Glass extreme views | Wrap face cells onto the curved head surface (earlier notes §4); eyes slightly apart and toward the sides |
| Bland symmetry | Asymmetry count in rest pose (§5) | Head tilt, weight shift, asymmetric tuft or ear, tail off-centre |
| Materials going flat | Toon ramp visible as 2–3 bands in the turntable; hull outline continuous | Fix the light direction in the review rig; check the hull with smoothed normals (earlier notes §1) |
| Identity fails, numbers pass | Critic names the character from silhouette and colour only | Max-5 identity features list; identity gate separate from the global score |
| Stiff or sliding motion | Continuity, foot-drift and onion-skin checks (earlier notes §2–3) | Springs, catch-steps, overlap offsets |
| Harness passes, live page fails | Final check on the real page (and the device) | Always render the review sheet from the shipped page code path |
| Runaway reasoning | Token and time log | Use high or xhigh effort rather than max; enforce per-pass budgets |

### Gaps
- No source quantifies how often each failure occurs in AI-built *characters*. The evidence comes from asset and CAD benchmarks, creature libraries and SVG tests.

## 7. Faces in code: canvas/SVG-drawn expression sheets versus image-model sheets

### Takeaway
I found no source that directly compares canvas- or SVG-drawn expression cells with image-model expression sheets mapped onto a 3D head. The documented image-model method for consistency is "lock a neutral base, then derive each emotion from it". Commercial tools output 6- or 9-cell grids. Production precedent for toon face texture atlases exists. For a two-character bake-off, code-drawn cells from a parametric face spec are the only route that guarantees cell-to-cell consistency and keeps both models on equal footing. An image model is best used for exploration or as a reference that the code then traces.

### Cited Findings
- **Base-then-variant prompting** for expression sheets: lock a neutral base, then generate each emotion from it while keeping hair, skin texture and bone structure fixed. — [Lovart blog](https://www.lovart.ai/blog/expression-sheets-generating-a-grid-of-emotions-for-one-character)
- **Commercial tools** take one character image and output 6 expressions (Morphic) or a 3×3 grid (Scenario). Neither documents UV-atlas output. — [Morphic](https://morphic.com/resources/how-to/create-character-expression-sheet); [Scenario](https://www.scenario.com/apps/character-expression-sheet)
- **Clip Studio** publishes specifications for facial expression textures on its 3D characters, showing that texture-swapped toon faces are an established production format. — [Clip Studio facial expression texture spec](https://www.clip-studio.com/site/gd_en/csm/userguide/csm_userguide/310_character_op/310_character_op_h4_0016.htm)
- **img2threejs gates flat colour regions with hard boundaries on geometry** rather than textures. For reference matching it calls "a procedural material for a patterned surface… the #1 reconstruction failure". That is a warning about *patterned* surfaces, not flat cartoon faces. — [SKILL.md](https://raw.githubusercontent.com/img2threejs/img2threejs/main/SKILL.md)
- **Eye placement** matters most for face read ("Wrong eyes kill a face faster than anything else"). — [AUTHORING.md](https://raw.githubusercontent.com/majidmanzarpour/threejs-procedural-animals/main/docs/AUTHORING.md)
- **The atlas, layering, blink and mouth-chart mechanics** are in earlier notes §4.

### Inferences
**Recommended for the bake-off: a parametric face spec drawn in code.** Each character gets one face spec:
- eye centres in head UV;
- eye width and height as fractions of face width;
- pupil radius;
- brow length, thickness and angle range;
- mouth anchor and width;
- line weight matching the hull outline.

Every expression is a small parameter delta (brow angle, lid closure, mouth shape ID) rendered by one canvas or SVG function into atlas cells.
- **Benefits:**
  - Identical geometry of eyes and mouth across cells by construction.
  - The agent can edit it.
  - Pupils can move by UV offset.
  - Both contestants can be judged on the same terms.
- **Hand-drawn feel:** add slight line-weight variation or 1–2 px wobble from a seeded noise function, so cells look inked rather than vector-perfect.
- **Image-model route:** use it for *design exploration* (show the owner 3–4 face styles) or for a reference sheet that the code then traces into the parametric spec. If image cells are used directly, generate from a locked neutral base, then normalise every cell (same eye centres and line weight) with a post-pass, and check consistency by overlaying cells.
- **Consistency checks:**
  - an expression contact sheet with all cells on a grid with eye-centre crosshairs;
  - a three-quarter head render of every expression;
  - eye-centre drift between cells < 1% of head width.

### Gaps
- No source evaluates consistency of image-model expression atlases or compares them with code-drawn ones.
- No Looking Glass guidance on face decals (as earlier notes also found).

## 8. Which models are strongest at visual and spatial code (late November 2026)

### Takeaway
There is no single winner. The rankings depend on the board:
- **Single-shot three.js objects judged by crowds** (Rapidata, 500 prompts including 100 animals and creatures): the Gemini 4 family leads clearly.
- **Interactive single-file 3D pages** (Design Arena 3D, updated 2026-11-26): GPT-6 Astra (max) and Claude Fable 5.2 are tied within noise, with Gemini 4 Neon close behind.
- **Arena.ai's new Code Arena 3D board** (launched 2026-11-23/24): first scores put Claude Fable 5.2 and Claude Opus 5.5 ahead of GPT-6.2 Sol and Gemini 4 Carbon.

As 3D *defect judges*, the best published scores are low (about 0.30 MCC) for both GPT-6 Astra and Gemini 3.1 Pro. None of these boards measures a rigged, animated, stylized character built over hours with screenshots. The bake-off itself will be more informative than any leaderboard, and the result will depend on effort setting, token budget and harness.

### Cited Findings
**Design Arena "3D Design" leaderboard** (HTML, non-agentic: "interactive browser-based 3D experiences as single-file HTML from real-world user prompts"; users pick their preferred output; Bradley–Terry Elo). It was "Updated Nov 26, 2026, 8:05 PM UTC". A separate "Game Dev (Three.js, Agentic)" board exists, but no standings were visible. — [Design Arena 3D](https://www.designarena.ai/leaderboard?section=3d)

| # | Model | Elo | Win rate | Battles | Avg time |
|---|---|---|---|---|---|
| 1 | GPT-6 Astra (max) | 1518 | 75.7% | 548 | 1205.0 s |
| 2 | Claude Fable 5.2 | 1512 | 75.6% | 450 | 875.7 s |
| 3 | Gemini 4 Neon | 1487 | 75.4% | 659 | 204.5 s |
| 4 | GPT-6.2 Sol | 1471 | 72.4% | 333 | 211.7 s |
| 5 | Gemini 4 Carbon | 1471 | 74.2% | 872 | 219.9 s |
| 6 | Claude Opus 5.5 | 1449 | 65.2% | 3,035 | 402.7 s |
| 8 | GPT-6.2 Astra | 1428 | 68.4% | 386 | 335.3 s |
| 9 | Kimi K3.1 Pro | 1421 | 68.3% | 593 | 729.8 s |
| 12 | Gemini 4 Hydrogen | 1399 | 66.3% | 718 | 70.3 s |
| 14 | Claude Fable 5.1 | 1374 | 63.1% | 1,677 | 354.1 s |

An aggregator dated 2026-11-20 showed a different top three, led by GPT-6 Astra at 1,535 ([benchmarklist (via search summary)](https://benchmarklist.com/benchmarks/design_arena/)), so the standings move week to week.

**Arena.ai 3D leaderboard** (inside Code Arena, launched about 2026-11-23/24):
- Two anonymous models build the same request, and the user votes A, B, tie, or "both are bad", fitted by Bradley–Terry.
- An LLM classifier counts only prompts that explicitly ask for 3D or require an engine such as three.js; it agreed with humans about 96% of the time.
- 3D scores spread about a third wider than overall Code Arena. The top model beats a mid-table model about 89% of the time on 3D, against 80% overall.
- In a 600-battle sample, simulations were won on visual fidelity (60%), and web and app builds on fidelity (53%) and art direction (47%).
- Models that score above their overall rank on 3D: GPT-6.2 Sol (Max), Claude Sonnet 5.5 (High and xHigh), Claude Haiku 5.5 (High).
- Caveat: AI analysts saw screenshots after the fact, not the live sessions.

— [Arena.ai blog](https://arena.ai/blog/introducing-the-arena-3d-leaderboard)

First scores, *seen only as an X post title in search results*: "#1 Claude Fable 5.2 (xHigh): 1933 pts – #2 Claude Opus 5.5 (Max): 1915 – #3 GPT-6.2 Sol (Max): 1869 – #4 Claude Sonnet 5.5 (xHigh): 1868 – #5 Gemini 4 Carbon (High): 1842". — [Arena.ai on X](https://x.com/arena/status/2125290119271772222)

**Rapidata / benchmark.ai "Text-to-3D with LLM Code"** (three.js code from short prompts; 500 prompts in five categories of 100 each, including "animals and creatures"; human pairwise judgments, 2,060,431 responses; Bradley–Terry rescaled to Elo; page notes "updated 2026-10-21" and "last updated on 2026-11-26"):

| # | Model | Score (±95% CI) |
|---|---|---|
| 1 | gemini-4-carbon | 1722 ± 16 |
| 2 | gemini-4-neon | 1707 ± 18 |
| 3 | gpt-6.2-astra | 1531 ± 16 |
| 4 | gemini-4-argon | 1499 ± 12 |
| 5 | gpt-6.2-sol | 1495 ± 16 |
| 6 | gpt-6-astra | 1448 ± 11 |
| 7 | gemini-4-hydrogen | 1378 ± 14 |
| 8 | claude-fable-5.2 | 1359 ± 13 |
| 9 | gpt-6.1-sol | 1346 ± 10 |
| 10 | muse-wonder-full | 1326 ± 13 |
| 11 | qwen4-max | 1286 ± 14 |
| 12 | kimi-k3.1-pro | 1215 ± 12 |

All models share a 64,000-token output cap including thinking. Gemini 4 Carbon's median call used 42,463 tokens, while most others stay under 14,000, so "results may partly reflect token budgets". Whether raters were blind is not stated. — [benchmark.ai leaderboard](https://www.benchmark.ai/text-to-3d-code)

**Research benchmarks (older model generations; useful for *what* they measure):**
- **3DCodeBench** (Blender code, 2026-05-31; four-view renders; SigLIP-2 similarity plus a human-preference "3DCodeArena"):
  - Elo: GPT-5.5 1163, Gemini 3.1 Pro 1147, Gemini 3.5 Flash 1119, GPT-5.4 1074, Claude Opus 4.7 1006.
  - Claude Opus 4.7 had the highest single-shot executability (0.910).
  - Higher thinking budgets help small models (about +19 points for Flash Lite) and Pro-class models by under 5.

  — [arXiv HTML](https://arxiv.org/html/2606.01057v1)
- **P3D-Bench** three.js image-to-3D (2026-06-09): Gemini 3.1 Pro (Geo 0.581, Judge 0.576) ≥ GPT-5.5 (0.556 / 0.569) > Claude Opus 4.6 (0.541 / 0.447). The judge was Gemini 3.1 Pro (possible bias). The data is CAD-only, with no organic or character shapes. — [arXiv HTML](https://arxiv.org/html/2606.11152v1)
- **WorldBench** (three.js voxel worlds, 2026-10-07) evaluated Claude Fable 5.1, GPT-6 Astra, Kimi K3, Grok 4.7 and Gemini 3.1 Pro with an automated render-plus-code judge. Per-model scores were not on the abstract page. A search snippet of the PDF says "claude-fable-5-1 leads with 210.79 of 280" (unverified). — [arXiv abstract](https://arxiv.org/abs/2610.10622); [PDF (snippet)](https://arxiv.org/pdf/2610.10622)
- **3JSBench** (100 three.js asset tasks, 13 models). Seen only as a search snippet, because the page renders client-side: pass rate Astra 80.0% and Fable 5.1 69.3%; human-preference Elo Opus 5.5 1083 and Astra 1073. Unverified. — [3jsbench.com](https://3jsbench.com/)
- **SpatialBabel** lists Gemini-3-Pro at 83.4% on three.js and 71.6% on Blender Python, marked self-reported. Seen only via an aggregator snippet; low confidence. — [benchmarklist](https://benchmarklist.com/benchmarks/spatialbabel/)
- **3D-DefectBench (models as judges):** GPT-6 Astra geometry MCC 0.301 (silver labels); Gemini 3.1 Pro 0.298 (expert). — [arXiv HTML](https://arxiv.org/html/2607.10826)

**Practitioner tests (Simon Willison's SVG pelican and "Yonkers mech" prompts, Aug–Nov 2026):**
- Gemini 4 Carbon is "Google's best ever Gemini" and drew the most detailed mech.
- GPT-6.2 Astra at max was his favourite pelican; GPT-6.2 Sol had a convincing pedalling pose.
- On the mech prompt, Claude Fable 5.2 and Gemini 4 Carbon beat both GPT-6.2 models.
- Fable 5.2's best pelican came at xhigh; max ran out of budget.
- Within Gemini 4: Carbon > Neon > Hydrogen.
- He calls the benchmark not robust and open to contamination, since labs may train for it.

— [pelican tag page](https://simonwillison.net/tags/pelican-riding-a-bicycle/); [GPT-6.2 post](https://simonwillison.net/2026/Nov/17/gpt62-astra-and-sol/); [Gemini 4 Carbon post](https://simonwillison.net/2026/Nov/10/llm-gemini/)

**Provider docs** (for current names only): Anthropic's docs name Opus 5.5 as the Claude Code default and Claude Fable 5.2 as available via `/model fable`. — [code.claude.com](https://code.claude.com/docs/en/best-practices)

### Inferences
- **Top tier for 3D/visual code right now:** Google Gemini 4 Carbon/Neon, OpenAI GPT-6 Astra / GPT-6.2 Astra / GPT-6.2 Sol, and Anthropic Claude Fable 5.2 / Opus 5.5. Which one "wins" depends on the format:
  - single-shot object generation under a token cap favours Gemini 4;
  - interactive single-file 3D pages put GPT-6 Astra and Fable 5.2 level;
  - in app-building arena battles, the first scores (seen only in a snippet) favour the Claude models.
- **Transfer to this task is partial:**
  - These boards reward visual flair and detail in a single shot. Our task rewards staying within a strict brief (one mesh, 15–25k triangles, rigid skinning, springs, a toon look) over many agent turns with screenshots.
  - The agentic boards (Arena.ai Code Arena 3D; Design Arena's agentic three.js board, if its standings appear) and executability or instruction-following data transfer best.
  - Crowd "preference" boards transfer least, because crowds favour busy scenes, while comic-strip appeal favours restraint.
- **Effort level matters as much as model choice.** Several models do best at "xhigh" and fail at "max". Time per output differs about 6× between top models on Design Arena (Gemini 4 Neon 204.5 s vs Claude Fable 5.2 875.7 s vs GPT-6 Astra max 1205 s).
- **For the critic role, prefer a model that is not one of the contestants.** The 3D-DefectBench data suggest GPT-6 Astra and Gemini-family models are at least as good as anything tested at spotting geometry defects, but all are weak, so the critic must be backed by scripts.

### Gaps
- No public benchmark tests *character* construction plus rigging plus animation in code.
- I could not read the 3JSBench page, WorldBench per-model scores, or the Arena.ai 3D scores directly (snippet only).
- No 3D-defect-judge data for Claude Fable 5.2, Opus 5.5 or the Gemini 4 family.

## 9. Running a fair model-against-model comparison on a creative build

### Takeaway
Arena methodology is the template:
- identical prompts;
- anonymous outputs;
- pairwise votes with a "both are bad" option;
- many judgments, fitted by Bradley–Terry.

Its documented pitfalls apply directly: screenshots judged instead of live sessions, token caps that favour some models, effort and time differences, position bias, self-preference, stylistic "tells" that unblind judges, and code-based judging that credits features that never render. For a two-model, two-character bake-off, fix the harness, budgets and cameras, judge rendered output blind and pairwise, and record objective metrics next to the votes.

### Cited Findings
- **Arena.ai's method:**
  - two anonymous models build the same request;
  - votes are A, B, tie, or both bad;
  - scores come from Bradley–Terry with confidence intervals;
  - its caveats: AI judges explained votes humans had already cast, judges saw screenshots and automated browser checks instead of the live sessions, and gameplay and physics depth could not be assessed from screenshots.

  — [Arena.ai blog](https://arena.ai/blog/introducing-the-arena-3d-leaderboard)
- **Rapidata's token cap:** a shared 64k output-token cap (including thinking) with very different median usage per model, so results "may partly reflect token budgets". — [benchmark.ai](https://www.benchmark.ai/text-to-3d-code)
- **Time differences:** Design Arena records average time per output, ranging from 70.3 s (Gemini 4 Hydrogen) to 1205.0 s (GPT-6 Astra max). — [Design Arena](https://www.designarena.ai/leaderboard?section=3d)
- **Effort and thinking budget:**
  - The effort setting changes results: xhigh is best for several models, and max can return nothing. — [Simon Willison](https://simonwillison.net/tags/pelican-riding-a-bicycle/)
  - The thinking budget helps small models far more than Pro-class ones. — [3DCodeBench](https://arxiv.org/html/2606.01057v1)
- **Stylistic tells:** GPT-6 Astra "really does believe" in adding a red neckerchief to its pelicans. A model's habits can identify it to a judge. — [Simon Willison, Sep 2026 (via tag page)](https://simonwillison.net/tags/pelican-riding-a-bicycle/)
- **Judge biases:** position bias varies by judge and task, and repetition stability should be measured. [Judging the Judges](https://arxiv.org/html/2406.07791v6). Multimodal judges favour certain models' outputs. [Philautia (via search summary)](https://arxiv.org/pdf/2604.11589)
- **Judge from execution, not code.** Code-only judging credited 4 of 5 removed features; visual and code judging disagree on 32% of items. — [WorldBench](https://arxiv.org/abs/2610.10622)
- **Multi-dimensional rubrics agree with humans more** than single scores (69.5% vs 48.5%) and cut draws from 28.5% to 8.5%. — [arXiv 2604.05839](https://arxiv.org/html/2604.05839v1)
- **Six-view oblique RGB at 512 px with a rubric checklist** is the efficient judge view set. — [3D-DefectBench](https://arxiv.org/html/2607.10826)

### Inferences
**Bake-off protocol:**
1. **Identical inputs:** the same repo snapshot (three r184 pinned, harness, capture scripts, test suite, brief, character sheets), the same tools (browser screenshots, Playwright, file access), the same internet policy, and the same `CLAUDE.md`/`AGENTS.md`-style instructions with provider-specific file names but identical text.
2. **Matched budgets:** a declared effort level per model (each model's "high/xhigh", not "max", given the documented max failures), a wall-clock cap, a token cap or cost cap per character, and the same number of human checkpoints. Human feedback is scripted from the checklist, not free-form, so neither model gets better coaching.
3. **Fixed capture:** both builds export through the *same* capture script: six-view turntable, silhouettes, pose sheet, expression sheet, motion strips, Looking Glass extremes. Same lights, background, camera distances and resolution. Judges never see the agents' chat or code.
4. **Blind pairwise judging:**
   - present A/B in randomised left/right order;
   - each judgment repeated with the order swapped;
   - offer "both bad";
   - use at least 3 human judges plus optionally one AI judge from a *third* provider, never one of the contestants;
   - judge each character and each criterion separately (appeal, read as the intended character, brief compliance, motion quality, face).
5. **Unblinding risks:** strip model-typical flourishes the brief did not ask for, or at least note them. Do not reveal the model until all votes are in.
6. **Objective record per character:**
   - triangles (merged body plus hull), draw calls per view and per frame at the device's view count (`renderer.info.render.calls`), materials, bones, texture memory;
   - build time and frame time at the target view count;
   - max angular acceleration at behaviour switches (continuity), foot-drift while planted, and the count of interpenetration violations;
   - lines of code;
   - tokens, wall-clock time, cost, and the number of agent turns, correction loops and human interventions;
   - console warnings.
7. **Variance:** one run per model is an anecdote. If budget allows, run each model twice, or at least report that single-run results can flip.
8. **Pitfalls to avoid:**
   - comparing a model at max effort with another at default;
   - judging from the agents' own screenshots (different framing);
   - letting either contestant judge;
   - judging code instead of renders;
   - giving the second model lessons learned from the first run (run them in parallel, from the same snapshot).

### Gaps
- No published bake-off of AI models building the *same* code character under one brief.
- No measurement of position bias for pairwise image judging by current multimodal models.

## 10. Synthesis: ordered playbook and pasteable agent-brief checklist

### Takeaway
Combine the converging practice: spec first, gated passes, a fixed six-view sheet plus silhouettes with numbers, scripted gates for what eyes miss, a fresh-context rubric critic with pairwise keep-best, loop caps, and three human checkpoints. All of it fits three r184, toon plus ink outlines, drawn faces, one merged rigidly skinned mesh of 15–25k triangles, and spring animation.

### Cited Findings
- Sources for each step are in §1–§9. The building-block details (geometry recipe, springs, IK, face atlas, draw calls, harness URL flags) are in earlier notes §1–§7.

### Inferences
**Ordered playbook (for each agent, for each character):**

0. **Harness before character (shared by both contestants).**
   - Deterministic page (`?still=1&t=…&seed=…&cam=…`) driving `THREE.Timer` manually.
   - One capture script producing the standard sheets (§3).
   - A metrics JSON: triangles, draw calls per view, bones, materials, console warnings.
   - Scripted tests: part connectivity, part list versus spec, chirality, proportions from the bounding box, interpenetration, continuity.
   - Pin `three@0.184`; fail on console warnings.
1. **Character sheet (spec file, numbers only).** Write `child.spec.ts` / `cat.spec.ts`:
   - units in head heights;
   - total height in heads;
   - a part list `{name, parentJoint, anchorOffset, shape, dims}`;
   - skeleton joint names (left = +X, facing +Z, feet on y = 0);
   - palette hexes (body, accents, outline, face line);
   - dominant shape (child: circles; cat: circles plus triangle accents, taller);
   - silhouette intent per view;
   - at most 5 identity features;
   - a face spec (§7);
   - asymmetries;
   - budget: ≤ 25k triangles, one material plus hull.

   Also draw front and side silhouettes of both characters as SVG from the spec, side by side. **Human checkpoint 1: approve the sheet and silhouettes.**
2. **Skeleton and bind pose.** Build joints from the spec and render a side and front stick-figure sheet against the silhouette SVG. Fix proportions here, before any surface.
3. **Blockout pass.** Primitives only, flat colours, no face, each part anchored at its joint with overlap.
   - Render the six-view sheet, silhouettes with guide lines, and both characters together.
   - Run the numeric gates.
   - Optionally make 2–3 blockout variants and pick pairwise.
   - **Human checkpoint 2: approve both blockouts side by side.**
4. **Form pass.** Tapered lathes and SDF smooth-unions at joints (earlier notes §1), muscle masses so limbs are not mannequin cones, head before hair and ears, everything attached in joint- or head-local coordinates. Gates: connectivity, overlap, chirality, triangle budget, proportions within ±5% of spec.
5. **Material and outline pass.** Toon ramp, inverted hull with smoothed normals, vertex colours. Gates: outline continuous in all six views and at the Looking Glass extremes; a single- versus double-sided silhouette diff for winding (earlier notes §1).
6. **Face pass.** Parametric canvas/SVG atlas from the face spec (§7). Expression contact sheet; three-quarter render of each expression; eye-centre drift < 1% of head width. **Human checkpoint 3: approve the face cells (can be combined with step 9).**
7. **Merge, skin, pose test.** Merge into one geometry with rigid weights (soft only at the few bendy joints), bind, and render the extreme pose sheet. Gates: interpenetration list empty; features stay on the surface in every pose.
8. **Animation pass.** Spring pose controller, overlap offsets, anticipation and overshoot, tail and ear springs (earlier notes §2). Run onion-skin and continuity tests (earlier notes §3).
9. **Critic loop (each pass, max 3 corrections per pass, 6 per character).** A fresh-context critic receives the spec, the approved silhouettes and the latest sheet. It answers the checklist below as yes/no with evidence, and returns at most 3 ranked fixes. The builder applies one fix group, re-renders, and does a pairwise check against the best so far (two calls, order swapped). Keep the winner. Stop on plateau.
10. **Final.** Render the full sheet from the shipped page code path, write the metrics JSON, and check on the device.

**Pasteable checklist for the agent's brief:**

```text
BEFORE BUILDING
[ ] three pinned at 0.184; no deprecated APIs (use THREE.Timer, not Clock); console must be warning-free.
[ ] Spec file exists: units in head heights, part list {name, parentJoint, anchorOffset, dims}, joint names, palette hexes, ≤5 identity features, face spec, asymmetry list, budget.
[ ] Conventions: character faces +Z, feet on y=0, character's LEFT = +X; right side is a REFLECTION of the left (flip triangle winding), never a rotation.
[ ] Front/side silhouettes of both characters drawn from the spec and approved by the owner.
[ ] All proportions are named constants in the spec; builders read the spec, never hard-code numbers.

EVERY PASS (blockout → form → material/outline → face → skin/pose → animation)
[ ] Touch only the current pass. Hand edits are written back to the spec.
[ ] Render the standard sheet with the shared capture script: 6-view oblique turntable (3×2 grid, 512 px tiles, fixed light),
    black silhouettes front+side with spec guide lines, both characters side by side, head 3/4 crop at 1024 px,
    Looking Glass left/centre/right extreme views. Print measured numbers on the sheet.
[ ] Run the scripted gates and paste their output (evidence, not "tests pass").
[ ] Critic (fresh context, not the builder's chat) answers the checklist yes/no with the tile number as evidence; max 3 ranked fixes.
[ ] Apply one fix group; re-render; pairwise compare against best-so-far with order swapped; keep the winner.
[ ] Max 3 corrections per pass, 6 per character; stop early on plateau or oscillation. Log every loop.

GEOMETRY
[ ] Every spec part exists, no extras; every part overlaps its parent (no floating or disconnected pieces).
[ ] No part passes through another at rest or in the extreme-pose sheet.
[ ] Proportions within ±5% of spec (head/total height, eye line, limb lengths) measured from bounding boxes.
[ ] Limbs taper (thigh > calf, upper arm > forearm) with visible elbow/knee volumes; no one-cone-per-bone mannequin limbs.
[ ] Ears, hair tufts, face shells, whiskers attached in head-local/surface coordinates and rigidly parented to the head bone.
[ ] ≤25k triangles per character including hull; one merged SkinnedMesh + hull; draw calls per view recorded.

OUTLINE AND SHADING
[ ] Ink outline continuous in all 6 views and at both Looking Glass extremes; no gaps at hard edges; no inverted shells
    (single- vs double-sided silhouette diff is identical).
[ ] Toon ramp shows 2–3 clear bands on the turntable; palette matches the spec hexes.

FACE
[ ] Face cells drawn from the parametric face spec; eye-centre drift between cells <1% of head width; line weight matches outline.
[ ] Face legible in the 60° view and at both Looking Glass extremes; features sit on the curved head surface, not on a floating plane.
[ ] Blink, at least 6 expressions and the mouth chart render on one contact sheet.

APPEAL
[ ] Silhouette test: a reviewer names each character and pose from black silhouettes alone in front, side and 3/4.
[ ] Child: big round head (head ≈ 0.40+ of height), large eyes set at/below head midline, small nose and mouth.
[ ] The two characters contrast in height, mass distribution and dominant shape (child circles; cat taller with triangle accents);
    overlaid silhouettes overlap <50%.
[ ] Rest pose is not mirror-symmetric (≥3 asymmetries: head tilt, weight shift, tuft/ear, tail).
[ ] Big simple shapes; no detail smaller than the outline width at display size.

RIG AND MOTION
[ ] Joint names match the spec; elbows and knees bend the right way in every pose (pole vectors).
[ ] Every action has anticipation → action → overshoot/settle; overlap offsets head +2f, arms +4f, tail +6f behind the body (30 fps).
[ ] Squash/stretch preserves volume (|sx·sy·sz − 1| < 0.05).
[ ] Continuity test passes at random behaviour switches; planted feet do not slide; onion-skin strips show arcs.

REPORTING
[ ] Final sheet rendered from the shipped page path (not only the test harness), metrics JSON written
    (triangles, draw calls/view, bones, materials, build ms, frame ms at target views, tokens, wall-clock, loops used).
[ ] Report says "done" only with evidence for every item; list anything unverified.
```

### Gaps
- The thresholds in the checklist (±5% proportions, 0.40 head ratio, <50% silhouette overlap, 1% eye drift, loop caps borrowed from img2threejs) are starting values drawn from the sources' conventions and my inference. None was validated for comic-strip characters on a Looking Glass display.
