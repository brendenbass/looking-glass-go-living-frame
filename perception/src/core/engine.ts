/**
 * PerceptionCore: the pure, browser-free and MediaPipe-free heart of the module. It takes
 * landmark results (pose, gestures, faces) with timestamps and produces:
 *  - a continuous ViewerState (published after every pose result), and
 *  - discrete PerceptionEvents (entered, left, lingering, approaching, gesture).
 *
 * It owns no timers: the caller feeds results and calls tick(now) periodically for the
 * watchdog. That makes it fully testable with synthetic landmarks and fake time, and movable
 * into a Web Worker unchanged.
 *
 * Allocation: per-person state lives in pools sized at construction. The ViewerState object
 * and its PersonObservation objects are reused between publications (see `viewerState`).
 * Events are rare and are always fresh objects.
 */

import type { PerceptionEvent, PersonObservation, ViewerState, GestureId } from "../protocol";
import { resolveCoreConfig, type CoreConfig, type DeepPartial } from "./config";
import { FacingHysteresis, measureFace, type FaceMeasure } from "./facing";
import { emaAlpha, OneEuroFilter, SlopeWindow } from "./filters";
import { FocusSelector, focusScore } from "./focus";
import { angleFromNormalizedX, clamp, elevationFromNormalized, focalLengthPx, roundTo } from "./geometry";
import { GestureDebouncer, HAND_GESTURES, handGestureSlot, OPEN_PALM_SLOT } from "./gestures";
import { combineScales, extractPoseFeatures, PoseFeatures, poseHeadTurn } from "./pose";
import { Detection, Tracker, type Track } from "./tracker";
import { HAND_WRIST, POSE, POSE_LANDMARK_COUNT, type FaceFrame, type GestureFrame, type LandmarkList, type PoseFrame } from "./types";
import { WaveDetector, type ArmEpisode, type ArmSample } from "./wave";

export interface CoreSinks {
  onViewerState?: (state: ViewerState) => void;
  onEvent?: (event: PerceptionEvent) => void;
  /**
   * Called when the watchdog fires, before the person_left events it causes, so a consumer
   * can mark the pipeline as stalled first and not mistake a dead camera for people leaving.
   */
  onStall?: (ts: number) => void;
  /**
   * A raised-arm episode ended (the arm came down, the pipeline stalled, or the person left):
   * its largest swing, reversals, size and whether it counted as a wave, with the reason when
   * not. Numbers only; for counting near misses.
   */
  onArmEpisode?: (episode: ArmEpisode) => void;
}

/** Everything the core knows about one tracked person (one per tracker slot). */
export class PersonState {
  /** Reused output object for ViewerState.people. */
  readonly obs: PersonObservation = { id: 0, angleDeg: 0, facing: false };
  readonly angleFilter: OneEuroFilter;
  angleDeg = 0;
  readonly elevationFilter: OneEuroFilter;
  elevationDeg = 0;
  distRaw = Number.NaN;
  distSmoothed = Number.NaN;
  approachSpeed = Number.NaN;
  readonly distHistory = new SlopeWindow(48);
  readonly facing = new FacingHysteresis();
  /** Latest head-turn measure (0 square on, 1 profile) and where it came from. */
  turn = 1;
  turnSource: "none" | "pose" | "face" = "none";
  lastFacingTs = Number.NaN;
  faceTs = -Infinity;
  faceIpdPx = Number.NaN;
  facePitch = 0.5;
  readonly waveL: WaveDetector;
  readonly waveR: WaveDetector;
  lastWaveTs = -Infinity;
  readonly gestures: GestureDebouncer;
  lastGestureTs = -Infinity;
  /** Last hand gesture seen (for the debug overlay). */
  lastGestureLabel = "";
  enteredTs = Number.NaN;
  nextLingerTs = Infinity;
  approachArmed = true;
  approachSince = Number.NaN;
  approachSlowSince = Number.NaN;
  lastApproachTs = -Infinity;
  lastUpdateTs = Number.NaN;
  /** Copy of the last pose (x, y, visibility per landmark), normalised coordinates. */
  readonly lm = new Float32Array(POSE_LANDMARK_COUNT * 3);
  hasLm = false;

