# Tools: quick looks and the Go toolbox

Two commands, run from the project folder. Both use the daily job's Go code
(`weather-show/daily/lib/go.mjs`) and follow `LESSONS.md`: copies under hidden `.part` names,
md5 checked on the Go, each sidecar named before its clip, files moved into or out of `media/` only
right before a menu restart, and no sudo but `systemctl restart lkg-menu.service`. Each command says
what it will do first, and says so when it stops the show (a menu restart: about 4 s).

## `look`: a still or a few seconds of any scene on the Go

```sh
node tools/look.mjs still                                   # frame 1000 of the show: the number turning
node tools/look.mjs still --at 352 --page "hi=88&lo=70&wx=storm"
node tools/look.mjs clip --from 480 --to 630                # 5 s of 02-wake
node tools/look.mjs still --no-script --no-cat --page "weather=1&wx=snow"   # any page settings
node tools/look.mjs still --no-script --no-cat --page "scene=nativity" --at 0  # a scene view (the nativity)
node tools/look.mjs clear                                   # the look off; the day's show as it was
```

- **The scene:** the show's script (`weather-show/show-timeline.json`) at a frame of its cycle, or
  frames `--from` to `--to - 1`, as the show's own take has them (a still at frame 1005 hashed the
  same as the 05:00 take's frame 1005). `--page` adds settings on top; `--no-cat` hides the cat;
  `--no-script` films the page settings alone (scene time from 0, the cat idle).
- **On the Go:** `media/00-look.mp4` with `{"finished": true, "repeat": N, "wide": 2}`: a finished
  double-wide H.265 clip (no B-frames, one reference frame), so the Go prepares nothing and plays it
  at once. A still is one picture held 2 s (`--hold-seconds`). `00-look` sorts before everything
  else in `media/`, so it plays first; N is chosen so it stays up about `--up` seconds (default 60:
  a still 30 x 2 s, 5 s of motion 12 x 5 s; the Go holds the last frame about 0.15 s at each
  repeat), then the rest of `media/` plays on, then the look again, until `clear`.
- **The 05:00 run takes a forgotten look off** (`CLEAR_LOOK` in `weather-show/daily/lib/config.mjs`).
- **Never beside a render:** refused while a loop maker or the daily job runs and between 04:45 and
  05:45, and it takes the render lock folder (`--render-lock`, else `$RENDER_LOCK`, else
  `loops/out/.render.lock`) for the render only.
- **Kept on the Mac** in `loops/out/looks/<name>/`: the clip, `<name>-centre.png` (the centre view,
  for the chat), the loop maker's report and `<name>-look.json` with the stages' seconds.
- It prints each stage's seconds, from the command until the player has the look open.
- **Measured on the Go, 4 Dec 2026, 10:41 and 10:44 EST** (with `--up 20`):

  | Stage | A still (frame 1000) | 5 s of 02-wake (frames 480 to 629) |
  |---|---|---|
  | render (page start, stepping, filming, encoding) | 4.6 s (0.8, 0.4, 0.5, 2.6) | 22.6 s (1.1, 0.3, 7.9, 12.7) |
  | make room on the Go | 0.5 s | 1.1 s |
  | copy | 0.9 s (2.7 MB) | 14.9 s (80 MB, 5.4 MB/s) |
  | md5, into `media/`, restart, until the look is open | 4.5 s (player up 3.8 s after the restart) | 4.7 s (3.7 s) |
  | **command to playing** | **10.5 s** | **43.5 s** |

  The 128 Mbit/s `--quick` clip drew 29.6 frames a second on the Go (`go.mjs playing`), the still
  29.1. `clear` took 3.6 s, the player back 3.0 s after the restart.
- The loop maker's new options behind it: `--at`, `--from`/`--to`, `--hold-seconds`, `--quick`
  (x265 and x264 preset `veryfast` instead of `slow`: about three times faster, bigger files, 1.5 dB
  under the show's quality on 02-wake; not yet frame-checked on the Go). `loops/README.md`.

## `go`: the set procedures on the Go

```sh
node tools/go.mjs status                       # read only
node tools/go.mjs playing --seconds 30         # read only: clip, frames drawn and decoded a second
node tools/go.mjs put 00b-rain.mp4 00c-snow.mp4   # each with its .json; into media/, one restart
node tools/go.mjs put a.mp4 --to held/trial    # into held/trial/ only, no restart
node tools/go.mjs aside --as show              # the day's show (every two-digit name) to held/aside-show/
node tools/go.mjs aside "00a-*" "00b-*" --as globe   # any set of files, with their sidecars
node tools/go.mjs back show                    # held/aside-show/ back into media/
node tools/go.mjs restart
node tools/go.mjs player try go-player/out/lkg-player     # memory layer only
node tools/go.mjs player back                  # the permanent build (or --from held/lkg-player.stock)
node tools/go.mjs framecheck a.mp4 b.mp4 --yes-the-show-stops
```

- `put` refuses the daily job's names in `media/` (every two-digit name, `01-*` to `99-*`: the cat
  show's 01 to 06 or the morning programme's 01 to about 20) and the look's (`00-look*`), and any
  name already there. Hand-made files go in as `00a-…`, `00b-…`. `--title` names them in Apple
  Home's list (below).
