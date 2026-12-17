// `frame ready`: can the laptop lid be shut now? One answer, from the running launcher's status.
//
// The decision is a pure function of (status object, now): `judgeReady`. It reads only fields
// from `/kiosk/status`, except that `frame ready` first puts in its own power reading, taken at
// that moment (`withPowerReading`). A missing field means "not known yet". The Dock app (kiosk/dock/) shows these words as
// they are, so every sentence here is meant for the owner.
//
// Verdicts: "stopped", "starting", "ready", "ready_without_camera", "blocked".
// Exit codes for the command: 0 running on the Go, 2 starting, 3 blocked, 4 stopped.

import { timeLeft } from "./power.mjs";

export const READY_VERSION = 1;

/**
 * Timings (milliseconds). Picked from kiosk/logs/frame.log, 27 Nov 2026, real starts on the Go:
 * the hologram was active and pixel exact 6 to 7 s after the start (eight starts), 34 s in the
 * slowest one (a window that needed one relaunch); the camera's pictures reached the page 22 to
 * 26 s after the start (the relay had them after 5 to 8 s).
 */
export const READY_TIMING = {
  /** The first screen check comes within a second of the start; no Go after this is a blocker. */
  goGraceMs: 10_000,
  /**
   * Time for the hologram after the start or after Chrome's latest launch, whichever is later.
   * About ten times a usual start and twice the slowest seen; it also covers the launcher's own
   * relaunch when no heartbeat comes (45 s, then 5 s, then about 7 s to come up).
   */
  hologramMs: 75_000,
  /** The page reports every 5 s; older than this and the page is not answering. */
  heartbeatFreshMs: 15_000,
  /**
   * Camera and microphone: waiting until this long after the start, or after Chrome's latest
   * launch when that is later, then a problem that does not block.
   */
  cameraGraceMs: 45_000,
  /** No pictures at the relay after this long: mention macOS's local network question. */
  localNetworkHintMs: 15_000,
  /** The power reading comes right after the page server starts. */
  powerGraceMs: 15_000,
  /** A launcher process that runs but does not answer is "starting" for this long. */
  answerGraceMs: 30_000,
};

export const EXIT_CODES = { ready: 0, ready_without_camera: 0, starting: 2, blocked: 3, stopped: 4 };

const LOCAL_NETWORK_ASK = "If macOS asks about devices on your local network, choose Allow.";
// Seen on 27 Nov: macOS can cut the frame's camera connection when its network rules change (here
// when an app was installed), with the camera itself still reachable. A restart gets a fresh decision.
const LOCAL_NETWORK_WHERE =
  "macOS may be blocking the frame from your local network: in System Settings, Privacy & Security, Local Network, Living Frame must be on. Then stop the frame and start it again.";

const fin = (v) => typeof v === "number" && Number.isFinite(v);
const obj = (v) => (v && typeof v === "object" && !Array.isArray(v) ? v : null);
const secs = (ms) => `${Math.round(ms / 1000)} s`;
const short = (v, max = 80) => String(v).replace(/\s+/g, " ").trim().slice(0, max);

function service(status, name) {
  return Array.isArray(status.services) ? status.services.find((c) => c && c.name === name) ?? null : null;
}

/** One check. blocks: a problem here means the lid must stay open. `short` feeds the headline. */
function check(id, label, state, text, extra = {}) {
  return { id, label, state, text, ...extra };
}

/** How long the launcher has been up, from the status (or from its start time when it does not answer). */
function sinceStart(status, now) {
  if (fin(status.uptimeMs)) return Math.max(0, status.uptimeMs);
  if (fin(status.startedAt)) return Math.max(0, now - status.startedAt);
  return null;
}

