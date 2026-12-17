// The camera relay: MediaMTX pulls the camera once, ffprobe checks what it sends, and an
// ffmpeg "worker" either converts the sound (and if needed the picture) for browsers or,
// when nothing needs converting, just watches that pictures keep arriving.
//
//   G100 --RTSP/TCP--> MediaMTX "camraw" --(as is)--------------------> page via WHEP
//                                         \--ffmpeg: AAC -> Opus--> "cam" --> page via WHEP
//
// A watchdog restarts the pull when no new picture has arrived for about 10 s and, after
// repeated failures, tries the fallback address (the 360p stream) for a while.

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { BIN, CAMERA_TIMING, RELAY } from "./config.mjs";
import { mediamtxEnv, mediamtxYaml, relayRtspUrl, relayWhepUrl } from "./mediamtx.mjs";
import { run } from "./procs.mjs";

const WEBRTC_AUDIO = new Set(["opus", "pcm_mulaw", "pcm_alaw"]);

/**
 * What to do with the stream as relayed. Browsers take H.264 video and Opus or G.711 sound
 * over WebRTC. Returns { ok, mode: "passthrough"|"convert", video: "copy"|"encode",
 * audio: "copy"|"opus"|"none", summary } or { ok: false, reason }.
 */
export function decideRelayMode(streams) {
  const list = Array.isArray(streams) ? streams : [];
  const v = list.find((s) => s.codec_type === "video");
  const a = list.find((s) => s.codec_type === "audio");
  if (!v) return { ok: false, reason: "the camera stream has no picture" };
  const videoOk = v.codec_name === "h264";
  let audioOk = true;
  if (a) {
    audioOk = WEBRTC_AUDIO.has(a.codec_name);
    // G.711 over WebRTC is 8 kHz only.
    if (audioOk && a.codec_name !== "opus" && Number(a.sample_rate) && Number(a.sample_rate) !== 8000) audioOk = false;
  }
  const summary = {
    video: `${v.codec_name}${v.profile ? ` (${v.profile})` : ""}${v.width ? ` ${v.width}x${v.height}` : ""}`,
    audio: a ? `${a.codec_name}${a.sample_rate ? ` ${a.sample_rate} Hz` : ""}${a.channels ? ` ${a.channels} ch` : ""}` : "none",
    bFrames: Number(v.has_b_frames) || 0,
  };
  if (videoOk && audioOk) return { ok: true, mode: "passthrough", video: "copy", audio: a ? "copy" : "none", summary };
  return { ok: true, mode: "convert", video: videoOk ? "copy" : "encode", audio: !a ? "none" : audioOk ? "copy" : "opus", summary };
}

const INPUT_FLAGS = [
  "-fflags", "nobuffer",
  "-flags", "low_delay",
  "-analyzeduration", "1000000",
  "-probesize", "500000",
  "-rtsp_transport", "tcp",
  "-timeout", "5000000",
];

const COMMON = ["-hide_banner", "-nostdin", "-loglevel", "warning", "-nostats", "-progress", "pipe:1", "-stats_period", "1"];

export function probeArgs() {
  return [
    "-v", "error",
    "-rtsp_transport", "tcp",
    "-timeout", "5000000",
    "-analyzeduration", "2000000",
    "-probesize", "1000000",
    "-show_entries", "stream=index,codec_type,codec_name,profile,width,height,has_b_frames,sample_rate,channels,r_frame_rate",
    "-of", "json",
    relayRtspUrl(RELAY.rawPath),
  ];
}

/** ffmpeg arguments for the worker in the given mode. */
export function workerArgs(decision) {
  const input = [...COMMON, ...INPUT_FLAGS, "-i", relayRtspUrl(RELAY.rawPath)];
  if (decision.mode === "passthrough") {
    // Only watches: copies the picture to nowhere and reports each frame.
    return [...input, "-map", "0:v:0", "-c", "copy", "-f", "null", "-"];
  }
  const video =
    decision.video === "copy"
      ? ["-map", "0:v:0", "-c:v", "copy"]
      : [
          "-map", "0:v:0",
          "-c:v", "h264_videotoolbox",
          "-realtime", "1",
          "-prio_speed", "1",
          "-allow_sw", "1",
          "-profile:v", "constrained_baseline",
          "-bf", "0",
          "-b:v", "2500k",
          "-force_key_frames", "expr:gte(t,n_forced*1)",
          "-pix_fmt", "yuv420p",
        ];
  const audio =
    decision.audio === "none"
      ? ["-an"]
      : decision.audio === "copy"
        ? ["-map", "0:a:0?", "-c:a", "copy"]
        : ["-map", "0:a:0?", "-c:a", "libopus", "-ac", "1", "-ar", "48000", "-b:a", "32k", "-application", "lowdelay", "-frame_duration", "20"];
  // -max_interleave_delta: do not hold pictures back for more than 50 ms waiting for sound.
  return [...input, ...video, ...audio, "-max_interleave_delta", "50000", "-f", "rtsp", "-rtsp_transport", "tcp", relayRtspUrl(RELAY.pagePath)];
}

