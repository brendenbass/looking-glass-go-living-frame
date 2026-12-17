# Speed review, areas E to H: trying looks, building scenes, sessions, two larger ideas

Opus 5.5 builder, 3 Dec 2026, finished 15:11 EST by the clock. Reading and analysis only: nothing was rendered, the Go was not touched, no tracked file was changed, no Meshy tool was called.

**Labels.** [read] = found in the project's files (the file is named). [measured] = counted or computed by me today on the Mac (file sizes, searches, arithmetic on logged numbers). [reasoning] = my own judgement or estimate, not tested.

**Words used.**
- *View*: one of the 66 pictures of the scene, each from a slightly different angle. *Quilt*: all views laid out in one grid picture.
- *Woven picture* (interlaced): the single 1440 x 2560 picture the Go's screen shows. Each tiny colour dot belongs to one view, and the lens sends it in that view's direction.
- *Take* or *filming*: the page on the Mac drawing the show frame by frame. *Encoding*: compressing those frames into a video file; H.264 and H.265 are two video formats.
- *Finished clip*: a woven video made on the Mac that the Go plays as it is. *Sidecar*: the small `.json` note beside a clip.
- *Menu restart*: restarting the Go's slideshow program so it re-reads its folder (a few seconds).
- *Token*: the unit a Claude session's usage is counted in; English notes run at roughly 4 bytes a token.

## The proposals at a glance

| # | Proposal | Wait it shortens | By roughly | Effort to build | Risk |
|---|---|---|---|---|---|
| 1 | **Quick-look command** (`look still`, `look clip`, `look clear`) | "Show me" | a still: 2 to 8 min a try by hand → about 20 s; 5 s of motion inside the show: 15 to 19 min → 1 to 1.5 min | one builder session | low to medium: a forgotten look stays on the Go; must never run beside a render |
| 2 | **One Go toolbox** (`go status`, `put`, `aside`, `back`, `restart`, `playing`, `framecheck`, `player try`, `player back`) | builders' time on the Go | 5 to 15 min and tens of thousands of tokens per Go builder | one session, mostly existing code | low |
| 3 | **Short "state now" page,** history to an archive (draft: `proposed-STATE.md`) | the start of every session and builder | `NEXT-SESSION.md` 65 KB → under 4 KB; about 15,000 tokens less each time | 15 to 30 min | low: something still needed lands in the archive |
| 4 | **Keep builders' tools in the project** (cat rasteriser, show simulator, sheet maker, Go watchers, frame check) | diagnosis in later sessions | 10 to 20 min a time when a tool would otherwise be rebuilt | about an hour | low |
| 5 | **Live preview page:** play and scrub the show in a browser; timeline edits appear at once | "new scene" and "show me" | a timing or placement try: a 7 to 15 min take → seconds | one or two sessions | medium: a flat screen is not the Go (depth, glow); must not run while a take renders |
| 6 | **The Go as the Mac's display over the cable,** showing #5 live | "show me" | any look: seconds, on the real panel | one test with the owner, then small | unproven under OpenGlass; the show stops meanwhile; the owner presses the button |
| 7 | **Cat moves with settings,** offline only (walk to a point, sit facing a way, look at a thing) | "new scene" | code work for each new path [about an hour a scene] | half a session per move | medium: touches the approved cat |
| 8 | **Props loaded from 3D files** (glTF) | "new scene" | a new prop: hours of code → a load plus restyling | small to load; restyling per prop | medium: style clash; every object is drawn 66 times |
| 9 | **Meshy drafts for props** | "new scene" | a first shape in 2 to 3 min | 5 to 30 credits per prop, owner's yes | style, terms of use; never the cat |
| 10 | Layers: the day's number over stored clips | daily | about 1 min of 19 | two or three sessions | **not worth it** (section 11) |
| 11 | Every temperature rendered in advance | daily | all of it, in theory | 1,681 to 2,791 temperature pairs, 0.2 to 1.6 TB, 7 to 57 days of rendering | **no** (section 12) |
| 12 | The Go draws the number itself | daily | 19 min → seconds | 4 to 8 sessions plus Go trials | high; **not now** (section 13) |

All "by roughly" figures are [reasoning] from logged rates, except where a row says otherwise. The three I would do first: **1, 3 and 2 with 4.** Section E3 has the quick look in detail.

---

## E. Trying a look ("show me")

### 1. Today: from "change the sun's colour" to seeing it on the Go

