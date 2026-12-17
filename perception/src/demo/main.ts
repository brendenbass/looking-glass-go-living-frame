/**
 * Demo page for the perception module. Uses only the public library API plus the debug hook
 * for drawing. Nothing here records or sends anything.
 */

import {
  CLASS_LABELS,
  createPerception,
  TASK_NAMES,
  type DebugFrame,
  type Perception,
  type PerceptionEvent,
  type PerceptionStatus,
  type TaskName,
} from "../index";
import { drawMap, drawOverlay } from "./overlay";

const $ = <T extends HTMLElement>(id: string): T => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`missing #${id}`);
  return el as T;
};

const video = $<HTMLVideoElement>("video");
const overlay = $<HTMLCanvasElement>("overlay");
const map = $<HTMLCanvasElement>("map");
const startBtn = $<HTMLButtonElement>("start");
const stopBtn = $<HTMLButtonElement>("stop");
const cameraSel = $<HTMLSelectElement>("camera");
const resolutionSel = $<HTMLSelectElement>("resolution");
const delegateSel = $<HTMLSelectElement>("delegate");
const mirrorChk = $<HTMLInputElement>("mirror");
const fovInput = $<HTMLInputElement>("fov");
const pitchInput = $<HTMLInputElement>("pitch");
const freezeChk = $<HTMLInputElement>("freeze");
const pipelineEl = $<HTMLSpanElement>("pipeline");
const statusEl = $<HTMLParagraphElement>("status");
const stateEl = $<HTMLPreElement>("state");
const eventsEl = $<HTMLOListElement>("events");
const taskStatsBody = $<HTMLTableElement>("task-stats").tBodies[0]!;
const globalStatsEl = $<HTMLDListElement>("global-stats");
const taskErrorsEl = $<HTMLParagraphElement>("task-errors");
const orientationHint = $<HTMLParagraphElement>("orientation-hint");
const useCamera = $<HTMLInputElement>("use-camera");
const useMic = $<HTMLInputElement>("use-mic");
const useHeard = $<HTMLInputElement>("use-heard");
const installSpeechBtn = $<HTMLButtonElement>("install-speech");
const heardStatusEl = $<HTMLParagraphElement>("heard-status");
const meterFill = $<HTMLDivElement>("meter-fill");
const speakingEl = $<HTMLSpanElement>("speaking");
const silentEl = $<HTMLSpanElement>("silent");
const audioLevelsEl = $<HTMLSpanElement>("audio-levels");
const labelScoresBody = $<HTMLTableElement>("label-scores").tBodies[0]!;
const topClassesEl = $<HTMLParagraphElement>("top-classes");
const audioStatsEl = $<HTMLDListElement>("audio-stats");

const MAX_LOG = 200;
let perception: Perception | undefined;
let stream: MediaStream | undefined;
let micStream: MediaStream | undefined;
let lastDebug: DebugFrame | undefined;
let drawQueued = false;
let uiTimer: ReturnType<typeof setInterval> | undefined;
let audioTimer: ReturnType<typeof setInterval> | undefined;

function setStatus(text: string, isError = false): void {
  statusEl.textContent = text;
  statusEl.classList.toggle("error", isError);
}

function fov(): number {
  const v = Number(fovInput.value);
  return v > 1 && v < 179 ? v : 70;
}

function pitch(): number {
  const v = Number(pitchInput.value);
  return Number.isFinite(v) ? v : 0;
}

function showStatus(s: PerceptionStatus, log: boolean): void {
  pipelineEl.className = `pipeline ${s.state}`;
  pipelineEl.textContent = s.note ? `${s.state} · ${s.note}` : s.state;
  if (!log) return;
  const li = document.createElement("li");
  li.className = "status-line";
  const t = document.createElement("span");
  t.className = "t";
  t.textContent = `${new Date().toLocaleTimeString([], { hour12: false })} `;
  const type = document.createElement("span");
  type.className = "type";
  type.textContent = `pipeline ${s.state}`;
  li.append(t, type, document.createTextNode(s.note ? ` ${s.note}` : ""));
  eventsEl.prepend(li);
  while (eventsEl.children.length > MAX_LOG) eventsEl.lastElementChild?.remove();
}