function goCheck(status, since, t) {
  const ch = obj(status.chrome);
  const label = "Looking Glass Go";
  // No Chrome part in the status at all: not known yet (a launcher that has not filled it in).
  if (!ch) return check("go", label, "waiting", "Looking for the Looking Glass Go.", { short: "looking for the Looking Glass Go." });
  if (ch.enabled === false || ch.mode === "off") return check("go", label, "skipped", "Chrome is not opened in this run (--no-chrome), so the Go is not looked for.");
  if (ch.mode === "headless") return check("go", label, "skipped", "Chrome runs without a window in this run (a test), so the Go is not used.");
  const go = obj(ch.go);
  if (go) {
    const where = ch.front?.onlyScreen === true ? ", the only screen (the lid is shut)" : "";
    return check("go", label, "ok", `${short(go.name ?? "the Go", 40)} is connected${where}.`);
  }
  if (since === null || since < t.goGraceMs) return check("go", label, "waiting", "Looking for the Looking Glass Go.", { short: "looking for the Looking Glass Go." });
  return check("go", label, "problem", "The Looking Glass Go is not connected. Plug it in (USB-C and power); the frame notices within a few seconds and opens the cat on it.", {
    blocks: true,
    short: "the Looking Glass Go is not connected.",
  });
}

function hologramCheck(status, since, now, t, goState) {
  const ch = obj(status.chrome);
  const label = "Hologram";
  const hold = (text) => check("hologram", label, "waiting", text, { short: "waiting for the hologram." });
  if (!ch) return hold("Waiting for Chrome on the Go.");
  if (ch.enabled === false || ch.mode === "off") {
    return check("hologram", label, "problem", "Chrome is not opened in this run (--no-chrome), so there is no hologram on the Go.", { blocks: true, short: "the hologram did not come up." });
  }
  if (ch.mode === "headless") {
    return check("hologram", label, "problem", "Chrome runs without a window in this run (a test), so nothing shows on the Go.", { blocks: true, short: "the hologram did not come up." });
  }
  if (ch.locked === true) {
    return check("hologram", label, "problem", "The Mac is locked, so the Go shows the lock screen instead of the cat. Unlock the Mac.", { blocks: true, short: "unlock the Mac." });
  }
  if (goState !== "ok") return hold("Waits for the Looking Glass Go.");

  const hb = obj(ch.heartbeat) ?? {};
  const body = obj(status.heartbeat?.body) ?? {};
  const front = obj(ch.front);
  // Young: since the start, or since Chrome's latest launch when that is later.
  let age = since;
  if (fin(ch.launchedAt) && now >= ch.launchedAt) age = age === null ? now - ch.launchedAt : Math.min(age, now - ch.launchedAt);
  const young = age === null || age < t.hologramMs;

  const exact = hb.pixelExact === true || (hb.pixelExact === undefined && body.window?.pixelExact === true);
  const fresh = fin(hb.lastAgoMs) && hb.lastAgoMs <= t.heartbeatFreshMs;
  let waiting; // what is still missing, as a "waiting" sentence
  let problem; // the same, as a "problem" sentence
  if (!ch.pid) {
    const again = fin(ch.nextLaunchInMs) ? ` The frame opens it again in ${secs(ch.nextLaunchInMs)}.` : "";
    waiting = `Opening Chrome on the Go.${again}`;
    problem = `Chrome is not running on the Go.${again}`;
  } else if (!fin(hb.lastAgoMs)) {
    waiting = "Chrome is open; waiting for the page to report in.";
    problem = "The page on the Go has not reported in.";
  } else if (!fresh) {
    waiting = `The page on the Go last reported ${secs(hb.lastAgoMs)} ago.`;
    problem = `The page on the Go has stopped reporting (last report ${secs(hb.lastAgoMs)} ago); the frame reopens Chrome by itself.`;
  } else if (body.hologram !== "active") {
    const said = typeof body.hologram === "string" && body.hologram ? body.hologram : "nothing yet";
    const why = typeof body.hologramError === "string" && body.hologramError ? ` (${short(body.hologramError)})` : "";
    waiting = `Waiting for the hologram to switch on (the page says: ${short(said, 30)}).`;
    problem = `The page says the hologram is ${short(said, 30)}${why}.`;
  } else if (!exact || front?.fullScreen !== true) {
    waiting = "Waiting for the window to fill the Go exactly.";
    problem = "The window on the Go is not exactly full screen.";
  } else if (front?.inFront !== true) {
    waiting = front?.inFront === false ? "Waiting for the cat to be the window showing on the Go." : "Checking that the cat is the window showing on the Go.";
    problem = "The Go is showing something else, not the cat.";
  }
  if (!waiting) {
    const fps = fin(body.fps) ? ` (${Math.round(body.fps)} frames a second)` : "";
    return check("hologram", label, "ok", `The cat is showing on the Go: full screen, pixel exact, in front${fps}.`);
  }
  if (young) return hold(waiting);
  return check("hologram", label, "problem", `${problem} Try stopping the frame and starting it again.`, { blocks: true, short: "the hologram did not come up." });
}

