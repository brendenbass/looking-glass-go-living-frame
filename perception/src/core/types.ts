/**
 * Input types for the pure perception core. They are structural subsets of MediaPipe's
 * result types, so MediaPipe results can be passed straight in without copying, while the
 * core itself never imports MediaPipe or touches the DOM.
 *
 * Coordinates are MediaPipe's normalised image coordinates: x and y in [0, 1] across the
 * frame as the camera delivers it (x = 0 is the left edge of the delivered frame, y = 0 the
 * top). Landmarks slightly outside [0, 1] are possible and allowed.
 */

export interface LandmarkLike {
  readonly x: number;
  readonly y: number;
  readonly z?: number;
  /** Likelihood the landmark is visible (pose only; hand and face landmarks leave it 0 or unset). */
  readonly visibility?: number;
}

export type LandmarkList = ReadonlyArray<LandmarkLike>;

export interface CategoryLike {
  readonly categoryName: string;
  readonly score: number;
}

/** One pose-landmarker result. `ts` is epoch milliseconds (monotonic within a session). */
export interface PoseFrame {
  ts: number;
  imageWidth: number;
  imageHeight: number;
  /** One 33-landmark list per detected person. */
  poses: ReadonlyArray<LandmarkList>;
}

/** One gesture-recogniser result: hand landmarks plus the canned gesture per hand. */
export interface GestureFrame {
  ts: number;
  imageWidth: number;
  imageHeight: number;
  /** One 21-landmark list per detected hand. */
  hands: ReadonlyArray<LandmarkList>;
  /** Parallel to `hands`: ranked gesture categories per hand (MediaPipe canned names). */
  gestures: ReadonlyArray<ReadonlyArray<CategoryLike>>;
}

/** One face-landmarker result. */
export interface FaceFrame {
  ts: number;
  imageWidth: number;
  imageHeight: number;
  /** One 478-landmark list per detected face (468 mesh points plus 10 iris points). */
  faces: ReadonlyArray<LandmarkList>;
}

/** BlazePose landmark indices used here. "Left"/"right" are the person's own sides. */
export const POSE = {
  NOSE: 0,
  LEFT_EYE: 2,
  RIGHT_EYE: 5,
  LEFT_EAR: 7,
  RIGHT_EAR: 8,
  LEFT_SHOULDER: 11,
  RIGHT_SHOULDER: 12,
  LEFT_ELBOW: 13,
  RIGHT_ELBOW: 14,
  LEFT_WRIST: 15,
  RIGHT_WRIST: 16,
  LEFT_HIP: 23,
  RIGHT_HIP: 24,
} as const;

export const POSE_LANDMARK_COUNT = 33;

/** Face-mesh landmark indices used here. */
export const FACE = {
  NOSE_TIP: 1,
  FOREHEAD: 10,
  CHIN: 152,
  /** Face-oval points at the two sides of the face, roughly at the ears. */
  SIDE_A: 234,
  SIDE_B: 454,
  /** Iris centres (present because the face landmarker outputs 478 points). */
  IRIS_A: 468,
  IRIS_B: 473,
} as const;

export const HAND_WRIST = 0;
