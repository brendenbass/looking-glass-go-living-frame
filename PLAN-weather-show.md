# Plan: the weather show (the sleeping cat, the button, the hologram)

Written by the orchestrator (Claude Fable 5.2) on 30 Nov 2026, about 23:15 EST. **Status: a plan for the owner; nothing is built.** It is the next piece of `PLAN-standalone-loops.md` (work D and E there). Roles: Fable 5.2 plans and reviews, Opus 5.5 builds. The owner is short of usage, so the steps are small and each ends in something to look at.

## What the owner asked (30 Nov, about 23:10)

"I think the cat loop should be something more basic than waving, as it gets old quick. I think the cat should be sleeping, then it goes to the next clip of him sitting up and pressing a button that appears, and that button starts up a hologram that shows the weather, but perhaps before that hologram shows, the cat jumps through the wall, and then maybe that weather hologram loops as a separate video for awhile, then another video shows the cat jumping back through from the other wall and going back to sleep, and then the cat sleeps for awhile. Make a plan and consider the best ways to show all of this given our constraints."

## The constraints that shape it (all seen on this Go on 30 Nov)

1. **Every change from one clip to another shows a black screen.** Inside one clip, repeating is clean.
2. **The slideshow has one time setting for every clip** (1 to 10, 30, 60, 300, 600, 1800 or 3600 s). There is no "play this one three times, that one once".
3. **Copying over the Go's Wi-Fi is slow**: about 0.6 to 0.8 MB a second (21 MB in 27 s, 53 MB in 94 s).
4. **Rendering on the Mac is slow**: about half a second a frame today, so ten seconds of film takes about two and a half minutes.
5. **The Go has `ffmpeg` on it**, and joining video pieces that were encoded the same way is a copy, not a re-encode: seconds, even on the Go.
6. Video on the Go has halved colour detail; stills keep full colour. The owner has seen an unexplained artifact "on the screen in front of the cat" in video.
7. The cat's shoulder tears when a front paw lifts (seen in the wave). Pressing a button lifts a front paw.
8. A sleeping cat is a nearly still picture for minutes, and Looking Glass warns about image retention from still pictures.

## The recommendation: one film, built from pieces

The owner pictured separate videos. On this firmware separate videos mean a black screen at every change and no control over how long each one stays. So:

- **The Mac renders the whole story once as one continuous take** and cuts it into pieces at chosen frames: **S** the cat asleep (one breath cycle, about 8 s, made to repeat cleanly), **W** waking, the button, the tap, the hop out through the left wall, **H** the weather hologram alone in the shelf (about 10 s, made to repeat cleanly), **R** the hop back in through the right wall, the walk home, curling up.
- **The show is one file made by joining pieces in order:** S repeated, W, H repeated, R, S repeated. Because the pieces come from one take and are encoded identically, the joins are consecutive frames: no black, no fade needed, and the cat never blinks out. The Go loops that one file, which is already proven clean.
- **How long each part lasts is just how many times its piece is repeated** in the join: sleep for three minutes is S 22 times; the hologram for half a minute is H 3 times. Changing that is a number, not a new render.
- **Only H changes each day.** The daily job renders H with today's numbers and weather (about two to three minutes), copies that one small piece to the Go (well under a minute), and the Go itself re-joins the film from the pieces it already holds. S, W and R are rendered and copied once.

The alternative, kept in reserve: separate clips that each begin and end in darkness so the black change reads as the lights going down. It works without the join, but the cat cannot stay on screen across a change and the timings are harder to control.

## The story, with first timings (all adjustable)

| Part | What is seen | Length |
|---|---|---|
| Sleep | The cat curled up at home, dim, breathing slowly, an ear flick now and then | about 3 minutes |
| Wake | Its glow brightens, the head lifts, it sits up | 4 s |
| Button | A small glowing button rises from the shelf floor in front of it; the cat looks at it and taps it with a paw; the button pulses | 4 s |
| Exit | The cat hops out through the left wall with its glow trail, leaving the shelf to the hologram | 6 s |
| Hologram | A cone of light opens from the button. **The high in large warm numerals above, the low in large cool numerals below**, each with a small arrow, no words. The weather itself happens in the shelf: rain, snow, drifting cloud, a sunbeam, fog, a flash for a storm | about 30 s |
| Power down | The numerals fold back into the button, the button sinks | 3 s |
| Return | The right wall glows; the cat hops in, walks home, turns once and curls up | 12 s |
| Sleep | As at the start | joins the loop |