function taskInputs(name: TaskName): { enabled: HTMLInputElement; hz: HTMLInputElement } {
  return { enabled: $<HTMLInputElement>(`task-${name}`), hz: $<HTMLInputElement>(`hz-${name}`) };
}

async function listCameras(): Promise<void> {
  const devices = await navigator.mediaDevices.enumerateDevices();
  const current = cameraSel.value;
  cameraSel.length = 1;
  for (const d of devices) {
    if (d.kind !== "videoinput") continue;
    const opt = document.createElement("option");
    opt.value = d.deviceId;
    opt.textContent = d.label || `Camera ${cameraSel.length}`;
    cameraSel.append(opt);
  }
  cameraSel.value = current;
}

/** A separate microphone stream, raw (no echo cancellation, noise suppression or auto gain). */
async function openMicrophone(): Promise<MediaStream | undefined> {
  try {
    return await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      video: false,
    });
  } catch (err) {
    setStatus(`Microphone unavailable: ${(err as Error).message}`, true);
    useMic.checked = false;
    return undefined;
  }
}

async function start(): Promise<void> {
  if (!useCamera.checked && !useMic.checked) {
    setStatus("Tick Camera, Microphone or both first.", true);
    return;
  }
  startBtn.disabled = true;
  if (useCamera.checked) {
    setStatus("Asking for the camera…");
    const [w, h] = resolutionSel.value.split("x").map(Number);
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          deviceId: cameraSel.value ? { exact: cameraSel.value } : undefined,
          width: { ideal: w },
          height: { ideal: h },
          frameRate: { ideal: 30 },
        },
      });
    } catch (err) {
      setStatus(`Camera unavailable: ${(err as Error).message}`, true);
      startBtn.disabled = false;
      return;
    }
    void listCameras();
    video.srcObject = stream;
    await video.play().catch(() => undefined);
  }
  if (useMic.checked) micStream = await openMicrophone();

  const tasks = Object.fromEntries(
    TASK_NAMES.map((n) => {
      const i = taskInputs(n);
      return [n, { enabled: i.enabled.checked, hz: Number(i.hz.value) || undefined }];
    }),
  ) as Record<TaskName, { enabled: boolean; hz?: number }>;

  perception = createPerception({
    source: stream ? video : undefined,
    audio: { enabled: !!micStream, source: micStream, heard: { enabled: useHeard.checked } },
    cameraHorizontalFovDeg: fov(),
    cameraPitchOffsetDeg: pitch(),
    delegate: delegateSel.value === "CPU" ? "CPU" : "GPU",
    pose: tasks.pose,
    gestures: tasks.gestures,
    faces: tasks.faces,
  });
  perception.onEvent(logEvent);
  perception.onStatus((s) => showStatus(s, true));
  perception.onDebug((d) => {
    lastDebug = d;
    queueDraw();
  });
  perception.onViewerState(queueDraw);

  stopBtn.disabled = false;
  setStatus("Loading models (pose first)…");
  try {
    await perception.start();
  } catch (err) {
    setStatus(`Could not start: ${(err as Error).message}`, true);
    stop();
    return;
  }
  const pose = perception.stats.tasks.pose;
  if (stream && pose.status === "failed") setStatus(`Pose model failed, so nobody can be detected: ${pose.error}`, true);
  else if (stream) setStatus(`Running on ${perception.stats.videoWidth}×${perception.stats.videoHeight}. Walk into view.`);
  else setStatus("Microphone only. Make some sounds.");
  uiTimer = setInterval(renderPanels, 200);
  audioTimer = setInterval(renderAudio, 100);
  void refreshSpeechAvailability();
}

