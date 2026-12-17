// Stub page for the launcher's own end-to-end checks. It stands in for the real scene page:
// it reports the window's size through /kiosk/heartbeat, reads the camera through
// /camera/whep, counts video frames, measures the sound level and decodes the fake camera's
// clock strip to estimate the delay. Everything it learns goes into the heartbeat's "stub".

"use strict";

const params = new URLSearchParams(location.search);
const $ = (id) => document.getElementById(id);

const state = {
  whep: { state: "idle", attempts: 0, lastError: "", connectedAt: null, sessionUrl: null },
  video: { width: 0, height: 0, frames: 0, lastFrameAt: 0, fps: 0, rvfc: "requestVideoFrameCallback" in HTMLVideoElement.prototype },
  audio: { level: 0, history: [], swings: 0, contextState: "none", tracks: 0 },
  delay: { samples: [], lastMs: null, decodeFailures: 0, lastFailure: null },
  rafFps: 0,
};

// ---------- window size ----------
function windowInfo() {
  const dpr = window.devicePixelRatio;
  const w = window.innerWidth;
  const h = window.innerHeight;
  return {
    innerWidth: w,
    innerHeight: h,
    devicePixelRatio: dpr,
    canvasWidth: Math.round(w * dpr),
    canvasHeight: Math.round(h * dpr),
    pixelExact: w === 1440 && h === 2560 && dpr === 1,
  };
}

// ---------- frame rate of the page itself ----------
let rafCount = 0;
let rafT0 = performance.now();
function raf() {
  rafCount += 1;
  const t = performance.now();
  if (t - rafT0 >= 1000) {
    state.rafFps = Math.round((rafCount * 1000) / (t - rafT0));
    rafCount = 0;
    rafT0 = t;
  }
  requestAnimationFrame(raf);
}
requestAnimationFrame(raf);

// ---------- camera over WHEP ----------
const video = $("video");
let pc = null;
let audioCtx = null;
let analyser = null;

async function connect() {
  state.whep.attempts += 1;
  state.whep.state = "connecting";
  try {
    pc = new RTCPeerConnection();
    pc.addTransceiver("video", { direction: "recvonly" });
    pc.addTransceiver("audio", { direction: "recvonly" });
    const stream = new MediaStream();
    pc.ontrack = (ev) => {
      stream.addTrack(ev.track);
      // Chrome only feeds a remote WebRTC audio track into Web Audio if the same stream is
      // also playing in a media element; the element is muted so nothing is heard.
      video.srcObject = stream;
      video.play().catch(() => {});
      if (ev.track.kind === "audio") setupAudio(stream);
    };
    pc.onconnectionstatechange = () => {
      const s = pc.connectionState;
      if (s === "connected") {
        state.whep.state = "connected";
        state.whep.connectedAt = Date.now();
      }
      if (s === "failed" || s === "disconnected" || s === "closed") {
        state.whep.state = s;
        retrySoon(`connection ${s}`);
      }
    };
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    await new Promise((resolve) => {
      if (pc.iceGatheringState === "complete") return resolve();
      const t = setTimeout(resolve, 2000);
      pc.addEventListener("icegatheringstatechange", () => {
        if (pc.iceGatheringState === "complete") {
          clearTimeout(t);
          resolve();
        }
      });
    });
    const res = await fetch("/camera/whep", {
      method: "POST",
      headers: { "Content-Type": "application/sdp" },
      body: pc.localDescription.sdp,
    });
    if (res.status !== 201) {
      let msg = `status ${res.status}`;
      try {
        msg += `: ${(await res.json()).error}`;
      } catch {}
      throw new Error(msg);
    }
    state.whep.sessionUrl = res.headers.get("Location");
    await pc.setRemoteDescription({ type: "answer", sdp: await res.text() });
    state.whep.state = "answered";
    state.whep.lastError = "";
  } catch (err) {
    state.whep.state = "error";
    state.whep.lastError = String(err && err.message ? err.message : err);
    retrySoon(state.whep.lastError);
  }
}