1. **A session reads its notes:** `NEXT-SESSION.md` (65 KB), `LESSONS.md` (21 KB), `weather-show/HANDOFF.md` (46 KB). About 33,000 tokens before any work [measured sizes].
2. **It finds the code:** the sunlight is `buildSun` and `SUN_WASH_FRAG` in `living-frame/src/scene/weather.ts`, a 51 KB file [read].
3. **It edits and runs the page's tests** (225 or more) [read].
4. **It renders.**
   - A still of the weather alone takes about 5.5 s; a still with the cat about 20 s [read: `weather-show/HANDOFF.md` step 1; `PLAN-weather-show.md` step 2].
   - A still of a moment *in the show* is not possible yet: `--timeline` refuses `--still` [read: `loops/make-loop.mjs` line 188].
   - Seeing it inside the show means the whole show: 15 min in H.265 today (render 901 s), about 7 min in H.264 [read: `weather-show/daily/logs/2026-12-03.log`, `LESSONS.md`].
5. **It puts the picture on the Go by hand:**
   - copy under a hidden name, check the md5, rename;
   - for a still, also change `slideshow_duration` (it is 1 s now, so a still would flash by), keeping a backup [read: `weather-show/HANDOFF.md` step 3];
   - menu restart; the Go prepares a quilt still in about 3.5 s [read].
6. **The owner looks; then everything is put back by hand** (move the files, restore the setting, restart).

**What it took in practice** [read: `PLAN-weather-show.md`, progress log]:
- On 1 Dec the sun was changed four times, at 10:23, 10:31, 10:36 and 10:38, each a fresh still on the Go. So **2 to 8 minutes a try for a still**, the owner's verdict included.
- For motion, step 1's films took 4 to 5 min each to render, then 6 to 7 min of preparing on the Go. Finished clips have since removed the preparing.
- Today a 14 s finished clip would be about 2 to 4 min of rendering in H.264 plus 30 to 60 s of copying [reasoning from logged rates].
- A change seen inside the real show: about 19 min, the daily job run by hand [read].

### 2. What can be judged on the Mac alone

**The offline page cannot be played live today.**
- Its address, as the loop maker builds it [read: `make-loop.mjs` line 727]:
  `http://127.0.0.1:5191/?offline=1&cat=ember&views=66&inline=lenticular&weather=1&button=1&hi=72&lo=51&wx=clear&turnS=14&puckX=0&puckZ=-1.3`
- `inline=center` shows the middle view and `inline=quilt` all views. The loop maker starts its own page server on port 5191 for each run.
- But in offline mode the page "draws nothing by itself" [read: `living-frame/src/offline.ts`, header]. The scene moves only when the loop maker calls `step()`, and it is drawn only by `capture()` or `preview()`.
- The weather hologram exists only in offline mode; on the live address `weather=` is ignored with a warning [read: `living-frame/src/config.ts` line 633, `weather-show/HANDOFF.md`].
- One could drive the page from the browser's console (`step` then `preview`, in a loop). Nobody has, and it would be slow and fiddly [reasoning].

