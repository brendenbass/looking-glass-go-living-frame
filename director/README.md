# Director

A small local Node process for the living frame. The frame shows one character: a small
glowing ghost cat in a dark bookshelf recess. The cat never speaks. It moves, and it listens.

The page sends perception events over a WebSocket on `ws://127.0.0.1:8787`. The director
decides whether an event deserves a reaction. If it does, it sends back a short "beat": one to
three steps of body language (action, mood, where to look). It also sends the *stage*: how
awake the cat is and its baseline mood. Since protocol 4 the cat also walks: it sits at named
spots, goes out through the side walls like a ghost and comes back, and the director decides
when.

The message contract is `../shared/protocol.ts` (protocol 4). It is imported by relative
path and never copied or edited here.

Node 26 runs the TypeScript directly (built-in type stripping), so nothing needs compiling.

```
npm install          # pinned versions; .npmrc turns off install scripts
npm start            # mock mode: no network at all
npm run start:frame  # the frame start: AI-ready, AI mode OFF (what ./frame start uses)
npm test             # unit and integration tests, no network
npm run typecheck
```

## How beats are chosen

**Rules first.** A rule table in `src/rules.ts` runs the whole piece without any model, and
follows the owner's design:

- **Mostly still, then one small event.**
- **Mirror the person.** A wave gets `paw_wave`; someone approaching or leaning in gets
  `lean_in`.
- **One generic "I noticed you".** `acknowledge` is the fallback for anything unclassified.

Every event type, gesture and sound label has a few weighted one-to-three-step variants. The
same variant is never picked twice in a row. Some examples:

- Lingering gets `head_tilt` or `stretch`.
- A `loud_noise` or `clap` gets `startle`, then a wary `peek`.
- Speech, `kiss` or `meow` get `acknowledge` or `head_tilt`.
- Laughter gets something playful.

These beats are `source: "rules"`, or `"mock"` in mock mode.

**Stage.** The stage is set by local time, using a schedule in `src/stage.ts` that you can
override with `STAGE_SCHEDULE`. By default:

- asleep from 23:00;
- drowsy from 06:00 and from 21:30;
- awake by day;
- lively from 17:00 to 19:00.

The director sends the stage on connect and whenever it changes. The stage colours the beats:

- **Asleep.** The first reaction to a person opens with `wake`. Everything is slower and
  sleepier. When the last person leaves, the cat curls up again. After ten quiet minutes (no
  beat) it goes back to sleep: the director sends a `curl_sleep` beat (with `go_home` first if
  it is not at home), which also ends the page's waking override. Someone arriving always wakes
  it, even inside the repeat gates (see "Deciding whether to react").
- **Drowsy.** A little slower and calmer.
- **Lively.** Quicker, and favours playful choices.

A model-chosen or weather-aware stage is a marked, unimplemented hook (`chooseStageWithModel`).
Nothing calls a network service for the stage.

## Walking, leaving and coming back (protocol 4)

The page does not report where the cat is, so the director keeps its own belief (`src/roam.ts`),
updated from every beat it sends: `home` (the middle at the front, face at the glass), `back`,
`left`, `right` (the viewer's), `stage` (on stage near a wall, after coming back in with a
one-shot or `peek`) or `away` (gone through a wall). Every travel works from anywhere, so a wrong
belief is corrected by the next travel.

**Answering people, by where the cat is** (rules and model beats alike, `RuleEngine.shape`):

- *Away*, and someone engages with it (arrives, approaches, lingers, gestures, speaks, laughs,
  whistles...): it comes back first, then reacts. The return is a cautious `peek` (about half the
  time for an arrival) or a leap in through the wall it left by (`enter_*`, twice as likely) or
  through the other one. Under an asleep stage `wake` follows the return.
- *Away*, and anything else happens (a fright, a doorbell, music, someone leaving): no beat
  (`lastSkipReason` says "cat away"). It comes back on its own (below).
- *At the back, a side or near a wall*, and someone engages with it: `go_home` first (looking at
  them), then the reaction. Other events are answered where it sits.
- *Asleep*: `wake` first, then `go_home` or the return, then the reaction; three steps at most.
- A step after `leave_*` or `away` is dropped: it would only bring the cat straight back.

