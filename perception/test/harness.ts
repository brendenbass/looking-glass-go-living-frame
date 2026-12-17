/** Drive a PerceptionCore through a scripted scene with fake time. */

import type { PerceptionEvent, ViewerState } from "../src/protocol";
import type { CoreConfig, DeepPartial } from "../src/core/config";
import { cloneViewerState, PerceptionCore } from "../src/core/engine";
import type { LandmarkLike } from "../src/core/types";
import type { ArmEpisode } from "../src/core/wave";
import { CAM, makeHand, makePose, Rng, type Camera, type PersonSpec } from "./synth";

export const T0 = 1_750_000_000_000; // an epoch-ms start time

export interface GestureSpec {
  /** Index into the people array returned for this time. */
  person: number;
  /** MediaPipe canned name, e.g. "Thumb_Up". */
  name: string;
  score?: number;
  /** Which wrist the hand is at. */
  hand?: "left" | "right";
}

export interface SceneOptions {
  durationMs: number;
  poseHz?: number;
  gestureHz?: number;
  /** People in view at time t (ms since start). Return null to simulate a stalled pipeline (no result at all). */
  people: (t: number) => PersonSpec[] | null;
  /** Return true to drop person i from the pose result at time t (detector flicker). */
  dropout?: (t: number, i: number) => boolean;
  /** Extra spurious poses at time t. */
  ghosts?: (t: number) => LandmarkLike[][];
  gestures?: (t: number) => GestureSpec[];
  core?: DeepPartial<CoreConfig>;
  camera?: Camera;
  noisePx?: number;
  seed?: number;
}

export interface SceneResult {
  core: PerceptionCore;
  events: PerceptionEvent[];
  /** Raised-arm episodes as the core reported them, in order. */
  episodes: ArmEpisode[];
  /** Snapshot of the state after each publication, with the time since start. */
  states: Array<{ t: number; state: ViewerState }>;
  /** Final state. */
  last: ViewerState;
}

export function runScene(o: SceneOptions): SceneResult {
  const cam = o.camera ?? CAM;
  const events: PerceptionEvent[] = [];
  const episodes: ArmEpisode[] = [];
  const states: Array<{ t: number; state: ViewerState }> = [];
  const core = new PerceptionCore(
    { ...o.core, camera: { horizontalFovDeg: cam.hfovDeg, mirrored: cam.mirrored ?? false, ...o.core?.camera } },
    {
      onEvent: (e) => events.push(e),
      onArmEpisode: (e) => episodes.push(e),
      onViewerState: (s) => states.push({ t: s.ts - T0, state: cloneViewerState(s) }),
    },
  );
  const rng = new Rng(o.seed ?? 1);
  const poseStep = 1000 / (o.poseHz ?? 12);
  const gestureStep = 1000 / (o.gestureHz ?? 6);
  let nextPose = 0;
  let nextGesture = gestureStep / 2;
  let lastPeople: PersonSpec[] = [];
  let lastPoses: LandmarkLike[][] = [];

  for (let t = 0; t <= o.durationMs; t += 1000 / 120) {
    const ts = T0 + t;
    if (t >= nextPose) {
      nextPose += poseStep;
      const people = o.people(t);
      if (people) {
        lastPeople = people;
        const poses: LandmarkLike[][] = [];
        people.forEach((p, i) => {
          const lm = makePose(p, cam, o.noisePx ?? 0, rng);
          lastPoses[i] = lm;
          if (!o.dropout?.(t, i)) poses.push(lm);
        });
        if (o.ghosts) poses.push(...o.ghosts(t));
        core.ingestPose({ ts, imageWidth: cam.W, imageHeight: cam.H, poses });
      }
    }
    if (o.gestures && t >= nextGesture) {
      nextGesture += gestureStep;
      const specs = o.gestures(t);
      const hands: LandmarkLike[][] = [];
      const gestures: Array<Array<{ categoryName: string; score: number }>> = [];
      for (const g of specs) {
        const lm = lastPoses[g.person];
        if (!lm || !lastPeople[g.person]) continue;
        const wrist = lm[g.hand === "left" ? 15 : 16]!;
        hands.push(makeHand(wrist));
        gestures.push([{ categoryName: g.name, score: g.score ?? 0.9 }]);
      }
      core.ingestGestures({ ts, imageWidth: cam.W, imageHeight: cam.H, hands, gestures });
    }
    core.tick(ts);
  }
  return { core, events, episodes, states, last: cloneViewerState(core.viewerState) };
}

export function ofType<K extends PerceptionEvent["type"]>(events: PerceptionEvent[], type: K): Array<Extract<PerceptionEvent, { type: K }>> {
  return events.filter((e): e is Extract<PerceptionEvent, { type: K }> => e.type === type);
}

/** Times (ms since start) of events of a type. */
export function timesOf(events: PerceptionEvent[], type: PerceptionEvent["type"]): number[] {
  return events.filter((e) => e.type === type).map((e) => Math.round(e.ts - T0));
}

/** Sinusoidal wave: wrist offset in metres at time t (ms) for a wave starting at t0. */
export function swing(t: number, t0: number, freqHz = 1.6, amplitudeM = 0.12): number {
  return amplitudeM * Math.sin((2 * Math.PI * freqHz * (t - t0)) / 1000);
}
