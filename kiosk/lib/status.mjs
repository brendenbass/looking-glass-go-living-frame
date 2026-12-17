// Turning the launcher's status into plain sentences for `frame status`.

import { waveLine } from "./activity.mjs";
import { timeLeft } from "./power.mjs";

export function duration(ms) {
  if (ms === null || ms === undefined || !Number.isFinite(ms)) return "unknown";
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  if (h < 48) return `${h} h ${m % 60} min`;
  return `${Math.floor(h / 24)} days`;
}

function clock(epochMs) {
  if (!epochMs) return "unknown";
  const d = new Date(epochMs);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

function child(status, name) {
  return (status.services ?? []).find((c) => c.name === name) ?? null;
}

function childLine(c) {
  if (!c) return "not part of this run";
  switch (c.state) {
    case "running":
      return `running (pid ${c.pid}${c.uptimeMs !== null ? `, up ${duration(c.uptimeMs)}` : ""}${c.healthy === false ? ", not answering yet" : ""})`;
    case "starting":
      return "starting";
    case "waiting":
      return c.note || `waiting to start again${c.nextStartInMs !== null ? ` in ${duration(c.nextStartInMs)}` : ""}`;
    case "skipped":
      return c.note || "not started";
    case "gated":
      return c.note || "waiting";
    case "failed":
      return `stopped after a failure (${c.note || "see its log"})`;
    case "disabled":
      return "switched off";
    case "stopped":
      return "stopped";
    default:
      return c.state;
  }
}

/**
 * fileNow: whether kiosk/camera.local.env exists at the moment status is read (true, false, or
 * undefined when not known). The launcher only knows what was there when it started, so with a
 * file made later (or a launcher from before `switchedOff` started with --no-camera) its "not
 * there" would be untrue now.
 */
function cameraLine(cam, fileNow) {
  if (!cam) return "not part of this run";
  if (cam.switchedOff) return `switched off for this run (${cam.switchedOff})`;
  if (!cam.fileExists && !cam.fake && fileNow === true) {
    return "not used in this run (kiosk/camera.local.env is there now, but the frame did not use it when it started; restart the frame to use the camera)";
  }
  if (!cam.fileExists && !cam.fake) return "no camera set up (kiosk/camera.local.env does not exist; see kiosk/README.md)";
  if (!cam.enabled) return `the camera settings have a problem: ${(cam.problems ?? []).join("; ")}`;
  const parts = [`${cam.state}`, `from ${cam.address}`];
  if (cam.source === "fallback") parts.push("(using the fallback stream)");
  if (cam.stream) {
    const how =
      cam.stream.mode === "passthrough"
        ? "served as it is"
        : `picture ${cam.stream.videoAction === "copy" ? "copied" : "re-encoded to H.264"}, sound ${cam.stream.audioAction === "opus" ? "converted to Opus" : cam.stream.audioAction}`;
    parts.push(`(camera sends ${cam.stream.cameraVideo} with sound ${cam.stream.cameraAudio}; ${how})`);
  }
  if (cam.fps) parts.push(`${cam.fps} fps`);
  if (cam.probe?.error && cam.state !== "pictures arriving") parts.push(`last problem: ${cam.probe.error}`);
  if (cam.watchdogRestarts) parts.push(`${cam.watchdogRestarts} pull restart${cam.watchdogRestarts === 1 ? "" : "s"}`);
  return parts.join(" ");
}

function chromeLine(ch) {
  if (!ch || !ch.enabled) return "not launched in this run (--no-chrome)";
  const hb = ch.heartbeat ?? {};
  const bits = [];
  if (ch.pid) bits.push(`running (pid ${ch.pid}${ch.mode === "headless" ? ", headless test mode" : ""})`);
  else bits.push(ch.note || ch.state);
  if (ch.pid) {
    if (hb.lastAgoMs === null) bits.push("no heartbeat from the page yet");
    else bits.push(`last heartbeat ${duration(hb.lastAgoMs)} ago`);
    if (hb.pixelExact === true) bits.push("full screen, pixel exact");
    if (hb.pixelExact === false) bits.push(`NOT pixel exact for ${duration(hb.notExactForMs)}`);
    // From chrome.mjs: is the kiosk the window the Go shows (and frontmost, with the lid shut)?
    if (ch.front?.inFront === true) bits.push("in front");
    if (ch.front?.inFront === false) {
      const why = ch.front.showingOnGo === false ? "the Go is showing something else" : `${ch.front.frontmost?.name ?? "another app"} is in front`;
      bits.push(`NOT in front (${why}${ch.front.notInFrontForMs ? ` for ${duration(ch.front.notInFrontForMs)}` : ""})`);
    }
    // Lid shut only (the Go is the only screen): is the system pointer hidden over the cat?
    // With another screen the pointer is the owner's. A launcher from before this reports nothing.
    if (ch.front?.onlyScreen === true) {
      if (ch.front.pointerHidden === true) bits.push("pointer hidden");
      else if (ch.front.pointerHidden === false) bits.push("POINTER SHOWING");
      else if (ch.front.pointerHidden === null) bits.push("pointer state unknown");
    }
  }
  if (ch.relaunches) bits.push(`relaunched ${ch.relaunches} time${ch.relaunches === 1 ? "" : "s"} (last: ${ch.lastRelaunchReason})`);
  if (ch.otherPage && ch.otherPage.agoMs < 30_000) {
    const w = ch.otherPage.window;
    bits.push(`(another page${w ? `, ${w.innerWidth} x ${w.innerHeight} at ${w.devicePixelRatio}x,` : ""} also sends heartbeats, probably the dev server's page on 5173; it is ignored)`);
  }
  return bits.join(", ");
}

function pageLine(body) {
  if (!body) return "no heartbeat received yet";
  const bits = [];
  if (body.hologram) bits.push(`hologram ${body.hologram}${body.hologramError ? ` (${body.hologramError})` : ""}`);
  if (Number.isFinite(body.fps)) bits.push(`${body.fps} fps`);
  if (body.window) bits.push(`${body.window.innerWidth} x ${body.window.innerHeight} at ${body.window.devicePixelRatio}x`);
  if (body.camera) bits.push(`camera ${body.camera}${body.cameraError ? ` (${body.cameraError})` : ""}`);
  if (body.mic) bits.push(`microphone ${body.mic}${body.micError ? ` (${body.micError})` : ""}`);
  if (body.director) bits.push(`director ${body.director}`);
  if (body.cat && typeof body.cat === "object") bits.push(`cat ${body.cat.entry ?? "?"} doing ${body.cat.action ?? "?"}${body.cat.drawn === false ? " (not drawn)" : ""}`);
  if (body.visible === false) bits.push("page is hidden");
  return bits.join(", ");
}

const fin = (v) => typeof v === "number" && Number.isFinite(v);
/** Milliseconds in plain numbers: one decimal below 20 (so 16.7, a 60 fps frame, reads as such), whole above. */
const ms = (v) => (v < 20 ? String(Math.round(v * 10) / 10) : String(Math.round(v)));

function modelPart(name, t) {
  if (!t || typeof t !== "object") return null;
  const status = typeof t.status === "string" && t.status ? t.status : "unknown";
  if (status !== "ready") return `${name} ${status}`;
  const rate = fin(t.rateHz) ? Math.round(t.rateHz) : null;
  if (rate === null) return name;
  return rate > 0 && fin(t.avgMs) ? `${name} ${rate}/s at ${ms(t.avgMs)} ms` : `${name} ${rate}/s`;
}

function framesPart(f) {
  if (!f || typeof f !== "object" || !fin(f.avgMs)) return "";
  const bits = [`${ms(f.avgMs)} ms usual`];
  if (fin(f.p95Ms)) bits.push(`1 in 20 at ${ms(f.p95Ms)} ms or more`);
  if (fin(f.worstMs)) bits.push(`slowest ${ms(f.worstMs)} ms`);
  return ` Frames: ${bits.join(", ")}.`;
}

/**
 * What reading the camera costs, from the page's heartbeat (`senses`, `frame`), in one line; null
 * when the page does not send `senses` (a page built before 2026-11-27).
 */
export function cameraReadingLine(body) {
  if (!body || typeof body !== "object" || body.senses === undefined) return null;
  const s = body.senses;
  if (s === null || typeof s !== "object") return `Camera reading: none (the page is not reading the camera).${framesPart(body.frame)}`;
  const head = [];
  if (fin(s.people)) head.push(s.people === 0 ? "nobody in view" : s.people === 1 ? "1 person" : `${s.people} people`);
  if (fin(s.sourceFps)) head.push(`${Math.round(s.sourceFps)} camera frames a second`);
  const models = ["pose", "gestures", "faces"].map((n) => modelPart(n, s.tasks?.[n])).filter(Boolean);
  let text = head.join(", ");
  if (models.length) text += `${text ? "; " : ""}${models.join(", ")}${s.delegate === "GPU" || s.delegate === "CPU" ? ` (${s.delegate})` : ""}`;
  if (fin(s.inferenceMsPerSecond)) text += `${text ? "; " : ""}${Math.round(s.inferenceMsPerSecond)} ms of every second`;
  return `Camera reading: ${text || "no numbers yet"}.${framesPart(body.frame)}`;
}

/** The page settings the launcher added to the kiosk address; null for a launcher from before them. */
export function pageSettingsLine(page) {
  if (!page || typeof page !== "object" || !Array.isArray(page.settings)) return null;
  if (page.settings.length === 0) return "Page settings: none (the page uses its own defaults).";
  const groups = [];
  for (const from of ["frame.config.json", "sensor choice", "--page"]) {
    const these = page.settings.filter((s) => s.from === from).map((s) => `${s.name}=${s.value}`);
    if (these.length) groups.push(`${these.join(", ")} from ${from}`);
  }
  return `Page settings: ${groups.join("; ")}.`;
}

function powerLine(p) {
  if (!p) return "unknown";
  const pct = p.percent !== null && p.percent !== undefined ? ` (${p.percent} %)` : "";
  // macOS set not to sleep with the lid shut (SleepDisabled, read only): battery is fine.
  if (p.source === "battery" && p.settings?.sleepDisabled === true) {
    const left = timeLeft(p.remainingMin);
    return `on battery${pct}${left ? `, about ${left} left` : ""}; the Mac is set to stay awake with the lid shut`;
  }
  const src = p.source === "ac" ? "on the power adapter" : p.source === "battery" ? "ON BATTERY (connect the power adapter; with the lid shut the Mac needs it)" : "unknown";
  return `${src}${pct}`;
}

/** The HomeKit service in plain words: the process, then what Home can see. */
export function homekitLine(c, info) {
  if (c.state !== "running") return childLine(c);
  const bits = [childLine(c)];
  if (info) {
    if (info.advertised) bits.push(`"${info.name}" is advertised on your home network (HomeKit port ${info.port})`);
    if (info.paired > 0) bits.push(`paired with ${info.paired} Home ${info.paired === 1 ? "app" : "apps"}`);
    else if (info.paired === 0) bits.push("not paired yet (./frame homekit shows how to add it)");
    if (info.directorLink === false) bits.push("no link to the director (AI Mode and Lively show No Response)");
    if (info.statusesOk === false) bits.push("the page's statuses cannot be read (Hologram, Camera and Microphone read Off in Home)");
  }
  return bits.join(", ");
}

/**
 * The plain-words status, one line per part. here: what the reader of the status sees on this Mac
 * right now ({ cameraFileExistsNow }); optional.
 */
export function statusLines(s, here = {}) {
  if (!s || !s.running) {
    const lines = ["The frame is not running."];
    if (s?.stale) lines.push(`(A PID file was left behind by an earlier run; it has been ignored.)`);
    lines.push("Start it with ./frame start --detach (or ./frame start to watch it in this window).");
    return lines;
  }
  const lines = [];
  lines.push(`The frame is running (pid ${s.pid}, started ${clock(s.startedAt)}, up ${duration(s.uptimeMs)}).`);
  lines.push(`  Page server: ${s.web?.url ?? "?"}, serving ${s.web?.siteShown ?? "?"}${s.web?.siteOk === false ? " (NOT BUILT: run ./frame build)" : ""}.`);
  const d = child(s, "director");
  const live = s.options?.live;
  if (s.options?.director === "off" || !d) lines.push("  Director: not started by the frame in this run (--no-director).");
  else if (d.state === "skipped") lines.push(`  Director: ${d.note || "not started"} (the frame leaves it alone and does not know its mode).`);
  else if (s.options?.director === "frame") lines.push(`  Director: AI-ready, started with AI mode off; ${childLine(d)}.`);
  // A launcher from before HomeKit (still running) reports mock or live.
  else lines.push(`  Director: ${live ? "LIVE mode, spends money on Cerebras calls" : "mock mode (free)"}; ${childLine(d)}.`);
  if (s.ai?.line) lines.push(`  AI mode: ${s.ai.line}`);
  if (s.activity?.line) lines.push(`  Activity: ${s.activity.line}`);
  const hk = child(s, "homekit");
  if (s.options?.homekit === "off") lines.push("  HomeKit: not started in this run (--no-homekit).");
  else if (hk) lines.push(`  HomeKit: ${homekitLine(hk, s.homekit)}.`);
  if (s.source) lines.push(`  Sensors: ${s.source.label.replace(/\.$/, "")}.${s.source.requiresOpenLid ? " Keep the laptop lid open for the selected inputs." : ""}`);
  const relayLabel = s.source?.camera === "device" ? "Aqara relay" : "Camera";
  lines.push(`  ${relayLabel}: ${cameraLine(s.camera, here.cameraFileExistsNow)}.`);
  lines.push(`  Keep awake: ${child(s, "keep-awake")?.state === "running" ? "on (the display will not sleep while the frame runs)" : childLine(child(s, "keep-awake"))}.`);
  const ch = s.chrome;
  if (ch && ch.mode === "window") {
    lines.push(`  Looking Glass Go: ${ch.go ? `${ch.go.name}, ${ch.go.width} x ${ch.go.height} at ${ch.go.left}, ${ch.go.top}` : "NOT FOUND (plug it in; the frame checks every few seconds)"}.`);
    if (ch.locked === true) lines.push("  Screen: LOCKED. Nothing shows on the Go until someone unlocks the Mac.");
  }
  lines.push(`  Chrome on the Go: ${chromeLine(ch)}.`);
  lines.push(`  Page: ${pageLine(s.heartbeat?.body)}${s.heartbeat?.receivedAgoMs !== null && s.heartbeat?.receivedAgoMs !== undefined ? ` (${duration(s.heartbeat.receivedAgoMs)} ago)` : ""}.`);
  const reading = cameraReadingLine(s.heartbeat?.body);
  if (reading) lines.push(`  ${reading}`);
  // The page's wave record (senses.wave, from 2026-11-28); a page that sends none gets no line.
  const waves = waveLine(s.heartbeat?.body, s.heartbeat?.receivedAgoMs ?? 0);
  if (waves) lines.push(`  ${waves}`);
  const settings = pageSettingsLine(s.page);
  if (settings) lines.push(`  ${settings}`);
  for (const c of (s.services ?? []).filter((c) => c.extra)) lines.push(`  ${c.name}: ${childLine(c)}.`);
  lines.push(`  Power: ${powerLine(s.power)}.`);
  const problems = [...(s.problems ?? [])];
  if (problems.length) {
    lines.push("Things to look at:");
    for (const p of problems) lines.push(`  - ${p}`);
  }
  return lines;
}
