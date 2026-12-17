/**
 * Configuration of the pure perception core (tracking, geometry, wave, events, focus).
 * Every threshold lives here with its default and the reason for it. Times are milliseconds
 * unless the name says otherwise; "SW" means shoulder widths (the person's own apparent
 * shoulder width in the image), which makes movement thresholds independent of distance.
 */

export interface CameraConfig {
  /** Horizontal field of view of the frames MediaPipe sees, in degrees. Measure it; see the demo checklist. */
  horizontalFovDeg: number;
  /**
   * True if the frames handed to MediaPipe are already mirrored (selfie view). A webcam via
   * getUserMedia delivers unmirrored frames, so the default is false. Mirroring the on-screen
   * preview with CSS does not change this.
   */
  mirrored: boolean;
  /**
   * Angle, in the contract's convention, of the camera's optical axis relative to the display's
   * centre line. 0 when the camera sits at the display and points straight out of it.
   */
  yawOffsetDeg: number;
  /**
   * Tilt of the camera's optical axis above the display's centre line, degrees (positive =
   * camera tilted up). 0 when the camera points straight out of the display.
   */
  pitchOffsetDeg: number;
}

export interface BodyConfig {
  /** Assumed adult shoulder-joint to shoulder-joint width (biacromial breadth is about 0.36 to 0.41 m). */
  shoulderWidthM: number;
  /** Assumed shoulder-joint to hip-joint height for an upright adult. */
  torsoLengthM: number;
  /** Assumed ear-to-ear width of the head (about 0.14 to 0.16 m), used when shoulders are out of frame. */
  headWidthM: number;
  /** Assumed adult inter-pupillary distance (mean about 63 mm), used with face landmarks. */
  interPupillaryM: number;
  /** Pose landmarks below this visibility are ignored. */
  minVisibility: number;
  /** Clamp on any distance estimate. */
  minDistanceM: number;
  maxDistanceM: number;
}

export interface TrackingConfig {
  /** Upper bound on people tracked at once (MediaPipe numPoses should match). Sizes the pools. */
  maxPeople: number;
  /** A new detection must be matched this many frames in a row before it becomes a person. */
  enterMinConsecutiveHits: number;
  /** A not-yet-confirmed track is dropped after missing this long. */
  tentativeMaxMissMs: number;
  /** A confirmed person who is not detected for this long has left (dropout grace). */
  leaveAfterMissingMs: number;
  /** Association gate radius in SW around the predicted position. */
  gateSW: number;
  /** The gate grows by this fraction per second a track has been missing (max 2x). */
  gateGrowthPerS: number;
  /** Apparent size may change by up to this factor between consecutive frames... */
  sizeGate: number;
  /** ...and by this further factor over a one-second dropout. */
  sizeGateGrowth: number;
  /** Vertical offsets count this much relative to horizontal ones (people mostly move sideways). */
  verticalWeight: number;
  /** Constant-velocity prediction is used for at most this long into a dropout, then held. */
  maxCoastMs: number;
  /** Time constant for the velocity estimate, seconds. */
  velocityTauS: number;
}

export interface FilterConfig {
  /** One-Euro filter on angleDeg: cutoff at rest (Hz) and speed coefficient (per deg/s). */
  angleMinCutoffHz: number;
  angleBeta: number;
  /** Time constant of the exponential smoothing on distance, seconds. */
  distanceTauS: number;
  /** approachSpeedMps is a least-squares slope of distance over this window. */
  approachWindowMs: number;
  /** ...and needs at least this much history inside the window. */
  approachMinSpanMs: number;
}

export interface FacingConfig {
  /**
   * Head-turn measure: 0 = face square to the camera, 1 = profile or back. Facing turns on when
   * the smoothed measure drops below `enter` and off when it rises above `exit` (hysteresis).
   */
  enter: number;
  exit: number;
  /** Time constant of the smoothing on the head-turn measure, seconds. */
  smoothingTauS: number;
  /** Face-landmark results older than this are ignored in favour of the pose-based cue. */
  faceFreshMs: number;
  /** Run the face landmarker only while someone is estimated at or closer than this. */
  faceMaxDistanceM: number;
  /**
   * Nose position between forehead and chin (0 top, 1 bottom) outside this range means the
   * head is tipped too far up or down to count as facing.
   */
  pitchMin: number;
  pitchMax: number;
  /** Treat a shoulder order that implies a back view as "not facing" (pose cue only). */
  backViewCue: boolean;
}