  constructor(cfg: CoreConfig) {
    this.angleFilter = new OneEuroFilter(cfg.filters.angleMinCutoffHz, cfg.filters.angleBeta);
    this.elevationFilter = new OneEuroFilter(cfg.filters.angleMinCutoffHz, cfg.filters.angleBeta);
    this.waveL = new WaveDetector(cfg.wave);
    this.waveR = new WaveDetector(cfg.wave);
    this.gestures = new GestureDebouncer(cfg.gestures);
  }

  reset(): void {
    this.obs.id = 0;
    this.obs.angleDeg = 0;
    this.obs.facing = false;
    this.obs.distanceM = undefined;
    this.obs.approachSpeedMps = undefined;
    this.obs.elevationDeg = undefined;
    this.obs.coasting = undefined;
    this.angleFilter.reset();
    this.angleDeg = 0;
    this.elevationFilter.reset();
    this.elevationDeg = 0;
    this.distRaw = Number.NaN;
    this.distSmoothed = Number.NaN;
    this.approachSpeed = Number.NaN;
    this.distHistory.clear();
    this.facing.reset();
    this.turn = 1;
    this.turnSource = "none";
    this.lastFacingTs = Number.NaN;
    this.faceTs = -Infinity;
    this.faceIpdPx = Number.NaN;
    this.facePitch = 0.5;
    this.waveL.reset();
    this.waveR.reset();
    this.lastWaveTs = -Infinity;
    this.gestures.reset();
    this.lastGestureTs = -Infinity;
    this.lastGestureLabel = "";
    this.enteredTs = Number.NaN;
    this.nextLingerTs = Infinity;
    this.approachArmed = true;
    this.approachSince = Number.NaN;
    this.approachSlowSince = Number.NaN;
    this.lastApproachTs = -Infinity;
    this.lastUpdateTs = Number.NaN;
    this.hasLm = false;
  }

  /** Normalised x/y/visibility of pose landmark i from the last pose. */
  lmX(i: number): number {
    return this.lm[i * 3]!;
  }
  lmY(i: number): number {
    return this.lm[i * 3 + 1]!;
  }
  lmVis(i: number): number {
    return this.lm[i * 3 + 2]!;
  }
}

export class PerceptionCore {
  readonly cfg: CoreConfig;
  readonly tracker: Tracker;
  /** Per-slot person state, parallel to tracker.tracks. */
  readonly persons: PersonState[];
  /**
   * The live ViewerState. It is the same object on every publication and is mutated in place
   * (`sound` is the microphone pipeline's own live object)
   * (no per-frame allocation). Read it inside the callback or any time later for the latest
   * value; copy it (structuredClone or cloneViewerState) if you need to keep a snapshot.
   */
  readonly viewerState: ViewerState = { ts: 0, people: [], focusId: undefined };
  /** True while no pose results are arriving (initially, after stop, after the watchdog fires). */
  stalled = true;
  /** Number of times the watchdog declared the scene empty. */
  stallCount = 0;
  lastPoseTs = -Infinity;

  private readonly sinks: CoreSinks;
  private readonly focus: FocusSelector;
  private readonly features: PoseFeatures[];
  private readonly dets: Detection[];
  private readonly detPose: Int32Array;
  private readonly handMasks: Int32Array;
  private readonly focusIds: Int32Array;
  private readonly focusScores: Float64Array;
  private readonly arm: ArmSample = { wristX: 0, wristY: 0, wristVis: 0, elbowX: 0, elbowY: 0, elbowVis: 0, bodyX: 0, shoulderPx: 0 };
  private readonly faceMeasure: FaceMeasure = { turn: 1, pitch: 0.5, ipdPx: Number.NaN, noseX: 0, noseY: 0 };
  private readonly pendingWave: Uint8Array;
  private announced = 0;