function stop(): void {
  if (uiTimer !== undefined) clearInterval(uiTimer);
  uiTimer = undefined;
  if (audioTimer !== undefined) clearInterval(audioTimer);
  audioTimer = undefined;
  if (perception) {
    perception.dispose(); // reports "off", then person_left for anyone present
    renderPanels();
  }
  freezeChk.checked = false;
  perception = undefined;
  // We own these streams: stop them so the camera light and microphone indicator go off.
  // (dispose() has already released the microphone; stopping again is harmless.)
  stream?.getTracks().forEach((t) => t.stop());
  stream = undefined;
  micStream?.getTracks().forEach((t) => t.stop());
  micStream = undefined;
  renderAudio();
  video.srcObject = null;
  lastDebug = undefined;
  queueDraw();
  startBtn.disabled = false;
  stopBtn.disabled = true;
  setStatus("Stopped. The camera and microphone are off.");
}

function queueDraw(): void {
  if (drawQueued) return;
  drawQueued = true;
  requestAnimationFrame(() => {
    drawQueued = false;
    const now = performance.timeOrigin + performance.now();
    drawOverlay(overlay, lastDebug, mirrorChk.checked, now);
    drawMap(map, perception?.viewerState ?? { ts: 0, people: [] }, fov());
  });
}

function describe(e: PerceptionEvent): string {
  switch (e.type) {
    case "person_entered":
      return `#${e.person.id} at ${e.person.angleDeg}°${e.person.distanceM !== undefined ? `, ~${e.person.distanceM} m` : ""} · count ${e.count}`;
    case "person_left":
      return `#${e.personId}${e.visitSeconds !== undefined ? ` after ${e.visitSeconds} s` : ""} · count ${e.count}`;
    case "person_lingering":
      return `#${e.person.id} for ${e.seconds} s`;
    case "person_approaching":
      return `#${e.person.id} at ${e.person.approachSpeedMps ?? "?"} m/s, now ~${e.person.distanceM ?? "?"} m`;
    case "gesture":
      return `${e.gesture} by #${e.person.id}`;
    case "sound":
      return `${e.label} (${Math.round(e.confidence * 100)}%)`;
    case "heard":
      return `“${e.text}”`;
    default:
      return "";
  }
}

function logEvent(e: PerceptionEvent): void {
  const li = document.createElement("li");
  const time = new Date(e.ts).toLocaleTimeString([], { hour12: false });
  li.title = JSON.stringify(e);
  li.innerHTML = "";
  const t = document.createElement("span");
  t.className = "t";
  t.textContent = `${time} `;
  const type = document.createElement("span");
  type.className = "type";
  type.textContent = e.type;
  li.append(t, type, document.createTextNode(` ${describe(e)}`));
  eventsEl.prepend(li);
  while (eventsEl.children.length > MAX_LOG) eventsEl.lastElementChild?.remove();
}

function fmt(n: number, digits = 1): string {
  return Number.isFinite(n) ? n.toFixed(digits) : "–";
}

function renderPanels(): void {
  if (!perception) return;
  stateEl.textContent = JSON.stringify(perception.viewerState, null, 2);
  const s = perception.stats;
  const rows = TASK_NAMES.map((n) => {
    const t = s.tasks[n];
    return `<tr><td>${n}</td><td class="${t.status}">${t.status}</td><td>${t.delegate || "–"}</td><td>${fmt(t.targetHz, 0)}/s</td><td>${fmt(t.rateHz)}/s</td><td>${fmt(t.lastMs)}</td><td>${fmt(t.avgMs)}</td><td>${fmt(t.maxMs)}</td><td>${t.runs}</td><td>${t.errors}</td></tr>`;
  });
  taskStatsBody.innerHTML = rows.join("");
  const kv: Array<[string, string]> = [
    ["Video", `${s.videoWidth}×${s.videoHeight} at ${fmt(s.sourceFps)} fps`],
    ["People", String(s.people)],
    ["Inference ms per second", `${fmt(s.inferenceMsPerSecond)} ms (main thread)`],
    ["Dropped video frames", Number.isFinite(s.droppedFrames) ? String(s.droppedFrames) : "–"],
    ["Deferred runs", String(s.deferredRuns)],
    ["Watchdog stalls", `${s.stalls}${s.stalled ? " (no results now)" : ""}`],
  ];
  globalStatsEl.replaceChildren(
    ...kv.flatMap(([k, v]) => {
      const dt = document.createElement("dt");
      dt.textContent = k;
      const dd = document.createElement("dd");
      dd.textContent = v;
      return [dt, dd];
    }),
  );
  const errors = TASK_NAMES.filter((n) => s.tasks[n].error).map((n) => `${n}: ${s.tasks[n].error}`);
  taskErrorsEl.textContent = errors.join(" · ");
}

