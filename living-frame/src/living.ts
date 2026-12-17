import { Vector3 } from "three";
import {
  ACTIONS,
  MOODS,
  TEST_EVENT_TYPES,
  type ActionId,
  type Beat,
  type GestureId,
  type MoodId,
  type PerceptionEvent,
  type PerceptionStatus,
  type Stage,
  type TestEventType,
  type ViewerState,
} from "./contract";
import type { FrameConfig } from "./config";
import { Conductor, type BeatOrigin, type ConductorCat } from "./behaviour/conductor";
import type { BeatEnd } from "./behaviour/beatPlayer";
import { DirectorClient } from "./director/client";
import { validateBeat, validateStage } from "./director/validate";
import { sampleBeat, sampleEvent } from "./director/samples";
import { Senses, type SensesSinks, type SensorSource } from "./viewer/senses";
import { ViewerSimulator } from "./viewer/simulator";
import { Reflexes } from "./viewer/reflexes";
import { WaveTally } from "./viewer/waveTally";
import { DEFAULT_VIEWER_POINT_OPTIONS, type ViewerPointOptions } from "./viewer/viewerPoint";
import type { SubStatus } from "../../perception/src/index";

export interface LivingDeps {
  config: FrameConfig;
  /** The cat's controls (the contract's play, setMood, setLookTarget, currentAction). */
  cat: ConductorCat;
  /** Frame-time summary from the render loop, for the cost readout. */
  frameStats: () => { avgFrameMs: number; p95FrameMs: number; avgFps: number };
  toast: (text: string) => void;
}

interface LogEntry {
  at: number;
  text: string;
}

const LOG_LINES = 8;

/** Sound from the microphone side of ViewerState (copied), with when it arrived. */
export interface SoundNow {
  level: number;
  speaking: boolean;
  at: number;
}

/**
 * Wires the living parts together:
 *   camera / microphone (or the simulator) -> reflexes (gaze, acknowledge, paw wave, rest)
 *                                          -> director client (events and status out)
 *   director client (validated beats and stage in) or local tests -> conductor -> the cat
 */
export class LivingFrame {
  readonly conductor: Conductor;
  readonly reflexes: Reflexes;
  readonly senses: Senses;
  readonly simulator: ViewerSimulator;
  readonly director: DirectorClient | null;
  /** The pipeline's overall status (sent to the director). */
  perceptionStatus: PerceptionStatus = { state: "off", note: "camera off; microphone off" };
  /** The camera side alone (presence follows it). */
  cameraStatus: SubStatus = { state: "off" };
  /** Latest sound level and speaking flag while the microphone runs, else null. */
  sound: SoundNow | null = null;
  /** Frame time just before the camera was switched on, for comparison. */
  baseline: { avgFrameMs: number; p95FrameMs: number } | null = null;
  readonly viewerOptions: ViewerPointOptions;
  /** Raised-arm episodes and wave-backs since the page loaded (heartbeat `senses.wave`). */
  readonly waveTally = new WaveTally();
  private readonly log: LogEntry[] = [];
  private sampleIndex = -1;
  private readonly deps: LivingDeps;