let retryTimer = null;
function retrySoon(why) {
  if (retryTimer) return;
  state.whep.lastError = why;
  try {
    pc && pc.close();
  } catch {}
  retryTimer = setTimeout(() => {
    retryTimer = null;
    connect();
  }, 5000);
}

// ---------- video frames and the clock strip ----------
const canvas = $("canvas");
const ctx2d = canvas.getContext("2d", { willReadFrequently: true });
let lastDecodeAt = 0;
let fpsCount = 0;
let fpsT0 = performance.now();

function decodeClock() {
  // The fake camera draws 24 cells (40 px wide) at x = 158 + 40k, y = 600..660 in a
  // 1280 x 720 picture; cell k is bright when bit k of (epoch ms mod 2^24) is set.
  if (video.videoWidth !== 1280 || video.videoHeight !== 720) return;
  ctx2d.drawImage(video, 0, 0, 1280, 720);
  const row = ctx2d.getImageData(158, 630, 964, 1).data;
  let value = 0;
  const lums = [];
  const fail = (reason) => {
    state.delay.decodeFailures += 1;
    state.delay.lastFailure = { reason, lums: lums.map((l) => Math.round(l)) };
  };
  for (let k = 0; k < 24; k++) {
    const x = 40 * k + 22;
    const lum = (row[x * 4] + row[x * 4 + 1] + row[x * 4 + 2]) / 3;
    lums.push(lum);
    if (lum > 150) value += 2 ** k;
    else if (lum > 90) return fail(`cell ${k} is grey`);
  }
  // The separators must be dark or this is not the strip.
  const sep = (row[8] + row[9] + row[10]) / 3; // x = 2, inside the first dark separator
  if (sep > 60) return fail(`separator is bright (${Math.round(sep)})`);
  // Signed difference: the fake camera can paint its clock a frame or two early.
  let d = (Date.now() % 2 ** 24) - value;
  if (d >= 2 ** 23) d -= 2 ** 24;
  if (d < -(2 ** 23)) d += 2 ** 24;
  if (Math.abs(d) > 30000) return fail(`delay out of range (${d} ms)`);
  state.delay.lastMs = d;
  state.delay.samples.push(d);
  if (state.delay.samples.length > 30) state.delay.samples.shift();
}

function onFrame() {
  state.video.frames += 1;
  state.video.lastFrameAt = Date.now();
  state.video.width = video.videoWidth;
  state.video.height = video.videoHeight;
  fpsCount += 1;
  const t = performance.now();
  if (t - fpsT0 >= 2000) {
    state.video.fps = Math.round((fpsCount * 10000) / (t - fpsT0)) / 10;
    fpsCount = 0;
    fpsT0 = t;
  }
  if (t - lastDecodeAt > 1000) {
    lastDecodeAt = t;
    try {
      decodeClock();
    } catch (err) {
      state.delay.decodeFailures += 1;
      state.delay.lastFailure = { reason: `exception: ${err && err.message}` };
    }
  }
  video.requestVideoFrameCallback(onFrame);
}
if (state.video.rvfc) video.requestVideoFrameCallback(onFrame);

// ---------- sound level ----------
function setupAudio(stream) {
  try {
    if (!audioCtx) audioCtx = new AudioContext();
    audioCtx.resume().catch(() => {});
    const src = audioCtx.createMediaStreamSource(stream);
    analyser = audioCtx.createAnalyser();
    analyser.fftSize = 1024;
    src.connect(analyser);
    state.audio.tracks = stream.getAudioTracks().length;
  } catch (err) {
    state.audio.contextState = `error: ${err.message}`;
  }
}