One round is about four minutes, so the weather comes up about fifteen times an hour. Longer sleep is one number.

**Numerals:** built as glowing seven-segment digits (the look of a digital clock) from simple bars, not a font: they stay crisp and bold at this display's low detail, they suit a hologram, and they sit at the screen's surface where the Go is sharpest. Two or three digits each, plus a degree mark.

## The work, in small steps

**Step 1. The look, as stills, before any film (Opus 5.5 builder).** The button, the light cone, the numerals and three kinds of weather (rain, snow, clear) built into the scene, shown as stills: on the Mac, and **copied to the Go as full-colour stills** so the owner judges legibility on the real display from where they stand. Also one short piece of film of the numerals, to see whether the video's halved colour or the "in front of the cat" artifact hurts them. The owner approves or changes the look here.

**Step 2. The cat's part.** A "tap" for the cat (a front paw down onto the button), and the shoulder repair, because the tap lifts a paw and would show the tear. **This changes the approved cat `ember`, so it needs the owner's yes.** Stills of the tap before anything else.

**Step 3. The take and the pieces (Opus 5.5 builder).** The loop maker learns to follow a written timeline (who does what when), to capture only the ready-to-show picture (much faster than today, which also reads the big quilt), to cut the take into S, W, H and R, to check that S and H repeat cleanly, and to encode every piece identically at the smallest size that still looks right on the Go (the sleeping piece should be far smaller than the wave was).

**Step 4. Joining on the Go.** Copy the pieces once; a small script joins them into the show file, swaps it in and restarts the menu. The owner watches a full round for any hitch at the joins. First check, before anything else in this step: three copies of the existing cat clip joined on the Go, to prove a join plays cleanly on its video hardware.

**Step 5. The daily job on the Mac.** A plain scheduled program (no Claude session, no AI spend): fetch the forecast, render H, copy it, re-join. If the Mac was asleep, the Go must not show yesterday's numbers as today's: the film falls back to a version without numerals until a fresh piece arrives (this needs one small script installed on the Go's permanent layer, with the owner's password).

Later, not in this plan: the countdown, the moon and the snow globe as further pieces between sleeps; the display off at night and when the room is empty.

## What this costs

- No money, no paid AI use. The forecast comes from a free public service that needs a location; a city is enough.
- Builder time for steps 1 to 4, in that order, each reviewed. Step 1 is the cheapest and decides the rest.
- The sleeping cat is a nearly still picture for minutes: the sleep piece keeps a slow drift of light and small moments so no pixel sits unchanged, and night blanking stays on the list.

## Decisions for the owner

1. **One film from pieces** (recommended), or separate clips with a dark change between them? *Added 30 Nov, 22:40 EST: the owner wants separate clips with no black between them. That is planned in `PLAN-clean-clip-changes.md`; the joined film is the fallback.* *1 Dec: settled. Quilt clips change with no black on the Go as it is, so the show is separate quilt clips, each its own length, with `slideshow_duration=1`. A long sleep clip is the 8-second piece repeated on the Go, then prepared by the Go once.*
2. **May the cat `ember` be repaired at the shoulder and given a "tap"?** Both are needed for the button.
3. **Seven-segment numerals** (recommended), or a rounded bold font?
4. **Which place for the forecast, and Fahrenheit?**
5. **About three minutes of sleep and thirty seconds of hologram** per round to start with?

## Owner's decisions and changes, 01 Dec 2026, 08:33 EST

The owner's words: "Yes. And I was thinking for like the weather, a slowly rotating two digit 3d temperature sort of like this image. New York, yes, fahrenheit. And sleep about 30 seconds and then weather at first."

What changes:

