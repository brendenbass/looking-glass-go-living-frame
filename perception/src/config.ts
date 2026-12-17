/**
 * Options for createPerception(), with defaults, and the one place that says where MediaPipe's
 * runtime files come from. To self-host later, copy the files and override `models`.
 */

import type { AudioCoreConfig } from "./core/audio/config";
import type { CoreConfig, DeepPartial } from "./core/config";

/**
 * Must equal the exact versions of @mediapipe/tasks-vision and @mediapipe/tasks-audio in
 * package.json (a test checks this), so the WASM always matches the JavaScript.
 */
export const MEDIAPIPE_VERSION = "1.2.3";

export interface ModelUrls {
  /**
   * Folder holding vision_wasm_internal.{js,wasm}. Google's MediaPipe documentation loads these
   * from the jsDelivr mirror of the npm package; it is pinned here to the installed version so
   * the WASM always matches the JavaScript. (The same files are in
   * node_modules/@mediapipe/tasks-vision/wasm for self-hosting.)
   */
  wasmBase: string;
  /** Model bundles, from Google's official model storage, pinned to version 1 of each. */
  poseLite: string;
  poseFull: string;
  poseHeavy: string;
  gestureRecognizer: string;
  faceLandmarker: string;
  /** Folder holding audio_wasm_internal.* and audio_wasm_module_internal.* (tasks-audio). */
  audioWasmBase: string;
  /** YAMNet sound classifier, 521 AudioSet classes, about 4.1 MB. */
  yamnet: string;
}

const GOOGLE_MODELS = "https://storage.googleapis.com/mediapipe-models";

export const DEFAULT_MODEL_URLS: ModelUrls = {
  wasmBase: `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MEDIAPIPE_VERSION}/wasm`,
  poseLite: `${GOOGLE_MODELS}/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task`,
  poseFull: `${GOOGLE_MODELS}/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task`,
  poseHeavy: `${GOOGLE_MODELS}/pose_landmarker/pose_landmarker_heavy/float16/1/pose_landmarker_heavy.task`,
  gestureRecognizer: `${GOOGLE_MODELS}/gesture_recognizer/gesture_recognizer/float16/1/gesture_recognizer.task`,
  faceLandmarker: `${GOOGLE_MODELS}/face_landmarker/face_landmarker/float16/1/face_landmarker.task`,
  audioWasmBase: `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-audio@${MEDIAPIPE_VERSION}/wasm`,
  yamnet: `${GOOGLE_MODELS}/audio_classifier/yamnet/float32/1/yamnet.tflite`,
};

export type TaskName = "pose" | "gestures" | "faces";
export const TASK_NAMES: readonly TaskName[] = ["pose", "gestures", "faces"];

export interface TaskOptions {
  enabled: boolean;
  /** Target inference rate, runs per second. */
  hz: number;
}

export interface PoseTaskOptions extends TaskOptions {
  /** lite (about 5.8 MB) is plenty for presence, position and waves; full/heavy cost more. */
  model: "lite" | "full" | "heavy";
  minDetectionConfidence: number;
  minPresenceConfidence: number;
  minTrackingConfidence: number;
}

export interface GestureTaskOptions extends TaskOptions {
  /** Hands looked for per frame (cost grows with this). */
  numHands: number;
  /** Skip the gesture model while nobody is present. */
  onlyWhenSomeonePresent: boolean;
  minDetectionConfidence: number;
  minPresenceConfidence: number;
  minTrackingConfidence: number;
}

export interface FaceTaskOptions extends TaskOptions {
  /** Skip the face model unless someone is within core.facing.faceMaxDistanceM. */
  onlyWhenNear: boolean;
  minDetectionConfidence: number;
  minPresenceConfidence: number;
  minTrackingConfidence: number;
}

export interface AudioClassifierOptions {
  /** Run the YAMNet sound classifier (needed for sound labels other than loud_noise). */
  enabled: boolean;
  /** Try a module Worker first (falls back to the main thread if it cannot start). */
  useWorker: boolean;
  /** Length of audio classified each time, ms (YAMNet looks at 0.975 s). */
  windowMs: number;
  /** Scores below this are dropped inside the classifier. */
  scoreThreshold: number;
}