/** Camera and microphone are skipped together: the cat hears through the camera. */
function cameraSkip(cam) {
  if (cam.switchedOff) return `The camera is switched off for this run (${short(cam.switchedOff, 60)}).`;
  if (!cam.fileExists && !cam.fake) return "No camera in this run (no camera is set up; see kiosk/README.md).";
  return null;
}

/**
 * How long the camera and microphone have had: since the start, or since Chrome's latest launch
 * when that is later (the page, and the sensors in it, start again with every launch). On 28 Nov
 * Chrome needed two relaunches, and the camera was called missing while the page was still coming up.
 */
function sinceSensorsStart(status, since, now) {
  const ch = obj(status.chrome);
  if (!ch || !fin(ch.launchedAt) || now < ch.launchedAt) return since;
  return since === null ? now - ch.launchedAt : Math.min(since, now - ch.launchedAt);
}

/** `wait`: time for the camera, from sinceSensorsStart; `since` (from the start) is for the relay. */
function cameraCheck(status, since, t, wait = since) {
  const cam = obj(status.camera);
  const label = "Camera";
  const body = obj(status.heartbeat?.body) ?? {};
  const grace = wait !== null && wait >= t.cameraGraceMs;
  if (!cam) {
    return grace
      ? check("camera", label, "problem", "The camera's state cannot be read, so it may not be working.", { cause: "unknown" })
      : check("camera", label, "waiting", "Waiting for the camera.", { short: "waiting for the camera." });
  }
  const skip = cameraSkip(cam);
  if (skip) return check("camera", label, "skipped", skip);
  const laptop = laptopInsteadOfAqara(status, t, "camera");
  if (laptop) return laptop;
  if (cam.enabled === false && !cam.fake) {
    return check("camera", label, "problem", "The camera settings have a problem (./frame status says which), so the cat will not see or hear anyone.", { cause: "settings" });
  }
  const atRelay = cam.state === "pictures arriving";
  const inPage = body.camera === "running";
  if (atRelay && inPage) return check("camera", label, "ok", `Pictures arriving${fin(cam.fps) ? ` (${Math.round(cam.fps)} a second)` : ""}, and the cat is using them.`);
  if (!grace) {
    let text = atRelay ? "The camera's pictures are arriving; waiting for the cat's page to use them." : "Waiting for the camera's pictures.";
    let head = "waiting for the camera.";
    if (!atRelay && !cam.fake && since !== null && since >= t.localNetworkHintMs) {
      text += ` ${LOCAL_NETWORK_ASK}`;
      head += ` ${LOCAL_NETWORK_ASK}`;
    }
    return check("camera", label, "waiting", text, { short: head });
  }
  if (atRelay) return check("camera", label, "problem", "The camera's pictures arrive, but the cat's page is not using them, so the cat will not see anyone.", { cause: "page" });
  return check("camera", label, "problem", "The camera could not be reached, so the cat will not see or hear anyone.", { cause: "unreachable", localNetwork: !cam.fake });
}

/**
 * With the Aqara inputs chosen: a fresh page report that it uses the laptop's own camera or
 * microphone instead (its own controls can switch them), which stops when the lid shuts.
 * A page that does not report its sources is judged as before.
 */