- **Separate quilt clips, not one joined film.** Settled by `PLAN-clean-clip-changes.md` and `PLAN-go-player-features.md`. Each clip is an 8x6 H.264 quilt with a sidecar. Its length on the Go is set by `"repeat"` in the sidecar, and `slideshow_duration=1`.
- **Timings to start:** sleep about 30 seconds, then the weather. The weather piece's length is decided when the owner sees it.
- **Forecast:** New York, New York, in degrees Fahrenheit.
- **The look of the weather** replaces the flat numerals planned above. It follows the owner's reference picture, a picture that is not in this repository. Use its style only, never its emblem:
  - **The base:** a round, metallic projector puck sitting on the shelf floor, with a bright glowing emitter in its centre.
  - **The light:** a cone of pale cyan light rising from it, made of soft beams with a brighter core.
  - **The number:** at the top of the cone, a **two-digit temperature in solid 3D digits**, in hologram cyan with horizontal scan lines and a soft glow. It turns slowly, plus a small degree mark.
  - **Which temperature:** the day's high. Step 1 also shows the low on the back of the number as one option. A full turn shows each face in turn.
- **The cat's tap and the shoulder repair (step 2)** still need the owner's yes. Step 1 does not depend on them.

### Step 1, as it now stands (the look, before any real show)

1. **Build the pieces** into the page as a weather hologram that appears only when asked for, through the offline page's settings. Example numbers: high 72, low 51. The live frame must look and behave exactly as before.
2. **Stills, viewed on the Mac:** the hologram facing front, and turned about 30 degrees. Weather around it: clear, rain and snow.
3. **Stills on the Go:** the same stills as full-colour quilt images, so the owner judges legibility and size from where they stand.
4. **One short film:** about 10 seconds of the number turning, as an 8x6 H.264 quilt with `"repeat"` set. It shows whether the turn reads well, or whether a gentle back-and-forth sway reads better: a full turn shows the digits edge-on for a moment. The owner chooses.

## The show's order, and step 2 approved (01 Dec 2026, 08:38 EST)

The owner's words: "the cat should tap a button, and then maybe the metal projector comes up from the ground, and then the light starts shining, and then the cat leaves. And then once the cat leaves, it goes to the next video where the metal projector's there, the light's shining, but then the digits, the temperature turns on. So it seems like it's seamless. ... go ahead for the cat's tap and the shoulder repair."

### The clips, in order (each an 8x6 quilt clip; length set by `"repeat"`)

| Clip | What happens | Plays |
|---|---|---|
| `01-sleep` | The cat curled up asleep, breathing | repeat, about 30 s in all |
| `02-wake` | It wakes and sits up. A small button glows on the floor beside it, and the cat taps it. The metal projector rises from the shelf floor, and its light cone switches on and steadies. The cat hops out through the left wall. **Ends:** no cat, projector up, light steady | once |
| `03-digits-on` | The temperature switches on at the top of the light, scanning in. **Ends:** number facing front | once |
| `04-weather` | The number turns slowly, with the weather around it. Starts and ends facing front | repeat |
| `05-digits-off` | The number scans off, the light fades, the projector sinks into the floor. **Ends:** empty shelf | once |
| `06-return` | The cat hops in through the right wall, walks home and curls up. **Ends:** the first frame of `01-sleep` | once |

**Why the switch-on is its own clip:** if it were part of `04-weather`, it would replay at every repeat.

**What changes daily:** only `03`, `04` and `05` carry the temperature, about 20 s of film in all. The Go prepares that in about 10 to 15 minutes, in the background (`--prerender-item`, tested 1 Dec).

### Rules that make it seamless

1. **Every join is the same picture on both sides.** The last frame of one clip is the first frame of the next. The pieces are rendered as one continuous take on one clock and cut at those frames, as planned in step 3.
2. **Joins fall at calm moments.**
   - At every change of clip, and at every repeat, the Go holds the last frame for about 0.12 s (measured 1 Dec).
   - When nothing is moving fast, that hold cannot be seen. The calm moments are: cat asleep; projector up with steady light and no cat; number facing front; empty shelf.
   - The weather clip's slow turn passes through its own loop point while moving. The step 1 film (`"repeat": 3`) shows whether that hold is visible.
3. **Repeating clips are periodic.** Breathing, shimmer, scan lines, rain or snow, and the turn all line up between the clip's last frame and its first.

### Step 2: the cat's tap and the shoulder repair (approved by the owner)