  constructor(config?: DeepPartial<CoreConfig> | CoreConfig, sinks: CoreSinks = {}) {
    this.cfg = resolveCoreConfig(config as DeepPartial<CoreConfig>);
    this.sinks = sinks;
    this.tracker = new Tracker(this.cfg.tracking);
    this.focus = new FocusSelector(this.cfg.focus);
    const cap = this.tracker.capacity;
    this.persons = Array.from({ length: cap }, () => new PersonState(this.cfg));
    const detCap = this.tracker.detectionCapacity;
    this.features = Array.from({ length: detCap }, () => new PoseFeatures());
    this.dets = Array.from({ length: detCap }, () => new Detection());
    this.detPose = new Int32Array(detCap);
    this.handMasks = new Int32Array(cap);
    this.focusIds = new Int32Array(cap);
    this.focusScores = new Float64Array(cap);
    this.pendingWave = new Uint8Array(cap);
  }

  /** Number of people currently announced (entered and not yet left). */
  get count(): number {
    return this.announced;
  }

  /** Current focus id, 0 for none. */
  get focusId(): number {
    return this.focus.focusId;
  }

  /** True when the face task would be useful: someone announced is close enough. */
  wantsFaces(): boolean {
    const maxD = this.cfg.facing.faceMaxDistanceM;
    for (const t of this.tracker.tracks) {
      if (!t.active || !t.confirmed) continue;
      const d = this.persons[t.slot]!.distSmoothed;
      if (Number.isFinite(d) && d <= maxD) return true;
    }
    return false;
  }

  /** True when the gesture task would be useful: someone is present. */
  wantsGestures(): boolean {
    return this.announced > 0;
  }

  // ---------------------------------------------------------------------------------------
  // Pose
  // ---------------------------------------------------------------------------------------

  ingestPose(frame: PoseFrame): void {
    const ts = frame.ts;
    const W = frame.imageWidth;
    const H = frame.imageHeight;
    const cfg = this.cfg;
    this.lastPoseTs = ts;
    this.stalled = false;

    // 1. Features per detection.
    let n = 0;
    const detCap = this.dets.length;
    for (let k = 0; k < frame.poses.length && n < detCap; k++) {
      const f = this.features[n]!;
      if (!extractPoseFeatures(frame.poses[k]!, W, H, cfg.body, f)) continue;
      const d = this.dets[n]!;
      d.cx = f.cx;
      d.cy = f.cy;
      d.scalePx = f.shoulderPx;
      this.detPose[n] = k;
      n++;
    }

    // 2. Associate.
    this.tracker.update(this.dets, n, ts, 0.08 * W);

    // 3. Departures first, so counts read naturally.
    for (let r = 0; r < this.tracker.removedCount; r++) {
      this.emitLeft(this.tracker.removedIds[r]!, this.tracker.removedSlots[r]!, ts);
    }

    // 4. Per-person updates for matched tracks.
    const fpx = focalLengthPx(W, cfg.camera.horizontalFovDeg);
    this.pendingWave.fill(0);
    for (const t of this.tracker.tracks) {
      if (!t.active) continue;
      const p = this.persons[t.slot]!;
      if (t.justCreated) p.reset();
      if (!t.seen) continue;
      const k = this.detPose[t.detIndex]!;
      this.updatePerson(p, t, this.features[t.detIndex]!, frame.poses[k]!, ts, W, H, fpx);
    }

    // 5. Arrivals.
    for (const t of this.tracker.tracks) {
      if (!t.active || !t.justConfirmed) continue;
      const p = this.persons[t.slot]!;
      p.enteredTs = ts;
      p.nextLingerTs = ts + cfg.events.lingerAfterMs;
      this.fillObservation(p, t);
      this.announced++;
      this.emit({ type: "person_entered", ts, count: this.announced, person: snapshot(p.obs) });
    }

    // 6. Waves, lingering, approaching for people present.
    for (const t of this.tracker.tracks) {
      if (!t.active || !t.confirmed) continue;
      const p = this.persons[t.slot]!;
      this.fillObservation(p, t);
      if (this.pendingWave[t.slot]) this.emitGesture(p, t.id, "wave", ts);
      if (ts >= p.nextLingerTs) {
        p.nextLingerTs = ts + cfg.events.lingerRepeatMs;
        this.emit({ type: "person_lingering", ts, seconds: Math.round((ts - p.enteredTs) / 1000), person: snapshot(p.obs) });
      }
      if (t.seen) this.updateApproach(p, t, ts);
    }

    // 7. Focus and publish.
    this.updateFocus(ts);
    this.publish(ts);
  }