  constructor(deps: LivingDeps) {
    this.deps = deps;
    const { config } = deps;
    const lg = config.lookingGlass;
    this.viewerOptions = { ...DEFAULT_VIEWER_POINT_OPTIONS, centre: { x: lg.targetX, y: lg.targetY, z: lg.targetZ }, defaultDistanceM: config.reflex.defaultDistanceM };
    const straightOut = new Vector3(lg.targetX, lg.targetY, lg.targetZ + config.reflex.defaultDistanceM * 100);
    this.conductor = new Conductor(deps.cat, { defaultLookPoint: straightOut }, {
      onBeatEnd: (beat, how, ts, origin) => this.onBeatEnd(beat, how, ts, origin),
      note: (text) => this.note(text),
      onWaveAnswered: (kind, heldMs) => this.waveTally.answered(kind, heldMs),
    });
    this.reflexes = new Reflexes(this.viewerOptions, {
      setLookTarget: (p) => this.conductor.setPerson(p),
      notice: () => this.conductor.arrival(),
      waveBack: (_angleDeg, kind, personId) => this.conductor.wave(kind, personId),
      settle: () => this.conductor.lastLeft(),
      personLeft: (personId, count) => this.conductor.personLeft(personId, count),
    });
    const sinks: SensesSinks = {
      onViewerState: (s) => this.onViewerState(s),
      onEvent: (e) => this.onPerceptionEvent(e),
      onStatus: (s, camera) => this.onPerceptionStatus(s, camera),
      onArmEpisode: (e) => this.waveTally.episode(e, performance.now()),
    };
    this.senses = new Senses(config.camera, sinks, config.microphone);
    this.simulator = new ViewerSimulator(sinks);
    this.director = config.director.enabled
      ? new DirectorClient(`ws://127.0.0.1:${config.director.port}`, {
          onBeat: (beat) => this.playBeat(beat, "director"),
          onStage: (stage) => this.applyStage(stage, "director"),
          onRejected: (kind, reason) => this.note(`${kind} REJECTED: ${reason}`),
          onState: (state) => this.note(`director ${state}`),
        })
      : null;
  }

  start(): void {
    this.director?.start();
    if (this.deps.config.simulate) this.setSimulation(true);
    else if (this.deps.config.camera.autoStart) void this.startCamera();
    if (this.deps.config.microphone.autoStart) void this.startMicrophone();
  }

  /** Per frame (real time), before the cat's own update: beats, stage rest, gaze, delayed reflexes. */
  update(nowMs: number): void {
    this.reflexes.update(nowMs);
    this.conductor.update(nowMs);
  }

  /** A new cat instance is on stage: the beat in progress ends and the conductor re-applies rest, mood and gaze. */
  catReplaced(cat: ConductorCat): void {
    this.conductor.catReplaced(cat);
  }

  // ---- perception plumbing (shared by the camera, the microphone and the simulator) ----

  private onViewerState(state: Readonly<ViewerState>): void {
    this.reflexes.onViewerState(state);
    const s = state.sound;
    if (s) {
      if (this.sound) {
        this.sound.level = s.level;
        this.sound.speaking = s.speaking;
        this.sound.at = performance.now();
      } else {
        this.sound = { level: s.level, speaking: s.speaking, at: performance.now() };
      }
    } else {
      this.sound = null;
    }
  }

  private onPerceptionEvent(e: PerceptionEvent): void {
    this.reflexes.onEvent(e, performance.now());
    const sent = this.director?.sendEvent(e) ?? false;
    this.note(`${describeEvent(e)}${sent ? " -> director" : ""}`);
  }

  private onPerceptionStatus(s: PerceptionStatus, camera: SubStatus): void {
    const changed = s.state !== this.perceptionStatus.state || s.note !== this.perceptionStatus.note;
    this.perceptionStatus = s;
    this.cameraStatus = camera;
    this.reflexes.setStatus(camera, performance.now());
    if (!this.senses.micOn) this.sound = null;
    this.director?.sendPerceptionStatus(s);
    if (changed) this.note(`perception ${s.state}${s.note ? ` (${s.note})` : ""}`);
  }

  // ---- beats and stage ----

  playBeat(beat: Beat, origin: BeatOrigin): void {
    this.conductor.playBeat(beat, origin, performance.now());
    this.note(`${origin === "local" ? "local" : beat.source} beat ${beat.id}: ${beat.steps.map((s) => `${s.action}/${s.mood}/${s.lookAt}${s.delayMs ? ` +${s.delayMs}ms` : ""}`).join(", ")}`);
  }

  private onBeatEnd(beat: Beat, how: BeatEnd, ts: number, origin: BeatOrigin): void {
    // beat_done for every director beat, however it ended, so the director's cooldown follows real playback.
    const sent = origin === "director" ? (this.director?.sendBeatDone(beat.id, ts) ?? false) : false;
    this.note(`beat ${beat.id} ${how}${sent ? " -> beat_done" : origin === "director" ? " (beat_done not sent: offline)" : ""}`);
  }