export interface WaveConfig {
  /** Wrist must be above the elbow by this many SW to count as raised. */
  raiseMarginSW: number;
  /** Wrist and elbow visibility needed. */
  minVisibility: number;
  /** A swing must travel this many SW before a direction reversal counts (rejects jitter). */
  minSwingSW: number;
  /**
   * ...and never fewer than this many pixels (in the frame as delivered). Far from the camera,
   * and more so with a wide lens, minSwingSW is only a few pixels, the size of the pose model's
   * own jitter; this floor keeps jitter from counting there.
   */
  minSwingPx: number;
  /** Reversals closer together than this are not counted (rejects single-frame spikes). */
  minReversalGapMs: number;
  /**
   * Time constant of smoothing on the wrist track before reversal counting, ms (0 = off).
   * Off by default: at 12 pose results per second it erases fast waves (3 Hz) before it
   * removes much jitter.
   */
  smoothingTauMs: number;
  /** Reversals needed inside the rolling window to fire. */
  minReversals: number;
  /** Rolling window for counting reversals; old reversals expire one by one (no hard reset). */
  windowMs: number;
  /** The raised state survives brief visibility or pose glitches this long. */
  dropToleranceMs: number;
  /** After firing, the arm must be lowered at least this long before it can fire again... */
  rearmLoweredMs: number;
  /** ...and not within this cooldown of the last wave by the same person. */
  cooldownMs: number;
  /** A gap in samples longer than this (stalled pipeline) clears the motion history. */
  maxSampleGapMs: number;
  /** Below this apparent shoulder width (px) the person is too small to judge a wave. */
  minShoulderPx: number;
}

export interface GestureConfig {
  /** Minimum gesture-recogniser score. */
  minScore: number;
  /** Consecutive gesture frames needed before a hand gesture fires. */
  minConsecutiveFrames: number;
  /**
   * An open palm must also be held (still, not waving) this long, because every wave starts
   * as a raised open palm before the swing is established.
   */
  openPalmMinHoldMs: number;
  /** The same gesture must be absent this long before it can fire again... */
  rearmAbsentMs: number;
  /** ...and not within this cooldown for the same person. */
  cooldownMs: number;
  /** Suppress open_palm while the same person is waving or has just waved. */
  suppressOpenPalmAfterWaveMs: number;
  /** A hand is attributed to a person if its wrist is within this many SW of a pose wrist. */
  handToWristGateSW: number;
}

export interface EventConfig {
  /** person_lingering fires after this much continuous presence... */
  lingerAfterMs: number;
  /** ...and then again every this long while the person stays. */
  lingerRepeatMs: number;
  /** person_approaching: approach speed at least this... */
  approachMinSpeedMps: number;
  /** ...sustained this long... */
  approachSustainMs: number;
  /** ...within this distance; re-armed after speed stays below `approachRearmSpeedMps` for `approachRearmMs`. */
  approachMaxDistanceM: number;
  approachRearmSpeedMps: number;
  approachRearmMs: number;
  /** Minimum time between two approach events for the same person. */
  approachCooldownMs: number;
  /** If no pose result arrives for this long, the scene is declared empty. */
  watchdogMs: number;
}

export interface FocusConfig {
  /** Score bonus for a person facing the display. With proximity capped at 2 this makes facing dominate. */
  facingBonus: number;
  /** Proximity term is 1 / max(distanceM, nearClampM). */
  nearClampM: number;
  /** Used when a person's distance is unknown. */
  unknownDistanceM: number;
  /** Bonus for a person who gestured in the last `gestureBoostMs`. */
  gestureBonus: number;
  gestureBoostMs: number;
  /** A challenger must beat the current focus by this margin... */
  switchMargin: number;
  /** ...continuously for this long before focus moves (stickiness). */
  switchHoldMs: number;
  /** A gesture moves focus to the person who made it immediately. */
  switchOnGesture: boolean;
}

export interface CoreConfig {
  camera: CameraConfig;
  body: BodyConfig;
  tracking: TrackingConfig;
  filters: FilterConfig;
  facing: FacingConfig;
  wave: WaveConfig;
  gestures: GestureConfig;
  events: EventConfig;
  focus: FocusConfig;
}

export type DeepPartial<T> = { [K in keyof T]?: T[K] extends object ? DeepPartial<T[K]> : T[K] };

