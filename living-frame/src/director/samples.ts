import type { ActionId, Beat, LookTarget, MoodId, PerceptionEvent, PerceptionEventType, PersonObservation } from "../contract";

/**
 * Local sample beats, one per action, for testing the chain without a director: a single step
 * with a mood and look target that suit the action. Body language only, like every version 3
 * beat.
 */
const SAMPLE: Record<ActionId, { mood: MoodId; lookAt: LookTarget }> = {
  idle: { mood: "calm", lookAt: "away" },
  look_around: { mood: "curious", lookAt: "away" },
  acknowledge: { mood: "curious", lookAt: "viewer" },
  paw_wave: { mood: "playful", lookAt: "viewer" },
  lean_in: { mood: "curious", lookAt: "viewer" },
  head_tilt: { mood: "curious", lookAt: "viewer" },
  startle: { mood: "wary", lookAt: "viewer" },
  stretch: { mood: "calm", lookAt: "away" },
  curl_sleep: { mood: "sleepy", lookAt: "away" },
  wake: { mood: "sleepy", lookAt: "viewer" },
  hide: { mood: "wary", lookAt: "away" },
  peek: { mood: "curious", lookAt: "viewer" },
  go_home: { mood: "calm", lookAt: "viewer" },
  go_left: { mood: "curious", lookAt: "away" },
  go_right: { mood: "curious", lookAt: "away" },
  go_back: { mood: "calm", lookAt: "away" },
  leave_left: { mood: "playful", lookAt: "away" },
  leave_right: { mood: "playful", lookAt: "away" },
  enter_left: { mood: "curious", lookAt: "viewer" },
  enter_right: { mood: "curious", lookAt: "viewer" },
  away: { mood: "calm", lookAt: "away" },
  float: { mood: "playful", lookAt: "viewer" },
};

/** A line of exactly 80 characters, for checking the longest speech bubble. */
export const LONGEST_LINE = "We counted every book on this shelf twice, and somehow there are still eleven!!!";

let counter = 0;

export function sampleBeat(action: ActionId, mood?: MoodId): Beat {
  const s = SAMPLE[action];
  return {
    id: `local-${Date.now().toString(36)}-${++counter}`,
    ts: Date.now(),
    source: "mock",
    steps: [{ action, mood: mood ?? s.mood, lookAt: s.lookAt }],
  };
}

/**
 * A plausible event of each contract type except `heard` (which would carry a person's words),
 * using the simulated person's numbers when given.
 */
export function sampleEvent(type: Exclude<PerceptionEventType, "heard">, person: PersonObservation | undefined, count: number): PerceptionEvent {
  const ts = Date.now();
  const p: PersonObservation = person ?? { id: 900 + (counter++ % 99), angleDeg: 12, elevationDeg: 6, distanceM: 1.6, facing: true };
  switch (type) {
    case "person_entered":
      return { type, ts, count: Math.max(1, count), person: p };
    case "person_left":
      return { type, ts, count: Math.max(0, count - 1), personId: p.id, visitSeconds: 42 };
    case "person_lingering":
      return { type, ts, seconds: 12, person: p };
    case "person_approaching":
      return { type, ts, person: { ...p, approachSpeedMps: 0.5 } };
    case "gesture":
      return { type, ts, gesture: "wave", person: p };
    case "sound":
      return { type, ts, label: "knock", confidence: 0.85 };
    case "object_seen":
      return { type, ts, label: "coffee mug", confidence: 0.8 };
    case "ambient":
      return { type, ts, kind: "time_of_day", value: "evening" };
  }
}