const buf = new Float32Array(1024);
let wasLoud = false;
setInterval(() => {
  if (audioCtx) state.audio.contextState = audioCtx.state;
  if (!analyser) return;
  analyser.getFloatTimeDomainData(buf);
  let sum = 0;
  for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
  const rms = Math.sqrt(sum / buf.length);
  state.audio.level = Math.round(rms * 1000) / 1000;
  state.audio.history.push(state.audio.level);
  if (state.audio.history.length > 50) state.audio.history.shift();
  const loud = rms > 0.05;
  if (loud !== wasLoud) state.audio.swings += 1;
  wasLoud = loud;
  $("meter").firstElementChild.style.width = `${Math.min(100, rms * 250)}%`;
}, 100);

// ---------- heartbeat ----------
function median(a) {
  if (a.length === 0) return null;
  const s = [...a].sort((x, y) => x - y);
  return s[Math.floor(s.length / 2)];
}

function heartbeatBody() {
  const win = windowInfo();
  const h = state.audio.history;
  const videoAlive = Date.now() - state.video.lastFrameAt < 3000;
  return {
    v: 1,
    at: Date.now(),
    kiosk: params.get("kiosk") === "1",
    fps: state.rafFps,
    views: "stub",
    hologram: "unavailable",
    hologramError: null,
    window: win,
    camera: videoAlive ? "running" : state.whep.state,
    cameraError: state.whep.lastError,
    mic: analyser ? "running" : "off",
    micError: "",
    director: "not-used",
    cat: { entry: "stub", action: "none", drawn: false },
    visible: document.visibilityState === "visible",
    stub: {
      screen: { width: screen.width, height: screen.height, availWidth: screen.availWidth, availHeight: screen.availHeight },
      screenX: window.screenX,
      screenY: window.screenY,
      outerWidth: window.outerWidth,
      outerHeight: window.outerHeight,
      whep: { ...state.whep },
      video: {
        width: state.video.width,
        height: state.video.height,
        frames: state.video.frames,
        fps: state.video.fps,
        lastFrameAgoMs: state.video.lastFrameAt ? Date.now() - state.video.lastFrameAt : null,
        rvfc: state.video.rvfc,
      },
      audio: {
        level: state.audio.level,
        min5s: h.length ? Math.min(...h) : null,
        max5s: h.length ? Math.max(...h) : null,
        swings: state.audio.swings,
        contextState: state.audio.contextState,
        tracks: state.audio.tracks,
      },
      delay: {
        lastMs: state.delay.lastMs,
        medianMs: median(state.delay.samples),
        samples: state.delay.samples.length,
        decodeFailures: state.delay.decodeFailures,
        lastFailure: state.delay.lastFailure,
      },
      userAgent: navigator.userAgent,
    },
  };
}

async function sendHeartbeat() {
  try {
    await fetch("/kiosk/heartbeat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(heartbeatBody()) });
  } catch {}
}

function render() {
  const w = windowInfo();
  $("frame").className = w.pixelExact ? "" : "bad";
  $("size").textContent = `${w.innerWidth} x ${w.innerHeight} @ ${w.devicePixelRatio}x ${w.pixelExact ? "(pixel exact)" : "(NOT exact)"}`;
  $("where").textContent = `screen ${screen.width} x ${screen.height}, window at ${window.screenX}, ${window.screenY}, outer ${window.outerWidth} x ${window.outerHeight}`;
  const b = heartbeatBody().stub;
  $("info").textContent =
    `camera: ${state.whep.state} ${state.whep.lastError}\n` +
    `video: ${b.video.width} x ${b.video.height}, ${b.video.frames} frames, ${b.video.fps} fps\n` +
    `sound level: ${b.audio.level} (min ${b.audio.min5s}, max ${b.audio.max5s}), swings ${b.audio.swings}, audio ${b.audio.contextState}\n` +
    `delay: last ${b.delay.lastMs} ms, median ${b.delay.medianMs} ms over ${b.delay.samples}\n` +
    `page fps: ${state.rafFps}`;
}

setInterval(render, 500);
setInterval(sendHeartbeat, 5000);
// Report visibility changes at once (for the "is the kiosk in front" checks).
document.addEventListener("visibilitychange", () => sendHeartbeat());
setTimeout(sendHeartbeat, 1000);
if (params.get("camera") !== "0") connect();