  private updatePerson(p: PersonState, t: Track, f: PoseFeatures, lm: LandmarkList, ts: number, W: number, H: number, fpx: number): void {
    const cfg = this.cfg;
    const dtS = Number.isFinite(p.lastUpdateTs) ? Math.max(0, (ts - p.lastUpdateTs) / 1000) : 0;
    p.lastUpdateTs = ts;

    // Keep a copy of the landmarks we need later (hand/face association, debug).
    const count = Math.min(lm.length, POSE_LANDMARK_COUNT);
    for (let i = 0; i < count; i++) {
      const l = lm[i]!;
      p.lm[i * 3] = l.x;
      p.lm[i * 3 + 1] = l.y;
      p.lm[i * 3 + 2] = l.visibility ?? 0;
    }
    p.hasLm = true;

    // Angle.
    const cam = cfg.camera;
    const rawAngle = angleFromNormalizedX(f.headXNorm, cam.horizontalFovDeg, cam.mirrored, cam.yawOffsetDeg);
    p.angleDeg = p.angleFilter.filter(rawAngle, ts / 1000);
    const rawElevation = elevationFromNormalized(f.headXNorm, f.headYNorm, W, H, cam.horizontalFovDeg, cam.pitchOffsetDeg);
    p.elevationDeg = p.elevationFilter.filter(rawElevation, ts / 1000);

    // Distance. Pinhole: an object of width w at depth Z spans f*w/Z pixels. Off the camera
    // axis by angle a, a horizontal measure square to the line of sight (a person turned toward
    // the camera) spans f*w/(d*cos^2 a) and a vertical one f*h/(d*cos a), where d is the
    // straight-line distance. So each measure is converted to its on-axis equivalent before
    // they are combined (see combineScales).
    const faceFresh = ts - p.faceTs <= cfg.facing.faceFreshMs;
    const offAxis = angleFromNormalizedX(f.headXNorm, cam.horizontalFovDeg, false, 0) * (Math.PI / 180);
    const cosA = Math.cos(offAxis);
    let ppm = combineScales(f.pxPerMH * cosA * cosA, f.pxPerMV * cosA);
    if (faceFresh && Number.isFinite(p.faceIpdPx) && p.faceIpdPx > 0) {
      ppm = combineScales(ppm, (p.faceIpdPx / cfg.body.interPupillaryM) * cosA * cosA);
    }
    if (Number.isFinite(ppm) && ppm > 0) {
      const d = clamp(fpx / ppm, cfg.body.minDistanceM, cfg.body.maxDistanceM);
      p.distRaw = d;
      p.distSmoothed = Number.isFinite(p.distSmoothed) ? p.distSmoothed + emaAlpha(dtS, cfg.filters.distanceTauS) * (d - p.distSmoothed) : d;
      p.distHistory.push(ts, d);
    }
    const slope = p.distHistory.slopePerSecond(ts, cfg.filters.approachWindowMs, cfg.filters.approachMinSpanMs);
    p.approachSpeed = Number.isFinite(slope) ? -slope : Number.NaN;

    // Facing from the pose cue, unless a fresh face-landmark measure is driving it.
    if (!faceFresh) {
      const turn = poseHeadTurn(lm, cfg.body.minVisibility, cam.mirrored, cfg.facing.backViewCue);
      this.updateFacing(p, turn, "pose", ts);
    }

    // Waves (only for confirmed people; a tentative track cannot wave yet).
    if (t.confirmed) {
      const sw = t.scalePx;
      if (Number.isFinite(sw)) {
        const firedL = this.feedArm(p.waveL, lm, POSE.LEFT_WRIST, POSE.LEFT_ELBOW, f.cx, sw, W, H, ts);
        const firedR = this.feedArm(p.waveR, lm, POSE.RIGHT_WRIST, POSE.RIGHT_ELBOW, f.cx, sw, W, H, ts);
        if ((firedL || firedR) && ts - p.lastWaveTs >= cfg.wave.cooldownMs) {
          p.lastWaveTs = ts;
          // One wave per person: the other arm must also drop before it can fire.
          p.waveL.armed = false;
          p.waveR.armed = false;
          (firedR ? p.waveR : p.waveL).markCounted();
          this.pendingWave[t.slot] = 1;
        }
        this.passEpisode(p.waveL);
        this.passEpisode(p.waveR);
      }
    }
  }