function renderAudio(): void {
  const a = perception?.stats.audio;
  const core = perception?.audioCore;
  const sound = perception?.viewerState.sound;
  meterFill.style.width = `${Math.round((sound?.level ?? 0) * 100)}%`;
  speakingEl.textContent = sound?.speaking ? "speaking" : "not speaking";
  speakingEl.classList.toggle("on", !!sound?.speaking);
  const silent = a?.running ? a.silent : true;
  silentEl.textContent = !a?.running ? "microphone off" : silent ? "silent: classifier idle" : "sound: classifier active";
  silentEl.classList.toggle("on", !!a?.running && !silent);
  audioLevelsEl.textContent = a?.running
    ? `level ${(sound?.level ?? 0).toFixed(2)} · ${fmt(a.levelDb, 0)} dBFS · noise floor ${fmt(a.floorDb, 0)} dBFS`
    : "–";
  if (core) {
    labelScoresBody.innerHTML = CLASS_LABELS.map((label, i) => {
      const score = core.labelScores[i] ?? 0;
      const rule = core.cfg.labels[label];
      const over = rule.sources.length > 0 && score >= rule.threshold;
      const note = rule.sources.length === 0 ? " (not available from YAMNet)" : "";
      return `<tr class="${over ? "over" : ""}"><td>${label}${note}</td><td><span class="bar" style="width:${Math.round(score * 120)}px"></span></td><td>${score.toFixed(2)}</td><td>≥ ${rule.sources.length ? rule.threshold.toFixed(2) : "–"}</td></tr>`;
    }).join("");
    topClassesEl.textContent = `Top YAMNet classes: ${core.topClasses.map((c) => `${c.categoryName} ${c.score.toFixed(2)}`).join(", ") || "–"}`;
  }
  if (a) {
    const c = a.classifier;
    const kv: Array<[string, string]> = [
      ["Classifier", `${c.status}${c.where ? ` (${c.where === "worker" ? "in a Worker" : "on the main thread"})` : ""}${c.error ? ` · ${c.error}` : ""}`],
      ["Model", c.modelBytes ? `YAMNet, ${(c.modelBytes / 1e6).toFixed(1)} MB` : "–"],
      ["Inference per window", `${fmt(c.lastMs)} ms (avg ${fmt(c.avgMs)}; round trip ${fmt(c.lastRoundTripMs)} ms)`],
      ["Classifier runs", `${c.runs} (${fmt(c.rateHz)}/s) · skipped while silent: ${c.skippedSilent}`],
      ["Audio", `${a.sampleRate || "–"} Hz · ${fmt(a.hopsPerSecond, 0)} level hops/s`],
    ];
    audioStatsEl.replaceChildren(
      ...kv.flatMap(([k, v]) => {
        const dt = document.createElement("dt");
        dt.textContent = k;
        const dd = document.createElement("dd");
        dd.textContent = v;
        return [dt, dd];
      }),
    );
    heardStatusEl.textContent = useHeard.checked ? `Speech to text: ${a.heard.status}${a.heard.note ? ` (${a.heard.note})` : ""}` : "Speech to text is off.";
    installSpeechBtn.hidden = a.heard.status !== "needs-install";
  }
}

