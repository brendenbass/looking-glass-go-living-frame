# Living frame for the Looking Glass Go

A Looking Glass Go as a wireless holographic picture frame. A Mac films small 3D scenes every morning and sends them to the Go over Wi-Fi; the Go plays them on its own and is controlled from Apple Home.

This is a hobby project for one frame, built with Claude. It is shared as it is, for anyone who wants to learn from it or build on it. It is not a finished product, and it is not affiliated with Looking Glass Factory, OpenGlass, Apple or Meshy.

## What it does

- **Scenes** in three.js inside a bookshelf box, rendered from 66 views: a nativity, a ski village by day and night, a Christmas countdown, the day's temperatures and the chance of rain.
- **A daily show:** at 05:00 the Mac reads the forecast (Open-Meteo, no key), films what changed, copies it to the Go, checks every file and swaps it in.
- **A changed player** for the Go: finished H.265 clips, repeats, screen on and off, choosing a clip.
- **Apple Home, served by the Go itself:** screen on and off, and picking a scene by name.
- **A live cat** drawn in real time over the cable, the project's beginning.

## Where things are

| Folder | What |
|---|---|
| `living-frame/` | The page: the shelf, every scene, the live cat |
| `snow-globe/`, `loops/` | Tools that film scenes into clips |
| `weather-show/` | The programme and the daily job |
| `go-player/` | Patches for the OpenGlass player (GPL-3.0) |
| `homekit/` | Apple Home, on the Mac and on the Go |
| `tools/` | Put clips on the Go, look at stills, check the player |
| `kiosk/`, `director/`, `perception/`, `character-lab/` | The live cat: launcher, behaviour, senses, models |
| `.claude/skills/hologram-scene/` | What we learned about making scenes for the Go |
| `LESSONS.md`, `PLAN-*.md`, `HANDOFF*.md`, `reports/`, `research_notes/` | The working notes, mistakes included |

## Set it up on your own Go

Follow [SETUP.md](SETUP.md). In short: OpenGlass on a new card, an SSH key, your own calibration (`node tools/get-calibration.mjs`), your town, the changed player, then `node weather-show/film-scenes.mjs` and `node weather-show/daily/run.mjs`.

You need a Mac, Node 26, Google Chrome, ffmpeg and a Looking Glass Go. OpenGlass is unofficial, and fitting its card means opening the case, which may void the warranty.

Optional keys and passwords go in files git ignores (`director/.env.local`, `kiosk/camera.local.env`); examples are beside them.

## About the notes

Names, places, addresses, serial numbers and account details were replaced with examples, so New York, `192.168.1.20` and `LKG-E00000` are stand-ins. One reference picture was left out because it belongs to someone else.

## Licences

- The project's own work: MIT (`LICENSE`).
- `go-player/`: GPL-3.0, because it changes GPL-3.0 code (`go-player/LICENSE`).
- `.claude/skills/blender-*`: MIT, from [EL4CTEO/blender-skills](https://github.com/EL4CTEO/blender-skills) (text in `BLENDER-SKILLS.md`).
- The Droid Sans Bold typeface: Apache 2.0 (notice beside the font).
- The painted figures and houses were generated with Meshy from our own pictures and prompts.