export interface HeardOptions {
  /**
   * Off by default. When on, short phrases are transcribed with Chrome's on-device speech
   * recognition only (never the cloud mode) and emitted as `heard` events. Needs the
   * on-device language pack (installSpeechPack(), from a click).
   */
  enabled: boolean;
  lang: string;
}

export interface AudioOptions {
  /** Off by default: the microphone is never opened or analysed unless this is true. */
  enabled: boolean;
  /**
   * Stream with the microphone track. Defaults to `source` when that is a MediaStream (or a
   * <video> whose srcObject is one) with an audio track.
   */
  source?: MediaStream;
  classifier: AudioClassifierOptions;
  heard: HeardOptions;
  /** stop() (and switching audio off) stops the microphone track, releasing the device. */
  releaseMicrophoneOnStop: boolean;
  /** Frames per level hop in the AudioWorklet (1024 = 21 ms at 48 kHz). */
  hop: number;
  core?: DeepPartial<AudioCoreConfig>;
}

export const DEFAULT_AUDIO_OPTIONS: Omit<AudioOptions, "source" | "core"> = {
  enabled: false,
  classifier: { enabled: true, useWorker: true, windowMs: 975, scoreThreshold: 0.02 },
  heard: { enabled: false, lang: "en-US" },
  releaseMicrophoneOnStop: true,
  hop: 1024,
};

export interface PerceptionOptions {
  /**
   * Camera feed: a MediaStream (getUserMedia, or later a WebRTC relay) or a playing <video>.
   * Optional: without a video track the camera side is simply off (microphone only).
   */
  source?: MediaStream | HTMLVideoElement;
  /** Horizontal field of view of the source frames, degrees. Needed for angleDeg and distanceM. Default 70. */
  cameraHorizontalFovDeg?: number;
  /** True if the source frames are already mirrored. getUserMedia frames are not. Default false. */
  mirrored?: boolean;
  /** Camera axis relative to the display's centre line, contract convention. Default 0. */
  cameraYawOffsetDeg?: number;
  /** Camera tilt above the display's centre line, degrees (positive = tilted up). Default 0. */
  cameraPitchOffsetDeg?: number;
  /** MediaPipe delegate. GPU is tried first and falls back to CPU if it cannot start. */
  delegate?: "GPU" | "CPU";
  pose?: Partial<PoseTaskOptions>;
  gestures?: Partial<GestureTaskOptions>;
  faces?: Partial<FaceTaskOptions>;
  models?: Partial<ModelUrls>;
  /** Thresholds for tracking, events, wave, focus and body sizes (see core/config.ts). */
  core?: DeepPartial<CoreConfig>;
  /** Watchdog and stats interval, ms. Default 250. */
  tickMs?: number;
  /** Microphone pipeline. Off unless `audio.enabled` is true. */
  audio?: {
    enabled?: boolean;
    source?: MediaStream;
    classifier?: Partial<AudioClassifierOptions>;
    heard?: Partial<HeardOptions>;
    releaseMicrophoneOnStop?: boolean;
    hop?: number;
    core?: DeepPartial<AudioCoreConfig>;
  };
}

export const DEFAULT_POSE_OPTIONS: PoseTaskOptions = {
  enabled: true,
  hz: 12,
  model: "lite",
  minDetectionConfidence: 0.5,
  minPresenceConfidence: 0.5,
  minTrackingConfidence: 0.5,
};

export const DEFAULT_GESTURE_OPTIONS: GestureTaskOptions = {
  enabled: true,
  hz: 6,
  numHands: 2,
  onlyWhenSomeonePresent: true,
  minDetectionConfidence: 0.5,
  minPresenceConfidence: 0.5,
  minTrackingConfidence: 0.5,
};

export const DEFAULT_FACE_OPTIONS: FaceTaskOptions = {
  enabled: true,
  hz: 5,
  onlyWhenNear: true,
  minDetectionConfidence: 0.5,
  minPresenceConfidence: 0.5,
  minTrackingConfidence: 0.5,
};
