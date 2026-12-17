/**
 * One PerceptionStatus from the camera side and the microphone side.
 *
 * The overall state is the worst of the parts that are meant to be running (stalled, then
 * starting, then ok); parts that are off are left out, and it is "off" only when both are.
 * The note always says what each side is doing, for example
 * "camera running; microphone stalled (no microphone audio for 1.5 s)".
 */

import type { PerceptionStatus } from "../protocol";

export type SubState = PerceptionStatus["state"];

export interface SubStatus {
  state: SubState;
  note?: string;
}

const RANK: Record<SubState, number> = { off: 0, ok: 1, starting: 2, stalled: 3 };
const WORDS: Record<SubState, string> = { off: "off", ok: "running", starting: "starting", stalled: "stalled" };

function describe(name: string, s: SubStatus): string {
  return s.note ? `${name} ${WORDS[s.state]} (${s.note})` : `${name} ${WORDS[s.state]}`;
}

export function combineStatus(camera: SubStatus, microphone: SubStatus): PerceptionStatus {
  let state: SubState = "off";
  for (const s of [camera, microphone]) if (RANK[s.state] > RANK[state]) state = s.state;
  return { state, note: `${describe("camera", camera)}; ${describe("microphone", microphone)}` };
}

export function sameStatus(a: PerceptionStatus, b: PerceptionStatus): boolean {
  return a.state === b.state && a.note === b.note;
}
