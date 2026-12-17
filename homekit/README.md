# The frame in Apple Home

The living frame shows up in your Home app as one accessory, **Living Frame**, with one switch, one slider and three statuses. It runs whenever the frame runs (`./frame start`); you do not start it yourself.

## What you see

| In the Home app | On | Off |
|---|---|---|
| **AI Mode** | The cat may also ask the paid AI model what to do, within the daily limits below. | The normal state. The cat runs on its built-in rules and its daily routine. Nothing is sent to any AI service and nothing costs money. |
| **Lively** | How lively the cat is while someone is there: the slider at half is moderate (the usual), full is high. | Low: just a small gesture now and then while someone is there. |
| **Hologram** | The cat is showing on the Looking Glass Go right now. | The cat is not showing. |
| **Camera** | Picture is arriving from the camera and the frame is reading it. | No picture is arriving. |
| **Microphone** | Sound is arriving and the frame is reading it. | No sound is arriving. |

**AI Mode and Lively are the real controls.** Hologram, Camera and Microphone only tell you what the frame is doing. The Home app puts only switches on its Home tab, so these three look like switches too. If you tap one, it moves for a moment and then goes back; nothing on the frame changes.

Off also means "the frame can't tell right now", for example when the frame is not running or the page has stopped sending news.

The cat keeps its own routine. There is no sleep switch and no buttons, on purpose.

### All five on the Home tab

At first the Home tab may show just one tile, **Living Frame**. Its On or Off does not tell you whether the frame is running. To give each of the five its own tile:

1. Press and hold the **Living Frame** tile, then open its settings (the gear).
2. Tap **Show as Separate Tiles**.

### Old names after an update

If you added the frame before this version, the Home app may keep an old name, such as "Switch" (for AI Mode), "Camera Input" or "Microphone Input". To change one, open that tile's settings and type the new name.

## Lively: how lively the cat is with company

When someone is there (the camera sees a person), the cat does small things of its own for them: gestures toward you, a walk to another spot and back, a float, and now and then a hop out through a wall that comes straight back. **Lively** sets how much:

| Lively | The cat, while someone is there |
|---|---|
| **Off** (or the slider at 0) | Low: a small gesture every few minutes. |
| **Half** (50 %), the usual | Moderate: something of its own about every minute. |
| **Full** (100 %) | High: something about every half minute, with more walks and wall hops. |

- The slider stops at those three places. Anything in between goes to the nearest one, and the slider moves there: **Siri** understands "set Lively to 100 percent" (or "to 70 percent", which becomes half). Switching Lively on from off goes to half.
- **Alone, the cat behaves the same at every setting**, and it is busiest in the first minutes after you arrive or pay it attention; it settles when you are there but busy with something else.
- **It is kept across restarts** (unlike AI Mode, which is off again at every start). A restart, a crash or a power cut comes back with the same Lively.
- It costs nothing: the cat's own moves never use the paid model.
- It can also be set from Terminal: `./frame activity low`, `moderate` or `high`; the slider follows.
- If the Home app draws the slider badly next to the switches, Lively can instead be a plain switch (off moderate, on high). That is a one-line change for whoever looks after the frame.

## AI mode: what it means and what it costs

- **Off is the default, and it is off every time the frame starts.** A restart, a crash or a power cut always comes back with AI mode off, so paid use can never be left on by accident.
- **On** lets the director use the Cerebras model (`gpt-oss-120b`) for a few kinds of moments (someone waving, lingering, and so on). Everything else stays rule-based.
- **The daily limits always apply:** at most 300 requests and about $0.25 a day (the director's own limits, see `director/README.md`). One request costs about $0.0004, so the daily cap is the most a day can cost. If a limit is reached, the switch stays on and the cat carries on by its rules until the next day.
- **If AI mode cannot be used at all** (there is no API key in `director/.env.local`), switching it on fails and the switch goes back to off.
- `./frame status` always says whether AI mode is on, whether it can be switched on, and today's requests and estimated cost.

## Adding it to the Home app (once)

You need: the frame running on the Mac (`./frame start --detach`), and your iPhone on the same Wi-Fi as the Mac.

1. In Terminal, in the project folder, run `./frame homekit`. It shows an eight-digit **setup code** and these same steps. Keep the code to yourself.
2. On the iPhone, open the **Home** app, tap **+**, then **Add Accessory**.
3. Tap **More options...** (you do not need to scan anything).
4. Choose **Living Frame** from the list.
5. The Home app says it is an **uncertified accessory**. Tap **Add Anyway**. (It is not certified by Apple because it is our own program, not a product you bought.)
6. Type the setup code from step 1.
7. Pick a room, keep or change the names, and tap **Done**.

The first time, macOS may ask whether the frame may use the local network. Say **Allow**. (Someone has to be at the Mac with the lid open to answer.)

After that, `./frame homekit` says "Paired: yes" and no longer shows the code.

Without a home hub (an Apple TV or HomePod), the tile works only while your phone is at home. With one, it works from anywhere and in automations.

## "No Response"

The Home app shows **No Response** on its own whenever it cannot reach the frame: the Mac is off, asleep or off the Wi-Fi, or the frame is not running. AI Mode and Lively also answer No Response for a moment if the director has stopped (the frame restarts it within seconds; AI mode is then off again, Lively stays as it was). Nothing is broken; start the frame (`./frame start --detach`) or wait a few seconds.

## Forgetting the pairing

If you want to start over (a new phone, a new home, or it stopped working after a reset in the Home app):

1. Run `./frame homekit reset`. It asks "are you sure"; type `yes`.
2. In the Home app, the old Living Frame tile shows No Response. Long-press it, open its settings, and tap **Remove Accessory**.
3. Add it again with the new setup code (`./frame homekit`), as above.

Removing the accessory in the Home app on its own also unpairs it; then `./frame homekit` shows the code again.

## Where things are

- The pairing data, including the setup code and the frame's own HomeKit key, is in `homekit/.persist/`. Only your user can read it. Never copy it or send it to anyone, and never commit it.
- The service's log is `kiosk/logs/homekit.log` (`./frame logs homekit`). It never contains the setup code.
- Only one network port of the frame faces your home network: the HomeKit port, **51826**. Everything else stays on this Mac.