/**
 * The fake camera: a moving test pattern with a seconds counter, a strip of 24 cells that
 * spell the wall clock (epoch ms mod 2^24, bit k bright = set; cell k at x = 158 + 40k,
 * y = 600..660) so the page can measure the delay, and an AAC tone that beeps on and off
 * every half second. 1280x720, 15 fps, H.264 constrained baseline, keyframe every second.
 */
export function fakeCameraArgs({ startEpochMs, video = "h264", audio = "aac", publishUrl }) {
  const S = Math.round(startEpochMs);
  const strip =
    `color=c=black:size=964x60:rate=15,format=gray,` +
    `geq=lum='if(lt(Y,8)+gt(Y,51)+lt(mod(X,40),4),0,if(mod(floor((${S}+T*1000)/pow(2,floor(X/40))),2),255,40))'`;
  const tone = "aevalsrc='0.4*sin(2*PI*880*t)*lt(mod(t,1),0.5)':s=16000:c=mono";
  const v =
    video === "hevc"
      ? ["-c:v", "hevc_videotoolbox", "-realtime", "1", "-allow_sw", "1", "-bf", "0", "-g", "15", "-b:v", "1500k"]
      : [
          "-c:v", "libx264",
          "-preset", "veryfast",
          "-tune", "zerolatency",
          "-profile:v", "baseline",
          "-pix_fmt", "yuv420p",
          "-g", "15",
          "-keyint_min", "15",
          "-sc_threshold", "0",
          "-bf", "0",
          "-b:v", "1500k",
          "-maxrate", "1500k",
          "-bufsize", "750k",
        ];
  return [
    ...COMMON,
    // -readrate_initial_burst 0: ffmpeg 8 otherwise sends the first 0.5 s at once, which
    // would put the picture's clock ahead of the wall clock.
    "-re", "-readrate_initial_burst", "0", "-f", "lavfi", "-i", "testsrc=size=1280x720:rate=15",
    "-re", "-readrate_initial_burst", "0", "-f", "lavfi", "-i", strip,
    "-re", "-readrate_initial_burst", "0", "-f", "lavfi", "-i", tone,
    "-filter_complex", "[0:v][1:v]overlay=x=158:y=600:shortest=1,format=yuv420p[v]",
    "-map", "[v]",
    "-map", "2:a",
    ...v,
    ...(audio === "opus"
      ? ["-c:a", "libopus", "-b:a", "32k", "-ar", "48000", "-ac", "1", "-application", "lowdelay"]
      : ["-c:a", "aac", "-b:a", "48k", "-ar", "16000", "-ac", "1"]),
    "-f", "rtsp", "-rtsp_transport", "tcp",
    publishUrl,
  ];
}

/** MediaMTX's and ffprobe's camera errors in plain words (the original is kept in brackets). */
export function explainCameraError(raw) {
  const t = String(raw ?? "").trim();
  if (!t) return "";
  const rules = [
    [/401|unauthori[sz]ed|authentication/i, "the camera refused the username or password"],
    [/404|not found/i, "the camera has no stream at that address (check the ending, for example /ch2)"],
    [/no route to host|host is down|network is unreachable/i, "the camera cannot be reached (if it is on and the address is right, macOS may be blocking local network access for this program)"],
    [/i\/o timeout|timed out|timeout/i, "the camera did not answer in time (is it on, and is RTSP LAN Preview on?)"],
    [/connection refused/i, "the camera refused the connection (is RTSP LAN Preview on, and is the port right?)"],
    [/EOF/, "the camera closed the stream"],
  ];
  for (const [re, words] of rules) if (re.test(t)) return `${words} [${t.slice(0, 120)}]`;
  return t.slice(0, 200);
}