function laptopInsteadOfAqara(status, t, id) {
  const hb = status.heartbeat;
  const fresh = fin(hb?.receivedAgoMs) && hb.receivedAgoMs >= 0 && hb.receivedAgoMs <= t.heartbeatFreshMs;
  if (!fresh || hb.body?.[id === "camera" ? "cameraSource" : "micSource"] !== "device") return null;
  const label = id === "camera" ? "Camera" : "Microphone";
  return check(id, label, "problem", `The page is using the laptop's ${id}, which stops when the lid shuts. Restart the frame to use the Aqara G100.`, { cause: "laptop" });
}

function microphoneCheck(status, since, t, cameraState, independent = false) {
  const label = "Microphone";
  const cam = obj(status.camera);
  if ((!independent && cameraState === "skipped") || (independent && cam && cameraSkip(cam))) return check("microphone", label, "skipped", "The cat hears through the camera, and there is no camera in this run.");
  const laptop = laptopInsteadOfAqara(status, t, "microphone");
  if (laptop) return laptop;
  const body = obj(status.heartbeat?.body) ?? {};
  if (body.mic === "running") return check("microphone", label, "ok", "The camera's sound is arriving.");
  const grace = since !== null && since >= t.cameraGraceMs;
  if (!grace) return check("microphone", label, "waiting", "Waiting for the camera's sound.", { short: "waiting for the microphone." });
  if (!independent && cameraState === "problem") return check("microphone", label, "problem", "No sound either, as the camera is not arriving.");
  return check("microphone", label, "problem", `The camera's sound is not arriving${cam?.stream?.cameraAudio === "none" ? " (the camera sends none)" : ""}, so the cat will not hear anyone.`);
}

/** Device sources are checked independently against the fresh kiosk page heartbeat. */
function deviceCheck(status, since, t, id) {
  const isCamera = id === "camera";
  const label = isCamera ? "Camera" : "Microphone";
  const kind = label.toLowerCase();
  const source = status.source;
  const position = source.builtIn ? "built-in" : "local";
  const hb = status.heartbeat;
  const fresh = fin(hb?.receivedAgoMs) && hb.receivedAgoMs >= 0 && hb.receivedAgoMs <= t.heartbeatFreshMs;
  const expectedSource = isCamera ? "cameraSource" : "micSource";
  const state = fresh ? hb.body?.[isCamera ? "camera" : "mic"] : null;
  if (fresh && hb.body?.[expectedSource] && hb.body[expectedSource] !== "device") {
    return check(id, label, "problem", `The page is using another ${kind} source. Restart the frame to apply the selected source.`);
  }
  if (fresh && source.builtIn && hb.body?.builtIn !== true) {
    return check(id, label, "problem", `The page cannot confirm built-in ${kind} selection. Rebuild the site served by the launcher and restart the frame.`);
  }
  if (state === "running") return check(id, label, "ok", `The cat is using the ${position} ${kind}.`);
  if (state === "denied") {
    return check(id, label, "problem", `Allow the ${kind} for Google Chrome in macOS System Settings → Privacy & Security → ${label}. Allow it for the frame's site in Chrome's site settings, then restart the frame.`);
  }
  if (state === `no ${kind}`) return check(id, label, "problem", `The ${position} ${kind} could not be selected. Keep the lid open and check that Chrome can see the MacBook's ${kind}.`);
  if (state === "failed" || state === "stalled") return check(id, label, "problem", `The ${position} ${kind} stopped or could not start. Check that it works in Chrome and restart the frame.`);
  if (since === null || since < t.cameraGraceMs) return check(id, label, "waiting", `Waiting for the ${position} ${kind}.`, { short: `waiting for the ${kind}.` });
  return check(id, label, "problem", `The page has no fresh report of a working ${position} ${kind}. Check Chrome's ${kind} permission for the frame's site.`);
}

/** At or below this battery level the lid stays open, whatever the Mac's settings. */
export const LOW_BATTERY_PERCENT = 10;

