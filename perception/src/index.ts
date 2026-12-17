/**
 * Living-frame camera perception.
 *
 *   const perception = createPerception({ source: stream, cameraHorizontalFovDeg: 70, audio: { enabled: true } });
 *   perception.onViewerState((s) => reflexes.update(s));   // continuous, stays in the page
 *   perception.onEvent((e) => director.send(e));           // discrete, for the director
 *   await perception.start();
 *
 * The browser-free core (PerceptionCore and its parts) is exported too, for tests, tuning, or
 * running in a Web Worker.
 */

export { createPerception } from "./browser/perception";
export type { DebugFrame, Perception, PerceptionStats, TaskStats, TaskStatus, Unsubscribe } from "./browser/perception";
export {
  DEFAULT_AUDIO_OPTIONS,
  DEFAULT_FACE_OPTIONS,
  DEFAULT_GESTURE_OPTIONS,
  DEFAULT_MODEL_URLS,
  DEFAULT_POSE_OPTIONS,
  MEDIAPIPE_VERSION,
  TASK_NAMES,
} from "./config";
export type {
  AudioClassifierOptions,
  AudioOptions,
  FaceTaskOptions,
  GestureTaskOptions,
  HeardOptions,
  ModelUrls,
  PerceptionOptions,
  PoseTaskOptions,
  TaskName,
  TaskOptions,
} from "./config";

export { PerceptionCore, PersonState, cloneViewerState, snapshot } from "./core/engine";
export type { CoreSinks } from "./core/engine";
export { DEFAULT_CORE_CONFIG, mergeConfig, resolveCoreConfig } from "./core/config";
export type { CoreConfig, DeepPartial } from "./core/config";
export { angleFromNormalizedX, distanceFromSize, elevationFromNormalized, focalLengthPx, normalizedXFromAngle, verticalFovDeg } from "./core/geometry";
export { CANNED_GESTURE_MAP, HAND_GESTURES } from "./core/gestures";
export type { ArmEpisode } from "./core/wave";
export { AudioCore } from "./core/audio/engine";
export type { AudioSinks, SoundState } from "./core/audio/engine";
export { DEFAULT_AUDIO_CORE_CONFIG, resolveAudioCoreConfig } from "./core/audio/config";
export type { AudioCoreConfig, LabelRule, LevelConfig, HeardConfig } from "./core/audio/config";
export { CLASS_LABELS, LabelMapper, normalizeClassName } from "./core/audio/labels";
export { combineStatus } from "./core/status";
export type { SubStatus } from "./core/status";
export type { AudioStats } from "./browser/audio-pipeline";
export type { SpeechAvailability } from "./browser/speech";
export type { FaceFrame, GestureFrame, LandmarkLike, LandmarkList, PoseFrame } from "./core/types";

export type { GestureId, PerceptionEvent, PerceptionStatus, PersonObservation, SoundLabel, ViewerState } from "./protocol";
export { EVENT_TYPES, MAX_HEARD_CHARS, PROTOCOL_VERSION, SOUND_LABELS } from "./protocol";