/**
 * Which address to pull next. Pure.
 * state: { current: "main"|"fallback", failures, hasFallback, fallbackSince, now }
 */
export function chooseSource(state, timing = CAMERA_TIMING) {
  const { current, failures, hasFallback, fallbackSince, now } = state;
  if (!hasFallback) return { source: "main", reason: null };
  if (current === "main" && failures >= timing.failuresBeforeFallback) {
    return { source: "fallback", reason: `the main stream failed ${failures} times in a row` };
  }
  if (current === "fallback" && failures >= timing.failuresBeforeFallback) {
    return { source: "main", reason: "the fallback stream is failing too" };
  }
  if (current === "fallback" && fallbackSince !== null && now - fallbackSince >= timing.fallbackHoldMs) {
    return { source: "main", reason: "trying the main stream again" };
  }
  return { source: current, reason: null };
}

/** Watchdog decision. Pure. Returns null or a reason string for restarting the pull. */
export function stallReason({ now, mtxStartedAt, lastFrameAt, lastRestartAt }, timing = CAMERA_TIMING) {
  if (mtxStartedAt === null) return null;
  if (now - mtxStartedAt < timing.startGraceMs) return null;
  if (lastRestartAt !== null && now - lastRestartAt < timing.startGraceMs) return null;
  if (lastFrameAt === null || lastFrameAt < mtxStartedAt) return `no picture from the camera within ${Math.round(timing.startGraceMs / 1000)} s`;
  if (now - lastFrameAt > timing.noVideoMs) return `no new picture for ${Math.round((now - lastFrameAt) / 1000)} s`;
  return null;
}

export class CameraRelay {
  /**
   * camera: result of readCameraConfig() (may be unconfigured)
   * fake: false | "h264" (H.264 + AAC) | "hevc" (H.265 + AAC) | "opus" (H.264 + Opus)
   */
  constructor({ camera, fake = false, logger, runDir, webPort, timing = CAMERA_TIMING }) {
    this.logger = logger;
    this.runDir = runDir;
    this.webPort = webPort;
    this.timing = timing;
    this.fake = fake;
    this.fakeCreds = fake ? { user: "fakecam", pass: crypto.randomBytes(9).toString("base64url") } : null;
    if (fake) {
      const url = `rtsp://${this.fakeCreds.user}:${this.fakeCreds.pass}@${RELAY.host}:${RELAY.rtspPort}/${RELAY.fakeSourcePath}`;
      this.camera = {
        present: true,
        configured: true,
        main: { url, display: `rtsp://***@${RELAY.host}:${RELAY.rtspPort}/${RELAY.fakeSourcePath} (fake camera)` },
        fallback: null,
        fovDeg: null,
        problems: [],
        notes: [],
        secrets: [this.fakeCreds.pass],
      };
    } else {
      this.camera = camera;
    }
    // Set when this run leaves the camera out on purpose (--no-camera, a test instance): the
    // reason, so status does not say the camera file is missing when it is not.
    this.switchedOff = !fake && camera?.switchedOff ? String(camera.switchedOff) : null;
    this.enabled = Boolean(this.camera?.configured);
    this.source = "main";
    this.failures = 0;
    this.fallbackSince = null;
    this.mtxStartedAt = null;
    this.lastRestartAt = null;
    this.watchdogRestarts = 0;
    this.probe = { state: "waiting", error: "", at: null, inFlight: false, lastTryAt: 0 };
    this.decision = null;
    this.frames = 0;
    this.lastFrameAt = null;
    this.fpsWindow = [];
    this.fps = null;
    this.goodSince = null;
    this.fakeStartEpochMs = null;
    this.children = {};
  }

  secrets() {
    return this.camera?.secrets ?? [];
  }

  currentUrl() {
    if (this.source === "fallback" && this.camera?.fallback) return this.camera.fallback.url;
    return this.camera?.main?.url ?? "";
  }

  currentDisplay() {
    if (this.source === "fallback" && this.camera?.fallback) return this.camera.fallback.display;
    return this.camera?.main?.display ?? "";
  }