/**
 * On battery, with inputs that allow a shut lid: "ok" when macOS is set not to sleep with the lid
 * shut (SleepDisabled, which an app such as Amphetamine sets; the frame only ever reads it) and
 * the battery is above LOW_BATTERY_PERCENT; "low" at or below it; "sleeps" otherwise. null when
 * not on battery. The launcher's start-up note uses it too, so both follow the same rule.
 */
export function shutOnBattery(power) {
  const p = obj(power);
  if (p?.source !== "battery") return null;
  if (fin(p.percent) && p.percent <= LOW_BATTERY_PERCENT) return "low";
  return obj(p.settings)?.sleepDisabled === true ? "ok" : "sleeps";
}

function powerCheck(status, since, t, requiresOpenLid) {
  const p = obj(status.power);
  const label = "Power";
  if (p?.source === "ac") return check("power", label, "ok", "On the power adapter.");
  if (p?.source === "battery") {
    const pct = fin(p.percent) ? ` (${p.percent} %)` : "";
    if (requiresOpenLid) return check("power", label, "ok", `On battery${pct}.`);
    const left = timeLeft(p.remainingMin);
    const onBattery = `On battery${pct}${left ? `, about ${left} left` : ""}.`;
    const shut = shutOnBattery(p);
    if (shut === "ok") {
      // `lid`: what the headline adds when the lid can be shut.
      return check("power", label, "ok", `${onBattery} This Mac is set not to sleep with the lid shut, so the frame keeps running until the battery is low.`, {
        lid: left ? `It is on battery: about ${left} left.` : `It is on battery${pct}.`,
      });
    }
    if (shut === "low") {
      return check("power", label, "problem", `${onBattery} The battery is too low to keep running with the lid shut: plug in the power adapter. The frame itself keeps running.`, {
        blocks: true,
        short: `the battery is at ${p.percent} %: plug in the power adapter.`,
      });
    }
    return check("power", label, "problem", `On battery${pct}. With the lid shut on battery this Mac would go to sleep: plug in the power adapter, or use an app such as Amphetamine with its closed-display setting so the Mac stays awake with the lid shut. The frame itself keeps running.`, {
      blocks: true,
      short: "plug in the power adapter.",
    });
  }
  if (requiresOpenLid) return check("power", label, "skipped", "Could not read the power state.");
  if (since === null || since < t.powerGraceMs) return check("power", label, "waiting", "Reading the power state.", { short: "reading the power state." });
  // Not known is a reason to keep the lid open; a later reading on the adapter clears it.
  return check("power", label, "problem", "Could not tell whether the Mac is on its power adapter. Make sure it is plugged in, then check again: with the lid shut a MacBook keeps running only when it is plugged in.", {
    blocks: true,
    short: "cannot tell whether the Mac is on its power adapter.",
  });
}

/**
 * The status with a power reading taken by `frame ready` itself, at the moment it is asked, in
 * place of the launcher's (which it refreshes once a minute, so it can be a minute old when the
 * owner reaches for the lid). `reading` is what lib/power.mjs `readPower` returned, or null when
 * it failed: then the power state counts as not known, never as the launcher's older reading.
 * Returns a copy; the status itself is not changed.
 */
export function withPowerReading(status, reading) {
  const s = obj(status);
  if (!s || s.running !== true || s.answering === false) return status;
  return { ...s, power: obj(reading) };
}

