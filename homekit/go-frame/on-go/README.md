# Go Frame Direct: the Apple Home tile served by the Go itself

The same helper as the Mac's "Go Frame" tile, but running on the Looking Glass Go, so the tile works whenever the Go is on, with the Mac asleep or away. It is called **Go Frame Direct**, so it is not confused with the Mac's tile. Plan: `PLAN-go-frame-on-the-go.md`.

All commands run in Terminal on the Mac, from the `holographic-frame` folder.

## Pair it (once)

1. `bash homekit/go-frame/on-go/show-code.sh`
   It shows a setup code and the steps. Keep the code to yourself.
2. Home app: **+**, **Add Accessory**, **More options...**, choose **Go Frame Direct** (a TV), **Add Anyway**, type the code, pick a room, **Done**.

## Try it

- **Tap Go Frame Direct off:** the glass goes dark within about a second. **Tap it on:** the show comes back.
- **With the Mac asleep:** close the lid, wait a few minutes, tap off and on from the iPhone. It should still work. (The Mac's "Go Frame" tile says "No Response" while the Mac sleeps; that is expected.)
- Both tiles switch the same screen, so each shows what the other did within 30 s.

## The player in Home (once the Go's player writes `lkg-playing`)

Plan: `PLAN-home-player.md`. It needs the player build with patch 0006; with an older player the
tile is as before: on and off, and one input, now called **Play all**.

- **The list:** press and hold the tile, then the input list. **Play all** first, then one entry per
  view, in the order the Go plays them: the hand-put looks (`00…`), Temperatures, Rain chance,
  Countdown, Village, Nativity. A look's name comes from `--title` (`tools/README.md`), else from its
  file name.
- **The tick** is on what plays now and moves as the show goes on. While the projector rises or
  sinks, it is already on the view that comes next.
- **Tap a view:** it starts at once and stays: it arrives, then its staying part repeats, until
  another is chosen. **Play all** goes back to the round, from there. A view tapped with the
  screen off turns the screen on about a second later; Play all never does.
- **Scenes and automations** that switch the TV and choose an input at once: the switch decides
  the screen (an "off" with an input stays dark; an "on" lights it), and the input is still chosen.
- **The remote** (Control Center, Remote, choose Go Frame Direct): right and left go to the next
  and previous view (held); play/pause holds the picture and plays on.
- **The 05:00 run, and any restart of the menu, go back to Play all.**
- **When media/ changes** (the 05:00 run, a look put up or taken off), the list follows within
  about 10 s. A view that leaves is hidden, not removed, and comes back in its place.
- **Only some places reach the iPhone (17 Dec):** the places made on 15 Dec, and any place chosen
  in Home since. A new look takes the place of a test view that is set aside, so it shows at once.
  If none is free it gets a place the phone may never show: set a test view aside first
  (`node tools/go.mjs aside …`). `node homekit/src/goFrame/cli.ts list` marks each entry "yes"
  (the phone shows it) or "NOT SEEN".
- **By hand, without Home** (from the Mac, over ssh; the same code as the tile):
  `node homekit/src/goFrame/cli.ts list`, `play "Village"`, `all`, `next`, `previous`, `pause`,
  `resume`. On the Go itself, with `GO_FRAME_LINK=local` and the installed Node.
- **Where:** each view's number for Home is kept in
  `/var/lib/lkg/config/go-frame-home/go-frame-views.json` (beside the settings, not in `pairing/`;
  deleting it gives every view a new place in Home). The helper reads `media/` and
  `held/names.json` and writes only `/run/user/1000/lkg-play`.

## While it is a trial

- **A restart of the Go stops it** (Node sits in the Go's memory). Start it again, without pairing again:
  `bash homekit/go-frame/on-go/trial.sh node` then `bash homekit/go-frame/on-go/trial.sh start`
- **Is it running?** `bash homekit/go-frame/on-go/trial.sh status`
- **Stop it:** `bash homekit/go-frame/on-go/trial.sh stop`

## Make it permanent

`install-on-go.sh` gives the helper its own home on the Go's settings partition, `/var/lib/lkg/config/go-frame-home/`, carries the trial's pairing there (no new pairing), and puts Node and a service in the Go's permanent layer, so the helper starts at every power-on. Nothing of it stays on the data partition, so the Go's USB-disk / computer mode is not blocked. **Its root steps are untested**: read its header first.

1. **Send the kit:** `bash homekit/go-frame/on-go/push.sh` (the trial may keep running).
2. **Check, changing nothing:** `ssh -i ~/.ssh/living_frame_go lkg@lkg.local 'bash /home/lkg/data/go-frame-home/install-on-go.sh --check'`
   It should end with "every check passed" and list what the install would do, including "carry the trial's pairing across".
3. **Install:** `ssh -t -i ~/.ssh/living_frame_go lkg@lkg.local 'sudo bash /home/lkg/data/go-frame-home/install-on-go.sh'` (your password).
   It stops the trial helper itself; the tile says "No Response" until the restart. It ends with "done. Nothing started".
4. **Restart the Go.**
5. **Check, after about a minute:** `bash homekit/go-frame/on-go/trial.sh status` should say "installed helper (go-frame-home.service: active) running". Then tap **Go Frame Direct** off and on from the iPhone. If you use the Go's USB-disk / computer mode, it should switch as before.

## Go back to the trial

1. `ssh -t -i ~/.ssh/living_frame_go lkg@lkg.local 'sudo bash /home/lkg/data/go-frame-home/install-on-go.sh --remove'` (takes Node and the service out of the permanent layer)
2. Restart the Go.
3. `bash homekit/go-frame/on-go/trial.sh node`, then `bash homekit/go-frame/on-go/trial.sh start`. It uses the trial's own copy of the pairing, as long as step "Remove the old trial folder" below has not been done.

`--remove` leaves the installed home alone. To delete it too (its pairing included; remove the tile in the Home app first): `ssh -t -i ~/.ssh/living_frame_go lkg@lkg.local 'sudo rm -rf /var/lib/lkg/config/go-frame-home'`

## Remove the old trial folder (once the installed helper is proven)

When the tile has worked for a few days, through at least one restart of the Go:
`ssh -i ~/.ssh/living_frame_go lkg@lkg.local 'rm -rf /home/lkg/data/go-frame-home /home/lkg/go-frame-trial'`
This removes the trial's copy of the pairing (on the data partition any user on the Go can read it), its log and the Node archive. The installed helper uses none of them, and `push.sh` makes the folder again when it next sends an update. After this, going back to the trial means pairing again.

## Updating the helper

- **Installed:** `bash homekit/go-frame/on-go/push.sh`. No password: it updates the installed helper's files and restarts it (about 10 s of "No Response").
- **Trial:** `trial.sh stop`, `push.sh`, `trial.sh start`.

## Remove the tile altogether

1. Home app: open **Go Frame Direct**, settings, **Remove Accessory**.
2. If installed: the `--remove` step above, restart the Go, then delete the installed home as shown there.
3. The trial: `bash homekit/go-frame/on-go/trial.sh stop`, then the "Remove the old trial folder" command.

## Where things are on the Go

- **Installed:** `/var/lib/lkg/config/go-frame-home/` (the settings partition; owner `lkg`, private): the helper (`app/`), its settings (`go-frame.env`, from `go-frame-installed.env`), its log (`helper.log`), each view's number for Home (`go-frame-views.json`, nothing secret), and `pairing/`: Apple Home's keys for this tile. Secret: never open or share it. Node: `/usr/local/lib/go-frame-home/node`; the service: `/etc/systemd/system/go-frame-home.service` (both in the permanent layer).
- **Staged copy and trial:** `/home/lkg/data/go-frame-home/` (the data partition): what `push.sh` sends and `install-on-go.sh` installs from, the trial's settings, log and its own `pairing/` (secret as well), and the Node archive (`dist/`).
- `/home/lkg/go-frame-trial/node`: Node for the trial (memory layer; gone at a restart).