  private passEpisode(det: WaveDetector): void {
    const e = det.takeEpisode();
    if (e) this.sinks.onArmEpisode?.(e);
  }

  private feedArm(det: WaveDetector, lm: LandmarkList, wristI: number, elbowI: number, bodyX: number, sw: number, W: number, H: number, ts: number): boolean {
    const w = lm[wristI];
    const e = lm[elbowI];
    if (!w || !e) return false;
    const a = this.arm;
    a.wristX = w.x * W;
    a.wristY = w.y * H;
    a.wristVis = w.visibility ?? 0;
    a.elbowX = e.x * W;
    a.elbowY = e.y * H;
    a.elbowVis = e.visibility ?? 0;
    a.bodyX = bodyX;
    a.shoulderPx = sw;
    return det.update(ts, a);
  }

  private updateFacing(p: PersonState, turn: number, source: "pose" | "face", ts: number): void {
    const f = this.cfg.facing;
    const dtS = Number.isFinite(p.lastFacingTs) ? Math.max(0, (ts - p.lastFacingTs) / 1000) : 0;
    p.lastFacingTs = ts;
    p.turn = turn;
    p.turnSource = source;
    p.facing.update(turn, emaAlpha(dtS, f.smoothingTauS), f.enter, f.exit);
  }

  private updateApproach(p: PersonState, t: Track, ts: number): void {
    const e = this.cfg.events;
    const v = p.approachSpeed;
    if (!Number.isFinite(v)) {
      p.approachSince = Number.NaN;
      return;
    }
    if (!p.approachArmed) {
      if (v < e.approachRearmSpeedMps) {
        if (Number.isNaN(p.approachSlowSince)) p.approachSlowSince = ts;
        if (ts - p.approachSlowSince >= e.approachRearmMs) p.approachArmed = true;
      } else {
        p.approachSlowSince = Number.NaN;
      }
    }
    if (v >= e.approachMinSpeedMps && p.distSmoothed <= e.approachMaxDistanceM) {
      if (Number.isNaN(p.approachSince)) p.approachSince = ts;
    } else {
      p.approachSince = Number.NaN;
    }
    if (
      p.approachArmed &&
      !Number.isNaN(p.approachSince) &&
      ts - p.approachSince >= e.approachSustainMs &&
      ts - p.lastApproachTs >= e.approachCooldownMs
    ) {
      p.approachArmed = false;
      p.approachSlowSince = Number.NaN;
      p.lastApproachTs = ts;
      this.fillObservation(p, t);
      this.emit({ type: "person_approaching", ts, person: snapshot(p.obs) });
    }
  }

  // ---------------------------------------------------------------------------------------
  // Gestures
  // ---------------------------------------------------------------------------------------