/** Apple Home and the director: for information only, never a reason to keep the lid open. */
function homeCheck(status) {
  const label = "Apple Home";
  const hk = obj(status.homekit);
  if (status.options?.homekit === "off" || !hk) return check("home", label, "skipped", "Apple Home is not started in this run.");
  const svc = service(status, "homekit");
  const d = service(status, "director");
  const director =
    !d ? (status.options?.director === "off" ? "the director is not started in this run" : "")
    : d.state === "running" ? "the director is running"
    : d.state === "skipped" ? "a director the frame did not start is running"
    : d.state === "failed" ? "the director stopped after a failure (see kiosk/logs/director.log)"
    : "the director is starting";
  const tail = director ? `; ${director}` : "";
  if (hk.installed === false) return check("home", label, "problem", `The HomeKit service is not installed, so the frame is not in Apple Home${tail}.`);
  if (!svc || svc.state === "starting" || svc.state === "waiting") return check("home", label, "waiting", `Apple Home is starting${tail}.`);
  if (svc.state === "failed") return check("home", label, "problem", `The HomeKit service stopped after a failure (see kiosk/logs/homekit.log)${tail}.`);
  if (svc.state !== "running") return check("home", label, "problem", `The HomeKit service is ${short(svc.note || svc.state, 60)}${tail}.`);
  const bits = [];
  if (hk.advertised === false) bits.push("not visible on the home network yet");
  else bits.push(`shown as "${short(hk.name ?? "Living Frame", 40)}"`);
  if (fin(hk.paired) && hk.paired > 0) bits.push(`paired with ${hk.paired} Home ${hk.paired === 1 ? "app" : "apps"}`);
  else if (hk.paired === 0) bits.push("not paired yet");
  if (hk.directorLink === false) bits.push("no link to the director (AI Mode and Lively show No Response)");
  const text = `${bits.join(", ")}${tail}.`;
  return check("home", label, hk.advertised === false ? "waiting" : "ok", text.charAt(0).toUpperCase() + text.slice(1));
}

function result(fields) {
  const { verdict, source } = fields;
  return {
    v: READY_VERSION,
    running: fields.running,
    verdict,
    canCloseLid: !source?.requiresOpenLid && (verdict === "ready" || verdict === "ready_without_camera"),
    source: source?.active ?? null,
    sourceLabel: source?.label ?? null,
    requiresOpenLid: source?.requiresOpenLid === true,
    goUsable: fields.goUsable === true,
    headline: fields.headline,
    detail: fields.detail ?? null,
    checks: fields.checks ?? [],
    sinceStartMs: fields.sinceStartMs ?? null,
  };
}

/**
 * The verdict for a status object as `/kiosk/status` returns it (or `{ running: false }`, or
 * `{ running: true, answering: false, startedAt }` when the launcher runs but does not answer).
 * Pure: the same inputs always give the same answer.
 */
