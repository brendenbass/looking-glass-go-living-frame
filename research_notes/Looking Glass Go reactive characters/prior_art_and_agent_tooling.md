# Prior Art and Agent Tooling for AI-Driven Characters on a Looking Glass Go (as of 2026-11-26)

Method note: GitHub figures (stars, licence, `pushed_at`, release dates) were pulled live from the GitHub REST API on 2026-11-26 with `gh api`, and npm versions/dates with `npm view` on the same day. "Pushed" means the most recent push to any branch, which can be later than the last commit on the default branch. Where only a search-engine snippet or a single secondary source backs a claim, it is flagged.

## 1. Prior art on Looking Glass displays (Looking Glass Factory's own AI characters and community projects)

### Takeaway
Looking Glass Factory has already rebuilt its AI-character product as an **open-source (MIT) browser app**: Liteforms Web (Next.js + three.js + three-vrm + `@lookingglass/webxr`, created April 2026), which already supports Anthropic, Cerebras, Groq and OpenClaw as the "brain". It also sells it as "Clawdia", a $199 OpenClaw add-on for the Go. Every community LLM-character project for Looking Glass that turned up is also browser three.js/VRM plus the Looking Glass WebXR polyfill. None was built in Unity. This is the strongest evidence that the browser route is now the default for this hardware.