- `status` says whether `media/` is what the daily job last pushed (`state/last-pushed.json`),
  comparing clips **and sidecars** by name and size as the job does: the cat show's `0[1-6]-*`, or a
  programme's two-digit names. (Before 4 Dec it counted 6 clips against 12 recorded files and always
  said "NOT".)
- `aside` refuses a label already used; `back` refuses if a name is in `media/` again (for example
  the 05:00 job pushed a new show after the old one was set aside).
- **The village by day and night (4 Dec 2026, stage 2 of the morning programme)**: `status` adds a
  `village:` line when the Go holds both versions (`held/village/`): which one is in `media/` (by the
  sizes), what the 05:00 job armed for sunrise and sunset and whether each is still pending
  (`systemctl --user list-timers 'lf-village-*'`), a held lock, an owed restart and the switch log's
  last lines. `aside` and `back` take the switch's lock (`/run/user/1000/lf-village/lock.d`; they
  wait up to 2 min for a switch that is running, then refuse with nothing moved), so a switch never
  moves files while they do. A switch that fires while the village is set aside changes nothing;
  `back` then runs the job's `switch.sh now` before its one restart, so the version for the time goes
  in (the files set aside may hold the other one). Neither arms nor cancels a switch.
- `player try` checks the copy's md5 and that no library is missing, then confirms the running
  player's sha256. A restart of the Go brings back the installed build (`LESSONS.md`).
- `framecheck` needs the show **stopped**: a second decoder beside the playing show fails for lack
  of video memory. It copies the clips and the Mac's frame md5s (NV12) to `held/framecheck-<time>/`,
  asks for the Go's back button to be pressed, waits, decodes on the Go (GStreamer `checksumsink`,
  H.264 or H.265), restarts the menu so the show plays again, and removes the folder (`--keep` keeps
  it). It refuses to start without `--yes-the-show-stops`, and the Go-side script itself refuses
  while a player runs.
- Everything but `status` and `playing` is refused between 04:45 and 05:45 and while the daily job runs.

## Names in Apple Home's list: `--title`

The tile "Go Frame Direct" lists the Go's playlist, one entry per view (`PLAN-home-player.md`;
`homekit/go-frame/on-go/README.md`). The programme's views have fixed names; anything else is named
by its title, else by its file name tidied (`00d-nativity-deep`: "Nativity deep").

```sh
node tools/look.mjs still --at 700 --title "Countdown, deeper"     # the look's name in Home
node tools/go.mjs put 00c-mary-meshy.mp4 --title "Mary, Meshy"
node tools/go.mjs put 00e-globe-arrive.mp4 00e-globe-stay.mp4 00e-globe-leave.mp4 --title "Snow globe"
node tools/go.mjs put 00f-a.mp4 00g-b.mp4 --title "First" --title "Second"   # one per file, in order
```

- **One title per file**, kept in `held/names.json` on the Go:
  `{ "version": 1, "titles": { "<file name without .mp4>": "<title>" } }`. One `--title` names
  every file put (the clips of one view); several must be one per file, in their order.
- **Home shows letters, digits, spaces and apostrophes only** (a name starting and ending with a
  letter or digit, at most 40 characters): the helper turns anything else into a space, so
  "Mary, Meshy" shows as "Mary Meshy". The tools say so when a title will look different.
- **Taken out when the file leaves `media/`:** every `put`, `aside`, `back`, look and `clear` keeps
  only titles whose file is in `media/`. A file put without `--title` loses an old title (a new look
  is "Look" again). `aside` keeps its files' titles in `held/aside-<label>/.names.json` and `back`
  brings them home.
- **Never in the way:** it is written with `python3` on the Go (standard library). If that is
  missing or fails, the command goes on and says the titles were not written. The daily job's swap
  never reads or writes `names.json`; a look it clears loses its title at the next tool's write, and
  meanwhile the helper ignores titles of files that are not in `media/`.

## Tests

```sh
cd tools && node --test
```