export function judgeReady(status, now = Date.now(), t = READY_TIMING) {
  const s = obj(status);
  if (!s || s.running !== true) {
    return result({ running: false, verdict: "stopped", headline: "The frame is not running.", detail: "Start it with the Dock icon, or with ./frame start --detach in Terminal." });
  }
  const since = sinceStart(s, now);
  const source = s.source;
  if (s.answering === false) {
    if (since === null || since < t.answerGraceMs) {
      return result({ running: true, verdict: "starting", headline: "Starting: waiting for the frame to answer.", sinceStartMs: since, source });
    }
    return result({
      running: true,
      verdict: "blocked",
      headline: "Do not close the laptop yet: the frame is not answering.",
      detail: "Its process is running, but its page server does not answer. Try stopping the frame and starting it again.",
      sinceStartMs: since,
      source,
    });
  }

  const go = goCheck(s, since, t);
  const hologram = hologramCheck(s, since, now, t, go.state);
  const sensors = sinceSensorsStart(s, since, now); // the camera and microphone wait from here
  const camera = source?.cameraEnabled === false
    ? check("camera", "Camera", "skipped", "The camera is switched off in the page settings.")
    : source?.camera === "device" ? deviceCheck(s, sensors, t, "camera") : cameraCheck(s, since, t, sensors);
  const microphone = source?.micEnabled === false
    ? check("microphone", "Microphone", "skipped", "The microphone is switched off in the page settings.")
    : source?.mic === "device" ? deviceCheck(s, sensors, t, "microphone")
    : microphoneCheck(s, sensors, t, camera.state, source?.camera === "device" || source?.cameraEnabled === false || camera.cause === "laptop");
  const power = powerCheck(s, since, t, source?.requiresOpenLid);
  const home = homeCheck(s);
  const all = [go, hologram, camera, microphone, power, home];
  const decisive = [go, hologram, camera, microphone, power]; // home is for information only

  const blockers = decisive.filter((c) => c.state === "problem" && c.blocks);
  const waiting = decisive.filter((c) => c.state === "waiting");
  const notes = [];
  const goUsable = go.state === "ok" && hologram.state === "ok";
  let verdict;
  let headline;
  let detail = null;
  if (blockers.length) {
    verdict = "blocked";
    headline = `Do not close the laptop yet: ${blockers[0].short}`;
    detail = blockers[0].text;
    if (blockers.length > 1) detail += ` Also: ${blockers.slice(1).map((c) => c.short).join(" ")}`;
  } else if (waiting.length) {
    verdict = "starting";
    headline = `Starting: ${waiting[0].short}`;
    detail = waiting[0].text;
  } else {
    const camProblem = camera.state === "problem";
    const micProblem = microphone.state === "problem";
    verdict = camProblem || micProblem ? "ready_without_camera" : "ready";
    headline = "You can close the laptop now.";
    if (power.lid) headline += ` ${power.lid}`; // on battery: the time left
    if (source?.requiresOpenLid) {
      headline = "The cat is showing on the Go. Keep the laptop lid open for the selected inputs.";
      for (const sensor of [camera, microphone]) {
        if (sensor.state === "problem") notes.push(sensor.text);
      }
    } else if (camera.cause === "laptop" || microphone.cause === "laptop") {
      const both = camera.cause === "laptop" && microphone.cause === "laptop";
      const [what, verb] = both ? ["camera and microphone", "see or hear"] : camera.cause === "laptop" ? ["camera", "see"] : ["microphone", "hear"];
      headline += ` The page is using the laptop's ${what}, so with the lid shut the cat will not ${verb} anyone.`;
      for (const sensor of [camera, microphone]) {
        if (sensor.state === "problem") notes.push(sensor.text);
      }
    } else if (camProblem) {
      const why = {
        settings: "The camera settings have a problem, so the cat will not see or hear anyone.",
        page: "The camera's pictures are not reaching the cat, so it will not see or hear anyone.",
        unknown: "The camera's state cannot be read, so the cat may not see or hear anyone.",
      }[camera.cause] ?? "The camera could not be reached, so the cat will not see or hear anyone.";
      headline += ` ${why}`;
      if (camera.localNetwork) notes.push(LOCAL_NETWORK_WHERE);
      notes.push("Everything else works.");
    } else if (micProblem) {
      headline += " The camera's sound is not arriving, so the cat will not hear anyone.";
      notes.push("Everything else works.");
    }
    if (camera.state === "skipped") notes.push(`${camera.text.replace(/\.$/, "")}, so the cat will not see or hear anyone.`);
    if (power.state === "problem") notes.push(power.text);
    detail = notes.length ? notes.join(" ") : null;
  }
  if (source?.requiresOpenLid && (verdict === "blocked" || verdict === "starting")) {
    detail = [detail, "Keep the laptop lid open for the selected inputs."].filter(Boolean).join(" ");
  }
  // `short`, `blocks`, `cause` and `localNetwork` are working notes; the JSON keeps id, label, state, text.
  const checks = all.map(({ id, label, state, text }) => ({ id, label, state, text }));
  return result({ running: true, verdict, headline, detail, checks, sinceStartMs: since, source, goUsable });
}

const MARK = { ok: "ok     ", waiting: "waiting", problem: "PROBLEM", skipped: "skipped" };

/** The answer in plain lines for the terminal. */
export function readyLines(r) {
  const lines = [r.headline];
  if (r.sourceLabel) lines.push(`Sensors: ${r.sourceLabel}.`);
  if (r.detail) lines.push(r.detail);
  for (const c of r.checks ?? []) lines.push(`  ${MARK[c.state] ?? c.state}  ${c.label}: ${c.text}`);
  return lines;
}

export function readyExitCode(r) {
  return EXIT_CODES[r?.verdict] ?? 1;
}