async function refreshSpeechAvailability(): Promise<void> {
  if (!perception) return;
  const s = await perception.speechAvailability();
  installSpeechBtn.hidden = s !== "downloadable";
  if (s === "unsupported") heardStatusEl.textContent = "This browser cannot guarantee on-device speech recognition, so speech to text stays off.";
}

// --- wiring -------------------------------------------------------------------------------

startBtn.addEventListener("click", () => void start());

useMic.addEventListener("change", async () => {
  if (!perception) return;
  if (useMic.checked) {
    micStream = await openMicrophone();
    if (micStream) await perception.setAudioEnabled(true, micStream);
  } else {
    await perception.setAudioEnabled(false); // releases the microphone
    micStream?.getTracks().forEach((t) => t.stop());
    micStream = undefined;
  }
});

useHeard.addEventListener("change", () => {
  if (perception) void perception.setHeardEnabled(useHeard.checked);
});

installSpeechBtn.addEventListener("click", () => {
  if (!perception) return;
  // Called directly in the click: Chrome needs the user gesture to start the download.
  perception.installSpeechPack().then(
    (ok) => {
      heardStatusEl.textContent = ok ? "On-device language pack installed." : "The language pack was not installed.";
      if (ok && useHeard.checked) void perception?.setHeardEnabled(true);
      void refreshSpeechAvailability();
    },
    (err: unknown) => (heardStatusEl.textContent = `Install failed: ${(err as Error).message}`),
  );
});
stopBtn.addEventListener("click", stop);
$<HTMLButtonElement>("clear-log").addEventListener("click", () => eventsEl.replaceChildren());

mirrorChk.addEventListener("change", () => {
  video.classList.toggle("mirrored", mirrorChk.checked);
  orientationHint.innerHTML = mirrorChk.checked
    ? "Preview mirrored (display only; the analysis still uses the unmirrored frames): you move the same way as in a mirror, and stepping to <em>your</em> right makes <code>angleDeg</code> go positive."
    : "Shown as the camera delivers it (not mirrored): when you step to <em>your</em> right you move to the <em>left</em> of the picture, and <code>angleDeg</code> goes positive.";
  queueDraw();
});

pitchInput.addEventListener("change", () => {
  perception?.setCamera({ pitchOffsetDeg: pitch() });
});

freezeChk.addEventListener("change", () => {
  if (!perception) {
    freezeChk.checked = false;
    return;
  }
  if (freezeChk.checked) video.pause();
  else void video.play();
});

fovInput.addEventListener("change", () => {
  perception?.setCamera({ horizontalFovDeg: fov() });
  queueDraw();
});

for (const name of TASK_NAMES) {
  const i = taskInputs(name);
  i.enabled.addEventListener("change", () => perception?.setTaskEnabled(name, i.enabled.checked));
  i.hz.addEventListener("change", () => {
    const hz = Number(i.hz.value);
    if (hz > 0) perception?.setTaskRate(name, hz);
  });
}

delegateSel.addEventListener("change", () => {
  if (perception) setStatus("Delegate changes apply on the next Start.");
});

// FOV helper: two objects at the picture's edges, `width` apart, `dist` from the camera.
const fovWidth = $<HTMLInputElement>("fov-width");
const fovDist = $<HTMLInputElement>("fov-dist");
const fovResult = $<HTMLElement>("fov-result");
function measuredFov(): number {
  const wv = Number(fovWidth.value);
  const dv = Number(fovDist.value);
  return wv > 0 && dv > 0 ? (2 * Math.atan(wv / 2 / dv) * 180) / Math.PI : Number.NaN;
}
for (const el of [fovWidth, fovDist]) el.addEventListener("input", () => (fovResult.textContent = fmt(measuredFov())));
fovResult.textContent = fmt(measuredFov());
$<HTMLButtonElement>("fov-apply").addEventListener("click", () => {
  const v = measuredFov();
  if (!(v > 1 && v < 179)) return;
  fovInput.value = v.toFixed(1);
  fovInput.dispatchEvent(new Event("change"));
});

window.addEventListener("resize", queueDraw);
window.addEventListener("pagehide", stop);
queueDraw();