This changes the approved cat `ember`. The owner said yes on 01 Dec.

**The repair.**
- **The fault:** when a front paw lifts (the wave), a dark gap opens under the raised arm and thin cracks appear at the lower left of the body. It is seen in the Mac's own frames: the centre view of `loops/out/cat-calm/cat-calm-h264_qs11x6a0.5625.mp4` at 3.0 s.
- **The fix:** find the cause in the cat's shape (`character-lab/entries/ember/`: `sdf.ts`, `pose.ts`, `build.ts`) and fix it, so a raised paw keeps the body closed.
- **The proof:**
  - before and after pictures at the worst moment of the wave;
  - the bench's checks (`character-lab`, 57);
  - all page tests.
- **Note:** the live frame's wave gets the repair too. That is intended.

**The tap.**
- **The motion:** a new action. The sitting cat looks down at the button, lifts a front paw, presses down on it with a small press-and-hold, and lowers the paw. The button glows brighter when pressed.
- **The button:** a small glowing disc on the floor in front of and beside the cat's home spot. It is part of the weather show only; the live frame does not use it yet.
- **To show the owner:** stills of the tap, and a short quilt clip of it on the Go.

**Order:** after step 1's builder finishes. Both use the loop maker's port and up to 2.5 GB of memory, so they do not run at the same time. Opus 5.5 builds.

## Progress log

### 01 Dec 2026, 08:34-09:22 EST (Go clock 13:34-14:22 UTC): step 1 built, stills and two films on the Go (Opus 5.5 builder)

Details, numbers and how to render: `weather-show/HANDOFF.md`. Nothing committed.

- **Built:** the weather hologram in the page (`living-frame/src/scene/weather.ts`, pure parts in `weatherLayout.ts`), in the reference picture's style: metal puck, cone of soft cyan beams with a bright core, extruded two-digit temperature (Droid Sans Bold, Apache 2.0) with scan lines and an edge glow, a small degree mark; clear, rain or snow around it. Offline page only: `?offline=1&weather=1&hi=72&lo=51&wx=clear|rain|snow&turn=spin|sway|<degrees>&turnS=14`. The live frame's code path is unchanged.
- **Size and place:** two digits are 60 % of the window's width (4.5 cm); the face sits at the glass; the puck stands 1.75 cm back, so the cone leans forward a little.
- **Back of the number:** shows the low when `lo` is given, else the high, always readable; the face turned away fades out.
- **Loop maker:** `--page`, `--no-cat`, `--action none`, `--still`, `--codecs`, `--repeat`. Tests 179 -> 200 (living-frame) and 33 -> 35 (loops), all passing.
- **Contact sheet:** `loops/out/weather-step1/weather-step1-contact-sheet.png` (centre views: 1 front clear, 2 turned 30 degrees, 3 rain, 4 snow, 5 back with the low).
- **Films:** spin (one turn, 14 s, 62.2 MB) and sway (+-35 degrees, 12 s, 54.9 MB), 8x6 H.264 quilts with `"repeat": 3`. Both close exactly. Render about 4.5 min each, peak memory 1.94 GB.
- **On the Go now:** the three test clips moved to `held/stage0/`; `media/` holds the five stills, then spin, then sway; `slideshow_duration=10`. Measured: stills prepared in about 3.5 s each and shown 10 s each; spin prepared in 6 min 53 s and played three times (about 43 s); sway prepared in 5 min 55 s and played three times (about 37 s). A round is about 2 min 8 s.
- **Waiting on the owner:** look at the Go. Legibility and size from where they stand; spin or sway; the low on the back or not; weather strength. Nobody has seen it on the panel yet.

### 01 Dec 2026, 09:23 EST: orchestrator review of step 1 (Opus 5.5)

- **Tests, re-run:** living-frame 200 of 200, loop maker 35 of 35.
- **Contact sheet** (`loops/out/weather-step1/weather-step1-contact-sheet.png`): the number is large, complete and legible in all five stills. Puck, cone, rain and snow are as briefed. The low on the back reads the right way round.
- **The page's main file:** the hologram is loaded only with offline mode plus `weather=1`; the live path is unchanged.
- **Font:** Droid Sans Bold. Google released it under Apache 2.0, as the three.js folder's NOTICE says. The Ascender licence text inside the JSON's metadata is left over from the original font file; Google's Apache 2.0 release covers its use here (my reading, not legal advice).
- **Waiting on the owner:** a look at the stills and films on the Go.