  applyStage(stage: Stage, origin: "director" | "local"): void {
    this.conductor.applyStage(stage, origin);
    this.note(`stage ${stage.energy}/${stage.mood}${stage.reason ? ` (${stage.reason})` : ""} from ${origin === "local" ? "local test" : stage.source}`);
  }

  // ---- camera / microphone / simulation ----

  async startCamera(): Promise<void> {
    if (this.simulator.enabled) this.setSimulation(false);
    const st = this.deps.frameStats();
    if (st.avgFps > 0) this.baseline = { avgFrameMs: st.avgFrameMs, p95FrameMs: st.p95FrameMs };
    await this.senses.startCamera();
    if (this.senses.cameraError) this.deps.toast(`camera: ${this.senses.camera}`);
  }

  stopCamera(): Promise<void> {
    return this.senses.stopCamera();
  }

  async startMicrophone(): Promise<void> {
    await this.senses.startMicrophone();
    this.deps.toast(this.senses.micError ? `microphone: ${this.senses.mic}` : this.senses.micSource === "network" ? "microphone: network camera" : "microphone on");
  }

  /** This Mac's camera or the network camera; a running camera restarts on the new source. */
  async setCameraSource(source: SensorSource): Promise<void> {
    if (source !== "device" && source !== "network") return;
    await this.senses.setCameraSource(source);
    this.deps.toast(`camera source: ${source === "network" ? "network camera" : "this Mac"}`);
  }

  /** This Mac's microphone or the network camera's; a running microphone restarts on the new source. */
  async setMicSource(source: SensorSource): Promise<void> {
    if (source !== "device" && source !== "network") return;
    await this.senses.setMicSource(source);
    this.deps.toast(`microphone source: ${source === "network" ? "network camera" : "this Mac"}`);
  }

  async stopMicrophone(): Promise<void> {
    await this.senses.stopMicrophone();
    this.sound = null;
    this.deps.toast("microphone off");
  }

  setSimulation(on: boolean): void {
    if (on && this.senses.cameraRunning) void this.senses.stopCamera();
    this.simulator.setEnabled(on);
    this.deps.toast(on ? "simulated viewer: move the pointer" : "simulation off");
  }

  private note(text: string): void {
    this.log.unshift({ at: performance.now(), text });
    if (this.log.length > LOG_LINES) this.log.length = LOG_LINES;
  }

  /** Recent notes, newest first, for the panel. */
  recent(): readonly LogEntry[] {
    return this.log;
  }

  // ---- automation (window.__frame.actions) ----