export const DEFAULT_CORE_CONFIG: CoreConfig = {
  camera: {
    horizontalFovDeg: 70,
    mirrored: false,
    yawOffsetDeg: 0,
    pitchOffsetDeg: 0,
  },
  body: {
    shoulderWidthM: 0.38,
    torsoLengthM: 0.5,
    headWidthM: 0.15,
    interPupillaryM: 0.063,
    minVisibility: 0.5,
    minDistanceM: 0.25,
    maxDistanceM: 12,
  },
  tracking: {
    maxPeople: 3,
    enterMinConsecutiveHits: 3,
    tentativeMaxMissMs: 400,
    leaveAfterMissingMs: 2000,
    gateSW: 1.5,
    gateGrowthPerS: 1.0,
    sizeGate: 1.4,
    sizeGateGrowth: 1.6,
    verticalWeight: 0.5,
    maxCoastMs: 800,
    velocityTauS: 0.25,
  },
  filters: {
    angleMinCutoffHz: 1.0,
    angleBeta: 0.02,
    distanceTauS: 0.5,
    approachWindowMs: 1500,
    approachMinSpanMs: 800,
  },
  facing: {
    // With typical face proportions these correspond to a head turn of about 19 degrees
    // (becomes facing) and 25 degrees (stops facing) away from the camera.
    enter: 0.45,
    exit: 0.6,
    smoothingTauS: 0.2,
    faceFreshMs: 700,
    faceMaxDistanceM: 2.5,
    pitchMin: 0.3,
    pitchMax: 0.8,
    backViewCue: true,
  },
  wave: {
    // Wrist level with the elbow or a little above it.
    raiseMarginSW: 0.05,
    minVisibility: 0.5,
    // Two reversals of 0.28 SW (about 11 cm for an adult) within 1.6 s, but never under 16 px.
    // The floor comes from synthetic jitter (test/wave.test.ts): a still raised hand with 2 px
    // of per-frame jitter gives no wave in 40,000 s from 16 px up (15 px: 10). It binds beyond
    // about 2.4 m on the G100's 120° lens (6 m on a 70° camera). With 5 px of jitter it would
    // need 38 px, which makes far waves on the G100 harder than before; a false wave is cheap
    // (at most one per raise of the arm: the detector disarms until the hand is lowered), so the
    // floor is set for 2 px and can be tuned per camera (the page's `waveMinPx`).
    minSwingSW: 0.28,
    minSwingPx: 16,
    minReversalGapMs: 120,
    smoothingTauMs: 0,
    minReversals: 2,
    windowMs: 1600,
    dropToleranceMs: 250,
    rearmLoweredMs: 300,
    cooldownMs: 2500,
    maxSampleGapMs: 600,
    minShoulderPx: 12,
  },
  gestures: {
    minScore: 0.6,
    minConsecutiveFrames: 2,
    openPalmMinHoldMs: 700,
    rearmAbsentMs: 800,
    cooldownMs: 4000,
    suppressOpenPalmAfterWaveMs: 2000,
    handToWristGateSW: 0.8,
  },
  events: {
    lingerAfterMs: 8000,
    lingerRepeatMs: 60000,
    approachMinSpeedMps: 0.35,
    approachSustainMs: 500,
    approachMaxDistanceM: 8,
    approachRearmSpeedMps: 0.1,
    approachRearmMs: 1000,
    approachCooldownMs: 10000,
    watchdogMs: 2000,
  },
  focus: {
    facingBonus: 2,
    nearClampM: 0.5,
    unknownDistanceM: 3,
    gestureBonus: 1.5,
    gestureBoostMs: 4000,
    switchMargin: 0.3,
    switchHoldMs: 1500,
    switchOnGesture: true,
  },
};

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/** Deep-merge `override` onto a deep copy of `base`. Undefined values in `override` are ignored. */
export function mergeConfig<T>(base: T, override?: DeepPartial<T>): T {
  const out = structuredClone(base) as Record<string, unknown>;
  if (!override) return out as T;
  for (const [key, value] of Object.entries(override as Record<string, unknown>)) {
    if (value === undefined) continue;
    const current = out[key];
    out[key] = isPlainObject(current) && isPlainObject(value) ? mergeConfig(current, value) : value;
  }
  return out as T;
}

export function resolveCoreConfig(override?: DeepPartial<CoreConfig>): CoreConfig {
  const cfg = mergeConfig(DEFAULT_CORE_CONFIG, override);
  const fov = cfg.camera.horizontalFovDeg;
  if (!(fov > 1 && fov < 179)) throw new RangeError(`camera.horizontalFovDeg must be between 1 and 179, got ${fov}`);
  if (!(cfg.tracking.maxPeople >= 1 && cfg.tracking.maxPeople <= 6)) {
    throw new RangeError(`tracking.maxPeople must be 1..6, got ${cfg.tracking.maxPeople}`);
  }
  return cfg;
}