**What does exist on the Mac** [read]:
- **The cat bench** (`character-lab`, `npm run dev`, http://localhost:5175): the cat live, every action; no shelf scene, no hologram.
- **The live page:** the cat on the shelf, live; no hologram.
- **The loop maker's sheets after each take:**
  - the joins sheet: the centre view on each side of every cut;
  - check sheets in views 0, 33 and 65;
  - a contact sheet, one picture a second;
  - a manifest with every number.
- **Placement by numbers:** `living-frame/test/showCat.test.ts` simulates a whole show cycle and measures clearances (for example 0.57 cm from the cat to the projector's metal).
- **A 2 s test take for bit rate:** about 3 min; it predicted a full film within 4 % (`LESSONS.md`).

**The un-weave tool, `loops/tools/unweave.mjs`** [read]:
- **What it does:**
  - It takes a woven picture twice, a full-colour still and a video frame of the same moment, plus the quilt.
  - It checks which of four variants of the lens formula matches the still.
  - It rebuilds what one view sees: each colour dot counts by how close its view is to the wanted one (within 1.2 views), averaged over a 9 x 9 dot neighbourhood.
  - It writes three pictures: the view from the still, from the video, and the true view from the quilt.
- **How true it is:**
  - It is geometry, not optics. It knows where each dot goes, with the Go's own calibration, which matches the Go's file to 32-bit precision [read: `PLAN-go-player-features.md`].
  - It does not know the lens's real blur, light spreading between neighbouring lenses, the panel's brightness, or the viewer's distance. The 1.2-view width and the 9 x 9 averaging are choices, not measurements [reasoning].
- **Its record** [read: `LESSONS.md`]:
  - It showed the colour smearing of halved-colour video, and the owner then confirmed it on the Go ("73 better").
  - It could not have shown the B-frame fault, which happens inside the Go's video chip.
- **Its limits:** it is a scratch tool. Raw `.rgb` files, sizes and calibration written into the code, 1440 wide only (the double-wide picture had to be narrowed first) [read].
- **Use it** to compare two versions of the same frame: two encodings, two colour formats.
- **Do not use it** for sharpness at depth, glow, brightness or legibility. The cat moved 1.9 cm back looked blurry on the Go (`LESSONS.md`); this tool would not have predicted that [reasoning].

**In short:**
- **Judged reliably on the Mac:** placement and clearances, timing, joins, loop closure, bit rate, the layout of the number.
- **Needs the Go:** sharpness in depth, glow and brightness, colour fringes, decoder faults, frame rate, legibility from across the room.

### 3. A quick-look command

```
node tools/look.mjs still [--at <frame of the show>] [--page "wx=storm&hi=88"] [--seconds 20]
node tools/look.mjs clip  --from <frame> --to <frame> [--page "…"]
node tools/look.mjs clear
```

**What it would do:**
1. **Refuse** if a loop maker or the daily job is running, or between 04:45 and 05:45.
2. **Render with the show's own script** (`weather-show/show-timeline.json` plus `--page`):
   - `still`: step the cat and the hologram to the frame without drawing, capture one woven picture, make it double-wide, and encode it as a 10 to 20 s video of that one picture.
   - `clip`: film only frames `from` to `to`, and encode them double-wide in H.264 (no B-frames, one reference frame) at a fast setting.
3. **Copy it to the Go** as `media/00-look.mp4`, with the sidecar `{"finished": true, "repeat": N, "wide": 2}`. This uses the daily job's copy: a hidden name, an md5 check, the sidecar renamed before its clip.
4. **One menu restart.** The look plays first, then the day's show, every round.
5. **Take it away:**
   - `clear` removes it with a second restart;
   - or the next 05:00 swap removes it (a one-line addition), so a forgotten look lasts at most until morning.
   - The daily job only ever looks at `01` to `06` [read: `weather-show/daily/lib/go.mjs`, `stateScript`], so `00-look` neither confuses it nor gets cleared by it today.

**Why a video and not a PNG still** [reasoning]:
- A PNG still needs `slideshow_duration` changed, and the Go prepares it first.
- It also shows more colour than the show can: the show is video. A one-picture video shows exactly what the show would look like.
- The PNG route stays available for colour comparisons.

**What each part costs today:**

| Part | Seconds | Source |
|---|---|---|
| Start the page server and Chrome | about 2 | daily log, 14:03:31 to 14:03:33 [read] |
| Step the cat to any frame of the cycle | under 1 (the 2,000-frame cycle in about 1 s) | daily log [read] |
| Film | 0.07 a frame (0.03 to 0.12): one frame 0.1 s; 150 frames about 11 s | daily log [read] |
| Encode | a one-picture clip: a few s; 150 busy frames in H.264: about 27 s (5.5 frames a second for 02-wake) | `loops/README.md` [read]; [reasoning] |
| Copy (1 to 2.2 MB a second today) | one-picture clip of 1 to 2 MB: about 1 s; 150 frames at about 70 Mbit/s (44 MB): 20 to 40 s | logs [read]; sizes [reasoning] |
| md5 and rename on the Go | about 1 | [reasoning; the log shows 18 s for 411 MB] |
| Menu restart until the show plays | 3 to 5 | daily log 14:22:01 to 14:22:05; `LESSONS.md` 2.6 s [read] |
| **Total** | **a still: 15 to 25 s; 5 s of motion: 60 to 90 s** | [reasoning] |

**What is missing:**
- **In the loop maker:**
  - a still at a frame of the show;
  - filming only part of the show (`--from`, `--to`);
  - the woven still as a short double-wide video;
  - a quick encode setting.
- **On the Go side:** `go.mjs` copies and restarts only for the show's own names `01` to `06`. There is no "look" slot yet, and the 05:00 swap does not clear one.
- **A lock shared with the daily job,** so a look never runs beside a render.

**Built from:**
- `loops/make-loop.mjs` (timeline mode) and `loops/lib/ffmpeg.mjs` (the double-wide encode);
- `weather-show/daily/lib/go.mjs` (`copy`, `finish`, `restart`);
- the daily job's busy check.

**A picture sheet with each look:** the same command can save the centre view as a PNG for the chat, so the owner sees it in the conversation and on the Go together.

---

## F. Building new scenes

### 4. How motion is written today, and what took longest

**How it is written** [read; sizes measured]:
- **The cat is code.**
  - `brain.ts` (51 KB) turns an action into a plan of small steps (stand, move, sit, hop out, hop in, peek), with springs and routes that keep the cat inside the 7.45 cm shelf.
  - `acting.ts` (41 KB) writes gestures as timed curves; the tap is 3.6 s in seven phases.
  - The cat's folder is 228 KB of TypeScript.
- **The show is a script plus code.**
  - `weather-show/show-timeline.json` says at which frame the cat plays what (`{"at": 216, "play": "wake"}`) and when each part of the hologram moves (`"rise": [480, 540]`).
  - `showTimeline.ts` turns those frame windows into the hologram's state.
  - `weather.ts` draws it with hand-written shaders (small programs that colour each dot).
- **Checking:** a placement simulation, then a whole take, then the sheets, then the Go.

**What took longest in steps 1 to 5** [read: `weather-show/HANDOFF.md`, `PLAN-weather-show.md`, `PLAN-go-player-features.md`, logs]:
1. **Waiting for pictures.**
   - Takes of 4 to 6 min (step 1's films 280 and 244 s; step 3's takes 340 and 351 s).
   - Step 5's four weather films at 736 to 809 s each: about 52 min for the four.
   - One take was lost by editing the page mid-take, and the spin film was rendered again for a visible seam.
2. **The Go's side.**
   - Before finished clips, each film was prepared on the Go for 6 to 7 min.
   - Copies run at 1 to 2 MB a second; the 434 MB show took 719 s.
3. **Look rounds that only the Go can answer:**
   - the sun four times in 15 min;
   - the cat moved back read as blurry;
   - storm with or without the bolt;
   - double-wide against normal width.
   These are the real design loop. The quick look (E3) is aimed at them.
4. **Room on the shelf, not trial and error.**
   - The projector could not fit beside the sitting cat: 2.5 cm of floor free, a 2.6 cm puck.
   - It was solved in one rework: simulate the whole cycle, measure, and add one cat setting (`leaveZ`).
   - Placement by numbers worked well.
5. **Joins were designed away.** The show is filmed as one take and cut at calm moments, and every join measures closure 0 [read: daily log]. Not a time sink since step 3.
6. **The picture's weight was found late.** Rain at 224 Mbit/s was found only after 13-minute films; now a 2 s test take comes first.

### 5. The candidates

**a. A timeline that can be scrubbed and edited live in the browser**
- **What it speeds up:** deciding when and where things happen (the frame numbers in the script), from a whole take to seconds. The owner could watch it on the Mac.
- **What it needs:** a play mode for the offline page (the scene follows a clock; a slider for the frame; play and pause; centre view or quilt), and the script re-read whenever it is saved.
  - The hologram is a pure function of the frame, so jumping is free.
  - The cat is a simulation, so jumping back means simulating again from the start. That is under 1 s for a whole cycle [read: daily log].
- **Cost:** one or two sessions [reasoning].
- **What could go wrong:**
  - On a flat screen, depth and glow look different.
  - 66 views live may run below 30 frames a second (filming takes 30 to 120 ms a frame including read-back). Use the centre view for timing.
  - Editing the page's code while a render runs ruins the render (`LESSONS.md`), so the preview needs the same lock as the quick look.
- With the Go as the Mac's display over the cable (row 6), this would show on the real panel. That mode is "probably kept, not provable from the code" under OpenGlass and has never been tested [read: `PLAN-standalone-loops.md`].

**b. A small library of ready moves for the cat: it largely exists** [read: `character-lab/src/api.ts`, `brain.ts`]
- **22 actions:** idle, look_around, acknowledge, paw_wave, lean_in, head_tilt, startle, stretch, curl_sleep, wake, hide, peek, go_home, go_left, go_right, go_back, leave_left, leave_right, enter_left, enter_right, away, float. Plus the offline-only tap.
- **Four named spots** (home, left, right, back), routes that keep the cat inside the walls, and show settings (home, doze rhythm, `leaveZ`).
- **The show's script already strings them together,** and `afterIdle` waits until the cat has settled.
- **Missing:**
  - moves with settings: walk to any point (`sitAt` and `route` exist inside `brain.ts` but are not offered as actions), sit facing a way, look at a thing (the number), hop at a chosen depth (only `leaveZ` today);
  - a report of when a move ends; today the show learns it by simulation.
- **Cost:** about half a session per move, offline only like the tap, so the live cat can never be asked for it [reasoning].
- **What could go wrong:** the cat is approved. Changes go through the bench's 57 checks and the owner's eye.

**c. Props and motion from a 3D tool (glTF files)**
- **Loading costs nothing new:** three.js has a glTF loader in its addons, already installed with three 0.184 [reasoning]. No glTF is used in the project today [measured: search].
- **What fits:**
  - props that are mostly shape (a snow globe, a moon, a lamp), given the page's own glowing materials after loading;
  - props with baked motion (a lid that opens), played by three's animation player.
- **What does not fit:**
  - **The cat.** It is a soft shape computed from code with glow layers, and the cat's rules forbid loading files [read: `character-lab/README.md`].
  - **Photo-real textures:** they clash with the glow.
  - **Many small parts:** every object is drawn once per view, 45 to 66 times a frame, and "draw calls matter more than triangles" [read: `LESSONS.md`].
  - **Anything computed on the finished screen picture,** which shimmers between views.
- **Who would make them:** no 3D tool except Unity 6 is installed (no Blender) [measured]. Unity needs an add-on to write glTF [reasoning].
- **Cost:** loading is small; restyling each prop is the real work.

**d. 3D models from text or pictures (Meshy)**
- Connected. I read the tool descriptions and called nothing.
- **What it offers and costs:**

  | Task | Credits | Time |
  |---|---|---|
  | Text to 3D, untextured draft | 5 (meshy-6-lite or smart topology) or 20 (best) | 2 to 3 min |
  | Texture afterwards | +10 | |
  | Picture to 3D | 5 to 35 | 2 to 3 min |
  | Remesh | 5 | |
  | Convert | 1 | |
  | Rig | 5 | |
  | Animate | 3 per action | |
  | Text to motion | 3 or 10 | |

- Output as glb, obj, fbx or usdz.
- **Rigging and motion are for two-legged characters only,** so they are no use for the four-legged cat [read: tool descriptions].
- **Fit:** draft props for new scenes, made with smart topology at a few thousand faces, then restyled.
- **What could go wrong:**
  - credits cost money, so each use needs the owner's yes (the money rule);
  - the textured look has to be replaced;
  - Meshy's terms of use for generated models were not checked, and nor was what a credit costs on the owner's plan [reasoning].

### 6. Gaussian splats
Left out, as briefed.

---

## G. Sessions and builders

### 7. What a session reads before it can start

| File | Size | About | Current |
|---|---|---|---|
| `CLAUDE.md` and the memory index (loaded automatically) | 2.8 KB | 700 tokens | current |
| `NEXT-SESSION.md` | 64.9 KB | 16,000 tokens | about 4 to 5 KB current |
| `LESSONS.md` | 20.6 KB | 5,000 tokens | current |
| One area's handoff | 12 to 81 KB | 3,000 to 20,000 tokens | about half history |

[measured; tokens at about 4 bytes each]

**Inside `NEXT-SESSION.md`** [measured by section]:
- **3 Dec blocks, 6.7 KB.** The 13:00 and 13:08 blocks are superseded by 13:18.
- **1 Dec blocks, 9.2 KB:** history, except the daily job's description.
- **30 Nov, 3.3 KB:** history. Its two "do not forget" faults are both fixed.
- **28 Nov and earlier, 34.6 KB:** the live-frame era.
- **Standing sections, 10.9 KB:**
  - current: the rules (1.4 KB), how the owner wants the work done (1.0), how to run things (0.5);
  - stale: "What is running right now" (1.0), which describes 27 Nov;
  - dormant: open problems of the live frame (2.4);
  - done: the Dock notes (1.8);
  - partly stale: "Where the detail is" (0.6). It points to the root `HANDOFF.md`, which has not changed since 28 Nov.
- **About 93 % of the file is history.**

**The large handoffs** [measured]:
- `go-player/HANDOFF.md` 81 KB;
- root `HANDOFF.md` 52 KB (last changed 28 Nov);
- `weather-show/HANDOFF.md` 46 KB;
- `PLAN-weather-show.md` 35 KB;
- `PLAN-go-player-features.md` 29 KB.

A builder on the player that reads `NEXT-SESSION`, `LESSONS` and the player's handoff and README starts with about 180 KB, about 45,000 tokens. That stays in its context for every later step [measured sizes; the carrying is reasoning].

### 8. A short "state now" page
**The draft:** `reports/speed-review/proposed-STATE.md`, 3,636 bytes.
- The rules are word for word: checked with `diff` against `NEXT-SESSION.md`.
- **The proposal:**
  - it replaces the top of `NEXT-SESSION.md`;
  - everything else moves unchanged to an archive (suggested `notes/ARCHIVE-to-2026-12-03.md`);
  - the page keeps three "newest" lines at most and is replaced, not appended to.
- **The same idea for the big handoffs:** a one-screen map at the top (what is current, and where each topic is), so a builder reads the top only.

### 9. Set procedures done by hand, and one tool for them

| Procedure | Done today by | Existing script | Proposed command |
|---|---|---|---|
| Copy to the Go | hand-typed `scp` to a hidden name, md5, rename (each handoff) | `go.mjs` `copy` and `finish` (daily show only) | `go put <files> [--to held/<x>]` |
| See what is on the Go | `ssh … ls` | `go.mjs` `state` (01 to 06 only); `cli.ts status` (screen, player) | `go status`: media list with sizes and sidecars, the running player's checksum named (stock, 0003, 0005), screen, free space, video memory, and whether it matches the last daily push |
| Swap, put aside | `mv` to `held/…` right before a restart | `go.mjs` `swap` (daily show only) | `go aside <names> --as <label>` and `go back <label>`, one restart each |
| Restart | `sudo -n systemctl restart lkg-menu.service` | inside `go.mjs` | `go restart`: waits until the player runs and says how long it took |
| Measure what is playing | watchers written per builder: `measure-go.sh` (two copies), `watch-plays.sh`, interrupt counts | none in the project | `go playing [--seconds 60]`: current clip, plays, frames drawn a second, holds at changes; read only |
| Frame check | `loops/tools/go-decode-check.sh` (H.264, 1472 wide, slow Python hashing); `framecheck.sh` for H.265 | the H.265 one survives only in another session's scratch folder; its copy on the Go was deleted on 3 Dec | `go framecheck <clip>`: refuses while the show plays; GStreamer `checksumsink` against ffmpeg's frame md5s; both formats, both widths |
| Put back | a snippet in each handoff ("How to put the Go back") | none | `go back` |
| Build and try a player | `go-player/build.sh` exists; trying is a copy-paste block in `go-player/README.md` | build only | `go player try <file>` (copy, library check, swap, restart, confirm the running checksum) and `go player back [stock\|0003\|permanent]` |
| Screen on and off | `homekit/src/goFrame/cli.ts on\|off` | exists | reuse as `go screen on\|off` |

[read: the files named; measured: the scratch folders]

**Built in to every command:**
- refuse during a render or near 05:00;
- nothing permanent, and only the two commands the Go allows without the owner;
- one dated line per step.

**Built on** `go.mjs`'s ssh transport and its tested script guard (the whole script in `{ … }` with `trap '' HUP PIPE`).

**Related: the scratch tools** [measured]. The orchestrator's session folder holds 50 scripts written by builders: Go watchers, sheet makers, the cat's software rasteriser and diagnostics, a show simulator, Go probes. The H.265 frame check survives only in another session's folder. A reboot can clear these folders. Proposal 4 moves the useful ones into `tools/`, with one line each in a README.

### 10. Where builder time went
Reconstructed from handoffs and timestamps, not from the builders' transcripts.

**A 15-minute Go test (13 min, 119,000 tokens).**
- I could not tie it to a handoff with certainty. The nearest is the H.265 decode test of 3 Dec, with the show stopped from 10:23 to 10:28 [inference].
- **Time went on:**
  - finding that the H.265 decoder appears only after a fresh scan of GStreamer's plug-in list (a lookup of GStreamer's video tools);
  - making test clips, copying them, hashing frames [read: `reports/h265-decode-test-2026-12-03.md`].
- **Shorter with:** `go framecheck` and a kept decode-speed script.

**Player repeat patch (24 min, 206,000 tokens; 1 Dec 07:44 to 08:08).**
- **Time went on:**
  - installing colima and docker (the Linux build box on the Mac, 3.6 GB);
  - building the unchanged player and checking its libraries;
  - the patch;
  - two waits on the Go: re-preparing a clip (4 min 20 s, because the sidecar's contents are part of the prepared file's key) and a background prepare test (5 min 48 s) [read: `PLAN-go-player-features.md`].
- About 10 of the 24 minutes were waiting on the Go.
- **Today:** the build box exists (builds take 20 s) and finished clips need no preparing. With `go player try` this would take under 10 min [reasoning].

**Feature 4, finished clips (42 min, 306,000 tokens; 09:20 to 10:06, in three parts).**
- **Time went on:**
  - reading the player's and the menu's C code (`renderer.c` alone is 2,829 lines);
  - a test that failed for a reason nobody could see. The Go's graphics chip refused 1440-wide frames, and the player's log is unreadable without the owner's password, so the builder inferred the cause from video memory;
  - a second test at 1472 wide;
  - watcher scripts written for the job;
  - pauses for the coordinator's yes [read].
- **Shorter with:**
  - a player log the `lkg` user can read (a tiny patch: write it under `/run/user/1000`);
  - `go playing`;
  - a map of the player's code in its README.

**Weather look, step 1 (48 min, 351,000 tokens; 08:34 to 09:22).**
- **Time went on:**
  - new code: the hologram (`weather.ts` is 51 KB today, much of it from this step), six loop-maker options, 21 tests;
  - renders: two films (280 and 244 s), the spin again for a seam, five stills;
  - on the Go: 6 min 53 s and 5 min 55 s of preparing, and 155 MB copied at 1.1 to 1.5 MB a second [read].
- About half the time was waiting for pictures [reasoning].
- **Shorter with:** finished clips (they exist now), the quick look, and a live preview to settle the look before filming.

**Cat tap and repair (50 min, 496,000 tokens; 09:24 to 10:15).**
- **Time went on:**
  - The tear's cause could not be seen in normal views, so the builder wrote a software rasteriser (a small program that works out which surface faces the viewer at each point).
  - Field, weight and diagnosis scripts, plus copies of four cat files to compare [measured: the scratch folder `cat-tap/`].
  - Reading the cat's code (228 KB) to find where the bridges of skin came from.
  - Before and after stills in three views; the tap designed as a timed table; tests [read: `character-lab/entries/ember/HANDOFF.md`].
- Its token count is the highest because the cat's code is large, and every file and tool output stays in the builder's context [reasoning].
- **Shorter with:**
  - the rasteriser and diagnosis scripts kept as tools;
  - a one-page map of the cat's files;
  - the bench as the first check.

**The pattern:**
1. waiting on the Go and on renders;
2. rebuilding throwaway tools;
3. reading large notes and code;
4. waiting for decisions. The fourth is right and should stay.

---

## H. Two larger ideas (judged, not built)

### 11. Assembling a show from ready-made layers

**Is the number's light only added on top? No** [read: `living-frame/src/scene/weather.ts`].
- **The digits' body is solid.** Once shown it is fully opaque, and it records its depth (ordinary blending; `depthWrite` not turned off; `renderOrder` 4). So it hides what is behind it:
  - the cone of light (drawn earlier, `renderOrder` 2);
  - the back wall;
  - by the code, rain or snow passing in front of it where they overlap: the particles are drawn earlier (`renderOrder` 1) and record no depth [read; not seen on the Go].
- **The face turned away fades out.**
- **Only some parts are pure added light:** the glow around the digits (`renderOrder` 5), the cone, the rain and the emitter.
- **The weather also darkens the shelf** (`SKY` `dim`, a blend that lights and dims at once).
- **The projector's cyan light lights the shelf,** but that light is the same whatever the number.

**Does adding two woven pictures equal weaving their sum? Yes, exactly, in the right numbers.**
- Weaving takes, for each colour dot, a value from one view. The Go's player mixes the two nearest views (`mix(a, b, …)` in `go-player/upstream/lkg-player/src/renderer.c`) [read].
- Taking and mixing are linear, so weave(A + B) = weave(A) + weave(B).
- Covering works the same way if the number layer brings its own per-view coverage (a *matte*: how much of each dot the number hides): result = number + (1 − coverage) × scene, dot by dot.
- The one exception: where two neighbouring views are mixed at the digits' edges, coverage and colour mix separately, which leaves a faint fringe [reasoning].

**What video's brightness encoding does to it** [reasoning]:
1. **The brightness curve.** The page stores brightness on a curve (sRGB). Light adds only in plain, uncurved values, so both pictures must be uncurved, added, then curved again.
   - Adding the curved numbers over-brightens overlaps. Two glows at curved level 128 each add to 256 (clipped), where the right answer is about 175.
2. **The video's own form.** It stores one brightness signal and two colour-difference signals in a reduced range (16 to 235, BT.601), with colour halved over pairs of rows. Adding there is adding curved values, the wrong space. The clip has to go back to colour pictures, be uncurved, be composited, and be encoded again.
3. **Compression.** The stored clip already carries its losses, and the composite must be encoded again: a second round of loss, which shows most in dark glows. It is avoided only by keeping the background as a lossless master, several GB per kind of weather.

**Could a video tool alone lay the day's number over a stored clip? No.**
- ffmpeg can do the compositing (an overlay with a matte, in plain light).
- But the number layer itself must still be rendered by the page for each value: it is 3D, seen from 66 directions, and turning.
- And the result must still be encoded, which is two-thirds of today's daily time.
- So layering saves only the filming of the background of the three clips with the number: about 51 s of the 1,116 s run [measured from the log: 690 of 2,001 frames of a 147 s take].
- **What would be lost:** a round of picture quality (unless masters are kept), exactness at the digits' edges, and the rain where it passes the number.
- **Verdict:** possible, not worth it. Re-making only the three clips with the number (area A) gives the same saving and more, with no new machinery.

### 12. Pre-rendering every temperature

- **Only three clips change with the temperature:** `03-digits-on` (90 frames), `04-weather` (420) and `05-digits-off` (180).
  - Together 116 MB.
  - About 350 s each time in today's H.265: encoding 297 s plus about 51 s of filming [read: daily log; arithmetic measured].
- **Each clip depends on three things:** the front shows the high and the back the low, so both numbers, and the kind of weather (five kinds are switched on).

| Range | Pairs (high, low) | With 5 kinds | Storage | Rendering at today's speed |
|---|---|---|---|---|
| High 45 to 100 °F, low up to 30 below it | 1,681 | 8,405 | 0.98 TB | 34 days |
| High 35 to 105 °F, low up to 40 below it | 2,791 | 13,955 | 1.6 TB | 57 days |

[measured: arithmetic. The temperature ranges are my choice for New York, not looked up.]

- **One kind of weather alone:** 196 GB and 7 days (narrow range).
- **The Go's card is 64 GB.** A 5 to 10 times faster encoder (area C) cuts the days, not the storage.
- **Verdict: no.**
- **Better:** keep each day's three clips after use (area A's store). New York's days repeat, so the store fills with the likely days at no extra cost [reasoning].
- **A variant, not recommended:** cut the turn when the number is edge-on, into "high half" and "low half" clips that each depend on one number.
  - About 146 values x 5 kinds = 730 clips, about 40 GB, about 35 hours [reasoning].
  - But every cut adds a held frame of 0.11 to 0.4 s in the middle of the turn, which `LESSONS.md` says to avoid.