  ingestGestures(frame: GestureFrame): void {
    const ts = frame.ts;
    const W = frame.imageWidth;
    const H = frame.imageHeight;
    const g = this.cfg.gestures;
    this.handMasks.fill(0);

    for (let h = 0; h < frame.hands.length; h++) {
      const hand = frame.hands[h]!;
      const wrist = hand[HAND_WRIST];
      if (!wrist) continue;
      const cats = frame.gestures[h];
      const top = cats?.[0];
      const slot = this.associateHand(wrist.x * W, wrist.y * H, ts, W, H);
      if (slot < 0) continue;
      if (top) this.persons[slot]!.lastGestureLabel = top.categoryName;
      if (!top || top.score < g.minScore) continue;
      const s = handGestureSlot(top.categoryName);
      if (s >= 0) this.handMasks[slot] = this.handMasks[slot]! | (1 << s);
    }

    for (const t of this.tracker.tracks) {
      if (!t.active || !t.confirmed) continue;
      const p = this.persons[t.slot]!;
      let mask = this.handMasks[t.slot]!;
      const waving =
        p.waveL.reversalsInWindow > 0 ||
        p.waveR.reversalsInWindow > 0 ||
        p.waveL.moving ||
        p.waveR.moving ||
        ts - p.lastWaveTs < g.suppressOpenPalmAfterWaveMs;
      if (waving) mask &= ~(1 << OPEN_PALM_SLOT);
      const fired = p.gestures.update(ts, mask);
      if (!fired) continue;
      this.fillObservation(p, t);
      for (let i = 0; i < HAND_GESTURES.length; i++) {
        if (fired & (1 << i)) this.emitGesture(p, t.id, HAND_GESTURES[i]!, ts);
      }
    }
  }

  /** Slot of the person whose pose wrist is nearest the hand's wrist (within a gate), or -1. */
  private associateHand(hx: number, hy: number, ts: number, W: number, H: number): number {
    let best = -1;
    let bestD = Infinity;
    for (const t of this.tracker.tracks) {
      if (!t.active || !t.confirmed || ts - t.lastSeenTs > 1000) continue;
      const p = this.persons[t.slot]!;
      if (!p.hasLm) continue;
      const sw = Number.isFinite(t.scalePx) ? t.scalePx : 0.08 * W;
      for (const wi of WRISTS) {
        const d = Math.hypot(hx - p.lmX(wi) * W, hy - p.lmY(wi) * H) / sw;
        if (d < bestD) {
          bestD = d;
          best = t.slot;
        }
      }
    }
    if (best >= 0 && bestD <= this.cfg.gestures.handToWristGateSW) return best;

    // Fallback: the hand lies within someone's body box (expanded by half a shoulder width).
    best = -1;
    bestD = Infinity;
    for (const t of this.tracker.tracks) {
      if (!t.active || !t.confirmed || ts - t.lastSeenTs > 1000) continue;
      const p = this.persons[t.slot]!;
      if (!p.hasLm) continue;
      const sw = Number.isFinite(t.scalePx) ? t.scalePx : 0.08 * W;
      const f = boxOf(p, this.cfg.body.minVisibility);
      if (!f) continue;
      const pad = sw * 0.5;
      if (hx < f.minX * W - pad || hx > f.maxX * W + pad || hy < f.minY * H - pad || hy > f.maxY * H + pad) continue;
      const d = Math.abs(hx - t.cx);
      if (d < bestD) {
        bestD = d;
        best = t.slot;
      }
    }
    return best;
  }

  // ---------------------------------------------------------------------------------------
  // Faces
  // ---------------------------------------------------------------------------------------

  ingestFaces(frame: FaceFrame): void {
    const ts = frame.ts;
    const W = frame.imageWidth;
    const H = frame.imageHeight;
    const fc = this.cfg.facing;
    const m = this.faceMeasure;
    for (let i = 0; i < frame.faces.length; i++) {
      if (!measureFace(frame.faces[i]!, W, H, m)) continue;
      const slot = this.associateFace(m.noseX * W, m.noseY * H, ts, W, H);
      if (slot < 0) continue;
      const p = this.persons[slot]!;
      p.faceTs = ts;
      p.faceIpdPx = m.ipdPx;
      p.facePitch = m.pitch;
      const pitchOk = m.pitch >= fc.pitchMin && m.pitch <= fc.pitchMax;
      this.updateFacing(p, pitchOk ? m.turn : 1, "face", ts);
    }
  }

