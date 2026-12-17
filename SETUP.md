# Set it up on your own Go

Written for a Mac with Apple silicon, which is the only computer this has run on. An Intel Mac should work but has not been tried. Windows and Linux will not work as they are: the daily job uses macOS's scheduler.

**What has been checked, and what has not.** A fresh download was installed, tested and used to film every scene. It has only ever run on one Go. The steps that open the case or change the Go for good were done once, by hand, on that Go.

## 1. Put OpenGlass on the Go

The Go's own software cannot take video over Wi-Fi, so this uses the community firmware [OpenGlass](https://github.com/megabitsenmzq/OpenGlass-Go-Builder) (version 1.1.1 here).

> It is unofficial. The card is inside the case, and opening the case may void the warranty. Do it at your own risk.

1. Flash the OpenGlass image to a **new** microSD card (64 GB was used). Keep the original card safe: putting it back undoes everything.
2. Follow OpenGlass's own instructions to fit the card. Start the Go from its wall adapter and join your Wi-Fi from its menu.
3. Switch **Auto Play** on in its settings.
4. **Change the published default passwords** of `lkg` and `root`. The system resets changes at a restart until its overlay is switched off; `PLAN-standalone-loops.md` explains the order.

## 2. Let the Mac reach the Go

```sh
ssh-keygen -t ed25519 -f ~/.ssh/living_frame_go -N ""
ssh-copy-id -i ~/.ssh/living_frame_go.pub lkg@lkg.local
ssh -i ~/.ssh/living_frame_go lkg@lkg.local 'echo it works'
```

## 3. Get the code ready

You need Node 26, Google Chrome and ffmpeg (`brew install node ffmpeg`).

```sh
git clone https://github.com/brendenbass/looking-glass-go-living-frame.git
cd looking-glass-go-living-frame
for p in living-frame character-lab director homekit perception; do (cd $p && npm ci); done
```

**Fetch your Go's calibration.** Every Go is different, and with another unit's numbers the picture has no depth:

```sh
node tools/get-calibration.mjs
```

**Set your town.** Round the coordinates to two decimals; `units` is `fahrenheit` or `celsius`:

```sh
cp weather-show/daily/location.example.json weather-show/daily/location.local.json
open -e weather-show/daily/location.local.json
```

git ignores both files, so they never leave your computer.

## 4. Put the changed player on the Go

The scenes are H.265 clips at twice the width, which need the patched player in `go-player/`.

```sh
brew install colima docker
colima start --cpu 4 --memory 3 --disk 20
./go-player/build.sh
node tools/go.mjs player try go-player/out/lkg-player
```

This is a trial: a restart of the Go brings its own player back. To keep it, see "Make it permanent" in `go-player/README.md`.

## 5. Film the scenes

Once, with the Mac on mains power. About ten minutes on an M-series MacBook Air.

```sh
node weather-show/film-scenes.mjs
```

## 6. Make the first show

```sh
node weather-show/daily/run.mjs --dry-run    # says what it would do; films and sends nothing
node weather-show/daily/run.mjs              # films today's numbers and puts the show on the Go
```

Happy with it? `bash weather-show/daily/install.sh` runs it every day at 05:00. The Mac must be awake or asleep on mains power, at home, with the Go on. `bash weather-show/daily/uninstall.sh` stops it.

## 7. Apple Home (optional)

The Go can be a tile in Apple Home: screen on and off, and scenes by name. Follow `homekit/go-frame/on-go/README.md`. Keep the setup code to yourself.

## Make it yours

- **Which views play, and in what order:** `weather-show/programme.json`.
- **The countdown:** `weather-show/countdown-dates.json`. Only the Christmas tree is built so far.
- **A new scene:** start with `.claude/skills/hologram-scene/SKILL.md`, the limits and mistakes we learned from.
- **See what is on the Go:** `node tools/go.mjs status`.

## If something is wrong

| What you see | Try |
|---|---|
| "this Go's calibration is missing" | step 3, with the Go switched on |
| The picture is flat, doubled or striped | `node tools/get-calibration.mjs`, then `node weather-show/film-scenes.mjs --again` |
| Clips flash, stutter or look squeezed | the Go restarted and its own player is back: step 4 |
| The 05:00 show did not change | `weather-show/daily/logs/` says why; most often the Mac slept on battery |
| ffmpeg is not found | `FFMPEG=/path/to/ffmpeg FFPROBE=/path/to/ffprobe` before the command |