### 13. The Go drawing the number itself

**What exists** [read: `renderer.c`; `go-player/HANDOFF.md`]:
- The player is C on OpenGL ES (the standard way small devices drive their graphics chip), running on the Go's Mali graphics (Allwinner H616, the panfrost driver).
- It already contains a weaving shader that turns a quilt into the woven picture from the lens numbers (pitch, tilt, centre, dot order), mixing neighbouring views.
- Finished clips are drawn as graphics textures. **So the weaving maths is already on the Go.**

**The work** [reasoning]:
1. **On the Mac:**
   - a show without the digits (one page setting);
   - the digits' shapes and their glow exported once as small files;
   - the number's script (scan-in, turn, fade) as data.
2. **In the player,** for each frame:
   - draw the number in 66 views into a small grid picture (a few MB of video memory);
   - weave it over the video picture with its coverage.

   Also:
   - port the digits' shader (scan lines, edge glow, band, reveal) to OpenGL ES 2;
   - reproduce the page's 66 cameras exactly, so the digits sit in the right place in every view;
   - tie it all to the clip's frame;
   - read the day's numbers from the sidecar or a small file, as the screen switch does.

**Size:** roughly 800 to 1,500 lines of C and shader code on top of an 8,800-line player, plus about 300 lines on the Mac. That is 4 to 8 builder sessions, and at least three trials on the Go with the show stopped, each made permanent by the owner with the password.