  readonly actions = {
    startCamera: (): Promise<void> => this.startCamera(),
    stopCamera: (): Promise<void> => this.stopCamera(),
    toggleCamera: (): Promise<void> => (this.senses.cameraRunning || this.senses.camera === "requesting" ? this.stopCamera() : this.startCamera()),
    startMicrophone: (): Promise<void> => this.startMicrophone(),
    stopMicrophone: (): Promise<void> => this.stopMicrophone(),
    toggleMicrophone: (): Promise<void> => (this.senses.micOn ? this.stopMicrophone() : this.startMicrophone()),
    /** "device" (this Mac) or "network" (the network camera, over WHEP). */
    setCameraSource: (source: SensorSource): Promise<void> => this.setCameraSource(source),
    setMicSource: (source: SensorSource): Promise<void> => this.setMicSource(source),
    setSimulation: (on: boolean): void => this.setSimulation(on),
    toggleSimulation: (): void => this.setSimulation(!this.simulator.enabled),
    /** Simulated viewer position: angle (deg, + = viewer's right), elevation (deg), distance (m). */
    simulateViewer: (o: { angleDeg?: number; elevationDeg?: number; distanceM?: number }): void => {
      if (!this.simulator.enabled) this.setSimulation(true);
      const s = this.simulator;
      if (o.angleDeg !== undefined) s.angleDeg = o.angleDeg;
      if (o.elevationDeg !== undefined) s.elevationDeg = o.elevationDeg;
      if (o.distanceM !== undefined) s.setDistance(o.distanceM);
    },
    /** Pointer position over the stage, 0..1 from left and top (what the mouse does in simulation). */
    simulatePointer: (nx: number, ny: number): void => this.simulator.setPointer(nx, ny),
    simulateDistance: (m: number): void => this.simulator.setDistance(m),
    /** Person 0 follows the pointer, person 1 stands to the left. */
    simulatePerson: (index: 0 | 1 = 0, present?: boolean): void => {
      if (!this.simulator.enabled) this.setSimulation(true);
      if (present === undefined || present !== this.simulator.isPresent(index)) this.simulator.togglePerson(index);
    },
    simulateGesture: (gesture: GestureId = "wave"): void => this.simulator.gesture(gesture),
    simulateStall: (on: boolean): void => this.simulator.setStalled(on),
    /** Fire one sample event of the given contract type (not `heard`) through the normal path (reflexes and director). */
    sendEvent: (type: TestEventType): PerceptionEvent | null => {
      if (!TEST_EVENT_TYPES.includes(type)) return null;
      const e = sampleEvent(type, this.simulator.focusObservation(), this.simulator.count);
      this.onPerceptionEvent(e);
      return e;
    },
    /** Validate and play a beat locally, exactly as if the director had sent it (no beat_done). */
    playBeat: (raw: unknown): string => {
      const v = validateBeat(raw);
      if (!v.ok) return `rejected: ${v.reason}`;
      this.playBeat(v.beat, "local");
      return "playing";
    },
    /** Validate and apply a stage locally, exactly as if the director had sent it. */
    applyStage: (raw: unknown): string => {
      const v = validateStage(raw);
      if (!v.ok) return `rejected: ${v.reason}`;
      this.applyStage(v.value, "local");
      return "applied";
    },
    /** Local one-step beat for one action (the next one in the list if none is given). */
    playSampleBeat: (action?: ActionId, mood?: MoodId): Beat => {
      if (action === undefined) this.sampleIndex = (this.sampleIndex + 1) % ACTIONS.length;
      else this.sampleIndex = Math.max(0, ACTIONS.indexOf(action));
      const beat = sampleBeat(ACTIONS[this.sampleIndex]!, mood);
      this.playBeat(beat, "local");
      return beat;
    },
    previousSampleBeat: (): Beat => {
      this.sampleIndex = (this.sampleIndex - 1 + ACTIONS.length) % ACTIONS.length;
      return this.actions.playSampleBeat(ACTIONS[this.sampleIndex]!);
    },
    /** Play an action on the cat now, outside any beat. */
    playAction: (action: ActionId): void => {
      if (ACTIONS.includes(action)) this.conductor.playAction(action);
    },
    setMood: (mood: MoodId): void => {
      if (MOODS.includes(mood)) this.conductor.setMood(mood);
    },
    /** Manual look target in scene cm (x null hands the gaze back to beats and reflexes). */
    lookAt: (x: number | null, y = 15, z = 150): void => {
      this.conductor.setManualLook(x === null ? null : new Vector3(x, y, z));
    },
    connectDirector: (): void => this.director?.start(),
    disconnectDirector: (): void => this.director?.stop(),
  };
}

function describeEvent(e: PerceptionEvent): string {
  switch (e.type) {
    case "person_entered":
      return `person_entered #${e.person.id} (${e.count} present)`;
    case "person_left":
      return `person_left #${e.personId} (${e.count} present)`;
    case "gesture":
      return `gesture ${e.gesture} by #${e.person.id}`;
    case "person_lingering":
      return `person_lingering #${e.person.id} ${e.seconds} s`;
    case "person_approaching":
      return `person_approaching #${e.person.id}`;
    case "sound":
      return `sound ${e.label} (${e.confidence.toFixed(2)})`;
    case "heard":
      return `heard (${e.text.length} characters)`;
    case "object_seen":
      return `object_seen ${e.label}`;
    case "ambient":
      return `ambient ${e.kind} ${e.value}`;
  }
}
