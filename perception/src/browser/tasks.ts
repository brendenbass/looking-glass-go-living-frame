/**
 * Thin wrappers around MediaPipe Tasks for Web. This is the only file that imports
 * @mediapipe/tasks-vision. Each wrapper loads one model (GPU first, CPU if the GPU delegate
 * cannot start) and runs it synchronously on a video frame in VIDEO mode.
 *
 * Moving inference off the main thread later means re-implementing this file inside a
 * Worker (MediaPipe 1.x can load its WASM in a module worker) and posting ImageBitmaps or
 * VideoFrames to it; PerceptionCore and the scheduler in perception.ts stay as they are.
 */

import {
  FaceLandmarker,
  FilesetResolver,
  GestureRecognizer,
  PoseLandmarker,
  type FaceLandmarkerResult,
  type GestureRecognizerResult,
  type PoseLandmarkerResult,
} from "@mediapipe/tasks-vision";
import type { FaceTaskOptions, GestureTaskOptions, ModelUrls, PoseTaskOptions } from "../config";

export type Delegate = "GPU" | "CPU";
export type WasmFileset = Awaited<ReturnType<typeof FilesetResolver.forVisionTasks>>;

export function resolveFileset(urls: ModelUrls): Promise<WasmFileset> {
  return FilesetResolver.forVisionTasks(urls.wasmBase);
}

async function withFallback<T>(preferred: Delegate, create: (d: Delegate) => Promise<T>): Promise<{ task: T; delegate: Delegate }> {
  try {
    return { task: await create(preferred), delegate: preferred };
  } catch (err) {
    if (preferred !== "GPU") throw err;
    console.warn("[perception] GPU delegate failed, retrying on CPU:", err);
    return { task: await create("CPU"), delegate: "CPU" };
  }
}

export interface LoadedTask<R> {
  readonly delegate: Delegate;
  run(video: HTMLVideoElement, timestampMs: number, onResult: (r: R) => void): void;
  close(): void;
}

export async function loadPose(
  fileset: WasmFileset,
  urls: ModelUrls,
  opts: PoseTaskOptions,
  numPoses: number,
  delegate: Delegate,
): Promise<LoadedTask<PoseLandmarkerResult>> {
  const modelAssetPath = opts.model === "heavy" ? urls.poseHeavy : opts.model === "full" ? urls.poseFull : urls.poseLite;
  const { task, delegate: used } = await withFallback(delegate, (d) =>
    PoseLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath, delegate: d },
      runningMode: "VIDEO",
      numPoses,
      minPoseDetectionConfidence: opts.minDetectionConfidence,
      minPosePresenceConfidence: opts.minPresenceConfidence,
      minTrackingConfidence: opts.minTrackingConfidence,
      outputSegmentationMasks: false,
    }),
  );
  return {
    delegate: used,
    // The callback form avoids copying results; we only read landmarks inside it.
    run: (video, ts, onResult) => task.detectForVideo(video, ts, onResult),
    close: () => task.close(),
  };
}

export async function loadGestures(
  fileset: WasmFileset,
  urls: ModelUrls,
  opts: GestureTaskOptions,
  delegate: Delegate,
): Promise<LoadedTask<GestureRecognizerResult>> {
  const { task, delegate: used } = await withFallback(delegate, (d) =>
    GestureRecognizer.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: urls.gestureRecognizer, delegate: d },
      runningMode: "VIDEO",
      numHands: opts.numHands,
      minHandDetectionConfidence: opts.minDetectionConfidence,
      minHandPresenceConfidence: opts.minPresenceConfidence,
      minTrackingConfidence: opts.minTrackingConfidence,
    }),
  );
  return {
    delegate: used,
    run: (video, ts, onResult) => onResult(task.recognizeForVideo(video, ts)),
    close: () => task.close(),
  };
}

export async function loadFaces(
  fileset: WasmFileset,
  urls: ModelUrls,
  opts: FaceTaskOptions,
  numFaces: number,
  delegate: Delegate,
): Promise<LoadedTask<FaceLandmarkerResult>> {
  const { task, delegate: used } = await withFallback(delegate, (d) =>
    FaceLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: urls.faceLandmarker, delegate: d },
      runningMode: "VIDEO",
      numFaces,
      minFaceDetectionConfidence: opts.minDetectionConfidence,
      minFacePresenceConfidence: opts.minPresenceConfidence,
      minTrackingConfidence: opts.minTrackingConfidence,
      outputFaceBlendshapes: false,
      outputFacialTransformationMatrixes: false,
    }),
  );
  return {
    delegate: used,
    run: (video, ts, onResult) => onResult(task.detectForVideo(video, ts)),
    close: () => task.close(),
  };
}

/** Pose skeleton connections, re-exported so the demo does not import MediaPipe itself. */
export function poseConnections(): ReadonlyArray<{ start: number; end: number }> {
  return PoseLandmarker.POSE_CONNECTIONS;
}

export function handConnections(): ReadonlyArray<{ start: number; end: number }> {
  return GestureRecognizer.HAND_CONNECTIONS;
}