  writeConfig() {
    fs.mkdirSync(this.runDir, { recursive: true, mode: 0o700 });
    const file = path.join(this.runDir, "mediamtx.yml");
    fs.writeFileSync(file, mediamtxYaml({ fake: this.fakeCreds, webPort: this.webPort }), { mode: 0o600 });
    fs.chmodSync(file, 0o600);
    return file;
  }

  /** The service specs for the supervisor. Empty when there is no camera. */
  specs() {
    if (!this.enabled) return [];
    const configFile = this.writeConfig();
    const specs = [];
    specs.push({
      name: "camera-relay",
      description: "MediaMTX: pulls the camera once and offers it to the page (127.0.0.1 only)",
      command: BIN.mediamtx,
      args: [configFile],
      cwd: this.runDir,
      env: () => mediamtxEnv(this.currentUrl()),
      health: { type: "tcp", port: RELAY.webrtcHttpPort },
      restart: { policy: "always", backoffMs: [1000, 2000, 5000, 15000, 30000], resetAfterMs: 60_000 },
      onStart: () => this.onRelayStart(),
      onExit: () => this.onRelayExit(),
      onLine: (line) => {
        // MediaMTX prints "ERR [path camraw] [RTSP source] ..." when the camera cannot be reached.
        if (/\[path camraw\].*source\]/.test(line) && /ERR|WAR/.test(line)) this.probe.error = explainCameraError(line.replace(/^.*?\] \[RTSP source\] /, ""));
        return false;
      },
    });
    if (this.fake) {
      specs.push({
        name: "fake-camera",
        description: "Test picture and beeping sound standing in for the G100",
        command: BIN.ffmpeg,
        args: () => {
          this.fakeStartEpochMs = Date.now();
          return fakeCameraArgs({
            startEpochMs: this.fakeStartEpochMs,
            video: this.fake === "hevc" ? "hevc" : "h264",
            // "opus": nothing needs converting, so the relay serves the stream as it is.
            audio: this.fake === "opus" ? "opus" : "aac",
            publishUrl: relayRtspUrl(RELAY.fakeSourcePath),
          });
        },
        cwd: this.runDir,
        // Give MediaMTX a moment to open its port before publishing into it.
        gate: () =>
          this.children.relay?.isRunning() && this.mtxStartedAt !== null && Date.now() - this.mtxStartedAt > 1000
            ? { open: true }
            : { open: false, reason: "waiting for the camera relay" },
        restart: { policy: "always", backoffMs: [1000, 2000, 3000, 5000], resetAfterMs: 30_000 },
        onLine: (line) => /^[a-z_0-9]+=/.test(line), // progress lines stay out of the log
      });
    }
    specs.push({
      name: "camera-worker",
      description: "ffmpeg: converts the camera's sound for browsers, or watches the picture when no change is needed",
      command: BIN.ffmpeg,
      args: () => workerArgs(this.decision),
      cwd: this.runDir,
      gate: () => {
        if (!this.children.relay?.isRunning()) return { open: false, reason: "waiting for the camera relay" };
        if (!this.decision) return { open: false, reason: "waiting for the camera stream" };
        return { open: true };
      },
      restart: { policy: "always", backoffMs: [1000, 2000, 3000, 5000], resetAfterMs: 30_000 },
      onStart: () => {
        this.workerStartedAt = Date.now();
      },
      onLine: (line) => {
        const m = /^frame=(\d+)/.exec(line);
        if (m) this.onFrames(Number(m[1]));
        return /^[a-z_0-9]+=/.test(line);
      },
    });
    return specs;
  }

  attach(supervisor) {
    this.children.relay = supervisor.get("camera-relay");
    this.children.worker = supervisor.get("camera-worker");
    this.children.fake = supervisor.get("fake-camera");
  }

  onRelayStart() {
    this.mtxStartedAt = Date.now();
    this.decision = null;
    this.probe = { state: "waiting", error: "", at: null, inFlight: false, lastTryAt: Date.now() };
    this.lastFrameAt = null;
    this.frames = 0;
    this.goodSince = null;
    this.logger?.info(`camera relay pulling ${this.currentDisplay()}`);
  }

  onRelayExit() {
    this.mtxStartedAt = null;
    this.decision = null;
  }

  onFrames(count) {
    const now = Date.now();
    if (count > this.frames || (count > 0 && count < this.frames)) {
      // A smaller count means the worker restarted; any count > 0 is fresh video.
      this.lastFrameAt = now;
      if (this.goodSince === null) this.goodSince = now;
    }
    this.fpsWindow.push({ t: now, n: count });
    while (this.fpsWindow.length > 0 && now - this.fpsWindow[0].t > 5000) this.fpsWindow.shift();
    if (this.fpsWindow.length >= 2) {
      const a = this.fpsWindow[0];
      const b = this.fpsWindow[this.fpsWindow.length - 1];
      if (b.t > a.t && b.n >= a.n) this.fps = Math.round(((b.n - a.n) * 10000) / (b.t - a.t)) / 10;
    }
    this.frames = count;
  }

  async runProbe() {
    this.probe.inFlight = true;
    this.probe.lastTryAt = Date.now();
    this.probe.state = "probing";
    const r = await run(BIN.ffprobe, probeArgs(), { timeoutMs: this.timing.probeTimeoutMs });
    this.probe.inFlight = false;
    this.probe.at = Date.now();
    if (!this.children.relay?.isRunning() || this.mtxStartedAt === null) return;
    if (!r.ok) {
      this.probe.state = "failed";
      const err = (r.stderr || "").trim().split("\n").pop() || "no answer";
      this.probe.error = this.probe.error || explainCameraError(err);
      return;
    }
    let streams;
    try {
      streams = JSON.parse(r.stdout).streams;
    } catch {
      this.probe.state = "failed";
      this.probe.error = "the stream check gave an unreadable answer";
      return;
    }
    const d = decideRelayMode(streams);
    if (!d.ok) {
      this.probe.state = "failed";
      this.probe.error = d.reason;
      return;
    }
    this.probe.state = "ok";
    this.probe.error = "";
    this.probe.streams = streams;
    this.decision = d;
    const what =
      d.mode === "passthrough"
        ? "served as it is"
        : `converted (picture ${d.video === "copy" ? "copied" : "re-encoded to H.264"}, sound ${d.audio === "opus" ? "to Opus" : d.audio})`;
    this.logger?.info(`camera stream is ${d.summary.video} with sound ${d.summary.audio}: ${what}`);
    if (d.summary.bFrames > 0 && d.video === "copy") {
      this.logger?.warn("the camera's H.264 may use B-frames, which browsers play poorly over WebRTC; if the picture stutters, see kiosk/HANDOFF.md");
    }
  }

  /** Called every second by the launcher. */
  tick(now = Date.now()) {
    if (!this.enabled) return;
    const relay = this.children.relay;
    if (!relay?.isRunning() || this.mtxStartedAt === null) return;
    // 1. Find out what the camera sends, once per relay start.
    if (!this.decision && !this.probe.inFlight && now - this.mtxStartedAt >= 1000 && now - this.probe.lastTryAt >= this.timing.probeEveryMs) {
      this.runProbe().catch((err) => {
        this.probe.inFlight = false;
        this.probe.state = "failed";
        this.probe.error = String(err.message ?? err);
      });
    }
    // 2. A long good run forgives earlier failures.
    if (this.lastFrameAt !== null && now - this.lastFrameAt < 3000 && this.goodSince !== null && now - this.goodSince > 60_000) {
      if (this.failures > 0) this.failures = 0;
    }
    // 3. Fallback hold over: go back to the main stream.
    const back = chooseSource({ current: this.source, failures: this.failures, hasFallback: Boolean(this.camera.fallback), fallbackSince: this.fallbackSince, now }, this.timing);
    if (back.source !== this.source && this.source === "fallback" && this.failures === 0) {
      this.switchSource(back.source, back.reason, now, 0);
      return;
    }
    // 4. Watchdog.
    const why = stallReason({ now, mtxStartedAt: this.mtxStartedAt, lastFrameAt: this.lastFrameAt, lastRestartAt: this.lastRestartAt }, this.timing);
    if (why) {
      this.failures += 1;
      const next = chooseSource({ current: this.source, failures: this.failures, hasFallback: Boolean(this.camera.fallback), fallbackSince: this.fallbackSince, now }, this.timing);
      const steps = this.timing.restartDelaysMs;
      const delay = steps[Math.min(this.failures - 1, steps.length - 1)];
      if (next.source !== this.source) {
        this.logger?.warn(`camera: ${why}; ${next.reason}`);
        this.switchSource(next.source, next.reason, now, delay);
      } else {
        this.logger?.warn(`camera: ${why}; restarting the pull${delay ? ` in ${Math.round(delay / 1000)} s` : ""} (failure ${this.failures})`);
        this.lastRestartAt = now + delay;
        this.watchdogRestarts += 1;
        relay.restart({ delayMs: delay, reason: why });
      }
    }
  }

  switchSource(source, reason, now, delayMs) {
    this.source = source;
    this.failures = 0;
    this.fallbackSince = source === "fallback" ? now : null;
    this.lastRestartAt = now + delayMs;
    this.watchdogRestarts += 1;
    this.logger?.info(`camera: switching to the ${source} stream (${reason})`);
    this.children.relay?.restart({ delayMs, reason: `switching to the ${source} stream` });
  }

  /** Where the page's WHEP offers go, or a plain sentence saying why not. */
  whepTarget() {
    if (this.switchedOff) return { ok: false, error: `The camera is switched off for this run (${this.switchedOff}).` };
    if (!this.camera?.present) return { ok: false, error: "No camera is set up: the file kiosk/camera.local.env does not exist." };
    if (!this.enabled) return { ok: false, error: `The camera settings have a problem: ${this.camera.problems.join("; ")}.` };
    if (!this.children.relay?.isRunning()) return { ok: false, error: "The camera relay is starting." };
    if (!this.decision) {
      if (this.probe.error) {
        const words = this.probe.error.replace(/\s*\[.*\]$/, "");
        return { ok: false, error: `The camera cannot be reached right now: ${words}.` };
      }
      return { ok: false, error: this.probe.state === "failed" ? "The camera cannot be reached right now." : "The camera stream is not ready yet." };
    }
    const fresh = this.lastFrameAt !== null && Date.now() - this.lastFrameAt < 5000;
    if (this.decision.mode === "convert" && !fresh) return { ok: false, error: "The camera stream is not ready yet." };
    const p = this.decision.mode === "passthrough" ? RELAY.rawPath : RELAY.pagePath;
    return { ok: true, url: relayWhepUrl(p), path: p };
  }

  plainState(now = Date.now()) {
    if (this.switchedOff) return "switched off for this run";
    if (!this.camera?.present) return "no camera set up";
    if (!this.enabled) return "camera settings have a problem";
    if (!this.children.relay?.isRunning()) return "relay starting";
    if (!this.decision) return this.probe.state === "failed" ? "camera not reachable yet" : "waiting for the camera stream";
    if (this.lastFrameAt !== null && now - this.lastFrameAt < 5000) return "pictures arriving";
    return "waiting for pictures";
  }

  status(now = Date.now()) {
    return {
      enabled: this.enabled,
      fake: this.fake || false,
      switchedOff: this.switchedOff,
      fileExists: Boolean(this.camera?.present),
      configured: Boolean(this.camera?.configured),
      problems: this.camera?.problems ?? [],
      notes: this.camera?.notes ?? [],
      state: this.plainState(now),
      source: this.source,
      address: this.enabled ? this.currentDisplay() : null,
      mainAddress: this.camera?.main?.display ?? null,
      fallbackAddress: this.camera?.fallback?.display ?? null,
      fovDeg: this.camera?.fovDeg ?? null,
      stream: this.decision
        ? {
            mode: this.decision.mode,
            videoAction: this.decision.video,
            audioAction: this.decision.audio,
            cameraVideo: this.decision.summary.video,
            cameraAudio: this.decision.summary.audio,
            bFrames: this.decision.summary.bFrames,
          }
        : null,
      probe: { state: this.probe.state, error: this.probe.error || null },
      pagePath: this.decision ? (this.decision.mode === "passthrough" ? RELAY.rawPath : RELAY.pagePath) : null,
      frames: this.frames,
      fps: this.fps,
      lastFrameAgoMs: this.lastFrameAt === null ? null : now - this.lastFrameAt,
      failures: this.failures,
      watchdogRestarts: this.watchdogRestarts,
      fallbackSince: this.fallbackSince,
      // The fake picture's clock strip is stamped from this moment (slightly before the first
      // frame really leaves ffmpeg), so a delay measured from it is an upper bound.
      fakeClock: this.fake ? { startEpochMs: this.fakeStartEpochMs } : undefined,
      ports: { rtsp: RELAY.rtspPort, webrtcHttp: RELAY.webrtcHttpPort, webrtcUdp: RELAY.webrtcUdpPort },
    };
  }
}