**Main risks:**
1. **Frame rate.** Drawing already costs frames: clips that decode at 29.7 and 37.5 a second play at 24.5 and about 29 [read: `LESSONS.md`]. 66 more views and a second blend each frame on this small graphics chip may push the show below 29. The first trial should be a dummy overlay that measures exactly that.
2. **Matching the look.** three.js's text shapes, its colour handling and the Looking Glass camera set-up must be copied exactly, or the number floats or doubles.
3. **Video memory.** The 256 MB pool already touches 0 at times.
4. **A crash** leaves a dark shelf until the menu restarts.
5. **Two drawings of the same number,** kept in step for ever. Every future change to the number's look becomes C work.

**Benefit:** the daily wait falls to seconds, and the weather backgrounds (five kinds, about 2 GB) are rendered once.

**Verdict: not now.**
- Re-making only three clips, with a faster encoder and copy (areas A, C, D), should bring the daily wait to a few minutes with no change on the Go [reasoning, pending their measurements].
- And the daily wait happens at 05:00, when nobody is waiting.
- Revisit it only for content that changes many times a day (a clock, live numbers).

---

## Lessons for the orchestrator to consider (not added to `LESSONS.md`)

1. **There is no live preview of the show today.** The offline page draws nothing by itself, and the weather hologram exists only in offline mode (`offline.ts` header; `config.ts` line 633).
2. **About 50 builder scripts live only in session scratch folders,** among them the Go watchers, the cat rasteriser, the show simulator and the H.265 frame check. A reboot can clear them.
3. **By the code, the number covers rain and snow even where they pass in front of it,** because they are drawn earlier and record no depth [read, not seen on the Go].
4. **`held/h265-check/framecheck.sh` went with the 3 Dec clean-up.** The only copy is in scratch folder `10751303-…/scratchpad/h265b/`. Keep it in the project before the next frame check.

## Not established without rendering or the Go
- Real end-to-end seconds for a quick look (the figures above are from logged rates).
- Whether the offline page plays at a usable speed with 66 views in a visible browser.
- Whether the Go still works as the Mac's display under OpenGlass.
- How close the un-weave tool's pictures are to what the eye sees on the Go.
- Whether a `00-look` clip before the show adds anything beyond the usual held frame (0.15 to 0.4 s) at the change.
- How long after a menu restart the first frame shows (the log shows 4 s until "RESTART-OK").
- Whether a quick encode setting decodes frame for frame on the Go.
- What a drawn-on-the-Go number would cost in frames.
- Which clips change with the weather (area A's question).
