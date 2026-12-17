# Go Frame in Apple Home

A small helper on this Mac that puts the Looking Glass Go's screen in the Home app, as a TV called **Go Frame**.

- **Tap the tile off:** the Go's screen goes really dark (the signal is cut, not a black picture).
- **Tap it on:** the show comes back where it stopped.
- **Automations work too**, for example "off at 23:30" or "off when everyone leaves".
- **A button on the Go while it is dark** lights it again, and Home shows it on.

It needs the Go's player with patch 0004 (the screen-off change). Until that is on the Go, switching off fails and the tile says "No Response"; nothing else is affected.

## Install (once)

1. In Terminal, from the `holographic-frame` folder:
   `bash homekit/go-frame/install.sh`
2. Wait about ten seconds, then:
   `bash homekit/go-frame/show-code.sh`
   It shows a setup code and the steps: Home app, **+**, **Add Accessory**, **More options...**, choose **Go Frame**, **Add Anyway**, type the code.
3. Keep the code to yourself. Once it is paired, the script no longer shows it.

If macOS asks whether `node` may accept incoming network connections, say **Allow** (Home needs it).

If macOS asks whether `node` may find devices on your local network, also say **Allow** (it reaches the Go that way). If the log says the Go did not answer ("No route to host") while `node homekit/src/goFrame/cli.ts status` works in Terminal, turn `node` on in System Settings, Privacy & Security, Local Network. This is untested: a helper started by launchd may need that permission where Terminal already has it.

## Good to know

- **The Mac must be on and at home**: Home reaches the Go through it. With the Mac asleep or away, the tile says "No Response".
- **"No Response" also means:** the Go is off or not on the Wi-Fi, or the screen did not follow a switch (the screen is then left on).
- **A restart of the Go** always comes back with the screen on.
- **The tile updates within 30 s** when something changes on the Go by itself.
- The helper has its own pairing, separate from the "Living Frame" tile. Both can run at once.

## By hand, without Home

`node homekit/src/goFrame/cli.ts status` (or `off`, `on`) does the same as the tile and prints what happened.

## Where things are

- Log: `~/Library/Logs/living-frame/go-frame-home.log` (a line when something changes, nothing while all is well)
- Pairing (secret, outside the project folder): `~/Library/Application Support/living-frame/go-frame-home/`
- Restart the helper: `launchctl kickstart -k gui/$(id -u)/com.livingframe.go-frame-home`

## Remove it

`bash homekit/go-frame/uninstall.sh` stops it and keeps the pairing, so installing again needs no new code. To forget the pairing for good: remove the tile in the Home app, then delete the pairing folder above.

To start again with a new setup code while it is installed: remove the tile in the Home app, run `touch ~/Library/Application\ Support/living-frame/go-frame-home/reset-requested`, restart the helper (command above), then run `show-code.sh` again.