  /** Slot of the person whose pose nose is nearest the face's nose tip (within 1 SW), or -1. */
  private associateFace(nx: number, ny: number, ts: number, W: number, H: number): number {
    let best = -1;
    let bestD = Infinity;
    for (const t of this.tracker.tracks) {
      if (!t.active || ts - t.lastSeenTs > 1000) continue;
      const p = this.persons[t.slot]!;
      if (!p.hasLm) continue;
      const sw = Number.isFinite(t.scalePx) ? t.scalePx : 0.08 * W;
      const px = p.lmX(POSE.NOSE) * W;
      const py = p.lmY(POSE.NOSE) * H;
      const d = Math.hypot(nx - px, ny - py) / sw;
      if (d < bestD) {
        bestD = d;
        best = t.slot;
      }
    }
    return bestD <= 1.0 ? best : -1;
  }

  // ---------------------------------------------------------------------------------------
  // Time, focus, output
  // ---------------------------------------------------------------------------------------

  /**
   * Call periodically (for example every 250 ms) with the current time. Runs the watchdog:
   * if no pose result has arrived for `events.watchdogMs`, everyone present is declared gone
   * and the published state is emptied. A stalled pipeline is never latched as "still here".
   */
  tick(now: number): void {
    if (!this.stalled && now - this.lastPoseTs > this.cfg.events.watchdogMs) this.declareStalled(now);
  }

  /**
   * Declare the pipeline stalled now (the watchdog does this; the browser layer also does when
   * the pose model has to be switched off): onStall first, then everyone present leaves.
   */
  declareStalled(now: number): void {
    this.stalled = true;
    this.stallCount++;
    this.sinks.onStall?.(now);
    this.flush(now);
  }

  /** Declare everyone gone now (used by stop()). */
  reset(now: number): void {
    this.flush(now);
    this.stalled = true;
    this.lastPoseTs = -Infinity;
  }

  /**
   * Attach the microphone's sound state to ViewerState (the object is referenced, not copied),
   * or remove it with undefined when the microphone side is not running.
   */
  setSound(sound: { level: number; speaking: boolean } | undefined): void {
    this.viewerState.sound = sound;
  }

  /** Publish the current ViewerState now (used for the microphone's cadence when no camera runs). */
  publishNow(ts: number): void {
    this.publish(ts);
  }

  /** Update camera parameters at run time (for example after measuring the field of view). */
  setCamera(camera: Partial<CoreConfig["camera"]>): void {
    Object.assign(this.cfg.camera, camera);
  }

  private flush(now: number): void {
    this.tracker.clear();
    for (let r = 0; r < this.tracker.removedCount; r++) this.emitLeft(this.tracker.removedIds[r]!, this.tracker.removedSlots[r]!, now);
    this.tracker.removedCount = 0;
    this.announced = 0;
    this.focus.reset();
    this.publish(now);
  }

  private updateFocus(ts: number): void {
    const fcfg = this.cfg.focus;
    let n = 0;
    for (const t of this.tracker.tracks) {
      if (!t.active || !t.confirmed) continue;
      const p = this.persons[t.slot]!;
      this.focusIds[n] = t.id;
      this.focusScores[n] = focusScore(p.facing.facing, p.distSmoothed, ts - p.lastGestureTs <= fcfg.gestureBoostMs, fcfg);
      n++;
    }
    this.focus.update(ts, this.focusIds, this.focusScores, n);
  }

  private fillObservation(p: PersonState, t: Track): void {
    const o = p.obs;
    o.id = t.id;
    o.angleDeg = roundTo(p.angleDeg, 1);
    o.elevationDeg = roundTo(p.elevationDeg, 1);
    // Not detected in the latest pose result: position is being held from the last detection.
    o.coasting = t.seen ? undefined : true;
    o.facing = p.facing.facing;
    o.distanceM = Number.isFinite(p.distSmoothed) ? roundTo(p.distSmoothed, 2) : undefined;
    o.approachSpeedMps = Number.isFinite(p.approachSpeed) ? roundTo(p.approachSpeed, 2) : undefined;
  }

