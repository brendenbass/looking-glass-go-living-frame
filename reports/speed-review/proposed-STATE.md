# Living frame: state now (drafted 3 Dec 2026, 15:09 EST)

Draft by the speed review, to replace the top of `NEXT-SESSION.md`; the rest moves unchanged to `notes/ARCHIVE-to-2026-12-03.md`. Keep this page under 4 KB: replace lines, do not append. Read `LESSONS.md` before work on the Go, clips, the live frame, Apple Home or the cat.

## Rules that must not be broken

- **Money.** `director/.env.local` holds the owner's real Cerebras key. Never open, read, print or copy it. Never run `npm run start:live` or `npm run bench` in `director/`. AI mode is switched on only by the owner, from Apple Home; builders and the orchestrator test it only against the fake model. Before and after any start, read `director/data/usage.json` (0 requests, $0 today so far). Caps: 300 requests and $0.25 a day.
- **Camera password.** `kiosk/camera.local.env` holds the G100's user name and password. Never open, read or print it. Checking it means counting lines only, for example `grep -c 'USERNAME:PASSWORD' kiosk/camera.local.env` (0 means filled in). Never write the credentials, or any part of them, anywhere.
- **Apple Home.** `homekit/.persist/` holds the pairing keys and the setup code. Never open it, never print a setup code, and do not run `./frame homekit` yourself (the owner runs it).
- **Processes.** Never kill by name. Stop only what you started. The owner's frame is stopped and started with `./frame stop` and `./frame start --detach`, and a restart is announced to the owner first.
- **The pointer.** Do not move the mouse pointer by script while the owner is at the Mac (a trial tonight fought their hand).
- **Privacy.** The owner's email and personal details never go to outside services.

## The Go now

- OpenGlass on the 64 GB card, `ssh -i ~/.ssh/living_frame_go lkg@lkg.local`.
- Player 0005 (`6235bd95…`) is permanent: repeat, finished clips, double-wide, screen switch, H.265.
- `media/`: the daily show, six double-wide H.265 clips `01-sleep` to `06-return`. `held/`: player backups, menu settings backups, install scripts, `show-next/`, `show-prev/`.
- Allowed without the owner: menu restart, power-off (the owner must then press the button). Anything permanent: owner's yes and password.

## The Mac now

- **Daily show:** LaunchAgent `com.livingframe.weather-daily`, 05:00, about 19 min (H.265). Kinds: clear, partly, cloudy, storm, rain; snow shows as cloudy. Logs: `weather-show/daily/logs/`. One render at a time.
- **Apple Home:** "Go Frame" tile switches the Go's screen; by hand `node homekit/src/goFrame/cli.ts status|off|on`.
- **Live frame (`./frame`):** stopped since 30 Nov; `./frame status` gives the truth.

## Open

- Waiting on the owner: reading the player's log (password).
- Snow unmeasured. Speed review (`PLAN-speed-review.md`) and splat research (`PLAN-splat-research.md`) running.
- Live-frame problems of 27-28 Nov are dormant: archive, "Open problems".

## How the work is done

Fable 5.2 plans, reviews and orchestrates; Opus 5.5 builds. Plan in the project first. Every builder leaves a `HANDOFF.md`; the orchestrator re-runs the tests before telling the owner. Offer fewer controls. Times from `date`.

## Where things are

Show: `weather-show/HANDOFF.md`, `weather-show/daily/HANDOFF.md`, `loops/README.md`. Player: `go-player/README.md`. Cat: `character-lab/entries/ember/HANDOFF.md`. Home: `homekit/go-frame/HANDOFF.md`.

## Newest (three at most)

- 3 Dec 14:35: old test clips deleted on the Go and the Mac (owner); older notes may name files that are gone.
- 3 Dec 14:22: first H.265 daily run pushed (hi 77, lo 64, cloudy).
- 3 Dec 13:18: player 0005 made permanent by the owner.