### 01 Dec 2026, 09:26 EST: owner's look at step 1

- The owner, after watching the stills and both films on the Go: "Looks good". **Step 1 is approved.**
- **Defaults until the owner says otherwise:** the slow full turn ("slowly rotating", the owner's own words), with the high on the front and the low on the back.
- The Go is free for the feature 4 test (`PLAN-go-player-features.md`) once that builder's phase A has been reviewed.

### 01 Dec 2026, 09:24-10:15 EST: step 2 built, the shoulder repair and the tap (Opus 5.5 builder)

Details: `character-lab/entries/ember/HANDOFF.md`, section "Shoulder repair and the tap". Nothing committed. The Go was not touched.

- **The tear's causes:** (1) thin bridges of skin the mesh made where the standing cat's front elbow nearly touches the hind knee (about 0.25 cm, under two mesh cells) and where the two elbows meet under the chest, skinned to both legs; a raised paw dragged and folded them, and the folds showed as see-through cracks. (2) The wave held the paw far out with the elbow swung sideways, so a real gap opened between forearm and chest.
- **The fix:** two small carves keep the elbow-knee slots open (`design.ts`, `sdf.ts`, `build.ts`); skin both front legs claim follows the chest (`build.ts`); the wave's paw nearer the cheek and its elbow down and forward (`acting.ts`, `pose.ts`). The live frame gets this repair when it next restarts; nothing else in it changes.
- **Proof:** folds and holes over the whole wave (rasteriser, three angles) 3,961 + 1,858 pixels before, 49 + 8 after. Before/after stills, views 0, 24 and 47: `loops/out/cat-tap/wave-f291-before-after.png`.
- **The tap:** `--action tap --page button=1`, offline only (not a contract action; the live director cannot ask for it). 3.6 s: looks down, lifts the right paw over, presses a small cyan button (weather cyan) that brightens under the paw, holds about 0.6 s, puts the paw back, looks up. The button (`living-frame/src/scene/tapButton.ts`): metal bezel, domed cyan cap that goes down with the paw, glow.
- **Clip:** `loops/out/cat-tap/`: `cat-tap-h264_qs8x6a0.5625.mp4` (+ `.json`), 8x6, 8.33 s, tap at 1.77 s; `cat-tap-interlaced-48v-1440x2560.mp4` (and `-hq`, `-444-reference`). Key moments: `cat-tap-key-moments-centre.png`; lift and press in views 0, 24, 47: `cat-tap-press-views-0-24-47.png`. The loop closes without a fade (seam mean 0.55 of 255), but the first frame has the lids part-lowered: a small blink-like change at the loop point.
- **Tests:** bench 57 -> 57 pass; living-frame 200 -> 207; loop maker 35 -> 37. All pass.
- **Render:** clip 254 s, peak 2,034 MB; a still about 20 s, peak about 1.65 GB.
- **Waiting on:** the orchestrator puts the clip on the Go; the owner's look at the tap and the repaired wave.

### 01 Dec 2026, 10:23 EST: the sun's source removed; the tap on the Go (orchestrator)

- **The owner on the clear weather:** "we should just see the god rays / light cascading on the wall but not the source light". The sun's two glow sprites are removed, and the rays now start above and left of the view (`living-frame/src/scene/weather.ts` `buildSun`). Checked in a fresh still (`loops/out/wx-clear-nosun/`): the rays fall across the wall, and no source shows.
- **Step 2, reviewed:**
  - bench 57 pass;
  - tests 207 (page) and 38 (loop maker, with the new 1472 output);
  - before/after wave pictures and the tap's key moments checked.
- **On the Go** (show restarted 15:23 UTC): the new clear still replaces `01`. The tap is added as `08-cat-tap.mp4`: a 1472-wide finished clip from the new loop-maker output, with sidecar `{"finished": true, "repeat": 2}`.
  - The old `01` still is in `held/weather1-old/`; the 98/99 cat test clips are in `held/feature4-1472/`.
  - The spin and sway films (`06`, `07`) were rendered before the change and still show the sun's source.

- **01 Dec 2026, 10:31 EST:** the owner on the no-sun still: the rays showed "only on the back wall, not cascading onto the side walls". The sun is now slabs of light from above-left-front, drawn where each slab meets the back wall, both side walls and the board (`SUN_SLAB_FRAG`), so a streak runs on across the corners. Checked in views 0, 24 and 47 of a fresh still, which is now `01` on the Go.

- **01 Dec 2026, 10:36 EST:** the owner: the streaks across every wall made no sense ("whatever direction it's coming from needs to feel normal"). The sun is now light through the open top from above-left: a warm wash where it reaches, with the left wall's top edge casting a soft slanted shadow line; the board and right wall lit, the back wall a little, the left wall not at all; plus three faint shafts of sunlit dust in the air along the same direction (`SUN_WASH_FRAG`, `SHAFT_FRAG`). Checked in views 0, 24 and 47; now `01` on the Go.

- **01 Dec 2026, 10:38 EST:** the owner: the 3D rays in the middle of the scene did not look normal; only the light cast on the shelf is wanted. The shafts are removed; the cast light and the left wall's shadow stay. Now `01` on the Go.

## Step 3, the whole show as six clips: the plan (01 Dec 2026, 10:41 EST, Opus 5.5)

The owner said "Yes, start it". This brings together everything settled above:
- the clip order and the seamless rules;
- finished 1472-wide clips (`PLAN-go-player-features.md`), each with a `{"finished": true, "repeat": N}` sidecar;
- the hologram look;
- the sunlight cast from the top left;
- the tap.

**What exists already:**
- **The cat:** `ember` has a doze, `asleep` in `acting.ts` (sitting, head tucked toward its tail, eyes closed, glow dimmed). It also has hops, walking and wall crossings (`brain.ts` hop and crossing). The tap is from step 2.
- **The loop maker** makes one take around one action.

**What is new:**
1. **A timeline mode for the loop maker.** One continuous take on one clock, following a written script of events and their times, then cut into the six clips at chosen frames. Capture only the finished picture, if that makes it faster.
2. **New motion:**
   - the projector rising from the board and sinking back;
   - its light switching on and steadying;
   - the digits scanning on and off;
   - the weather around the number (for clear, the cast sunlight) fading in with the digits and out with them.
   - **The cat:** waking from the doze, the tap, hopping out through one side wall, coming back through the other, walking home and settling into the doze.
3. **Placement:**
   - The cat, the button, the projector and its cone must not overlap at any moment.
   - The projector rises while the cat is still there, so they need their own places.
   - Check in the centre and outer views.
4. **Seamless joins:**
   - Every clip's last frame is followed by the next clip's first frame in the take.
   - Sleep and weather repeat exactly: the doze must be periodic (no random blinks while asleep), and the weather is one exact turn.
   - The return must end in the doze at the same breathing moment that the sleep clip starts with, and the wake clip must start at that moment too.
5. **Outputs:**
   - six finished clips, `01-sleep` to `06-return`, each with its sidecar;
   - a contact sheet of every join (last frame | first frame);
   - a manifest with lengths and repeats.
   - **Repeats to start with:** sleep about 30 s, weather two turns. Example numbers 72/51, clear.

**Not in this step:** the daily forecast job (step 5).

### 01 Dec 2026, 11:42 EST: the owner's changes to step 3, while it was being built

- **The cat was moved back to make room, and looked blurry on the Go.** It stays at its normal home depth near the glass. The number and cone are good as they are.
- **The wake clip,** from the owner's idea:
  1. The cat taps the button and the projector rises beside it (beside, not in front, so nothing stands between the cat and the glass).
  2. While the cat is there, only a small pulsing "loading" light shows at the emitter.
  3. Once the cat has gone through the wall, the light expands into the full cone.
  4. Then the digits scan in.
- Both were passed to the step 3 builder.

### 01 Dec 2026, 11:53 EST: finishing the step 3 rework, the orchestrator's decisions (Fable 5.2)

The owner, back after the pause: "Look at the handoff md and continue". State found: `HANDOFF-2026-12-01-weather-show.md`. `living-frame/src/scene/showTimeline.ts` already speaks the new script (`rise`, `loading`, `expand`, `park` with `glide`); `weather-show/show-timeline.json` is still the first version's, so `test/showTimeline.test.ts` cannot load. Nothing since `f22b1db` is committed.

Decisions for the builder (each follows from the owner's words above; the first two are the orchestrator's reading and are the first thing the owner should judge):

1. **The cat's show home is the live frame's standard `right` spot: x 1.485, front at the glass (z 0).** The first version sat it 1.92 cm back to make room; that is what read as blurry. Same depth as the live frame and the tap clip, so the sleeping cat reaches a little in front of the glass exactly as it does live. If a hard limit forces it back, go back only as far as needed, say by how much, and never more than 0.5 cm.
2. **The projector rises beside the cat, on its left, at its own depth** (z -1.3, rim at the glass), as near the middle as the clearance allows: the cat's surface at least 0.5 cm from the metal and its glow at least 0.2 cm, through the wake, the tap, the sit, the turn and the walk out. Never between the cat and the glass, and not hidden behind the cat in the centre view. (`showTimeline.ts` says "parked behind the cat" in a comment; that is not the plan.)
3. **While the cat is on stage the projector shows only the small loading light** (flickers on, a short ray, a gentle pulse). No beam.
4. **Once the cat is through the wall:** the projector glides to its own place under the number (0, -1.3), then the light expands into the full cone and steadies.
5. **Cuts.** `02-wake` ends after the cone has opened and steadied, with no cat: a calm picture that is the same in every render. `03-digits-on` is the number scanning in with the weather fading in and the turn easing in. `04`, `05`, `06` as in the first version. No cut falls while the loading light pulses.
6. **Unchanged from the first version:** the number, the full cone, the cast sunlight, the button, 66 views, 30 frames a second, one breath (200 frames) as the sleep clip with repeat 4, the weather clip twice, leaving by the right wall and returning by the left unless the clearance says otherwise.

Done means: all page and loop maker tests pass and the type-check is clean; the cat's bench is 57 pass with its motion figures unchanged (the show mode stays outside the contract); the placement simulation covers the new places; the six clips are rendered with the join table, the join sheet and a check sheet in views 0, 33 and 65 that includes "cat sitting beside the risen projector with the loading light"; the clips replace the first version on the Go (old clips moved to `held/` only right before the menu restart) and are measured playing; `weather-show/HANDOFF.md` has a dated section. Nothing is committed by the builder.

## Step 5: a warm, wet climate weather and the daily forecast job (planned 01 Dec 2026, 15:58 EST, orchestrator, Opus 5.5)

The owner's words: "let's start with the ones that would apply to a warm, wet climate … thunderstorms would be cool if you could have like lightning striking and flashing … how do you get the daily forecast? If this can be done programmatically so that Claude doesn't have to be involved in terms of grabbing the numbers."

### Part A: the new weather looks (page setting `wx=`)

Today: `clear` (cast sunlight), `rain`, `snow`. New, for a warm, wet climate:
- **`partly`:** the clear sunlight, with soft cloud shadows drifting slowly across the floor and walls, so the sun goes in and out. Shadows fall only where the sun lands.
- **`cloudy`:** no direct sun. Soft, even, slightly cool light from the open top; no hard shadow line; walls evenly dim.
- **`storm`:** heavier and darker than `rain`, with lightning. Sudden blue-white flashes light the box from the open top (walls, floor, cat) in a double or triple flicker, every 6 to 15 s. **Variant 2** adds a visible strike: a short, branching, bright 3D bolt high at the back, shown only during a flash. The owner picks one.
- **Later:** `fog` (a warm, wet climate mornings); hail (WMO 96 and 99) shows as `storm` for now.

Rules, from `LESSONS.md`:
- **Light:** it makes physical sense, and nothing is computed in screen space.
- **Rendering:** few extra draw calls, and every frame is fixed by its frame number (offline takes).
- **The show itself:** the cone and number stay readable in every kind, and no flash comes within 1 s of a clip change.
- **What the number can show:** the builder reports what `weather.ts` does with a one-digit value, a negative one, and 100 or more.

**Visible early:** one short double-wide film of each new kind (partly, cloudy, storm, storm with bolt), each about 10 s with the number turning. They are added on the Go after the show as 07 to 10, so the owner judges them on the Go itself. The daily job uses only kinds the owner has approved.

### Part B: the daily job (`weather-show/daily/`), no AI and no Claude

- **Forecast:** Open-Meteo. It is free, with no key and no account. Request New York's city coordinates (40.71, -74.01), today only, timezone America/New_York, °F: `temperature_2m_max`, `temperature_2m_min`, `weather_code` and `precipitation_probability_max`. Nothing about the owner is sent. A fallback service may come later, and it too sends a generic client name only.
- **Mapping (WMO code to `wx`):**
  - 0 → `clear`; 1 and 2 → `partly`; 3, 45 and 48 → `cloudy`.
  - 51-67 and 80-82 → `rain`; 71-77, 85 and 86 → `snow`; 95-99 → `storm`.
  - **Rain or storm with a chance under 40 % becomes `partly`.** The daily code is the worst moment of the day, so a 20 % storm chance must not show a storm all day.
  - `hi` and `lo` are rounded. A value the number cannot show is refused: the show stays as it is, and the refusal is logged.
- **Each run:**
  1. **Lock:** one render at a time, so refuse if a loop maker is already running.
  2. **Fetch:** fetch the forecast, map it, and write `today.json`.
  3. **Skip if unchanged:** stop if `hi`, `lo` and `wx` match the show already on the Go.
  4. **Render:** with the timeline (`--page "hi=..&lo=..&wx=.."`, double-wide by default), then check the manifest.
  5. **Copy:** check free space on the Go, then copy into `held/show-next/` (hidden `.part` names, md5 check, sidecar renamed before its clip).
  6. **Swap:** right before the menu restart, move the old 01-06 to `held/show-prev/` and the new ones into `media/`, then restart the menu.
  7. **Log:** write `logs/` (git-ignored) and `last-run.json`.
  8. **On any failure:** the Go keeps its current show, and the next run tries again.
- **When:** a LaunchAgent at 05:00. launchd runs a missed run when the Mac wakes. **Installing the LaunchAgent is the owner's call**, because it is a standing setting on their Mac. The builder writes it and an install script but does not install it.
- **Stale numbers, accepted for now:** if the Mac is off for a whole day, the Go shows yesterday's numbers. Later, with the owner's password: the Go itself falls back to a show without numbers when the clips are out of date, for example through an expiry date in the sidecar and a player patch.

### Builders (Opus 5.5), in parallel, on different files

- **A, the looks:**
  - **Files:** `living-frame/src/scene/weather.ts` and what it uses, the page tests, and a dated section in `weather-show/HANDOFF.md`.
  - **May use:** renders, one at a time, and the Go.
- **B, the job:**
  - **Files:** `weather-show/daily/` only.
  - **Tests:** a fake fetch, a fake render and a fake copy. One real dry run fetches Open-Meteo once and prints what it would do.
  - **Not allowed:** renders or touching the Go, because A is using both.
  - **The first real run:** after the owner approves the looks, by the orchestrator.

**Done means:**
- **A:** page tests and the type-check pass, and the cat bench is unchanged. The four films are on the Go after the show, measured playing, with check sheets in views 0, 33 and 65. A reports the number-range finding and leaves a handoff section.
- **B:** tests pass, the dry run worked, the LaunchAgent and install script are written and not installed, a README says how to run, stop and remove it, and B leaves a handoff.
- **Both:** nothing is committed by a builder.

### Step 5 decisions (01 Dec 2026)

- **Storm without the bolt** (owner, 19:28, after the films on the Go: "Without the bolt"). `bolt=1` stays in the page for later; the daily job never asks for it.
- **The storm's rain shows only in the flashes** (builder A): steady rain cost 178 to 313 Mbit/s, the Go plays at full speed only up to about 70.
- **Partly and cloudy approved** (owner, 21:49: "Both look right").
- **The daily job enables `clear`, `partly`, `cloudy` and `storm`.** Rain days show as storm until `rain` is redone (today's is about 224 Mbit/s); snow days show as cloudy (snow is unmeasured).