  private publish(ts: number): void {
    const vs = this.viewerState;
    vs.ts = ts;
    const people = vs.people;
    people.length = 0;
    for (const t of this.tracker.tracks) {
      if (!t.active || !t.confirmed) continue;
      people.push(this.persons[t.slot]!.obs);
    }
    // Stable order by id (insertion sort, in place).
    for (let i = 1; i < people.length; i++) {
      const x = people[i]!;
      let j = i - 1;
      while (j >= 0 && people[j]!.id > x.id) {
        people[j + 1] = people[j]!;
        j--;
      }
      people[j + 1] = x;
    }
    vs.focusId = this.focus.focusId > 0 ? this.focus.focusId : undefined;
    this.sinks.onViewerState?.(vs);
  }

  /**
   * `slot` still holds the person's state here (it is only reset when reused, later in the
   * same update). visitSeconds runs from arrival to the last detection, so the dropout grace
   * before "left" is not counted.
   */
  private emitLeft(id: number, slot: number, ts: number): void {
    if (this.announced > 0) this.announced--;
    if (this.focus.focusId === id) this.focus.reset();
    const p = this.persons[slot]!;
    for (const det of [p.waveL, p.waveR]) {
      det.endEpisode();
      this.passEpisode(det);
    }
    const e: PerceptionEvent = { type: "person_left", ts, count: this.announced, personId: id };
    if (Number.isFinite(p.lastUpdateTs) && Number.isFinite(p.enteredTs)) e.visitSeconds = roundTo(Math.max(0, p.lastUpdateTs - p.enteredTs) / 1000, 1);
    this.emit(e);
  }

  private emitGesture(p: PersonState, id: number, gesture: GestureId, ts: number): void {
    p.lastGestureTs = ts;
    if (this.cfg.focus.switchOnGesture) this.focus.force(id);
    this.emit({ type: "gesture", ts, gesture, person: snapshot(p.obs) });
  }

  private emit(e: PerceptionEvent): void {
    this.sinks.onEvent?.(e);
  }
}

const WRISTS = [POSE.LEFT_WRIST, POSE.RIGHT_WRIST] as const;

const scratchBox = { minX: 0, minY: 0, maxX: 0, maxY: 0 };
function boxOf(p: PersonState, minVis: number): typeof scratchBox | undefined {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < POSE_LANDMARK_COUNT; i++) {
    if (p.lmVis(i) < minVis) continue;
    const x = p.lmX(i);
    const y = p.lmY(i);
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }
  if (minX === Infinity) return undefined;
  scratchBox.minX = minX;
  scratchBox.minY = minY;
  scratchBox.maxX = maxX;
  scratchBox.maxY = maxY;
  return scratchBox;
}

/** A fresh copy of an observation without undefined optional fields (for events and the wire). */
export function snapshot(o: PersonObservation): PersonObservation {
  const out: PersonObservation = { id: o.id, angleDeg: o.angleDeg, facing: o.facing };
  if (o.elevationDeg !== undefined) out.elevationDeg = o.elevationDeg;
  if (o.distanceM !== undefined) out.distanceM = o.distanceM;
  if (o.approachSpeedMps !== undefined) out.approachSpeedMps = o.approachSpeedMps;
  if (o.coasting) out.coasting = true;
  return out;
}

/** Deep copy of a ViewerState (the live one is reused between publications). */
export function cloneViewerState(s: ViewerState): ViewerState {
  const out: ViewerState = { ts: s.ts, people: s.people.map(snapshot) };
  if (s.focusId !== undefined) out.focusId = s.focusId;
  if (s.sound) out.sound = { level: s.sound.level, speaking: s.sound.speaking };
  return out;
}