### Cited Findings
**Looking Glass Factory's own work**
- Uncle Rabbit was first teased in March 2023 as "holograms + ChatGPT". Looking Glass announced Liteforms in May 2023 as a subscription platform for conversational holographic characters (Uncle Rabbit, Little Inu, Andi the Robot), with a basic tier from $20/month and enterprise custom characters. — [TechCrunch, 2023-05-23](https://techcrunch.com/2023/05/23/looking-glass-taps-chatgpt-for-holograms-you-can-talk-to); [Feld, Mar 2023](https://feld.com/archives/2023/03/do-ai-rabbits-dream-of-holographic-carrots/); [LG blog](https://lookingglassfactory.com/blog/liteforms-introduction)
- Current Liteforms docs describe it as "an open-source browser-based avatar chat app" that renders a VRM avatar in real time and sends it to a Looking Glass "through Looking Glass Bridge and WebXR". Listed features:
  - animation, expression, mouth movement and lip sync
  - text or microphone chat
  - a character editor (name, pronouns, personality system prompt, greeting, VRM upload)
  - browser-local LLM/TTS/STT (Kokoro TTS, Distil-Whisper STT)
  - external providers including OpenAI, Anthropic, Google, OpenRouter and OpenClaw
  - realtime voice modes (Google Live, OpenAI Realtime)

  A "Hologram-iphy" button enters Looking Glass mode. The Go must be in **Desktop Mode** with Bridge running. — [Liteforms docs](https://lfdocs.lookingglassfactory.com/software/liteforms-tm)
- Repo `Looking-Glass/liteforms-web`: MIT, 14 stars, created 2026-04-28. The last default-branch commit is 2026-06-10 ("Getting non-Go LFDs to work - temporary solution, real fix should live in WebXR"); the most recent push is 2026-10-22. Earlier commits include "Adding tail physics even when VRM isn't set exactly per spec" and "Fixing foot locking on imported models" (2026-05-27). — [GitHub](https://github.com/Looking-Glass/liteforms-web)
- Liteforms `package.json` depends on `@lookingglass/webxr ^0.6.0`, `@lookingglass/bridge ^0.0.8-alpha.4`, `@pixiv/three-vrm ^3.5.2`, `@pixiv/three-vrm-animation`, `three ^0.184.0` and `next ^15`. Its README lists providers including Anthropic, Cerebras, Groq, xAI, Mistral, Ollama, LM Studio, OpenClaw Gateway, "OpenAI Codex" and "Claude CLI". The source has `lib/avatar/vrmExpressionController.ts`, `morphTargetController.ts` and `lib/speech/lipSync.ts`. — [liteforms-web package.json/README](https://github.com/Looking-Glass/liteforms-web)
- The repo ships an OpenClaw skill (`openclaw-skill/liteforms/SKILL.md`). It has the agent verify git/node/npm, clone, install, enable the Gateway chat-completions endpoint and start Liteforms. This is the only Looking Glass-authored agent skill found. — [Liteforms docs](https://lfdocs.lookingglassfactory.com/software/liteforms-tm)
- An Electron build, "Liteforms Electron Early Release v0.0.1" (dated "02 Jun", year not shown), says "macOS builds require the Looking Glass Bridge Runtime" and that macOS is "entirely untested". — [Releases](https://github.com/Looking-Glass/liteforms-web/releases)
- Clawdia (claw.glass) is "A Looking Glass Factory Product". It gives an OpenClaw agent a holographic body on a Looking Glass Go connected by USB-C to a Mac or Windows PC. It is priced at $199 one-time (shown down from $299), with a "Campaign goes public" log entry dated May 14, 2026, and it supports VRM import, a `soul.md` persona file, or a photo; a lobster is the default avatar. The page links liteforms-web as the open-source base. — [claw.glass](https://www.claw.glass/). A YouTube title advertises a "$99 Holographic OpenClaw Agent", which conflicts with that price; only the title was seen. — [YouTube](https://www.youtube.com/watch?v=CC-h23pqcWg)
- Security note: in May 2026 a fake installer abused the "OpenClaw Hologram" name to ship a Rust infostealer. It is unrelated to Looking Glass. — [Netskope Threat Labs, May 2026](https://threatlabs.netskope.com/blog/2026/05/openclaw-hologram-fake-installer-ships-rust-infostealer) (seen via search snippet)
- Looking Glass also announced "musubi", a 7-inch holographic photo/video frame, around 2026-03-11. — [Auganix March 2026 listing](https://www.auganix.org/2026/03/) (aggregator; not checked against the primary source)

**Looking Glass web pipeline facts**
- The WebXR library requires Looking Glass Bridge. It works in Chromium and Firefox; Safari is unsupported. It was tested with three.js v141+, Babylon 5+ and PlayCanvas.
- Clicking "View in XR" opens a popup that you "Drag... over to your Looking Glass display and then double click". On macOS the browser must be windowed, not fullscreen.
- `LookingGlassConfig.inlineView` lets the main-page canvas show a single centred view or the quilt.

— [LG WebXR docs](https://lfdocs.lookingglassfactory.com/software/creator-tools/webxr)
- `@lookingglass/webxr` on npm is still 0.6.0, published 2024-07-08, and the last main-branch commit of `Looking-Glass/looking-glass-webxr` (Apache-2.0, 84 stars) is also 2024-07-08. Unmerged branches include `feature/modernizing-library` and `feature/device-detection`. — [GitHub](https://github.com/Looking-Glass/looking-glass-webxr); [npm](https://npmjs.com/package/@lookingglass/webxr)
- The Unity Plugin 4.0-alpha upgrade procedure involves deleting the `com.unity.render-pipelines.core` and `com.unity.render-pipelines.universal` folders as well as the plugin folder. Editor live preview needs a separate "Preview Window app" (Klak preview sender). This matches the friction the owner hit. — [LG Unity Plugin 4.0-alpha docs](https://lfdocs.lookingglassfactory.com/software/index/unity-plugin-4.0-alpha); [Migration doc](https://lfdocs.lookingglassfactory.com/software/index/unity-plugin-4.0-alpha/migrating-from-unity-plugin-v3.x-to-v4.0)
- Godot: Looking Glass's docs list only a community plugin, `CaptainProton42/GodotHoloPlay` (MIT, 32 stars), last pushed **2021-09-22**. — [LG community tools](https://lfdocs.lookingglassfactory.com/software/third-party-apps-and-tools/community-made-tools-and-projects); [GitHub](https://github.com/CaptainProton42/GodotHoloPlay)

**Community LLM-character projects on Looking Glass.** These were found through GitHub code search for `@lookingglass/webxr` in `package.json` (39 hits).
- `Maclean-D/three-assistant-glass` is a "Customizeable 3D conversational AI character with Vapi, three-vrm, & Looking Glass support". It uses a custom LLM via Vapi (OpenAI, Anthropic, Groq, etc.). AGPL-3.0, 33 stars, created 2024-09, pushed 2026-09-26. — [GitHub](https://github.com/Maclean-D/three-assistant-glass)
- `Sincromisor/Sincromisor` is a Japanese on-prem "cute character + voice" AI-agent chat platform. It uses VRM 1.0 models, has a dedicated Looking Glass screen, and runs a local LLM (about 8 GB extra RAM). Apache-2.0, 25 stars, pushed 2026-11-23. — [GitHub](https://github.com/Sincromisor/Sincromisor)
- `LEE-Kyungjae/gahyeon` is a Korean "modular embodied AI agent with persistent memory, voice, autonomous behavior". Its README says the character screen **moved from Unreal to Three.js** and the Unreal rendering path was stopped. It has Desktop WebXR and Unreal adapters for Looking Glass, but on-device Go validation is still to do. Its design rule is that "the LLM only decides behavioural intent; it does not pick per-frame coordinates or animation files", with Reflex, Behavior and Cognition layers that must not block each other during LLM calls. MIT, pushed 2026-11-26. — [GitHub](https://github.com/LEE-Kyungjae/gahyeon)
- `marukun712/kyoko` is a Japanese AI companion with an "Enter VR" button for Looking Glass Go stereo display. It builds a **motion database**: Gemini auto-labels Mixamo animations and vectorises the labels so the companion can retrieve a fitting motion. MIT, 2025-09/10. — [GitHub](https://github.com/marukun712/kyoko)
- `rorosaga/holo-cierge` is a hotel concierge for Looking Glass built on React + three.js + Node. It uses Whisper STT, ChatGPT, ElevenLabs TTS and Rhubarb lip sync, and can create service tickets in a hotel system. No licence, last push 2024-12. — [GitHub](https://github.com/rorosaga/holo-cierge)
- The EU SERMAS project repos (`sermas-eu/sermas-kiosk`, `sermas-toolkit-web`, Apache-2.0, pushed 2026-11-22) depend on `@lookingglass/webxr`; how they use it was not examined. — [GitHub](https://github.com/sermas-eu/sermas-kiosk)

### Inferences
- Liteforms Web is effectively a ready-made "AI character on a Looking Glass Go in Chrome" reference. It wires up VRM, expressions, lip sync, provider abstraction including Anthropic and Cerebras, and Bridge/WebXR. Forking it, or copying its `lib/avatar`, `lib/speech` and WebXR glue, is probably the fastest start. It also shows that the 2024 `@lookingglass/webxr` 0.6.0 still works with three r184.
- Every LLM-character project found for Looking Glass uses the browser (three.js/VRM) path, and one (gahyeon) explicitly abandoned Unreal for three.js. No open Unity LLM-character project for Looking Glass turned up.
- Patterns worth copying: an LLM that sets intent while a deterministic layer animates (gahyeon), and an LLM-labelled, vector-searched motion library (kyoko).

### Gaps
- No Looking Glass Discord, Reddit or Hacker News threads about LLM characters were retrieved (Discord is not indexable). YouTube demos were seen only as titles.
- No release notes were found for Looking Glass Go apps or character features beyond Liteforms/Clawdia. A search for 2026 Go app updates found only the Go mobile app 1.5.3 note (Android Play listing unavailable, 2026-08-12) in the [Go get-started doc](https://lfdocs.lookingglassfactory.com/getting-started/looking-glass-go/get-started-with-looking-glass-go).
- Not verified: whether the 2023 Liteforms was built in Unity; whether Clawdia ships or has shipped; and whether `@lookingglass/webxr` 0.6.0 works with three r187 (Liteforms pins r184).

## 2. Open-source AI companion and character frameworks with web renderers

### Takeaway
Several MIT-licensed, actively maintained stacks exist: AIRI, Liteforms Web, TalkingHead and three-vrm. Amica is maintenance-only, ChatVRM is archived, and Open-LLM-VTuber is Live2D (2D) only. All of the 3D ones assume a **humanoid**. VRM requires a human skeleton, and TalkingHead requires a Mixamo rig plus ARKit/Oculus viseme blend shapes. So they are a real shortcut for the comic-strip **child**, but only a partial one for the **tiger**: you can reuse their brain, lip-sync, expression and state code, but you need your own rig and animation path for a quadruped or semi-anthropomorphic cat.

### Cited Findings
- **Open-LLM-VTuber**: 15,000 stars. GitHub reports the licence as NOASSERTION, but the LICENSE file is MIT (2025); the bundled Live2D sample models are under Live2D's separate licence. Last push 2026-05-15; latest release v1.2.1 on 2025-08-26. It is a **Live2D** (2D) avatar with hands-free voice and interruption, visual perception (camera, screen recording, screenshots), "AI proactive speaking", backend emotion-to-expression mapping, and a pluggable Agent interface. — [GitHub](https://github.com/Open-LLM-VTuber/Open-LLM-VTuber)
- **AIRI (moeru-ai/airi)**: 51,815 stars, MIT, pushed 2026-11-26, v0.15.5 released 2026-11-14.
  - Web, desktop ("Tamagotchi") and mobile ("Pocket") stages.
  - VRM and Live2D support with model control and animations.
  - Built on WebGPU, WebAudio, Workers and WASM.
  - DevLog of 2026-03-14 on "VRM stage lifecycle, cache, and observability".
  - An MCP launcher project.

  — [GitHub](https://github.com/moeru-ai/airi)
- **Amica (semperai/amica)**: 1,627 stars, MIT. It started as a fork of pixiv ChatVRM and uses `@pixiv/three-vrm`, with voice chat, "vision" and an "emotion engine". The last tagged app release is app-v0.2.1 (2023-12-23); the November 2026 commits are CI-only ("ci: restore"). — [GitHub](https://github.com/semperai/amica)
- **pixiv ChatVRM**: archived, last push 2025-05-27. — [GitHub](https://github.com/pixiv/ChatVRM)
- **pixiv three-vrm**: 2,308 stars, MIT; `@pixiv/three-vrm` 3.6.0 and `@pixiv/three-vrm-animation` 3.6.0 (VRMA clips) published 2026-11-24. — [GitHub](https://github.com/pixiv/three-vrm); [npm](https://npmjs.com/package/@pixiv/three-vrm)
- The VRM 1.0 humanoid spec makes hips, spine, head, left/right upper leg, lower leg and foot, and upper arm, lower arm and hand **Required** bones. — [vrm-specification humanoid.md](https://github.com/vrm-c/vrm-specification/blob/master/specification/VRMC_vrm-1.0/humanoid.md). Third-party guides say non-human characters must be mapped onto humanoid bone names. — [robotics-mcp VRM workflow doc (third-party)](https://glama.ai/mcp/servers/@sandraschi/robotics-mcp/blob/cf678c869b3f6911eb2d79feafab0b693832fb3a/docs/BLENDER_VRM_WORKFLOW_ROBOTICS.md)
- **met4citizen TalkingHead**: 1,711 stars, MIT, v1.8.2 released 2026-10-25.
  - Full-body GLB avatars with Mixamo FBX animations; "The avatar must have a Mixamo-compatible rig and ARKit and Oculus viseme blend shapes."
  - Moods (neutral, happy, angry, sad, fear, disgust, love, sleep).
  - A demo of "how AI can control the avatar's movements" with LLM function calling.
  - Companion projects: HeadTTS (in-browser Kokoro TTS with viseme IDs and timestamps via WebGPU), HeadAudio (audio-driven real-time viseme detection in an AudioWorklet) and MotionEngine (a "semantic control layer tailored for LLM-driven execution").

  — [GitHub](https://github.com/met4citizen/TalkingHead)
- **Liteforms Web** (see section 1) is the newest entrant (April 2026, MIT). It handles VRM expressions, morph-target mouth shapes, lip sync and tail physics, and has Looking Glass output built in. — [GitHub](https://github.com/Looking-Glass/liteforms-web)
- **Meshy rigging for the tiger.** Meshy's API docs say rigging "works well with standard humanoid (bipedal) characters... and with four-legged animals". Set `animation_type: quadruped`. Quadruped rigs get only basic walking and running clips. Requirements: the face must point toward +Z, the mesh must be textured, at most 380,000 triangles, GLB input; FBX and GLB come out. — [Meshy rigging docs](https://docs.meshy.ai/en/api/rigging-and-animation). The Meshy MCP README still describes auto-rigging as "for humanoid characters" (v0.6.13, 2026-11-23), which conflicts with the API docs. — [meshy-mcp-server](https://github.com/meshy-dev/meshy-mcp-server)

### Inferences
- For the **child**: a three-vrm or TalkingHead-style pipeline is a real shortcut if the model is humanoid-rigged. Meshy's humanoid rig plus Mixamo-style clips gets the body. Facial expressions and visemes need blend shapes, which Meshy-generated meshes probably lack (not verified), so expect Blender work. An alternative is a deliberately simple cartoon face: texture-swapped or procedural eyes and mouth, which suits a comic-strip look.
- For the **tiger**: a quadruped VRM is out of spec. Options:
  - a Meshy `quadruped` rig with its walk/run clips, plus procedural animation in three.js for idle breathing, head look-at, tail, ears and blinks;
  - if the tiger is drawn upright like a comic-strip cat, a humanoid rig plus a tail bone, which Liteforms' tail-physics work suggests is tolerated.
- What carries over from these frameworks regardless of skeleton: the conversation loop, TTS/STT plumbing, lip-sync timing (HeadAudio and Liteforms `lipSync.ts` drive mouth weights from audio), expression/mood enums driven by LLM tool calls, and idle/proactive-speech timers.
- None of the 3D frameworks has a ready "two characters talking to each other" mode. Multi-character turn-taking is new code (no example was found).

### Gaps
- Not verified: whether AIRI's VRM stage tolerates non-humanoid rigs, whether Amica still builds, or whether AIRI's or Amica's vision features accept a live webcam stream versus snapshots.
- No 2025-2026 open project with non-humanoid AI characters on three.js was found.

## 3. Commercial "hologram companion" devices (interaction-design ideas only)

### Takeaway
The 2026 devices converge on a camera plus far-field mic, an always-animated idle character, reminders and remarks prompted by what the camera sees, and visible privacy affordances (mic mute, physical camera shutter). There is little public detail on gaze or lip sync, and no full product reviews were found.

### Cited Findings
- **Razer Project AVA** (CES, January 2026): a desk cylinder showing a 5.5-inch animated hologram, with an HD camera, ambient light sensor, dual far-field mics and down-firing speaker, driven over USB-C from the PC.
  - Companions "can remind you of upcoming events, respond to questions or even comment on your outfit using Razer's built-in camera".
  - In the demo the characters "talk, dance and sway in their little bottles", an idle-motion cue.
  - Mic mute exists, and a physical camera shutter is planned for retail.
  - Responses came from xAI Grok, with other models promised.

  — [Engadget, 2026-01-08](https://www.engadget.com/gaming/pc/razer-put-a-waifu-in-a-bottle-at-ces-2026-205315908.html). Razer's own post says AVA "uses human-like vision and audio sensing to demonstrate full contextual awareness" and "reviews what it can see in real time", with reservations open "with the intention to ship later in 2026". — [Razer blog, 2026-01-07](https://www.razer.com/blog/meet-project-ava-at-ces-2026/). A Tom's Guide summary mentions $20 reservations (search snippet only). — [Tom's Guide](https://www.tomsguide.com/ai/ai-image-video/razers-project-ava-might-change-my-mind-about-ai-companions-heres-why)
- Press reaction flagged the camera ("Razer's AI can now watch you") and wellbeing concerns. — [Gizmodo](https://gizmodo.com/razer-made-its-ai-gaming-assistant-into-a-waifu-hologram-2000705679); [AOL/BGR](https://www.aol.com/articles/razer-revealed-ai-companion-leaving-181700330.html) (via search summary)
- **Gatebox**: the Gatebox Collection app v2.0.0 (released "September 14", reported as 2026 in the search summary) adds voice "talk mode" with avatars (premium), a "Living mode", and **VRMA** animation support. — [MoguraVR](https://www.moguravr.com/?p=372053) (search snippet; year not confirmed against the page)
- **Looking Glass Clawdia/Liteforms** marketing says "She's in the room. She's watching" and "answers when you speak", but gives no technical detail on camera awareness or idle behaviour. — [claw.glass](https://www.claw.glass/)
- Open-source analogues already ship "AI proactive speaking" and camera perception (Open-LLM-VTuber), plus Reflex/Behavior/Cognition layering so motion continues during LLM calls (gahyeon). — [Open-LLM-VTuber](https://github.com/Open-LLM-VTuber/Open-LLM-VTuber); [gahyeon](https://github.com/LEE-Kyungjae/gahyeon)

### Inferences
- Interaction checklist for the bookshelf pair, drawn from these products:
  1. continuous idle loops (sway, breathe, blink) independent of the LLM;
  2. cheap local perception (face present, approaching, waving) that triggers reflexes instantly, with LLM vision only for occasional "what's going on" remarks;
  3. rate-limited proactive comments (time-based plus event-based);
  4. a visible "camera on" or "asleep" state and an easy mute, mirroring AVA's shutter;
  5. two characters can banter with each other while idle, which hides LLM latency.

### Gaps
- Whether Project AVA actually shipped by late November 2026, and any review describing its gaze tracking, lip sync or latency: not found.
- No primary Gatebox 2026 hardware details were found.

## 4. MCP servers and agent tooling relevant as of November 2026

### Takeaway
For a browser build, the high-value tools are:
- a way for the agent to see and drive Chrome: Claude in Chrome / Claude Code `--chrome` (already installed), Chrome DevTools MCP, or Playwright MCP;
- the official Meshy MCP for assets, including quadruped rigging;
- optionally Blender MCP for repairing and exporting assets;
- three.js skills and llms.txt docs to curb API drift.

Godot MCP servers have multiplied in 2026 but sit on top of a display path Looking Glass doesn't support. No Looking Glass control MCP exists; the only Looking Glass agent artefacts are the docs MCP and the Liteforms OpenClaw skill.

### Cited Findings
**Seeing and driving the running page**
- **Chrome DevTools MCP** (`ChromeDevTools/chrome-devtools-mcp`): Apache-2.0, 59,470 stars, v1.14.0 released 2026-11-24.
  - Screenshots, console messages "with source-mapped stack traces", network analysis, and performance traces with insights.
  - Officially supports Chrome and Chrome for Testing only.
  - Collects usage statistics by default (opt out with `--no-usage-statistics`); performance tools may send trace URLs to the CrUX API (disable with `--no-performance-crux`).

  — [GitHub](https://github.com/ChromeDevTools/chrome-devtools-mcp)
- **Playwright MCP** (`microsoft/playwright-mcp`): Apache-2.0, 40,174 stars, v0.0.86 released 2026-11-18. It works on accessibility snapshots ("No vision models needed"); `--caps vision` adds pixel/vision capabilities, and `--extension` attaches to a running Chrome/Edge. The README says coding agents "increasingly favor CLI–based workflows exposed as SKILLs over MCP" for token efficiency and points to Playwright CLI. — [GitHub](https://github.com/microsoft/playwright-mcp)
- **Claude Code + Claude in Chrome** (`claude --chrome`): reads console errors and DOM state, saves screenshots to disk, records GIFs, and tests local apps such as `localhost:3000`. It works in Chrome, Edge and other Chromium browsers, needs extension v1.0.36+ and a direct Anthropic plan, and is unavailable when authenticated by API key. — [Claude Code docs: Chrome](https://code.claude.com/docs/en/chrome)

**3D asset generation, rigging and animation**
- **Meshy MCP (official)** `meshy-dev/meshy-mcp-server`: MIT, 97 stars, created 2026-04-03, v0.6.13 released 2026-11-23.
  - 29 tools covering text/image/multi-image to 3D, `meshy_rig`, `meshy_animate` (one preset, up to 10 clips in one file, or a generated motion), `meshy_text_to_motion`, `meshy_list_animations`, remesh, retexture and convert.
  - Smart Topology models with a target polycount (meshy-t2.5: 100–30,000 faces).
  - A hosted variant, an upload flow for local GLB/FBX/OBJ files, and `request_id` idempotency.

  — [GitHub](https://github.com/meshy-dev/meshy-mcp-server). Quadruped rigging is in the API (see section 2). — [Meshy docs](https://docs.meshy.ai/en/api/rigging-and-animation)
- **Blender MCP**, now `ahujasid/mcp-for-blender` (PyPI `mcp-for-blender`, formerly `blender-mcp`): MIT, 35,895 stars, pushed 2026-11-26; "not made by Blender". Nine tools:
  - `execute_blender_code`: the AI writes Blender Python for "modelling, layout, materials, animation, rigging and retopology".
  - `look`: viewport, camera, multi-angle sheets, animation frame strips, wireframe/x-ray, renders, "so the AI checks its own work".
  - `get_scene_info`.
  - `generate_3d`: Tripo, Hunyuan3D, Hyper3D Rodin or Meshy. With your own Meshy key you can ask for "A-pose" or "T-pose" ready to rig.
  - `generate_gaussian_world`: World Labs, Blender 5.3+.
  - `search_assets` / `import_asset`: Poly Haven CC0; Sketchfab; Poly Pizza, about 69% CC-BY needing attribution.
  - Telemetry controls.

  There is also a one-line installer that configures Claude Code and others, and a paid "Premium" tier that removes the need for your own generator keys. There is **no dedicated auto-rig tool**; rigging is done in Python. — [GitHub README](https://github.com/ahujasid/mcp-for-blender)
- An "official Anthropic Blender connector" launched 2026-04-28 is claimed by one blog only; **unverified**. — [lushbinary](https://lushbinary.com/blog/claude-blender-mcp-connector-3d-modeling-guide/)
- **Tripo**: `Tripo-Developer/tripo-mcp`, "Official MCP server for Tripo" (MIT, 236 stars), was last pushed **2025-04-14**, is alpha, and requires the Tripo Blender add-on. Third-party Tripo MCPs (for example a Claude-to-Godot one) expose rig and animate tools; their status was not verified. — [GitHub](https://github.com/Tripo-Developer/tripo-mcp); [Glama listing](https://glama.ai/mcp/servers/Beldangi-fax-Machine/TRIPO-MCP-CLAUDE-GODOT)

**three.js-specific**
- three.js r187 was released 2026-10-30, r186 on 2026-09-24. The repo ships `llms.txt` and `docs/llms.txt`. — [three.js releases](https://github.com/mrdoob/three.js/releases); [repo](https://github.com/mrdoob/three.js)
- `CloudAI-X/threejs-skills` (Claude Code / agent skills): MIT, 4,452 stars, created 2026-01-19, pushed 2026-10-19. — [GitHub](https://github.com/CloudAI-X/threejs-skills)
- Threejs Resources runs a free, read-only, beta MCP with version-checked guides, a GLSL-to-TSL converter and templates. — [threejsresources.com/mcp](https://threejsresources.com/mcp) (via search summary)
- A GamesByAI guide (2026-10-01) recommends:
  - pinning three r186 exactly and saving llms.txt / llms-full.txt into the repo;
  - an AGENTS.md naming the release, renderer and banned APIs (`outputEncoding`, `Clock`, `RGBELoader`);
  - Playwright tests with WebGL and `renderer.info` budgets behind `?test=1`.

  It warns that community skill packs "go stale". — [GamesByAI](https://gamesbyai.win/guides/threejs-with-ai-agents/)

**Godot**
- `Coding-Solo/godot-mcp`: MIT, 6,776 stars, last push 2026-04-16 (launch editor, run project, capture debug output). — [GitHub](https://github.com/Coding-Solo/godot-mcp)
- `hi-godot/godot-ai`: MIT, 3,714 stars, created 2026-04-12, pushed 2026-11-26, "Production-grade MCP server"; a listing claims about 43 tools and 120+ operations. — [GitHub](https://github.com/hi-godot/godot-ai)
- `youichi-uda/godot-mcp-pro` (649 stars, "162 MCP tools"; the listing says the server component is in a paid package), `Erodenn/godot-mcp-runtime` (MIT, 103 stars; headless edits plus runtime screenshots and input simulation, no plugin), and `yanhuifair/Godot-MCP` (AGPL-3.0). — [GitHub](https://github.com/youichi-uda/godot-mcp-pro); [GitHub](https://github.com/Erodenn/godot-mcp-runtime); [mcpservers listing](https://mcpservers.org/servers/youichi-uda/godot-mcp-pro)

**Unity**
- `CoplayDev/unity-mcp` (MCP for Unity): MIT, 16,209 stars, pushed 2026-11-17. `IvanMurzak/Unity-MCP`: Apache-2.0, 4,704 stars, pushed 2026-11-24. — [GitHub](https://github.com/CoplayDev/unity-mcp); [GitHub](https://github.com/IvanMurzak/Unity-MCP)
- Unity AI Beta 2026 (announced 2026-01-12) has Ask/Agent modes, vision analysis, asset generation and metered "AI Points", and requires Unity **6.3+**. The post does not state any official MCP for external agents. — [Unity Discussions](https://discussions.unity.com/t/unity-ai-beta-2026-is-here/1703625)

**Home and room context**
- The Home Assistant **official** "Model Context Protocol" server integration, introduced in HA 2025.2:
  - OAuth 2.0 with PKCE.
  - A "Device control" tool set limited to entities exposed to voice assistants, and an admin-only "Home Assistant" set (entities, logs, history).
  - Supports tools and prompts only; no sampling or notifications.

  — [HA docs](https://www.home-assistant.io/integrations/mcp_server/). Community alternatives: `homeassistant-ai/ha-mcp` (MIT, 8,133 stars, pushed 2026-11-26) and `voska/hass-mcp` (MIT, 353 stars). — [GitHub](https://github.com/homeassistant-ai/ha-mcp); [GitHub](https://github.com/voska/hass-mcp)

**Looking Glass-specific and other**
- No Looking Glass control MCP server was found. The org's 2026 activity is `Bridge-Python-SDK` (MIT, pushed 2026-10-22), `bridge.js` (MIT, pushed 2026-05-28), the WebXR library and liteforms-web, plus the OpenClaw skill noted in section 1. — [Looking-Glass GitHub org](https://github.com/Looking-Glass)
- `@mediapipe/tasks-vision` 1.2.3, published 2026-11-11, covers in-browser camera perception (face and hand landmarks). — [npm](https://npmjs.com/package/@mediapipe/tasks-vision)
- Anthropic reportedly opened a public beta of "Skills over MCP" in Claude and Claude Code on 2026-11-26. Single secondary source; **unverified**. — [Dataconomy](https://dataconomy.com/2026/11/26/anthropic-adds-skills-over-mcp-to-claude-and-claude-code/)

### Inferences
- The browser loop needs almost no new tooling. The owner already has Claude in Chrome, Meshy MCP and the Looking Glass docs MCP; Chrome DevTools MCP adds performance traces and source-mapped errors if needed.
- Agent screenshots will show the main-page canvas, so set `inlineView` to the centred view or quilt. They will not show the pop-up window on the Go itself.
- Blender MCP is most useful as an asset-repair step between Meshy and the browser: scale, origin, decimation, adding shape keys for mouths and eyes, tail bones, GLB export with Draco/KTX2. It is not a runtime.
- Godot's MCP ecosystem is now rich, but a Looking Glass Godot build would depend on a 2021 community plugin or custom Bridge-SDK quilt work. That is a heavier route than the web for this display.

### Gaps
- No three.js MCP server with significant adoption that edits a live scene, as opposed to serving docs, was confirmed.
- Not checked: whether Chrome DevTools MCP's screenshot captures the WebXR pop-up window.
- No mature, maintained Looking Glass MCP or skill beyond Liteforms' OpenClaw skill was found.

## 5. Evidence about agent-authored real-time 3D in the browser

### Takeaway
By 2026, browser three.js was the de facto target for AI-coded 3D. The flagship jam requires at least 90% AI-written code and recommends three.js, and a catalogue counts 131 three.js games crediting Claude Code. Practitioners say the reason is that the whole project is plain text the agent can run and inspect in a browser. Unity's editor-centric, serialized scenes are cited as opaque. The known weak spots are API version drift, silent visual bugs that need screenshots, asset and compression pipelines, and rigging and animation.

### Cited Findings
- Cursor Vibe Jam 2026 (1 April–1 May 2026, organised by Pieter Levels; sponsors include Cursor and Tripo AI) required "at least 90% of the code" to be AI-written and recommended three.js; any engine was allowed. — [vibej.am/2026](https://vibej.am/2026/) (via search summary); [SummerEngine guide](https://www.summerengine.com/blog/cursor-vibe-jam-2026-guide.md)
- A capybara delivery game won $25k at Vibe Jam 2026. Its creator says it was built in about two weeks with Claude Code (Opus 4.7) on three.js, with models from Tripo3D, textures from GPT/Grok image models, and audio from Suno and ElevenLabs. Self-reported, plus press. — [Medium (creator)](https://leocoout.medium.com/how-i-made-25k-in-15-days-with-a-game-built-entirely-by-claude-code-94b3b817f0ce); [Mac Observer](https://www.macobserver.com/news/ios-developer-wins-25000-after-building-entire-game-with-claude-code-in-two-weeks/)
- The GamesByAI catalogue (as of 2026-10-01) lists 322 three.js games: Claude Code is credited on 131 (41%), Cursor 76 (24%), Codex 67 (21%). Four three.js releases shipped in 2026 up to r186. — [GamesByAI](https://gamesbyai.win/guides/threejs-with-ai-agents/)
- Curated list of AI-built games, tagged by engine (three.js, Phaser, Godot): [lappemic/awesome-ai-built-games](https://github.com/lappemic/awesome-ai-built-games)
- Practitioner arguments (not benchmarks):
  - three.js is "plain JavaScript with no editor, so the agent can write the game, run it, and check it in a browser"; the main risk is that models "still suggest APIs that were removed years ago". — [GamesByAI](https://gamesbyai.win/guides/threejs-with-ai-agents/)
  - A survey says agents work best with text-based engines and web frameworks. Unity is weaker because binary or GUI-driven assets and editor workflows are opaque, so Claude is best used there for scripting rather than end-to-end building. — [Medium survey](https://chierhu.medium.com/claude-code-for-game-development-7a88fcd19992)
  - gahyeon moved its character renderer from Unreal to three.js. — [gahyeon](https://github.com/LEE-Kyungjae/gahyeon)
- Weak spots documented by GamesByAI:
  - silent failures, such as a wrong texture colour space with no console error;
  - headless machines may lack WebGL, and canvas reads can come back black;
  - screenshots are needed for problems numbers can't show (for example camera clipping);
  - draw-call budgets vary by hardware;
  - compressed glTF needs matching decoders, "which agents often miss";
  - glTF Transform 4.5.1 caps textures at 2048 px by default.

  — [GamesByAI](https://gamesbyai.win/guides/threejs-with-ai-agents/)
- Animation and asset weak spots in the tooling itself:
  - VRM is humanoid-only (section 2).
  - TalkingHead needs a Mixamo rig plus ARKit/Oculus blend shapes.
  - Meshy quadrupeds get only walk and run clips.
  - Mixamo animations can't be redistributed, so projects ship without them.

  — [TalkingHead](https://github.com/met4citizen/TalkingHead); [Meshy docs](https://docs.meshy.ai/en/api/rigging-and-animation); [kyoko README](https://github.com/marukun712/kyoko)

### Inferences
- For this project, the browser's advantages line up with the pain points of the Unity attempt:
  - no version lock (Liteforms uses three r184 with a 2024 polyfill);
  - no embedded render-pipeline packages;
  - no separate preview app, because the agent sees the inline view in Chrome;
  - no scene serialization, because the scene is code;
  - easy model swaps (GLB loaded at runtime).
- Visual judgement remains the main loop risk. Agent screenshots of a single view don't reveal depth or parallax quality on the Go, so a human eyeball check on the device is still needed. A side-by-side quilt screenshot gives the agent some parallax signal.

### Gaps
- No controlled comparison (time or tokens) of Unity versus three.js agent workflows was found; the evidence is practitioner opinion and adoption counts.
- No Hacker News or Reddit threads specifically on agent-driven Unity versus web were retrieved.

## 6. Anthropic API and Agent SDK features useful for a "character brain" (plus where a fast provider such as Cerebras fits)

### Takeaway
Claude's official docs cover the pieces a character brain needs:
- **vision** for camera frames, with a published token formula, so downsized frames are cheap;
- **tool use / structured outputs** with `strict: true` so the model emits validated animation commands such as `{character, emotion, gesture, line}`;
- **prompt caching** to keep a long persona and world prompt cheap across frequent calls;
- a client-side **memory tool** for long-term facts about the household;
- **streaming** to start TTS early;
- the **Agent SDK** if the brain should run as a Claude Code-style agent with MCP and hooks.

A very fast OpenAI-compatible provider (Cerebras, Groq) fits as the low-latency "mouth" for quick banter and reflex lines, while Claude does the vision-heavy and reflective turns. Liteforms and AIRI already have Cerebras presets.

### Cited Findings
**Claude API (official docs)**
- **Vision.** Supported formats are JPEG, PNG, GIF and WebP; GIF animations are reduced to the first frame.
  - Limits: up to 600 images per API request (100 for 200k-context models), 8000×8000 px max, and a stricter per-image limit when a request holds more than 20 images.
  - Cost: an image costs ⌈width/28⌉ × ⌈height/28⌉ visual tokens. The high-resolution tier (Claude 4.7 and later) allows a 2,576 px long edge and 4,784 tokens; the standard tier allows 1,568. For example, 1000×1000 px is 1,296 tokens.
  - Stated limitations: Claude "cannot be used to name people in images"; localisation is approximate; counts are approximate; images under 200 px or low quality may be misread.

  — [Vision docs](https://platform.claude.com/docs/en/build-with-claude/vision)
- **Structured outputs and strict tools.** Response format is constrained via `output_config.format`, and tool inputs are guaranteed schema-valid with `strict: true` on the tool definition. — [Structured outputs](https://platform.claude.com/docs/en/build-with-claude/structured-outputs); [Tool use overview](https://platform.claude.com/docs/en/agents-and-tools/tool-use/overview)
- **Prompt caching.**
  - The default cache lifetime is 5 minutes, "refreshed for no additional cost each time the cached content is used"; a 1-hour TTL is optional.
  - Writes cost 1.25× (5-minute) or 2× (1-hour) base input; reads cost 0.1× base by default (lower on some newer models).
  - Prefix order is tools → system → messages, and changes invalidate that level and everything after. Adding or removing images affects only the messages cache.
  - Minimum cacheable length is 512–4,096 tokens depending on model; up to 4 breakpoints.

  — [Prompt caching docs](https://platform.claude.com/docs/en/build-with-claude/prompt-caching)
- **Memory tool** (`memory_20250818`). It "operates client-side: Claude requests file operations, and your application runs them" under a `/memories` directory, with the commands view, create, str_replace, insert, delete and rename. Python and TypeScript ship `BetaLocalFilesystemMemoryTool`. It pairs with compaction and context editing for long sessions, it is available on all Claude 4+ models, and path-traversal protection is your responsibility. — [Memory tool docs](https://platform.claude.com/docs/en/agents-and-tools/tool-use/memory-tool)
- **Claude Agent SDK.** It "gives you the same tools, agent loop, and context management that power Claude Code, programmable in Python and TypeScript": built-in tools, hooks, subagents, MCP, permissions, sessions (resume and fork), and skills/memory loaded from `.claude/`. Third-party products may not offer claude.ai login; use API keys. — [Agent SDK overview](https://code.claude.com/docs/en/agent-sdk/overview)
- Other relevant official features: streaming ([docs](https://platform.claude.com/docs/en/build-with-claude/streaming)); server-side compaction for long conversations ([docs](https://platform.claude.com/docs/en/build-with-claude/compaction)); and a "fast mode" offering higher output tokens per second at premium pricing on some models ([docs](https://platform.claude.com/docs/en/build-with-claude/fast-mode)). Check the current model and price tables in the [models overview](https://platform.claude.com/docs/en/about-claude/models/overview) rather than relying on these notes.

**Fast providers (Cerebras, Groq) next to Claude**
- Tavus put Cerebras inference (Llama 3.1-8B) into its real-time conversational video "digital twin" pipeline and reported LLM time-to-first-token falling from 300 ms to 100 ms. The same page also quotes a 440 ms TTFT figure, which is internally inconsistent. — [Cerebras blog, 2025-01-07](https://cerebras.ai/blog/building-real-time-digital-twin-with-cerebras-at-tavus)
- Cerebras has LiveKit voice-agent integrations and cookbooks, including a realtime voice-translation agent (about 80–150 ms LLM latency per the cookbook summary), and says it offers no speech-to-text, so STT must be paired from elsewhere. — [LiveKit docs: Cerebras](https://docs.livekit.io/agents/integrations/cerebras.md); [Cerebras cookbook](https://inference-docs.cerebras.ai/cookbook/agents/realtime-voice-translation.md) (seen via search summary). A third-party guide claims sub-500 ms end-to-end with Cerebras plus STT/TTS. — [VideoSDK](https://www.videosdk.live/developer-hub/llm/cerebras-voice-agent). A July 2026 Hugging Face × Cerebras real-time voice stack was seen only via a secondary review. — [GoPenAI review](https://blog.gopenai.com/zero-latency-voice-agents-a-review-of-hugging-face-cerebras-gemma-4-3b23b0f74dde)
- Framework support for OpenAI-compatible fast endpoints, checked in source:
  - **Liteforms Web**: `lib/llm/config.ts` has presets for `cerebras: "https://api.cerebras.ai/v1"` and `groq: "https://api.groq.com/openai/v1"` (both "openai-compatible") next to `anthropic` (native). — [liteforms-web](https://github.com/Looking-Glass/liteforms-web/blob/main/lib/llm/config.ts)
  - **AIRI**: a dedicated `cerebras-ai` provider (default base URL `https://api.cerebras.ai/v1/`, chat task) in `packages/provider-inference`; Groq is also listed. — [AIRI source](https://github.com/moeru-ai/airi/blob/main/packages/provider-inference/src/providers/cloud/cerebras-ai/index.ts)
  - **Amica**: a configurable `openai_url` that it calls at `${url}/v1/chat/completions`, plus a separate `vision_openai_url`. — [Amica openAiChat.ts](https://github.com/semperai/amica/blob/master/src/features/chat/openAiChat.ts)
  - **Open-LLM-VTuber**: an `openai_compatible_llm` backend and a Groq Whisper ASR module. — [Open-LLM-VTuber source](https://github.com/Open-LLM-VTuber/Open-LLM-VTuber)
  - **three-assistant-glass**: custom LLMs (OpenAI, Anthropic, Groq) via Vapi. — [GitHub](https://github.com/Maclean-D/three-assistant-glass)

### Inferences
- Suggested split:
  - in-browser MediaPipe for reflexes (face or hand present, gaze target), at zero API cost and near-zero latency;
  - a fast OpenAI-compatible model for frequent short in-character lines and inter-character banter;
  - Claude, with a small downsampled frame, strict tool output and a cached persona prompt, for periodic scene understanding, longer remarks and memory writes.

  This mirrors gahyeon's Reflex/Behavior/Cognition layering.
- Keep the persona/world prompt stable and first so it caches, and put the camera frame and the latest events last. At about 512×384 px a frame costs roughly 19×14 ≈ 266 visual tokens by the documented formula.
- Since the browser holds the API key in Liteforms-style apps (browser-local storage), a tiny local proxy (Node, or Agent SDK hooks) is the safer place for keys if the page will ever be served beyond localhost.

### Gaps
- Not verified: Cerebras model, vision and pricing details (covered by another researcher), and actual end-to-end latency of any open companion framework on Cerebras.
- No published 2025-2026 example was found of a Looking Glass character specifically running on Cerebras or Groq.

## 7. Overall verdict: Unity vs browser three.js vs Godot vs Blender for an agent-driven workflow (late 2026)

### Takeaway
**Browser three.js (Vite or Next.js) plus `@lookingglass/webxr` plus Looking Glass Bridge in Chrome on the Mac minimises human effort for this project.** Ideally start from or borrow from Looking Glass's own MIT Liteforms Web, use Meshy MCP for models and rigs, use Claude in Chrome / Chrome DevTools MCP for the agent's eyes, and use Blender MCP only for asset fixes. Unity remains workable via MCP for Unity but carries the editor, plugin-alpha and version-lock overhead the owner already hit. Godot has strong new MCPs but no maintained Looking Glass path. Blender is an authoring tool, not a reactive runtime.

### Cited Findings
- Looking Glass's own 2026 AI-character product is a browser app (Next.js + three.js + three-vrm + WebXR) and supports Anthropic and Cerebras. — [Liteforms docs](https://lfdocs.lookingglassfactory.com/software/liteforms-tm); [liteforms-web](https://github.com/Looking-Glass/liteforms-web)
- The WebXR route needs only `npm install @lookingglass/webxr` plus a short config snippet, with Bridge installed. It supports Chrome and Firefox but not Safari. Remaining manual steps are clicking "View in XR", dragging the pop-up onto the Go, and double-clicking, in windowed (not fullscreen) Chrome on macOS. — [LG WebXR docs](https://lfdocs.lookingglassfactory.com/software/creator-tools/webxr)
- The Unity path: Looking Glass Unity Plugin 4.0-alpha with embedded render-pipeline folders and a separate preview app ([LG docs](https://lfdocs.lookingglassfactory.com/software/index/unity-plugin-4.0-alpha)); Unity AI Beta requires 6.3+ ([Unity](https://discussions.unity.com/t/unity-ai-beta-2026-is-here/1703625)); practitioners describe Unity's editor and serialized assets as opaque to text agents ([Medium survey](https://chierhu.medium.com/claude-code-for-game-development-7a88fcd19992)).
- The Godot path: the only Looking Glass plugin is a community one, last pushed 2021 ([GodotHoloPlay](https://github.com/CaptainProton42/GodotHoloPlay)), even though Godot MCP servers are active in 2026 ([godot-ai](https://github.com/hi-godot/godot-ai); [godot-mcp](https://github.com/Coding-Solo/godot-mcp)).
- The Blender path: Blender MCP gives strong agent control and visual self-checks for modelling, rigging and retopology via Python, plus multi-vendor generation. — [mcp-for-blender](https://github.com/ahujasid/mcp-for-blender)
- The ecosystem has momentum on the web: a three.js-recommended, at-least-90%-AI-code jam, and 131 Claude Code-credited three.js games. — [vibej.am](https://vibej.am/2026/); [GamesByAI](https://gamesbyai.win/guides/threejs-with-ai-agents/)

### Inferences
- **Residual hard parts, roughly in order of likely human effort:**
  1. **Character art direction and a consistent comic-strip look.** Generators (Meshy, Tripo, Hunyuan) produce realistic-leaning PBR meshes. A flat-ink style likely needs three.js toon shading (MeshToonMaterial, outlines) and possibly hand-made textures. Prompting for "cel-shaded / flat colour" is worth testing first.
  2. **Rigging and animating the tiger.** VRM won't take a quadruped, and Meshy quadruped rigs ship only walk and run clips. Plan for procedural idle (breathing, tail, ears, head look-at, blink), or an upright humanoid rig with a tail bone if the design allows.
  3. **Faces.** Expressions and lip sync need blend shapes or a 2D-texture face. Generated meshes likely need a Blender pass (Blender MCP can do it) or a stylised swappable-texture face.
  4. **The physical display loop.** The WebXR pop-up drag and double-click is a human step. Confirm on-device that depth and framing (`targetDiam`, `depthiness`, `fovy`) read well, because agent screenshots of the inline view don't capture perceived depth. Bridge and Go Desktop Mode must be running.
  5. **Library staleness risk.** `@lookingglass/webxr` hasn't had an npm release since July 2024. It works with three r184 in Liteforms, but pin three to a known-good version.
  6. **Perception and privacy.** Run MediaPipe locally and send occasional downsampled frames to the LLM. Claude will not name people, so recognising family members needs a different mechanism, such as local face matching or simply asking. Add a visible camera/asleep state, as Razer's shutter does.
  7. **Two-character choreography** (turn-taking, looking at each other and at the viewer). No framework provides this ready-made.
- **Recommended stack:**
  - Vite (or Next.js if forking Liteforms) + three.js pinned + `@lookingglass/webxr` 0.6.0;
  - `@pixiv/three-vrm` for the child if a humanoid VRM is used, or plain GLTFLoader + AnimationMixer for both characters;
  - `@mediapipe/tasks-vision` for the camera;
  - a small server route holding the Claude and Cerebras keys;
  - Claude in Chrome or Chrome DevTools MCP for agent self-verification;
  - Meshy MCP for the models.

### Gaps
- No head-to-head measurement of build time or human effort across the four stacks exists; the verdict rests on vendor direction (Liteforms), community adoption and practitioner reports.
- Not verified on this exact hardware: whether Looking Glass Bridge plus WebXR on Apple Silicon Chrome hits a comfortable frame rate with two skinned characters. The Liteforms Electron release notes say macOS is untested, though the web version is documented for Go Desktop Mode.