**Someone arriving always reaches the cat.** If the cat is asleep (not woken), away or not at
home, a `person_entered` or `person_approaching` that the repeat gates would skip still gets a
beat. Blocked only by the global cooldown (25 s alone; with someone around, the activity level's):
the full reaction now. Blocked because this kind of event or this person was answered recently
(12 min and 2 min alone, shorter with company): a short summon beat (`wake`, the return, or
`go_home`, looking at the person) without a second greeting. Summon beats do not restart the
global cooldown.

**Frights.** `loud_noise`, `clap` and `dog_bark` have a variant `startle` + `leave_*` (through the
nearer wall from a side spot). Its weight is 1 (0.7 for a clap) against the other variants, times
3 when the stage mood is wary, 0.5 when playful, 0.8 curious, 0.7 sleepy; times 0.3 asleep and
0.7 lively. A frightened cat stays away 30 to 75 s, then comes back with a wary `peek` and looks
around (or greets, if someone is there).

**Float** is a rare playful accent: small weights (0.3 to 0.5) in lingering, laughter, victory
and idle banter, favoured by a lively stage; and one of the unprompted moves.

**Unprompted moves (roaming).** Checked every 5 s; rules only, never the paid model; never while a
beat is still playing on the page; never within the 25 s cooldown after an event beat. They do
not start that cooldown themselves, so someone arriving right after a walk still gets a reaction.

- *When*: nobody around (no person in view, or the camera switched off) and no event for
  `ROAM_QUIET_S` (default 120 s). Then the first move comes after half a gap, and each next one a
  gap (plus the beat's playback) after the last.
- *Gap* by stage energy: lively 90-180 s, awake 180-360 s, drowsy 480-900 s, asleep never. Mood
  multiplies it: playful 0.75, curious 0.85, calm 1, wary 1.15, sleepy 1.4. Away from home (back
  or a side) the gap is halved, so the cat does not linger there. `ROAM_GAP_SCALE` multiplies all
  of it (0.5 = twice as often).
- *What* (weights, `MOVE_WEIGHTS`): from home: a small gesture where it sits (`look_around`,
  `stretch`, `head_tilt`) 3, `go_back` 3, `go_left` 1.5, `go_right` 1.5, leave through a wall 1,
  `float` 0.5. From the back: `go_home` 6, small 1.5, `go_left`/`go_right` 0.5 each, leave 0.7,
  float 0.3. From a side spot: `go_home` 6, small 1.5, `go_back` 0.5, leave (the nearer wall) 1,
  float 0.3. Energy scales them (`ENERGY_MOVE`: lively walks x1.2, leaves x1.5, floats x3;
  drowsy walks x0.5, leaves x0.3, floats x0.2, small gestures x1.5) and so does mood (`MOOD_MOVE`:
  playful floats x2 and leaves x1.3, curious walks x1.3, wary leaves x1.5, sleepy mostly sits).
  The window is only 7.45 cm wide, so sideways walks are rarer than going to the back. In a
  simulated six quiet awake hours the cat sits at home about two thirds of the time, makes about
  90 unprompted moves (about a third of them walks home) and goes out through a wall 4 to 8 times.
- *Away*: a cat that wandered out stays away (`AWAY_S`) lively 60-150 s, awake 120-240 s, drowsy
  180-360 s (`ROAM_AWAY_SCALE` multiplies it), then comes back on its own: through the wall it
  left by (weight 2), the other wall (1) or a cautious `peek` (1). Under an asleep stage it comes
  back and curls up. The page brings an away cat back by itself only after several minutes more
  (its safety net), so normally this return comes first.
- *Bedtime*: under an asleep stage a cat that is not at home (and not woken) walks home and curls
  up; a woken cat does the same after ten quiet minutes (above).
- `ROAM=off` stops the unprompted moves (the company ones below too); returns from away and going
  back to sleep still happen.

### With company: the activity level (2026-11-28)

While someone is around (a person in view, camera not switched off) the cat no longer goes quiet:
it keeps doing unprompted things for them on the **company rhythm** of the owner's **activity
level**, and answers are rationed less. **Alone, nothing changed, at every level**:
`test/alone.test.ts` replays nine recorded empty-room runs (1 to 6 hours, all stages, one with an
hour of sounds) from the code before this change and gets the same beats at the same moments with
the same steps, timing and places.

The level is `low`, `moderate` (default) or `high`, set by a local tool (`./frame activity`, later
Apple Home; see "The activity level" below) and kept across restarts in `data/activity.json`. All
numbers are in one table, `ACTIVITY` in `src/activity.ts`, starting values to be tuned on the shelf:

| Level | An unprompted thing while someone is engaged | What it picks from (at home) | Same kind of answer again after | A wave again after | Same person again after | Global cooldown |
|---|---|---|---|---|---|---|
| low | every 2 to 4 min | small gestures only | 6 min | 60 s | 60 s | 25 s |
| moderate | every 45 to 90 s | gestures 60 %, a walk 25 %, a float 8 %, a wall hop 7 % | 3 min | 30 s | 30 s | 20 s |
| high | every 20 to 45 s | gestures 40 %, walks 30 %, a float 12 %, wall hops 18 % | 90 s | 15 s | 15 s | 12 s |

(Alone: 12 min, 12 min, 2 min, 25 s, from the `GATE_*` settings.) The per-person cooldown is never
longer than the wave window and the global one is shorter, or they would swallow a second wave. An
open hand held up (`gesture: open_palm`) uses the wave window too.

- **Engaged** means one of: `person_entered`, `person_approaching`, any `gesture`, `heard`, or a
  `person_lingering` whose person is `facing: true`. Sounds never count (a television would keep
  the cat performing all evening). An event counts when it arrives, even if the repeat rules give
  it no answer.
- **It settles when ignored**: the full rhythm for 5 minutes after the last engagement; from 5 to
  15 minutes every gap and every "same kind" and wave window times 2.5; after that times 5 (also
  when nobody has engaged since the director started). A window never gets longer than the alone
  one (so at low and moderate a television's talk is answered once per 12 minutes after a quarter
  of an hour, as alone; at high once per 7.5 minutes). The per-person and global cooldowns do not
  taper.
- **When**: a gap after the last unprompted thing ended, or after the person came. **Never quieter
  than alone**: the gap (level times taper times energy) is capped at the alone gap for the same
  stage energy and mood (`companyGapS` in `src/roam.ts`), so at low, once the taper sets in, it is
  simply the alone rhythm. Answers do not push it back, but nothing starts within the global cooldown after an answer, while a beat is
  playing or being made, or while an event waits for the cooldown. Stage energy: asleep nothing
  (even if woken), drowsy gaps times 1.5, lively times 0.8. Away from home the gap is halved.
  `ROAM_GAP_SCALE` acts on company gaps only through that cap; `ROAM_AWAY_SCALE` not at all.
- **What**, at home, by the table (scaled by `ENERGY_MOVE`: a drowsy cat mostly gestures, a lively
  one floats and hops more): small gestures looking at the viewer (`head_tilt`, `lean_in`,
  `acknowledge`, `stretch` then `acknowledge`, `paw_wave`, `look_around` then `head_tilt`; never the
  same one twice in a row); a walk to the back (3), left (1.5) or right (1.5); a `float`; a **wall
  hop** out through either wall. Away from home: mostly the walk home (4 to 1 against a gesture
  where it sits), so a walk is "to a spot and back home".
- **The wall hop is out and back**: once the exit has played, the cat comes back after 6 to 10 s
  (`COMPANY_AWAY_S`), plus up to one 5 s tick, by the wall it left through (2), the other (1) or a
  `peek` (1), then `acknowledge`. Because the hop itself starts on a tick, in practice it is gone
  9 s or 14 s. **While someone is around the cat is never away longer than that**: any time away (a
  fright, or a cat that was already out when they came) ends at most 10 s (plus the tick) after it
  is gone or after they came, whichever is later, even while an answer waits for the cooldown.
  Someone engaging during a hop brings it back sooner (the page replaces the playing beat).
- **Never the paid model**: company moves are rule-made, like all unprompted moves. With AI mode
  on, only answers can use it (the shorter repeat windows mean somewhat more of them on a busy
  day, within the daily limits).
- **Replayed and counted** (`test/company.test.ts`; `PRINT_COMPANY_COUNTS=1` prints the tables):
  a 10-minute visit by one engaged person (arrives, lingers facing the frame, waves twice), mean
  of 20 runs: low 2.8 unprompted things (all gestures), 5 answers, at most 166 s with nothing;
  moderate 8.3 (4 gestures, 1.9 walks, 1.1 walks home, 0.3 floats, 0.6 hops and their returns),
  6 answers, at most 75 s with nothing; high 16.4 and 7 answers, at most 42 s with nothing. Two
  hours with someone who never engages (lingering not facing, a television talking every 15 s),
  unprompted things per 10 minutes in the first 5 minutes / 5 to 15 minutes / after: low
  2.4 / 2.0 / 2.1, moderate 8.2 / 3.8 / 2.5, high 16.6 / 8.2 / 4.3 (alone, awake: about 2.8, 17 an
  hour in the recorded runs, walks home and returns included; gestures only, as at low, about 2).

Playback estimates (`src/playback.ts`) allow for slow travels: a walk is reckoned at 7 s, an
entry at 8 s, an exit or `away` at 6 s, `float` at 3 s (the bench allows 10 s at most). The
`beat_done` timeout is twice the expected playback plus 5 s, at most a minute.

**Model, optional (live mode, or the frame start with AI mode on).** The paid model may choose the beat instead of the rules, but
only for the events listed in `MODEL_EVENTS` (default: `heard`, `person_lingering`, `gesture`).
Every other event is rules only. All gating and spending limits apply, rules are the fallback,
and the model's answer is checked against the contract before it is sent. The model sees:

- a short character sheet (`prompts/characters.md`);
- the event as compact text;
- the stage;
- the time of day;
- the last few beats.

### Heard phrases: privacy

A `heard` event carries a short phrase someone said (at most 120 characters, printable text
only). These are a person's words, so:

- **Never written down.** The phrase is never written to the memory log or to any log line.
  Only "a heard event of N characters" is recorded.
- **Not sent to the model unless you allow it.** It goes to the model only if
  `SEND_HEARD_TEXT_TO_MODEL=true`. The default is off, and then `heard` is handled by the rules
  exactly like `sound: speech`. When a phrase is sent, any error details from the API are
  withheld from logs, in case they echo the request.

## Modes

| Mode | Start with | What it does | Can it cost money? |
|---|---|---|---|
| mock (default) | `npm start` | All beats come from the rule table, marked `source: "mock"`. No network access at all. | No |
| frame (AI-ready) | `npm run start:frame` (the frame's launcher starts it this way) | Starts with **AI mode off**, every time. While AI mode is off it behaves exactly like mock mode (same rule beats, roaming and daily routine; beats are marked `source: "rules"`) and **sends nothing to Cerebras, not even at start**. The owner switches AI mode on and off in the Apple Home app (the HomeKit service sends the director a `command`). While AI mode is on it behaves exactly like live mode. Starts without a key too; AI mode then simply cannot be switched on. | Only while AI mode is on, within the limits below. Off: no |
| live | `npm run start:live` | Calls Cerebras `gpt-oss-120b` for the events in `MODEL_EVENTS`. Everything else, and every fallback, is rule-based (`source: "rules"`). Cannot be switched off from Home. | Yes, within the limits below |

### AI mode (the frame start)

- **Off at every start.** It is never read from or written to disk, so a restart, a crash or a power
  cut always comes back with AI mode off (the owner's rule, 2026-11-27).
- **On** means what live mode means: the model may answer the events in `MODEL_EVENTS`, with every
  spending limit below in force (300 requests and $0.25 a day by default). If a daily limit is reached,
  AI mode stays on and the cat carries on by its rules until the next day; `status.modelNote` says why.
- **Off takes effect at once:** no new request starts, and a request already in flight is dropped
  (its answer is not used and its one retry never happens).
- **Who can switch it:** only a local tool. A `command` is accepted only from a connection whose
  `hello` said `role: "tool"` and that came without a browser `Origin` header (Node tools send none,
  browser pages always send one). Anyone else gets an `error` with code `not_a_tool`, and nothing
  changes. A command is exactly `{ "kind": "command", "command": { "type": "ai", "on": true } }`
  (or `false`); anything else is `invalid_command`. Nothing in a command is free text, so nothing from
  Apple Home can reach a prompt.
- **When it cannot be switched** (no key; or the director was started in mock or live mode), the
  answer is an `error` with code `ai_unavailable` and a plain reason, and nothing changes. A request
  for the state it is already in succeeds.
- After every command the tool is sent the current `status`, and every change is broadcast to all
  clients. `status` carries `aiMode` (the owner's setting) and `aiAvailable` (whether it can be
  switched on). In the frame start `status.mode` reads `"mock"` while AI mode is off and `"live"`
  while it is on, so an older reader still reads it truthfully. Mock mode sends neither field
  (absent means false); live mode sends `aiMode: true, aiAvailable: false`.
- **The code that guards it:** `Director.aiActive()` in `src/director.ts` is asked before every model
  request (by `modelEligible()`, again by `callModel()`, the only place the client is called, and by
  the client itself before each attempt, through `mayStart`). `test/aiMode.test.ts` proves it: no
  call to the client, no fetch, no TCP connection and no DNS lookup while AI mode is off, at start
  and through an hour of simulated events.

### The activity level

- How lively the cat is with company (see "With company: the activity level"): `low`, `moderate`
  (the default) or `high`. Alone it makes no difference.
- **Kept across restarts** in `data/activity.json` (`{"v":1,"level":"high"}`, written whole and
  renamed into place). No file, an unreadable file or one without a known level: `moderate` (an odd
  file is logged and left until the next change replaces it). Unlike AI mode, which is deliberately
  never kept.
- **Who can set it:** only a local tool, exactly like AI mode (hello `role: "tool"`, no browser
  `Origin`; anyone else gets `not_a_tool`). The command is exactly
  `{ "kind": "command", "command": { "type": "activity", "level": "high" } }`; another level, a
  missing level or an extra field is `invalid_command`. It takes effect at once, works in every
  mode (mock, frame, live), and the tool is sent the current status; a change is broadcast.
- `status.activity` carries the level (absent from directors older than 2026-11-28). From the
  launcher: `./frame activity [low|moderate|high]` and the Activity line of `./frame status`.

### Settings file for test runs

`--env-file <path>` makes the director read that file instead of `director/.env.local` (which is then
not read at all). `--data-dir <path>` keeps its ledger and memory log elsewhere; it is accepted only
together with `--env-file`, never with the real `.env.local`, because the daily spending limits live
in the ledger. Both are for test runs with a made-up key:
`npm run start:frame -- --env-file /tmp/scratch.env --data-dir /tmp/scratch-data` (and
`DIRECTOR_PORT` in that file, so the owner's director on 8787 is left alone).

### Going live

1. `cp .env.example .env.local`, then `chmod 600 .env.local`. Put your key after
   `CEREBRAS_API_KEY=`. The file is git-ignored, and the key is never logged.
2. Optional: check the exact request with `npm run preview -- gesture` (free, no network).
3. Optional: measure latency with `npm run bench -- --yes` (10 paid requests, under half a cent).
4. `npm run start:live`. Live mode refuses to start without the key.

## Spending limits

All limits are enforced in code and on by default. The defaults are in `src/config.ts`, and you
override them in `.env.local` (the names are listed in `.env.example`). Values above the hard
ceilings in `src/config.ts` are refused at startup.

| Limit | Default | Variable | Ceiling |
|---|---|---|---|
| Model requests per local day | 300 | `LIMIT_REQUESTS_PER_DAY` | 2000 |
| Model requests per rolling minute | 6 | `LIMIT_REQUESTS_PER_MINUTE` | 30 |
| Output tokens per request (includes reasoning) | 200 | `LIMIT_MAX_OUTPUT_TOKENS` | 1000 |
| Request timeout | 3000 ms | `LIMIT_REQUEST_TIMEOUT_MS` | 15000 |
| Estimated spend per local day | $0.25 | `LIMIT_DAILY_BUDGET_USD` | $2.00 |
| List prices | $0.35 / $0.75 per million input / output tokens | `PRICE_INPUT_PER_MTOK_USD`, `PRICE_OUTPUT_PER_MTOK_USD` | |

How the limits work:

- **Reserve before sending.** Each request is first written to `data/usage.json` at its
  worst-case cost, and settled with the usage the API reports. A crash mid-request therefore
  over-counts, never under-counts.
- **Day limits.** The ledger survives restarts, and the day limits reset at local midnight.
  `npm run bench` uses the same ledger.
- **When a limit is reached.** `status.modelState` becomes `"limited"` and `modelNote` says
  why. Beats come from the rules until the limit lifts. The other states are `"ok"`,
  `"paused"` (back-off after a 429 or repeated failures) and `"off"` (mock mode, AI mode off in
  the frame start, `MODEL_EVENTS=none`, or off until restart after a 4xx).
- **Retries and failures.** There is at most one retry, and only when the connection itself
  fails. A 4xx turns the model off until restart. A 429 pauses it for a minute. Three failures
  in a row pause it for five minutes.
- **Unreadable ledger.** If `usage.json` can't be read, today's limits count as used up.

At the defaults the request cap binds first. Each request reserves at most about $0.00055
(about 1,150 input tokens, estimated pessimistically, plus the 200-token output cap), so the
very worst case is about $0.17 a day. Only events in `MODEL_EVENTS` can spend at all.

## Deciding whether to react (gating)

Before any beat, in both modes, an event is skipped when any of these applies:

- It is a sound or object below 0.6 confidence.
- It is more than 30 s old.
- It is a `person_left` while perception is not `"ok"`.
- Quiet hours are on (off by default).
- The same kind of event already got a beat in the last 12 min (with someone around: the activity
  level's window, 90 s to 6 min, 15 to 60 s for a wave or open hand, stretched when they stop
  engaging but never past 12 min).
- The same tracked person already got a beat in the last 2 min (with someone around: 15 to 60 s by
  level).
- A beat is being made right now.
- The global cooldown is running (25 s, with someone around 12 to 25 s by level; restarted by the
  page's `beat_done` when it sends one).

- The cat is away and the event is not someone engaging with it (see "Walking, leaving and
  coming back").

An event that arrives in the last 10 s of the cooldown waits as *pending*, and a newer event
replaces it. Every skip sets `status.lastSkipReason`. Exception: someone arriving while the cat
is asleep, away or not at home is never skipped by the three repeat gates (same kind, same
person, global cooldown); see "Someone arriving always reaches the cat".

**Protocol.** The director says hello with protocol 4. A page announcing protocol 1, 2 or 3 gets
one `unsupported_protocol` error saying the page needs updating, and nothing else. Errors carry
a `code`: `bad_json`, `invalid_message`, `invalid_event`, `unsupported_protocol`,
`not_accepted`, `binary_frame`, `too_large`, `too_many_frames`, `internal_error`, and for
commands `invalid_command`, `not_a_tool` or `ai_unavailable` (see "AI mode" and "The activity
level"). The AI mode additions (2026-11-27) and the activity level (2026-11-28: one more command
type and `status.activity`) are optional additions, so the protocol number stays 4.

## Tools

| Command | What it does | Can it cost money? |
|---|---|---|
| `npm run sim -- <event type> [sound label or gesture]` | Connects to a running director and sends one plausible event, for example `sim -- gesture wave`, `sim -- sound loud_noise` or `sim -- heard` (a made-up phrase, printed only as its length). Prints the stage, beat and status. `--port`, `--timeout` optional; with `--port` it does not read `.env.local`. | Only if the director is live (or AI mode is on in the frame start) and the event is in `MODEL_EVENTS`: one request like any page event. |
| `npm run usage` | Prints today's ledger, recent days and the limits. Local files only. | No |
| `npm run preview -- [event type] [sound label]` | Prints the exact request body and a prompt-size estimate. Says whether that event would use the model at all. No network. | No |
| `npm run bench -- --yes [--n 10]` | Latency benchmark against the live model, for the event types in `MODEL_EVENTS`. Prints the request count and worst-case cost first and refuses without `--yes`. Default 10, at most 50. Obeys the ledger and all limits. Never run by install or tests. | **Yes** (default run is under $0.005) |

## Files

- `prompts/characters.md`: the editable character sheet for the ghost cat (first 1,200
  characters used).
- `src/roam.ts`: where the cat is believed to be, and every number for walking, leaving and
  coming back (the defaults described above), alone and with company.
- `src/activity.ts`: the activity level table, the taper, what counts as engagement, and the
  `data/activity.json` file.
- `data/usage.json`: the usage ledger.
- `data/activity.json`: the owner's activity level.
- `data/memory.jsonl`: an append-only text log of stage changes, events (heard phrases reduced
  to their length), decisions and beats. Entries older than `MEMORY_RETENTION_DAYS` (default
  14) are pruned. Beats from older protocol versions are ignored.
- `src/imageRoute.ts` and `chooseStageWithModel` in `src/stage.ts`: marked, unimplemented hooks.

The server binds to `127.0.0.1` only. It accepts browser connections from localhost origins
(change with `DIRECTOR_ALLOWED_ORIGINS`) and from Node tools that send no `Origin`. Ctrl-C
shuts it down gracefully.
